import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '@/lib/firebase';

export interface TeacherAvailability {
  uid?: string;
  organization_id?: string;
  enabled: boolean;
  start_minute: number;
  end_minute: number;
  timezone: string;
  days: number[];
  auto_reply_message: string;
  updated_at_ms?: number;
}

export const DEFAULT_TEACHER_AVAILABILITY: TeacherAvailability = {
  enabled: false,
  start_minute: 9 * 60,
  end_minute: 18 * 60,
  timezone: 'Asia/Kolkata',
  days: [1, 2, 3, 4, 5, 6],
  auto_reply_message: 'Assalamu Alaykum! I am currently outside office hours and will reply once back online, In Sha Allah.',
};

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function formatDaysSummary(days: number[]): string {
  const clean = Array.from(new Set(days)).filter((d) => d >= 0 && d <= 6).sort();
  if (clean.length === 7) return 'Every day';
  if (clean.length === 0) return 'No days selected';
  return clean.map((d) => DAY_LABELS[d]).join(', ');
}

export function isTeacherCurrentlyAvailable(av: TeacherAvailability | null | undefined, now = new Date()): boolean {
  if (!av || !av.enabled) return true;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: av.timezone || 'Asia/Kolkata',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
    const wdMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const wdStr = parts.find((p) => p.type === 'weekday')?.value || 'Mon';
    const dayIdx = wdMap[wdStr] ?? now.getDay();
    const hourRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const minRaw = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const currentMinute = (hourRaw === 24 ? 0 : hourRaw) * 60 + minRaw;

    if (!av.days.includes(dayIdx)) return false;
    if (av.start_minute === av.end_minute) return true;
    return av.start_minute < av.end_minute
      ? currentMinute >= av.start_minute && currentMinute < av.end_minute
      : currentMinute >= av.start_minute || currentMinute < av.end_minute;
  } catch {
    return true;
  }
}

export async function getTeacherAvailability(uid: string): Promise<TeacherAvailability> {
  const cleanUid = String(uid || '').trim();
  if (!cleanUid) return DEFAULT_TEACHER_AVAILABILITY;
  try {
    const snap = await getDoc(doc(db, 'teacher_availability', cleanUid));
    if (!snap.exists()) return DEFAULT_TEACHER_AVAILABILITY;
    const d = snap.data() as Record<string, any>;
    return {
      uid: cleanUid,
      organization_id: typeof d.organization_id === 'string' ? d.organization_id : undefined,
      enabled: Boolean(d.enabled),
      start_minute: typeof d.start_minute === 'number' ? d.start_minute : DEFAULT_TEACHER_AVAILABILITY.start_minute,
      end_minute: typeof d.end_minute === 'number' ? d.end_minute : DEFAULT_TEACHER_AVAILABILITY.end_minute,
      timezone: typeof d.timezone === 'string' && d.timezone.trim() ? d.timezone.trim() : DEFAULT_TEACHER_AVAILABILITY.timezone,
      days: Array.isArray(d.days) ? d.days : DEFAULT_TEACHER_AVAILABILITY.days,
      auto_reply_message:
        typeof d.auto_reply_message === 'string'
          ? d.auto_reply_message
          : DEFAULT_TEACHER_AVAILABILITY.auto_reply_message,
      updated_at_ms: typeof d.updated_at_ms === 'number' ? d.updated_at_ms : undefined,
    };
  } catch {
    return DEFAULT_TEACHER_AVAILABILITY;
  }
}

export async function saveTeacherAvailability(input: TeacherAvailability): Promise<TeacherAvailability> {
  const fn = httpsCallable<TeacherAvailability, { success: boolean; availability: TeacherAvailability }>(
    functions,
    'updateTeacherAvailability'
  );
  const res = await fn({
    enabled: Boolean(input.enabled),
    start_minute: input.start_minute,
    end_minute: input.end_minute,
    timezone: input.timezone,
    days: input.days,
    auto_reply_message: input.auto_reply_message,
  });
  return res.data?.availability || input;
}
