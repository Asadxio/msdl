import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

export const LIVE_PRAYER_TIMER_STORAGE_KEY = '@suffah_live_prayer_timer_v1';
export const LIVE_PRAYER_TIMER_CHANNEL_ID = 'live_prayer_countdown';
export const LIVE_PRAYER_ONGOING_NOTIF_ID = 'mslb_live_prayer_ongoing';
export const LIVE_PRAYER_COMPLETE_NOTIF_ID = 'mslb_live_prayer_complete';

export type LiveTimerStatus = 'idle' | 'running' | 'paused';

export interface LivePrayerTimerState {
  status: LiveTimerStatus;
  label: string;
  endTimestampMs: number | null;
  pausedRemainingMs: number | null;
  startedAtMs: number | null;
}

export const INITIAL_LIVE_TIMER_STATE: LivePrayerTimerState = {
  status: 'idle',
  label: '',
  endTimestampMs: null,
  pausedRemainingMs: null,
  startedAtMs: null,
};

export type TimerStartResult =
  | { ok: true; state: LivePrayerTimerState }
  | { ok: false; reason: 'permission_denied' | 'invalid_target' | 'unsupported'; state: LivePrayerTimerState };

/**
 * Pure timestamp-based remaining duration calculation.
 * Ensures countdown remains accurate across backgrounding, suspension, and relaunch.
 */
export function computeRemainingMs(state: LivePrayerTimerState, nowMs: number = Date.now()): number {
  if (state.status === 'running' && typeof state.endTimestampMs === 'number') {
    return Math.max(0, state.endTimestampMs - nowMs);
  }
  if (state.status === 'paused' && typeof state.pausedRemainingMs === 'number') {
    return Math.max(0, state.pausedRemainingMs);
  }
  return 0;
}

export function formatCountdownHms(remainingMs: number): string {
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

async function persistTimerState(state: LivePrayerTimerState): Promise<void> {
  try {
    await AsyncStorage.setItem(LIVE_PRAYER_TIMER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors gracefully
  }
}

export async function loadLivePrayerTimerState(nowMs: number = Date.now()): Promise<LivePrayerTimerState> {
  try {
    const raw = await AsyncStorage.getItem(LIVE_PRAYER_TIMER_STORAGE_KEY);
    if (!raw) return INITIAL_LIVE_TIMER_STATE;
    const parsed = JSON.parse(raw) as LivePrayerTimerState;
    if (
      parsed.status === 'running' &&
      (typeof parsed.endTimestampMs !== 'number' || parsed.endTimestampMs <= nowMs)
    ) {
      await persistTimerState(INITIAL_LIVE_TIMER_STATE);
      await clearPlatformOngoingNotifications();
      return INITIAL_LIVE_TIMER_STATE;
    }
    return parsed;
  } catch {
    return INITIAL_LIVE_TIMER_STATE;
  }
}

function getNotificationsModule(): any | null {
  if (Platform.OS === 'web') return null;
  try {
    return require('expo-notifications');
  } catch {
    return null;
  }
}

async function ensureTimerChannel(Notifications: any): Promise<void> {
  if (Platform.OS !== 'android' || !Notifications?.setNotificationChannelAsync) return;
  try {
    await Notifications.setNotificationChannelAsync(LIVE_PRAYER_TIMER_CHANNEL_ID, {
      name: 'Live Prayer Countdown',
      description: 'Ongoing lock-screen and status-bar countdown to the next prayer',
      importance: Notifications.AndroidImportance?.LOW ?? 2,
      sound: null,
      enableVibrate: false,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility?.PUBLIC ?? 1,
    });
  } catch {
    // Graceful no-op on unsupported platform environments
  }
}

async function ensureNotificationConsent(Notifications: any): Promise<boolean> {
  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing?.granted || existing?.status === 'granted') {
      return true;
    }
    const requested = await Notifications.requestPermissionsAsync();
    return Boolean(requested?.granted || requested?.status === 'granted');
  } catch {
    return false;
  }
}

async function clearPlatformOngoingNotifications(): Promise<void> {
  const Notifications = getNotificationsModule();
  if (!Notifications) return;
  try {
    if (Notifications.dismissNotificationAsync) {
      await Notifications.dismissNotificationAsync(LIVE_PRAYER_ONGOING_NOTIF_ID).catch(() => {});
    }
    if (Notifications.cancelScheduledNotificationAsync) {
      await Notifications.cancelScheduledNotificationAsync(LIVE_PRAYER_ONGOING_NOTIF_ID).catch(() => {});
      await Notifications.cancelScheduledNotificationAsync(LIVE_PRAYER_COMPLETE_NOTIF_ID).catch(() => {});
    }
  } catch {
    // Graceful fallback
  }
}

async function presentOngoingSurface(state: LivePrayerTimerState, nowMs: number = Date.now()): Promise<void> {
  const Notifications = getNotificationsModule();
  if (!Notifications?.scheduleNotificationAsync) return;
  await ensureTimerChannel(Notifications);

  const remainingMs = computeRemainingMs(state, nowMs);
  const formatted = formatCountdownHms(remainingMs);
  const endTimeLabel = state.endTimestampMs
    ? new Date(state.endTimestampMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '';

  const content: Record<string, any> = {
    title: state.status === 'paused' ? `${state.label} Countdown Paused` : `Next Prayer: ${state.label}`,
    body:
      state.status === 'paused'
        ? `${formatted} remaining (paused)`
        : `${formatted} left${endTimeLabel ? ` · At ${endTimeLabel}` : ''}`,
    sticky: state.status === 'running',
    autoDismiss: false,
    data: { type: 'live_prayer_timer', label: state.label },
  };

  if (Platform.OS === 'android') {
    content.channelId = LIVE_PRAYER_TIMER_CHANNEL_ID;
    if (state.status === 'running' && state.endTimestampMs) {
      content.usesChronometer = true;
      content.chronometerCountDown = true;
      content.when = state.endTimestampMs;
    }
  }

  try {
    await Notifications.scheduleNotificationAsync({
      identifier: LIVE_PRAYER_ONGOING_NOTIF_ID,
      content,
      trigger: null,
    });

    if (Notifications.cancelScheduledNotificationAsync) {
      await Notifications.cancelScheduledNotificationAsync(LIVE_PRAYER_COMPLETE_NOTIF_ID).catch(() => {});
    }

    if (state.status === 'running' && state.endTimestampMs && state.endTimestampMs > nowMs + 1000) {
      await Notifications.scheduleNotificationAsync({
        identifier: LIVE_PRAYER_COMPLETE_NOTIF_ID,
        content: {
          title: `${state.label} Time Reached`,
          body: `It is now time for ${state.label}.`,
          sound: 'default',
          data: { type: 'live_prayer_timer_complete', label: state.label },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes?.DATE ?? 'date',
          date: new Date(state.endTimestampMs),
          ...(Platform.OS === 'android' ? { channelId: LIVE_PRAYER_TIMER_CHANNEL_ID } : {}),
        },
      });
    }
  } catch {
    // Handle unsupported notification trigger payloads gracefully
  }
}

export async function startLivePrayerTimer(
  label: string,
  endTimestampMs: number,
  nowMs: number = Date.now()
): Promise<TimerStartResult> {
  if (!Number.isFinite(endTimestampMs) || endTimestampMs <= nowMs) {
    return { ok: false, reason: 'invalid_target', state: INITIAL_LIVE_TIMER_STATE };
  }

  const Notifications = getNotificationsModule();
  if (!Notifications) {
    const localState: LivePrayerTimerState = {
      status: 'running',
      label,
      endTimestampMs,
      pausedRemainingMs: null,
      startedAtMs: nowMs,
    };
    await persistTimerState(localState);
    return { ok: true, state: localState };
  }

  const granted = await ensureNotificationConsent(Notifications);
  if (!granted) {
    return { ok: false, reason: 'permission_denied', state: INITIAL_LIVE_TIMER_STATE };
  }

  const nextState: LivePrayerTimerState = {
    status: 'running',
    label,
    endTimestampMs,
    pausedRemainingMs: null,
    startedAtMs: nowMs,
  };
  await persistTimerState(nextState);
  await presentOngoingSurface(nextState, nowMs);
  return { ok: true, state: nextState };
}

export async function pauseLivePrayerTimer(nowMs: number = Date.now()): Promise<LivePrayerTimerState> {
  const current = await loadLivePrayerTimerState(nowMs);
  if (current.status !== 'running') return current;
  const remaining = computeRemainingMs(current, nowMs);
  if (remaining <= 0) {
    await stopLivePrayerTimer();
    return INITIAL_LIVE_TIMER_STATE;
  }
  const pausedState: LivePrayerTimerState = {
    ...current,
    status: 'paused',
    endTimestampMs: null,
    pausedRemainingMs: remaining,
  };
  await persistTimerState(pausedState);
  await presentOngoingSurface(pausedState, nowMs);
  return pausedState;
}

export async function resumeLivePrayerTimer(nowMs: number = Date.now()): Promise<LivePrayerTimerState> {
  const current = await loadLivePrayerTimerState(nowMs);
  if (current.status !== 'paused' || typeof current.pausedRemainingMs !== 'number' || current.pausedRemainingMs <= 0) {
    return current;
  }
  const resumedState: LivePrayerTimerState = {
    ...current,
    status: 'running',
    endTimestampMs: nowMs + current.pausedRemainingMs,
    pausedRemainingMs: null,
  };
  await persistTimerState(resumedState);
  await presentOngoingSurface(resumedState, nowMs);
  return resumedState;
}

export async function stopLivePrayerTimer(): Promise<LivePrayerTimerState> {
  await persistTimerState(INITIAL_LIVE_TIMER_STATE);
  await clearPlatformOngoingNotifications();
  return INITIAL_LIVE_TIMER_STATE;
}
