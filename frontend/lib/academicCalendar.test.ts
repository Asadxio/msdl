import { buildUnifiedAcademicCalendar, groupCalendarEventsByDate } from './academicCalendar';

describe('Unified Academic Calendar (P3-01)', () => {
  it('merges timetable slots, holidays, exams, live classes, and assignment due dates in chronological order', () => {
    const ref = new Date(2026, 11, 21); // Monday 2026-12-21
    const events = buildUnifiedAcademicCalendar({
      referenceDate: ref,
      horizonDays: 2,
      slots: [
        {
          id: 's1',
          organization_id: 'mslb-main',
          day_of_week: 'Monday',
          start_time: '07:00 AM',
          end_time: '08:00 AM',
          subject_name: 'Tajweed',
          teacher_name: 'Ustaadha Maryam',
          mode: 'Audio Live',
        },
        {
          id: 's2',
          organization_id: 'mslb-main',
          day_of_week: 'Daily',
          start_time: '06:00 AM',
          subject_name: 'Fajr Hifz',
        },
      ],
      holidays: [
        {
          id: 'h1',
          organization_id: 'mslb-main',
          title: 'Midterm Assessment',
          start_date: '2026-12-22',
          type: 'Exam',
        },
      ],
      liveClasses: [
        {
          id: 'lc1',
          title: 'Surah Al-Mulk Live',
          teacher_name: 'Ustaadha Ayesha',
          status: 'live',
        },
      ],
      assignments: [
        {
          id: 'a1',
          title: 'Makharij Worksheet',
          course_id: 'c1',
          due_date: '2026-12-21',
        },
      ],
    });

    const grouped = groupCalendarEventsByDate(events);
    expect(grouped.length).toBe(2);
    expect(grouped[0].date).toBe('2026-12-21');
    expect(grouped[0].events.map((e) => e.type)).toEqual(['live_class', 'class', 'class', 'assignment']);
    expect(grouped[0].events[1].title).toBe('Fajr Hifz');
    expect(grouped[0].events[2].title).toBe('Tajweed');

    expect(grouped[1].date).toBe('2026-12-22');
    expect(grouped[1].events[0].type).toBe('exam');
    expect(grouped[1].events[1].title).toBe('Fajr Hifz');
  });
});
