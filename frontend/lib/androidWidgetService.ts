import {
  calculatePrayerTimes,
  formatClock,
  getHijriDate,
  getPrayerWindow,
  resolvePrayerCalculationSettings,
} from './prayerTimes';
import type { PrayerSettings } from './prayerStorage';
import {
  pushPrayerWidgetSnapshot,
  type SuffahWidgetSnapshot,
} from '../modules/suffah-widgets';

export function buildPrayerWidgetSnapshot(
  settings: PrayerSettings,
  now: Date = new Date(),
): SuffahWidgetSnapshot {
  const calc = resolvePrayerCalculationSettings(settings);
  const tz = calc.timeZone;
  const times = calculatePrayerTimes(
    now,
    settings.latitude,
    settings.longitude,
    calc,
    settings.altitude,
  );
  const window = getPrayerWindow(
    times,
    now,
    settings.latitude,
    settings.longitude,
    calc,
    settings.altitude,
  );
  const get = (name: string) => {
    const p = times.find((item) => item.name === name);
    return p ? formatClock(p.time, tz) : '--:--';
  };
  const maghribTime = times.find((item) => item.name === 'Maghrib')?.time;
  const nextRawName = window.next?.name || 'Fajr';
  return {
    city: settings.city === 'Location unavailable' ? 'SUFFAH' : settings.city,
    hijriDate: getHijriDate(now, maghribTime) || 'SUFFAH Prayer Times',
    nextPrayerName: nextRawName === 'Zuhr' ? 'Dhuhr' : nextRawName,
    nextPrayerTime: window.next ? formatClock(window.next.time, tz) : '--:--',
    fajr: get('Fajr'),
    dhuhr: get('Zuhr'),
    asr: get('Asr'),
    maghrib: get('Maghrib'),
    isha: get('Isha'),
    updatedAt: now.toISOString(),
  };
}

export async function syncAndroidPrayerWidgets(
  settings: PrayerSettings,
  now: Date = new Date(),
): Promise<boolean> {
  try {
    const snapshot = buildPrayerWidgetSnapshot(settings, now);
    return await pushPrayerWidgetSnapshot(snapshot);
  } catch {
    return false;
  }
}
