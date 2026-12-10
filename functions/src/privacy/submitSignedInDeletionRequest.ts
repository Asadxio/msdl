/**
 * Record an authenticated user's account deletion request submitted from web
 * after Firebase Email+Password sign-in.
 *
 * Security invariants:
 * - Requires an authenticated, non-anonymous Firebase user session.
 * - Derives UID and email strictly from server-verified Firebase Auth state.
 * - Only records the request (`state: 'requested'`); NEVER deletes account data automatically.
 * - Enforces atomic duplicate open request blocking and per-UID rate limiting.
 */

import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';
import { FieldValue } from 'firebase-admin/firestore';
import { auth, db } from '../config/admin';
import {
  failedPreconditionError,
  invalidArgumentError,
  permissionDeniedError,
  resourceExhaustedError,
  unauthenticatedError,
} from '../shared/errors';

export const SIGNED_IN_DELETION_COOLDOWN_MS = 60 * 1000; // 60 seconds
export const SIGNED_IN_DELETION_DAILY_CAP = 5; // Max 5 submissions per 24h
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export interface SubmitSignedInDeletionInput {
  reason?: string;
}

export interface SubmitSignedInDeletionCaller {
  uid: string;
  email?: string;
  signInProvider?: string;
}

export interface SubmitSignedInDeletionResult {
  success: boolean;
  requestId: string;
  message: string;
}

export async function executeSubmitSignedInDeletionRequest(
  caller: SubmitSignedInDeletionCaller,
  data: SubmitSignedInDeletionInput = {}
): Promise<SubmitSignedInDeletionResult> {
  const uid = (caller.uid || '').trim();
  if (!uid) {
    throw unauthenticatedError();
  }

  if (caller.signInProvider === 'anonymous') {
    throw permissionDeniedError('Password sign-in is required to submit a deletion request.');
  }

  const rawReason = typeof data.reason === 'string' ? data.reason.trim() : '';
  if (rawReason.length < 8 || rawReason.length > 500) {
    throw invalidArgumentError('Please provide at least 8 characters (up to 500) describing your deletion request.');
  }

  let verifiedEmail = (caller.email || '').trim().toLowerCase();
  if (!verifiedEmail) {
    try {
      const authRecord = await auth.getUser(uid);
      verifiedEmail = (authRecord.email || '').trim().toLowerCase();
    } catch {
      verifiedEmail = '';
    }
  }
  if (!verifiedEmail) {
    throw failedPreconditionError('Your signed-in account does not have a verified email address.');
  }

  // Resolve user's organization from their profile if present
  let resolvedOrgId = 'mslb-main';
  try {
    const userSnap = await db.collection('users').doc(uid).get();
    if (userSnap.exists) {
      const orgVal = userSnap.data()?.organization_id;
      if (typeof orgVal === 'string' && orgVal.trim().length > 0) {
        resolvedOrgId = orgVal.trim();
      }
    }
  } catch (err) {
    logger.warn(`[submitSignedInDeletionRequest] Could not resolve organization_id for uid=${uid}`, err);
  }

  const formattedReason = `Email: ${verifiedEmail}\nRequest: ${rawReason}`.slice(0, 600);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const openRequestsQuery = db
    .collection('privacy_requests')
    .where('user_id', '==', uid)
    .where('type', '==', 'deletion')
    .where('state', 'in', ['requested', 'reviewing', 'processing'])
    .limit(1);

  const rateLimitRef = db.collection('privacy_web_rate_limits').doc(uid);
  const newRequestRef = db.collection('privacy_requests').doc();

  await db.runTransaction(async (transaction) => {
    const [openSnap, rateSnap] = await Promise.all([
      transaction.get(openRequestsQuery),
      transaction.get(rateLimitRef),
    ]);

    if (!openSnap.empty) {
      const existingId = openSnap.docs[0].id;
      throw failedPreconditionError(
        `You already have an open account deletion request (${existingId}) awaiting review.`
      );
    }

    if (rateSnap.exists) {
      const rateData = rateSnap.data()!;
      const lastRequestedMs = Number(rateData.last_requested_ms || 0);
      if (nowMs - lastRequestedMs < SIGNED_IN_DELETION_COOLDOWN_MS) {
        const waitSec = Math.ceil((SIGNED_IN_DELETION_COOLDOWN_MS - (nowMs - lastRequestedMs)) / 1000);
        throw failedPreconditionError(`Please wait ${waitSec} seconds before submitting another request.`);
      }

      const prevWindowStart = Number(rateData.window_start_ms || 0);
      const inSameWindow = nowMs - prevWindowStart <= ONE_DAY_MS;
      const prevCount = Number(rateData.requests_in_window || 0);

      if (inSameWindow && prevCount >= SIGNED_IN_DELETION_DAILY_CAP) {
        throw resourceExhaustedError('Daily deletion request limit reached. Please try again tomorrow.');
      }

      transaction.set(
        rateLimitRef,
        {
          last_requested_ms: nowMs,
          window_start_ms: inSameWindow ? prevWindowStart : nowMs,
          requests_in_window: inSameWindow ? prevCount + 1 : 1,
          updated_at: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    } else {
      transaction.set(rateLimitRef, {
        last_requested_ms: nowMs,
        window_start_ms: nowMs,
        requests_in_window: 1,
        created_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
      });
    }

    transaction.set(newRequestRef, {
      user_id: uid,
      target_uid: uid,
      organization_id: resolvedOrgId,
      email: verifiedEmail,
      source: 'web_password_auth',
      type: 'deletion',
      reason: formattedReason,
      state: 'requested',
      verification_status: 'verified',
      verification_method: 'password_sign_in',
      lifecycle: [
        {
          state: 'requested',
          at: nowIso,
          source: 'web_account_deletion_password_auth',
        },
      ],
      created_at: FieldValue.serverTimestamp(),
      created_at_ms: nowMs,
      updated_at: FieldValue.serverTimestamp(),
    });
  });

  logger.info(
    `[submitSignedInDeletionRequest] Recorded deletion requestId=${newRequestRef.id} for org=${resolvedOrgId}`
  );

  return {
    success: true,
    requestId: newRequestRef.id,
    message: `Your account deletion request (ID: ${newRequestRef.id}) has been logged for super admin review. No account data has been deleted yet.`,
  };
}

export const submitSignedInDeletionRequest = onCall(
  {
    region: 'us-central1',
  },
  async (request: CallableRequest<SubmitSignedInDeletionInput>): Promise<SubmitSignedInDeletionResult> => {
    if (!request.auth) {
      throw unauthenticatedError();
    }

    const token = request.auth.token as Record<string, any> | undefined;
    const signInProvider =
      typeof token?.firebase?.sign_in_provider === 'string'
        ? token.firebase.sign_in_provider
        : undefined;

    const rawReason = typeof request.data?.reason === 'string' ? request.data.reason : '';

    return executeSubmitSignedInDeletionRequest(
      {
        uid: request.auth.uid,
        email: request.auth.token.email,
        signInProvider,
      },
      { reason: rawReason }
    );
  }
);
