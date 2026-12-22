/**
 * offlineAudioCache.ts — Phase 41
 * Manages local caching and offline storage of Madrasa class audio recordings
 * using modern Expo FileSystem (Paths, File, Directory).
 */
import { Paths, File, Directory } from 'expo-file-system';

function getRecordingsDir(): Directory {
  const dir = new Directory(Paths.document, 'mslb_recordings');
  if (!dir.exists) {
    try {
      dir.create({ intermediates: true, idempotent: true });
    } catch {
      // directory might already exist
    }
  }
  return dir;
}

function getRecordingFile(recordingId: string, orgId?: string): File {
  const safeOrg = orgId ? `${orgId.replace(/[^a-zA-Z0-9_-]/g, '_')}__` : '';
  const safeId = recordingId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const dir = getRecordingsDir();
  return new File(dir, `${safeOrg}${safeId}.m4a`);
}

/**
 * Get the local file path for a given recording ID (optionally scoped to organization)
 */
export function getLocalAudioUri(recordingId: string, orgId?: string): string {
  const file = getRecordingFile(recordingId, orgId);
  return file.uri;
}

/**
 * Checks if a recording has been downloaded to local device storage
 */
export async function isAudioCached(recordingId: string, orgId?: string): Promise<boolean> {
  try {
    const file = getRecordingFile(recordingId, orgId);
    if (file.exists && file.size > 0) return true;
    // Backward-compatible fallback check for legacy unscoped cached file when orgId is provided
    if (orgId) {
      const legacy = getRecordingFile(recordingId);
      return Boolean(legacy.exists && legacy.size > 0);
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Returns the playable URI (local file:// if cached, otherwise remote https:// URL)
 */
export async function getPlayableAudioUri(recordingId: string, remoteUrl: string, orgId?: string): Promise<string> {
  try {
    const scopedFile = getRecordingFile(recordingId, orgId);
    if (scopedFile.exists && scopedFile.size > 0) {
      return scopedFile.uri;
    }
    if (orgId) {
      const legacyFile = getRecordingFile(recordingId);
      if (legacyFile.exists && legacyFile.size > 0) {
        return legacyFile.uri;
      }
    }
  } catch {
    // fall through to remote URL
  }
  return remoteUrl;
}

/**
 * Downloads a recording file to device storage with progress tracking
 */
export async function downloadAudioForOffline(
  recordingId: string,
  remoteUrl: string,
  onProgress?: (percent: number) => void,
  orgId?: string
): Promise<string> {
  const file = getRecordingFile(recordingId, orgId);
  onProgress?.(10);

  try {
    onProgress?.(30);
    const downloadedFile = await File.downloadFileAsync(remoteUrl, file, { idempotent: true });
    onProgress?.(90);

    if (!downloadedFile.exists) {
      throw new Error('Download failed: file not written to storage.');
    }

    onProgress?.(100);
    return downloadedFile.uri;
  } catch (err: any) {
    onProgress?.(0);
    try {
      if (file.exists) {
        file.delete();
      }
    } catch {
      // ignore cleanup errors
    }
    throw new Error(err?.message || 'Failed to download audio recording.');
  }
}

/**
 * Deletes a cached recording from local device storage to free up disk space
 */
export async function deleteCachedAudio(recordingId: string, orgId?: string): Promise<void> {
  try {
    const file = getRecordingFile(recordingId, orgId);
    if (file.exists) {
      file.delete();
    }
    if (orgId) {
      const legacy = getRecordingFile(recordingId);
      if (legacy.exists) {
        legacy.delete();
      }
    }
  } catch {
    // best-effort cleanup
  }
}

/**
 * Purges ALL cached offline recordings on sign-out, account switch, or org switch
 * so Purdah-protected class audio never leaks across sessions or accounts.
 */
export async function purgeAllCachedRecordings(): Promise<void> {
  try {
    const dir = new Directory(Paths.document, 'mslb_recordings');
    if (dir.exists) {
      dir.delete();
    }
  } catch (err) {
    console.warn('[OfflineAudioCache] Error purging cached recordings:', err);
  }
}

/**
 * Gets the size in Megabytes of a downloaded file
 */
export async function getCachedAudioSizeMb(recordingId: string, orgId?: string): Promise<number> {
  try {
    let file = getRecordingFile(recordingId, orgId);
    if ((!file.exists || typeof file.size !== 'number') && orgId) {
      file = getRecordingFile(recordingId);
    }
    if (file.exists && typeof file.size === 'number') {
      return Number((file.size / (1024 * 1024)).toFixed(1));
    }
    return 0;
  } catch {
    return 0;
  }
}
