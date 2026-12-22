import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { normalizeFirebaseError, withTimeout } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { cacheGet, cacheSet } from '@/lib/cacheManager';
import { dispatchNotification } from '@/lib/dispatchNotification';
import { createRoleNotification } from '@/lib/notifications';
import { DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import type {
  Assignment,
  AssignmentSubmission,
  Course,
  CourseModule,
  CourseProgressSummary,
  Lesson,
  LessonProgressState,
  ResumeLearning,
} from '@/context/DataContext';

const QUERY_CHUNK = 25;
const COURSE_MODULES_CACHE_TTL_MS = 60 * 60 * 1000;
const MODULE_LESSONS_CACHE_TTL_MS = 60 * 60 * 1000;
const LESSON_ASSIGNMENTS_CACHE_TTL_MS = 60 * 60 * 1000;
const ASSIGNMENT_SUBMISSIONS_CACHE_TTL_MS = 60 * 60 * 1000;

type QueryCursor = { order: number; id: string } | null;

function getCourseModulesCacheKey(courseId: string) {
  return `course_modules_${courseId}`;
}

function getModuleLessonsCacheKey(moduleId: string) {
  return `module_lessons_${moduleId}`;
}

function getLessonAssignmentsCacheKey(lessonId: string) {
  return `lesson_assignments_${lessonId}`;
}

function getAssignmentSubmissionsCacheKey(assignmentId: string) {
  return `assignment_submissions_${assignmentId}`;
}

function mergeUniqueById<T extends { id: string }>(existing: T[], incoming: T[]) {
  const map = new Map(existing.map((item) => [item.id, item]));
  incoming.forEach((item) => map.set(item.id, item));
  return Array.from(map.values());
}

function cursorFromItems(items: { order: number; id: string }[]): QueryCursor {
  if (!items.length) return null;
  const last = items[items.length - 1];
  return { order: Number(last.order || 0), id: String(last.id) };
}

function cursorFromIdItems(items: { id: string }[]): QueryCursor {
  if (!items.length) return null;
  const last = items[items.length - 1];
  return { order: 0, id: String(last.id) };
}

function buildCourseModule(docItem: any): CourseModule {
  const data = docItem.data() as any;
  return {
    id: docItem.id,
    course_id: String(data.course_id || ''),
    title: String(data.title || 'Module'),
    order: Number(data.order || 0),
  };
}

function buildLesson(docItem: any): Lesson {
  const data = docItem.data() as any;
  return {
    id: docItem.id,
    course_id: String(data.course_id || ''),
    module_id: String(data.module_id || ''),
    title: String(data.title || 'Lesson'),
    order: Number(data.order || 0),
    description: data.description ? String(data.description) : '',
    duration_minutes: data.duration_minutes != null ? Number(data.duration_minutes) : undefined,
    content_url: data.content_url ? String(data.content_url) : undefined,
    video_url: data.video_url ? String(data.video_url) : undefined,
    pdf_url: data.pdf_url ? String(data.pdf_url) : undefined,
    quiz_id: data.quiz_id ? String(data.quiz_id) : undefined,
    resources: Array.isArray(data.resources) ? data.resources : undefined,
  };
}

function buildAssignment(docItem: any): Assignment {
  const data = docItem.data() as any;
  return {
    id: docItem.id,
    lesson_id: String(data.lesson_id || ''),
    module_id: String(data.module_id || ''),
    course_id: String(data.course_id || ''),
    title: String(data.title || 'Assignment'),
    description: String(data.description || ''),
    due_date: data.due_date ? String(data.due_date) : undefined,
    file_url: data.file_url ? String(data.file_url) : undefined,
  };
}

function buildSubmission(docItem: any): AssignmentSubmission {
  const data = docItem.data() as any;
  return {
    id: docItem.id,
    user_id: String(data.user_id || ''),
    assignment_id: String(data.assignment_id || ''),
    file_url: data.file_url ? String(data.file_url) : undefined,
    text_answer: data.text_answer ? String(data.text_answer) : undefined,
    status: data.status === 'reviewed' ? 'reviewed' : 'submitted',
    feedback: data.feedback ? String(data.feedback) : undefined,
    grade: data.grade ? String(data.grade) : undefined,
    created_at: data.created_at || null,
    reviewed_at: data.reviewed_at || null,
    reviewer_id: data.reviewer_id ? String(data.reviewer_id) : undefined,
  };
}

export interface UseLearningDomainParams {
  userUid?: string;
  userRole?: string;
  effectiveOrgId: string;
  courses: Course[];
  userEnrollments: Record<string, boolean>;
}

export function useLearningDomain({
  userUid,
  userRole,
  effectiveOrgId,
  courses,
  userEnrollments,
}: UseLearningDomainParams) {
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([]);
  const [lessonProgress, setLessonProgress] = useState<Record<string, LessonProgressState>>({});
  const [lastOpenedLessonId, setLastOpenedLessonId] = useState<string | null>(null);
  const [courseContentLoading, setCourseContentLoading] = useState<Record<string, boolean>>({});
  const [courseContentError, setCourseContentError] = useState<Record<string, string>>({});
  const [hasMoreModulesByCourse, setHasMoreModulesByCourse] = useState<Record<string, boolean>>({});
  const [hasMoreLessonsByModule, setHasMoreLessonsByModule] = useState<Record<string, boolean>>({});
  const [hasMoreAssignmentsByLesson, setHasMoreAssignmentsByLesson] = useState<Record<string, boolean>>({});
  const [moduleCursorByCourse, setModuleCursorByCourse] = useState<Record<string, QueryCursor>>({});
  const [lessonCursorByModule, setLessonCursorByModule] = useState<Record<string, QueryCursor>>({});
  const [assignmentCursorByLesson, setAssignmentCursorByLesson] = useState<Record<string, QueryCursor>>({});

  const resetLearning = useCallback(() => {
    setModules([]);
    setLessons([]);
    setAssignments([]);
    setSubmissions([]);
    setLessonProgress({});
    setLastOpenedLessonId(null);
    setCourseContentLoading({});
    setCourseContentError({});
    setHasMoreModulesByCourse({});
    setHasMoreLessonsByModule({});
    setHasMoreAssignmentsByLesson({});
    setModuleCursorByCourse({});
    setLessonCursorByModule({});
    setAssignmentCursorByLesson({});
  }, []);

  const loadCourseModules = useCallback(
    async (courseId: string, append = false): Promise<void> => {
      const contentKey = `courseModules:${courseId}`;
      setCourseContentLoading((prev) => ({ ...prev, [contentKey]: true }));
      setCourseContentError((prev) => ({ ...prev, [contentKey]: '' }));

      try {
        const existingModules = modules
          .filter((module) => module.course_id === courseId)
          .sort((a, b) => a.order - b.order);
        if (!append) {
          const cachedModules = await cacheGet<CourseModule[]>(getCourseModulesCacheKey(courseId));
          if (cachedModules?.length) {
            setModules((prev) =>
              mergeUniqueById(prev.filter((m) => m.course_id !== courseId), cachedModules),
            );
            setHasMoreModulesByCourse((prev) => ({
              ...prev,
              [courseId]: cachedModules.length >= QUERY_CHUNK,
            }));
            setModuleCursorByCourse((prev) => ({
              ...prev,
              [courseId]: cursorFromItems(cachedModules),
            }));
            return;
          }
        }

        const cursor = append
          ? moduleCursorByCourse[courseId] || cursorFromItems(existingModules)
          : null;

        let modulesQuery = query(
          collection(db, 'modules'),
          where('course_id', '==', courseId),
          orderBy('order', 'asc'),
          orderBy(documentId(), 'asc'),
          limit(QUERY_CHUNK),
        );
        if (cursor) modulesQuery = query(modulesQuery, startAfter(cursor.order, cursor.id));

        const moduleSnap = await withTimeout(getDocs(modulesQuery));
        const nextModules = moduleSnap.docs.map(buildCourseModule);
        setModules((prev) => {
          const filtered = append ? prev : prev.filter((module) => module.course_id !== courseId);
          return mergeUniqueById(filtered, nextModules);
        });
        setModuleCursorByCourse((prev) => ({ ...prev, [courseId]: cursorFromItems(nextModules) }));
        setHasMoreModulesByCourse((prev) => ({
          ...prev,
          [courseId]: nextModules.length === QUERY_CHUNK,
        }));
        if (!append) {
          await cacheSet(
            getCourseModulesCacheKey(courseId),
            nextModules,
            COURSE_MODULES_CACHE_TTL_MS,
          ).catch(() => {});
        }
      } catch (err: unknown) {
        setCourseContentError((prev) => ({
          ...prev,
          [contentKey]: normalizeFirebaseError(err, 'Failed to fetch course modules'),
        }));
      } finally {
        setCourseContentLoading((prev) => ({ ...prev, [contentKey]: false }));
      }
    },
    [modules, moduleCursorByCourse],
  );

  const loadLessonsForModule = useCallback(
    async (moduleId: string, append = false): Promise<void> => {
      const contentKey = `moduleLessons:${moduleId}`;
      setCourseContentLoading((prev) => ({ ...prev, [contentKey]: true }));
      setCourseContentError((prev) => ({ ...prev, [contentKey]: '' }));

      try {
        const existingLessons = lessons
          .filter((lesson) => lesson.module_id === moduleId)
          .sort((a, b) => a.order - b.order);
        if (!append) {
          const cachedLessons = await cacheGet<Lesson[]>(getModuleLessonsCacheKey(moduleId));
          if (cachedLessons?.length) {
            setLessons((prev) =>
              mergeUniqueById(prev.filter((lesson) => lesson.module_id !== moduleId), cachedLessons),
            );
            setHasMoreLessonsByModule((prev) => ({
              ...prev,
              [moduleId]: cachedLessons.length >= QUERY_CHUNK,
            }));
            setLessonCursorByModule((prev) => ({
              ...prev,
              [moduleId]: cursorFromItems(cachedLessons),
            }));
            return;
          }
        }

        const cursor = append
          ? lessonCursorByModule[moduleId] || cursorFromItems(existingLessons)
          : null;

        let lessonsQuery = query(
          collection(db, 'lessons'),
          where('module_id', '==', moduleId),
          orderBy('order', 'asc'),
          orderBy(documentId(), 'asc'),
          limit(QUERY_CHUNK),
        );
        if (cursor) lessonsQuery = query(lessonsQuery, startAfter(cursor.order, cursor.id));

        const lessonSnap = await withTimeout(getDocs(lessonsQuery));
        const nextLessons = lessonSnap.docs.map(buildLesson);
        setLessons((prev) => {
          const filtered = append ? prev : prev.filter((lesson) => lesson.module_id !== moduleId);
          return mergeUniqueById(filtered, nextLessons);
        });
        setLessonCursorByModule((prev) => ({ ...prev, [moduleId]: cursorFromItems(nextLessons) }));
        setHasMoreLessonsByModule((prev) => ({
          ...prev,
          [moduleId]: nextLessons.length === QUERY_CHUNK,
        }));
        if (!append) {
          await cacheSet(
            getModuleLessonsCacheKey(moduleId),
            nextLessons,
            MODULE_LESSONS_CACHE_TTL_MS,
          ).catch(() => {});
        }
      } catch (err: unknown) {
        setCourseContentError((prev) => ({
          ...prev,
          [contentKey]: normalizeFirebaseError(err, 'Failed to fetch module lessons'),
        }));
      } finally {
        setCourseContentLoading((prev) => ({ ...prev, [contentKey]: false }));
      }
    },
    [lessons, lessonCursorByModule],
  );

  const loadAssignmentsForLesson = useCallback(
    async (lessonId: string, append = false): Promise<void> => {
      const contentKey = `lessonAssignments:${lessonId}`;
      setCourseContentLoading((prev) => ({ ...prev, [contentKey]: true }));
      setCourseContentError((prev) => ({ ...prev, [contentKey]: '' }));

      try {
        const existingAssignments = assignments.filter((a) => a.lesson_id === lessonId);
        if (!append) {
          const cachedAssignments = await cacheGet<Assignment[]>(
            getLessonAssignmentsCacheKey(lessonId),
          );
          if (cachedAssignments?.length) {
            setAssignments((prev) =>
              mergeUniqueById(
                prev.filter((assignment) => assignment.lesson_id !== lessonId),
                cachedAssignments,
              ),
            );
            setHasMoreAssignmentsByLesson((prev) => ({
              ...prev,
              [lessonId]: cachedAssignments.length >= QUERY_CHUNK,
            }));
            setAssignmentCursorByLesson((prev) => ({
              ...prev,
              [lessonId]: cursorFromIdItems(cachedAssignments),
            }));
            return;
          }
        }

        const cursor = append
          ? assignmentCursorByLesson[lessonId] ||
            (existingAssignments.length
              ? { order: 0, id: existingAssignments[existingAssignments.length - 1].id }
              : null)
          : null;

        let assignmentQuery = query(
          collection(db, 'assignments'),
          where('lesson_id', '==', lessonId),
          orderBy(documentId(), 'asc'),
          limit(QUERY_CHUNK),
        );
        if (cursor) assignmentQuery = query(assignmentQuery, startAfter(cursor.id));

        const assignmentSnap = await withTimeout(getDocs(assignmentQuery));
        const nextAssignments = assignmentSnap.docs.map(buildAssignment);
        setAssignments((prev) => {
          const filtered = append
            ? prev
            : prev.filter((assignment) => assignment.lesson_id !== lessonId);
          return mergeUniqueById(filtered, nextAssignments);
        });
        setAssignmentCursorByLesson((prev) => ({
          ...prev,
          [lessonId]: nextAssignments.length
            ? { order: 0, id: nextAssignments[nextAssignments.length - 1].id }
            : null,
        }));
        setHasMoreAssignmentsByLesson((prev) => ({
          ...prev,
          [lessonId]: nextAssignments.length === QUERY_CHUNK,
        }));
        if (!append) {
          await cacheSet(
            getLessonAssignmentsCacheKey(lessonId),
            nextAssignments,
            LESSON_ASSIGNMENTS_CACHE_TTL_MS,
          ).catch(() => {});
        }
      } catch (err: unknown) {
        setCourseContentError((prev) => ({
          ...prev,
          [contentKey]: normalizeFirebaseError(err, 'Failed to fetch lesson assignments'),
        }));
      } finally {
        setCourseContentLoading((prev) => ({ ...prev, [contentKey]: false }));
      }
    },
    [assignments, assignmentCursorByLesson],
  );

  const loadSubmissionsForAssignment = useCallback(async (assignmentId: string): Promise<void> => {
    const contentKey = `assignmentSubmissions:${assignmentId}`;
    setCourseContentLoading((prev) => ({ ...prev, [contentKey]: true }));
    setCourseContentError((prev) => ({ ...prev, [contentKey]: '' }));

    try {
      if (!assignmentId) {
        throw new Error('Invalid assignment id');
      }

      const scopedCacheKey = getAssignmentSubmissionsCacheKey(`${userUid || 'anon'}:${effectiveOrgId}:${assignmentId}`);
      const cachedSubmissions = await cacheGet<AssignmentSubmission[]>(scopedCacheKey);
      if (cachedSubmissions?.length) {
        setSubmissions((prev) =>
          mergeUniqueById(
            prev.filter((submission) => submission.assignment_id !== assignmentId),
            cachedSubmissions,
          ),
        );
        setCourseContentError((prev) => ({ ...prev, [contentKey]: '' }));
        return;
      }

      const submissionsQuery = query(
        collection(db, 'submissions'),
        where('assignment_id', '==', assignmentId),
        where('organization_id', '==', effectiveOrgId),
        orderBy(documentId(), 'asc'),
        limit(200),
      );
      const submissionSnap = await withTimeout(getDocs(submissionsQuery));
      const nextSubmissions = submissionSnap.docs.map(buildSubmission);
      setSubmissions((prev) =>
        mergeUniqueById(
          prev.filter((submission) => submission.assignment_id !== assignmentId),
          nextSubmissions,
        ),
      );
      await cacheSet(
        scopedCacheKey,
        nextSubmissions,
        ASSIGNMENT_SUBMISSIONS_CACHE_TTL_MS,
      ).catch(() => {});
      setCourseContentError((prev) => ({ ...prev, [contentKey]: '' }));
    } catch (err: unknown) {
      setCourseContentError((prev) => ({
        ...prev,
        [contentKey]: normalizeFirebaseError(err, 'Failed to fetch submissions'),
      }));
    } finally {
      setCourseContentLoading((prev) => ({ ...prev, [contentKey]: false }));
    }
  }, [effectiveOrgId, userUid]);

  const fetchCourseModules = useCallback(
    (courseId: string) => loadCourseModules(courseId, false),
    [loadCourseModules],
  );
  const fetchMoreCourseModules = useCallback(
    (courseId: string) => loadCourseModules(courseId, true),
    [loadCourseModules],
  );
  const fetchLessonsForModule = useCallback(
    (moduleId: string) => loadLessonsForModule(moduleId, false),
    [loadLessonsForModule],
  );
  const fetchMoreLessonsForModule = useCallback(
    (moduleId: string) => loadLessonsForModule(moduleId, true),
    [loadLessonsForModule],
  );
  const fetchAssignmentsForLesson = useCallback(
    (lessonId: string) => loadAssignmentsForLesson(lessonId, false),
    [loadAssignmentsForLesson],
  );
  const fetchMoreAssignmentsForLesson = useCallback(
    (lessonId: string) => loadAssignmentsForLesson(lessonId, true),
    [loadAssignmentsForLesson],
  );
  const fetchSubmissionsForAssignment = useCallback(
    (assignmentId: string) => loadSubmissionsForAssignment(assignmentId),
    [loadSubmissionsForAssignment],
  );

  const fetchLearning = useCallback(async () => {
    if (!userUid) {
      setModules([]);
      setLessons([]);
      setAssignments([]);
      setSubmissions([]);
      setLessonProgress({});
      setLastOpenedLessonId(null);
      return;
    }

    try {
      const progressQuery = query(
        collection(db, 'lesson_progress'),
        where('user_id', '==', userUid),
        limit(500),
      );
      const canReviewSubmissions =
        userRole === 'teacher' ||
        userRole === 'assistant_teacher' ||
        userRole === 'admin' ||
        userRole === 'super_admin';
      const submissionsQuery = canReviewSubmissions
        ? query(
            collection(db, 'submissions'),
            where('organization_id', '==', effectiveOrgId),
            limit(500),
          )
        : query(collection(db, 'submissions'), where('user_id', '==', userUid), limit(200));

      const [progressSnap, submissionSnap, learningStateSnap] = await Promise.all([
        withTimeout(getDocs(progressQuery)),
        withTimeout(getDocs(submissionsQuery)),
        withTimeout(getDoc(doc(db, 'learning_state', userUid))),
      ]);

      const nextProgress: Record<string, LessonProgressState> = {};
      progressSnap.forEach((d) => {
        const data = d.data() as any;
        if (data.completed) {
          nextProgress[String(data.lesson_id)] = {
            completed: !!data.completed,
            quizCompleted: !!data.quiz_completed,
            lastOpenedAt: data.last_opened_at?.toDate
              ? data.last_opened_at.toDate().getTime()
              : undefined,
          };
        }
      });

      const nextSubmissions: AssignmentSubmission[] = [];
      submissionSnap.forEach((d) => {
        const data = d.data() as any;
        if (canReviewSubmissions && (data.organization_id || DEFAULT_ORGANIZATION_ID) !== effectiveOrgId) {
          return;
        }
        nextSubmissions.push({
          id: d.id,
          user_id: String(data.user_id || ''),
          assignment_id: String(data.assignment_id || ''),
          file_url: data.file_url ? String(data.file_url) : undefined,
          text_answer: data.text_answer ? String(data.text_answer) : '',
          status: data.status === 'reviewed' ? 'reviewed' : 'submitted',
          feedback: data.feedback ? String(data.feedback) : '',
          grade: data.grade ? String(data.grade) : '',
          created_at: data.created_at || null,
          reviewed_at: data.reviewed_at || null,
          reviewer_id: data.reviewer_id ? String(data.reviewer_id) : '',
        });
      });

      if (learningStateSnap.exists()) {
        const state = learningStateSnap.data() as any;
        setLastOpenedLessonId(state.last_opened_lesson_id ? String(state.last_opened_lesson_id) : null);
      } else {
        setLastOpenedLessonId(null);
      }

      setLessonProgress(nextProgress);
      setSubmissions(nextSubmissions);
    } catch (err: any) {
      logger.warn(
        'Failed to fetch structured learning:',
        normalizeFirebaseError(err, 'Failed to fetch learning'),
      );
      setSubmissions([]);
      setLessonProgress({});
      setLastOpenedLessonId(null);
    }
  }, [userRole, userUid, effectiveOrgId]);

  const getModulesForCourse = useCallback(
    (courseId: string) =>
      modules.filter((m) => m.course_id === courseId).sort((a, b) => a.order - b.order),
    [modules],
  );

  const getLessonsForModule = useCallback(
    (moduleId: string) =>
      lessons.filter((l) => l.module_id === moduleId).sort((a, b) => a.order - b.order),
    [lessons],
  );

  const getLessonById = useCallback(
    (lessonId: string) => lessons.find((lesson) => lesson.id === lessonId) || null,
    [lessons],
  );

  const getAssignmentsForLesson = useCallback(
    (lessonId: string) =>
      assignments
        .filter((assignment) => assignment.lesson_id === lessonId)
        .sort((a, b) => String(a.due_date || '').localeCompare(String(b.due_date || ''))),
    [assignments],
  );

  const getSubmissionForAssignment = useCallback(
    (assignmentId: string) =>
      submissions.find(
        (submission) => submission.assignment_id === assignmentId && submission.user_id === userUid,
      ) || null,
    [submissions, userUid],
  );

  const getSubmissionsForAssignment = useCallback(
    (assignmentId: string) =>
      submissions
        .filter((submission) => submission.assignment_id === assignmentId)
        .sort((a, b) => {
          const aTime = a.created_at?.toDate ? a.created_at.toDate().getTime() : 0;
          const bTime = b.created_at?.toDate ? b.created_at.toDate().getTime() : 0;
          return bTime - aTime;
        }),
    [submissions],
  );

  const markLessonOpened = useCallback(
    async (lesson: Lesson) => {
      if (!userUid) return;
      setLastOpenedLessonId(lesson.id);
      setLessonProgress((prev) => ({
        ...prev,
        [lesson.id]: {
          completed: prev[lesson.id]?.completed || false,
          quizCompleted: prev[lesson.id]?.quizCompleted || false,
          lastOpenedAt: Date.now(),
        },
      }));
      await withTimeout(
        setDoc(
          doc(db, 'learning_state', userUid),
          {
            user_id: userUid,
            organization_id: effectiveOrgId,
            last_opened_lesson_id: lesson.id,
            updated_at: serverTimestamp(),
          },
          { merge: true },
        ),
      ).catch(() => {});
    },
    [effectiveOrgId, userUid],
  );

  const markLessonComplete = useCallback(
    async (lesson: Lesson): Promise<boolean> => {
      if (!userUid) return false;
      try {
        const targetCourseOrg =
          courses.find((c) => c.id === lesson.course_id)?.organization_id || effectiveOrgId;
        const alreadyQuizDone = Boolean(lessonProgress[lesson.id]?.quizCompleted);
        await withTimeout(
          setDoc(
            doc(db, 'lesson_progress', `${userUid}_${lesson.id}`),
            {
              user_id: userUid,
              course_id: lesson.course_id,
              module_id: lesson.module_id,
              lesson_id: lesson.id,
              organization_id: targetCourseOrg,
              completed: true,
              ...(alreadyQuizDone ? { quiz_completed: true } : {}),
              updated_at: serverTimestamp(),
            },
            { merge: true },
          ),
        );
        setLessonProgress((prev) => ({
          ...prev,
          [lesson.id]: {
            completed: true,
            quizCompleted: prev[lesson.id]?.quizCompleted || false,
            lastOpenedAt: prev[lesson.id]?.lastOpenedAt,
          },
        }));
        return true;
      } catch (err: any) {
        logger.warn(
          'Failed to mark lesson complete:',
          normalizeFirebaseError(err, 'Failed to save progress'),
        );
        return false;
      }
    },
    [courses, effectiveOrgId, lessonProgress, userUid],
  );

  const markLessonQuizComplete = useCallback(
    async (lesson: Lesson): Promise<boolean> => {
      if (!userUid) return false;
      setLessonProgress((prev) => ({
        ...prev,
        [lesson.id]: {
          completed: true,
          quizCompleted: true,
          lastOpenedAt: prev[lesson.id]?.lastOpenedAt,
        },
      }));
      try {
        const targetCourseOrg =
          courses.find((c) => c.id === lesson.course_id)?.organization_id || effectiveOrgId;
        await withTimeout(
          setDoc(
            doc(db, 'lesson_progress', `${userUid}_${lesson.id}`),
            {
              user_id: userUid,
              course_id: lesson.course_id,
              module_id: lesson.module_id,
              lesson_id: lesson.id,
              organization_id: targetCourseOrg,
              completed: true,
              quiz_completed: true,
              updated_at: serverTimestamp(),
            },
            { merge: true },
          ),
          15000,
        );
        return true;
      } catch (err: any) {
        const code = String(err?.code || '');
        if (code.includes('permission-denied') || code.includes('unauthenticated')) {
          logger.warn(
            'Permission denied saving lesson quiz:',
            normalizeFirebaseError(err, 'Failed to save lesson quiz'),
          );
          return false;
        }
        logger.warn(
          'Failed to save lesson quiz immediately (queued offline):',
          normalizeFirebaseError(err, 'Failed to save lesson quiz'),
        );
        return true;
      }
    },
    [courses, effectiveOrgId, userUid],
  );

  const submitAssignment = useCallback(
    async (params: { assignmentId: string; textAnswer?: string; fileUrl?: string }): Promise<boolean> => {
      if (!userUid) return false;
      try {
        const docId = `${userUid}_${params.assignmentId}`;
        const matchedAssign = assignments.find((a) => a.id === params.assignmentId);
        const targetOrg =
          (matchedAssign && courses.find((c) => c.id === matchedAssign.course_id)?.organization_id) ||
          effectiveOrgId;
        await withTimeout(
          setDoc(
            doc(db, 'submissions', docId),
            {
              user_id: userUid,
              assignment_id: params.assignmentId,
              course_id: matchedAssign?.course_id || '',
              organization_id: targetOrg,
              file_url: params.fileUrl || '',
              text_answer: params.textAnswer || '',
              status: 'submitted',
              submitted_at: serverTimestamp(),
              created_at: serverTimestamp(),
              updated_at: serverTimestamp(),
            },
            { merge: true },
          ),
        );
        await createRoleNotification({
          title: 'Assignment Submitted',
          message: 'A student has submitted an assignment for review.',
          roles: ['teacher'],
          category: 'assignment_submitted',
          organization_id: targetOrg,
        }).catch(() => {});
        await fetchLearning();
        return true;
      } catch (err: any) {
        logger.warn(
          'Failed to submit assignment:',
          normalizeFirebaseError(err, 'Failed to submit assignment'),
        );
        return false;
      }
    },
    [assignments, courses, effectiveOrgId, fetchLearning, userUid],
  );

  const reviewSubmission = useCallback(
    async (params: { submissionId: string; feedback: string; grade?: string }): Promise<boolean> => {
      if (!userUid) return false;
      try {
        const target = submissions.find((s) => s.id === params.submissionId);
        if (!target) return false;
        await withTimeout(
          updateDoc(doc(db, 'submissions', params.submissionId), {
            status: 'reviewed',
            feedback: params.feedback.trim(),
            grade: (params.grade || '').trim(),
            reviewer_id: userUid,
            reviewed_at: serverTimestamp(),
            updated_at: serverTimestamp(),
          }),
        );
        await dispatchNotification({
          channel: 'assignments',
          event: 'assignment_posted',
          title: 'Assignment Reviewed',
          body: 'Your assignment has been reviewed. Open the lesson to view feedback and marks.',
          recipientIds: [target.user_id],
          organization_id: effectiveOrgId,
          dedupeId: `assignment_reviewed:${params.submissionId}`,
        }).catch(() => {});
        await fetchLearning();
        return true;
      } catch (err: any) {
        logger.warn(
          'Failed to review submission:',
          normalizeFirebaseError(err, 'Failed to review submission'),
        );
        return false;
      }
    },
    [effectiveOrgId, fetchLearning, submissions, userUid],
  );

  const getResumeLearning = useCallback((): ResumeLearning | null => {
    try {
      if (lastOpenedLessonId) {
        const lastLesson = lessons.find((lesson) => lesson.id === lastOpenedLessonId);
        if (lastLesson && !lessonProgress[lastLesson.id]?.completed) {
          if (userRole === 'student' && !userEnrollments[lastLesson.course_id]) {
            // Not enrolled in this course; skip
          } else {
            const module = modules.find((m) => m.id === lastLesson.module_id);
            const course = courses.find((c) => c.id === lastLesson.course_id);
            if (module && course && course.id) {
              return {
                courseId: String(course.id),
                courseName: String(course.name || 'Course'),
                moduleId: String(module.id || ''),
                moduleTitle: String(module.title || 'Module'),
                lessonId: String(lastLesson.id || ''),
                lessonTitle: String(lastLesson.title || 'Lesson'),
              };
            }
          }
        }
      }
      const candidateCourses =
        userRole === 'student' ? courses.filter((c) => Boolean(userEnrollments[c.id])) : courses;

      for (const course of candidateCourses) {
        if (!course?.id) continue;
        const cModules = getModulesForCourse(course.id);
        for (const module of cModules) {
          if (!module?.id) continue;
          const mLessons = getLessonsForModule(module.id);
          const nextLesson = mLessons.find(
            (lesson) => lesson?.id && !lessonProgress[lesson.id]?.completed,
          );
          if (nextLesson?.id) {
            return {
              courseId: String(course.id),
              courseName: String(course.name || 'Course'),
              moduleId: String(module.id),
              moduleTitle: String(module.title || 'Module'),
              lessonId: String(nextLesson.id),
              lessonTitle: String(nextLesson.title || 'Lesson'),
            };
          }
        }
      }
      return null;
    } catch {
      return null;
    }
  }, [
    courses,
    getLessonsForModule,
    getModulesForCourse,
    lastOpenedLessonId,
    lessonProgress,
    lessons,
    modules,
    userRole,
    userEnrollments,
  ]);

  const getCourseProgress = useCallback(
    (courseId: string): CourseProgressSummary => {
      const courseLessons = lessons.filter((lesson) => lesson.course_id === courseId);
      const totalLessons = courseLessons.length;
      const lessonsDone = courseLessons.filter((lesson) => lessonProgress[lesson.id]?.completed).length;
      const quizzesDone = courseLessons.filter(
        (lesson) => lessonProgress[lesson.id]?.quizCompleted,
      ).length;
      const completionPercent =
        totalLessons === 0 ? 0 : Math.round((lessonsDone / totalLessons) * 100);
      return { totalLessons, lessonsDone, quizzesDone, completionPercent };
    },
    [lessons, lessonProgress],
  );

  useEffect(() => {
    fetchLearning().catch(() => {});
  }, [fetchLearning]);

  return {
    modules,
    lessons,
    assignments,
    submissions,
    lessonProgress,
    courseContentLoading,
    courseContentError,
    hasMoreModulesByCourse,
    hasMoreLessonsByModule,
    hasMoreAssignmentsByLesson,
    resetLearning,
    fetchLearning,
    fetchCourseModules,
    fetchMoreCourseModules,
    fetchLessonsForModule,
    fetchMoreLessonsForModule,
    fetchAssignmentsForLesson,
    fetchMoreAssignmentsForLesson,
    fetchSubmissionsForAssignment,
    getModulesForCourse,
    getLessonsForModule,
    getLessonById,
    getAssignmentsForLesson,
    getSubmissionForAssignment,
    getSubmissionsForAssignment,
    markLessonOpened,
    markLessonComplete,
    markLessonQuizComplete,
    submitAssignment,
    reviewSubmission,
    getResumeLearning,
    getCourseProgress,
  };
}
