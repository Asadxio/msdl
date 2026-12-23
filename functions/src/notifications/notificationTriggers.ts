/**
 * MSLB Automated Event Notification Triggers — Cloud Functions v2
 *
 * Automatically triggers server-authoritative push & in-app notifications on:
 * 1. User Approval (onDocumentUpdated users/{userId}):
 *    When status becomes 'approved', notifies the student.
 * 2. Assignment Submission & Review (onDocumentWritten submissions/{submissionId}):
 *    - On create: notifies the assigned course teacher.
 *    - On review: notifies the student with grade & feedback.
 * 3. Live Class Started (onDocumentWritten live_classes/{classId}):
 *    - When status transitions to 'live', notifies all enrolled students.
 */
import { logger } from "firebase-functions/v2";
import { onDocumentCreated, onDocumentUpdated, onDocumentWritten } from "firebase-functions/v2/firestore";
import { FieldValue, QueryDocumentSnapshot } from "firebase-admin/firestore";
import { auth, db } from "../config/admin";
import { collections } from "../shared/firestore";
import { deliverPushNotificationInternal } from "./sendNotification";
import { filterEligibleRecipients } from "./notificationPreferences";

async function getActiveEnrolledUidsForCourse(courseId: string, organizationId?: string, maxDocs = 5000): Promise<string[]> {
  const uidSet = new Set<string>();
  const pageSize = 500;
  let lastDoc: QueryDocumentSnapshot | null = null;
  let fetched = 0;

  while (fetched < maxDocs) {
    let q = collections.enrollments()
      .where("course_id", "==", courseId)
      .where("status", "==", "active")
      .limit(pageSize);
    if (organizationId && organizationId !== "mslb-main") {
      q = collections.enrollments()
        .where("organization_id", "==", organizationId)
        .where("course_id", "==", courseId)
        .where("status", "==", "active")
        .limit(pageSize);
    }
    if (lastDoc) q = q.startAfter(lastDoc);
    const snap = await q.get();
    if (snap.empty) break;
    snap.docs.forEach((d) => {
      const uid = d.data()?.user_id;
      if (typeof uid === "string" && uid) uidSet.add(uid);
    });
    fetched += snap.docs.length;
    if (snap.docs.length < pageSize) break;
    lastDoc = snap.docs[snap.docs.length - 1];
  }

  return Array.from(uidSet);
}

// ─────────────────────────────────────────────────────────────────────────────
// Trigger 1: User Approval Trigger
// ─────────────────────────────────────────────────────────────────────────────
export const onUserApprovalTrigger = onDocumentUpdated(
  {
    document: "users/{userId}",
    region: "us-central1",
  },
  async (event) => {
    const beforeData = event.data?.before.data() || {};
    const afterData = event.data?.after.data() || {};
    const userId = event.params.userId;

    // Detect status transition to 'approved'
    if (beforeData.status !== "approved" && afterData.status === "approved") {
      logger.info(`[onUserApprovalTrigger] User ${userId} approved. Dispatching approval notification.`);

      const studentName = String(afterData.name || afterData.display_name || "طالبہ").trim();
      const title = "🌸 اکاؤنٹ منظور ہو گیا (Account Approved)";
      const body = `السلام علیکم ${studentName}! Your account has been approved. You can now access all features, courses, and classes.`;
      const route = "/(tabs)/courses";
      const dedupeId = `approval_push_${userId}`;
      const orgId = afterData.organization_id || "mslb-main";

      // 1. Deliver native FCM push (account approval bypasses quiet hours, respects explicit channel opt-out)
      const eligibleApprovalUids = await filterEligibleRecipients([userId], "announcements", { bypassQuietHours: true });
      if (eligibleApprovalUids.length > 0) {
        await deliverPushNotificationInternal({
          recipientUids: eligibleApprovalUids,
          title,
          body,
          channelId: "announcements",
          organizationId: orgId,
          sentByUid: "system",
          dedupeId,
          data: {
            type: "approval",
            route,
            user_id: userId,
          },
        }).catch((err) => logger.warn("[onUserApprovalTrigger] Push delivery error:", err));
      }

      // 2. Write in-app notification doc
      try {
        await collections.notifications().add({
          recipient_id: userId,
          user_id: userId,
          actor_id: "system",
          channel: "announcements",
          event: "account_approved",
          title,
          body,
          message: body,
          route,
          read: { [userId]: false },
          data: { route, type: "approval" },
          dedupe_id: dedupeId,
          organization_id: orgId,
          created_at: FieldValue.serverTimestamp(),
          created_at_ms: Date.now(),
        });
      } catch (err) {
        logger.warn("[onUserApprovalTrigger] Failed to write in-app notification:", err);
      }
    }
  }
);

// ─────────────────────────────────────────────────────────────────────────────
// Trigger 2: Assignment Submission & Review Trigger
// ─────────────────────────────────────────────────────────────────────────────
export const onSubmissionWrittenTrigger = onDocumentWritten(
  {
    document: "submissions/{submissionId}",
    region: "us-central1",
  },
  async (event) => {
    const beforeData = event.data?.before.exists ? event.data.before.data() : null;
    const afterData = event.data?.after.exists ? event.data.after.data() : null;
    const submissionId = event.params.submissionId;

    if (!afterData) return; // Deleted submission, no action

    // Event A: New Submission Created
    if (!beforeData) {
      const studentUid = afterData.user_id;
      const assignmentId = afterData.assignment_id;
      logger.info(`[onSubmissionWrittenTrigger] New submission ${submissionId} by student ${studentUid}`);

      try {
        // Resolve assignment & course
        const assignSnap = await collections.assignments().doc(assignmentId).get();
        if (!assignSnap.exists) return;
        const assignData = assignSnap.data()!;
        const courseId = assignData.course_id;

        // Resolve teacher(s)
        const courseSnap = await collections.courses().doc(courseId).get();
        if (!courseSnap.exists) return;
        const courseData = courseSnap.data()!;
        const teacherIds: string[] = [];
        if (courseData.teacher_id) teacherIds.push(courseData.teacher_id);
        if (Array.isArray(courseData.teachers)) {
          courseData.teachers.forEach((t: any) => {
            const tid = typeof t === "string" ? t : t?.id || t?.uid;
            if (tid && !teacherIds.includes(tid)) teacherIds.push(tid);
          });
        }

        if (teacherIds.length === 0) return;

        // Fetch student name
        const studentSnap = await collections.users().doc(studentUid).get();
        const studentName = studentSnap.exists ? studentSnap.data()?.name || "A student" : "A student";

        const title = "📝 New Assignment Submitted";
        const body = `${studentName} has submitted an assignment for "${courseData.name || "Course"}".`;
        const route = `/course/${courseId}`;
        const dedupeId = `sub_created_${submissionId}`;

        // Deliver push to eligible teacher(s) (respects assignments opt-out & quiet hours)
        const eligibleTeacherIds = await filterEligibleRecipients(teacherIds, "assignments");
        if (eligibleTeacherIds.length > 0) {
          await deliverPushNotificationInternal({
            recipientUids: eligibleTeacherIds,
            title,
            body,
            channelId: "academic",
            organizationId: courseData.organization_id || "mslb-main",
            sentByUid: studentUid,
            dedupeId,
            data: {
              type: "assignment_submitted",
              submission_id: submissionId,
              assignment_id: assignmentId,
              course_id: courseId,
              route,
            },
          });
        }

        // Write in-app notification doc for each teacher
        const targetOrg = courseData.organization_id || "mslb-main";
        await Promise.allSettled(
          teacherIds.map((tid) =>
            collections.notifications().add({
              recipient_id: tid,
              user_id: tid,
              actor_id: studentUid,
              channel: "assignments",
              event: "assignment_submitted",
              title,
              body,
              message: body,
              route,
              read: { [tid]: false },
              data: { submission_id: submissionId, course_id: courseId, route },
              dedupe_id: `${dedupeId}_${tid}`,
              organization_id: targetOrg,
              created_at: FieldValue.serverTimestamp(),
              created_at_ms: Date.now(),
            })
          )
        );
      } catch (err) {
        logger.error("[onSubmissionWrittenTrigger] Error notifying teacher on submission:", err);
      }
    }

    // Event B: Submission Reviewed / Graded
    if (beforeData && beforeData.status !== "reviewed" && afterData.status === "reviewed") {
      const studentUid = afterData.user_id;
      logger.info(`[onSubmissionWrittenTrigger] Submission ${submissionId} reviewed for student ${studentUid}`);

      try {
        const title = "🌟 Assignment Reviewed (سبق کا معائنہ)";
        const gradeStr = afterData.grade ? ` Marks: ${afterData.grade}.` : "";
        const body = `Your assignment has been reviewed by your Ustadha.${gradeStr} Open your lesson to see the feedback.`;
        const assignmentSnap = await collections.assignments().doc(afterData.assignment_id).get();
        const assignData = assignmentSnap.exists ? assignmentSnap.data() : null;
        const courseId = assignData?.course_id || "";
        const courseSnap = courseId ? await collections.courses().doc(courseId).get() : null;
        const targetOrg =
          courseSnap?.data()?.organization_id ||
          assignData?.organization_id ||
          afterData.organization_id ||
          "mslb-main";
        const route = courseId ? `/course/${courseId}` : "/(tabs)/courses";
        const dedupeId = `sub_reviewed_${submissionId}`;

        // Deliver push to eligible student (respects assignments opt-out & quiet hours)
        const eligibleStudentUids = await filterEligibleRecipients([studentUid], "assignments");
        if (eligibleStudentUids.length > 0) {
          await deliverPushNotificationInternal({
            recipientUids: eligibleStudentUids,
            title,
            body,
            channelId: "academic",
            organizationId: targetOrg,
            sentByUid: afterData.reviewer_id || "teacher",
            dedupeId,
            data: {
              type: "assignment_reviewed",
              submission_id: submissionId,
              grade: String(afterData.grade || ""),
              route,
              ...(courseId ? { course_id: courseId } : {}),
            },
          });
        }

        // Write in-app notification doc
        await collections.notifications().add({
          recipient_id: studentUid,
          user_id: studentUid,
          actor_id: afterData.reviewer_id || "teacher",
          channel: "assignments",
          event: "assignment_reviewed",
          title,
          body,
          message: body,
          route,
          read: { [studentUid]: false },
          data: { submission_id: submissionId, course_id: courseId, route },
          dedupe_id: dedupeId,
          organization_id: targetOrg,
          created_at: FieldValue.serverTimestamp(),
          created_at_ms: Date.now(),
        });
      } catch (err) {
        logger.error("[onSubmissionWrittenTrigger] Error notifying student on review:", err);
      }
    }
  }
);

// ─────────────────────────────────────────────────────────────────────────────
// Trigger 3: Live Class Started Trigger
// ─────────────────────────────────────────────────────────────────────────────
export const onLiveClassWrittenTrigger = onDocumentWritten(
  {
    document: "live_classes/{classId}",
    region: "us-central1",
  },
  async (event) => {
    const beforeData = event.data?.before.exists ? event.data.before.data() : null;
    const afterData = event.data?.after.exists ? event.data.after.data() : null;
    const classId = event.params.classId;

    if (!afterData) return;

    // Detect when class goes live
    if ((!beforeData || beforeData.status !== "live") && afterData.status === "live") {
      logger.info(`[onLiveClassWrittenTrigger] Class ${classId} is now LIVE. Dispatching to enrolled students.`);

      const courseId = afterData.course_id;
      if (!courseId) return;

      try {
        const studentUids = await getActiveEnrolledUidsForCourse(courseId, afterData.organization_id);
        if (studentUids.length === 0) return;

        const classTitle = afterData.title || "Live Dars";
        const title = "🔴 لائیو کلاس شروع ہو چکی ہے (Class is LIVE!)";
        const body = `"${classTitle}" has started! Tap to join your class now.`;
        const route = `/live-class/${classId}`;
        const startStamp = afterData.started_at_ms || afterData.updated_at_ms || Math.floor(Date.now() / 60000);
        const dedupeId = `live_start_${classId}_${startStamp}`;

        // Deliver native FCM push to eligible enrolled students (respects live_class opt-out & quiet hours)
        const eligibleLiveUids = await filterEligibleRecipients(studentUids, "live_class");
        if (eligibleLiveUids.length > 0) {
          await deliverPushNotificationInternal({
            recipientUids: eligibleLiveUids,
            title,
            body,
            channelId: "calls",
            organizationId: afterData.organization_id || "mslb-main",
            sentByUid: afterData.teacher_id || "teacher",
            dedupeId,
            data: {
              type: "live_class_started",
              live_class_id: classId,
              course_id: courseId,
              route,
            },
          });
        }

        // Write broadcast/in-app notification record
        await collections.notifications().add({
          recipient_id: "enrolled_students",
          user_id: "role_targeted",
          target_user_ids: studentUids,
          actor_id: afterData.teacher_id || "teacher",
          channel: "live_classes",
          event: "live_class_started",
          title,
          body,
          message: body,
          route,
          data: { live_class_id: classId, course_id: courseId, route },
          dedupe_id: dedupeId,
          organization_id: afterData.organization_id || "mslb-main",
          created_at: FieldValue.serverTimestamp(),
          created_at_ms: Date.now(),
        });
      } catch (err) {
        logger.error("[onLiveClassWrittenTrigger] Error dispatching live class push:", err);
      }
    }
  }
);

// ─────────────────────────────────────────────────────────────────────────────
// Trigger 4: Lesson Written / Published Trigger
// ─────────────────────────────────────────────────────────────────────────────
export const onLessonWrittenTrigger = onDocumentWritten(
  {
    document: "lessons/{lessonId}",
    region: "us-central1",
  },
  async (event) => {
    const beforeData = event.data?.before.exists ? event.data.before.data() : null;
    const afterData = event.data?.after.exists ? event.data.after.data() : null;
    const lessonId = event.params.lessonId;

    if (!afterData) return; // Deleted lesson, no action

    // Only notify if published (either newly created published or updated from draft/unpublished to published)
    const wasPublished = beforeData && (beforeData.is_published === true || beforeData.status === "published");
    const isNowPublished =
      afterData.is_published === true ||
      afterData.status === "published" ||
      (!beforeData && afterData.is_published !== false && afterData.status !== "draft");

    if (!isNowPublished || (beforeData && wasPublished)) {
      return; // Not newly published
    }

    const courseId = afterData.course_id;
    if (!courseId) return;

    logger.info(`[onLessonWrittenTrigger] Lesson ${lessonId} published for course ${courseId}. Notifying students.`);

    try {
      // 1. Fetch course details
      const courseSnap = await collections.courses().doc(courseId).get();
      const courseData = courseSnap.exists ? courseSnap.data()! : {};
      const courseTitle = courseData.name || courseData.title || "Course";

      // 2. Query active enrollments for this course (paginated)
      const studentUids = await getActiveEnrolledUidsForCourse(courseId, courseData.organization_id);

      if (studentUids.length === 0) {
        logger.info(`[onLessonWrittenTrigger] No active students found for course ${courseId}`);
        return;
      }

      const lessonTitle = afterData.title || "نیا سبق";
      const title = "📖 نیا سبق دستیاب ہے (New Lesson Uploaded)";
      const body = `"${lessonTitle}" has been uploaded to "${courseTitle}". Tap to start learning now!`;
      const route = `/course/${courseId}`;
      const dedupeId = `lesson_notif_${lessonId}`;

      // Deliver native FCM push to eligible enrolled students (respects academic/assignments opt-out & quiet hours)
      const eligibleLessonUids = await filterEligibleRecipients(studentUids, "academic");
      if (eligibleLessonUids.length > 0) {
        await deliverPushNotificationInternal({
          recipientUids: eligibleLessonUids,
          title,
          body,
          channelId: "academic",
          organizationId: courseData.organization_id || "mslb-main",
          sentByUid: afterData.created_by || afterData.teacher_id || "system",
          dedupeId,
          data: {
            type: "lesson_uploaded",
            lesson_id: lessonId,
            course_id: courseId,
            route,
          },
        });
      }

      // Write in-app notification doc for targeted students
      await collections.notifications().add({
        recipient_id: "enrolled_students",
        user_id: "role_targeted",
        target_user_ids: studentUids,
        actor_id: afterData.created_by || afterData.teacher_id || "system",
        channel: "academic",
        event: "lesson_uploaded",
        title,
        body,
        message: body,
        route,
        data: { lesson_id: lessonId, course_id: courseId, route },
        dedupe_id: dedupeId,
        organization_id: courseData.organization_id || "mslb-main",
        created_at: FieldValue.serverTimestamp(),
        created_at_ms: Date.now(),
      });
    } catch (err) {
      logger.error("[onLessonWrittenTrigger] Error notifying students on lesson publish:", err);
    }
  }
);

// ─────────────────────────────────────────────────────────────────────────────
// Trigger 5: Assignment Created Trigger
// ─────────────────────────────────────────────────────────────────────────────
export const onAssignmentCreatedTrigger = onDocumentWritten(
  {
    document: "assignments/{assignmentId}",
    region: "us-central1",
  },
  async (event) => {
    const beforeData = event.data?.before.exists ? event.data.before.data() : null;
    const afterData = event.data?.after.exists ? event.data.after.data() : null;
    const assignmentId = event.params.assignmentId;

    if (!afterData || beforeData) return; // Only trigger on creation

    const courseId = afterData.course_id;
    if (!courseId) return;

    logger.info(`[onAssignmentCreatedTrigger] New assignment ${assignmentId} created for course ${courseId}.`);

    try {
      // 1. Fetch course details
      const courseSnap = await collections.courses().doc(courseId).get();
      const courseData = courseSnap.exists ? courseSnap.data()! : {};
      const courseTitle = courseData.name || courseData.title || "Course";

      // 2. Query active enrollments for this course (paginated)
      const studentUids = await getActiveEnrolledUidsForCourse(courseId, courseData.organization_id);

      if (studentUids.length === 0) return;

      const assignmentTitle = afterData.title || "اسائنمنٹ";
      const dueDateStr = afterData.due_date ? ` (Due: ${afterData.due_date})` : "";
      const title = "📝 نیا ہوم ورک / اسائنمنٹ (New Assignment)";
      const body = `A new assignment "${assignmentTitle}" has been posted in "${courseTitle}".${dueDateStr} Please review and submit on time.`;
      const route = `/course/${courseId}`;
      const dedupeId = `assign_created_${assignmentId}`;

      // Deliver native FCM push to eligible enrolled students (respects assignments opt-out & quiet hours)
      const eligibleAssignUids = await filterEligibleRecipients(studentUids, "assignments");
      if (eligibleAssignUids.length > 0) {
        await deliverPushNotificationInternal({
          recipientUids: eligibleAssignUids,
          title,
          body,
          channelId: "academic",
          organizationId: courseData.organization_id || "mslb-main",
          sentByUid: afterData.created_by || "teacher",
          dedupeId,
          data: {
            type: "assignment_created",
            assignment_id: assignmentId,
            course_id: courseId,
            route,
          },
        });
      }

      // Write in-app notification doc
      await collections.notifications().add({
        recipient_id: "enrolled_students",
        user_id: "role_targeted",
        target_user_ids: studentUids,
        actor_id: afterData.created_by || "teacher",
        channel: "assignments",
        event: "assignment_posted",
        title,
        body,
        message: body,
        route,
        data: { assignment_id: assignmentId, course_id: courseId, route },
        dedupe_id: dedupeId,
        organization_id: courseData.organization_id || "mslb-main",
        created_at: FieldValue.serverTimestamp(),
        created_at_ms: Date.now(),
      });
    } catch (err) {
      logger.error("[onAssignmentCreatedTrigger] Error notifying students on assignment:", err);
    }
  }
);

// ─────────────────────────────────────────────────────────────────────────────
// Trigger 6: Certificate Issued Trigger
// ─────────────────────────────────────────────────────────────────────────────
export const onCertificateIssuedTrigger = onDocumentWritten(
  {
    document: "certificates/{certificateId}",
    region: "us-central1",
  },
  async (event) => {
    const beforeData = event.data?.before.exists ? event.data.before.data() : null;
    const afterData = event.data?.after.exists ? event.data.after.data() : null;
    const certificateId = event.params.certificateId;

    if (!afterData || beforeData) return; // Only trigger on creation

    const studentUid = afterData.user_id || afterData.uid;
    if (!studentUid) return;

    logger.info(`[onCertificateIssuedTrigger] Certificate ${certificateId} issued to student ${studentUid}.`);

    try {
      const courseName = afterData.course_name || afterData.course_title || "Course";
      const title = "🎓 مبارک ہو! سند جاری ہو گئی (Certificate Issued)";
      const body = `ماشاءاللہ! Congratulations! Your official Sanad / Certificate for "${courseName}" has been issued. Tap to view and download.`;
      const route = "/(tabs)/certificate";
      const dedupeId = `cert_issued_${certificateId}`;

      // Deliver native FCM push (certificate milestone bypasses quiet hours, respects announcements opt-out)
      const eligibleCertUids = await filterEligibleRecipients([studentUid], "announcements", { bypassQuietHours: true });
      if (eligibleCertUids.length > 0) {
        await deliverPushNotificationInternal({
          recipientUids: eligibleCertUids,
          title,
          body,
          channelId: "academic",
          organizationId: afterData.organization_id || "mslb-main",
          sentByUid: "system",
          dedupeId,
          data: {
            type: "certificate_issued",
            certificate_id: certificateId,
            route,
          },
        });
      }

      // Write in-app notification doc
      await collections.notifications().add({
        recipient_id: studentUid,
        user_id: studentUid,
        actor_id: "system",
        channel: "academic",
        event: "certificate_issued",
        title,
        body,
        message: body,
        route,
        read: { [studentUid]: false },
        data: { certificate_id: certificateId, route },
        dedupe_id: dedupeId,
        organization_id: afterData.organization_id || "mslb-main",
        created_at: FieldValue.serverTimestamp(),
        created_at_ms: Date.now(),
      });
    } catch (err) {
      logger.error("[onCertificateIssuedTrigger] Error notifying student on certificate:", err);
    }
  }
);

// ─────────────────────────────────────────────────────────────────────────────
// Shared Helper: Resolve Org Admins & Dispatch Push + In-App Notifications
// ─────────────────────────────────────────────────────────────────────────────
async function resolveOrgAdminUids(orgId: string, includeSuperAdmins = true): Promise<string[]> {
  const adminUidSet = new Set<string>();
  const queries: Promise<FirebaseFirestore.QuerySnapshot>[] = [
    collections.users().where("organization_id", "==", orgId).where("role", "in", ["admin", "super_admin"]).limit(100).get(),
    db.collection("organization_memberships").where("organization_id", "==", orgId).where("status", "==", "active").limit(100).get(),
  ];
  if (includeSuperAdmins) {
    queries.push(collections.users().where("role", "==", "super_admin").limit(25).get());
  }

  const [usersSnap, memSnap, superSnap] = await Promise.all(queries);

  usersSnap.forEach((docSnap: QueryDocumentSnapshot) => {
    const st = String(docSnap.data().status || "approved");
    if (st === "approved" || st === "active") adminUidSet.add(docSnap.id);
  });

  memSnap.forEach((docSnap: QueryDocumentSnapshot) => {
    const md = docSnap.data();
    const mRole = String(md.role || "");
    const mUid = String(md.user_id || "");
    if (mUid && ["admin", "org_admin", "super_admin"].includes(mRole)) {
      adminUidSet.add(mUid);
    }
  });

  if (superSnap) {
    superSnap.forEach((docSnap: QueryDocumentSnapshot) => {
      const st = String(docSnap.data().status || "approved");
      if (st === "approved" || st === "active") adminUidSet.add(docSnap.id);
    });
  }

  return Array.from(adminUidSet);
}

async function notifyOrgAdmins(params: {
  orgId: string;
  includeSuperAdmins?: boolean;
  actorUid: string;
  title: string;
  body: string;
  event: string;
  route: string;
  dedupeId: string;
  extraData?: Record<string, string>;
  logTag: string;
}): Promise<number> {
  const {
    orgId,
    includeSuperAdmins = true,
    actorUid,
    title,
    body,
    event,
    route,
    dedupeId,
    extraData = {},
    logTag,
  } = params;

  const recipientUids = await resolveOrgAdminUids(orgId, includeSuperAdmins);
  if (recipientUids.length === 0) {
    logger.warn(`[${logTag}] No active admins resolved for org=${orgId}`);
    return 0;
  }

  const eligibleAdminUids = await filterEligibleRecipients(recipientUids, "admin");
  if (eligibleAdminUids.length > 0) {
    await deliverPushNotificationInternal({
      recipientUids: eligibleAdminUids,
      title,
      body,
      channelId: "default",
      organizationId: orgId,
      sentByUid: actorUid,
      dedupeId,
      data: {
        type: event,
        organization_id: orgId,
        route,
        ...extraData,
      },
    }).catch((err) => logger.warn(`[${logTag}] Push delivery warning:`, err));
  }

  await Promise.allSettled(
    recipientUids.map((adminUid) =>
      collections.notifications().add({
        recipient_id: adminUid,
        user_id: adminUid,
        actor_id: actorUid,
        channel: "admin",
        event,
        title,
        body,
        message: body,
        route,
        read: { [adminUid]: false },
        data: { type: event, route, ...extraData },
        dedupe_id: `${dedupeId}_${adminUid}`,
        organization_id: orgId,
        created_at: FieldValue.serverTimestamp(),
        created_at_ms: Date.now(),
      })
    )
  );

  return recipientUids.length;
}

// ─────────────────────────────────────────────────────────────────────────────
// Trigger 7: Student Submitted Direct UPI UTR -> Instant Alert to Org Admins
// ─────────────────────────────────────────────────────────────────────────────
export const onPaymentSubmittedNotifyAdminsTrigger = onDocumentWritten(
  {
    document: "payments/{paymentId}",
    region: "us-central1",
  },
  async (event) => {
    const beforeData = event.data?.before.exists ? event.data.before.data() : null;
    const afterData = event.data?.after.exists ? event.data.after.data() : null;
    const paymentId = event.params.paymentId;

    if (!afterData) return;

    const afterState = String(afterData.state || afterData.status || "");
    const beforeState = beforeData ? String(beforeData.state || beforeData.status || "") : "";
    if (afterState !== "submitted" || beforeState === "submitted") return;

    const orgId = String(afterData.organization_id || "mslb-main").trim() || "mslb-main";
    const utr = String(afterData.transaction_ref || afterData.payment_ref || "").trim();
    const studentName = String(afterData.user_name || "Student").trim();
    const courseOrPurpose = String(afterData.course_name || afterData.payment_type || afterData.type || "Fee").trim();
    const rawAmount = Number(afterData.amount_rupees ?? (Number(afterData.amount || 0) / 100));
    const amountDisplay = Number.isFinite(rawAmount) && rawAmount > 0 ? `₹${Math.round(rawAmount)}` : "Fee";
    const hasProof = typeof afterData.proof_url === "string" && afterData.proof_url.length > 0;

    try {
      const notifiedCount = await notifyOrgAdmins({
        orgId,
        includeSuperAdmins: true,
        actorUid: String(afterData.user_id || "system"),
        title: `💳 New Fee UTR (${amountDisplay})`,
        body: `${studentName} submitted UTR ${utr || "Ref"} for ${courseOrPurpose}.${hasProof ? " 📸 Screenshot attached." : ""} Tap to verify.`,
        event: "payment_utr_submitted",
        route: "/admin/payments",
        dedupeId: `utr_submitted_${paymentId}`,
        extraData: { payment_id: paymentId },
        logTag: "onPaymentSubmittedNotifyAdminsTrigger",
      });

      if (notifiedCount > 0) {
        logger.info(`[onPaymentSubmittedNotifyAdminsTrigger] Notified ${notifiedCount} admin(s) for payment ${paymentId}`);
      }
    } catch (err) {
      logger.error("[onPaymentSubmittedNotifyAdminsTrigger] Error notifying admins:", err);
    }
  }
);

// ─────────────────────────────────────────────────────────────────────────────
// Trigger 8: New Privacy / Deletion Request -> Sanitized Push to Super Admins Only
// ─────────────────────────────────────────────────────────────────────────────
export const onPrivacyRequestCreatedAlertTrigger = onDocumentCreated(
  {
    document: "privacy_requests/{requestId}",
    region: "us-central1",
  },
  async (event) => {
    const reqData = event.data?.data();
    const requestId = event.params.requestId;
    if (!reqData) return;

    const requestType = reqData.type === "export" ? "export" : "deletion";
    const title = requestType === "export" ? "New Data Export Request" : "New Account Deletion Request";
    // Privacy invariant: keep notification text generic with zero personal details.
    const body = requestType === "export"
      ? "A new data export request has been submitted for super admin review."
      : "A new account deletion request has been submitted for super admin review.";

    try {
      const superAdminsSnap = await collections
        .users()
        .where("role", "==", "super_admin")
        .get();

      const recipientUids = superAdminsSnap.docs
        .filter((docSnap: QueryDocumentSnapshot) => {
          const st = String(docSnap.data().status || "approved");
          return st === "approved" || st === "active";
        })
        .map((docSnap: QueryDocumentSnapshot) => docSnap.id);

      if (recipientUids.length === 0) {
        logger.warn(`[onPrivacyRequestCreatedAlertTrigger] No active platform super_admin users found for requestId=${requestId}`);
        return;
      }

      const eligibleSuperAdminUids = await filterEligibleRecipients(recipientUids, "admin", { bypassQuietHours: true });
      if (eligibleSuperAdminUids.length === 0) {
        logger.info(`[onPrivacyRequestCreatedAlertTrigger] All super admin recipients opted out of admin push for requestId=${requestId}`);
        return;
      }

      const result = await deliverPushNotificationInternal({
        recipientUids: eligibleSuperAdminUids,
        title,
        body,
        channelId: "default",
        sentByUid: "system",
        dedupeId: `privacy_req_${requestId}`,
        data: {
          type: "privacy_request_created",
          route: "/admin/privacy-requests",
          requestId,
        },
      });

      logger.info(
        `[onPrivacyRequestCreatedAlertTrigger] Push sent for requestId=${requestId} (recipients=${recipientUids.length}, sent=${result.sent}, failed=${result.failed}, noToken=${result.noToken})`
      );
    } catch (err) {
      logger.error(`[onPrivacyRequestCreatedAlertTrigger] Failed sending alert for requestId=${requestId}`, err);
    }
  }
);

// ─────────────────────────────────────────────────────────────────────────────
// Trigger 9: New Pending Student Signup -> Notify Campus Admins
// ─────────────────────────────────────────────────────────────────────────────
export const onPendingStudentSignupNotifyAdminsTrigger = onDocumentCreated(
  {
    document: "users/{userId}",
    region: "us-central1",
  },
  async (event) => {
    const userData = event.data?.data();
    const userId = event.params.userId;
    if (!userData) return;

    const role = String(userData.role || "student").trim().toLowerCase();
    const status = String(userData.status || "pending").trim().toLowerCase();
    if (role === "admin" || role === "super_admin" || role === "org_admin") return;
    if (status === "approved" || status === "active") return;

    const orgId = String(userData.organization_id || "mslb-main").trim() || "mslb-main";

    // Enforce campus auto_approve_verified_students policy for newly created student accounts
    if (role === "student") {
      try {
        const [orgSnap, authUser] = await Promise.all([
          db.collection("organizations").doc(orgId).get(),
          auth.getUser(userId).catch(() => null),
        ]);
        const autoApproveEnabled = orgSnap.exists && orgSnap.data()?.auto_approve_verified_students === true;
        if (autoApproveEnabled && authUser?.emailVerified === true) {
          const now = FieldValue.serverTimestamp();
          await Promise.all([
            db.collection("users").doc(userId).set(
              { status: "approved", auto_approved: true, updated_at: now },
              { merge: true }
            ),
            db.collection("public_profiles").doc(userId).set(
              {
                uid: userId,
                name: String(userData.name || authUser.displayName || "Student").trim() || "Student",
                role: "student",
                status: "approved",
                organization_id: orgId,
                searchable: true,
                is_active: true,
                updated_at: now,
              },
              { merge: true }
            ),
          ]);
          logger.info(`[onPendingStudentSignupNotifyAdminsTrigger] Auto-approved verified student ${userId} (org=${orgId})`);
          return;
        }
      } catch (autoErr) {
        logger.warn(`[onPendingStudentSignupNotifyAdminsTrigger] Auto-approve policy check failed for ${userId}; falling back to admin review:`, autoErr);
      }
    }

    const rawName = String(userData.name || "").trim();
    const displayName = rawName.length > 0 ? rawName : "A new student";

    try {
      const notifiedCount = await notifyOrgAdmins({
        orgId,
        includeSuperAdmins: orgId === "mslb-main",
        actorUid: userId,
        title: "🎓 New Student Registration",
        body: `${displayName} signed up and is pending verification/approval. Tap to review.`,
        event: "pending_student_signup",
        route: "/admin/users",
        dedupeId: `pending_signup_${userId}`,
        extraData: { student_uid: userId },
        logTag: "onPendingStudentSignupNotifyAdminsTrigger",
      });

      if (notifiedCount > 0) {
        logger.info(`[onPendingStudentSignupNotifyAdminsTrigger] Notified ${notifiedCount} admin(s) for user ${userId} (org=${orgId})`);
      }
    } catch (err) {
      logger.error(`[onPendingStudentSignupNotifyAdminsTrigger] Failed notifying admins for userId=${userId}`, err);
    }
  }
);
