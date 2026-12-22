/**
 * Deterministic Course Completion Pathway & Milestones calculator (P3 Gap #4).
 *
 * Pure helper with zero Firestore writes or hardcoded course fees.
 * Evaluates enrolled status, lesson completion, quiz completion, and Sanad readiness.
 */
export interface MilestoneStep {
  id: 'enrolled' | 'started' | 'halfway' | 'lessons_done' | 'sanad_ready';
  title: string;
  subtitle: string;
  completed: boolean;
  progressText: string;
}

export interface CourseMilestoneSummary {
  totalLessons: number;
  completedLessons: number;
  quizzesCompleted: number;
  completionPercent: number;
  sanadReady: boolean;
  nextStepLabel: string;
  steps: MilestoneStep[];
}

export function computeCourseMilestones(params: {
  isEnrolled: boolean;
  totalLessons: number;
  progressMap: Record<string, { completed?: boolean; quizCompleted?: boolean }> | null | undefined;
  courseLessonIds?: Set<string> | string[];
}): CourseMilestoneSummary {
  const totalLessons = Math.max(0, Math.floor(params.totalLessons || 0));
  const allowedIds = params.courseLessonIds
    ? params.courseLessonIds instanceof Set
      ? params.courseLessonIds
      : new Set(params.courseLessonIds)
    : null;
  const entries = params.progressMap
    ? Object.entries(params.progressMap)
        .filter(([lessonId]) => !allowedIds || allowedIds.has(lessonId))
        .map(([, val]) => val)
    : [];
  const completedLessons = entries.filter((p) => Boolean(p?.completed)).length;
  const quizzesCompleted = entries.filter((p) => Boolean(p?.quizCompleted)).length;
  const clampedCompleted = totalLessons > 0 ? Math.min(totalLessons, completedLessons) : completedLessons;
  const completionPercent =
    totalLessons > 0 ? Math.min(100, Math.round((clampedCompleted / totalLessons) * 100)) : 0;

  const enrolledDone = Boolean(params.isEnrolled);
  const startedDone = enrolledDone && clampedCompleted >= 1;
  const halfwayDone = enrolledDone && totalLessons > 0 && completionPercent >= 50;
  const lessonsDone = enrolledDone && totalLessons > 0 && clampedCompleted >= totalLessons;
  const sanadReady = lessonsDone && quizzesCompleted > 0;

  const steps: MilestoneStep[] = [
    {
      id: 'enrolled',
      title: 'Course Enrollment',
      subtitle: 'Access unlocked for syllabus, audio dars & live classes',
      completed: enrolledDone,
      progressText: enrolledDone ? 'Done' : 'Pending',
    },
    {
      id: 'started',
      title: 'First Lesson Completed',
      subtitle: 'Begin your structured study pathway',
      completed: startedDone,
      progressText: startedDone ? 'Done' : '0/1',
    },
    {
      id: 'halfway',
      title: 'Halfway Milestone (50%)',
      subtitle: 'Complete half of the course lessons',
      completed: halfwayDone,
      progressText: `${completionPercent}%`,
    },
    {
      id: 'lessons_done',
      title: 'All Lessons Finished',
      subtitle: 'Finish every published lesson in this course',
      completed: lessonsDone,
      progressText: totalLessons > 0 ? `${clampedCompleted}/${totalLessons}` : '0/0',
    },
    {
      id: 'sanad_ready',
      title: 'Sanad Readiness',
      subtitle: 'Pass at least one assessment quiz after finishing lessons',
      completed: sanadReady,
      progressText: sanadReady ? 'Ready' : `${quizzesCompleted} quiz${quizzesCompleted === 1 ? '' : 'zes'}`,
    },
  ];

  const firstPending = steps.find((s) => !s.completed);
  const nextStepLabel = firstPending ? firstPending.title : 'Ready for Sanad Certificate';

  return {
    totalLessons,
    completedLessons: clampedCompleted,
    quizzesCompleted,
    completionPercent,
    sanadReady,
    nextStepLabel,
    steps,
  };
}
