import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import {
  calculatePrayerTimes,
  formatClock,
  getDatePartsInTimeZone,
  resolvePrayerCalculationSettings,
} from './prayerTimes';
import { loadPrayerSettings, type PrayerSettings } from './prayerStorage';
import { getAzaanPreferences } from './azaanAudioService';
import type { AzaanPreference } from '@/types/islamic';

export const PRAYER_ALARMS_CONFIG_KEY = '@msdl_prayer_alarms_config';
export const PRAYER_ALARM_CHANNEL_ID = 'prayer_alarms';
export const PRAYER_ALARM_SILENT_CHANNEL_ID = 'prayer_alarms_silent';
export const PRAYER_ALARM_BUFFER_DAYS = 7;

export interface SchedulePrayerAlarmsOptions {
  /** When false (e.g. cold-start refresh), skips OS permission prompt if not yet granted. */
  requestPermissionIfMissing?: boolean;
  customAzaanPrefs?: AzaanPreference;
}

export interface PrayerAlarmsConfig {
  enabled: boolean;
  fajr: boolean;
  zuhr: boolean;
  asr: boolean;
  maghrib: boolean;
  isha: boolean;
  tahajjud?: boolean;
  reminderMinutesBefore: number; // 0 for exact time, or 10, 15 min before
}

export const DEFAULT_PRAYER_ALARMS_CONFIG: PrayerAlarmsConfig = {
  enabled: true,
  fajr: true,
  zuhr: true,
  asr: true,
  maghrib: true,
  isha: true,
  tahajjud: true,
  reminderMinutesBefore: 0,
};

const PRAYER_URDU_MAP: Record<string, { urduName: string; emoji: string }> = {
  Fajr: { urduName: 'فجر', emoji: '🌅' },
  Zuhr: { urduName: 'ظہر', emoji: '☀️' },
  Asr: { urduName: 'عصر', emoji: '🌤️' },
  Maghrib: { urduName: 'مغرب', emoji: '🌇' },
  Isha: { urduName: 'عشاء', emoji: '🌙' },
  Tahajjud: { urduName: 'تہجد / قیام اللیل', emoji: '🌌' },
};

export async function loadPrayerAlarmsConfig(): Promise<PrayerAlarmsConfig> {
  try {
    const raw = await AsyncStorage.getItem(PRAYER_ALARMS_CONFIG_KEY);
    if (raw) {
      return { ...DEFAULT_PRAYER_ALARMS_CONFIG, ...JSON.parse(raw) };
    }
  } catch (err) {
    console.warn('[PrayerAlarmService] Failed to load config:', err);
  }
  return DEFAULT_PRAYER_ALARMS_CONFIG;
}

export async function savePrayerAlarmsConfig(config: PrayerAlarmsConfig): Promise<void> {
  try {
    await AsyncStorage.setItem(PRAYER_ALARMS_CONFIG_KEY, JSON.stringify(config));
  } catch (err) {
    console.warn('[PrayerAlarmService] Failed to save config:', err);
  }
}

async function ensurePrayerAlarmChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    const Notifications = require('expo-notifications');
    await Notifications.setNotificationChannelAsync(PRAYER_ALARM_CHANNEL_ID, {
      name: 'Namaz & Azan Alarms (نماز الارم)',
      description: 'Offline device-level prayer time alerts and notifications',
      importance: Notifications.AndroidImportance.MAX,
      sound: 'default',
      vibrationPattern: [0, 400, 250, 400],
      lightColor: '#0FA958',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      bypassDnd: false,
    });
    await Notifications.setNotificationChannelAsync(PRAYER_ALARM_SILENT_CHANNEL_ID, {
      name: 'Silent Prayer Reminders',
      description: 'Quiet visual reminders for prayers set to Silent in Azaan Audio preferences',
      importance: Notifications.AndroidImportance.LOW,
      sound: null,
      enableVibrate: false,
      lightColor: '#0FA958',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      bypassDnd: false,
    });
  } catch (err) {
    console.warn('[PrayerAlarmService] Error creating alarm channel:', err);
  }
}

/**
 * Cancel all currently scheduled prayer alarms
 */
export async function cancelAllPrayerAlarms(): Promise<void> {
  try {
    const Notifications = require('expo-notifications');
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const notif of scheduled) {
      const id = notif.identifier;
      if (id && id.startsWith('msdl_prayer_alarm_')) {
        await Notifications.cancelScheduledNotificationAsync(id);
      }
    }
    console.log('[PrayerAlarmService] Cancelled all existing prayer alarms.');
  } catch (err) {
    console.warn('[PrayerAlarmService] Failed to cancel alarms:', err);
  }
}

/**
 * Schedules offline local notifications on the device for the next 7 days
 * (42 max alerts, safely within OS pending-notification limits alongside daily reminders).
 * Works completely OFFLINE without any active internet connection.
 */
export async function scheduleOfflinePrayerAlarms(
  customSettings?: PrayerSettings,
  customConfig?: PrayerAlarmsConfig,
  options?: SchedulePrayerAlarmsOptions
): Promise<number> {
  try {
    const Notifications = require('expo-notifications');
    const config = customConfig || (await loadPrayerAlarmsConfig());
    const azaanPrefs = options?.customAzaanPrefs || (await getAzaanPreferences());

    if (!config.enabled || azaanPrefs?.enabled === false) {
      await cancelAllPrayerAlarms();
      return 0;
    }

    const requestPermissionIfMissing = options?.requestPermissionIfMissing !== false;
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted' && requestPermissionIfMissing) {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') {
      console.warn('[PrayerAlarmService] Notification permissions not granted.');
      return 0;
    }

    await ensurePrayerAlarmChannel();
    await cancelAllPrayerAlarms();

    const settings = customSettings || (await loadPrayerSettings());
    const calcSettings = resolvePrayerCalculationSettings(settings);
    const activeTimeZone = calcSettings.timeZone;

    const now = new Date();
    const { year: startY, month: startM, day: startD } = getDatePartsInTimeZone(now, activeTimeZone);
    const effectivePreMinutes =
      config.reminderMinutesBefore > 0
        ? config.reminderMinutesBefore
        : azaanPrefs?.preAzaanReminder
        ? 10
        : 0;
    let scheduledCount = 0;

    // Schedule for 7 days (safe buffer against OS notification limits)
    for (let dayOffset = 0; dayOffset < PRAYER_ALARM_BUFFER_DAYS; dayOffset++) {
      const targetDate = activeTimeZone
        ? new Date(Date.UTC(startY, startM - 1, startD + dayOffset, 12, 0, 0))
        : new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset);
      const times = calculatePrayerTimes(
        targetDate,
        settings.latitude,
        settings.longitude,
        calcSettings,
        settings.altitude
      );

      const fardPrayers = times.filter((p) => p.kind === 'fard');
      const tahajjudPrayer = times.find((p) => p.name === 'Tahajjud');
      const prayersToSchedule = [...fardPrayers];
      if (tahajjudPrayer && config.tahajjud !== false) {
        prayersToSchedule.push(tahajjudPrayer);
      }

      for (const prayer of prayersToSchedule) {
        const prayerKey = prayer.name.toLowerCase() as keyof Omit<PrayerAlarmsConfig, 'enabled' | 'reminderMinutesBefore'>;
        if (config[prayerKey] === false) {
          continue;
        }
        const azaanNotifKey = (prayerKey === 'zuhr' ? 'dhuhr' : prayerKey) as keyof NonNullable<AzaanPreference['prayerNotifications']>;
        const soundMode =
          prayerKey === 'tahajjud'
            ? 'beep'
            : azaanPrefs?.prayerNotifications?.[azaanNotifKey] || 'full_azaan';
        const isSilent = soundMode === 'silent';
        const channelId = isSilent ? PRAYER_ALARM_SILENT_CHANNEL_ID : PRAYER_ALARM_CHANNEL_ID;

        const prayerTime = new Date(prayer.time);
        const triggerTime = new Date(
          prayerTime.getTime() - effectivePreMinutes * 60 * 1000
        );

        // Only schedule if in future
        if (triggerTime.getTime() <= now.getTime() + 5000) {
          continue;
        }

        const prayerMeta = PRAYER_URDU_MAP[prayer.name] || { urduName: prayer.name, emoji: '🕌' };
        const timeFormatted = formatClock(prayerTime, activeTimeZone);

        const identifier = `msdl_prayer_alarm_${prayer.name}_${triggerTime.getTime()}`;

        const title = `${prayerMeta.emoji} وقتِ صلاۃ: ${prayerMeta.urduName} (${prayer.name})`;
        const body = effectivePreMinutes > 0
          ? `${prayerMeta.urduName} کا وقت ${effectivePreMinutes} منٹ میں شروع ہونے والا ہے (${timeFormatted})۔ وضو و نماز کی تیاری کریں۔`
          : `${prayerMeta.urduName} کا وقت شروع ہو چکا ہے (${timeFormatted})۔ نماز قائم کریں اور قربِ الٰہی حاصل کریں۔`;

        await Notifications.scheduleNotificationAsync({
          identifier,
          content: {
            title,
            body,
            // Custom bundled Azaan audio awaits licensed res/raw assets; never use unverified remote audio for OS alarms.
            sound: isSilent ? false : 'default',
            priority: isSilent
              ? Notifications.AndroidNotificationPriority.LOW
              : Notifications.AndroidNotificationPriority.MAX,
            categoryIdentifier: 'prayer_alarm',
            data: {
              type: 'prayer_alarm',
              prayer: prayer.name,
              time: prayerTime.toISOString(),
              channelId,
              soundMode,
            },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: triggerTime,
            channelId,
          },
        });

        scheduledCount++;
      }
    }

    console.log(`[PrayerAlarmService] Successfully scheduled ${scheduledCount} offline prayer alarms.`);
    return scheduledCount;
  } catch (err) {
    console.warn('[PrayerAlarmService] Failed to schedule offline prayer alarms:', err);
    return 0;
  }
}
