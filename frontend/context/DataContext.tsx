/* eslint-disable react-hooks/exhaustive-deps */
/* eslint-disable @typescript-eslint/no-unused-vars */
import React, { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  collection,
  getDocs,
  getDoc,
  addDoc,
  serverTimestamp,
  doc,
  updateDoc,
  setDoc,
  query,
  where,
  limit,
  orderBy,
  startAfter,
  documentId,
  onSnapshot,
  type DocumentSnapshot,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/context/AuthContext';
import { normalizeFirebaseError, withTimeout } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { dispatchNotification } from '@/lib/dispatchNotification';
import { createRoleNotification } from '@/lib/notifications';
import { cacheGet, cacheSet } from '@/lib/cacheManager';
import { perfStart, perfEnd } from '@/lib/performanceMonitor';
import { isFounderEmail } from '@/lib/founderPolicy';
import { filterTeacherAssignedCourses } from '@/lib/enrollments';
import { OFFICIAL_COURSES_CATALOG, mergeWithOfficialCourses } from '@/lib/officialCourses';
import { getActiveOrganizationIdSync, useActiveOrganization, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';

const QUERY_CHUNK = 25;

export type CourseSubject = {
  id: string;
  name: string;
  teacher_id?: string;
  teacher_name?: string;
  schedule?: string;
};

export const OFFICIAL_COURSE_FEES: Record<string, number> = {
  'rabiya': 500,
  'rabiya jamat': 500,
  'ula': 500,
  'ula jamat': 500,
  'aidadiya': 500,
  'aaidadiya': 500,
  'aidadiya jamat': 500,
  'aaidadiya jamat': 500,
  'salisa': 500,
  'salisa jamat': 500,
  'khamsa': 500,
  'khamsa jamat': 500,
  'mubaligha': 300,
  'mubaligha course': 300,
  'madani qaida': 200,
  'urdu': 100,
  'urdu course': 100,
  'short courses': 0,
  'short course': 0,
  'nazara': 300,
  'nazara course': 300,
  'arabic grammar': 400,
  'qirat': 500,
  'qirat course': 500,
};

export function resolveOfficialCourseFee(name: string, explicitFee?: number): number {
  if (typeof explicitFee === 'number') return explicitFee;
  const key = String(name || '').trim().toLowerCase();
  if (OFFICIAL_COURSE_FEES[key] !== undefined) return OFFICIAL_COURSE_FEES[key];
  return 500;
}

export type Course = {
  id: string;
  name: string;
  organization_id?: string;
  teacher_name: string;
  teacher_id?: string;
  schedule: string;
  time?: string;
  class_time?: string;
  description: string;
  class_link: string;
  meet_link?: string;
  subjects?: CourseSubject[];
  course_fee?: number;
  admission_fee?: number;
  fee?: number;
  status?: 'active' | 'inactive';
  assigned_teachers?: string[];
};

export type Teacher = {
  id: string;
  user_uid?: string;
  teacher_id?: string;
  name: string;
  organization_id?: string;
  title: string;
  courses: string[];
  assigned_courses?: string[];
  photo_url?: string;
  bio?: string;
  qualifications?: string[] | string;
  islamic_qualification?: string;
  specializations?: string[] | string;
  experience_years?: string | number;
  languages?: string[] | string;
  verification_status?: 'approved' | 'pending' | 'verified';
  email?: string;
  phone?: string;
  status?: string;
};

export type Book = {
  id: string;
  title: string;
  description?: string;
  file_url: string;
  pdf_url: string;
  category: string;
  category_id?: string;
  organization_id?: string;
  institution_name?: string;
  deleted?: boolean;
};

export type CourseModule = {
  id: string;
  course_id: string;
  title: string;
  order: number;
};

export type Lesson = {
  id: string;
  course_id: string;
  module_id: string;
  title: string;
  order: number;
  description?: string;
  duration_minutes?: number;
  content_url?: string;
  video_url?: string;
  pdf_url?: string;
  quiz_id?: string;
  resources?: { type: 'video' | 'pdf'; title: string; url: string }[];
};

export type Assignment = {
  id: string;
  lesson_id: string;
  module_id: string;
  course_id: string;
  title: string;
  description: string;
  due_date?: string;
  file_url?: string;
};

export type SubmissionStatus = 'submitted' | 'reviewed';

export type AssignmentSubmission = {
  id: string;
  user_id: string;
  assignment_id: string;
  file_url?: string;
  text_answer?: string;
  status: SubmissionStatus;
  feedback?: string;
  grade?: string;
  created_at?: { toDate?: () => Date } | null;
  reviewed_at?: { toDate?: () => Date } | null;
  reviewer_id?: string;
};

export type ResumeLearning = {
  courseId: string;
  courseName: string;
  moduleId: string;
  moduleTitle: string;
  lessonId: string;
  lessonTitle: string;
};

export type LessonProgressState = {
  completed: boolean;
  quizCompleted: boolean;
  lastOpenedAt?: number;
};

export type CourseProgressSummary = {
  totalLessons: number;
  lessonsDone: number;
  quizzesDone: number;
  completionPercent: number;
};

type QueryCursor = { order: number; id: string } | null;

type DataContextType = {
  courses: Course[];
  teachers: Teacher[];
  books: Book[];
  loading: boolean;
  booksLoading: boolean;
  modules: CourseModule[];
  lessons: Lesson[];
  assignments: Assignment[];
  submissions: AssignmentSubmission[];
  lessonProgress: Record<string, LessonProgressState>;
  error: string | null;
  courseContentLoading: Record<string, boolean>;
  courseContentError: Record<string, string>;
  hasMoreModulesByCourse: Record<string, boolean>;
  hasMoreLessonsByModule: Record<string, boolean>;
  hasMoreAssignmentsByLesson: Record<string, boolean>;
  refetch: () => void;
  refetchBooks: (orgId?: string) => Promise<boolean>;
  refetchLearning: () => Promise<void>;
  fetchCourseModules: (courseId: string) => Promise<void>;
  fetchMoreCourseModules: (courseId: string) => Promise<void>;
  fetchLessonsForModule: (moduleId: string) => Promise<void>;
  fetchMoreLessonsForModule: (moduleId: string) => Promise<void>;
  fetchAssignmentsForLesson: (lessonId: string) => Promise<void>;
  fetchMoreAssignmentsForLesson: (lessonId: string) => Promise<void>;
  fetchSubmissionsForAssignment: (assignmentId: string) => Promise<void>;
  getModulesForCourse: (courseId: string) => CourseModule[];
  getLessonsForModule: (moduleId: string) => Lesson[];
  getLessonById: (lessonId: string) => Lesson | null;
  getAssignmentsForLesson: (lessonId: string) => Assignment[];
  getSubmissionForAssignment: (assignmentId: string) => AssignmentSubmission | null;
  getSubmissionsForAssignment: (assignmentId: string) => AssignmentSubmission[];
  markLessonOpened: (lesson: Lesson) => Promise<void>;
  markLessonComplete: (lesson: Lesson) => Promise<boolean>;
  markLessonQuizComplete: (lesson: Lesson) => Promise<boolean>;
  submitAssignment: (params: {
    assignmentId: string;
    textAnswer?: string;
    fileUrl?: string;
  }) => Promise<boolean>;
  reviewSubmission: (params: {
    submissionId: string;
    feedback: string;
    grade?: string;
  }) => Promise<boolean>;
  getResumeLearning: () => ResumeLearning | null;
  getCourseProgress: (courseId: string) => CourseProgressSummary;
  userEnrollments: Record<string, boolean>;
  enrolledCourses: Course[];
  isEnrolledInCourse: (courseId: string) => boolean;
  enrollStudent: (userId: string, courseId: string) => Promise<boolean>;
  unenrollStudent: (userId: string, courseId: string) => Promise<boolean>;
  addBook: (
    title: string,
    file_url: string,
    category: string,
    category_id?: string,
    description?: string,
    organization_id?: string,
  ) => Promise<boolean>;
  deleteBook: (bookId: string) => Promise<boolean>;
};

function getCoursesCacheKey(orgId: string) {
  return `courses_cache_${orgId}_v2`;
}

function getTeachersCacheKey(orgId: string) {
  return `teachers_cache_${orgId}_v2`;
}
const COURSE_MODULES_CACHE_TTL_MS = 60 * 60 * 1000;
const MODULE_LESSONS_CACHE_TTL_MS = 60 * 60 * 1000;
const LESSON_ASSIGNMENTS_CACHE_TTL_MS = 60 * 60 * 1000;
const ASSIGNMENT_SUBMISSIONS_CACHE_TTL_MS = 60 * 60 * 1000;
const COURSE_CACHE_TTL_MS = 60 * 60 * 1000;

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

const DataContext = createContext<DataContextType>({
  courses: [],
  teachers: [],
  books: [],
  loading: true,
  booksLoading: true,
  modules: [],
  lessons: [],
  assignments: [],
  submissions: [],
  lessonProgress: {},
  error: null,
  courseContentLoading: {},
  courseContentError: {},
  hasMoreModulesByCourse: {},
  hasMoreLessonsByModule: {},
  hasMoreAssignmentsByLesson: {},
  refetch: () => {},
  refetchBooks: async () => false,
  refetchLearning: async () => {},
  fetchCourseModules: async () => {},
  fetchMoreCourseModules: async () => {},
  fetchLessonsForModule: async () => {},
  fetchMoreLessonsForModule: async () => {},
  fetchAssignmentsForLesson: async () => {},
  fetchMoreAssignmentsForLesson: async () => {},
  fetchSubmissionsForAssignment: async () => {},
  getModulesForCourse: () => [],
  getLessonsForModule: () => [],
  getLessonById: () => null,
  getAssignmentsForLesson: () => [],
  getSubmissionForAssignment: () => null,
  getSubmissionsForAssignment: () => [],
  markLessonOpened: async () => {},
  markLessonComplete: async () => false,
  markLessonQuizComplete: async () => false,
  submitAssignment: async () => false,
  reviewSubmission: async () => false,
  getResumeLearning: () => null,
  getCourseProgress: () => ({ totalLessons: 0, lessonsDone: 0, quizzesDone: 0, completionPercent: 0 }),
  userEnrollments: {},
  enrolledCourses: [],
  isEnrolledInCourse: () => false,
  enrollStudent: async () => false,
  unenrollStudent: async () => false,
  addBook: async () => false,
  deleteBook: async () => false,
});

export function useData() {
  return useContext(DataContext);
}

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { profile, user, authLoading } = useAuth();
  const { activeOrgId } = useActiveOrganization();
  const effectiveOrgId = (activeOrgId || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID).trim();
  const [courses, setCourses] = useState<Course[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([]);
  const [lessonProgress, setLessonProgress] = useState<Record<string, LessonProgressState>>({});
  const [lastOpenedLessonId, setLastOpenedLessonId] = useState<string | null>(null);
  const [userEnrollments, setUserEnrollments] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [booksLoading, setBooksLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [courseContentLoading, setCourseContentLoading] = useState<Record<string, boolean>>({});
  const [courseContentError, setCourseContentError] = useState<Record<string, string>>({});
  const [hasMoreModulesByCourse, setHasMoreModulesByCourse] = useState<Record<string, boolean>>({});
  const [hasMoreLessonsByModule, setHasMoreLessonsByModule] = useState<Record<string, boolean>>({});
  const [hasMoreAssignmentsByLesson, setHasMoreAssignmentsByLesson] = useState<Record<string, boolean>>({});
  const [moduleCursorByCourse, setModuleCursorByCourse] = useState<Record<string, QueryCursor>>({});
  const [lessonCursorByModule, setLessonCursorByModule] = useState<Record<string, QueryCursor>>({});
  const [assignmentCursorByLesson, setAssignmentCursorByLesson] = useState<Record<string, QueryCursor>>({});

  useEffect(() => {
    if (!user?.uid) {
      setUserEnrollments({});
      return;
    }
    const q = query(
      collection(db, 'enrollments'),
      where('user_id', '==', user.uid),
      where('status', '==', 'active'),
      ...(effectiveOrgId !== DEFAULT_ORGANIZATION_ID ? [where('organization_id', '==', effectiveOrgId)] : []),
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
  }, [user?.uid, effectiveOrgId]);

  const enrolledCourses = useMemo(() => {
    if (profile?.role === 'admin' || profile?.role === 'super_admin') return courses;
    if (profile?.role === 'teacher' || profile?.role === 'assistant_teacher') {
      const currentTeacher = teachers.find(
        (t) =>
          t.id === user?.uid ||
          (profile?.name && t.name?.toLowerCase().includes(profile.name.toLowerCase())),
      );
      return filterTeacherAssignedCourses(courses, currentTeacher, user?.uid);
    }
    return courses.filter((c) => Boolean(userEnrollments[c.id]));
  }, [courses, profile?.role, profile?.name, userEnrollments, teachers, user?.uid]);

  const isEnrolledInCourse = useCallback(
    (courseId: string): boolean => {
      if (!courseId) return false;
      if (
        profile?.role === 'admin' ||
        profile?.role === 'super_admin'
      ) {
        return true;
      }
      if (profile?.role === 'teacher' || profile?.role === 'assistant_teacher') {
        return enrolledCourses.some((c) => c.id === courseId);
      }
      return Boolean(userEnrollments[courseId]);
    },
    [profile?.role, userEnrollments, enrolledCourses],
  );

  const enrollStudent = useCallback(
    async (studentUid: string, courseId: string): Promise<boolean> => {
      if (!studentUid || !courseId) return false;
      try {
        const enrollmentDocId = `${studentUid}:${courseId}`;
        const targetCourse = courses.find((c) => c.id === courseId);
        const organization_id = targetCourse?.organization_id || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID;

        // If this course is an official catalog course not yet persisted to Firestore 'courses',
        // persist it now so modules/lessons/references resolve correctly.
        if (targetCourse) {
          await setDoc(
            doc(db, 'courses', courseId),
            {
              name: targetCourse.name,
              organization_id,
              teacher_name: targetCourse.teacher_name || 'Ustaadha (Madrasa Faculty)',
              schedule: targetCourse.schedule || 'Mon to Fri',
              class_time: targetCourse.class_time || '10:00 AM',
              description: targetCourse.description || '',
              admission_fee: targetCourse.admission_fee ?? 100,
              course_fee: targetCourse.course_fee ?? 500,
              fee: targetCourse.fee ?? 500,
              status: 'active',
              updated_at: serverTimestamp(),
            },
            { merge: true }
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
        if (studentUid === user?.uid) {
          setUserEnrollments((prev) => ({ ...prev, [courseId]: true }));
        }
        return true;
      } catch (err: unknown) {
        logger.warn('Failed to enroll student:', normalizeFirebaseError(err, 'Failed to enroll student'));
        return false;
      }
    },
    [user?.uid, courses],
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
        if (studentUid === user?.uid) {
          setUserEnrollments((prev) => {
            const next = { ...prev };
            delete next[courseId];
            return next;
          });
        }
        return true;
      } catch (err: unknown) {
        logger.warn('Failed to unenroll student:', normalizeFirebaseError(err, 'Failed to unenroll student'));
        return false;
      }
    },
    [user?.uid],
  );

  const fetchBooks = useCallback(async (orgId?: string): Promise<boolean> => {
    setBooksLoading(true);
    try {
      const targetOrgId = (orgId || effectiveOrgId || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID).trim();
      const booksSnap = await withTimeout(
        targetOrgId === DEFAULT_ORGANIZATION_ID
          ? getDocs(collection(db, 'library'))
          : getDocs(query(collection(db, 'library'), where('organization_id', '==', targetOrgId)))
      );
      const booksData: Book[] = [];
      booksSnap.forEach((doc) => {
        const data = doc.data();
        if (data.deleted) return;
        const itemOrg = data.organization_id || DEFAULT_ORGANIZATION_ID;

        // Multi-tenant check: if active org is default, only show default/legacy unassigned books
        if (targetOrgId === DEFAULT_ORGANIZATION_ID) {
          if (data.organization_id && data.organization_id !== DEFAULT_ORGANIZATION_ID) {
            return;
          }
        } else {
          if (itemOrg !== targetOrgId) {
            return;
          }
        }

        booksData.push({
          id: doc.id,
          title: data.title || '',
          description: data.description || '',
          file_url: data.file_url || data.pdf_url || data.pdfUrl || '',
          pdf_url: data.file_url || data.pdf_url || data.pdfUrl || '',
          category: data.category || '',
          category_id: data.category_id || '',
          organization_id: itemOrg,
          institution_name: data.institution_name,
        });
      });
      setBooks(booksData);
      return true;
    } catch (err: unknown) {
      logger.warn('Failed to fetch books:', normalizeFirebaseError(err, 'Failed to fetch books'));
      setBooks([]);
      return false;
    } finally {
      setBooksLoading(false);
    }
  }, [effectiveOrgId]);

  const initialCoursesLoadedRef = useRef(false);
  const prevOrgIdRef = useRef<string>(effectiveOrgId);

  useEffect(() => {
    if (prevOrgIdRef.current !== effectiveOrgId) {
      prevOrgIdRef.current = effectiveOrgId;
      initialCoursesLoadedRef.current = false;
      setCourses([]);
      setTeachers([]);
      setBooks([]);
      setSubmissions([]);
    }
  }, [effectiveOrgId]);

  const fetchData = useCallback(async (opts?: { silent?: boolean }) => {
    const activeOrg = (effectiveOrgId || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID).trim();
    const coursesCacheKey = getCoursesCacheKey(activeOrg);
    const teachersCacheKey = getTeachersCacheKey(activeOrg);
    const isSilent = opts?.silent ?? initialCoursesLoadedRef.current;
    if (!isSilent) {
      setLoading(true);
    }
    setError(null);
    try {
      const t0 = perfStart('data.fetchData');
      const [cachedCourses, cachedTeachers] = await Promise.all([
        cacheGet<Course[]>(coursesCacheKey),
        cacheGet<Teacher[]>(teachersCacheKey),
      ]);
      if (cachedCourses?.length) {
        setCourses(cachedCourses.filter((c) => (c.organization_id || DEFAULT_ORGANIZATION_ID) === activeOrg));
        initialCoursesLoadedRef.current = true;
      }
      if (cachedTeachers?.length) {
        setTeachers(cachedTeachers.filter((t) => (t.organization_id || DEFAULT_ORGANIZATION_ID) === activeOrg));
      }

      const [coursesSnap, teachersSnap] = await Promise.all([
        withTimeout(
          activeOrg === DEFAULT_ORGANIZATION_ID
            ? getDocs(collection(db, 'courses'))
            : getDocs(query(collection(db, 'courses'), where('organization_id', '==', activeOrg)))
        ),
        withTimeout(
          activeOrg === DEFAULT_ORGANIZATION_ID
            ? getDocs(collection(db, 'teachers'))
            : getDocs(query(collection(db, 'teachers'), where('organization_id', '==', activeOrg)))
        ),
      ]);
      const coursesData: Course[] = [];
      const courseIdsSeen = new Set<string>();
      coursesSnap.forEach((doc) => {
        if (courseIdsSeen.has(doc.id)) return;
        courseIdsSeen.add(doc.id);
        const data = doc.data();
        const rawSubjects = Array.isArray(data.subjects) ? data.subjects : undefined;
        coursesData.push({
          id: doc.id,
          name: data.name || '',
          organization_id: data.organization_id || 'mslb-main',
          teacher_name: data.teacherName || data.teacher_name || '',
          teacher_id: data.teacher_id ? String(data.teacher_id) : undefined,
          schedule: data.schedule || '',
          time: data.time || '',
          class_time: data.class_time || data.time || '',
          description: data.description || '',
          class_link: data.classLink || data.class_link || data.meet_link || '',
          meet_link: data.meet_link || data.class_link || data.classLink || '',
          subjects: rawSubjects,
          admission_fee: typeof data.admission_fee === 'number' ? data.admission_fee : 100,
          course_fee: resolveOfficialCourseFee(data.name, typeof data.course_fee === 'number' ? data.course_fee : (typeof data.fee === 'number' ? data.fee : undefined)),
          fee: resolveOfficialCourseFee(data.name, typeof data.fee === 'number' ? data.fee : (typeof data.course_fee === 'number' ? data.course_fee : undefined)),
          status: data.status || 'active',
          assigned_teachers: Array.isArray(data.assigned_teachers) ? data.assigned_teachers : undefined,
        });
      });
      const teachersData: Teacher[] = [];
      teachersSnap.forEach((doc) => {
        const data = doc.data();
        teachersData.push({
          id: doc.id,
          user_uid: data.user_uid || doc.id,
          teacher_id: data.teacher_id || undefined,
          name: data.name || '',
          organization_id: data.organization_id || 'mslb-main',
          title: data.title || '',
          courses: Array.isArray(data.courses) ? data.courses : [],
          assigned_courses: Array.isArray(data.assigned_courses) ? data.assigned_courses : undefined,
          photo_url: data.photo_url || '',
          bio: data.bio || '',
          qualifications: data.qualifications || undefined,
          islamic_qualification: data.islamic_qualification || undefined,
          specializations: data.specializations || undefined,
          experience_years: data.experience_years != null ? data.experience_years : undefined,
          languages: data.languages || undefined,
          verification_status: data.verification_status || 'approved',
          email: data.email || undefined,
          phone: data.phone || undefined,
          status: data.status || undefined,
        });
      });

      // Strict Multi-Tenant Course & Teacher Filtering (NEVER mix MSLB catalog into non-default Madrasas)
      const orgCoursesOnly = coursesData.filter((c) => (c.organization_id || DEFAULT_ORGANIZATION_ID) === activeOrg);
      const filteredCourses = activeOrg === DEFAULT_ORGANIZATION_ID
        ? mergeWithOfficialCourses(orgCoursesOnly)
        : orgCoursesOnly;
      const filteredTeachers = teachersData.filter((t) => (t.organization_id || DEFAULT_ORGANIZATION_ID) === activeOrg);

      setCourses(filteredCourses);
      setTeachers(filteredTeachers);
      initialCoursesLoadedRef.current = true;
      await cacheSet(coursesCacheKey, filteredCourses, COURSE_CACHE_TTL_MS).catch(() => {});
      await cacheSet(teachersCacheKey, filteredTeachers, COURSE_CACHE_TTL_MS).catch(() => {});
      perfEnd('data.fetchData', t0, { courses: filteredCourses.length, teachers: filteredTeachers.length });
    } catch (err: unknown) {
      logger.warn('Firebase fetch failed, using local data:', normalizeFirebaseError(err, 'Failed to fetch data'));
      setError(normalizeFirebaseError(err, 'Failed to fetch data'));
      const cachedCourses = await cacheGet<Course[]>(coursesCacheKey).catch(() => null);
      const cachedTeachers = await cacheGet<Teacher[]>(teachersCacheKey).catch(() => null);
      if (activeOrg === DEFAULT_ORGANIZATION_ID) {
        const fallbackList = Array.isArray(cachedCourses) && cachedCourses.length ? cachedCourses : OFFICIAL_COURSES_CATALOG;
        setCourses(mergeWithOfficialCourses(fallbackList as Course[]));
      } else {
        setCourses(Array.isArray(cachedCourses) ? cachedCourses.filter((c) => c.organization_id === activeOrg) : []);
      }
      setTeachers(Array.isArray(cachedTeachers) ? cachedTeachers.filter((t) => (t.organization_id || DEFAULT_ORGANIZATION_ID) === activeOrg) : []);
    } finally {
      setLoading(false);
    }
  }, [effectiveOrgId]);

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

  async function loadCourseModules(courseId: string, append = false): Promise<void> {
    const contentKey = `courseModules:${courseId}`;
    setCourseContentLoading((prev) => ({ ...prev, [contentKey]: true }));
    setCourseContentError((prev) => ({ ...prev, [contentKey]: '' }));

    try {
      const existingModules = modules.filter((module) => module.course_id === courseId).sort((a, b) => a.order - b.order);
      if (!append) {
        const cachedModules = await cacheGet<CourseModule[]>(getCourseModulesCacheKey(courseId));
        if (cachedModules?.length) {
          setModules((prev) => mergeUniqueById(prev.filter((m) => m.course_id !== courseId), cachedModules));
          setHasMoreModulesByCourse((prev) => ({ ...prev, [courseId]: cachedModules.length >= QUERY_CHUNK }));
          setModuleCursorByCourse((prev) => ({ ...prev, [courseId]: cursorFromItems(cachedModules) }));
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
      setHasMoreModulesByCourse((prev) => ({ ...prev, [courseId]: nextModules.length === QUERY_CHUNK }));
      if (!append) {
        await cacheSet(getCourseModulesCacheKey(courseId), nextModules, COURSE_MODULES_CACHE_TTL_MS).catch(() => {});
      }
    } catch (err: unknown) {
      setCourseContentError((prev) => ({ ...prev, [contentKey]: normalizeFirebaseError(err, 'Failed to fetch course modules') }));
    } finally {
      setCourseContentLoading((prev) => ({ ...prev, [contentKey]: false }));
    }
  }

  async function loadLessonsForModule(moduleId: string, append = false): Promise<void> {
    const contentKey = `moduleLessons:${moduleId}`;
    setCourseContentLoading((prev) => ({ ...prev, [contentKey]: true }));
    setCourseContentError((prev) => ({ ...prev, [contentKey]: '' }));

    try {
      const existingLessons = lessons.filter((lesson) => lesson.module_id === moduleId).sort((a, b) => a.order - b.order);
      if (!append) {
        const cachedLessons = await cacheGet<Lesson[]>(getModuleLessonsCacheKey(moduleId));
        if (cachedLessons?.length) {
          setLessons((prev) => mergeUniqueById(prev.filter((lesson) => lesson.module_id !== moduleId), cachedLessons));
          setHasMoreLessonsByModule((prev) => ({ ...prev, [moduleId]: cachedLessons.length >= QUERY_CHUNK }));
          setLessonCursorByModule((prev) => ({ ...prev, [moduleId]: cursorFromItems(cachedLessons) }));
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
      setHasMoreLessonsByModule((prev) => ({ ...prev, [moduleId]: nextLessons.length === QUERY_CHUNK }));
      if (!append) {
        await cacheSet(getModuleLessonsCacheKey(moduleId), nextLessons, MODULE_LESSONS_CACHE_TTL_MS).catch(() => {});
      }
    } catch (err: unknown) {
      setCourseContentError((prev) => ({ ...prev, [contentKey]: normalizeFirebaseError(err, 'Failed to fetch module lessons') }));
    } finally {
      setCourseContentLoading((prev) => ({ ...prev, [contentKey]: false }));
    }
  }

  async function loadAssignmentsForLesson(lessonId: string, append = false): Promise<void> {
    const contentKey = `lessonAssignments:${lessonId}`;
    setCourseContentLoading((prev) => ({ ...prev, [contentKey]: true }));
    setCourseContentError((prev) => ({ ...prev, [contentKey]: '' }));

    try {
      const existingAssignments = assignments.filter((assignment) => assignment.lesson_id === lessonId);
      if (!append) {
        const cachedAssignments = await cacheGet<Assignment[]>(getLessonAssignmentsCacheKey(lessonId));
        if (cachedAssignments?.length) {
          setAssignments((prev) => mergeUniqueById(prev.filter((assignment) => assignment.lesson_id !== lessonId), cachedAssignments));
          setHasMoreAssignmentsByLesson((prev) => ({ ...prev, [lessonId]: cachedAssignments.length >= QUERY_CHUNK }));
          setAssignmentCursorByLesson((prev) => ({ ...prev, [lessonId]: cursorFromIdItems(cachedAssignments) }));
          return;
        }
      }

      const cursor = append
        ? assignmentCursorByLesson[lessonId] || (existingAssignments.length ? { order: 0, id: existingAssignments[existingAssignments.length - 1].id } : null)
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
        const filtered = append ? prev : prev.filter((assignment) => assignment.lesson_id !== lessonId);
        return mergeUniqueById(filtered, nextAssignments);
      });
      setAssignmentCursorByLesson((prev) => ({ ...prev, [lessonId]: nextAssignments.length ? { order: 0, id: nextAssignments[nextAssignments.length - 1].id } : null }));
      setHasMoreAssignmentsByLesson((prev) => ({ ...prev, [lessonId]: nextAssignments.length === QUERY_CHUNK }));
      if (!append) {
        await cacheSet(getLessonAssignmentsCacheKey(lessonId), nextAssignments, LESSON_ASSIGNMENTS_CACHE_TTL_MS).catch(() => {});
      }
    } catch (err: unknown) {
      setCourseContentError((prev) => ({ ...prev, [contentKey]: normalizeFirebaseError(err, 'Failed to fetch lesson assignments') }));
    } finally {
      setCourseContentLoading((prev) => ({ ...prev, [contentKey]: false }));
    }
  }

  async function loadSubmissionsForAssignment(assignmentId: string): Promise<void> {
    const contentKey = `assignmentSubmissions:${assignmentId}`;
    setCourseContentLoading((prev) => ({ ...prev, [contentKey]: true }));
    setCourseContentError((prev) => ({ ...prev, [contentKey]: '' }));

    try {
      if (!assignmentId) {
        throw new Error('Invalid assignment id');
      }

      const cachedSubmissions = await cacheGet<AssignmentSubmission[]>(getAssignmentSubmissionsCacheKey(assignmentId));
      if (cachedSubmissions?.length) {
        setSubmissions((prev) => mergeUniqueById(prev.filter((submission) => submission.assignment_id !== assignmentId), cachedSubmissions));
        setCourseContentError((prev) => ({ ...prev, [assignmentId]: '' }));
        return;
      }

      const submissionsQuery = query(
        collection(db, 'submissions'),
        where('assignment_id', '==', assignmentId),
        orderBy(documentId(), 'asc'),
        limit(200),
      );
      const submissionSnap = await withTimeout(getDocs(submissionsQuery));
      const nextSubmissions = submissionSnap.docs.map(buildSubmission);
      setSubmissions((prev) => mergeUniqueById(prev.filter((submission) => submission.assignment_id !== assignmentId), nextSubmissions));
      await cacheSet(getAssignmentSubmissionsCacheKey(assignmentId), nextSubmissions, ASSIGNMENT_SUBMISSIONS_CACHE_TTL_MS).catch(() => {});
      setCourseContentError((prev) => ({ ...prev, [assignmentId]: '' }));
    } catch (err: unknown) {
      setCourseContentError((prev) => ({ ...prev, [contentKey]: normalizeFirebaseError(err, 'Failed to fetch submissions') }));
    } finally {
      setCourseContentLoading((prev) => ({ ...prev, [contentKey]: false }));
    }
  }

  const fetchCourseModules = useCallback((courseId: string) => loadCourseModules(courseId, false), [modules]);
  const fetchMoreCourseModules = useCallback((courseId: string) => loadCourseModules(courseId, true), [modules, moduleCursorByCourse]);
  const fetchLessonsForModule = useCallback((moduleId: string) => loadLessonsForModule(moduleId, false), [lessons]);
  const fetchMoreLessonsForModule = useCallback((moduleId: string) => loadLessonsForModule(moduleId, true), [lessons, lessonCursorByModule]);
  const fetchAssignmentsForLesson = useCallback((lessonId: string) => loadAssignmentsForLesson(lessonId, false), [assignments]);
  const fetchMoreAssignmentsForLesson = useCallback((lessonId: string) => loadAssignmentsForLesson(lessonId, true), [assignments, assignmentCursorByLesson]);

  const fetchSubmissionsForAssignment = useCallback((assignmentId: string) => loadSubmissionsForAssignment(assignmentId), []);

  const fetchLearning = useCallback(async () => {
    if (!user?.uid) {
      setModules([]);
      setLessons([]);
      setAssignments([]);
      setSubmissions([]);
      setLessonProgress({});
      setLastOpenedLessonId(null);
      return;
    }

    try {
      const progressQuery = query(collection(db, 'lesson_progress'), where('user_id', '==', user.uid));
      const canReviewSubmissions =
        profile?.role === 'teacher' ||
        profile?.role === 'assistant_teacher' ||
        profile?.role === 'admin' ||
        profile?.role === 'super_admin';
      const submissionsQuery = canReviewSubmissions
        ? (effectiveOrgId === DEFAULT_ORGANIZATION_ID
            ? collection(db, 'submissions')
            : query(collection(db, 'submissions'), where('organization_id', '==', effectiveOrgId)))
        : query(collection(db, 'submissions'), where('user_id', '==', user.uid));

      const [progressSnap, submissionSnap, learningStateSnap] = await Promise.all([
        withTimeout(getDocs(progressQuery)),
        withTimeout(getDocs(submissionsQuery)),
        withTimeout(getDoc(doc(db, 'learning_state', user.uid))),
      ]);

      const nextProgress: Record<string, LessonProgressState> = {};
      progressSnap.forEach((d) => {
        const data = d.data() as any;
        if (data.completed) {
          nextProgress[String(data.lesson_id)] = {
            completed: !!data.completed,
            quizCompleted: !!data.quiz_completed,
            lastOpenedAt: data.last_opened_at?.toDate ? data.last_opened_at.toDate().getTime() : undefined,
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
      logger.warn('Failed to fetch structured learning:', normalizeFirebaseError(err, 'Failed to fetch learning'));
      setSubmissions([]);
      setLessonProgress({});
      setLastOpenedLessonId(null);
    }
  }, [profile?.role, user?.uid, effectiveOrgId]);

  const isUserAdmin = Boolean(
    profile?.role === 'admin' ||
    profile?.role === 'super_admin' ||
    profile?.founder === true ||
    isFounderEmail(profile?.email)
  );

  const addBook = async (
    title: string,
    file_url: string,
    category: string,
    category_id?: string,
    description?: string,
    organization_id?: string,
  ): Promise<boolean> => {
    if (!isUserAdmin) {
      logger.warn('Unauthorized: only admin can add books');
      return false;
    }
    if (!title.trim() || !file_url.trim() || !category.trim()) {
      logger.warn('Invalid book payload: missing required fields');
      return false;
    }
    try {
      const activeOrgId = organization_id || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID;
      await withTimeout(addDoc(collection(db, 'library'), {
        title: title.trim(),
        description: String(description || '').trim(),
        file_url: file_url.trim(),
        // keep backward compatibility for existing readers/rules
        pdf_url: file_url.trim(),
        category: category.trim(),
        category_id: category_id || '',
        organization_id: activeOrgId,
        created_at: serverTimestamp(),
      }));
      await fetchBooks(activeOrgId);
      return true;
    } catch (err: any) {
      logger.warn('Failed to add book:', normalizeFirebaseError(err, 'Failed to add book'));
      return false;
    }
  };

  const deleteBook = async (bookId: string): Promise<boolean> => {
    if (!isUserAdmin) {
      logger.warn('Unauthorized: only admin can delete books');
      return false;
    }
    try {
      await withTimeout(updateDoc(doc(db, 'library', bookId), {
        deleted: true,
        deleted_at: serverTimestamp(),
      }));
      await fetchBooks();
      return true;
    } catch (err: any) {
      logger.warn('Failed to delete book:', normalizeFirebaseError(err, 'Failed to delete book'));
      return false;
    }
  };

  const getModulesForCourse = useCallback((courseId: string) => (
    modules.filter((m) => m.course_id === courseId).sort((a, b) => a.order - b.order)
  ), [modules]);

  const getLessonsForModule = useCallback((moduleId: string) => (
    lessons.filter((l) => l.module_id === moduleId).sort((a, b) => a.order - b.order)
  ), [lessons]);

  const getLessonById = useCallback((lessonId: string) => (
    lessons.find((lesson) => lesson.id === lessonId) || null
  ), [lessons]);
  const getAssignmentsForLesson = useCallback((lessonId: string) => (
    assignments
      .filter((assignment) => assignment.lesson_id === lessonId)
      .sort((a, b) => String(a.due_date || '').localeCompare(String(b.due_date || '')))
  ), [assignments]);
  const getSubmissionForAssignment = useCallback((assignmentId: string) => (
    submissions.find((submission) => submission.assignment_id === assignmentId && submission.user_id === user?.uid) || null
  ), [submissions, user?.uid]);
  const getSubmissionsForAssignment = useCallback((assignmentId: string) => (
    submissions
      .filter((submission) => submission.assignment_id === assignmentId)
      .sort((a, b) => {
        const aTime = a.created_at?.toDate ? a.created_at.toDate().getTime() : 0;
        const bTime = b.created_at?.toDate ? b.created_at.toDate().getTime() : 0;
        return bTime - aTime;
      })
  ), [submissions]);

  const markLessonOpened = useCallback(async (lesson: Lesson) => {
    if (!user?.uid) return;
    setLastOpenedLessonId(lesson.id);
    setLessonProgress((prev) => ({
      ...prev,
      [lesson.id]: {
        completed: prev[lesson.id]?.completed || false,
        quizCompleted: prev[lesson.id]?.quizCompleted || false,
        lastOpenedAt: Date.now(),
      },
    }));
    await withTimeout(setDoc(doc(db, 'learning_state', user.uid), {
      user_id: user.uid,
      last_opened_lesson_id: lesson.id,
      updated_at: serverTimestamp(),
    }, { merge: true })).catch(() => {});
  }, [user?.uid]);

  const markLessonComplete = useCallback(async (lesson: Lesson): Promise<boolean> => {
    if (!user?.uid) return false;
    try {
      const targetCourseOrg = courses.find((c) => c.id === lesson.course_id)?.organization_id || effectiveOrgId;
      await withTimeout(setDoc(doc(db, 'lesson_progress', `${user.uid}_${lesson.id}`), {
        user_id: user.uid,
        course_id: lesson.course_id,
        module_id: lesson.module_id,
        lesson_id: lesson.id,
        organization_id: targetCourseOrg,
        completed: true,
        quiz_completed: false,
        updated_at: serverTimestamp(),
      }, { merge: true }));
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
      logger.warn('Failed to mark lesson complete:', normalizeFirebaseError(err, 'Failed to save progress'));
      return false;
    }
  }, [courses, effectiveOrgId, user?.uid]);

  const markLessonQuizComplete = useCallback(async (lesson: Lesson): Promise<boolean> => {
    if (!user?.uid) return false;
    // Optimistic update so UI reflects completion immediately
    setLessonProgress((prev) => ({
      ...prev,
      [lesson.id]: {
        completed: true,
        quizCompleted: true,
        lastOpenedAt: prev[lesson.id]?.lastOpenedAt,
      },
    }));
    try {
      const targetCourseOrg = courses.find((c) => c.id === lesson.course_id)?.organization_id || effectiveOrgId;
      await withTimeout(setDoc(doc(db, 'lesson_progress', `${user.uid}_${lesson.id}`), {
        user_id: user.uid,
        course_id: lesson.course_id,
        module_id: lesson.module_id,
        lesson_id: lesson.id,
        organization_id: targetCourseOrg,
        completed: true,
        quiz_completed: true,
        updated_at: serverTimestamp(),
      }, { merge: true }), 15000);
      return true;
    } catch (err: any) {
      logger.warn('Failed to save lesson quiz immediately (queued offline):', normalizeFirebaseError(err, 'Failed to save lesson quiz'));
      return true;
    }
  }, [courses, effectiveOrgId, user?.uid]);

  const submitAssignment = useCallback(async (
    params: { assignmentId: string; textAnswer?: string; fileUrl?: string }
  ): Promise<boolean> => {
    if (!user?.uid) return false;
    try {
      const docId = `${user.uid}_${params.assignmentId}`;
      const matchedAssign = assignments.find((a) => a.id === params.assignmentId);
      const targetOrg = (matchedAssign && courses.find((c) => c.id === matchedAssign.course_id)?.organization_id) || effectiveOrgId;
      await withTimeout(setDoc(doc(db, 'submissions', docId), {
        user_id: user.uid,
        assignment_id: params.assignmentId,
        course_id: matchedAssign?.course_id || '',
        organization_id: targetOrg,
        file_url: params.fileUrl || '',
        text_answer: params.textAnswer || '',
        status: 'submitted',
        submitted_at: serverTimestamp(),
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      }, { merge: true }));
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
      logger.warn('Failed to submit assignment:', normalizeFirebaseError(err, 'Failed to submit assignment'));
      return false;
    }
  }, [assignments, courses, effectiveOrgId, fetchLearning, user?.uid]);

  const reviewSubmission = useCallback(async (
    params: { submissionId: string; feedback: string; grade?: string }
  ): Promise<boolean> => {
    if (!user?.uid) return false;
    try {
      const target = submissions.find((s) => s.id === params.submissionId);
      if (!target) return false;
      await withTimeout(updateDoc(doc(db, 'submissions', params.submissionId), {
        status: 'reviewed',
        feedback: params.feedback.trim(),
        grade: (params.grade || '').trim(),
        reviewer_id: user.uid,
        reviewed_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      }));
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
      logger.warn('Failed to review submission:', normalizeFirebaseError(err, 'Failed to review submission'));
      return false;
    }
  }, [effectiveOrgId, fetchLearning, submissions, user?.uid]);

  const getResumeLearning = useCallback((): ResumeLearning | null => {
    try {
      if (lastOpenedLessonId) {
        const lastLesson = lessons.find((lesson) => lesson.id === lastOpenedLessonId);
        if (lastLesson && !lessonProgress[lastLesson.id]?.completed) {
          // Scoping check for student role
          if (profile?.role === 'student' && !userEnrollments[lastLesson.course_id]) {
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
      const candidateCourses = profile?.role === 'student'
        ? courses.filter((c) => Boolean(userEnrollments[c.id]))
        : courses;

      for (const course of candidateCourses) {
        if (!course?.id) continue;
        const cModules = getModulesForCourse(course.id);
        for (const module of cModules) {
          if (!module?.id) continue;
          const mLessons = getLessonsForModule(module.id);
          const nextLesson = mLessons.find((lesson) => lesson?.id && !lessonProgress[lesson.id]?.completed);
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
  }, [courses, getLessonsForModule, getModulesForCourse, lastOpenedLessonId, lessonProgress, lessons, modules, profile?.role, userEnrollments]);

  const getCourseProgress = useCallback((courseId: string): CourseProgressSummary => {
    const courseLessons = lessons.filter((lesson) => lesson.course_id === courseId);
    const totalLessons = courseLessons.length;
    const lessonsDone = courseLessons.filter((lesson) => lessonProgress[lesson.id]?.completed).length;
    const quizzesDone = courseLessons.filter((lesson) => lessonProgress[lesson.id]?.quizCompleted).length;
    const completionPercent = totalLessons === 0 ? 0 : Math.round((lessonsDone / totalLessons) * 100);
    return { totalLessons, lessonsDone, quizzesDone, completionPercent };
  }, [lessons, lessonProgress]);

  useEffect(() => {
    if (authLoading || !user) return;
    fetchData();
    fetchBooks(effectiveOrgId);
  }, [authLoading, user, effectiveOrgId, fetchData, fetchBooks]);

  useEffect(() => {
    fetchLearning().catch(() => {});
  }, [fetchLearning]);

  const contextValue = useMemo(() => ({
    courses, teachers, books, loading, booksLoading, error,
    modules, lessons, assignments, submissions, lessonProgress,
    courseContentLoading, courseContentError,
    hasMoreModulesByCourse, hasMoreLessonsByModule, hasMoreAssignmentsByLesson,
    userEnrollments, enrolledCourses, isEnrolledInCourse, enrollStudent, unenrollStudent,
    refetch: fetchData, refetchBooks: fetchBooks, refetchLearning: fetchLearning,
    fetchCourseModules, fetchMoreCourseModules,
    fetchLessonsForModule, fetchMoreLessonsForModule,
    fetchAssignmentsForLesson, fetchMoreAssignmentsForLesson,
    fetchSubmissionsForAssignment,
    getModulesForCourse, getLessonsForModule, getLessonById, getAssignmentsForLesson,
    getSubmissionForAssignment, getSubmissionsForAssignment,
    markLessonOpened, markLessonComplete, markLessonQuizComplete, submitAssignment, reviewSubmission,
    getResumeLearning, getCourseProgress,
    addBook, deleteBook,
  }), [
    courses, teachers, books, loading, booksLoading, error,
    modules, lessons, assignments, submissions, lessonProgress,
    courseContentLoading, courseContentError,
    hasMoreModulesByCourse, hasMoreLessonsByModule, hasMoreAssignmentsByLesson,
    userEnrollments, enrolledCourses, isEnrolledInCourse, enrollStudent, unenrollStudent,
    fetchData, fetchBooks, fetchLearning,
    fetchCourseModules, fetchMoreCourseModules,
    fetchLessonsForModule, fetchMoreLessonsForModule,
    fetchAssignmentsForLesson, fetchMoreAssignmentsForLesson,
    fetchSubmissionsForAssignment,
    getModulesForCourse, getLessonsForModule, getLessonById, getAssignmentsForLesson,
    getSubmissionForAssignment, getSubmissionsForAssignment,
    markLessonOpened, markLessonComplete, markLessonQuizComplete, submitAssignment, reviewSubmission,
    getResumeLearning, getCourseProgress,
    addBook, deleteBook,
  ]);

  return (
    <DataContext.Provider value={contextValue}>
      {children}
    </DataContext.Provider>
  );
}
