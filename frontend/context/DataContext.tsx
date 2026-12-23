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
import { hasSuperAdminAuthority } from '@/lib/founderPolicy';
import { filterTeacherAssignedCourses } from '@/lib/enrollments';
import { OFFICIAL_COURSES_CATALOG, mergeWithOfficialCourses } from '@/lib/officialCourses';
import { getActiveOrganizationIdSync, useActiveOrganization, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import { useEnrollmentsDomain } from '@/hooks/data/useEnrollmentsDomain';
import { useBooksDomain } from '@/hooks/data/useBooksDomain';
import { useLearningDomain } from '@/hooks/data/useLearningDomain';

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

export function resolveOfficialCourseFee(name: string, explicitFee?: number, organizationId?: string): number {
  if (typeof explicitFee === 'number') return explicitFee;
  if (organizationId && organizationId !== DEFAULT_ORGANIZATION_ID) {
    return 0;
  }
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
const COURSE_CACHE_TTL_MS = 60 * 60 * 1000;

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
  const { profile, user, customClaims, authLoading } = useAuth();
  const { activeOrgId } = useActiveOrganization();
  const effectiveOrgId = (activeOrgId || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID).trim();
  const [courses, setCourses] = useState<Course[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isUserAdmin = Boolean(
    profile?.role === 'admin' ||
    profile?.role === 'super_admin' ||
    profile?.founder === true ||
    hasSuperAdminAuthority({
      emailVerified: user?.emailVerified,
      customClaims,
      profileRole: profile?.role,
      profileStatus: profile?.status,
    })
  );

  const {
    userEnrollments,
    enrolledCourses,
    isEnrolledInCourse,
    enrollStudent,
    unenrollStudent,
  } = useEnrollmentsDomain({
    userUid: user?.uid,
    userRole: profile?.role,
    profileTeacherId: (profile as any)?.teacher_id,
    effectiveOrgId,
    courses,
    teachers,
  });

  const {
    books,
    booksLoading,
    fetchBooks,
    addBook,
    deleteBook,
    resetBooks,
  } = useBooksDomain({
    effectiveOrgId,
    isUserAdmin,
  });

  const {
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
  } = useLearningDomain({
    userUid: user?.uid,
    userRole: profile?.role,
    effectiveOrgId,
    courses,
    userEnrollments,
  });

  const initialCoursesLoadedRef = useRef(false);
  const prevOrgIdRef = useRef<string>(effectiveOrgId);

  useEffect(() => {
    if (prevOrgIdRef.current !== effectiveOrgId) {
      prevOrgIdRef.current = effectiveOrgId;
      initialCoursesLoadedRef.current = false;
      setCourses([]);
      setTeachers([]);
      resetBooks();
      resetLearning();
    }
  }, [effectiveOrgId, resetBooks, resetLearning]);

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
          getDocs(query(collection(db, 'courses'), where('organization_id', '==', activeOrg), limit(300)))
        ),
        withTimeout(
          getDocs(query(collection(db, 'teachers'), where('organization_id', '==', activeOrg), limit(300)))
        ),
      ]);
      const coursesData: Course[] = [];
      const courseIdsSeen = new Set<string>();
      coursesSnap.forEach((doc) => {
        if (courseIdsSeen.has(doc.id)) return;
        courseIdsSeen.add(doc.id);
        const data = doc.data();
        const rawSubjects = Array.isArray(data.subjects) ? data.subjects : undefined;
        const courseOrgId = data.organization_id || 'mslb-main';
        const isCourseDefaultOrg = courseOrgId === DEFAULT_ORGANIZATION_ID;
        coursesData.push({
          id: doc.id,
          name: data.name || '',
          organization_id: courseOrgId,
          teacher_name: data.teacherName || data.teacher_name || '',
          teacher_id: data.teacher_id ? String(data.teacher_id) : undefined,
          schedule: data.schedule || '',
          time: data.time || '',
          class_time: data.class_time || data.time || '',
          description: data.description || '',
          class_link: data.classLink || data.class_link || data.meet_link || '',
          meet_link: data.meet_link || data.class_link || data.classLink || '',
          subjects: rawSubjects,
          admission_fee: typeof data.admission_fee === 'number' ? data.admission_fee : (isCourseDefaultOrg ? 100 : 0),
          course_fee: resolveOfficialCourseFee(data.name, typeof data.course_fee === 'number' ? data.course_fee : (typeof data.fee === 'number' ? data.fee : undefined), courseOrgId),
          fee: resolveOfficialCourseFee(data.name, typeof data.fee === 'number' ? data.fee : (typeof data.course_fee === 'number' ? data.course_fee : undefined), courseOrgId),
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

  useEffect(() => {
    if (!authLoading && !user) {
      setCourses([]);
      setTeachers([]);
      setError(null);
      initialCoursesLoadedRef.current = false;
      setLoading(false);
      return;
    }
    if (authLoading || !user) return;
    fetchData();
    fetchBooks(effectiveOrgId);
  }, [authLoading, user, effectiveOrgId, fetchData, fetchBooks]);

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
