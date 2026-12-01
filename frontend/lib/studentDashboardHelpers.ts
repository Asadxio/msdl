export interface JourneyChecklistItem {
  id: string;
  title: string;
  subtitle: string;
  completed: boolean;
  route: string;
}

export interface DashboardStatsSummary {
  completedLessonsCount: number;
  quizAttemptsCount: number;
  coursesCompletedCount: number;
}

interface LessonProgressLike {
  completed?: boolean;
  quizCompleted?: boolean;
}

interface ResumeLearningLike {
  courseId: string;
  courseName: string;
  lessonId: string;
  lessonTitle: string;
}

interface CourseLike {
  id: string;
}

interface CourseProgressLike {
  totalLessons: number;
  completionPercent: number;
}

/**
 * Computes verified student academic counts scoped to enrolled courses.
 */
export function computeDashboardStats(params: {
  lessonProgress?: Record<string, LessonProgressLike> | null;
  courses?: CourseLike[] | null;
  getCourseProgress: (courseId: string) => CourseProgressLike | null | undefined;
  role?: string | null;
  isEnrolledInCourse: (courseId: string) => boolean;
}): DashboardStatsSummary {
  const { lessonProgress, courses, getCourseProgress, role, isEnrolledInCourse } = params;
  let completedLessonsCount = 0;
  let quizAttemptsCount = 0;

  if (lessonProgress) {
    Object.values(lessonProgress).forEach((p) => {
      if (p.completed) completedLessonsCount += 1;
      if (p.quizCompleted) quizAttemptsCount += 1;
    });
  }

  let coursesCompletedCount = 0;
  if (courses && courses.length > 0) {
    const candidateCourses =
      role === 'student' ? courses.filter((c) => isEnrolledInCourse(c.id)) : courses;
    candidateCourses.forEach((c) => {
      const prog = getCourseProgress(c.id);
      if (prog && prog.totalLessons > 0 && prog.completionPercent === 100) {
        coursesCompletedCount += 1;
      }
    });
  }

  return { completedLessonsCount, quizAttemptsCount, coursesCompletedCount };
}

/**
 * Builds the 4-item Today's Journey daily goal checklist from student activity.
 */
export function buildTodaysJourneyChecklist(params: {
  resume: ResumeLearningLike | null | undefined;
  lessonProgress?: Record<string, LessonProgressLike> | null;
  quizAttemptsCount: number;
  hasPrayerWindow: boolean;
}): JourneyChecklistItem[] {
  const { resume, lessonProgress, quizAttemptsCount, hasPrayerWindow } = params;
  const isLessonDone = Boolean(resume && lessonProgress?.[resume.lessonId]?.completed);
  const isAnyQuizDone = quizAttemptsCount > 0;

  return [
    {
      id: 'continue_course',
      title: resume ? `Continue "${resume.courseName}"` : 'Enroll in a Course',
      subtitle: resume ? `Next lesson: ${resume.lessonTitle}` : 'Explore subjects in our catalog',
      completed: isLessonDone,
      route: resume ? `/course/${resume.courseId}` : '/(tabs)/courses',
    },
    {
      id: 'complete_quiz',
      title: 'Complete a Lesson Quiz',
      subtitle: 'Test your understanding and earn progress',
      completed: isAnyQuizDone,
      route: '/(tabs)/quiz',
    },
    {
      id: 'read_library',
      title: 'Read Islamic Library Book',
      subtitle: 'Enhance knowledge from classic texts',
      completed: false,
      route: '/(tabs)/library',
    },
    {
      id: 'prayer_check',
      title: 'Check Daily Prayer Times',
      subtitle: 'Stay punctual with local prayer schedules',
      completed: hasPrayerWindow,
      route: '/prayer-times',
    },
  ];
}
