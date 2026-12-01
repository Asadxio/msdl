import {
  buildTodaysJourneyChecklist,
  computeDashboardStats,
} from './studentDashboardHelpers';

describe('studentDashboardHelpers', () => {
  describe('computeDashboardStats', () => {
    it('counts completed lessons, quiz attempts, and completed enrolled courses', () => {
      const stats = computeDashboardStats({
        lessonProgress: {
          l1: { completed: true, quizCompleted: true },
          l2: { completed: true, quizCompleted: false },
          l3: { completed: false, quizCompleted: false },
        },
        courses: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }],
        role: 'student',
        isEnrolledInCourse: (id) => id !== 'c3',
        getCourseProgress: (id) => {
          if (id === 'c1') return { totalLessons: 4, completionPercent: 100 };
          if (id === 'c2') return { totalLessons: 4, completionPercent: 50 };
          return { totalLessons: 2, completionPercent: 100 };
        },
      });

      expect(stats).toEqual({
        completedLessonsCount: 2,
        quizAttemptsCount: 1,
        coursesCompletedCount: 1,
      });
    });
  });

  describe('buildTodaysJourneyChecklist', () => {
    it('builds empty/pending checklist when student has not enrolled yet', () => {
      const items = buildTodaysJourneyChecklist({
        resume: null,
        lessonProgress: {},
        quizAttemptsCount: 0,
        hasPrayerWindow: false,
      });

      expect(items).toHaveLength(4);
      expect(items[0]).toMatchObject({
        id: 'continue_course',
        completed: false,
        route: '/(tabs)/courses',
      });
      expect(items[1]).toMatchObject({
        id: 'complete_quiz',
        completed: false,
        route: '/(tabs)/quiz',
      });
      expect(items[3]).toMatchObject({
        id: 'prayer_check',
        completed: false,
        route: '/prayer-times',
      });
    });

    it('marks course, quiz, and prayer completed when active', () => {
      const items = buildTodaysJourneyChecklist({
        resume: {
          courseId: 'c1',
          courseName: 'Tajweed 101',
          lessonId: 'l1',
          lessonTitle: 'Makharij',
        },
        lessonProgress: { l1: { completed: true } },
        quizAttemptsCount: 2,
        hasPrayerWindow: true,
      });

      expect(items[0]).toMatchObject({ completed: true, route: '/course/c1' });
      expect(items[1].completed).toBe(true);
      expect(items[3].completed).toBe(true);
    });
  });
});
