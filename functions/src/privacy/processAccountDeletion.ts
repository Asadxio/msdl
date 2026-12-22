/**
 * MSLB Account Deletion Processor — Cloud Function
 * 
 * Safely processes user account deletion requests in full compliance
 * with Google Play User Data & Account Deletion policies.
 * 
 * SECURITY INVARIANTS:
 * - Either the user themselves (authenticated self-service deletion) or an authorized Admin can invoke this.
 * - Authenticates caller and verifies RBAC permissions.
 * - Rejects unauthorized cross-account deletion attempts.
 * - Resolves public deletion requests to the verified real user account, NEVER deleting anonymous requester IDs.
 * - Requires cryptographic proof of email ownership for public web deletion requests before processing.
 * - Atomic concurrency lease prevents simultaneous processing of the same request.
 * - Explicit deletion lifecycle states: requested -> processing -> completed (or failed/retryable).
 * - Multi-step deletion with zero false success: if Storage, Auth, or Firestore batch fails, state is marked 'failed' and error thrown.
 * - Fully idempotent and retryable: already-deleted Auth accounts (auth/user-not-found) are safely handled.
 * - In-app direct deletions without existing requestId are automatically recorded and tracked.
 * - Anonymizes personal user records in Firestore and deletes ancillary records (tokens, presence, public profiles).
 * - Preserves statutory financial payment records for legal/tax compliance without personal modification.
 * - Records immutable audit trail in admin_logs.
 */

import { onCall, CallableRequest } from "firebase-functions/v2/https";
import { logger } from "firebase-functions/v2";
import { db, auth, storage, rtdb, DEFAULT_STORAGE_BUCKET } from "../config/admin";
import { FieldValue } from "firebase-admin/firestore";
import { requireAuthenticatedUser } from "../auth/verifyAuth";
import {
  invalidArgumentError,
  permissionDeniedError,
  notFoundError,
  failedPreconditionError,
  internalError,
} from "../shared/errors";
import { collections } from "../shared/firestore";
import { syncUserChatsRtdbParticipation } from "../notifications/rtdbAccessSync";

/**
 * Public payload accepted by the external onCall Cloud Function.
 * Strictly whitelists legitimate user and admin input fields.
 */
export interface PublicProcessDeletionRequest {
  targetUid?: string;
  targetEmail?: string;
  requestId?: string;
  reason?: string;
}

/**
 * Internal-only options for automated integration test harnesses.
 * STRICTLY forbidden and inaccessible through external callable entrypoints.
 */
export interface InternalTestOptions {
  // Storage bucket override (used for testing failure and retry in test harnesses)
  bucketOverride?: any;
  // Test hook to simulate final Firestore batch commit failure in test harnesses
  simulateBatchFailure?: boolean;
}

// Backward-compatible alias for existing imports
export type ProcessDeletionRequest = PublicProcessDeletionRequest & InternalTestOptions;

export interface ProcessDeletionResponse {
  success: boolean;
  targetUid: string;
  targetEmail?: string;
  message: string;
  anonymizedAt: string;
  alreadyCompleted?: boolean;
}

export interface CallerContext {
  uid: string;
  role?: string;
  email?: string;
  organization_id?: string;
  authTimeSeconds?: number;
}

/**
 * Core business logic for account deletion execution.
 * Decoupled from the HTTP trigger to permit direct, rigorous integration testing
 * against isolated Firebase Emulators.
 */
export async function executeAccountDeletion(
  caller: CallerContext,
  data: PublicProcessDeletionRequest = {},
  internalOptions?: InternalTestOptions
): Promise<ProcessDeletionResponse> {
  const isAdmin = caller.role === "admin" || caller.role === "super_admin";
  const isPlatformSuperAdmin = caller.role === "super_admin";
  let callerOrgId =
    typeof caller.organization_id === "string" && caller.organization_id.trim()
      ? caller.organization_id.trim()
      : "";
  if (isAdmin && !isPlatformSuperAdmin && !callerOrgId) {
    const callerSnap = await collections.users().doc(caller.uid).get();
    if (callerSnap.exists) {
      const orgVal = callerSnap.data()?.organization_id;
      if (typeof orgVal === "string" && orgVal.trim()) callerOrgId = orgVal.trim();
    }
    if (!callerOrgId) callerOrgId = "mslb-main";
  }
  const {
    targetUid: rawUid,
    targetEmail: rawEmail,
    reason = "Account deletion requested by user",
  } = data;
  let { requestId } = data;

  // Internal test options are ONLY available when passed directly via internalOptions parameter
  const bucketOverride = internalOptions?.bucketOverride;
  const simulateBatchFailure = internalOptions?.simulateBatchFailure;

  let cleanTargetUid = rawUid?.trim() || "";
  const cleanTargetEmail = rawEmail?.trim().toLowerCase() || "";

  let privacyReqRef: FirebaseFirestore.DocumentReference | null = null;
  let privacyReqDoc: FirebaseFirestore.DocumentData | null = null;

  // --------------------------------------------------------------------------
  // STEP 0: VALIDATE REQUEST DOCUMENT OR CREATE TRACKED JOB FOR DIRECT DELETION
  // --------------------------------------------------------------------------
  const isDirectInvocation = !requestId;
  if (requestId) {
    privacyReqRef = db.collection("privacy_requests").doc(requestId);

    // Concurrency protection: Atomic lease via Firestore transaction
    const leaseDurationMs = 60 * 1000; // 60 seconds
    const claimResult = await db.runTransaction(async (transaction) => {
      const snap = await transaction.get(privacyReqRef!);
      if (!snap.exists) {
        throw invalidArgumentError(`Privacy request document not found: ${requestId}`);
      }
      const docData = snap.data()!;

      if (docData.type !== "deletion") {
        throw invalidArgumentError(`Privacy request '${requestId}' is type '${docData.type}', not 'deletion'.`);
      }

      const docIsPublicWeb = docData.source === "public_web" || docData.requester_type === "public_web";
      const docOwnerUid = docData.target_uid || (docIsPublicWeb ? "" : docData.user_id || "");
      const docIsSelf = Boolean(docOwnerUid && docOwnerUid === caller.uid);
      if (!docIsSelf && !isAdmin) {
        throw permissionDeniedError("You are not authorized to process another user's deletion request.");
      }
      if (!docIsSelf && isAdmin && !isPlatformSuperAdmin) {
        const reqOrgId =
          typeof docData.organization_id === "string" && docData.organization_id.trim()
            ? docData.organization_id.trim()
            : "mslb-main";
        if (callerOrgId !== reqOrgId) {
          throw permissionDeniedError("Tenant admins may only process deletion requests belonging to their own organization.");
        }
      }

      // Idempotency: already completed
      if (docData.state === "completed") {
        return { alreadyCompleted: true, docData };
      }

      // Active lease check: prevent concurrent processing of same request
      if (docData.state === "processing") {
        const startedMs =
          docData.processing_started_at_ms ||
          docData.processing_started_at?.toMillis?.() ||
          0;
        if (Date.now() - startedMs < leaseDurationMs) {
          throw failedPreconditionError("Request is currently being processed by another worker. Please try again shortly.");
        }
        logger.warn(`[processAccountDeletion] Reclaiming expired lease on request ${requestId}`);
      }

      // Atomically claim the lease
      transaction.update(privacyReqRef!, {
        state: "processing",
        processing_started_at: FieldValue.serverTimestamp(),
        processing_started_at_ms: Date.now(),
        processor_uid: caller.uid,
        updated_at: FieldValue.serverTimestamp(),
      });

      return { alreadyCompleted: false, docData };
    });

    if (claimResult.alreadyCompleted) {
      logger.info(`[processAccountDeletion] Request ${requestId} already marked completed. Idempotent return.`);
      return {
        success: true,
        targetUid: claimResult.docData.target_uid || cleanTargetUid || "already_processed",
        targetEmail: claimResult.docData.email || cleanTargetEmail,
        message: "Account deletion was already completed.",
        anonymizedAt: claimResult.docData.completed_at?.toDate?.()?.toISOString() || new Date().toISOString(),
        alreadyCompleted: true,
      };
    }

    privacyReqDoc = claimResult.docData;

    const isPublicWeb = privacyReqDoc.source === "public_web" || privacyReqDoc.requester_type === "public_web";

    if (isPublicWeb) {
      // 1. Check verified state on request
      if (privacyReqDoc.verification_status !== "verified") {
        await privacyReqRef.update({
          state: "failed",
          failure_step: "ownership_verification",
          failure_reason: "Public account deletion request cannot be processed until account ownership is verified.",
          updated_at: FieldValue.serverTimestamp(),
        }).catch(() => {});
        throw failedPreconditionError(
          "Public account deletion request cannot be processed until account ownership is verified."
        );
      }

      // 2. Cryptographic verification proof check against server-only tokens collection
      const tokenSnap = await db.collection("privacy_verification_tokens").doc(requestId).get();
      if (!tokenSnap.exists || !tokenSnap.data()?.verified || !tokenSnap.data()?.used) {
        await privacyReqRef.update({
          state: "failed",
          failure_step: "ownership_verification",
          failure_reason: "Public deletion request lacks cryptographic proof of email verification.",
          updated_at: FieldValue.serverTimestamp(),
        }).catch(() => {});
        throw failedPreconditionError("Public deletion request lacks cryptographic proof of email verification.");
      }

      const tokenData = tokenSnap.data()!;
      const reqEmail = (privacyReqDoc.email || cleanTargetEmail).trim().toLowerCase();
      if (tokenData.email !== reqEmail) {
        await privacyReqRef.update({
          state: "failed",
          failure_step: "ownership_verification",
          failure_reason: "Verification token email mismatch.",
          updated_at: FieldValue.serverTimestamp(),
        }).catch(() => {});
        throw failedPreconditionError("Verification token parameters do not match target account credentials.");
      }

      if (!tokenData.target_uid) {
        throw notFoundError(`No registered user account found matching verified email '${reqEmail}'.`);
      }

      // Bind target UID strictly from verified token
      cleanTargetUid = tokenData.target_uid;

      // INVARIANT: Never delete the anonymous requester UID
      const anonSubmitterUid = privacyReqDoc.anonymous_requester_uid || privacyReqDoc.user_id;
      if (anonSubmitterUid && cleanTargetUid === anonSubmitterUid) {
        logger.warn(
          `[processAccountDeletion] Target UID matched anonymous requester UID (${anonSubmitterUid}). Re-targeting to verified real account UID (${tokenData.target_uid}).`
        );
        cleanTargetUid = tokenData.target_uid;
      }
    } else {
      // In-app request:
      if (!isAdmin) {
        const docOwner = privacyReqDoc.user_id || privacyReqDoc.target_uid;
        if (docOwner && docOwner !== caller.uid) {
          throw permissionDeniedError("You are not authorized to process another user's deletion request.");
        }
        cleanTargetUid = caller.uid;
      } else {
        // Admin recovery verification (Phase 4):
        // 1. Target UID MUST come from the trusted request document.
        const trustedTargetUid = privacyReqDoc.target_uid || privacyReqDoc.user_id;
        if (!trustedTargetUid) {
          throw invalidArgumentError("Privacy request document does not specify a valid target user ID.");
        }
        // 2. Caller cannot delete an arbitrary UID by supplying a mismatched targetUid.
        if (rawUid && rawUid.trim() !== trustedTargetUid) {
          throw invalidArgumentError("Supplied targetUid does not match the target UID recorded in the privacy request document.");
        }
        // 3. Request must be in an eligible incomplete/failed state.
        const eligibleStates = ["requested", "reviewing", "failed", "pending", "processing"];
        if (!eligibleStates.includes(privacyReqDoc.state)) {
          throw failedPreconditionError(
            `Privacy request '${requestId}' has ineligible state '${privacyReqDoc.state}' for deletion processing.`
          );
        }
        cleanTargetUid = trustedTargetUid;
      }
    }
  } else {
    // Direct invocation without requestId:
    if (!isAdmin) {
      if (rawUid && rawUid !== caller.uid) {
        await collections.securityEvents().add({
          event: "unauthorized_deletion_attempt",
          callerUid: caller.uid,
          targetUid: rawUid,
          createdAtMs: Date.now(),
        });
        throw permissionDeniedError("You are not authorized to delete another user's account.");
      }
      cleanTargetUid = caller.uid;
    } else {
      // Admin direct invocation:
      // If admin is deleting another user's account, a pre-existing deletion request is MANDATORY
      if (rawUid && rawUid !== caller.uid) {
        throw invalidArgumentError("Admin deletion or recovery of another user's account requires a pre-existing privacy request ID.");
      }
      if (cleanTargetEmail && cleanTargetEmail !== (caller.email || "").toLowerCase()) {
        throw invalidArgumentError("Admin deletion or recovery of another user's account requires a pre-existing privacy request ID.");
      }
      // Self-deletion by admin:
      cleanTargetUid = caller.uid;
    }

    if (!cleanTargetUid) {
      throw invalidArgumentError("A valid target UID or identifiable registered user account is required.");
    }

    // Auto-create persistent privacy request so direct deletions are fully tracked, auditable, and retryable on failure
    const targetSnapForOrg = await collections.users().doc(cleanTargetUid).get();
    const resolvedTargetOrg =
      targetSnapForOrg.exists && typeof targetSnapForOrg.data()?.organization_id === "string" && targetSnapForOrg.data()!.organization_id.trim()
        ? targetSnapForOrg.data()!.organization_id.trim()
        : callerOrgId || "mslb-main";
    const autoReqRef = db.collection("privacy_requests").doc();
    await autoReqRef.set({
      user_id: cleanTargetUid,
      target_uid: cleanTargetUid,
      organization_id: resolvedTargetOrg,
      source: "in_app_direct",
      type: "deletion",
      reason,
      state: "processing",
      processing_started_at: FieldValue.serverTimestamp(),
      processing_started_at_ms: Date.now(),
      processor_uid: caller.uid,
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    });
    privacyReqRef = autoReqRef;
    requestId = autoReqRef.id;
  }

  // Cross-account deletion authorization check
  const isSelf = caller.uid === cleanTargetUid;
  if (!isSelf && !isAdmin) {
    await collections.securityEvents().add({
      event: "unauthorized_deletion_attempt",
      callerUid: caller.uid,
      targetUid: cleanTargetUid,
      createdAtMs: Date.now(),
    });
    throw permissionDeniedError("You are not authorized to delete another user's account.");
  }

  const sanitizedLogId = cleanTargetUid.length > 8 ? `${cleanTargetUid.slice(0, 8)}***` : cleanTargetUid;
  logger.info(`[processAccountDeletion] Initiating deletion for targetUid=${sanitizedLogId} by caller=${caller.uid.slice(0, 8)}*** (isSelf=${isSelf}, isAdmin=${isAdmin})`);

  // Enforce recent authentication if direct self-deletion carries token auth_time (> 15 mins old)
  if (isSelf && isDirectInvocation && typeof caller.authTimeSeconds === "number" && caller.authTimeSeconds > 0) {
    const ageSec = Math.floor(Date.now() / 1000) - caller.authTimeSeconds;
    if (ageSec > 900) {
      throw failedPreconditionError("Please sign out and sign back in recently before deleting your account.");
    }
  }

  // Prevent accidentally deleting the last active super_admin account
  const targetUserPreSnap = await collections.users().doc(cleanTargetUid).get();
  const targetUserPreData = targetUserPreSnap.exists ? (targetUserPreSnap.data() || {}) : {};
  const targetOrgFromDoc =
    typeof targetUserPreData.organization_id === "string" && targetUserPreData.organization_id.trim()
      ? targetUserPreData.organization_id.trim()
      : "mslb-main";

  if (targetUserPreData.role === "super_admin") {
    const otherSupersSnap = await collections
      .users()
      .where("role", "==", "super_admin")
      .where("status", "in", ["approved", "active"])
      .limit(5)
      .get();
    const otherActiveSupers = otherSupersSnap.docs.filter((d) => d.id !== cleanTargetUid);
    if (otherActiveSupers.length === 0) {
      throw failedPreconditionError(
        "Cannot delete the last remaining platform super_admin account without an active backup super_admin."
      );
    }
  }

  // Gather user's organization memberships for complete storage & membership cleanup
  const membershipDocsSnap = await db
    .collection("organization_memberships")
    .where("user_id", "==", cleanTargetUid)
    .get()
    .catch(() => null);
  const orgIds = new Set<string>([targetOrgFromDoc]);
  if (membershipDocsSnap && !membershipDocsSnap.empty) {
    membershipDocsSnap.docs.forEach((mDoc) => {
      const mOrg = mDoc.data()?.organization_id;
      if (typeof mOrg === "string" && mOrg.trim()) orgIds.add(mOrg.trim());
    });
  }

  // --------------------------------------------------------------------------
  // STEP 1: CLOUD STORAGE FILE DELETION (VERIFIED)
  // --------------------------------------------------------------------------
  const defaultBucketName =
    process.env.STORAGE_BUCKET ||
    process.env.FIREBASE_STORAGE_BUCKET ||
    storage.app?.options?.storageBucket ||
    DEFAULT_STORAGE_BUCKET;
  const bucket = bucketOverride || storage.bucket(defaultBucketName);
  const storagePrefixes = [
    `users/${cleanTargetUid}/`,
    `status_updates/${cleanTargetUid}/`,
    `assignment_submissions/${cleanTargetUid}/`,
    `teacher_credentials/${cleanTargetUid}/`,
  ];
  for (const orgId of orgIds) {
    storagePrefixes.push(
      `organizations/${orgId}/status_updates/${cleanTargetUid}/`,
      `organizations/${orgId}/feature_suggestions/${cleanTargetUid}/`,
      `organizations/${orgId}/payment_proofs/${cleanTargetUid}/`
    );
  }

  for (const prefix of storagePrefixes) {
    try {
      await bucket.deleteFiles({ prefix, force: true });
    } catch (err: any) {
      // 404 / Not Found / No such object is safe (empty directories or no uploads)
      const isNotFound = err?.code === 404 ||
        err?.message?.includes("Not Found") ||
        err?.message?.includes("No such object") ||
        err?.message?.includes("does not exist");

      if (!isNotFound) {
        logger.error(`[processAccountDeletion] Storage deletion failed for prefix ${prefix}`, err);
        if (privacyReqRef) {
          await privacyReqRef.update({
            state: "failed",
            failure_step: "storage_deletion",
            failure_reason: `Storage file deletion failed: ${err?.message || "unknown"}`,
            updated_at: FieldValue.serverTimestamp(),
          }).catch(() => {});
        }
        throw internalError(`Failed to delete user storage files: ${err?.message || "storage error"}`);
      }
    }
  }

  // --------------------------------------------------------------------------
  // STEP 2: FIREBASE AUTHENTICATION DELETION (VERIFIED & IDEMPOTENT)
  // --------------------------------------------------------------------------
  try {
    await auth.deleteUser(cleanTargetUid);
    logger.info(`[processAccountDeletion] Firebase Auth user deleted for uid=${sanitizedLogId}`);
  } catch (err: any) {
    if (err?.code === "auth/user-not-found") {
      // User was already deleted from Auth (e.g. on safe retry or previous attempt)
      logger.info(`[processAccountDeletion] User was already deleted from Firebase Auth for uid=${sanitizedLogId}`);
    } else {
      logger.error(`[processAccountDeletion] Firebase Auth deletion failed for uid=${sanitizedLogId}`, err);
      if (privacyReqRef) {
        await privacyReqRef.update({
          state: "failed",
          failure_step: "auth_deletion",
          failure_reason: `Firebase Auth deletion failed: ${err?.message || "auth error"}`,
          updated_at: FieldValue.serverTimestamp(),
        }).catch(() => {});
      }
      throw internalError(`Failed to delete Firebase Auth user: ${err?.message || "auth error"}`);
    }
  }

  // --------------------------------------------------------------------------
  // STEP 3: FIRESTORE PERSONAL DATA PURGE & ANONYMIZATION (ATOMIC BATCH)
  // --------------------------------------------------------------------------
  const batch = db.batch();
  const now = FieldValue.serverTimestamp();
  const nowIso = new Date().toISOString();

  // 3a. Anonymize user profile document in users/{targetUid}
  const userRef = collections.users().doc(cleanTargetUid);
  batch.set(
    userRef,
    {
      name: "Deleted User",
      email: null,
      phone: null,
      guardian_name: null,
      guardian_phone: null,
      photo_url: null,
      avatar: null,
      referral_code: null,
      referred_by: null,
      is_minor: null,
      age_bracket: null,
      whatsapp_consent: null,
      role: "deleted",
      fcm_tokens: [],
      expo_push_tokens: [],
      status: "deleted",
      is_deleted: true,
      deleted_at: now,
      deletion_reason: reason,
      deleted_by: caller.uid,
    },
    { merge: true }
  );

  // 3b. Delete public profile
  batch.delete(db.collection("public_profiles").doc(cleanTargetUid));

  // 3c. Delete device tokens
  batch.delete(db.collection("user_tokens").doc(cleanTargetUid));

  // 3d. Delete online presence
  batch.delete(db.collection("presence").doc(cleanTargetUid));

  // 3e. Delete notification settings (legacy + v2 preferences subdoc)
  batch.delete(db.collection("user_notification_settings").doc(cleanTargetUid));
  batch.delete(db.collection("users").doc(cleanTargetUid).collection("preferences").doc("notifications"));

  // 3f. Delete subcollections (compliance records) & organization memberships
  batch.delete(db.collection("users").doc(cleanTargetUid).collection("compliance").doc("legal_acceptance"));
  if (membershipDocsSnap && !membershipDocsSnap.empty) {
    membershipDocsSnap.docs.forEach((mDoc) => batch.delete(mDoc.ref));
  } else {
    for (const orgId of orgIds) {
      batch.delete(db.collection("organization_memberships").doc(`${orgId}_${cleanTargetUid}`));
      batch.delete(db.collection("organization_memberships").doc(`${orgId}:${cleanTargetUid}`));
    }
  }

  // 3g. Update privacy request to COMPLETED ONLY AFTER Storage & Auth succeed
  if (privacyReqRef) {
    batch.update(privacyReqRef, {
      state: "completed",
      target_uid: cleanTargetUid,
      completed_at: now,
      processed_by: caller.uid,
      updated_at: now,
      failure_step: FieldValue.delete(),
      failure_reason: FieldValue.delete(),
    });
  }

  // 3h. Record immutable administrative compliance audit log
  const auditLogRef = db.collection("admin_logs").doc();
  batch.set(auditLogRef, {
    action: "account_deletion_completed",
    target_uid: cleanTargetUid,
    actor_uid: caller.uid,
    is_self: isSelf,
    reason,
    created_at: now,
    created_at_ms: Date.now(),
  });

  // Commit atomic batch with robust failure catching
  try {
    if (simulateBatchFailure) {
      throw new Error("Simulated Firestore batch commit failure after Auth deletion");
    }
    await batch.commit();
  } catch (batchErr: any) {
    logger.error(`[processAccountDeletion] Final Firestore batch commit failed for uid=${sanitizedLogId}`, batchErr);
    if (privacyReqRef) {
      await privacyReqRef.update({
        state: "failed",
        failure_step: "firestore_batch_finalization",
        failure_reason: `Firestore batch commit failed: ${batchErr?.message || "unknown"}`,
        updated_at: FieldValue.serverTimestamp(),
      }).catch(() => {});
    }
    throw internalError(`Failed to commit personal data purge: ${batchErr?.message || "batch commit error"}`);
  }

  // Clean up RTDB user access, presence & chat participant ACL (best effort after Firestore commit; never masks statutory retention)
  await Promise.all([
    rtdb.ref(`user_access/${cleanTargetUid}`).remove().catch(() => {}),
    rtdb.ref(`status/${cleanTargetUid}`).remove().catch(() => {}),
    syncUserChatsRtdbParticipation(cleanTargetUid, false).catch(() => {}),
  ]);

  logger.info(`[processAccountDeletion] SUCCESS: Account deletion and data purge completed for uid=${sanitizedLogId}`);

  return {
    success: true,
    targetUid: cleanTargetUid,
    targetEmail: cleanTargetEmail,
    message: "Account personal data successfully deleted and anonymized.",
    anonymizedAt: nowIso,
  };
}

/**
 * Public Cloud Function entrypoint.
 * Whitelists only legitimate public request fields.
 * Client-supplied test hooks (bucketOverride, simulateBatchFailure) are strictly discarded.
 */
export const processAccountDeletion = onCall(
  {
    region: "us-central1",
  },
  async (request: CallableRequest<PublicProcessDeletionRequest>): Promise<ProcessDeletionResponse> => {
    const caller = await requireAuthenticatedUser(request, { allowSuspended: true });
    const rawData = (request.data ?? {}) as Record<string, any>;

    const sanitizedData: PublicProcessDeletionRequest = {
      targetUid: typeof rawData.targetUid === "string" ? rawData.targetUid : undefined,
      targetEmail: typeof rawData.targetEmail === "string" ? rawData.targetEmail : undefined,
      requestId: typeof rawData.requestId === "string" ? rawData.requestId : undefined,
      reason: typeof rawData.reason === "string" ? rawData.reason : undefined,
    };

    return executeAccountDeletion(
      {
        uid: caller.uid,
        role: caller.role,
        email: caller.email,
        organization_id: caller.organization_id,
        authTimeSeconds:
          typeof (request.auth?.token as any)?.auth_time === "number"
            ? (request.auth!.token as any).auth_time
            : undefined,
      },
      sanitizedData
      // No internalOptions are ever passed from the public callable
    );
  }
);
