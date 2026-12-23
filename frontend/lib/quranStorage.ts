import AsyncStorage from '@react-native-async-storage/async-storage';

// ─── Storage Keys ─────────────────────────────────────────────────────────────
export const QURAN_LAST_READ_KEY = '@msdl_quran_last_read';
export const QURAN_BOOKMARKS_KEY = '@msdl_quran_bookmarks';
export const QURAN_KHATAM_KEY = '@msdl_quran_khatam';
export const QURAN_HIFZ_KEY = '@msdl_quran_hifz';
export const QURAN_DAILY_AYAT_KEY = '@msdl_quran_daily_ayat';
export const QURAN_CACHE_PREFIX = '@msdl_quran_cache_';
export const QURAN_FONT_SIZE_KEY = '@msdl_quran_font_size';
export const QURAN_SHOW_ROMAN_KEY = '@msdl_quran_show_roman';

// ─── Types ────────────────────────────────────────────────────────────────────
export interface LastRead {
  surahNumber: number;
  ayatNumber: number;
  surahName: string;
  timestamp: number;
}

export interface QuranBookmark {
  surahNumber: number;
  ayatNumber: number;
  surahName: string;
  arabicText: string;
  savedAt: number;
}

export interface KhatamProgress {
  ayatsRead: number;   // total ayats read across all reading sessions
  totalAyat: number;   // 6236
  startedAt: number;
  lastReadAt: number;
  completions: number; // number of full Khatams completed
}

export interface HifzProgress {
  completedParahs: number[];   // e.g. [30, 29, 28] — parah numbers memorized
  completedSurahs: number[];   // surah numbers memorized
  lastUpdated: number;
}

export interface DailyAyatCache {
  surahNumber: number;
  ayatNumber: number;
  arabic: string;
  roman: string;
  urduMeaning: string;
  surahName: string;
  cachedDate: string; // YYYY-MM-DD
}

// ─── Default Values ───────────────────────────────────────────────────────────
export const DEFAULT_KHATAM: KhatamProgress = {
  ayatsRead: 0,
  totalAyat: 6236,
  startedAt: Date.now(),
  lastReadAt: Date.now(),
  completions: 0,
};

export const DEFAULT_HIFZ: HifzProgress = {
  completedParahs: [],
  completedSurahs: [],
  lastUpdated: Date.now(),
};

// ─── Last Read ────────────────────────────────────────────────────────────────
export async function saveLastRead(data: LastRead): Promise<void> {
  try {
    await AsyncStorage.setItem(QURAN_LAST_READ_KEY, JSON.stringify(data));
  } catch (e) {
    console.warn('saveLastRead error:', e);
  }
}

export async function loadLastRead(): Promise<LastRead | null> {
  try {
    const raw = await AsyncStorage.getItem(QURAN_LAST_READ_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

// ─── Bookmarks ────────────────────────────────────────────────────────────────
export async function loadBookmarks(): Promise<QuranBookmark[]> {
  try {
    const raw = await AsyncStorage.getItem(QURAN_BOOKMARKS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

export async function addBookmark(bookmark: QuranBookmark): Promise<void> {
  try {
    const existing = await loadBookmarks();
    const filtered = existing.filter(
      (b) => !(b.surahNumber === bookmark.surahNumber && b.ayatNumber === bookmark.ayatNumber)
    );
    await AsyncStorage.setItem(QURAN_BOOKMARKS_KEY, JSON.stringify([bookmark, ...filtered]));
  } catch (e) {
    console.warn('addBookmark error:', e);
  }
}

export async function removeBookmark(surahNumber: number, ayatNumber: number): Promise<void> {
  try {
    const existing = await loadBookmarks();
    const filtered = existing.filter(
      (b) => !(b.surahNumber === surahNumber && b.ayatNumber === ayatNumber)
    );
    await AsyncStorage.setItem(QURAN_BOOKMARKS_KEY, JSON.stringify(filtered));
  } catch (e) {
    console.warn('removeBookmark error:', e);
  }
}

export async function isBookmarked(surahNumber: number, ayatNumber: number): Promise<boolean> {
  const bookmarks = await loadBookmarks();
  return bookmarks.some((b) => b.surahNumber === surahNumber && b.ayatNumber === ayatNumber);
}

// ─── Khatam Tracker ───────────────────────────────────────────────────────────
export async function loadKhatamProgress(): Promise<KhatamProgress> {
  try {
    const raw = await AsyncStorage.getItem(QURAN_KHATAM_KEY);
    return raw ? { ...DEFAULT_KHATAM, ...JSON.parse(raw) } : { ...DEFAULT_KHATAM };
  } catch (e) {
    return { ...DEFAULT_KHATAM };
  }
}

export async function incrementKhatamAyats(count: number = 1): Promise<KhatamProgress> {
  const current = await loadKhatamProgress();
  const newAyatsRead = current.ayatsRead + count;
  const completions = Math.floor(newAyatsRead / current.totalAyat);
  const updated: KhatamProgress = {
    ...current,
    ayatsRead: newAyatsRead,
    completions,
    lastReadAt: Date.now(),
  };
  await AsyncStorage.setItem(QURAN_KHATAM_KEY, JSON.stringify(updated));
  return updated;
}

export async function resetKhatam(): Promise<void> {
  await AsyncStorage.setItem(QURAN_KHATAM_KEY, JSON.stringify({ ...DEFAULT_KHATAM, startedAt: Date.now() }));
}

// ─── Hifz Tracker ─────────────────────────────────────────────────────────────
export async function loadHifzProgress(): Promise<HifzProgress> {
  try {
    const raw = await AsyncStorage.getItem(QURAN_HIFZ_KEY);
    return raw ? { ...DEFAULT_HIFZ, ...JSON.parse(raw) } : { ...DEFAULT_HIFZ };
  } catch (e) {
    return { ...DEFAULT_HIFZ };
  }
}

export async function toggleParahHifz(parahNumber: number): Promise<HifzProgress> {
  const current = await loadHifzProgress();
  const isCompleted = current.completedParahs.includes(parahNumber);
  const updated: HifzProgress = {
    ...current,
    completedParahs: isCompleted
      ? current.completedParahs.filter((p) => p !== parahNumber)
      : [...current.completedParahs, parahNumber],
    lastUpdated: Date.now(),
  };
  await AsyncStorage.setItem(QURAN_HIFZ_KEY, JSON.stringify(updated));
  return updated;
}

export async function toggleSurahHifz(surahNumber: number): Promise<HifzProgress> {
  const current = await loadHifzProgress();
  const isCompleted = current.completedSurahs.includes(surahNumber);
  const updated: HifzProgress = {
    ...current,
    completedSurahs: isCompleted
      ? current.completedSurahs.filter((s) => s !== surahNumber)
      : [...current.completedSurahs, surahNumber],
    lastUpdated: Date.now(),
  };
  await AsyncStorage.setItem(QURAN_HIFZ_KEY, JSON.stringify(updated));
  return updated;
}

// ─── Daily Ayat Cache ─────────────────────────────────────────────────────────
export async function loadDailyAyat(): Promise<DailyAyatCache | null> {
  try {
    const raw = await AsyncStorage.getItem(QURAN_DAILY_AYAT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

export async function saveDailyAyat(ayat: DailyAyatCache): Promise<void> {
  try {
    await AsyncStorage.setItem(QURAN_DAILY_AYAT_KEY, JSON.stringify(ayat));
  } catch (e) {
    console.warn('saveDailyAyat error:', e);
  }
}

// ─── Surah Cache ──────────────────────────────────────────────────────────────
export async function loadCachedSurah(surahNumber: number): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(QURAN_CACHE_PREFIX + surahNumber);
  } catch (e) {
    return null;
  }
}

export async function cacheSurah(surahNumber: number, data: string): Promise<void> {
  try {
    await AsyncStorage.setItem(QURAN_CACHE_PREFIX + surahNumber, data);
  } catch (e) {
    console.warn('cacheSurah error:', e);
  }
}

// ─── Font & Display Preferences ──────────────────────────────────────────────
export async function loadFontSize(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(QURAN_FONT_SIZE_KEY);
    return raw ? parseInt(raw) : 22;
  } catch (e) {
    return 22;
  }
}

export async function saveFontSize(size: number): Promise<void> {
  await AsyncStorage.setItem(QURAN_FONT_SIZE_KEY, size.toString());
}

export async function loadShowRoman(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(QURAN_SHOW_ROMAN_KEY);
    return raw !== null ? raw === 'true' : true;
  } catch (e) {
    return true;
  }
}

export async function saveShowRoman(show: boolean): Promise<void> {
  await AsyncStorage.setItem(QURAN_SHOW_ROMAN_KEY, show.toString());
}

// ─── Audio Playback State & Speed Preferences ────────────────────────────────
export const QURAN_AUDIO_PLAYBACK_PREFIX = '@msdl_quran_audio_pos_';
export const QURAN_AUDIO_SPEED_KEY = '@msdl_quran_audio_speed';
export const DARS_AUDIO_PLAYBACK_PREFIX = '@msdl_dars_audio_pos_';

export interface QuranAudioPlaybackState {
  surahNumber: number;
  ayatNumber: number;
  positionMillis: number;
  durationMillis?: number;
  playbackRate: number;
  qariId?: string;
  isFullSurah?: boolean;
  timestamp: number;
}

export async function saveQuranAudioPlayback(state: QuranAudioPlaybackState): Promise<void> {
  try {
    await AsyncStorage.setItem(
      QURAN_AUDIO_PLAYBACK_PREFIX + state.surahNumber,
      JSON.stringify(state)
    );
  } catch (e) {
    console.warn('saveQuranAudioPlayback error:', e);
  }
}

export async function loadQuranAudioPlayback(surahNumber: number): Promise<QuranAudioPlaybackState | null> {
  try {
    const raw = await AsyncStorage.getItem(QURAN_AUDIO_PLAYBACK_PREFIX + surahNumber);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

export async function savePreferredAudioSpeed(speed: number): Promise<void> {
  try {
    await AsyncStorage.setItem(QURAN_AUDIO_SPEED_KEY, speed.toString());
  } catch (e) {
    console.warn('savePreferredAudioSpeed error:', e);
  }
}

export async function loadPreferredAudioSpeed(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(QURAN_AUDIO_SPEED_KEY);
    return raw ? parseFloat(raw) : 1.0;
  } catch (e) {
    return 1.0;
  }
}

export async function saveDarsPlaybackPosition(lessonId: string, positionSeconds: number, speed: number = 1.0): Promise<void> {
  try {
    await AsyncStorage.setItem(
      DARS_AUDIO_PLAYBACK_PREFIX + lessonId,
      JSON.stringify({ positionSeconds, speed, timestamp: Date.now() })
    );
  } catch (e) {
    console.warn('saveDarsPlaybackPosition error:', e);
  }
}

export async function loadDarsPlaybackPosition(lessonId: string): Promise<{ positionSeconds: number; speed: number } | null> {
  try {
    const raw = await AsyncStorage.getItem(DARS_AUDIO_PLAYBACK_PREFIX + lessonId);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

// ─── Offline Quran Text & Storage Diagnostics ──────────────────────────────────
/**
 * Check if a Surah text is cached in local storage or bundled in STARTER_SURAHS
 */
export async function isSurahTextCached(surahNumber: number): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(QURAN_CACHE_PREFIX + surahNumber);
    if (raw) return true;
    const bundled = [1, 108, 109, 110, 112, 113, 114];
    return bundled.includes(surahNumber);
  } catch {
    return false;
  }
}

/**
 * Returns list of all Surahs cached in local storage
 */
export async function getCachedSurahsList(): Promise<number[]> {
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const cacheKeys = allKeys.filter((k) => k.startsWith(QURAN_CACHE_PREFIX));
    const cachedNums = cacheKeys
      .map((k) => parseInt(k.replace(QURAN_CACHE_PREFIX, ''), 10))
      .filter((n) => !isNaN(n));
    const bundled = [1, 108, 109, 110, 112, 113, 114];
    const combined = Array.from(new Set([...cachedNums, ...bundled]));
    combined.sort((a, b) => a - b);
    return combined;
  } catch {
    return [1, 108, 109, 110, 112, 113, 114];
  }
}

/**
 * Aggregates overall offline Quran storage metrics (Text + Audio)
 */
export async function getOfflineQuranStats(): Promise<{
  cachedTextCount: number;
  downloadedAudioCount: number;
  totalAudioMb: number;
}> {
  try {
    const cachedList = await getCachedSurahsList();
    const rawAudio = await AsyncStorage.getItem('@msdl_downloaded_surahs_index');
    const audioList: any[] = rawAudio ? JSON.parse(rawAudio) : [];
    const totalAudioMb = Array.isArray(audioList)
      ? Number(audioList.reduce((sum, item) => sum + (item.sizeMb || 0), 0).toFixed(1))
      : 0;

    return {
      cachedTextCount: cachedList.length,
      downloadedAudioCount: Array.isArray(audioList) ? audioList.length : 0,
      totalAudioMb,
    };
  } catch {
    return { cachedTextCount: 0, downloadedAudioCount: 0, totalAudioMb: 0 };
  }
}

// ─── Personal Quran Notes ────────────────────────────────────────────────────
export const QURAN_NOTES_KEY = '@msdl_quran_notes_v1';

export interface QuranNote {
  surahNumber: number;
  ayatNumber: number;
  surahName: string;
  text: string;
  updatedAt: number;
}

export async function loadQuranNotes(): Promise<QuranNote[]> {
  try {
    const raw = await AsyncStorage.getItem(QURAN_NOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function loadNotesForSurah(surahNumber: number): Promise<Record<number, QuranNote>> {
  const all = await loadQuranNotes();
  const map: Record<number, QuranNote> = {};
  for (const n of all) {
    if (n.surahNumber === surahNumber) {
      map[n.ayatNumber] = n;
    }
  }
  return map;
}

export async function saveQuranNote(note: QuranNote): Promise<QuranNote[]> {
  const trimmed = note.text.trim();
  const existing = await loadQuranNotes();
  const filtered = existing.filter(
    (n) => !(n.surahNumber === note.surahNumber && n.ayatNumber === note.ayatNumber),
  );
  const next = trimmed
    ? [{ ...note, text: trimmed, updatedAt: Date.now() }, ...filtered]
    : filtered;
  try {
    await AsyncStorage.setItem(QURAN_NOTES_KEY, JSON.stringify(next));
  } catch (e) {
    console.warn('saveQuranNote error:', e);
  }
  return next;
}

export async function deleteQuranNote(surahNumber: number, ayatNumber: number): Promise<QuranNote[]> {
  const existing = await loadQuranNotes();
  const next = existing.filter(
    (n) => !(n.surahNumber === surahNumber && n.ayatNumber === ayatNumber),
  );
  try {
    await AsyncStorage.setItem(QURAN_NOTES_KEY, JSON.stringify(next));
  } catch (e) {
    console.warn('deleteQuranNote error:', e);
  }
  return next;
}

// ─── Range Repeat & Sleep Timer Helpers ──────────────────────────────────────
export interface AyatRepeatRange {
  enabled: boolean;
  startAyat: number;
  endAyat: number;
  loops: number; // 0 = infinite
}

export function resolveNextAyatPlayback(params: {
  currentAyat: number;
  totalAyat: number;
  singleRepeatTarget: number; // 1 = no repeat, >1 = N times, 0 = infinite
  singleRepeatDone: number;
  autoAdvance: boolean;
  range?: AyatRepeatRange;
  rangeLoopDone?: number;
}):
  | { action: 'replay_same'; nextSingleDone: number; nextRangeDone: number }
  | { action: 'play_ayat'; ayatNumber: number; nextSingleDone: number; nextRangeDone: number }
  | { action: 'stop'; nextSingleDone: number; nextRangeDone: number } {
  const {
    currentAyat,
    totalAyat,
    singleRepeatTarget,
    singleRepeatDone,
    autoAdvance,
    range,
    rangeLoopDone = 0,
  } = params;

  if (singleRepeatTarget === 0 || singleRepeatDone + 1 < singleRepeatTarget) {
    return {
      action: 'replay_same',
      nextSingleDone: singleRepeatDone + 1,
      nextRangeDone: rangeLoopDone,
    };
  }

  if (range?.enabled && range.endAyat >= range.startAyat) {
    const start = Math.max(1, Math.min(totalAyat || range.startAyat, range.startAyat));
    const end = Math.max(start, Math.min(totalAyat || range.endAyat, range.endAyat));
    if (currentAyat < end) {
      return { action: 'play_ayat', ayatNumber: currentAyat + 1, nextSingleDone: 0, nextRangeDone: rangeLoopDone };
    }
    if (currentAyat === end) {
      if (range.loops === 0 || rangeLoopDone + 1 < range.loops) {
        return { action: 'play_ayat', ayatNumber: start, nextSingleDone: 0, nextRangeDone: rangeLoopDone + 1 };
      }
      return { action: 'stop', nextSingleDone: 0, nextRangeDone: 0 };
    }
  }

  if (autoAdvance && currentAyat < totalAyat) {
    return { action: 'play_ayat', ayatNumber: currentAyat + 1, nextSingleDone: 0, nextRangeDone: rangeLoopDone };
  }
  return { action: 'stop', nextSingleDone: 0, nextRangeDone: 0 };
}

/**
 * Guards async Surah loads against stale out-of-order responses (G1-01).
 */
export function createLatestRequestGuard() {
  let latestId = 0;
  let active = true;
  return {
    next: () => ++latestId,
    isCurrent: (id: number) => active && id === latestId,
    dispose: () => {
      active = false;
      latestId += 1;
    },
  };
}


