import fs from 'fs';
import path from 'path';

const mockStorage = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (k: string) => mockStorage.get(k) ?? null),
    setItem: jest.fn(async (k: string, v: string) => {
      mockStorage.set(k, v);
    }),
    removeItem: jest.fn(async (k: string) => {
      mockStorage.delete(k);
    }),
    multiRemove: jest.fn(async (keys: string[]) => {
      keys.forEach((k) => mockStorage.delete(k));
    }),
    getAllKeys: jest.fn(async () => Array.from(mockStorage.keys())),
  },
}));

const mockScheduleNotificationAsync = jest.fn<Promise<string>, any[]>(async () => 'notif-id');
const mockCancelScheduledNotificationAsync = jest.fn<Promise<void>, any[]>(async () => {});
const mockGetAllScheduledNotificationsAsync = jest.fn<Promise<any[]>, any[]>(async () => []);
const mockSetNotificationChannelAsync = jest.fn<Promise<void>, any[]>(async () => {});
const mockGetPermissionsAsync = jest.fn<Promise<{ status: string }>, any[]>(async () => ({ status: 'granted' }));
const mockRequestPermissionsAsync = jest.fn<Promise<{ status: string }>, any[]>(async () => ({ status: 'granted' }));

jest.mock('expo-notifications', () => ({
  AndroidImportance: { MAX: 5, LOW: 2 },
  AndroidNotificationPriority: { MAX: 'max', LOW: 'low' },
  AndroidNotificationVisibility: { PUBLIC: 1 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  scheduleNotificationAsync: (...args: any[]) => mockScheduleNotificationAsync(...args),
  cancelScheduledNotificationAsync: (...args: any[]) => mockCancelScheduledNotificationAsync(...args),
  getAllScheduledNotificationsAsync: (...args: any[]) => mockGetAllScheduledNotificationsAsync(...args),
  setNotificationChannelAsync: (...args: any[]) => mockSetNotificationChannelAsync(...args),
  getPermissionsAsync: (...args: any[]) => mockGetPermissionsAsync(...args),
  requestPermissionsAsync: (...args: any[]) => mockRequestPermissionsAsync(...args),
}));

jest.mock('expo-file-system', () => {
  const files = new Map<string, { size: number }>();
  class MockDirectory {
    uri: string;
    constructor(...parts: any[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
    }
    get exists() {
      return true;
    }
    create() {}
  }
  class MockFile {
    uri: string;
    constructor(...parts: any[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
    }
    get exists() {
      return files.has(this.uri);
    }
    get size() {
      return files.get(this.uri)?.size ?? 0;
    }
    delete() {
      files.delete(this.uri);
    }
    static async downloadFileAsync(_url: string, target: MockFile) {
      files.set(target.uri, { size: 4096 });
      return target;
    }
    static __reset() {
      files.clear();
    }
  }
  return {
    Paths: { document: 'file:///docs' },
    Directory: MockDirectory,
    File: MockFile,
  };
});

jest.mock('./downloadPreferences', () => ({
  canDownloadOnCurrentNetwork: jest.fn(async () => ({ allowed: true })),
}));

jest.mock('expo-audio', () => ({
  AudioModule: {},
  AudioQuality: { HIGH: 1 },
  IOSOutputFormat: { MPEG4AAC: 'aac ' },
  createAudioPlayer: jest.fn(() => ({
    play: jest.fn(),
    pause: jest.fn(),
    remove: jest.fn(),
    seekTo: jest.fn(),
    setPlaybackRate: jest.fn(),
    setActiveForLockScreen: jest.fn(),
    clearLockScreenControls: jest.fn(),
    addListener: jest.fn(() => ({ remove: jest.fn() })),
    currentStatus: { isLoaded: false },
  })),
  setAudioModeAsync: jest.fn(async () => {}),
  requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })),
  getRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })),
}));

jest.mock('react-native', () => ({
  Platform: { OS: 'android', select: (obj: any) => obj.android ?? obj.default },
}));

import {
  PRAYER_METHODS,
  calculatePrayerTimes,
  calculateSunsetTime,
  formatClock,
  formatIshaMethodMeta,
  getMonthlyPrayerTimes,
  getPrayerCalculationSettings,
  getPrayerWindow,
  getTimeZoneOffsetHours,
  resolvePrayerCalculationSettings,
} from './prayerTimes';
import {
  DEFAULT_PRAYER_SETTINGS,
  POPULAR_PRAYER_CITIES,
  addQazaLog,
  buildPresetCitySettings,
  computeQazaChange,
  formatLocalDateKey,
  loadQazaLogs,
  loadQazaTarget,
  saveQazaTarget,
} from './prayerStorage';
import {
  PRAYER_ALARM_BUFFER_DAYS,
  PRAYER_ALARM_CHANNEL_ID,
  PRAYER_ALARM_SILENT_CHANNEL_ID,
  scheduleOfflinePrayerAlarms,
} from './prayerAlarmService';
import { DEFAULT_AZAAN_PREFERENCE } from '@/constants/azaanData';
import { ASMA_UL_HUSNA } from '@/constants/asmaUlHusnaData';
import { stripLeadingBismillah } from './quranApi';
import {
  CURATED_QARIS,
  canQariPlayPerAyah,
  fetchAllQaris,
  getPreferredQari,
  getReciterById,
  savePreferredQari,
  type QuranReciter,
} from './quranExtrasService';
import {
  deleteDownloadedSurahAudio,
  downloadSurahAudio,
  getPlayableSurahAudioUri,
  isSurahAudioDownloaded,
} from './quranAudioDownloader';

const readFrontend = (rel: string) =>
  fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

describe('Gate 0 — Critical Bug Fix Runtime Verification', () => {
  beforeEach(() => {
    mockStorage.clear();
    jest.clearAllMocks();
    mockGetPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockGetAllScheduledNotificationsAsync.mockResolvedValue([]);
    const fsMod = require('expo-file-system');
    fsMod.File.__reset?.();
  });

  // ── B-01: Karachi and Umm al-Qura calculation methods ───────────────────────
  describe('B-01: Explicit calculation methods resolve directly without MWL fallback', () => {
    it('resolves all 5 method keys accurately (including karachi and ummAlQura)', () => {
      expect(getPrayerCalculationSettings('karachi')).toEqual(PRAYER_METHODS.karachi);
      expect(getPrayerCalculationSettings('ummAlQura')).toEqual(PRAYER_METHODS.ummAlQura);
      expect(getPrayerCalculationSettings('egyptian')).toEqual(PRAYER_METHODS.egyptian);
      expect(getPrayerCalculationSettings('northAmerica')).toEqual(PRAYER_METHODS.northAmerica);
      expect(getPrayerCalculationSettings('muslimWorldLeague')).toEqual(PRAYER_METHODS.muslimWorldLeague);
    });

    it('resolvePrayerCalculationSettings preserves explicit method & overrides', () => {
      const karachi = resolvePrayerCalculationSettings({
        method: 'karachi',
        country: 'United Kingdom',
        asrFactor: 2,
      });
      expect(karachi.method).toBe(PRAYER_METHODS.karachi.method);
      expect(karachi.fajrAngle).toBe(18);
      expect(karachi.ishaAngle).toBe(18);
      expect(karachi.asrFactor).toBe(2);

      const umm = resolvePrayerCalculationSettings({
        method: 'ummAlQura',
        country: 'India',
        asrFactor: 1,
      });
      expect(umm.method).toBe(PRAYER_METHODS.ummAlQura.method);
      expect(umm.fajrAngle).toBe(18.5);
      expect(umm.asrFactor).toBe(1);
    });

    it('auto mode still selects by country name', () => {
      expect(resolvePrayerCalculationSettings({ method: 'auto', country: 'India' }).method).toBe(
        PRAYER_METHODS.karachi.method
      );
      expect(resolvePrayerCalculationSettings({ method: 'auto', country: 'Saudi Arabia' }).method).toBe(
        PRAYER_METHODS.ummAlQura.method
      );
    });
  });

  // ── B-02: City-specific IANA timezone & DST transitions ─────────────────────
  describe('B-02: City-specific IANA timezone prayer calculations & DST', () => {
    it('assigns valid IANA timeZone to every preset city and propagates on selection', () => {
      expect(POPULAR_PRAYER_CITIES.length).toBe(32);
      for (const city of POPULAR_PRAYER_CITIES) {
        expect(city.timeZone).toBeTruthy();
        expect(() => new Intl.DateTimeFormat('en-US', { timeZone: city.timeZone })).not.toThrow();
      }
      const makkah = POPULAR_PRAYER_CITIES.find((c) => c.id === 'makkah')!;
      const next = buildPresetCitySettings(DEFAULT_PRAYER_SETTINGS, makkah);
      expect(next.timeZone).toBe('Asia/Riyadh');
    });

    it('computes Makkah prayer times in Asia/Riyadh wall time (not IST shifted +2.5h)', () => {
      const calc = resolvePrayerCalculationSettings({
        method: 'ummAlQura',
        country: 'Saudi Arabia',
        timeZone: 'Asia/Riyadh',
        asrFactor: 2,
      });
      const times = calculatePrayerTimes(
        new Date('2026-12-21T06:00:00Z'),
        21.4225,
        39.8262,
        calc,
        0
      );
      const fajr = times.find((p) => p.name === 'Fajr')!;
      const maghrib = times.find((p) => p.name === 'Maghrib')!;
      // Real Makkah Dec 21 Fajr ~05:32 AM AST (02:32 UTC), NOT 8:02 AM IST!
      expect(fajr.time.toISOString()).toBe('2026-12-21T02:32:00.000Z');
      expect(fajr.label).toMatch(/5:32\s*AM/i);
      expect(maghrib.label).toMatch(/5:47\s*PM/i);
      expect(formatClock(fajr.time, 'Asia/Riyadh')).toMatch(/5:32\s*AM/i);
    });

    it('handles DST transitions accurately for London and Toronto', () => {
      expect(getTimeZoneOffsetHours(new Date('2026-01-15T12:00:00Z'), 'Europe/London')).toBe(0);
      expect(getTimeZoneOffsetHours(new Date('2026-07-15T12:00:00Z'), 'Europe/London')).toBe(1);
      expect(getTimeZoneOffsetHours(new Date('2026-01-15T12:00:00Z'), 'America/Toronto')).toBe(-5);
      expect(getTimeZoneOffsetHours(new Date('2026-07-15T12:00:00Z'), 'America/Toronto')).toBe(-4);

      const torontoSummer = resolvePrayerCalculationSettings({
        method: 'northAmerica',
        timeZone: 'America/Toronto',
      });
      const julyTimes = calculatePrayerTimes(
        new Date('2026-07-01T16:00:00Z'),
        43.6532,
        -79.3832,
        torontoSummer
      );
      const isha = julyTimes.find((p) => p.name === 'Isha')!;
      // July 1 Toronto Isha falls late evening EDT (~10-11 PM EDT = next UTC date July 2!)
      expect(isha.time.getUTCDate()).toBe(2);
      expect(isha.label).toMatch(/10:\d\d\s*PM|11:\d\d\s*PM/i);
    });
  });

  // ── B-03: Post-Isha countdown, pre-Fajr state & midnight rollover ───────────
  describe('B-03: getPrayerWindow handles post-Isha wrap & pre-Fajr state', () => {
    const calc = resolvePrayerCalculationSettings({
      method: 'ummAlQura',
      timeZone: 'Asia/Riyadh',
      asrFactor: 2,
    });
    const baseDate = new Date('2026-12-21T12:00:00Z');
    const prayers = calculatePrayerTimes(baseDate, 21.4225, 39.8262, calc);

    it('targets tomorrow Fajr after Isha with positive countdown (never 0m 00s)', () => {
      const afterIsha = new Date('2026-12-21T20:30:00Z'); // 11:30 PM AST
      const win = getPrayerWindow(prayers, afterIsha, 21.4225, 39.8262, calc);
      expect(win.isNextTomorrow).toBe(true);
      expect(win.current.name).toBe('Isha');
      expect(win.next.name).toBe('Fajr');
      expect(win.next.time.getTime() - afterIsha.getTime()).toBeGreaterThan(5 * 3600 * 1000);
    });

    it('sets current prayer to Isha pre-Fajr (never null)', () => {
      const preFajr = new Date('2026-12-21T00:30:00Z'); // 03:30 AM AST
      const win = getPrayerWindow(prayers, preFajr, 21.4225, 39.8262, calc);
      expect(win.isPreFajr).toBe(true);
      expect(win.current.name).toBe('Isha');
      expect(win.next.name).toBe('Fajr');
      expect(win.next.time.getTime()).toBeGreaterThan(preFajr.getTime());
    });
  });

  // ── B-04: Prayer alarm channel, 7-day buffer, boot option & Azaan prefs ────
  describe('B-04: scheduleOfflinePrayerAlarms routing, buffer & Azaan integration', () => {
    it('places channelId on trigger, uses 7-day buffer, honors karachi method & silent pref', async () => {
      const settings = {
        ...DEFAULT_PRAYER_SETTINGS,
        city: 'New Delhi',
        country: 'India',
        timeZone: 'Asia/Kolkata',
        latitude: 28.6139,
        longitude: 77.209,
        method: 'karachi' as const,
      };
      const azaanPrefs = {
        ...DEFAULT_AZAAN_PREFERENCE,
        preAzaanReminder: false,
        prayerNotifications: {
          fajr: 'full_azaan' as const,
          dhuhr: 'silent' as const,
          asr: 'full_azaan' as const,
          maghrib: 'full_azaan' as const,
          isha: 'full_azaan' as const,
        },
      };

      const count = await scheduleOfflinePrayerAlarms(settings, undefined, {
        customAzaanPrefs: azaanPrefs,
      });

      expect(PRAYER_ALARM_BUFFER_DAYS).toBe(7);
      expect(count).toBeGreaterThan(25); // 7 days * up to 6 alerts (minus past today)
      expect(mockSetNotificationChannelAsync).toHaveBeenCalledWith(
        PRAYER_ALARM_CHANNEL_ID,
        expect.any(Object)
      );
      expect(mockSetNotificationChannelAsync).toHaveBeenCalledWith(
        PRAYER_ALARM_SILENT_CHANNEL_ID,
        expect.objectContaining({ sound: null })
      );

      const calls = mockScheduleNotificationAsync.mock.calls.map((c: any[]) => c[0]);
      const zuhrCall = calls.find((c: any) => c.content.data.prayer === 'Zuhr');
      const fajrCall = calls.find((c: any) => c.content.data.prayer === 'Fajr');
      expect(zuhrCall.trigger.channelId).toBe(PRAYER_ALARM_SILENT_CHANNEL_ID);
      expect(zuhrCall.content.sound).toBe(false);
      expect(zuhrCall.content.channelId).toBeUndefined();
      expect(fajrCall.trigger.channelId).toBe(PRAYER_ALARM_CHANNEL_ID);
      expect(fajrCall.content.channelId).toBeUndefined();
    });

    it('cancels alarms when Azaan master toggle is disabled', async () => {
      mockGetAllScheduledNotificationsAsync.mockResolvedValueOnce([
        { identifier: 'msdl_prayer_alarm_Fajr_123' },
      ]);
      const count = await scheduleOfflinePrayerAlarms(DEFAULT_PRAYER_SETTINGS, undefined, {
        customAzaanPrefs: { ...DEFAULT_AZAAN_PREFERENCE, enabled: false },
      });
      expect(count).toBe(0);
      expect(mockCancelScheduledNotificationAsync).toHaveBeenCalledWith('msdl_prayer_alarm_Fajr_123');
    });

    it('does not prompt for permissions on silent cold-start refresh', async () => {
      mockGetPermissionsAsync.mockResolvedValueOnce({ status: 'undetermined' });
      const count = await scheduleOfflinePrayerAlarms(DEFAULT_PRAYER_SETTINGS, undefined, {
        requestPermissionIfMissing: false,
      });
      expect(count).toBe(0);
      expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();
    });
  });

  // ── B-05: Asma-ul-Husna incorrect Quran audio URLs removed ──────────────────
  describe('B-05: Asma-ul-Husna does not link Quran ayat recordings', () => {
    it('removes Quran Al-Fatihah audio URLs from Ar-Rahman (#1) and Ar-Raheem (#2)', () => {
      const badEntries = ASMA_UL_HUSNA.filter(
        (n) => n.audioUrl && /cdn\.islamic\.network\/quran\/audio/i.test(n.audioUrl)
      );
      expect(badEntries).toHaveLength(0);
      expect(ASMA_UL_HUSNA[0].audioUrl).toBeUndefined();
      expect(ASMA_UL_HUSNA[1].audioUrl).toBeUndefined();
    });
  });

  // ── B-06: AmiriQuran font no longer overridden ──────────────────────────────
  describe('B-06: QuranAyatRow preserves bundled AmiriQuran_400Regular font', () => {
    it('has no inline serif / Geeza Pro override', () => {
      const rowSrc = readFrontend('components/quran/QuranAyatRow.tsx');
      expect(rowSrc).not.toContain("ios: 'Geeza Pro'");
      expect(rowSrc).not.toContain("android: 'serif'");
      expect(rowSrc).toContain('fontFamily: SUFFAH_FONT_FAMILIES.quranArabic');
    });
  });

  // ── B-07: Duplicate Bismillah stripping ─────────────────────────────────────
  describe('B-07: stripLeadingBismillah prevents double Bismillah safely', () => {
    it('strips Uthmani & standard Bismillah on Surah 2 Ayah 1 (including BOM)', () => {
      expect(stripLeadingBismillah('\uFEFFبِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ الٓمٓ', 2, 1)).toBe('الٓمٓ');
      expect(stripLeadingBismillah('بِسۡمِ ٱللَّهِ ٱلرَّحۡمَـٰنِ ٱلرَّحِیۡمِ الٓمٓ', 2, 1)).toBe('الٓمٓ');
      expect(stripLeadingBismillah('بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ قُلْ هُوَ اللَّهُ أَحَدٌ', 112, 1)).toBe(
        'قُلْ هُوَ اللَّهُ أَحَدٌ'
      );
    });

    it('preserves Surah 1 Ayah 1, Ayah > 1, and Surah 27:30 mid-verse Bismillah', () => {
      const fatihah1 = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';
      expect(stripLeadingBismillah(fatihah1, 1, 1)).toBe(fatihah1);
      const surah27v30 = 'إِنَّهُۥ مِن سُلَيْمَٰنَ وَإِنَّهُۥ بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';
      expect(stripLeadingBismillah(surah27v30, 27, 30)).toBe(surah27v30);
    });
  });

  // ── B-08: Dynamic Qari persistence & per-ayah compatibility ─────────────────
  describe('B-08: Dynamic mp3q_* Qaris persist across restart and reject bogus Alafasy mapping', () => {
    it('persists full dynamic Qari object and marks it full-surah only', async () => {
      const dynamicQari: QuranReciter = {
        id: 'mp3q_999',
        nameEn: 'Test Reciter',
        nameAr: 'قارئ تجريبي',
        style: 'MP3Quran • Full Surah',
        mp3QuranServer: 'https://server.example.com/test/',
        supportsPerAyah: false,
      };
      expect(canQariPlayPerAyah(dynamicQari)).toBe(false);
      expect(canQariPlayPerAyah(CURATED_QARIS[0])).toBe(true);

      await savePreferredQari(dynamicQari);
      const loaded = await getPreferredQari();
      expect(loaded).toEqual(dynamicQari);
    });

    it('sanitizes legacy cached dynamic reciters that previously hardcoded Alafasy_128kbps', async () => {
      mockStorage.set(
        '@suffah_mp3quran_reciters_v1',
        JSON.stringify({
          fetchedAt: Date.now(),
          items: [
            {
              id: 'mp3q_42',
              nameEn: 'Legacy Cached Qari',
              nameAr: 'قارئ',
              style: 'MP3Quran Stream',
              mp3QuranServer: 'https://cdn.example.com/42/',
              everyAyahFolder: 'Alafasy_128kbps',
            },
          ],
        })
      );
      const list = await fetchAllQaris();
      const match = list.find((q) => q.id === 'mp3q_42')!;
      expect(match.supportsPerAyah).toBe(false);
      expect(match.everyAyahFolder).toBeUndefined();
      expect(canQariPlayPerAyah(match)).toBe(false);
      expect(getReciterById('mp3q_42').id).toBe('mp3q_42');
    });
  });

  // ── B-09: Quran offline downloads keyed per Qari + confirm delete/throttle ─
  describe('B-09: Per-Qari offline audio storage & reader safety guards', () => {
    it('isolates downloaded files per Qari while preserving legacy Urdu path', async () => {
      const urdu = await downloadSurahAudio(1, 'Al-Fatihah', undefined, { qariId: 'urdu_translation' });
      const alafasy = await downloadSurahAudio(1, 'Al-Fatihah', undefined, {
        qariId: 'alafasy',
        remoteUrl: 'https://cdn.mp3quran.net/audio/mishary-alafasy/r1/001.mp3',
      });
      expect(urdu.localUri).toContain('surah_001.mp3');
      expect(alafasy.localUri).toContain('surah_001_alafasy.mp3');
      expect(await isSurahAudioDownloaded(1, 'urdu_translation')).toBe(true);
      expect(await isSurahAudioDownloaded(1, 'alafasy')).toBe(true);

      const playable = await getPlayableSurahAudioUri(1, 'alafasy', 'https://remote.example/001.mp3');
      expect(playable.isOffline).toBe(true);
      expect(playable.uri).toContain('surah_001_alafasy.mp3');

      await deleteDownloadedSurahAudio(1, 'alafasy');
      expect(await isSurahAudioDownloaded(1, 'alafasy')).toBe(false);
      expect(await isSurahAudioDownloaded(1, 'urdu_translation')).toBe(true);
    });

    it('quran-reader confirms delete, uses source-based offline check & removes mount Khatam bump', () => {
      const src = readFrontend('app/quran-reader.tsx').replace(/\r\n/g, '\n');
      expect(src).toContain("Alert.alert(\n      'Delete Offline Audio?'");
      expect(src).toContain("setIsOffline(data.source === 'cache' || data.source === 'starter')");
      expect(src).toContain('onViewableItemsChanged={onViewableItemsChanged}');
      expect(src).not.toContain('setIsOffline(Date.now() - data.fetchedAt > 60000)');
    });
  });

  // ── B-10: Qaza target persistence & negative-count logging ──────────────────
  describe('B-10: Qaza target persists and ignores -1 at zero', () => {
    it('persists qazaTarget across loads and clamps safely', async () => {
      expect(await loadQazaTarget()).toBe(2);
      await saveQazaTarget(5);
      expect(await loadQazaTarget()).toBe(5);
    });

    it('returns appliedDelta=0 when decrementing zero and skips log entry', async () => {
      const res = computeQazaChange({ fajr: 0, zuhr: 1, asr: 0, maghrib: 0, isha: 0 }, 'fajr', -1);
      expect(res.next.fajr).toBe(0);
      expect(res.appliedDelta).toBe(0);

      const logs = await addQazaLog('fajr', 0);
      expect(logs).toHaveLength(0);
      expect(await loadQazaLogs()).toHaveLength(0);
    });

    it('formats local date key without UTC off-by-one drift', () => {
      const localLateNight = new Date(2026, 11, 22, 0, 30, 0);
      expect(formatLocalDateKey(localLateNight)).toBe('2026-12-22');
    });
  });

  // ── B-17: Separate sunset from Maghrib & accurate Isha method badge ─────────
  describe('B-17: Raw sunset separated from Maghrib (+3m) & accurate Isha badge', () => {
    it('raw sunset precedes Maghrib by 3 minutes and monthly sunsetStr differs from maghrib', () => {
      const calc = resolvePrayerCalculationSettings({
        method: 'ummAlQura',
        timeZone: 'Asia/Riyadh',
      });
      const date = new Date('2026-12-21T12:00:00Z');
      const times = calculatePrayerTimes(date, 21.4225, 39.8262, calc);
      const maghrib = times.find((p) => p.name === 'Maghrib')!;
      const sunset = calculateSunsetTime(date, 21.4225, 39.8262, 0, 'Asia/Riyadh');
      expect(maghrib.time.getTime() - sunset.getTime()).toBe(3 * 60 * 1000);

      const rows = getMonthlyPrayerTimes(2026, 11, 21.4225, 39.8262, calc);
      expect(rows[20].sunsetStr).not.toBe(rows[20].maghrib);
    });

    it('formats method-accurate Isha metadata (90m for Umm al-Qura, angles for others)', () => {
      expect(formatIshaMethodMeta(PRAYER_METHODS.ummAlQura)).toBe('90m');
      expect(formatIshaMethodMeta(PRAYER_METHODS.karachi)).toBe('18°');
      expect(formatIshaMethodMeta(PRAYER_METHODS.egyptian)).toBe('17.5°');
      expect(formatIshaMethodMeta(PRAYER_METHODS.northAmerica)).toBe('15°');
      expect(formatIshaMethodMeta({ ...PRAYER_METHODS.muslimWorldLeague, shafaqType: 'ahmar' })).toBe('15°');
    });
  });
});
