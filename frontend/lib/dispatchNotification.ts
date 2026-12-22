/**
 * MSLB Canonical Notification Dispatcher — Phase 48
 *
 * Architecture:
 *   EVENT
 *     → writeNotificationRecord (idempotent, dedupe_id key)
 *     → collectPushTokens (expo + native FCM from users.expo_push_tokens + users.fcm_tokens)
 *     → push routed through backend /api/push/send (Firebase Admin handles FCM+Expo)
 *     → structured dispatch result: { sent, failed, skipped, noToken, deduped }
 *
 * DO NOT call Expo push API directly from the frontend — native FCM tokens
 * (produced by standalone release APK) are NOT accepted by exp.host.
 * The backend /api/push/send correctly routes FCM tokens → Firebase Admin
 * and Expo tokens → Expo Push API.
 */

import {
  addDoc,
  collection,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  runTransaction,
} from 'firebase/firestore';
import { auth, db, functions } from '@/lib/firebase';
import { httpsCallable } from 'firebase/functions';
import { logger } from '@/lib/logger';
import { buildNotificationPayload, buildNotificationRoute } from '@/lib/notificationPayloads';
import type { DispatchNotificationInput, NotificationRecordInput } from '@/lib/notificationTypes';
import { getNotificationPreferences, shouldDeliverNotification } from '@/lib/notificationCenter';
import { createTelemetryRecord, updateTelemetryStatus } from '@/lib/notificationTelemetryWriter';
import { withTimeout } from '@/lib/errors';
import { logFirestoreFailure } from '@/lib/firestoreDebug';
import { DEFAULT_ORGANIZATION_ID, getActiveOrganizationIdSync } from '@/lib/tenantContext';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export type DispatchResult = {
  dedupeId: string;
  /** Notification records written to Firestore */
  recipients: number;
  /** Tokens push was sent to (may differ from recipients) */
  pushCount: number;
  /** Tokens with no registered push token */
  noToken: number;
  /** Recipients skipped by notification preference */
  skipped: number;
  /** Was the whole dispatch skipped due to dedupe? */
  deduped: boolean;
  /** Provider error count (non-fatal, logged) */
  providerErrors: number;
};

export type DispatchStatus =
  | 'queued'
  | 'sent'
  | 'skipped_by_preference'
  | 'no_token'
  | 'provider_failed'
  | 'invalid_token'
  | 'deduplicated';

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function makeDedupeId(input: DispatchNotificationInput): string {
  if (input.dedupeId) return input.dedupeId;
  // Deterministic if caller provides event+channel, random suffix otherwise
  return `${input.event}:${input.channel}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Idempotent notification record writer
// Uses a transaction to atomically check+write a dedupe marker, preventing
// duplicate records on retry/network timeout.
// ─────────────────────────────────────────────────────────────────────────────

export async function writeNotificationRecord(
  input: NotificationRecordInput & { user_id?: string }
): Promise<{ id: string; alreadyExists: boolean }> {
  try {
    const dedupeDocId = `${input.dedupe_id}:${input.recipient_id}`;
    const dedupeRef = doc(db, 'notification_dedupe', dedupeDocId);
    const notifRef = doc(collection(db, 'notifications'));

    // Check dedupe marker first (fast path before transaction)
    const existingMarker = await withTimeout(getDoc(dedupeRef), 4000).catch(() => null);
    if (existingMarker?.exists()) {
      const existingNotifId = existingMarker.data()?.notification_id as string | undefined;
      return { id: existingNotifId || dedupeDocId, alreadyExists: true };
    }

    await withTimeout(
      runTransaction(db, async (tx) => {
        const markerSnap = await tx.get(dedupeRef);
        if (markerSnap.exists()) return; // already written by concurrent caller

        const docData: Record<string, unknown> = {
          recipient_id: input.recipient_id,
          actor_id: input.actor_id,
          channel: input.channel,
          event: input.event,
          title: input.title,
          message: input.body,
          body: input.body,
          route: input.route,
          data: input.data || {},
          read: input.recipient_id === 'all' ? {} : { [input.recipient_id]: false },
          user_id: input.user_id || input.recipient_id,
          dedupe_id: input.dedupe_id,
          created_at: serverTimestamp(),
          created_at_ms: Date.now(),
          organization_id: input.organization_id || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID,
        };

        tx.set(notifRef, docData);
        tx.set(dedupeRef, {
          notification_id: notifRef.id,
          recipient_id: input.recipient_id,
          created_at: serverTimestamp(),
          created_at_ms: Date.now(),
        });
      }),
      8000
    );

    void createTelemetryRecord({
      notificationId: notifRef.id,
      dedupeId: input.dedupe_id,
      recipientId: input.recipient_id,
      event: input.event,
      channel: input.channel,
      route: input.route,
      transport: 'expo_push',
    }).catch(() => {});

    return { id: notifRef.id, alreadyExists: false };
  } catch (error: unknown) {
    logFirestoreFailure(
      {
        collection: 'notifications',
        operation: 'add',
        path: 'notifications',
        query: `dispatch notification ${input.event}/${input.channel}/${input.recipient_id}`,
      },
      error
    );
    throw error;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Push delivery via backend
// The backend /api/push/send routes:
//   native FCM tokens → Firebase Admin Messaging (works in release APK)
//   Expo tokens       → Expo Push API
// This is the CANONICAL push path. Do NOT call exp.host directly from frontend.
// ─────────────────────────────────────────────────────────────────────────────

type BackendPushResult = {
  ok: boolean;
  sent: number;
  failed: number;
  skipped: number;
  noToken: number;
  providerErrors: number;
  raw?: unknown;
};

async function sendPushViaCloudFunction(params: {
  title: string;
  body: string;
  data: Record<string, unknown>;
  recipientIds: string[];
  sendToAll: boolean;
  dedupeId: string;
  channel: string;
  organization_id?: string;
}): Promise<BackendPushResult> {
  try {
    // Convert data values to strings for FCM compatibility
    const stringData: Record<string, string> = {};
    for (const [k, v] of Object.entries(params.data)) {
      if (v !== null && v !== undefined) {
        stringData[k] = String(v);
      }
    }

    const callSendNotification = httpsCallable<unknown, { sent: number; failed: number; noToken: number }>(functions, 'sendNotification');
    
    const result = await callSendNotification({
      title: params.title,
      body: params.body,
      data: stringData,
      channelId: params.channel || 'default',
      ...(params.organization_id ? { organization_id: params.organization_id } : {}),
      ...(params.sendToAll
        ? { sendToAll: true }
        : { recipientUids: params.recipientIds }),
    });

    const { sent, failed, noToken } = result.data;
    logger.info('[notification_push_cf_delivered]', { sent, failed, noToken, dedupe_id: params.dedupeId });
    return { ok: true, sent, failed, skipped: 0, noToken, providerErrors: failed };
  } catch (err) {
    logger.warn('[notification_push_cf_error]', { error: String(err), dedupe_id: params.dedupeId });
    return { ok: false, sent: 0, failed: 0, skipped: 0, noToken: 0, providerErrors: 1 };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Canonical dispatchNotification
// ─────────────────────────────────────────────────────────────────────────────

export async function dispatchNotification(
  input: DispatchNotificationInput
): Promise<DispatchResult> {
  const started = Date.now();
  const dedupeId = makeDedupeId(input);
  const isSendToAll = Boolean(input.sendToAll);
  const targetOrgId = input.organization_id || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID;

  logger.info('[notification_dispatch_start]', {
    event: input.event,
    channel: input.channel,
    target_count: input.recipientIds.length,
    sendToAll: isSendToAll,
    dedupe_id: dedupeId,
  });

  if (!input.title.trim() || !input.body.trim()) {
    throw new Error('Notification title and message body are required.');
  }

  const payload = buildNotificationPayload(input, dedupeId);
  const route = buildNotificationRoute(input);
  const actorId = String(input.actorId || auth.currentUser?.uid || 'system');

  let writtenRecipients = 0;
  let skipped = 0;

  // ── Step 1: Write Firestore notification records ──────────────────────────
  const allowedRecipients: string[] = [];
  if (isSendToAll) {
    // Single "all" broadcast record
    try {
      const { alreadyExists } = await writeNotificationRecord({
        recipient_id: 'all',
        user_id: 'all',
        actor_id: actorId,
        channel: input.channel,
        event: input.event,
        title: input.title,
        body: input.body,
        route,
        data: { ...payload, is_broadcast: true, organization_id: targetOrgId },
        dedupe_id: dedupeId,
        organization_id: targetOrgId,
      });
      if (!alreadyExists) writtenRecipients = 1;
    } catch (err) {
      logger.warn('[notification_record_write_failed]', {
        event: input.event,
        recipient: 'all',
        dedupe_id: dedupeId,
        error: String(err),
      });
    }
  } else {
    const uniqueRecipients = Array.from(new Set(input.recipientIds.filter(Boolean)));
    const allowed: string[] = allowedRecipients;

    // Preference filtering (per-recipient)
    await Promise.all(
      uniqueRecipients.map(async (uid) => {
        try {
          const channelKey = input.channel === 'live_classes'
            ? 'live_class'
            : input.channel === 'stories'
            ? 'story'
            : input.channel;
          const canDeliver = await shouldDeliverNotification(
            uid,
            channelKey as any,
            payload as Record<string, unknown>
          );
          if (canDeliver) {
            allowed.push(uid);
          } else {
            skipped += 1;
            logger.info('[notification_skipped_by_preference]', {
              uid,
              channel: input.channel,
              dedupe_id: dedupeId,
            });
          }
        } catch {
          // If preference check fails, deliver anyway (fail-open)
          allowed.push(uid);
        }
      })
    );

    // Write per-recipient records (idempotent)
    await Promise.allSettled(
      allowed.map(async (uid) => {
        try {
          const { alreadyExists } = await writeNotificationRecord({
            recipient_id: uid,
            user_id: uid,
            actor_id: actorId,
            channel: input.channel,
            event: input.event,
            title: input.title,
            body: input.body,
            route,
            data: { ...payload, organization_id: targetOrgId },
            dedupe_id: dedupeId,
            organization_id: targetOrgId,
          });
          if (!alreadyExists) writtenRecipients += 1;
        } catch (err) {
          logger.warn('[notification_record_write_failed]', {
            event: input.event,
            recipient: uid,
            dedupe_id: dedupeId,
            error: String(err),
          });
        }
      })
    );

    // Mark telemetry queued
    void Promise.allSettled(
      allowed.map((uid) =>
        updateTelemetryStatus({ dedupeId, recipientId: uid, status: 'queued' }).catch(() => {})
      )
    );
  }

  // ── Step 2: Push via backend (FCM + Expo) — honor preference/quiet-hours/mute filtering ──
  const pushRecipients = isSendToAll ? [] : allowedRecipients;
  const pushResult = !isSendToAll && pushRecipients.length === 0
    ? { sent: 0, failed: 0, noToken: 0, providerErrors: 0 }
    : await sendPushViaCloudFunction({
        title: input.title,
        body: input.body,
        data: payload,
        recipientIds: pushRecipients,
        sendToAll: isSendToAll,
        dedupeId,
        channel: input.channel,
        organization_id: targetOrgId,
      });

  logger.info('[notification_dispatch_complete]', {
    dedupe_id: dedupeId,
    duration_ms: Date.now() - started,
    written_records: writtenRecipients,
    push_sent: pushResult.sent,
    push_failed: pushResult.failed,
    skipped_by_pref: skipped,
    provider_errors: pushResult.providerErrors,
  });

  return {
    dedupeId,
    recipients: writtenRecipients,
    pushCount: pushResult.sent,
    noToken: pushResult.noToken,
    skipped,
    deduped: writtenRecipients === 0 && pushResult.sent === 0,
    providerErrors: pushResult.providerErrors,
  };
}
