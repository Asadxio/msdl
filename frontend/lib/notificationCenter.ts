import { addDoc, collection, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { logger } from '@/lib/logger';
import { DEFAULT_ORGANIZATION_ID, getActiveOrganizationIdSync } from '@/lib/tenantContext';

export type NotificationChannel =
  | 'chat'
  | 'story'
  | 'live_class'
  | 'calls'
  | 'assignments'
  | 'announcements'
  | 'attendance'
  | 'admin';

export type AppNotificationType =
  | 'chat_message'
  | 'incoming_call'
  | 'missed_call'
  | 'live_class_started'
  | 'live_class_reminder'
  | 'status_reaction'
  | 'status_comment'
  | 'assignment_alert'
  | 'attendance_alert'
  | 'announcement';

export type QuietHoursPreferences = {
  enabled: boolean;
  start_minute: number;
  end_minute: number;
  timezone: string;
};

export type NotificationPreferences = {
  channels: Record<NotificationChannel, boolean>;
  muted_chat_ids: string[];
  quiet_hours: QuietHoursPreferences;
  sound_enabled: boolean;
  vibration_enabled: boolean;
  updated_at_ms: number;
};

export const DEFAULT_NOTIFICATION_TIMEZONE = 'Asia/Kolkata';

export function resolveDeviceTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (isValidTimeZone(tz)) return tz;
  } catch {
    // Fallback below
  }
  return DEFAULT_NOTIFICATION_TIMEZONE;
}

export function isValidMinuteOfDay(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 1439;
}

export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const tz = value.trim();
  if (!tz || tz.length > 64) return false;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function formatMinuteOfDay(minute: number): string {
  const safe = isValidMinuteOfDay(minute) ? minute : 0;
  const h24 = Math.floor(safe / 60);
  const m = safe % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function normalizeQuietHours(raw: unknown): QuietHoursPreferences {
  const qh = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    enabled: Boolean(qh.enabled),
    start_minute: isValidMinuteOfDay(qh.start_minute) ? qh.start_minute : 1320,
    end_minute: isValidMinuteOfDay(qh.end_minute) ? qh.end_minute : 360,
    timezone: isValidTimeZone(qh.timezone) ? qh.timezone.trim() : resolveDeviceTimeZone(),
  };
}

const DEFAULT_PREFS: NotificationPreferences = {
  channels: {
    chat: true,
    story: true,
    live_class: true,
    calls: true,
    assignments: true,
    announcements: true,
    attendance: true,
    admin: true,
  },
  muted_chat_ids: [],
  quiet_hours: { enabled: false, start_minute: 1320, end_minute: 360, timezone: DEFAULT_NOTIFICATION_TIMEZONE },
  sound_enabled: true,
  vibration_enabled: true,
  updated_at_ms: Date.now(),
};

const eventSeen = new Set<string>();

export function dedupeNotificationEvent(key: string): boolean {
  const safe = String(key || '').trim();
  if (!safe) return false;
  if (eventSeen.has(safe)) return true;
  eventSeen.add(safe);
  if (eventSeen.size > 300) {
    const it = eventSeen.values();
    for (let i = 0; i < 80; i += 1) {
      const next = it.next();
      if (next.done) break;
      eventSeen.delete(next.value);
    }
  }
  return false;
}

const LEGACY_ROUTE_ALIASES: Record<string, string> = {
  '/(tabs)/quran': '/quran',
  '/daily-hadith': '/hadith',
  '/(tabs)/prayer': '/prayer-times',
  '/(tabs)/profile': '/(tabs)/about',
};

function normalizeNotificationRoute(route: string): string {
  const clean = route.trim();
  if (clean.startsWith('/certificate/')) {
    return '/(tabs)/certificate';
  }
  const [pathOnly, queryStr] = clean.split('?');
  const mapped = LEGACY_ROUTE_ALIASES[pathOnly] || pathOnly;
  return queryStr ? `${mapped}?${queryStr}` : mapped;
}

export function resolveRouteFromNotificationData(data: Record<string, unknown>): string | null {
  if (!data) return '/(tabs)/notifications';

  // Handle case where route is passed as object { pathname: '...' }
  if (typeof data.route === 'object' && data.route !== null) {
    const objRoute = (data.route as any).pathname || (data.route as any).url;
    if (typeof objRoute === 'string' && objRoute.startsWith('/')) return normalizeNotificationRoute(objRoute);
  }

  const directUrl = String(data.url || data.route || data.screen || '').trim();
  if (directUrl && directUrl.startsWith('/')) return normalizeNotificationRoute(directUrl);

  const notifType = String(data.type || data.event || '').toLowerCase();
  if (notifType === 'prayer_alarm') return '/prayer-times';
  if (notifType === 'daily_tilawat' || notifType === 'jummah_kahf') return '/quran';
  if (notifType === 'approval' || notifType === 'account_approved' || notifType === 'welcome') return '/(tabs)/courses';

  const callId = String(data.call_id || '').trim();
  if (callId) return `/call/${callId}`;

  const chatId = String(data.chat_id || '').trim();
  if (chatId) return `/chat/${chatId}`;

  const classId = String(data.live_class_id || '').trim();
  if (classId) return `/live-class/${classId}`;

  const courseId = String(data.course_id || '').trim();
  if (courseId) return `/course/${courseId}`;

  const paymentId = String(data.payment_id || '').trim();
  if (paymentId || notifType === 'payment_success' || notifType === 'donation_success') {
    return courseId ? `/course/${courseId}` : '/payment-history';
  }

  const submissionId = String(data.submission_id || '').trim();
  const assignmentId = String(data.assignment_id || '').trim();
  if (submissionId || assignmentId) {
    return courseId ? `/course/${courseId}` : '/(tabs)/courses';
  }

  const statusId = String(data.status_id || '').trim();
  if (statusId) return '/status';

  return '/(tabs)/notifications';
}


function notificationPrefDocRef(uid: string) {
  return doc(db, 'users', uid, 'preferences', 'notifications');
}

function hydratePreferences(data: Record<string, any> | null | undefined): NotificationPreferences {
  if (!data || typeof data !== 'object') {
    return {
      ...DEFAULT_PREFS,
      channels: { ...DEFAULT_PREFS.channels },
      muted_chat_ids: [],
      quiet_hours: normalizeQuietHours(null),
      updated_at_ms: Date.now(),
    };
  }
  return {
    channels: { ...DEFAULT_PREFS.channels, ...(data.channels || {}) },
    muted_chat_ids: Array.isArray(data.muted_chat_ids)
      ? data.muted_chat_ids.filter((v: unknown) => typeof v === 'string').slice(0, 200)
      : [],
    quiet_hours: normalizeQuietHours(data.quiet_hours),
    sound_enabled: data.sound_enabled !== false,
    vibration_enabled: data.vibration_enabled !== false,
    updated_at_ms: Number(data.updated_at_ms || 0) || Date.now(),
  };
}

export async function getNotificationPreferences(userId: string): Promise<NotificationPreferences> {
  const uid = String(userId || '').trim();
  if (!uid) return hydratePreferences(null);

  // 1. Canonical path: users/{uid}/preferences/notifications
  const canonicalSnap = await getDoc(notificationPrefDocRef(uid)).catch(() => null);
  if (canonicalSnap?.exists()) {
    return hydratePreferences(canonicalSnap.data() as Record<string, any>);
  }

  // 2. Legacy fallback: user_notification_settings/{uid}
  const legacySnap = await getDoc(doc(db, 'user_notification_settings', uid)).catch(() => null);
  if (legacySnap?.exists()) {
    return hydratePreferences(legacySnap.data() as Record<string, any>);
  }

  return hydratePreferences(null);
}

export async function updateNotificationPreferences(userId: string, patch: Partial<NotificationPreferences>): Promise<void> {
  const uid = String(userId || '').trim();
  if (!uid) return;

  const validatedPatch: Record<string, unknown> = {};
  if (patch.channels !== undefined) {
    validatedPatch.channels = patch.channels;
  }
  if (patch.muted_chat_ids !== undefined) {
    validatedPatch.muted_chat_ids = Array.isArray(patch.muted_chat_ids)
      ? patch.muted_chat_ids.filter((v) => typeof v === 'string' && v.trim().length > 0).slice(0, 200)
      : [];
  }
  if (patch.quiet_hours !== undefined) {
    const start = patch.quiet_hours.start_minute;
    const end = patch.quiet_hours.end_minute;
    const tz = patch.quiet_hours.timezone;
    if (!isValidMinuteOfDay(start) || !isValidMinuteOfDay(end)) {
      throw new Error('Quiet hours start and end times must be valid minutes between 0 and 1439.');
    }
    if (!isValidTimeZone(tz)) {
      throw new Error('Quiet hours timezone must be a valid IANA timezone.');
    }
    validatedPatch.quiet_hours = {
      enabled: Boolean(patch.quiet_hours.enabled),
      start_minute: start,
      end_minute: end,
      timezone: tz.trim(),
    };
  }
  if (typeof patch.sound_enabled === 'boolean') {
    validatedPatch.sound_enabled = patch.sound_enabled;
  }
  if (typeof patch.vibration_enabled === 'boolean') {
    validatedPatch.vibration_enabled = patch.vibration_enabled;
  }

  const payload = {
    ...validatedPatch,
    updated_at_ms: Date.now(),
    updated_at: serverTimestamp(),
  };

  // Canonical owner-only write
  await setDoc(notificationPrefDocRef(uid), payload, { merge: true });

  // Best-effort mirror to legacy collection for backward compatibility with older app versions
  await setDoc(doc(db, 'user_notification_settings', uid), payload, { merge: true }).catch(() => {});
}

export async function shouldDeliverNotification(userId: string, channel: NotificationChannel, data: Record<string, unknown> = {}): Promise<boolean> {
  const prefs = await getNotificationPreferences(userId);
  if (prefs.channels[channel] === false) return false;
  const chatId = String(data.chat_id || '').trim();
  if (chatId && prefs.muted_chat_ids.includes(chatId)) return false;
  if (prefs.quiet_hours.enabled) {
    const start = prefs.quiet_hours.start_minute;
    const end = prefs.quiet_hours.end_minute;
    if (start !== end) {
      let minutes: number;
      try {
        const parts = new Intl.DateTimeFormat('en-US', {
          timeZone: isValidTimeZone(prefs.quiet_hours.timezone) ? prefs.quiet_hours.timezone : DEFAULT_NOTIFICATION_TIMEZONE,
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }).formatToParts(new Date());
        const hourRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
        const minRaw = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
        minutes = (hourRaw === 24 ? 0 : hourRaw) * 60 + minRaw;
      } catch {
        const now = new Date();
        minutes = now.getHours() * 60 + now.getMinutes();
      }
      const inQuiet = start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
      if (inQuiet && channel !== 'calls') return false;
    }
  }
  return true;
}

export async function createNotificationRecord(input: {
  user_id: string;
  title: string;
  message: string;
  category: string;
  data?: Record<string, unknown>;
  dedupe_id: string;
  organization_id?: string;
}): Promise<boolean> {
  const dedupe = String(input.dedupe_id || '').trim();
  if (!dedupe) return false;
  const orgId = (input.organization_id || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID).trim();
  const markerRef = doc(db, 'notification_dedupe', dedupe);
  const marker = await getDoc(markerRef).catch(() => null);
  if (marker?.exists()) return false;
  await setDoc(markerRef, { created_at: serverTimestamp(), created_at_ms: Date.now(), user_id: input.user_id }, { merge: true }).catch((err) => {
    logger.warn('Failed to write notification_dedupe marker', err);
  });
  await addDoc(collection(db, 'notifications'), {
    title: input.title,
    message: input.message,
    user_id: input.user_id,
    organization_id: orgId,
    category: input.category,
    data: input.data || {},
    dedupe_id: dedupe,
    read: {},
    created_at: serverTimestamp(),
    created_at_ms: Date.now(),
  });
  return true;
}


export function getCurrentUserId(): string {
  return String(auth.currentUser?.uid || '');
}
