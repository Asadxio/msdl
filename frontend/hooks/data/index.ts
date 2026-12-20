import { useMemo } from 'react';
import { useData } from '@/context/DataContext';

/**
 * Progressive domain-scoped hooks (P2-01) backed by the single DataProvider
 * listener lifecycle — zero duplicate Firestore listeners or caches.
 * Screens can migrate incrementally from useData() to focused domain hooks.
 *
 * Note: Attendance and Payments live outside DataContext in
 * `lib/attendanceQueries.ts`, `functions/src/attendance/*`, `app/payment.tsx`,
 * and `components/StudentFeeDueCard.tsx`.
 */

export function useCourses() {
  const { courses, teachers, loading, error, refetch } = useData();
  return useMemo(
    () => ({ courses, teachers, loading, error, refetch }),
    [courses, teachers, loading, error, refetch],
  );
}

export function useEnrollments() {
  const {
    userEnrollments,
    enrolledCourses,
    isEnrolledInCourse,
    enrollStudent,
    unenrollStudent,
  } = useData();
  return useMemo(
    () => ({
      userEnrollments,
      enrolledCourses,
      isEnrolledInCourse,
      enrollStudent,
      unenrollStudent,
    }),
    [userEnrollments, enrolledCourses, isEnrolledInCourse, enrollStudent, unenrollStudent],
  );
}

export function useBooks() {
  const { books, booksLoading, refetchBooks, addBook, deleteBook } = useData();
  return useMemo(
    () => ({ books, booksLoading, refetchBooks, addBook, deleteBook }),
    [books, booksLoading, refetchBooks, addBook, deleteBook],
  );
}

export function useLearning() {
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
    refetchLearning,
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
  } = useData();

  return useMemo(
    () => ({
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
      refetchLearning,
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
    }),
    [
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
      refetchLearning,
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
    ],
  );
}
