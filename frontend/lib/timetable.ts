export const TIMETABLE_DAYS = [
  'Daily',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

export type TimetableDay = (typeof TIMETABLE_DAYS)[number];

export type TimetableSlot = {
  id: string;
  organization_id: string;
  day_of_week: string;
  start_time: string;
  end_time?: string;
  subject_name: string;
  teacher_name?: string;
  course_id?: string | null;
  mode?: 'Audio Live' | 'In-Person' | 'Hybrid' | string;
  notes?: string | null;
  created_at?: any;
};

export type MadrasaHoliday = {
  id: string;
  organization_id: string;
  title: string;
  start_date: string; // YYYY-MM-DD
  end_date?: string | null;
  type?: 'Holiday' | 'Exam' | 'Timing Change' | string;
  notes?: string | null;
  created_at?: any;
};

const DAY_ORDER: Record<string, number> = {
  Daily: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
  Sunday: 7,
};

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export function getTodayWeekdayName(date = new Date()): string {
  return WEEKDAY_NAMES[date.getDay()] || 'Monday';
}

export function getShortDayLabel(day: string): string {
  if (day === 'Daily') return 'Daily';
  if (day === 'All') return 'All Days';
  return day.slice(0, 3);
}

/**
 * Parses time strings such as "07:00 AM", "4:30 pm", or "16:45" into minutes since midnight.
 * Falls back to 24*60 if unparseable so valid times always appear first.
 */
export function parseTimeToMinutes(raw: string): number {
  const clean = String(raw || '').trim().toUpperCase();
  if (!clean) return 24 * 60;

  const amPmMatch = clean.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/);
  if (amPmMatch) {
    let hour = Number(amPmMatch[1]);
    const minute = Number(amPmMatch[2] || '0');
    const period = amPmMatch[3];
    if (!Number.isFinite(hour) || !Number.isFinite(minute) || minute > 59 || hour > 12 || hour < 1) {
      return 24 * 60;
    }
    if (period === 'AM') {
      hour = hour === 12 ? 0 : hour;
    } else {
      hour = hour === 12 ? 12 : hour + 12;
    }
    return hour * 60 + minute;
  }

  const h24Match = clean.match(/^(\d{1,2}):(\d{2})$/);
  if (h24Match) {
    const hour = Number(h24Match[1]);
    const minute = Number(h24Match[2]);
    if (!Number.isFinite(hour) || !Number.isFinite(minute) || hour > 23 || minute > 59) {
      return 24 * 60;
    }
    return hour * 60 + minute;
  }

  return 24 * 60;
}

export function sortTimetableSlots(slots: TimetableSlot[]): TimetableSlot[] {
  return [...slots].sort((a, b) => {
    const dA = DAY_ORDER[a.day_of_week] ?? 99;
    const dB = DAY_ORDER[b.day_of_week] ?? 99;
    if (dA !== dB) return dA - dB;
    const tA = parseTimeToMinutes(a.start_time);
    const tB = parseTimeToMinutes(b.start_time);
    if (tA !== tB) return tA - tB;
    return String(a.subject_name || '').localeCompare(String(b.subject_name || ''));
  });
}

export function filterSlotsForDay(slots: TimetableSlot[], selectedDay: string): TimetableSlot[] {
  const sorted = sortTimetableSlots(slots);
  if (selectedDay === 'All') return sorted;
  return sorted.filter((slot) => slot.day_of_week === selectedDay || slot.day_of_week === 'Daily');
}

export function getLocalIsoDate(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidIsoDate(raw: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(raw || '').trim());
}

export function sortHolidaysChronologically(holidays: MadrasaHoliday[]): MadrasaHoliday[] {
  return [...holidays].sort((a, b) => String(a.start_date || '').localeCompare(String(b.start_date || '')));
}

export function splitUpcomingAndPastHolidays(
  holidays: MadrasaHoliday[],
  todayIso = getLocalIsoDate()
): { upcoming: MadrasaHoliday[]; past: MadrasaHoliday[] } {
  const sorted = sortHolidaysChronologically(holidays);
  const upcoming: MadrasaHoliday[] = [];
  const past: MadrasaHoliday[] = [];
  for (const h of sorted) {
    const compareEnd = String(h.end_date || h.start_date || '').trim();
    if (!compareEnd || compareEnd >= todayIso) {
      upcoming.push(h);
    } else {
      past.push(h);
    }
  }
  return { upcoming, past: past.reverse() };
}
