/**
 * Authoritative Server-Side Attendance Batch Marking (WS12)
 *
 * Replaces large client-side writeBatch loops (which exceed Firestore's
 * 20 cross-document rule read cap) with a single authenticated Cloud Function
 * that verifies teacher/admin role, organization status/membership, course
 * assignment, and student eligibility once per invocation.
 */
import { https, logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../config/admin";
import { requireAuthenticatedUser } from "../auth/verifyAuth";
import { assertTenantMember } from "../shared/tenantAuth";
import { invalidArgumentError, notFoundError, permissionDeniedError } from "../shared/errors";

interface MarkBatchEntry {
  userId: string;
  userName?: string;
  userEmail?: string;
  status?: "present" | "absent";
}

interface MarkCourseAttendanceBatchInput {
  courseId?: string;
  date: string;
  status?: "present" | "absent";
  organizationId?: string;
  liveClassId?: string;
  markedBy?: "teacher" | "admin" | "live_class";
  students: MarkBatchEntry[];
}

function getAttendanceDocId(userId: string, date: string, courseId: string): string {
  const safeUid = userId.replace(/[^a-zA-Z0-9_-]/g, "");
  const safeDate = date.replace(/[^0-9-]/g, "");
  const safeCourse = (courseId || "general").trim().replace(/[^a-zA-Z0-9_-]/g, "") || "general";
  return `att_${safeUid}_${safeDate}_${safeCourse}`;
}

async function isTeacherAssignedToCourseServer(
  uid: string,
  courseId: string,
  courseData: FirebaseFirestore.DocumentData | undefined
): Promise<boolean> {
  if (!courseId || courseId === "general") {
    return true;
  }
  if (courseData) {
    if (courseData.teacher_id === uid) return true;
    if (Array.isArray(courseData.assigned_teachers) && courseData.assigned_teachers.includes(uid)) {
      return true;
    }
  }
  const teacherSnap = await db.collection("teachers").doc(uid).get();
  if (teacherSnap.exists) {
    const tData = teacherSnap.data() || {};
    if (Array.isArray(tData.assigned_courses) && tData.assigned_courses.includes(courseId)) return true;
    if (Array.isArray(tData.courses) && tData.courses.includes(courseId)) return true;
  }
  return false;
}

async function resolveUserOrgMembership(
  uid: string,
  targetOrgId: string
): Promise<{ belongs: boolean; role: string; status: string }> {
  const userSnap = await db.collection("users").doc(uid).get();
  if (!userSnap.exists) {
    return { belongs: false, role: "", status: "" };
  }
  const uData = userSnap.data() || {};
  const role = String(uData.role || "student");
  const status = String(uData.status || "pending");
  const userOrg = typeof uData.organization_id === "string" && uData.organization_id.trim()
    ? uData.organization_id.trim()
    : "mslb-main";

  const [colonDoc, underscoreDoc] = await Promise.all([
    db.collection("organization_memberships").doc(`${targetOrgId}:${uid}`).get(),
    db.collection("organization_memberships").doc(`${targetOrgId}_${uid}`).get(),
  ]);

  if (colonDoc.exists || underscoreDoc.exists) {
    const mData = (colonDoc.exists ? colonDoc.data() : underscoreDoc.data()) || {};
    const mStatus = String(mData.status || "active");
    return {
      belongs: mStatus === "active",
      role,
      status,
    };
  }

  return {
    belongs: userOrg === targetOrgId,
    role,
    status,
  };
}

export const markCourseAttendanceBatch = https.onCall(
  { region: "us-central1" },
  async (request) => {
    const caller = await requireAuthenticatedUser(request);
    const data = (request.data || {}) as MarkCourseAttendanceBatchInput;

    const date = typeof data.date === "string" ? data.date.trim() : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw invalidArgumentError("Valid date (YYYY-MM-DD) is required.");
    }

    const defaultStatus = data.status === "absent" ? "absent" : "present";
    const rawCourseId = typeof data.courseId === "string" ? data.courseId.trim() : "";
    const effectiveCourseId = rawCourseId || "general";
    const liveClassId = typeof data.liveClassId === "string" ? data.liveClassId.trim().slice(0, 128) : "";

    if (!Array.isArray(data.students) || data.students.length === 0) {
      throw invalidArgumentError("At least one student entry is required.");
    }
    if (data.students.length > 500) {
      throw invalidArgumentError("Maximum 500 students per batch invocation.");
    }

    // Resolve authoritative organization from course when courseId != general
    let courseData: FirebaseFirestore.DocumentData | undefined;
    let authoritativeOrgId =
      typeof data.organizationId === "string" && data.organizationId.trim()
        ? data.organizationId.trim()
        : caller.organization_id || "mslb-main";

    if (effectiveCourseId !== "general") {
      const courseSnap = await db.collection("courses").doc(effectiveCourseId).get();
      if (!courseSnap.exists) {
        throw notFoundError(`Course '${effectiveCourseId}' not found.`);
      }
      courseData = courseSnap.data()!;
      authoritativeOrgId =
        typeof courseData.organization_id === "string" && courseData.organization_id.trim()
          ? courseData.organization_id.trim()
          : "mslb-main";
      if (data.organizationId && data.organizationId.trim() !== authoritativeOrgId) {
        throw permissionDeniedError("Course organization mismatch.");
      }
    }

    // Verify caller membership and role in authoritative organization
    const membership = await assertTenantMember(
      caller.uid,
      caller.email,
      authoritativeOrgId,
      ["teacher", "assistant_teacher", "admin", "super_admin"]
    );

    const isOrgAdmin = membership.role === "admin" || membership.role === "super_admin";
    if (!isOrgAdmin) {
      const assigned = await isTeacherAssignedToCourseServer(caller.uid, effectiveCourseId, courseData);
      if (!assigned) {
        throw permissionDeniedError("You are not assigned to mark attendance for this course.");
      }
    }

    // Deduplicate student IDs to prevent redundant/duplicate attendance documents
    const dedupedStudents = new Map<string, MarkBatchEntry>();
    for (const entry of data.students) {
      const uid = typeof entry?.userId === "string" ? entry.userId.trim() : "";
      if (!uid || uid.length > 128) continue;
      if (!dedupedStudents.has(uid)) {
        dedupedStudents.set(uid, entry);
      }
    }

    const callerSnap = await db.collection("users").doc(caller.uid).get();
    const callerName =
      (callerSnap.exists && callerSnap.data()?.name) ||
      caller.email ||
      (isOrgAdmin ? "Admin" : "Ustaadha");

    const markedBySource: "teacher" | "admin" | "live_class" =
      data.markedBy === "live_class"
        ? "live_class"
        : isOrgAdmin
        ? "admin"
        : "teacher";

    const eligibleWrites: Array<{
      docRef: FirebaseFirestore.DocumentReference;
      payload: Record<string, any>;
    }> = [];
    const skipped: Array<{ userId: string; reason: string }> = [];

    const entries = Array.from(dedupedStudents.values());
    // Validate each student against org membership + active enrollment (for non-general courses)
    for (const entry of entries) {
      const uid = entry.userId.trim();
      const memberCheck = await resolveUserOrgMembership(uid, authoritativeOrgId);
      if (!memberCheck.belongs || memberCheck.role !== "student") {
        skipped.push({ userId: uid, reason: "not_org_student" });
        continue;
      }
      if (
        memberCheck.status &&
        !["approved", "active", "pending", "trial", "enrolled"].includes(memberCheck.status)
      ) {
        skipped.push({ userId: uid, reason: "inactive_student_status" });
        continue;
      }

      if (effectiveCourseId !== "general") {
        const enrollId = `${uid}:${effectiveCourseId}`;
        const enrollSnap = await db.collection("enrollments").doc(enrollId).get();
        const isEnrolled =
          enrollSnap.exists && enrollSnap.data()?.status === "active";
        // Backward-compatibility: only enforce enrollment strictly if enrollments exist for the course
        if (!isEnrolled) {
          // Check legacy student enrollment on enrollments query? If a course has active enrollments, enforce it
          const anyCourseEnrollSnap = await db
            .collection("enrollments")
            .where("course_id", "==", effectiveCourseId)
            .where("status", "==", "active")
            .limit(1)
            .get();
          if (!anyCourseEnrollSnap.empty) {
            skipped.push({ userId: uid, reason: "not_enrolled_in_course" });
            continue;
          }
        }
      }

      const docId = getAttendanceDocId(uid, date, effectiveCourseId);
      const docRef = db.collection("attendance").doc(docId);
      const status = entry.status === "absent" ? "absent" : defaultStatus;

      const payload: Record<string, any> = {
        user_id: uid,
        user_name: (entry.userName || "Student").slice(0, 120),
        user_email: (entry.userEmail || "").slice(0, 160),
        date,
        status,
        marked_by: markedBySource,
        marked_by_uid: caller.uid,
        marked_by_name: String(callerName).slice(0, 120),
        course_id: effectiveCourseId,
        organization_id: authoritativeOrgId,
        marked_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
      };
      if (liveClassId) {
        payload.live_class_id = liveClassId;
      }

      eligibleWrites.push({ docRef, payload });
    }

    // Commit in Firestore-safe batches of 250 with merge:true (preserving created_at & prior fields)
    const BATCH_LIMIT = 250;
    let markedCount = 0;
    for (let i = 0; i < eligibleWrites.length; i += BATCH_LIMIT) {
      const slice = eligibleWrites.slice(i, i + BATCH_LIMIT);
      const batch = db.batch();
      for (const item of slice) {
        batch.set(item.docRef, item.payload, { merge: true });
      }
      await batch.commit();
      markedCount += slice.length;
    }

    logger.info(
      `[markCourseAttendanceBatch] uid=${caller.uid} org=${authoritativeOrgId} course=${effectiveCourseId} date=${date} marked=${markedCount} skipped=${skipped.length}`
    );

    return {
      success: true,
      markedCount,
      skippedCount: skipped.length,
      skipped: skipped.slice(0, 20),
    };
  }
);
