import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  calculatePrayerTimes,
  formatClock,
  type PrayerCalculationSettings,
} from './prayerTimes';
import { getHijriDateParts } from './islamicCalendarService';

// ─────────────────────────────────────────────────────────────────────────────
// SUFFAH — Ramadan & Fasting Hub Storage & Schedule Service
// Reuses existing PrayerTimes & Hijri calendar engines (zero duplication).
// ─────────────────────────────────────────────────────────────────────────────

export const RAMADAN_TRACKER_KEY = '@msdl_ramadan_tracker_v1';

export type FastingDayStatus = 'pending' | 'fasted' | 'missed' | 'excused';

export interface RamadanTrackerState {
  hijriYear: number;
  dayStatuses: Record<number, FastingDayStatus>; // day 1..30
  taraweehDays: number[]; // completed day numbers 1..30
  qazaFastsPending: number;
  dailyQuranPagesTarget: number;
  quranPagesReadToday: number;
  quranPagesDateKey: string;
  charityTotal: number;
  updatedAt: number;
}

export interface RamadanDaySchedule {
  dayNumber: number;
  date: Date;
  dateLabel: string;
  sehriEnd: string;
  iftarTime: string;
  fastDurationLabel: string;
}

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function createDefaultRamadanState(hijriYear?: number): RamadanTrackerState {
  const yr = hijriYear ?? getHijriDateParts(new Date()).year;
  return {
    hijriYear: yr,
    dayStatuses: {},
    taraweehDays: [],
    qazaFastsPending: 0,
    dailyQuranPagesTarget: 20, // ~1 Juz/day standard target
    quranPagesReadToday: 0,
    quranPagesDateKey: todayKey(),
    charityTotal: 0,
    updatedAt: Date.now(),
  };
}

export async function loadRamadanTrackerState(): Promise<RamadanTrackerState> {
  try {
    const raw = await AsyncStorage.getItem(RAMADAN_TRACKER_KEY);
    if (!raw) return createDefaultRamadanState();
    const parsed = JSON.parse(raw);
    const currentDateKey = todayKey();
    const sameDay = parsed?.quranPagesDateKey === currentDateKey;
    return {
      ...createDefaultRamadanState(parsed?.hijriYear),
      ...parsed,
      dayStatuses: parsed?.dayStatuses && typeof parsed.dayStatuses === 'object' ? parsed.dayStatuses : {},
      taraweehDays: Array.isArray(parsed?.taraweehDays) ? parsed.taraweehDays : [],
      qazaFastsPending: Math.max(0, Number(parsed?.qazaFastsPending || 0)),
      dailyQuranPagesTarget: Math.max(1, Math.min(604, Number(parsed?.dailyQuranPagesTarget || 20))),
      quranPagesReadToday: sameDay ? Math.max(0, Number(parsed?.quranPagesReadToday || 0)) : 0,
      quranPagesDateKey: currentDateKey,
      charityTotal: Math.max(0, Number(parsed?.charityTotal || 0)),
    };
  } catch {
    return createDefaultRamadanState();
  }
}

export async function saveRamadanTrackerState(state: RamadanTrackerState): Promise<void> {
  try {
    await AsyncStorage.setItem(
      RAMADAN_TRACKER_KEY,
      JSON.stringify({ ...state, updatedAt: Date.now() }),
    );
  } catch (e) {
    console.warn('saveRamadanTrackerState error:', e);
  }
}

export function cycleFastingDayStatus(current: FastingDayStatus = 'pending'): FastingDayStatus {
  const order: FastingDayStatus[] = ['pending', 'fasted', 'missed', 'excused'];
  const idx = order.indexOf(current);
  return order[(idx + 1) % order.length];
}

export function summarizeRamadanProgress(state: RamadanTrackerState): {
  fasted: number;
  missed: number;
  excused: number;
  taraweeh: number;
  quranPercent: number;
} {
  let fasted = 0;
  let missed = 0;
  let excused = 0;
  for (let d = 1; d <= 30; d++) {
    const st = state.dayStatuses[d] || 'pending';
    if (st === 'fasted') fasted++;
    else if (st === 'missed') missed++;
    else if (st === 'excused') excused++;
  }
  const quranPercent = Math.min(
    100,
    Math.round((state.quranPagesReadToday / Math.max(1, state.dailyQuranPagesTarget)) * 100),
  );
  return {
    fasted,
    missed,
    excused,
    taraweeh: new Set(state.taraweehDays).size,
    quranPercent,
  };
}

export function getNextFastingCountdown(
  now: Date,
  latitude: number,
  longitude: number,
  calcSettings: PrayerCalculationSettings,
  altitude?: number,
): {
  mode: 'sehri' | 'iftar';
  targetTime: Date;
  targetLabel: string;
  remainingMs: number;
  sehriLabel: string;
  iftarLabel: string;
} {
  const tz = calcSettings.timeZone;
  const todayTimes = calculatePrayerTimes(now, latitude, longitude, calcSettings, altitude);
  const fajrToday = todayTimes.find((p) => p.name === 'Fajr')?.time || now;
  const maghribToday = todayTimes.find((p) => p.name === 'Maghrib')?.time || now;

  if (now.getTime() < fajrToday.getTime()) {
    return {
      mode: 'sehri',
      targetTime: fajrToday,
      targetLabel: 'Sehri Ends (Fajr)',
      remainingMs: Math.max(0, fajrToday.getTime() - now.getTime()),
      sehriLabel: formatClock(fajrToday, tz),
      iftarLabel: formatClock(maghribToday, tz),
    };
  }
  if (now.getTime() < maghribToday.getTime()) {
    return {
      mode: 'iftar',
      targetTime: maghribToday,
      targetLabel: 'Iftar (Maghrib)',
      remainingMs: Math.max(0, maghribToday.getTime() - now.getTime()),
      sehriLabel: formatClock(fajrToday, tz),
      iftarLabel: formatClock(maghribToday, tz),
    };
  }
  const tomorrow = new Date(now.getTime() + 86400000);
  const tmrTimes = calculatePrayerTimes(tomorrow, latitude, longitude, calcSettings, altitude);
  const fajrTmr = tmrTimes.find((p) => p.name === 'Fajr')?.time || tomorrow;
  const maghribTmr = tmrTimes.find((p) => p.name === 'Maghrib')?.time || tomorrow;
  return {
    mode: 'sehri',
    targetTime: fajrTmr,
    targetLabel: 'Next Sehri Ends (Fajr)',
    remainingMs: Math.max(0, fajrTmr.getTime() - now.getTime()),
    sehriLabel: formatClock(fajrTmr, tz),
    iftarLabel: formatClock(maghribTmr, tz),
  };
}

export function buildThirtyDayFastingSchedule(
  startDate: Date,
  latitude: number,
  longitude: number,
  calcSettings: PrayerCalculationSettings,
  altitude?: number,
): RamadanDaySchedule[] {
  const tz = calcSettings.timeZone;
  const rows: RamadanDaySchedule[] = [];
  for (let i = 0; i < 30; i++) {
    const dt = new Date(startDate.getTime() + i * 86400000);
    const times = calculatePrayerTimes(dt, latitude, longitude, calcSettings, altitude);
    const fajr = times.find((p) => p.name === 'Fajr')?.time;
    const maghrib = times.find((p) => p.name === 'Maghrib')?.time;
    const durMin = fajr && maghrib ? Math.max(0, Math.round((maghrib.getTime() - fajr.getTime()) / 60000)) : 0;
    const h = Math.floor(durMin / 60);
    const m = durMin % 60;
    rows.push({
      dayNumber: i + 1,
      date: dt,
      dateLabel: dt.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        ...(tz ? { timeZone: tz } : {}),
      }),
      sehriEnd: fajr ? formatClock(fajr, tz) : '--:--',
      iftarTime: maghrib ? formatClock(maghrib, tz) : '--:--',
      fastDurationLabel: durMin > 0 ? `${h}h ${m}m` : '--',
    });
  }
  return rows;
}
