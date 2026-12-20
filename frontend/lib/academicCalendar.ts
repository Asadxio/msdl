import type { MadrasaHoliday, TimetableSlot } from './timetable';
import { getLocalIsoDate, getTodayWeekdayName, parseTimeToMinutes } from './timetable';

export type AcademicCalendarEventType = 'class' | 'holiday' | 'exam' | 'live_class' | 'assignment' | 'hijri';

export interface AcademicCalendarEvent {
  id: string;
  date: string; // YYYY-MM-DD
  timeLabel?: string;
  title: string;
  subtitle: string;
  type: AcademicCalendarEventType;
  sortMinutes: number;
  route?: string;
}

export interface LiveClassCalendarInput {
  id: string;
  title?: string;
  teacher_name?: string;
  scheduled_at?: any;
  created_at?: any;
  class_time?: string;
  status?: string;
}

export interface AssignmentCalendarInput {
  id: string;
  title?: string;
  course_id?: string;
  due_date?: string;
}

function toIsoDate(raw: any): string | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const m = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
    const parsed = new Date(raw);
    return Number.isFinite(parsed.getTime()) ? getLocalIsoDate(parsed) : null;
  }
  if (typeof raw.toDate === 'function') {
    const d = raw.toDate();
    return d instanceof Date && Number.isFinite(d.getTime()) ? getLocalIsoDate(d) : null;
  }
  if (raw instanceof Date && Number.isFinite(raw.getTime())) {
    return getLocalIsoDate(raw);
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return getLocalIsoDate(new Date(raw));
  }
  return null;
}

/**
 * Merges timetable slots (projected across the next 7 days), holidays/exams,
 * live classes, and upcoming assignment due dates into a chronologically sorted
 * academic calendar feed for the Unified Academic Calendar (P3-01).
 */
export function buildUnifiedAcademicCalendar(params: {
  slots: TimetableSlot[];
  holidays: MadrasaHoliday[];
  liveClasses?: LiveClassCalendarInput[];
  assignments?: AssignmentCalendarInput[];
  referenceDate?: Date;
  horizonDays?: number;
}): AcademicCalendarEvent[] {
  const {
    slots,
    holidays,
    liveClasses = [],
    assignments = [],
    referenceDate = new Date(),
    horizonDays = 7,
  } = params;

  const events: AcademicCalendarEvent[] = [];
  const todayIso = getLocalIsoDate(referenceDate);

  // 1. Holidays, exams, and timing changes
  for (const h of holidays) {
    if (!h.start_date) continue;
    const isExam = String(h.type || '').toLowerCase() === 'exam';
    events.push({
      id: `holiday_${h.id}`,
      date: h.start_date,
      title: h.title,
      subtitle: `${h.type || 'Holiday'}${h.end_date ? ` • Until ${h.end_date}` : ''}${h.notes ? ` — ${h.notes}` : ''}`,
      type: isExam ? 'exam' : 'holiday',
      sortMinutes: -10,
    });
  }

  // 2. Project weekly timetable slots over the upcoming window
  const base = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  for (let offset = 0; offset < horizonDays; offset++) {
    const dayDate = new Date(base.getTime() + offset * 86_400_000);
    const iso = getLocalIsoDate(dayDate);
    const weekday = getTodayWeekdayName(dayDate);
    for (const slot of slots) {
      if (slot.day_of_week === 'Daily' || slot.day_of_week === weekday) {
        events.push({
          id: `slot_${slot.id}_${iso}`,
          date: iso,
          timeLabel: slot.end_time ? `${slot.start_time} – ${slot.end_time}` : slot.start_time,
          title: slot.subject_name,
          subtitle: [slot.teacher_name, slot.mode].filter(Boolean).join(' • ') || 'Scheduled Class',
          type: 'class',
          sortMinutes: parseTimeToMinutes(slot.start_time),
          route: slot.course_id ? `/course/${slot.course_id}` : undefined,
        });
      }
    }
  }

  // 3. Active & scheduled live classes
  for (const lc of liveClasses) {
    const date = toIsoDate(lc.scheduled_at) || toIsoDate(lc.created_at) || todayIso;
    events.push({
      id: `live_${lc.id}`,
      date,
      timeLabel: lc.status === 'live' ? 'LIVE NOW' : lc.class_time || 'Scheduled',
      title: lc.title || 'Live Dars Session',
      subtitle: lc.teacher_name ? `Ustaadha: ${lc.teacher_name}` : 'Audio-only Purdah Classroom',
      type: 'live_class',
      sortMinutes: lc.status === 'live' ? -20 : parseTimeToMinutes(lc.class_time || ''),
      route: `/live-class/${lc.id}`,
    });
  }

  // 4. Assignments due
  for (const a of assignments) {
    const dueIso = toIsoDate(a.due_date);
    if (!dueIso) continue;
    events.push({
      id: `assign_${a.id}`,
      date: dueIso,
      timeLabel: 'Due Date',
      title: a.title || 'Course Assignment',
      subtitle: 'Assignment deadline — submit in course view',
      type: 'assignment',
      sortMinutes: 23 * 60,
      route: a.course_id ? `/course/${a.course_id}` : '/(tabs)/courses',
    });
  }

  return events.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.sortMinutes - b.sortMinutes;
  });
}

export function groupCalendarEventsByDate(
  events: AcademicCalendarEvent[],
): { date: string; events: AcademicCalendarEvent[] }[] {
  const map = new Map<string, AcademicCalendarEvent[]>();
  for (const ev of events) {
    const bucket = map.get(ev.date);
    if (bucket) bucket.push(ev);
    else map.set(ev.date, [ev]);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, list]) => ({ date, events: list }));
}
