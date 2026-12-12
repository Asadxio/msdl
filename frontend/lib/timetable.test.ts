import fs from 'fs';
import path from 'path';
import {
  parseTimeToMinutes,
  sortTimetableSlots,
  filterSlotsForDay,
  splitUpcomingAndPastHolidays,
  isValidIsoDate,
  type TimetableSlot,
  type MadrasaHoliday,
} from './timetable';

describe('Timetable & Holiday Calendar helpers + Pre-Marketing Feature Checks', () => {
  test('parseTimeToMinutes parses 12h AM/PM and 24h strings accurately', () => {
    expect(parseTimeToMinutes('12:00 AM')).toBe(0);
    expect(parseTimeToMinutes('07:00 AM')).toBe(420);
    expect(parseTimeToMinutes('12:30 PM')).toBe(750);
    expect(parseTimeToMinutes('04:30 PM')).toBe(990);
    expect(parseTimeToMinutes('18:45')).toBe(1125);
    expect(parseTimeToMinutes('invalid')).toBe(1440);
  });

  test('sortTimetableSlots orders by Daily -> Weekday -> Chronological start_time', () => {
    const unsorted: TimetableSlot[] = [
      { id: '1', organization_id: 'org1', day_of_week: 'Monday', start_time: '04:30 PM', subject_name: 'Fiqh' },
      { id: '2', organization_id: 'org1', day_of_week: 'Daily', start_time: '06:00 AM', subject_name: 'Nazira' },
      { id: '3', organization_id: 'org1', day_of_week: 'Monday', start_time: '07:00 AM', subject_name: 'Tajweed' },
    ];
    const sorted = sortTimetableSlots(unsorted);
    expect(sorted.map((s) => s.id)).toEqual(['2', '3', '1']);
  });

  test('filterSlotsForDay includes Daily classes alongside the selected weekday', () => {
    const slots: TimetableSlot[] = [
      { id: 'd1', organization_id: 'org1', day_of_week: 'Daily', start_time: '06:00 AM', subject_name: 'Hifz' },
      { id: 'm1', organization_id: 'org1', day_of_week: 'Monday', start_time: '08:00 AM', subject_name: 'Hadith' },
      { id: 't1', organization_id: 'org1', day_of_week: 'Tuesday', start_time: '08:00 AM', subject_name: 'Seerah' },
    ];
    expect(filterSlotsForDay(slots, 'Monday').map((s) => s.id)).toEqual(['d1', 'm1']);
    expect(filterSlotsForDay(slots, 'All').map((s) => s.id)).toEqual(['d1', 'm1', 't1']);
  });

  test('splitUpcomingAndPastHolidays separates upcoming/active from past by end_date/start_date', () => {
    const holidays: MadrasaHoliday[] = [
      { id: 'p1', organization_id: 'org1', title: 'Past Holiday', start_date: '2026-01-10' },
      { id: 'u1', organization_id: 'org1', title: 'Active Multi-Day', start_date: '2026-03-29', end_date: '2026-04-02' },
      { id: 'u2', organization_id: 'org1', title: 'Future Holiday', start_date: '2026-06-05' },
    ];
    const { upcoming, past } = splitUpcomingAndPastHolidays(holidays, '2026-04-01');
    expect(upcoming.map((h) => h.id)).toEqual(['u1', 'u2']);
    expect(past.map((h) => h.id)).toEqual(['p1']);
    expect(isValidIsoDate('2026-04-01')).toBe(true);
    expect(isValidIsoDate('01-04-2026')).toBe(false);
  });

  test('Timetable screen, Admin 30s guide, and Bank Transfer fallback are wired', () => {
    const timetableSrc = fs.readFileSync(path.resolve(__dirname, '../app/timetable.tsx'), 'utf8');
    const adminDashSrc = fs.readFileSync(path.resolve(__dirname, '../components/admin/AdminDashboard.tsx'), 'utf8');
    const paymentSrc = fs.readFileSync(path.resolve(__dirname, '../app/payment.tsx'), 'utf8');

    expect(timetableSrc).toContain('madrasa_timetables');
    expect(timetableSrc).toContain('madrasa_holidays');
    expect(adminDashSrc).toContain('30-Second Admin Guide');
    expect(paymentSrc).toContain('hasBankConfigured');
    expect(paymentSrc).toContain('Direct Bank Transfer (NEFT / IMPS)');
  });
});
