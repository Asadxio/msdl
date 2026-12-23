export const ENROLLMENT_DOC_ID_SEPARATOR = ':';

export type CourseSubject = {
  id: string;
  name: string;
  teacher_id?: string;
  teacher_name?: string;
  schedule?: string;
};

export type EnrollmentLike = {
  user_id?: unknown;
  course_id?: unknown;
  status?: unknown;
  enrolled_at?: unknown;
  created_at?: unknown;
} | null | undefined;

export function getEnrollmentDocId(userId: string, courseId: string): string {
  return `${String(userId || '').trim()}${ENROLLMENT_DOC_ID_SEPARATOR}${String(courseId || '').trim()}`;
}

export function isActiveEnrollmentForUserCourse(enrollment: EnrollmentLike, userId: string, courseId: string): boolean {
  return String(enrollment?.user_id || '').trim() === String(userId || '').trim()
    && String(enrollment?.course_id || '').trim() === String(courseId || '').trim()
    && String(enrollment?.status || '').trim() === 'active';
}

export function allowsLegacyCourseAccessWhenEnrollmentMissing(enrollmentSource: unknown): boolean {
  return String(enrollmentSource || '').trim() !== 'enrollments';
}

/**
 * Filter courses to only those the student has an active enrollment in.
 */
export function filterEnrolledCourses<T extends { id: string }>(
  courses: T[],
  userEnrollments: Record<string, boolean>
): T[] {
  if (!courses || !Array.isArray(courses)) return [];
  return courses.filter((c) => Boolean(userEnrollments[c.id]));
}

/**
 * Filter courses to those assigned to a teacher using strict UID / teacher_id /
 * explicit course assignments (never vulnerable substring matching on display names).
 */
export function filterTeacherAssignedCourses<T extends { id: string; name?: string; organization_id?: string; teacher_name?: string; teacher_id?: string; assigned_teachers?: string[]; subjects?: Array<{ teacher_id?: string; teacher_name?: string }> }>(
  courses: T[],
  teacher: { id?: string; user_uid?: string; name?: string; teacher_id?: string; organization_id?: string; assigned_courses?: string[]; courses?: string[] } | null | undefined,
  userUid?: string
): T[] {
  if (!courses || !Array.isArray(courses)) return [];
  if (!teacher && !userUid) return [];

  const assignedList = Array.isArray(teacher?.assigned_courses)
    ? teacher.assigned_courses.map((s) => String(s || '').trim().toLowerCase())
    : (Array.isArray(teacher?.courses) ? teacher.courses.map((s) => String(s || '').trim().toLowerCase()) : []);
  const teacherOrg = teacher?.organization_id ? String(teacher.organization_id).trim() : '';

  const effectiveTeacherOrg = teacherOrg || 'mslb-main';

  return courses.filter((c) => {
    const effectiveCourseOrg = String(c.organization_id || 'mslb-main').trim() || 'mslb-main';
    if (effectiveCourseOrg !== effectiveTeacherOrg) {
      return false;
    }

    // 1. Direct UID / teacher_id / assigned_teachers array match
    if (userUid && c.teacher_id && String(c.teacher_id).trim() === userUid) return true;
    if (teacher?.id && c.teacher_id && String(c.teacher_id).trim() === teacher.id) return true;
    if (teacher?.user_uid && c.teacher_id && String(c.teacher_id).trim() === teacher.user_uid) return true;
    if (teacher?.teacher_id && c.teacher_id && String(c.teacher_id).trim() === teacher.teacher_id) return true;
    if (Array.isArray(c.assigned_teachers)) {
      if (userUid && c.assigned_teachers.includes(userUid)) return true;
      if (teacher?.id && c.assigned_teachers.includes(teacher.id)) return true;
      if (teacher?.teacher_id && c.assigned_teachers.includes(teacher.teacher_id)) return true;
    }

    // 2. Assigned course ID or exact course name match (no arbitrary substring matching)
    const courseIdNorm = String(c.id || '').trim().toLowerCase();
    const courseNameNorm = String(c.name || '').trim().toLowerCase();
    if (assignedList.some((a) => a.length > 0 && (a === courseIdNorm || a === courseNameNorm))) return true;

    // 3. Subject-level teacher assignment by ID
    if (Array.isArray(c.subjects)) {
      const subjectMatch = c.subjects.some((sub) => {
        if (userUid && sub.teacher_id && String(sub.teacher_id).trim() === userUid) return true;
        if (teacher?.id && sub.teacher_id && String(sub.teacher_id).trim() === teacher.id) return true;
        if (teacher?.user_uid && sub.teacher_id && String(sub.teacher_id).trim() === teacher.user_uid) return true;
        if (teacher?.teacher_id && sub.teacher_id && String(sub.teacher_id).trim() === teacher.teacher_id) return true;
        return false;
      });
      if (subjectMatch) return true;
    }

    return false;
  });
}

