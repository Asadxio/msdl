import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { normalizeFirebaseError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { filterTeacherAssignedCourses } from '@/lib/enrollments';
import { DEFAULT_ORGANIZATION_ID, getActiveOrganizationIdSync } from '@/lib/tenantContext';
import type { Course, Teacher } from '@/context/DataContext';

export interface UseEnrollmentsDomainParams {
  userUid?: string;
  userRole?: string;
  profileTeacherId?: string;
  effectiveOrgId: string;
  courses: Course[];
  teachers: Teacher[];
}

export function useEnrollmentsDomain({
  userUid,
  userRole,
  profileTeacherId,
  effectiveOrgId,
  courses,
  teachers,
}: UseEnrollmentsDomainParams) {
  const [userEnrollments, setUserEnrollments] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!userUid) {
      setUserEnrollments({});
      return;
    }
    const q = query(
      collection(db, 'enrollments'),
      where('user_id', '==', userUid),
      where('status', '==', 'active'),
      where('organization_id', '==', effectiveOrgId),
      limit(200),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const map: Record<string, boolean> = {};
        snap.forEach((d) => {
          const data = d.data();
          const docOrg = data.organization_id || DEFAULT_ORGANIZATION_ID;
          if (docOrg !== effectiveOrgId) return;
          if (data.course_id) {
            map[String(data.course_id)] = true;
          }
        });
        setUserEnrollments(map);
      },
      (err) => {
        logger.warn('User enrollments listener failed:', err);
      },
    );
    return () => unsub();
  }, [userUid, effectiveOrgId]);

  const enrolledCourses = useMemo(() => {
    if (userRole === 'admin' || userRole === 'super_admin') return courses;
    if (userRole === 'teacher' || userRole === 'assistant_teacher') {
      const currentTeacher = teachers.find(
        (t) =>
          t.id === userUid ||
          t.user_uid === userUid ||
          (profileTeacherId && t.teacher_id === profileTeacherId),
      );
      return filterTeacherAssignedCourses(courses, currentTeacher, userUid);
    }
    return courses.filter((c) => Boolean(userEnrollments[c.id]));
  }, [courses, userRole, profileTeacherId, userEnrollments, teachers, userUid]);

  const isEnrolledInCourse = useCallback(
    (courseId: string): boolean => {
      if (!courseId) return false;
      if (userRole === 'admin' || userRole === 'super_admin') {
        return true;
      }
      if (userRole === 'teacher' || userRole === 'assistant_teacher') {
        return enrolledCourses.some((c) => c.id === courseId);
      }
      return Boolean(userEnrollments[courseId]);
    },
    [userRole, userEnrollments, enrolledCourses],
  );

  const enrollStudent = useCallback(
    async (studentUid: string, courseId: string): Promise<boolean> => {
      if (!studentUid || !courseId) return false;
      try {
        const enrollmentDocId = `${studentUid}:${courseId}`;
        const targetCourse = courses.find((c) => c.id === courseId);
        const organization_id =
          targetCourse?.organization_id || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID;

        if (targetCourse) {
          const isDefaultTenant = organization_id === DEFAULT_ORGANIZATION_ID;
          await setDoc(
            doc(db, 'courses', courseId),
            {
              name: targetCourse.name,
              organization_id,
              teacher_name: targetCourse.teacher_name || 'Faculty',
              schedule: targetCourse.schedule || 'Mon to Fri',
              class_time: targetCourse.class_time || '10:00 AM',
              description: targetCourse.description || '',
              admission_fee: targetCourse.admission_fee ?? (isDefaultTenant ? 100 : 0),
              course_fee: targetCourse.course_fee ?? (isDefaultTenant ? 500 : 0),
              fee: targetCourse.fee ?? (isDefaultTenant ? 500 : 0),
              status: 'active',
              updated_at: serverTimestamp(),
            },
            { merge: true },
          ).catch(() => {});
        }

        await setDoc(
          doc(db, 'enrollments', enrollmentDocId),
          {
            user_id: studentUid,
            course_id: courseId,
            organization_id,
            status: 'active',
            enrolled_at: serverTimestamp(),
            created_at: serverTimestamp(),
            updated_at: serverTimestamp(),
          },
          { merge: true },
        );
        if (studentUid === userUid) {
          setUserEnrollments((prev) => ({ ...prev, [courseId]: true }));
        }
        return true;
      } catch (err: unknown) {
        logger.warn('Failed to enroll student:', normalizeFirebaseError(err, 'Failed to enroll student'));
        return false;
      }
    },
    [userUid, courses],
  );

  const unenrollStudent = useCallback(
    async (studentUid: string, courseId: string): Promise<boolean> => {
      if (!studentUid || !courseId) return false;
      try {
        const enrollmentDocId = `${studentUid}:${courseId}`;
        await updateDoc(doc(db, 'enrollments', enrollmentDocId), {
          status: 'cancelled',
          updated_at: serverTimestamp(),
        });
        if (studentUid === userUid) {
          setUserEnrollments((prev) => {
            const next = { ...prev };
            delete next[courseId];
            return next;
          });
        }
        return true;
      } catch (err: unknown) {
        logger.warn(
          'Failed to unenroll student:',
          normalizeFirebaseError(err, 'Failed to unenroll student'),
        );
        return false;
      }
    },
    [userUid],
  );

  return {
    userEnrollments,
    enrolledCourses,
    isEnrolledInCourse,
    enrollStudent,
    unenrollStudent,
  };
}
