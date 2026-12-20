import { computeCourseMilestones } from './courseMilestones';

describe('computeCourseMilestones', () => {
  it('handles unenrolled empty course cleanly', () => {
    const res = computeCourseMilestones({
      isEnrolled: false,
      totalLessons: 0,
      progressMap: {},
    });
    expect(res.completionPercent).toBe(0);
    expect(res.sanadReady).toBe(false);
    expect(res.nextStepLabel).toBe('Course Enrollment');
    expect(res.steps).toHaveLength(5);
  });

  it('tracks halfway and completed lessons milestones', () => {
    const res = computeCourseMilestones({
      isEnrolled: true,
      totalLessons: 4,
      progressMap: {
        l1: { completed: true, quizCompleted: false },
        l2: { completed: true, quizCompleted: false },
      },
    });
    expect(res.completionPercent).toBe(50);
    expect(res.steps.find((s) => s.id === 'started')?.completed).toBe(true);
    expect(res.steps.find((s) => s.id === 'halfway')?.completed).toBe(true);
    expect(res.steps.find((s) => s.id === 'lessons_done')?.completed).toBe(false);
    expect(res.sanadReady).toBe(false);
    expect(res.nextStepLabel).toBe('All Lessons Finished');
  });

  it('marks course Sanad ready when all lessons and at least one quiz are completed', () => {
    const res = computeCourseMilestones({
      isEnrolled: true,
      totalLessons: 2,
      progressMap: {
        l1: { completed: true, quizCompleted: true },
        l2: { completed: true, quizCompleted: false },
      },
    });
    expect(res.completionPercent).toBe(100);
    expect(res.sanadReady).toBe(true);
    expect(res.nextStepLabel).toBe('Ready for Sanad Certificate');
  });
});
