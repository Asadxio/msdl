const mockMemStore = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (k: string) => mockMemStore.get(k) ?? null),
  setItem: jest.fn(async (k: string, v: string) => {
    mockMemStore.set(k, v);
  }),
  removeItem: jest.fn(async (k: string) => {
    mockMemStore.delete(k);
  }),
  getAllKeys: jest.fn(async () => Array.from(mockMemStore.keys())),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: { version: '1.0.36', runtimeVersion: '1.0.36' },
  },
}));

import {
  PRAYER_METHODS,
  calculatePrayerTimes,
  clampPrayerAdjustments,
  getWeeklyPrayerTimes,
  resolveJamaatTime,
  resolvePrayerCalculationSettings,
} from './prayerTimes';
import {
  DEFAULT_JAMAAT_CONFIG,
  DEFAULT_PRAYER_SETTINGS,
  MAX_SAVED_LOCATIONS,
  buildSavedLocationSettings,
  loadSavedLocations,
  removeSavedLocation,
  saveLocationEntry,
} from './prayerStorage';
import {
  createLatestRequestGuard,
  deleteQuranNote,
  loadNotesForSurah,
  resolveNextAyatPlayback,
  saveQuranNote,
} from './quranStorage';
import {
  SAFAR_THRESHOLD_KM_HANAFI,
  calculateHaversineDistanceKm,
  isEligibleForQasrDistance,
  loadTravelModeState,
  saveTravelModeState,
} from './travelQasrService';
import {
  buildThirtyDayFastingSchedule,
  createDefaultRamadanState,
  cycleFastingDayStatus,
  getNextFastingCountdown,
  loadRamadanTrackerState,
  saveRamadanTrackerState,
  summarizeRamadanProgress,
} from './ramadanService';
import {
  LUNAR_YEAR_DAYS,
  addZakatHistorySnapshot,
  computeHawlStatus,
  loadHawlRecord,
  loadZakatHistory,
  saveHawlRecord,
} from './zakatService';
import fs from 'fs';
import path from 'path';
import { buildPrayerWidgetSnapshot } from './androidWidgetService';
import { isPublicUtilityPath } from './navigationGuard';
import { getLocalDateKey, flushTasbeehStats, queueTasbeehTap } from './tasbeehStorage';
import { getReleaseDiagnostics } from './releaseDiagnostics';

beforeEach(() => {
  mockMemStore.clear();
});

describe('G1-01 Quran Reader stale-request race guard', () => {
  it('ignores out-of-order Surah 2 response after rapid switch to Surah 1', async () => {
    const guard = createLatestRequestGuard();
    const applied: string[] = [];

    let resolveSurah2!: (v: string) => void;
    let resolveSurah1!: (v: string) => void;

    const load = (p: Promise<string>) => {
      const id = guard.next();
      return p.then((data) => {
        if (!guard.isCurrent(id)) return;
        applied.push(data);
      });
    };

    const req2 = load(new Promise<string>((r) => { resolveSurah2 = r; }));
    const req1 = load(new Promise<string>((r) => { resolveSurah1 = r; }));

    resolveSurah1('Al-Fatihah (1)');
    await req1;
    resolveSurah2('Al-Baqarah (2)');
    await req2;

    expect(applied).toEqual(['Al-Fatihah (1)']);
  });

  it('rejects in-flight responses after dispose/unmount', async () => {
    const guard = createLatestRequestGuard();
    const id = guard.next();
    expect(guard.isCurrent(id)).toBe(true);
    guard.dispose();
    expect(guard.isCurrent(id)).toBe(false);
  });
});

describe('Prayer Enhancements (Weekly, Saved Locations, Adjustments, Jamaat, High-Lat)', () => {
  it('generates a 7-day weekly timetable in the city timezone', () => {
    const calc = resolvePrayerCalculationSettings({
      method: 'ummAlQura',
      country: 'Saudi Arabia',
      timeZone: 'Asia/Riyadh',
    });
    const rows = getWeeklyPrayerTimes(
      new Date('2026-12-22T12:00:00Z'),
      21.4225,
      39.8262,
      calc,
    );
    expect(rows).toHaveLength(7);
    expect(rows[0].dayName).toBeTruthy();
    expect(rows[0].fajr).toMatch(/^05:\d{2}$/);
    expect(rows[6].dateStr).not.toBe(rows[0].dateStr);
  });

  it('persists, deduplicates, caps at 10, switches, and removes saved locations', async () => {
    for (let i = 0; i < 12; i++) {
      await saveLocationEntry({
        label: `City ${i}`,
        city: `City ${i}`,
        state: 'State',
        country: 'India',
        latitude: 18 + i * 0.1,
        longitude: 73 + i * 0.1,
        timeZone: 'Asia/Kolkata',
      });
    }
    const list = await loadSavedLocations();
    expect(list).toHaveLength(MAX_SAVED_LOCATIONS);
    expect(list[0].city).toBe('City 11');

    const switched = buildSavedLocationSettings(DEFAULT_PRAYER_SETTINGS, list[0]);
    expect(switched.city).toBe('City 11');
    expect(switched.timeZone).toBe('Asia/Kolkata');

    const afterRemove = await removeSavedLocation(list[0].id);
    expect(afterRemove).toHaveLength(MAX_SAVED_LOCATIONS - 1);
  });

  it('clamps and applies manual prayer time adjustments accurately', () => {
    const clamped = clampPrayerAdjustments({ fajr: 99, maghrib: -50, asr: 4 });
    expect(clamped.fajr).toBe(30);
    expect(clamped.maghrib).toBe(-30);
    expect(clamped.asr).toBe(4);

    const date = new Date('2026-12-22T12:00:00Z');
    const base = calculatePrayerTimes(date, 19.24, 73.13, {
      ...PRAYER_METHODS.karachi,
      timeZone: 'Asia/Kolkata',
    });
    const adjusted = calculatePrayerTimes(date, 19.24, 73.13, {
      ...PRAYER_METHODS.karachi,
      timeZone: 'Asia/Kolkata',
      adjustments: { fajr: 5, maghrib: -2 },
    });
    const baseFajr = base.find((p) => p.name === 'Fajr')!.time.getTime();
    const adjFajr = adjusted.find((p) => p.name === 'Fajr')!.time.getTime();
    const baseMag = base.find((p) => p.name === 'Maghrib')!.time.getTime();
    const adjMag = adjusted.find((p) => p.name === 'Maghrib')!.time.getTime();
    expect(Math.round((adjFajr - baseFajr) / 60000)).toBe(5);
    expect(Math.round((adjMag - baseMag) / 60000)).toBe(-2);
  });

  it('computes Jamaat offset and Friday Jumuah fixed time', () => {
    const friday = new Date('2026-12-25T07:00:00Z');
    const azan = new Date('2026-12-25T07:00:00Z');
    const cfg = { ...DEFAULT_JAMAAT_CONFIG, enabled: true, jumuahFixedTime: '13:30' };
    const fajrJ = resolveJamaatTime('Fajr', azan, cfg, 'Asia/Kolkata', friday);
    expect(fajrJ).not.toBeNull();
    expect(Math.round((fajrJ!.time.getTime() - azan.getTime()) / 60000)).toBe(20);

    const jumuah = resolveJamaatTime('Zuhr', azan, cfg, 'Asia/Kolkata', friday);
    expect(jumuah?.isJumuah).toBe(true);
    expect(jumuah?.label.toLowerCase()).toContain('1:30');
  });

  it('handles high-latitude summer solstice (Stockholm 59.33°N) with sane Fajr/Isha', () => {
    const solstice = new Date('2026-06-21T12:00:00Z');
    const mid = calculatePrayerTimes(solstice, 59.3293, 18.0686, {
      ...PRAYER_METHODS.muslimWorldLeague,
      timeZone: 'Europe/Stockholm',
      highLatitudeRule: 'middleOfNight',
    });
    const oneSeventh = calculatePrayerTimes(solstice, 59.3293, 18.0686, {
      ...PRAYER_METHODS.muslimWorldLeague,
      timeZone: 'Europe/Stockholm',
      highLatitudeRule: 'oneSeventh',
    });
    const angleBased = calculatePrayerTimes(solstice, 59.3293, 18.0686, {
      ...PRAYER_METHODS.muslimWorldLeague,
      timeZone: 'Europe/Stockholm',
      highLatitudeRule: 'angleBased',
    });

    const fajrMid = mid.find((p) => p.name === 'Fajr')!.time.getTime();
    const fajr7th = oneSeventh.find((p) => p.name === 'Fajr')!.time.getTime();
    const fajrAng = angleBased.find((p) => p.name === 'Fajr')!.time.getTime();
    expect(fajrMid).not.toBe(fajr7th);
    expect(fajr7th).not.toBe(fajrAng);
    expect(Number.isFinite(fajrMid)).toBe(true);
  });
});

describe('Quran Notes, Range Repeat & Sleep Timer logic', () => {
  it('saves, updates, loads per Surah, and deletes personal Quran notes', async () => {
    await saveQuranNote({
      surahNumber: 2,
      ayatNumber: 255,
      surahName: 'Al-Baqarah',
      text: 'Ayat al-Kursi Hifz reminder',
      updatedAt: Date.now(),
    });
    const s2 = await loadNotesForSurah(2);
    expect(s2[255]?.text).toBe('Ayat al-Kursi Hifz reminder');

    await deleteQuranNote(2, 255);
    const s2After = await loadNotesForSurah(2);
    expect(s2After[255]).toBeUndefined();
  });

  it('progresses and loops Ayat ranges accurately', () => {
    const range = { enabled: true, startAyat: 3, endAyat: 5, loops: 2 };
    const step1 = resolveNextAyatPlayback({
      currentAyat: 3,
      totalAyat: 7,
      singleRepeatTarget: 1,
      singleRepeatDone: 0,
      autoAdvance: true,
      range,
      rangeLoopDone: 0,
    });
    expect(step1).toEqual({ action: 'play_ayat', ayatNumber: 4, nextSingleDone: 0, nextRangeDone: 0 });

    const wrap = resolveNextAyatPlayback({
      currentAyat: 5,
      totalAyat: 7,
      singleRepeatTarget: 1,
      singleRepeatDone: 0,
      autoAdvance: true,
      range,
      rangeLoopDone: 0,
    });
    expect(wrap).toEqual({ action: 'play_ayat', ayatNumber: 3, nextSingleDone: 0, nextRangeDone: 1 });

    const done = resolveNextAyatPlayback({
      currentAyat: 5,
      totalAyat: 7,
      singleRepeatTarget: 1,
      singleRepeatDone: 0,
      autoAdvance: true,
      range,
      rangeLoopDone: 1,
    });
    expect(done).toEqual({ action: 'stop', nextSingleDone: 0, nextRangeDone: 0 });
  });
});

describe('Travel/Qasr Mode, Ramadan Hub, Zakat Hawl & Widget Snapshot', () => {
  it('computes Haversine distance and Qasr eligibility correctly', async () => {
    const kalyanToMumbai = calculateHaversineDistanceKm(19.2403, 73.1305, 19.076, 72.8777);
    const kalyanToPune = calculateHaversineDistanceKm(19.2403, 73.1305, 18.5204, 73.8567);
    expect(isEligibleForQasrDistance(kalyanToMumbai, SAFAR_THRESHOLD_KM_HANAFI)).toBe(false);
    expect(isEligibleForQasrDistance(kalyanToPune, SAFAR_THRESHOLD_KM_HANAFI)).toBe(true);

    await saveTravelModeState({
      enabled: true,
      homeCity: { city: 'Kalyan', state: 'MH', country: 'India', latitude: 19.2403, longitude: 73.1305, timeZone: 'Asia/Kolkata' },
      startedAt: Date.now(),
    });
    const loaded = await loadTravelModeState();
    expect(loaded.homeCity?.city).toBe('Kalyan');
  });

  it('tracks Ramadan days, Taraweeh, countdown, and 30-day schedule', async () => {
    expect(cycleFastingDayStatus('pending')).toBe('fasted');
    expect(cycleFastingDayStatus('fasted')).toBe('missed');
    expect(cycleFastingDayStatus('missed')).toBe('excused');
    expect(cycleFastingDayStatus('excused')).toBe('pending');

    const st = createDefaultRamadanState(1448);
    st.dayStatuses[1] = 'fasted';
    st.dayStatuses[2] = 'fasted';
    st.dayStatuses[3] = 'missed';
    st.taraweehDays = [1, 2];
    st.quranPagesReadToday = 10;
    await saveRamadanTrackerState(st);
    const loaded = await loadRamadanTrackerState();
    expect(summarizeRamadanProgress(loaded)).toEqual({
      fasted: 2,
      missed: 1,
      excused: 0,
      taraweeh: 2,
      quranPercent: 50,
    });

    const calc = resolvePrayerCalculationSettings({ method: 'karachi', timeZone: 'Asia/Kolkata' });
    const cd = getNextFastingCountdown(new Date('2026-12-22T06:00:00Z'), 19.24, 73.13, calc);
    expect(['sehri', 'iftar']).toContain(cd.mode);
    expect(cd.remainingMs).toBeGreaterThan(0);

    const rows30 = buildThirtyDayFastingSchedule(new Date('2026-12-22T12:00:00Z'), 19.24, 73.13, calc);
    expect(rows30).toHaveLength(30);
  });

  it('tracks Zakat Hawl lunar year progress and history snapshots capped at 12', async () => {
    const start = '2026-01-01';
    const mid = computeHawlStatus(start, new Date('2026-06-30T00:00:00Z'));
    expect(mid.daysElapsed).toBe(180);
    expect(mid.daysRemaining).toBe(LUNAR_YEAR_DAYS - 180);
    expect(mid.isComplete).toBe(false);

    const complete = computeHawlStatus(start, new Date('2027-01-01T00:00:00Z'));
    expect(complete.isComplete).toBe(true);

    await saveHawlRecord({ startDateIso: start });
    expect((await loadHawlRecord())?.startDateIso).toBe(start);

    for (let i = 0; i < 15; i++) {
      await addZakatHistorySnapshot({
        currency: 'INR',
        nisabStandard: 'silver',
        netZakatableWealth: 100000 + i,
        nisabThreshold: 60000,
        zakatDue: (100000 + i) * 0.025,
      });
    }
    const hist = await loadZakatHistory();
    expect(hist).toHaveLength(12);
  });

  it('builds a complete Android widget snapshot payload', () => {
    const snap = buildPrayerWidgetSnapshot(
      { ...DEFAULT_PRAYER_SETTINGS, city: 'Makkah', country: 'Saudi Arabia', timeZone: 'Asia/Riyadh' },
      new Date('2026-12-22T17:15:00Z'),
    );
    expect(snap.city).toBe('Makkah');
    expect(snap.fajr).toBeTruthy();
    expect(snap.dhuhr).toBeTruthy();
    expect(snap.asr).toBeTruthy();
    expect(snap.maghrib).toBeTruthy();
    expect(snap.isha).toBeTruthy();
    expect(snap.nextPrayerName).toBe('Fajr');
  });

  it('registers /ramadan as a guest-accessible public utility route', () => {
    expect(isPublicUtilityPath('/ramadan')).toBe(true);
  });
});

describe('P2-01..P2-05, B-16 Tasbeeh local date & G1-04 Firebase-direct diagnostics', () => {
  const readFrontend = (rel: string) =>
    fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

  it('P2-01: constrains long saved-city chips so text truncates before remove button', () => {
    const picker = readFrontend('components/prayer/CityPickerModal.tsx');
    expect(picker).toContain('flexShrink: 1');
    expect(picker).toContain('maxWidth: 126');
    expect(picker).toContain('numberOfLines={1}');
  });

  it('P2-02: intercepts Android hardware Back inside QuranReaderSettingsOverlay', () => {
    const overlay = readFrontend('components/quran/QuranReaderSettingsOverlay.tsx');
    expect(overlay).toContain("BackHandler.addEventListener('hardwareBackPress'");
    expect(overlay).toContain('onDismiss()');
  });

  it('P2-03: shows horizontal scroll indicator and hint on Weekly/Monthly timetable', () => {
    const pt = readFrontend('app/prayer-times.tsx');
    expect(pt).toContain('Swipe for all');
    expect(pt).toContain('showsHorizontalScrollIndicator>');
  });

  it('P2-04: passes theme-aware colorsOverride to SegmentedControl in CityPickerModal', () => {
    const seg = readFrontend('components/ui/SegmentedControl.tsx');
    const picker = readFrontend('components/prayer/CityPickerModal.tsx');
    expect(seg).toContain('colorsOverride?: SegmentedColorOverride');
    expect(picker).toContain('colorsOverride={{');
    expect(picker).toContain('containerBg: theme.surfaceBg');
  });

  it('P2-05: anchors Quran reader toast at bottom with pointerEvents="none"', () => {
    const reader = readFrontend('app/quran-reader.tsx');
    expect(reader).toContain('pointerEvents="none"');
    expect(reader).not.toContain('top: 90,');
  });

  it('resets city timeZone and syncs Android widgets when switching cities from CityPickerModal', () => {
    const picker = readFrontend('components/prayer/CityPickerModal.tsx');
    expect(picker).toContain('resolveCityTimeZone({ country, city })');
    const syncMatches = picker.match(/syncAndroidPrayerWidgets\(next\)/g) || [];
    expect(syncMatches.length).toBeGreaterThanOrEqual(4);
  });

  it('B-16: formats Tasbeeh date keys in local time and flushes debounced taps', async () => {
    const localLateNight = new Date(2026, 11, 23, 0, 15, 0);
    expect(getLocalDateKey(localLateNight)).toBe('2026-12-23');
    queueTasbeehTap(3);
    await flushTasbeehStats();
    const raw = mockMemStore.get('mslb_tasbeeh_stats_v2');
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!);
    expect(parsed.todayCount).toBeGreaterThanOrEqual(3);
    const tasbeehSrc = readFrontend('app/tasbeeh.tsx');
    expect(tasbeehSrc).toContain('flushTasbeehStats');
    expect(tasbeehSrc).toContain('getLocalDateKey');
    expect(tasbeehSrc).not.toContain('toISOString().slice(0, 10)');
  });

  it('G1-04: returns release diagnostics without throwing when apiBaseUrl is unset', () => {
    const prev = process.env.EXPO_PUBLIC_API_BASE_URL;
    delete process.env.EXPO_PUBLIC_API_BASE_URL;
    try {
      const diag = getReleaseDiagnostics();
      expect(typeof diag.appEnv).toBe('string');
      expect(diag.apiConfigured).toBe(false);
    } finally {
      if (prev !== undefined) process.env.EXPO_PUBLIC_API_BASE_URL = prev;
    }
  });

  it('v1.0.37: prevents fontScale 1.3 truncation without allowFontScaling={false}', () => {
    const hero = readFrontend('components/dashboard/PrayerTimesHeroCard.tsx');
    const deen = readFrontend('components/deen/DeenHubView.tsx');
    const pt = readFrontend('app/prayer-times.tsx');
    const picker = readFrontend('components/prayer/CityPickerModal.tsx');

    expect(hero).toContain('timelineItemLargeFont');
    expect(hero).toContain('fontScaleKey');
    expect(hero).toContain('flexShrink: 0');
    expect(deen).toContain('fontScaleKey');
    expect(deen).toContain('numberOfLines={isLargeFont ? 2 : 1}');
    expect(pt).toContain('useWindowDimensions');
    expect(pt).toContain('minWidth: 70');
    expect(picker).toContain('paddingBottom: 6');

    for (const src of [hero, deen, pt, picker]) {
      expect(src).not.toContain('allowFontScaling={false}');
    }
  });
});
