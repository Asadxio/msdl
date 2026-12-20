/**
 * Notification Preferences Evaluator & Loader (Cloud Functions v2)
 *
 * Canonical document path: users/{uid}/preferences/notifications
 * Backward-compatible fallback: user_notification_settings/{uid}
 *
 * Privacy guarantee: never logs email addresses, names, or preference payloads.
 */
import { logger } from "firebase-functions/v2";
import { db } from "../config/admin";

export type NotificationPreferenceChannel =
  | "chat"
  | "story"
  | "live_class"
  | "calls"
  | "assignments"
  | "announcements"
  | "attendance"
  | "admin";

export interface QuietHoursConfig {
  enabled: boolean;
  start_minute: number; // integer 0..1439
  end_minute: number;   // integer 0..1439
  timezone: string;     // valid IANA timezone e.g. "Asia/Kolkata"
}

export interface UserNotificationPreferences {
  channels: Record<NotificationPreferenceChannel, boolean>;
  muted_chat_ids: string[];
  quiet_hours: QuietHoursConfig;
  sound_enabled: boolean;
  vibration_enabled: boolean;
}

export const DEFAULT_TIMEZONE = "Asia/Kolkata";

export const DEFAULT_NOTIFICATION_PREFERENCES: UserNotificationPreferences = {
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
  quiet_hours: {
    enabled: false,
    start_minute: 22 * 60, // 22:00
    end_minute: 6 * 60,    // 06:00
    timezone: DEFAULT_TIMEZONE,
  },
  sound_enabled: true,
  vibration_enabled: true,
};

const CHANNEL_ALIASES: Record<string, NotificationPreferenceChannel> = {
  chat: "chat",
  story: "story",
  live_class: "live_class",
  live_classes: "live_class",
  calls: "calls",
  assignments: "assignments",
  academic: "assignments",
  announcements: "announcements",
  attendance: "attendance",
  admin: "admin",
  default: "announcements",
};

export function resolvePreferenceChannel(channel: string): NotificationPreferenceChannel {
  const key = String(channel || "").trim().toLowerCase();
  return CHANNEL_ALIASES[key] || "announcements";
}

export function isValidMinuteOfDay(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 1439
  );
}

export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const tz = value.trim();
  if (!tz || tz.length > 64) return false;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function normalizeNotificationPreferences(
  raw: Record<string, unknown> | null | undefined,
): UserNotificationPreferences {
  if (!raw || typeof raw !== "object") {
    return {
      channels: { ...DEFAULT_NOTIFICATION_PREFERENCES.channels },
      muted_chat_ids: [],
      quiet_hours: { ...DEFAULT_NOTIFICATION_PREFERENCES.quiet_hours },
      sound_enabled: true,
      vibration_enabled: true,
    };
  }

  const rawChannels =
    raw.channels && typeof raw.channels === "object"
      ? (raw.channels as Record<string, unknown>)
      : {};

  const channels: Record<NotificationPreferenceChannel, boolean> = {
    ...DEFAULT_NOTIFICATION_PREFERENCES.channels,
  };
  (Object.keys(channels) as NotificationPreferenceChannel[]).forEach((ch) => {
    if (typeof rawChannels[ch] === "boolean") {
      channels[ch] = rawChannels[ch] as boolean;
    }
  });

  const mutedChatIds = Array.isArray(raw.muted_chat_ids)
    ? raw.muted_chat_ids.filter((v): v is string => typeof v === "string" && v.trim().length > 0).slice(0, 200)
    : [];

  const rawQh =
    raw.quiet_hours && typeof raw.quiet_hours === "object"
      ? (raw.quiet_hours as Record<string, unknown>)
      : {};

  const startMinute = isValidMinuteOfDay(rawQh.start_minute)
    ? rawQh.start_minute
    : DEFAULT_NOTIFICATION_PREFERENCES.quiet_hours.start_minute;
  const endMinute = isValidMinuteOfDay(rawQh.end_minute)
    ? rawQh.end_minute
    : DEFAULT_NOTIFICATION_PREFERENCES.quiet_hours.end_minute;
  const timezone = isValidTimeZone(rawQh.timezone)
    ? rawQh.timezone.trim()
    : DEFAULT_TIMEZONE;

  return {
    channels,
    muted_chat_ids: mutedChatIds,
    quiet_hours: {
      enabled: Boolean(rawQh.enabled),
      start_minute: startMinute,
      end_minute: endMinute,
      timezone,
    },
    sound_enabled: raw.sound_enabled !== false,
    vibration_enabled: raw.vibration_enabled !== false,
  };
}

/**
 * Returns minutes since midnight (0..1439) for `date` in the specified IANA timezone.
 */
export function getLocalMinuteOfDay(date: Date, timeZone: string): number {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIMEZONE;
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: safeTz,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    const parts = formatter.formatToParts(date);
    const hourRaw = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
    const minRaw = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
    const hour = hourRaw === 24 ? 0 : hourRaw;
    return hour * 60 + minRaw;
  } catch {
    return date.getUTCHours() * 60 + date.getUTCMinutes();
  }
}

/**
 * Returns true if `now` falls within the configured quiet window.
 * Equal start and end means no quiet window (prevents accidental 24/7 mute).
 */
export function isWithinQuietHours(quietHours: QuietHoursConfig, now: Date = new Date()): boolean {
  if (!quietHours.enabled) return false;
  const start = quietHours.start_minute;
  const end = quietHours.end_minute;
  if (!isValidMinuteOfDay(start) || !isValidMinuteOfDay(end) || start === end) {
    return false;
  }
  const current = getLocalMinuteOfDay(now, quietHours.timezone);
  return start < end
    ? current >= start && current < end
    : current >= start || current < end;
}

export interface DeliveryCheckOptions {
  chatId?: string;
  bypassQuietHours?: boolean;
  now?: Date;
}

export function shouldDeliverNotificationToUser(
  prefs: UserNotificationPreferences,
  channel: string,
  options: DeliveryCheckOptions = {},
): boolean {
  const resolvedChannel = resolvePreferenceChannel(channel);
  if (prefs.channels[resolvedChannel] === false) {
    return false;
  }
  const chatId = String(options.chatId || "").trim();
  if (chatId && prefs.muted_chat_ids.includes(chatId)) {
    return false;
  }
  const bypassQuiet = Boolean(options.bypassQuietHours) || resolvedChannel === "calls";
  if (!bypassQuiet && isWithinQuietHours(prefs.quiet_hours, options.now || new Date())) {
    return false;
  }
  return true;
}

/**
 * Loads notification preferences for a single user:
 * 1. Canonical path: users/{uid}/preferences/notifications
 * 2. Legacy fallback: user_notification_settings/{uid}
 * 3. Defaults if neither document exists
 */
export async function loadUserNotificationPreferences(
  uid: string,
  firestore = db,
): Promise<UserNotificationPreferences> {
  const safeUid = String(uid || "").trim();
  if (!safeUid) {
    return normalizeNotificationPreferences(null);
  }
  try {
    const canonicalSnap = await firestore
      .collection("users")
      .doc(safeUid)
      .collection("preferences")
      .doc("notifications")
      .get();
    if (canonicalSnap.exists) {
      return normalizeNotificationPreferences(canonicalSnap.data() as Record<string, unknown>);
    }

    const legacySnap = await firestore
      .collection("user_notification_settings")
      .doc(safeUid)
      .get();
    if (legacySnap.exists) {
      return normalizeNotificationPreferences(legacySnap.data() as Record<string, unknown>);
    }
  } catch {
    logger.warn("[notificationPreferences] Preference lookup failed; using defaults.");
  }
  return normalizeNotificationPreferences(null);
}

/**
 * Filters recipient UIDs according to each user's channel opt-out, muted chats, and quiet hours.
 * Bounded concurrency (25) keeps Firestore reads fast without exhausting connections.
 * Never drops recipients due to a transient read error (fails open to default enabled prefs).
 */
export async function filterEligibleRecipients(
  recipientUids: string[],
  channel: string,
  options: DeliveryCheckOptions = {},
  firestore = db,
): Promise<string[]> {
  const uniqueUids = Array.from(new Set(recipientUids.map((u) => String(u || "").trim()).filter(Boolean)));
  if (uniqueUids.length === 0) return [];

  const eligible: string[] = [];
  const CHUNK_SIZE = 25;
  for (let i = 0; i < uniqueUids.length; i += CHUNK_SIZE) {
    const chunk = uniqueUids.slice(i, i + CHUNK_SIZE);
    const decisions = await Promise.all(
      chunk.map(async (uid) => {
        const prefs = await loadUserNotificationPreferences(uid, firestore);
        return shouldDeliverNotificationToUser(prefs, channel, options) ? uid : null;
      }),
    );
    decisions.forEach((uid) => {
      if (uid) eligible.push(uid);
    });
  }

  const suppressed = uniqueUids.length - eligible.length;
  if (suppressed > 0) {
    logger.info(
      `[notificationPreferences] Filtered push recipients (channel=${resolvePreferenceChannel(channel)}, eligible=${eligible.length}, suppressed=${suppressed})`,
    );
  }

  return eligible;
}
