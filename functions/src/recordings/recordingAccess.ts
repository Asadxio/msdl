/**
 * Secure Dars Recording Playback, Publishing, Deletion & Protected Media Access (WS08 + Phase 2)
 *
 * Addresses:
 * 1. Replaces long-lived unauthenticated getDownloadURL bearer tokens with short-lived
 *    15-minute V4 Signed URLs across recordings, chat attachments, submissions, credentials, and payment proofs.
 * 2. Fails closed in production when V4 signing is unavailable (never leaking unrevoked legacy token URLs).
 * 3. Revokes download tokens immediately when unpublishing or deleting a recording.
 * 4. Atomic Storage-before-Firestore deletion so cloud audio blobs are never orphaned.
 */
import { https, logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import { randomUUID } from "crypto";
import { db, storage, DEFAULT_STORAGE_BUCKET } from "../config/admin";
import { requireAuthenticatedUser } from "../auth/verifyAuth";
import { assertTenantMember } from "../shared/tenantAuth";
import { invalidArgumentError, notFoundError, permissionDeniedError, internalError } from "../shared/errors";

function getRecordingBucket() {
  const bucketName =
    process.env.FIREBASE_STORAGE_BUCKET ||
    storage.app?.options?.storageBucket ||
    DEFAULT_STORAGE_BUCKET;
  return storage.bucket(bucketName);
}

function isRunningInEmulator(): boolean {
  return (
    process.env.FUNCTIONS_EMULATOR === "true" ||
    Boolean(process.env.FIREBASE_STORAGE_EMULATOR_HOST) ||
    Boolean(process.env.FIRESTORE_EMULATOR_HOST)
  );
}

async function isAssignedTeacherForCourse(uid: string, courseId: string): Promise<boolean> {
  if (!courseId) return false;
  const [courseSnap, teacherSnap] = await Promise.all([
    db.collection("courses").doc(courseId).get(),
    db.collection("teachers").doc(uid).get(),
  ]);
  if (courseSnap.exists) {
    const cData = courseSnap.data() || {};
    if (cData.teacher_id === uid) return true;
    if (Array.isArray(cData.assigned_teachers) && cData.assigned_teachers.includes(uid)) {
      return true;
    }
  }
  if (teacherSnap.exists) {
    const tData = teacherSnap.data() || {};
    if (Array.isArray(tData.assigned_courses) && tData.assigned_courses.includes(courseId)) return true;
    if (Array.isArray(tData.courses) && tData.courses.includes(courseId)) return true;
  }
  return false;
}

export function extractFirebaseStoragePath(rawUrl: string): string {
  const clean = String(rawUrl || "").trim();
  if (!clean) return "";
  try {
    const parsed = new URL(clean);
    const isFirebaseHost =
      parsed.hostname === "firebasestorage.googleapis.com" ||
      parsed.hostname.endsWith(".firebasestorage.app");
    if (!isFirebaseHost) return "";
    const marker = "/o/";
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return "";
    const encoded = parsed.pathname.slice(idx + marker.length);
    const decoded = decodeURIComponent(encoded).replace(/^\/+/, "");
    return decoded && !decoded.includes("..") ? decoded : "";
  } catch {
    return "";
  }
}

async function mintShortLivedSignedReadUrl(
  storagePath: string
): Promise<{ url: string; expiresAtMs: number; mode: "v4_signed_url" | "emulator_signed_fallback" }> {
  const cleanPath = storagePath.replace(/^\/+/, "");
  const file = getRecordingBucket().file(cleanPath);
  const [exists] = await file.exists();
  if (!exists) {
    throw notFoundError("Requested media file no longer exists in storage.");
  }

  const expiresAtMs = Date.now() + 15 * 60 * 1000;
  try {
    const [signedUrl] = await file.getSignedUrl({
      version: "v4",
      action: "read",
      expires: expiresAtMs,
    });
    return { url: signedUrl, expiresAtMs, mode: "v4_signed_url" };
  } catch (signErr: any) {
    // Only local Firebase Emulators lack IAM signBlob credentials.
    // Production ALWAYS fails closed rather than returning unrevoked token URLs.
    if (isRunningInEmulator()) {
      const emulatorHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST || "127.0.0.1:9199";
      const bucketName = getRecordingBucket().name;
      const token = randomUUID();
      return {
        url: `http://${emulatorHost}/v0/b/${bucketName}/o/${encodeURIComponent(cleanPath)}?alt=media&token=${token}`,
        expiresAtMs,
        mode: "emulator_signed_fallback",
      };
    }
    logger.error(`[mintShortLivedSignedReadUrl] Signed URL generation failed closed: ${signErr?.message}`);
    throw internalError("Secure media stream signing is currently unavailable.");
  }
}

/**
 * Authorize caller and issue a short-lived playback URL (15 min V4 Signed URL).
 */
export const getRecordingPlaybackUrl = https.onCall(
  { region: "us-central1" },
  async (request) => {
    const caller = await requireAuthenticatedUser(request);
    const recordingId = typeof request.data?.recordingId === "string" ? request.data.recordingId.trim() : "";
    if (!recordingId) {
      throw invalidArgumentError("recordingId is required.");
    }

    const recSnap = await db.collection("recordings").doc(recordingId).get();
    if (!recSnap.exists) {
      throw notFoundError("Recording not found.");
    }
    const rec = recSnap.data()!;
    const orgId = typeof rec.organization_id === "string" && rec.organization_id.trim()
      ? rec.organization_id.trim()
      : "mslb-main";

    const membership = await assertTenantMember(
      caller.uid,
      caller.email,
      orgId,
      ["student", "teacher", "assistant_teacher", "moderator", "admin", "super_admin"],
      {
        emailVerified: caller.emailVerified,
        customClaims: request.auth?.token as Record<string, unknown> | undefined,
      }
    );

    const isAdmin = membership.role === "admin" || membership.role === "super_admin";
    const isTeacher =
      membership.role === "teacher" ||
      membership.role === "assistant_teacher";
    const isOwner = rec.teacher_id === caller.uid;
    const isCoTeacher = await isAssignedTeacherForCourse(
      caller.uid,
      typeof rec.course_id === "string" ? rec.course_id : ""
    );

    const isPublished =
      rec.is_published === true ||
      rec.status === "published" ||
      rec.recording_status === "published";
    const isDeleted = rec.is_deleted === true || rec.status === "deleted";

    if (isDeleted && !isAdmin) {
      throw notFoundError("Recording is no longer available.");
    }

    if (!isAdmin && !isOwner && !isCoTeacher) {
      if (!isPublished) {
        throw permissionDeniedError("This recording has not been published.");
      }
      if (!isTeacher) {
        const courseId = typeof rec.course_id === "string" ? rec.course_id.trim() : "";
        if (!courseId) {
          throw permissionDeniedError("Recording has no course association.");
        }
        const enrollSnap = await db.collection("enrollments").doc(`${caller.uid}:${courseId}`).get();
        if (!enrollSnap.exists || enrollSnap.data()?.status !== "active") {
          throw permissionDeniedError("Active course enrollment is required to access this recording.");
        }
      }
    }

    const storagePath = typeof rec.storage_path === "string" ? rec.storage_path.trim() : "";
    if (!storagePath) {
      const legacyUrl = typeof rec.file_url === "string" ? rec.file_url.trim() : "";
      if (!legacyUrl) {
        throw notFoundError("Recording audio URL is missing.");
      }
      const extractedFirebasePath = extractFirebaseStoragePath(legacyUrl);
      if (extractedFirebasePath) {
        return mintShortLivedSignedReadUrl(extractedFirebasePath);
      }
      logger.warn(`[getRecordingPlaybackUrl] Recording ${recordingId} lacks storage_path; external legacy URL flagged for migration.`);
      return { url: legacyUrl, expiresAtMs: Date.now() + 15 * 60 * 1000, mode: "legacy_external_url" };
    }

    return mintShortLivedSignedReadUrl(storagePath);
  }
);

export type ProtectedMediaType = "chat_media" | "submission" | "credential" | "payment_proof";

export interface GetProtectedMediaUrlRequest {
  mediaType: ProtectedMediaType;
  resourceId: string;
  storagePath: string;
}

/**
 * Issues 15-minute short-lived signed URLs for private chat attachments,
 * student assignment submissions, teacher credentials, and payment proofs.
 */
export const getProtectedMediaUrl = https.onCall(
  { region: "us-central1" },
  async (request: https.CallableRequest<GetProtectedMediaUrlRequest>) => {
    const caller = await requireAuthenticatedUser(request);
    const mediaType = request.data?.mediaType;
    const resourceId = typeof request.data?.resourceId === "string" ? request.data.resourceId.trim() : "";
    const storagePath = typeof request.data?.storagePath === "string" ? request.data.storagePath.trim().replace(/^\/+/, "") : "";

    if (!mediaType || !resourceId || !storagePath || storagePath.includes("..")) {
      throw invalidArgumentError("mediaType, resourceId, and valid storagePath are required.");
    }

    const authContext = {
      emailVerified: caller.emailVerified,
      customClaims: request.auth?.token as Record<string, unknown> | undefined,
    };

    if (mediaType === "chat_media") {
      if (!storagePath.startsWith(`chat_media/${resourceId}/`)) {
        throw permissionDeniedError("Storage path does not match chat scope.");
      }
      const chatSnap = await db.collection("chats").doc(resourceId).get();
      if (!chatSnap.exists) throw notFoundError("Chat not found.");
      const chatData = chatSnap.data()!;
      const orgId = typeof chatData.organization_id === "string" && chatData.organization_id.trim()
        ? chatData.organization_id.trim()
        : "mslb-main";
      const member = await assertTenantMember(
        caller.uid,
        caller.email,
        orgId,
        ["student", "teacher", "assistant_teacher", "moderator", "admin", "super_admin"],
        authContext
      );
      const participants: string[] = Array.isArray(chatData.participants) ? chatData.participants : [];
      if (!participants.includes(caller.uid) && member.role !== "admin" && member.role !== "super_admin") {
        throw permissionDeniedError("You are not a participant of this chat.");
      }
      return mintShortLivedSignedReadUrl(storagePath);
    }

    if (mediaType === "submission") {
      const subSnap = await db.collection("submissions").doc(resourceId).get();
      if (!subSnap.exists) throw notFoundError("Submission not found.");
      const subData = subSnap.data()!;
      const orgId = typeof subData.organization_id === "string" && subData.organization_id.trim()
        ? subData.organization_id.trim()
        : "mslb-main";
      const member = await assertTenantMember(
        caller.uid,
        caller.email,
        orgId,
        ["student", "teacher", "assistant_teacher", "moderator", "admin", "super_admin"],
        authContext
      );
      const isOwner = subData.user_id === caller.uid;
      const isAdmin = member.role === "admin" || member.role === "super_admin";
      const isCourseTeacher =
        (member.role === "teacher" || member.role === "assistant_teacher") &&
        (await isAssignedTeacherForCourse(caller.uid, typeof subData.course_id === "string" ? subData.course_id : ""));
      if (!isOwner && !isAdmin && !isCourseTeacher) {
        throw permissionDeniedError("Not authorized to access this submission attachment.");
      }
      const recordedPath =
        (typeof subData.storage_path === "string" && subData.storage_path.trim().replace(/^\/+/, "")) ||
        (typeof subData.file_path === "string" && subData.file_path.trim().replace(/^\/+/, "")) ||
        "";
      const submitterUid = typeof subData.user_id === "string" ? subData.user_id.trim() : "";
      const pathMatchesSubmission =
        (recordedPath ? storagePath === recordedPath : false) ||
        (Boolean(submitterUid) &&
          (storagePath.startsWith(`assignment_submissions/${submitterUid}/`) ||
            storagePath.startsWith(`organizations/${orgId}/submissions/${submitterUid}/`)));
      if (!pathMatchesSubmission) {
        throw permissionDeniedError("Storage path does not match submission ownership scope.");
      }
      return mintShortLivedSignedReadUrl(storagePath);
    }

    if (mediaType === "credential") {
      if (!storagePath.startsWith(`teacher_credentials/${resourceId}/`)) {
        throw permissionDeniedError("Storage path does not match teacher credential scope.");
      }
      if (resourceId !== caller.uid) {
        const targetSnap = await db.collection("users").doc(resourceId).get();
        const targetOrg =
          targetSnap.exists && typeof targetSnap.data()?.organization_id === "string"
            ? targetSnap.data()!.organization_id.trim()
            : "mslb-main";
        await assertTenantMember(caller.uid, caller.email, targetOrg, ["admin", "super_admin"], authContext);
      }
      return mintShortLivedSignedReadUrl(storagePath);
    }

    if (mediaType === "payment_proof") {
      const paySnap = await db.collection("payments").doc(resourceId).get();
      if (!paySnap.exists) throw notFoundError("Payment record not found.");
      const payData = paySnap.data()!;
      const orgId = typeof payData.organization_id === "string" && payData.organization_id.trim()
        ? payData.organization_id.trim()
        : "mslb-main";
      const member = await assertTenantMember(
        caller.uid,
        caller.email,
        orgId,
        ["student", "teacher", "assistant_teacher", "moderator", "admin", "super_admin"],
        authContext
      );
      if (payData.user_id !== caller.uid && member.role !== "admin" && member.role !== "super_admin") {
        throw permissionDeniedError("Not authorized to access this payment proof.");
      }
      const recordedProofPath =
        (typeof payData.proof_path === "string" && payData.proof_path.trim().replace(/^\/+/, "")) ||
        (typeof payData.storage_path === "string" && payData.storage_path.trim().replace(/^\/+/, "")) ||
        "";
      const payerUid = typeof payData.user_id === "string" ? payData.user_id.trim() : "";
      const pathMatchesProof =
        (recordedProofPath ? storagePath === recordedProofPath : false) ||
        (Boolean(payerUid) && storagePath.startsWith(`organizations/${orgId}/payment_proofs/${payerUid}/`));
      if (!pathMatchesProof) {
        throw permissionDeniedError("Storage path does not match payment proof ownership scope.");
      }
      return mintShortLivedSignedReadUrl(storagePath);
    }

    throw invalidArgumentError(`Unsupported mediaType: ${String(mediaType)}`);
  }
);

/**
 * Publish or unpublish a recording and rotate/revoke its Storage download token
 * on unpublish so previously copied URLs cease to work immediately.
 */
export const setRecordingPublishState = https.onCall(
  { region: "us-central1" },
  async (request) => {
    const caller = await requireAuthenticatedUser(request);
    const recordingId = typeof request.data?.recordingId === "string" ? request.data.recordingId.trim() : "";
    const isPublished = Boolean(request.data?.isPublished);

    if (!recordingId) {
      throw invalidArgumentError("recordingId is required.");
    }

    const recRef = db.collection("recordings").doc(recordingId);
    const recSnap = await recRef.get();
    if (!recSnap.exists) {
      throw notFoundError("Recording not found.");
    }

    const rec = recSnap.data()!;
    const orgId = typeof rec.organization_id === "string" && rec.organization_id.trim()
      ? rec.organization_id.trim()
      : "mslb-main";

    const membership = await assertTenantMember(
      caller.uid,
      caller.email,
      orgId,
      ["teacher", "assistant_teacher", "admin", "super_admin"],
      {
        emailVerified: caller.emailVerified,
        customClaims: request.auth?.token as Record<string, unknown> | undefined,
      }
    );

    const isAdmin = membership.role === "admin" || membership.role === "super_admin";
    const isOwner = rec.teacher_id === caller.uid;
    const isCoTeacher = await isAssignedTeacherForCourse(
      caller.uid,
      typeof rec.course_id === "string" ? rec.course_id : ""
    );

    if (!isAdmin && !isOwner && !isCoTeacher) {
      throw permissionDeniedError("Only the recording owner, assigned course teacher, or admin can change publication state.");
    }

    const storagePath = typeof rec.storage_path === "string" ? rec.storage_path.trim() : "";

    if (storagePath) {
      try {
        const file = getRecordingBucket().file(storagePath);
        const [exists] = await file.exists();
        if (exists) {
          // Always clear persistent download tokens; playback relies exclusively on short-lived signed URLs
          await file.setMetadata({
            metadata: { firebaseStorageDownloadTokens: "" },
          });
        }
      } catch (err: any) {
        logger.warn(`[setRecordingPublishState] Metadata token revocation warning: ${err?.message}`);
      }
    }

    const now = FieldValue.serverTimestamp();
    await recRef.update({
      is_published: isPublished,
      status: isPublished ? "published" : "uploaded",
      recording_status: isPublished ? "published" : "uploaded",
      visibility: isPublished ? "enrolled_students" : "private",
      published_at: isPublished ? now : null,
      ...(storagePath ? { file_url: "" } : {}),
      updated_at: now,
    });

    return { success: true, isPublished };
  }
);

/**
 * Securely delete a recording: removes Cloud Storage object FIRST (with ignoreNotFound),
 * then deletes Firestore metadata doc so no storage blobs are orphaned.
 */
export const deleteRecordingSecurely = https.onCall(
  { region: "us-central1" },
  async (request) => {
    const caller = await requireAuthenticatedUser(request);
    const recordingId = typeof request.data?.recordingId === "string" ? request.data.recordingId.trim() : "";
    if (!recordingId) {
      throw invalidArgumentError("recordingId is required.");
    }

    const recRef = db.collection("recordings").doc(recordingId);
    const recSnap = await recRef.get();
    if (!recSnap.exists) {
      throw notFoundError("Recording not found.");
    }

    const rec = recSnap.data()!;
    const orgId = typeof rec.organization_id === "string" && rec.organization_id.trim()
      ? rec.organization_id.trim()
      : "mslb-main";

    const membership = await assertTenantMember(
      caller.uid,
      caller.email,
      orgId,
      ["teacher", "assistant_teacher", "admin", "super_admin"],
      {
        emailVerified: caller.emailVerified,
        customClaims: request.auth?.token as Record<string, unknown> | undefined,
      }
    );

    const isAdmin = membership.role === "admin" || membership.role === "super_admin";
    const isOwner = rec.teacher_id === caller.uid;
    const isCoTeacher = await isAssignedTeacherForCourse(
      caller.uid,
      typeof rec.course_id === "string" ? rec.course_id : ""
    );

    if (!isAdmin && !isOwner && !isCoTeacher) {
      throw permissionDeniedError("Only the recording owner, assigned course teacher, or admin can delete this recording.");
    }

    const storagePath = typeof rec.storage_path === "string" ? rec.storage_path.trim() : "";
    let storageDeleted = false;
    if (storagePath) {
      const file = getRecordingBucket().file(storagePath);
      await file.delete({ ignoreNotFound: true });
      storageDeleted = true;
    }

    await recRef.delete();

    logger.info(`[deleteRecordingSecurely] uid=${caller.uid} recordingId=${recordingId} storageDeleted=${storageDeleted}`);
    return { success: true, firestoreDeleted: true, storageDeleted };
  }
);
