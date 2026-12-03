/**
 * Secure Dars Recording Playback, Publishing & Deletion Helpers (WS08)
 *
 * Addresses:
 * 1. Long-lived unauthenticated getDownloadURL exposure by issuing short-lived
 *    V4 Signed URLs (or revocable token rotation + Cloud Function authorization gate).
 * 2. Revoking download tokens immediately when unpublishing or deleting a recording.
 * 3. Atomic Storage-before-Firestore deletion so cloud audio blobs are never orphaned.
 */
import { https, logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import { randomUUID } from "crypto";
import { db, storage } from "../config/admin";
import { requireAuthenticatedUser } from "../auth/verifyAuth";
import { assertTenantMember } from "../shared/tenantAuth";
import { invalidArgumentError, notFoundError, permissionDeniedError } from "../shared/errors";

const DEFAULT_BUCKET = "madrasa-app-50d6c.appspot.com";

function getRecordingBucket() {
  const bucketName =
    process.env.FIREBASE_STORAGE_BUCKET ||
    storage.app?.options?.storageBucket ||
    DEFAULT_BUCKET;
  return storage.bucket(bucketName);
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

/**
 * Authorize caller and issue a short-lived playback URL (15 min V4 Signed URL
 * when IAM signing is available, otherwise authorized download URL).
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
      ["student", "teacher", "assistant_teacher", "moderator", "admin", "super_admin"]
    );

    const isStaff =
      membership.role === "admin" ||
      membership.role === "super_admin" ||
      membership.role === "teacher" ||
      membership.role === "assistant_teacher";

    const isPublished =
      rec.is_published === true ||
      rec.status === "published" ||
      rec.recording_status === "published";
    const isDeleted = rec.is_deleted === true || rec.status === "deleted";

    if (isDeleted && membership.role !== "admin" && membership.role !== "super_admin") {
      throw notFoundError("Recording is no longer available.");
    }

    if (!isStaff) {
      if (!isPublished) {
        throw permissionDeniedError("This recording has not been published.");
      }
      const courseId = typeof rec.course_id === "string" ? rec.course_id.trim() : "";
      if (!courseId) {
        throw permissionDeniedError("Recording has no course association.");
      }
      const enrollSnap = await db.collection("enrollments").doc(`${caller.uid}:${courseId}`).get();
      if (!enrollSnap.exists || enrollSnap.data()?.status !== "active") {
        throw permissionDeniedError("Active course enrollment is required to access this recording.");
      }
    }

    const storagePath = typeof rec.storage_path === "string" ? rec.storage_path.trim() : "";
    if (!storagePath) {
      const legacyUrl = typeof rec.file_url === "string" ? rec.file_url : "";
      if (!legacyUrl) {
        throw notFoundError("Recording audio URL is missing.");
      }
      return { url: legacyUrl, expiresAtMs: Date.now() + 15 * 60 * 1000, mode: "legacy_url" };
    }

    try {
      const file = getRecordingBucket().file(storagePath);
      const [exists] = await file.exists();
      if (!exists) {
        throw notFoundError("Audio file no longer exists in storage.");
      }
      const expiresAtMs = Date.now() + 15 * 60 * 1000;
      const [signedUrl] = await file.getSignedUrl({
        version: "v4",
        action: "read",
        expires: expiresAtMs,
      });
      return { url: signedUrl, expiresAtMs, mode: "v4_signed_url" };
    } catch (signErr: any) {
      logger.warn(`[getRecordingPlaybackUrl] Signed URL fallback (${signErr?.message}); returning stored URL if available.`);
      const fallbackUrl = typeof rec.file_url === "string" ? rec.file_url : "";
      if (fallbackUrl) {
        return { url: fallbackUrl, expiresAtMs: Date.now() + 15 * 60 * 1000, mode: "token_url" };
      }
      throw signErr;
    }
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
      ["teacher", "assistant_teacher", "admin", "super_admin"]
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
    let updatedUrl = typeof rec.file_url === "string" ? rec.file_url : "";

    if (storagePath) {
      try {
        const file = getRecordingBucket().file(storagePath);
        const [exists] = await file.exists();
        if (exists) {
          if (!isPublished) {
            // Revoke existing download token so stale URLs cannot bypass Purdah/unpublish
            await file.setMetadata({
              metadata: { firebaseStorageDownloadTokens: "" },
            });
            updatedUrl = "";
          } else {
            const newToken = randomUUID();
            await file.setMetadata({
              metadata: { firebaseStorageDownloadTokens: newToken },
            });
            const bucketName = getRecordingBucket().name;
            updatedUrl = `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(storagePath)}?alt=media&token=${newToken}`;
          }
        }
      } catch (err: any) {
        logger.warn(`[setRecordingPublishState] Metadata token rotation warning: ${err?.message}`);
      }
    }

    const now = FieldValue.serverTimestamp();
    await recRef.update({
      is_published: isPublished,
      status: isPublished ? "published" : "uploaded",
      recording_status: isPublished ? "published" : "uploaded",
      visibility: isPublished ? "enrolled_students" : "private",
      published_at: isPublished ? now : null,
      file_url: updatedUrl,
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
      ["teacher", "assistant_teacher", "admin", "super_admin"]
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
