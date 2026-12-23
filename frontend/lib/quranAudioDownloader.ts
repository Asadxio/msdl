/**
 * quranAudioDownloader.ts — MSDL Feature 1
 * Manages 1-Tap Offline Audio Downloads for Quran Surahs (Urdu Translation & Recitation).
 * Uses modern Expo FileSystem (Paths, File, Directory).
 */
import { Paths, File, Directory } from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getFullSurahUrduAudioUrl } from './quranApi';
import { canDownloadOnCurrentNetwork } from './downloadPreferences';

export const DOWNLOADED_SURAHS_INDEX_KEY = '@msdl_downloaded_surahs_index';

export interface DownloadedSurahMeta {
  surahNumber: number;
  surahName: string;
  qariId?: string;
  sizeBytes: number;
  sizeMb: number;
  downloadedAt: number;
  localUri: string;
}

function sanitizeQariKey(qariId?: string): string {
  const raw = String(qariId || 'urdu_translation').trim().toLowerCase();
  if (!raw || raw === 'urdu_translation') return 'urdu_translation';
  return raw.replace(/[^a-z0-9_-]/g, '_');
}

/**
 * Ensures and returns the dedicated offline Quran audio directory
 */
function getQuranAudioDir(): Directory {
  const dir = new Directory(Paths.document, 'mslb_quran_audio');
  if (!dir.exists) {
    try {
      dir.create({ intermediates: true, idempotent: true });
    } catch {
      // directory might already exist
    }
  }
  return dir;
}

/**
 * Get File handle for a specific Surah audio file.
 * Preserves legacy `surah_{sss}.mp3` naming for Urdu translation audio while keying
 * other Qaris separately so downloads never collide.
 */
function getSurahAudioFile(surahNumber: number, qariId?: string): File {
  const sStr = String(surahNumber).padStart(3, '0');
  const qKey = sanitizeQariKey(qariId);
  const dir = getQuranAudioDir();
  const filename = qKey === 'urdu_translation' ? `surah_${sStr}.mp3` : `surah_${sStr}_${qKey}.mp3`;
  return new File(dir, filename);
}

/**
 * Checks if a Surah audio is already downloaded and present on disk
 */
export async function isSurahAudioDownloaded(surahNumber: number, qariId?: string): Promise<boolean> {
  try {
    const file = getSurahAudioFile(surahNumber, qariId);
    return Boolean(file.exists && file.size && file.size > 1024);
  } catch {
    return false;
  }
}

/**
 * Returns playable audio URI: local file:// URI if downloaded for the given Qari, otherwise remote CDN URL
 */
export async function getPlayableSurahAudioUri(
  surahNumber: number,
  qariId?: string,
  remoteFallbackUrl?: string | null,
): Promise<{ uri: string; isOffline: boolean }> {
  const qKey = sanitizeQariKey(qariId);
  const isDownloaded = await isSurahAudioDownloaded(surahNumber, qKey);
  if (isDownloaded) {
    const file = getSurahAudioFile(surahNumber, qKey);
    return { uri: file.uri, isOffline: true };
  }
  return { uri: remoteFallbackUrl || getFullSurahUrduAudioUrl(surahNumber), isOffline: false };
}

/**
 * Gets the size in Megabytes of a downloaded Surah
 */
export async function getSurahAudioSizeMb(surahNumber: number, qariId?: string): Promise<number> {
  try {
    const file = getSurahAudioFile(surahNumber, qariId);
    if (file.exists && typeof file.size === 'number') {
      return Number((file.size / (1024 * 1024)).toFixed(1));
    }
    return 0;
  } catch {
    return 0;
  }
}

/**
 * Downloads a complete Surah audio file with progress callbacks (0% to 100%)
 */
export async function downloadSurahAudio(
  surahNumber: number,
  surahName: string,
  onProgress?: (progressPercent: number) => void,
  options?: { qariId?: string; remoteUrl?: string | null },
): Promise<DownloadedSurahMeta> {
  const netCheck = await canDownloadOnCurrentNetwork();
  if (!netCheck.allowed) {
    throw new Error(netCheck.reason || 'Downloads are restricted to Wi-Fi in Settings.');
  }
  const qKey = sanitizeQariKey(options?.qariId);
  const file = getSurahAudioFile(surahNumber, qKey);
  const remoteUrl =
    qKey === 'urdu_translation' || !options?.remoteUrl
      ? getFullSurahUrduAudioUrl(surahNumber)
      : options.remoteUrl;

  try {
    onProgress?.(20);
    let downloadedFile: any;
    try {
      downloadedFile = await File.downloadFileAsync(remoteUrl, file, { idempotent: true });
    } catch (primaryErr) {
      console.warn(`[QuranDownloader] Audio download failed for Surah ${surahNumber} (${qKey}):`, primaryErr);
      throw new Error(`Audio for Surah ${surahNumber} is temporarily unavailable. Please try again later.`);
    }
    onProgress?.(85);

    if (!downloadedFile.exists || !downloadedFile.size || downloadedFile.size < 1024) {
      throw new Error('Audio file verification failed after download (incomplete or invalid file).');
    }

    const sizeBytes = downloadedFile.size || 0;
    const sizeMb = Number((sizeBytes / (1024 * 1024)).toFixed(1));

    const meta: DownloadedSurahMeta = {
      surahNumber,
      surahName,
      qariId: qKey,
      sizeBytes,
      sizeMb,
      downloadedAt: Date.now(),
      localUri: downloadedFile.uri,
    };

    // Update AsyncStorage Index
    await saveToDownloadedIndex(meta);

    onProgress?.(100);
    return meta;
  } catch (err: any) {
    onProgress?.(0);
    // Cleanup if incomplete
    try {
      if (file.exists) file.delete();
    } catch {}
    throw new Error(err?.message || `Failed to download audio for Surah ${surahNumber}`);
  }
}

/**
 * Deletes a downloaded Surah audio from device to free disk space
 */
export async function deleteDownloadedSurahAudio(surahNumber: number, qariId?: string): Promise<void> {
  try {
    const qKey = sanitizeQariKey(qariId);
    const file = getSurahAudioFile(surahNumber, qKey);
    if (file.exists) {
      file.delete();
    }
    await removeFromDownloadedIndex(surahNumber, qKey);
  } catch (err) {
    console.warn('deleteDownloadedSurahAudio error:', err);
  }
}

/**
 * Helper: Save metadata entry to downloaded index
 */
async function saveToDownloadedIndex(meta: DownloadedSurahMeta): Promise<void> {
  try {
    const existing = await getAllDownloadedSurahs();
    const metaQKey = sanitizeQariKey(meta.qariId);
    const filtered = existing.filter(
      (item) => !(item.surahNumber === meta.surahNumber && sanitizeQariKey(item.qariId) === metaQKey)
    );
    const updated = [meta, ...filtered];
    await AsyncStorage.setItem(DOWNLOADED_SURAHS_INDEX_KEY, JSON.stringify(updated));
  } catch (err) {
    console.warn('saveToDownloadedIndex error:', err);
  }
}

/**
 * Helper: Remove metadata entry from downloaded index
 */
async function removeFromDownloadedIndex(surahNumber: number, qariId?: string): Promise<void> {
  try {
    const existing = await getAllDownloadedSurahs();
    const qKey = sanitizeQariKey(qariId);
    const updated = existing.filter(
      (item) => !(item.surahNumber === surahNumber && sanitizeQariKey(item.qariId) === qKey)
    );
    await AsyncStorage.setItem(DOWNLOADED_SURAHS_INDEX_KEY, JSON.stringify(updated));
  } catch (err) {
    console.warn('removeFromDownloadedIndex error:', err);
  }
}

/**
 * Retrieves all currently indexed downloaded Surahs
 */
export async function getAllDownloadedSurahs(): Promise<DownloadedSurahMeta[]> {
  try {
    const raw = await AsyncStorage.getItem(DOWNLOADED_SURAHS_INDEX_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

/**
 * Calculates total storage consumed by all downloaded Surah audio files
 */
export async function getTotalOfflineStorageMb(): Promise<number> {
  const surahs = await getAllDownloadedSurahs();
  const total = surahs.reduce((sum, item) => sum + (item.sizeMb || 0), 0);
  return Number(total.toFixed(1));
}
