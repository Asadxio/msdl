import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Paths, Directory, File } from 'expo-file-system';
import { goBackOrReplace } from '@/lib/navigation';
import { useDesignTokens } from '@/theme/designSystem';
import { AppHeader, AppCard, StatusPill, ConfirmSheet, useToast } from '@/components/ui';
import {
  getAppStorageBreakdown,
  clearQuranAudioStorage,
  clearAppCacheDirectory,
  formatBytes,
  type StorageBreakdown,
} from '@/lib/storageCleaner';
import {
  getAllDownloadedSurahs,
  deleteDownloadedSurahAudio,
  type DownloadedSurahMeta,
} from '@/lib/quranAudioDownloader';
import { getWifiOnlyDownloads, setWifiOnlyDownloads } from '@/lib/downloadPreferences';
import { purgeAllCachedRecordings } from '@/lib/offlineAudioCache';

interface CachedRecordingsStats {
  count: number;
  bytes: number;
}

interface CachedPdfStats {
  count: number;
  bytes: number;
}

function inspectCachedPdfs(): CachedPdfStats {
  let count = 0;
  let bytes = 0;
  try {
    // Only inspect Paths.document here — Paths.cache PDFs are already counted inside totalDisposableBytes.
    const dirs = [Paths.document];
    for (const dir of dirs) {
      if (!dir?.exists) continue;
      for (const item of dir.list()) {
        if (item instanceof File && item.exists && item.name.toLowerCase().endsWith('.pdf')) {
          count += 1;
          bytes += item.size || 0;
        }
      }
    }
  } catch {
    // Non-fatal on environments without directory access
  }
  return { count, bytes };
}

function purgeCachedPdfs(): number {
  let freedBytes = 0;
  try {
    // Only inspect Paths.document here — Paths.cache PDFs are already counted inside totalDisposableBytes.
    const dirs = [Paths.document];
    for (const dir of dirs) {
      if (!dir?.exists) continue;
      for (const item of dir.list()) {
        if (item instanceof File && item.exists && item.name.toLowerCase().endsWith('.pdf')) {
          freedBytes += item.size || 0;
          item.delete();
        }
      }
    }
  } catch {
    // Ignore locked/missing items
  }
  return freedBytes;
}

function inspectSandboxedRecordings(): CachedRecordingsStats {
  let count = 0;
  let bytes = 0;
  try {
    const dir = new Directory(Paths.document, 'mslb_recordings');
    if (dir.exists) {
      for (const item of dir.list()) {
        if (item instanceof File && item.exists) {
          count += 1;
          bytes += item.size || 0;
        }
      }
    }
  } catch {
    // Non-fatal on environments without directory access
  }
  return { count, bytes };
}

export default function OfflineDownloadsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, radius, typography } = useDesignTokens();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [breakdown, setBreakdown] = useState<StorageBreakdown | null>(null);
  const [surahs, setSurahs] = useState<DownloadedSurahMeta[]>([]);
  const [recStats, setRecStats] = useState<CachedRecordingsStats>({ count: 0, bytes: 0 });
  const [pdfStats, setPdfStats] = useState<CachedPdfStats>({ count: 0, bytes: 0 });
  const [pendingAction, setPendingAction] = useState<null | 'all-quran' | 'recordings' | 'pdfs' | 'cache'>(null);
  const [working, setWorking] = useState(false);
  const [wifiOnly, setWifiOnly] = useState(false);

  useEffect(() => {
    void getWifiOnlyDownloads().then(setWifiOnly);
  }, []);

  const loadStats = useCallback(async () => {
    setLoading(true);
    try {
      const [storage, downloadedSurahs] = await Promise.all([
        getAppStorageBreakdown(),
        getAllDownloadedSurahs(),
      ]);
      setBreakdown(storage);
      setSurahs(downloadedSurahs);
      setRecStats(inspectSandboxedRecordings());
      setPdfStats(inspectCachedPdfs());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const handleDeleteSurah = async (surah: DownloadedSurahMeta) => {
    await deleteDownloadedSurahAudio(surah.surahNumber, surah.qariId);
    showToast({ type: 'success', message: `Removed Surah ${surah.surahName} offline audio.` });
    await loadStats();
  };

  const handleConfirmPurge = async () => {
    if (!pendingAction) return;
    setWorking(true);
    try {
      if (pendingAction === 'all-quran') {
        const res = await clearQuranAudioStorage();
        showToast({
          type: 'success',
          message: `Freed ${formatBytes(res.freedBytes)} of offline Quran audio.`,
        });
      } else if (pendingAction === 'recordings') {
        await purgeAllCachedRecordings();
        showToast({
          type: 'success',
          message: 'Removed all app-sandboxed offline Dars recordings.',
        });
      } else if (pendingAction === 'pdfs') {
        const freed = purgeCachedPdfs();
        showToast({
          type: 'success',
          message: `Freed ${formatBytes(freed)} of cached PDF books & documents.`,
        });
      } else if (pendingAction === 'cache') {
        const res = await clearAppCacheDirectory();
        showToast({
          type: 'success',
          message: `Cleared ${formatBytes(res.freedBytes)} of temporary cache.`,
        });
      }
      setPendingAction(null);
      await loadStats();
    } finally {
      setWorking(false);
    }
  };

  const totalBytes = (breakdown?.totalDisposableBytes || 0) + recStats.bytes + pdfStats.bytes;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <AppHeader
        title="Offline Downloads"
        subtitle="Storage Manager"
        onBack={() => goBackOrReplace(router, '/settings')}
        rightElement={
          <TouchableOpacity
            onPress={() => void loadStats()}
            accessibilityRole="button"
            accessibilityLabel="Refresh storage breakdown"
            style={[styles.iconBtn, { backgroundColor: colors.surfaceAlt }]}
          >
            <Ionicons name="refresh" size={18} color={colors.primary} />
          </TouchableOpacity>
        }
      />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 24) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <AppCard tone="emerald" padding={20}>
          <StatusPill label="On-Device Sandboxed" tone="gold" icon="shield-checkmark" />
          <Text style={[typography.display, { color: '#FFFFFF', marginTop: 10 }]}>
            {loading ? 'Calculating…' : formatBytes(totalBytes)}
          </Text>
          <Text style={[typography.body, { color: '#D1FAE5', marginTop: 4 }]}>
            Manage downloaded Quran audio, Purdah-protected Dars recordings, and temporary caches. Bookmarks, progress, and notes are never deleted.
          </Text>
        </AppCard>

        <AppCard padding={16}>
          <View style={styles.sectionHeaderRow}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[typography.h3, { color: colors.textMain }]}>Download on Wi-Fi Only</Text>
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Block new Quran audio downloads on mobile data
              </Text>
            </View>
            <Switch
              value={wifiOnly}
              accessibilityLabel="Download on Wi-Fi only"
              onValueChange={(v) => {
                setWifiOnly(v);
                void setWifiOnlyDownloads(v);
                showToast({
                  type: 'success',
                  message: v ? 'Wi-Fi-only downloads enabled.' : 'Downloads allowed on mobile data and Wi-Fi.',
                });
              }}
              trackColor={{ true: colors.primary }}
            />
          </View>
        </AppCard>

        {loading ? (
          <View style={styles.loaderBox}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <>
            {/* Quran Audio Section */}
            <AppCard padding={16}>
              <View style={styles.sectionHeaderRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.h3, { color: colors.textMain }]}>
                    Quran Audio ({surahs.length} Surahs)
                  </Text>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    {formatBytes(breakdown?.quranAudioBytes || 0)} used
                  </Text>
                </View>
                {surahs.length > 0 ? (
                  <TouchableOpacity
                    onPress={() => setPendingAction('all-quran')}
                    accessibilityRole="button"
                    accessibilityLabel="Clear all Quran audio downloads"
                    style={[styles.dangerChip, { backgroundColor: colors.errorBg, borderRadius: radius.full }]}
                  >
                    <Text style={[styles.dangerChipText, { color: colors.error }]}>Clear All</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              {surahs.length === 0 ? (
                <Text style={[typography.body, { color: colors.textMuted, marginTop: 8 }]}>
                  No Surah audio downloaded yet. Open any Surah in Quran Reader to save it for offline listening.
                </Text>
              ) : (
                <View style={styles.itemList}>
                  {surahs.map((s) => (
                    <View
                      key={`${s.surahNumber}_${s.qariId || 'default'}`}
                      style={[styles.itemRow, { borderTopColor: colors.border }]}
                    >
                      <View style={[styles.numBadge, { backgroundColor: colors.emeraldTint }]}>
                        <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 12 }}>
                          {s.surahNumber}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[typography.bodyMedium, { color: colors.textMain }]}>
                          {s.surahName}
                        </Text>
                        <Text style={[typography.caption, { color: colors.textMuted }]}>
                          {s.sizeMb} MB · Offline ready
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => void handleDeleteSurah(s)}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete offline audio for ${s.surahName}`}
                        style={[styles.trashBtn, { backgroundColor: colors.errorBg }]}
                      >
                        <Ionicons name="trash-outline" size={18} color={colors.error} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}
            </AppCard>

            {/* Sandboxed Dars Recordings Section */}
            <AppCard padding={16}>
              <View style={styles.sectionHeaderRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.h3, { color: colors.textMain }]}>
                    Dars Recordings ({recStats.count})
                  </Text>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    {formatBytes(recStats.bytes)} · App-sandboxed only (Purdah protected)
                  </Text>
                </View>
                {recStats.count > 0 ? (
                  <TouchableOpacity
                    onPress={() => setPendingAction('recordings')}
                    accessibilityRole="button"
                    accessibilityLabel="Remove all offline Dars recordings"
                    style={[styles.dangerChip, { backgroundColor: colors.errorBg, borderRadius: radius.full }]}
                  >
                    <Text style={[styles.dangerChipText, { color: colors.error }]}>Purge</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              <Text style={[typography.caption, { color: colors.textMuted, marginTop: 8 }]}>
                Private class recordings stay isolated inside SUFFAH&apos;s app-private sandbox and are automatically purged when you sign out or switch campuses.
              </Text>
            </AppCard>

            {/* Offline PDFs & Documents Section */}
            <AppCard padding={16}>
              <View style={styles.sectionHeaderRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.h3, { color: colors.textMain }]}>
                    Cached PDFs &amp; Books ({pdfStats.count})
                  </Text>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    {formatBytes(pdfStats.bytes)} · Offline library &amp; Sanad PDFs
                  </Text>
                </View>
                {pdfStats.count > 0 ? (
                  <TouchableOpacity
                    onPress={() => setPendingAction('pdfs')}
                    accessibilityRole="button"
                    accessibilityLabel="Clear cached PDF documents"
                    style={[styles.dangerChip, { backgroundColor: colors.errorBg, borderRadius: radius.full }]}
                  >
                    <Text style={[styles.dangerChipText, { color: colors.error }]}>Clear</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              <Text style={[typography.caption, { color: colors.textMuted, marginTop: 8 }]}>
                Includes locally saved library PDFs and generated Sanad sheets stored within SUFFAH&apos;s app directory.
              </Text>
            </AppCard>

            {/* Temporary Cache Section */}
            <AppCard padding={16}>
              <View style={styles.sectionHeaderRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.h3, { color: colors.textMain }]}>
                    Temporary Cache
                  </Text>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    {formatBytes(breakdown?.cacheBytes || 0)} · {breakdown?.cacheFileCount || 0} cached files
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setPendingAction('cache')}
                  accessibilityRole="button"
                  accessibilityLabel="Clear temporary cache"
                  style={[styles.primaryChip, { backgroundColor: colors.emeraldTint, borderRadius: radius.full }]}
                >
                  <Text style={[styles.primaryChipText, { color: colors.primary }]}>Clear</Text>
                </TouchableOpacity>
              </View>
            </AppCard>
          </>
        )}
      </ScrollView>

      <ConfirmSheet
        visible={pendingAction !== null}
        destructive
        loading={working}
        icon="trash-outline"
        title={
          pendingAction === 'all-quran'
            ? 'Clear Offline Quran Audio?'
            : pendingAction === 'recordings'
              ? 'Purge Offline Dars Audio?'
              : pendingAction === 'pdfs'
                ? 'Clear Cached PDF Documents?'
                : 'Clear Temporary Cache?'
        }
        message={
          pendingAction === 'all-quran'
            ? 'Downloaded Surah MP3 files will be removed. Your bookmarks, Khatam progress, and notes stay safe.'
            : pendingAction === 'recordings'
              ? 'All locally cached class recordings will be removed. You can re-stream authorized lessons anytime.'
              : pendingAction === 'pdfs'
                ? 'Cached PDF files will be deleted from app storage. Online library books remain accessible.'
                : 'Temporary image and network cache files will be freed safely without signing you out.'
        }
        confirmLabel="Remove"
        onCancel={() => setPendingAction(null)}
        onConfirm={() => void handleConfirmPurge()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: 16,
    gap: 14,
  },
  loaderBox: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  itemList: {
    marginTop: 12,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  numBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trashBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  dangerChipText: {
    fontSize: 12,
    fontWeight: '800',
  },
  primaryChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  primaryChipText: {
    fontSize: 12,
    fontWeight: '800',
  },
});
