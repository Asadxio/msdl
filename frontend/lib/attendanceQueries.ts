/**
 * Authoritative client Firestore query builders for `attendance` collection reads.
 *
 * Aligns Admin, Teacher, Assistant Teacher, and Student queries with `firestore.rules`
 * `match /attendance/{attendanceId} allow list` static query evaluation:
 * - Admin: always scopes by `organization_id` (including `mslb-main`)
 * - Teacher / Assistant Teacher: always scopes by `organization_id` plus either assigned `course_id`
 *   (`==` or `in` up to 10 IDs) or `marked_by_uid == request.auth.uid`
 * - Student: scopes by `user_id == request.auth.uid`
 */
import { limit, orderBy, where, type QueryConstraint } from 'firebase/firestore';
import { DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';

export interface BuildScopedAttendanceConstraintsInput {
  role: 'admin' | 'teacher' | 'student';
  organizationId?: string;
  userUid?: string;
  courseId?: string;
  assignedCourseIds?: string[];
  date?: string;
  orderByMarkedAtDesc?: boolean;
  maxLimit?: number;
}

export function buildScopedAttendanceConstraints(
  input: BuildScopedAttendanceConstraintsInput
): QueryConstraint[] {
  const orgId = String(input.organizationId || '').trim() || DEFAULT_ORGANIZATION_ID;
  const uid = String(input.userUid || '').trim();
  const maxLimit = typeof input.maxLimit === 'number' && input.maxLimit > 0 ? input.maxLimit : undefined;

  if (input.role === 'student') {
    if (!uid) {
      throw new Error('Student attendance query requires userUid');
    }
    const constraints: QueryConstraint[] = [where('user_id', '==', uid)];
    if (input.date) constraints.push(where('date', '==', input.date));
    if (maxLimit) constraints.push(limit(maxLimit));
    return constraints;
  }

  if (input.role === 'admin') {
    const constraints: QueryConstraint[] = [where('organization_id', '==', orgId)];
    const cleanCourseId = String(input.courseId || '').trim();
    if (cleanCourseId && cleanCourseId !== 'all') {
      constraints.push(where('course_id', '==', cleanCourseId));
    }
    if (input.date) constraints.push(where('date', '==', input.date));
    if (input.orderByMarkedAtDesc) constraints.push(orderBy('marked_at', 'desc'));
    if (maxLimit) constraints.push(limit(maxLimit));
    return constraints;
  }

  // Teacher / Assistant Teacher: must filter by organization_id AND (course_id OR marked_by_uid)
  const constraints: QueryConstraint[] = [where('organization_id', '==', orgId)];
  const cleanCourseId = String(input.courseId || '').trim();
  const uniqueAssigned = Array.from(
    new Set((input.assignedCourseIds || []).map((id) => String(id || '').trim()).filter(Boolean))
  ).slice(0, 10);

  if (cleanCourseId && cleanCourseId !== 'all') {
    constraints.push(where('course_id', '==', cleanCourseId));
  } else if (uniqueAssigned.length > 0) {
    constraints.push(where('course_id', 'in', uniqueAssigned));
  } else if (uid) {
    constraints.push(where('marked_by_uid', '==', uid));
  } else {
    throw new Error('Teacher attendance query requires courseId, assignedCourseIds, or userUid');
  }

  if (input.date) constraints.push(where('date', '==', input.date));
  if (maxLimit) constraints.push(limit(maxLimit));
  return constraints;
}
