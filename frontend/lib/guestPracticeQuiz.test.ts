import { GUEST_PRACTICE_QUESTIONS, filterGuestPracticeQuestions } from './guestPracticeQuiz';

describe('Offline Guest Practice Islamic Quiz', () => {
  it('contains 20 valid unique questions with 4 options and explanations', () => {
    expect(GUEST_PRACTICE_QUESTIONS.length).toBe(20);
    const seenIds = new Set<string>();
    for (const q of GUEST_PRACTICE_QUESTIONS) {
      expect(seenIds.has(q.id)).toBe(false);
      seenIds.add(q.id);
      expect(q.options.length).toBe(4);
      expect(q.options.includes(q.correctAnswer)).toBe(true);
      expect(q.explanation.length).toBeGreaterThan(15);
    }
  });

  it('filters cleanly by category', () => {
    expect(filterGuestPracticeQuestions('All').length).toBe(20);
    const salahQs = filterGuestPracticeQuestions('Salah & Azan');
    expect(salahQs.length).toBeGreaterThan(0);
    expect(salahQs.every((q) => q.category === 'Salah & Azan')).toBe(true);
  });
});
