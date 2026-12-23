/**
 * MSLB Claim Teacher Access Code — Cloud Function
 * 
 * Allows a registered user to activate their Teacher role and link their account
 * to an official Faculty profile using an institutional Access Code or Teacher ID
 * (e.g. "TCH-0001", "TCH-SUMRA", "SUMRA786", etc.).
 * 
 * SECURITY & BEHAVIOR:
 * - Firebase Auth required.
 * - Searches `teachers` collection by:
 *     1. teacher_id (case-insensitive, e.g. TCH-0001)
 *     2. access_code (case-insensitive, e.g. SUMRA786 or TCH-SUMRA)
 *     3. document id (exact match)
 *     4. name-based code token (e.g. "SUMRA", "AFNAZ", "BAHAAR", "RESHMA")
 * - Prevents hijacking: If already linked to another distinct user UID, requires same email match or admin.
 * - Atomically updates:
 *     1. `teachers/{teacherDocId}`: user_uid = user.uid, email = user.email, status = 'approved', verification_status = 'verified'
 *     2. `users/{user.uid}`: role = 'teacher', status = 'approved', teacher_id = teacher.teacher_id, name = teacher.name
 *     3. Mirror doc at `teachers/{user.uid}` with assigned_courses (ensures direct UID lookup always succeeds)
 *     4. `courses`: updates assigned_teacher_id = user.uid for all courses belonging to this teacher
 *     5. `role_transition_audit_logs`: records activation event
 */
import { onCall, CallableRequest } from "firebase-functions/v2/https";
import { logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../config/admin";
import { requireAuthenticatedUser } from "../auth/verifyAuth";
import { invalidArgumentError, notFoundError, permissionDeniedError } from "../shared/errors";
import { collections } from "../shared/firestore";

interface ClaimTeacherRequest {
  code: string;
}

interface ClaimTeacherResponse {
  success: boolean;
  teacherName: string;
  teacherId: string;
  teacherDocId: string;
  assignedCoursesCount: number;
  assignedCourseNames: string[];
}

export function normalizeTeacherDisplayName(value: unknown): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function doesTeacherNameMatchExact(
  assignedTeacherName: unknown,
  candidateTeacherName: unknown
): boolean {
  const target = normalizeTeacherDisplayName(candidateTeacherName);
  if (!target) return false;
  const raw = String(assignedTeacherName || "").trim();
  if (!raw) return false;
  const normalizedFull = normalizeTeacherDisplayName(raw);
  if (normalizedFull === target) return true;
  // Support explicitly delimited co-teacher lists (e.g. "Amina Begum & Sumra Fatma")
  // without allowing substring collisions like "Amina" matching "Amina Begum".
  return raw
    .split(/[,&|;/]+/)
    .map((part) => normalizeTeacherDisplayName(part))
    .some((part) => part.length > 0 && part === target);
}

export function resolveTeacherClaimTarget<
  T extends { id: string; data: () => Record<string, any> }
>(
  docs: T[],
  cleanCode: string
): { targetDoc: T | null; ambiguous: boolean } {
  const exactMatches: T[] = [];
  const nameTokenMatches: T[] = [];

  for (const docSnap of docs) {
    const data = docSnap.data() || {};
    const docId = docSnap.id;
    const instId = String(data.teacher_id || "").trim().toUpperCase();
    const accessCode = String(data.access_code || "").trim().toUpperCase();
    const teacherName = String(data.name || "").trim().toUpperCase();

    const matchDocId = docId.toUpperCase() === cleanCode;
    const matchInstId = Boolean(instId && instId === cleanCode);
    const matchAccessCode = Boolean(accessCode && accessCode === cleanCode);

    if (matchDocId || matchInstId || matchAccessCode) {
      exactMatches.push(docSnap);
      continue;
    }

    // Legacy first-name shortcut (only permitted when unique inside the campus)
    const firstName = teacherName.split(" ")[0] || "";
    const matchNameToken = Boolean(
      firstName &&
        (cleanCode === firstName ||
          cleanCode === `TCH-${firstName}` ||
          cleanCode === `${firstName}786` ||
          cleanCode === `${firstName}123`)
    );
    if (matchNameToken) {
      nameTokenMatches.push(docSnap);
    }
  }

  if (exactMatches.length === 1) {
    return { targetDoc: exactMatches[0], ambiguous: false };
  }
  if (exactMatches.length > 1) {
    return { targetDoc: null, ambiguous: true };
  }
  if (nameTokenMatches.length === 1) {
    return { targetDoc: nameTokenMatches[0], ambiguous: false };
  }
  if (nameTokenMatches.length > 1) {
    return { targetDoc: null, ambiguous: true };
  }
  return { targetDoc: null, ambiguous: false };
}

export const claimTeacherAccessCode = onCall(
  { region: "us-central1" },
  async (request: CallableRequest<ClaimTeacherRequest>): Promise<ClaimTeacherResponse> => {
    // 1. Authenticate user and require verified email before elevating role
    const user = await requireAuthenticatedUser(request);
    if (!user.emailVerified) {
      throw permissionDeniedError("Please verify your email address before claiming a Teacher Access Code.");
    }
    logger.info(`[claimTeacherAccessCode] Invoked by uid=${user.uid} email=${user.email}`);

    // Rate-limit failed/repeated claim attempts per user (max 10 attempts per 15 minutes)
    const attemptRef = db.collection("teacher_claim_attempts").doc(user.uid);
    const attemptSnap = await attemptRef.get();
    const attemptData = attemptSnap.exists ? attemptSnap.data() || {} : {};
    const nowMs = Date.now();
    const windowStartMs = Number(attemptData.window_start_ms || 0);
    const inWindow = nowMs - windowStartMs < 15 * 60 * 1000;
    const recentCount = inWindow ? Number(attemptData.count || 0) : 0;
    if (recentCount >= 10) {
      logger.warn(`[claimTeacherAccessCode] Rate limit exceeded for uid=${user.uid} count=${recentCount}`);
      throw permissionDeniedError("Too many teacher code attempts. Please wait 15 minutes and try again.");
    }
    await attemptRef.set(
      {
        uid: user.uid,
        window_start_ms: inWindow ? windowStartMs : nowMs,
        count: recentCount + 1,
        updated_at: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    const rawCode = (request.data?.code || "").trim();
    if (!rawCode) {
      throw invalidArgumentError("Teacher code is required.");
    }

    const cleanCode = rawCode.toUpperCase().replace(/\s+/g, "");

    // 2. Fetch all teacher documents to find the matching faculty profile
    const callerOrg = String(user.organization_id || "mslb-main").trim() || "mslb-main";
    const rawTeachersSnap = callerOrg === "mslb-main"
      ? await collections.teachers().get()
      : await collections.teachers().where("organization_id", "==", callerOrg).get();
    const scopedTeacherDocs = rawTeachersSnap.docs.filter((d) => {
      const docOrg = String(d.data()?.organization_id || "").trim();
      return callerOrg === "mslb-main" ? (!docOrg || docOrg === "mslb-main") : docOrg === callerOrg;
    });
    const teachersSnap = {
      empty: scopedTeacherDocs.length === 0,
      size: scopedTeacherDocs.length,
      docs: scopedTeacherDocs,
      forEach: (cb: (doc: typeof scopedTeacherDocs[number]) => void) => scopedTeacherDocs.forEach(cb),
    };
    const { targetDoc, ambiguous } = resolveTeacherClaimTarget(teachersSnap.docs, cleanCode);

    if (ambiguous) {
      logger.warn(`[claimTeacherAccessCode] Ambiguous code "${rawCode}" matched multiple teachers in org=${callerOrg}`);
      throw invalidArgumentError(
        "Multiple teachers in your madrasa match this name/code. Please enter your exact unique Teacher ID (e.g. TCH-0001) or the unique Access Code issued by your Administrator."
      );
    }

    if (!targetDoc) {
      logger.warn(`[claimTeacherAccessCode] Invalid code attempted: "${rawCode}" by uid=${user.uid} org=${callerOrg}`);
      throw notFoundError(
        `Invalid Teacher Code for your selected campus (${callerOrg}). If your code is for another Madrasa, switch campus from Select Madrasa first or confirm the code with your Administrator.`
      );
    }

    // Prevent admins/super_admins/moderators from silently downgrading themselves to teacher
    if (["admin", "super_admin", "moderator"].includes(String(user.role || "").toLowerCase())) {
      throw permissionDeniedError(
        "Administrators and moderators cannot downgrade their role using a Teacher Access Code. Link courses from Manage Academics instead."
      );
    }

    const teacherDocId = targetDoc.id;
    const teacherData = targetDoc.data();
    const teacherName = teacherData.name || "Faculty Member";
    const teacherId = teacherData.teacher_id || "TCH-0001";

    logger.info(`[claimTeacherAccessCode] Found faculty profile: "${teacherName}" (docId=${teacherDocId}, instId=${teacherId})`);

    // 3. Anti-Hijack & Ownership Verification
    // - If a dedicated access_code exists on the teacher doc, never accept predictable first-name/sequential shortcuts alone.
    // - If an email is registered on the teacher doc (even before first claim), caller's verified email MUST match it.
    const existingUid = teacherData.user_uid;
    const existingEmail = (teacherData.email || "").toLowerCase().trim();
    const callerEmail = (user.email || "").toLowerCase().trim();
    const storedAccessCode = String(teacherData.access_code || "").trim().toUpperCase();
    const isExactAccessCodeMatch = Boolean(storedAccessCode && cleanCode === storedAccessCode);
    const isSameEmail = Boolean(existingEmail && callerEmail && existingEmail === callerEmail);

    if (existingEmail && !isSameEmail) {
      logger.warn(`[claimTeacherAccessCode] Email mismatch on teacher doc=${teacherDocId} (caller uid=${user.uid})`);
      throw permissionDeniedError(
        "This teacher profile is assigned to a different email address. Please sign in with the official email registered by your Administrator."
      );
    }

    if (storedAccessCode && !isExactAccessCodeMatch && !isSameEmail) {
      logger.warn(`[claimTeacherAccessCode] Weak/non-matching code rejected for teacher doc=${teacherDocId}`);
      throw permissionDeniedError(
        "Please enter the exact unique Access Code issued by your Administrator."
      );
    }

    if (!storedAccessCode && !existingEmail) {
      // Unclaimed profiles without an Administrator-issued access code or registered email
      // cannot be claimed via predictable doc IDs, sequential TCH-XXXX IDs, or name guesses.
      logger.warn(`[claimTeacherAccessCode] Unprotected unclaimed teacher claim blocked for doc=${teacherDocId}`);
      throw permissionDeniedError(
        "This faculty profile does not have an Administrator-issued Access Code or official email linked yet. Please contact your Administrator."
      );
    }

    if (existingUid && existingUid !== user.uid && !isSameEmail) {
      logger.warn(`[claimTeacherAccessCode] Code "${rawCode}" already claimed by uid=${existingUid} (caller uid=${user.uid})`);
      throw permissionDeniedError("This teacher code has already been linked to another account. Please contact the administrator.");
    }

    // 4. Resolve assigned courses
    const assignedCoursesList: string[] = Array.isArray(teacherData.assigned_courses)
      ? teacherData.assigned_courses
      : (Array.isArray(teacherData.courses) ? teacherData.courses : []);

    const targetCourseOrg = String(user.organization_id || "mslb-main").trim() || "mslb-main";
    const rawCoursesSnap = targetCourseOrg === "mslb-main"
      ? await collections.courses().get()
      : await collections.courses().where("organization_id", "==", targetCourseOrg).get();
    const scopedCourseDocs = rawCoursesSnap.docs.filter((d) => {
      const docOrg = String(d.data()?.organization_id || "").trim();
      return targetCourseOrg === "mslb-main" ? (!docOrg || docOrg === "mslb-main") : docOrg === targetCourseOrg;
    });
    const coursesSnap = {
      empty: scopedCourseDocs.length === 0,
      size: scopedCourseDocs.length,
      docs: scopedCourseDocs,
      forEach: (cb: (doc: typeof scopedCourseDocs[number]) => void) => scopedCourseDocs.forEach(cb),
    };
    const matchedCourses: Array<{ id: string; name: string }> = [];

    coursesSnap.forEach((cSnap) => {
      const cData = cSnap.data();
      const cId = cSnap.id;
      const cName = cData.title || cData.name || "";
      const cTeacherId = cData.teacher_id || "";

      const isDirectIdMatch = cTeacherId === teacherDocId || cTeacherId === teacherId;
      const isNameMatch = !cTeacherId && doesTeacherNameMatchExact(cData.teacher_name, teacherName);
      const isInAssignedList = assignedCoursesList.some(
        (a) => a === cId || a.toLowerCase() === cName.toLowerCase()
      );

      if (isDirectIdMatch || isNameMatch || isInAssignedList) {
        matchedCourses.push({ id: cId, name: cName });
      }
    });

    const matchedCourseIds = matchedCourses.map((c) => c.id);
    const matchedCourseNames = matchedCourses.map((c) => c.name);

    logger.info(`[claimTeacherAccessCode] Matching courses found: ${matchedCourses.length} (${matchedCourseNames.join(", ")})`);

    // Combine any existing assigned courses with matched course IDs and names
    const finalAssignedCourses = Array.from(
      new Set([...assignedCoursesList, ...matchedCourseIds, ...matchedCourseNames])
    );

    // 5. Atomic Batch Execution
    const batch = db.batch();
    const now = FieldValue.serverTimestamp();

    // 5a. Update or consolidate into canonical teachers/{user.uid}
    const canonicalTeacherRef = collections.teachers().doc(user.uid);
    const canonicalPayload = {
      ...teacherData,
      id: user.uid,
      user_uid: user.uid,
      teacher_id: teacherId,
      name: teacherName,
      email: callerEmail || existingEmail,
      status: "approved",
      verification_status: "verified",
      assigned_courses: finalAssignedCourses,
      courses: finalAssignedCourses,
      organization_id: teacherData.organization_id || "mslb-main",
      updated_at: now,
      claimed_at: now,
    };
    batch.set(canonicalTeacherRef, canonicalPayload, { merge: true });

    // Remove the unclaimed random-ID teacher doc to prevent duplicate teacher cards
    if (user.uid !== teacherDocId) {
      batch.delete(targetDoc.ref);
    }

    // 5b. Update the user's document (preserve org fallback safely)
    const resolvedOrgId = String(teacherData.organization_id || callerOrg || "mslb-main").trim() || "mslb-main";
    const userRef = collections.users().doc(user.uid);
    batch.update(userRef, {
      role: "teacher",
      status: "approved",
      teacher_id: teacherId,
      organization_id: resolvedOrgId,
      name: teacherName,
      updated_at: now,
    });

    // 5b-2. Keep public directory profile and org membership in sync for teacher queries & rules
    batch.set(
      db.collection("public_profiles").doc(user.uid),
      {
        uid: user.uid,
        name: teacherName,
        role: "teacher",
        status: "approved",
        organization_id: resolvedOrgId,
        searchable: true,
        is_active: true,
        updated_at: now,
      },
      { merge: true }
    );
    batch.set(
      db.collection("organization_memberships").doc(`${resolvedOrgId}_${user.uid}`),
      {
        organization_id: resolvedOrgId,
        user_id: user.uid,
        role: "teacher",
        status: "active",
        updated_at: now,
        joined_at: now,
      },
      { merge: true }
    );

    // 5c. Update all matched courses to point to canonical user.uid
    matchedCourses.forEach((c) => {
      const cSnap = scopedCourseDocs.find((docItem) => docItem.id === c.id);
      const cData = cSnap?.data() || {};
      const courseUpdate: Record<string, any> = {
        assigned_teacher_id: user.uid,
        teacher_id: user.uid,
        teacher_name: teacherName,
        updated_at: now,
      };
      if (Array.isArray(cData.assigned_teachers)) {
        const remappedTeachers = Array.from(
          new Set(
            cData.assigned_teachers.map((tid: string) =>
              tid === teacherDocId ? user.uid : tid
            )
          )
        );
        if (!remappedTeachers.includes(user.uid)) remappedTeachers.push(user.uid);
        courseUpdate.assigned_teachers = remappedTeachers;
      }
      if (Array.isArray(cData.subjects)) {
        courseUpdate.subjects = cData.subjects.map((sub: any) =>
          sub && sub.teacher_id === teacherDocId ? { ...sub, teacher_id: user.uid } : sub
        );
      }
      batch.update(collections.courses().doc(c.id), courseUpdate);
    });

    // 5e. Log audit entry
    const auditRef = db.collection("role_transition_audit_logs").doc();
    batch.set(auditRef, {
      action: "teacher_code_claimed",
      user_uid: user.uid,
      user_email: callerEmail,
      teacher_name: teacherName,
      teacher_id: teacherId,
      teacher_doc_id: teacherDocId,
      code_used: cleanCode,
      courses_assigned: matchedCourseNames,
      created_at: now,
    });

    await batch.commit();

    logger.info(`[claimTeacherAccessCode] SUCCESS! uid=${user.uid} is now Teacher "${teacherName}" with ${matchedCourses.length} courses`);

    return {
      success: true,
      teacherName,
      teacherId,
      teacherDocId,
      assignedCoursesCount: matchedCourses.length,
      assignedCourseNames: matchedCourseNames,
    };
  }
);
