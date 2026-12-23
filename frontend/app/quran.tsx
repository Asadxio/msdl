import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { goBackOrReplace } from "@/lib/navigation";
import { ScreenRefreshControl } from "@/components/ui";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator, Alert, FlatList, Share, StyleSheet, Text,
  TextInput, TouchableOpacity, View, ScrollView, useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COLORS, RADIUS, SHADOWS, SPACING } from "@/constants/theme";
import { useTheme } from "@/context/ThemeContext";
import { ReadingControlsSheet } from "@/components/ui/ReadingControlsSheet";
import { QURAN_SURAHS, searchSurahs, TOTAL_AYAT, TOTAL_PARAHS, SurahMeta } from "@/constants/quranSurahs";
import {
  loadLastRead, loadKhatamProgress, loadHifzProgress, loadBookmarks,
  toggleParahHifz, KhatamProgress, HifzProgress, QuranBookmark,
  getCachedSurahsList,
} from "@/lib/quranStorage";
import { getDailyAyat, preCacheJuzAmma } from "@/lib/quranApi";
import { getAllDownloadedSurahs, DownloadedSurahMeta } from "@/lib/quranAudioDownloader";
import type { DailyAyatCache } from "@/lib/quranStorage";
import { useToast } from "@/components/ui/ToastProvider";

type ActiveTab = 'surahs' | 'reader' | 'khatam' | 'hifz' | 'daily';

export default function QuranScreen() {
  const router = useRouter();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const isTablet = windowWidth >= 768;
  const tabScrollRef = useRef<ScrollView>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('surahs');
  const [showReadingControls, setShowReadingControls] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filteredSurahs, setFilteredSurahs] = useState<SurahMeta[]>(QURAN_SURAHS);
  const [lastRead, setLastRead] = useState<{ surahNumber: number; ayatNumber: number; surahName: string } | null>(null);
  const [bookmarks, setBookmarks] = useState<QuranBookmark[]>([]);
  const [khatam, setKhatam] = useState<KhatamProgress | null>(null);
  const [hifz, setHifz] = useState<HifzProgress | null>(null);
  const [dailyAyat, setDailyAyat] = useState<DailyAyatCache | null>(null);
  const [loadingDailyAyat, setLoadingDailyAyat] = useState(false);
  const [downloadedSurahIds, setDownloadedSurahIds] = useState<Set<number>>(new Set());
  const [cachedTextSurahIds, setCachedTextSurahIds] = useState<Set<number>>(new Set());
  const [cachingJuzAmma, setCachingJuzAmma] = useState(false);
  const [juzAmmaProgress, setJuzAmmaProgress] = useState<{ done: number; total: number } | null>(null);

  const TAB_ORDER = useMemo<ActiveTab[]>(() => ['surahs', 'reader', 'khatam', 'hifz', 'daily'], []);
  useEffect(() => {
    const idx = TAB_ORDER.indexOf(activeTab);
    if (idx >= 0 && tabScrollRef.current && !isTablet) {
      tabScrollRef.current.scrollTo({ x: Math.max(0, idx * 85 - 30), animated: true });
    }
  }, [activeTab, isTablet, TAB_ORDER]);

  useEffect(() => {
    const init = async () => {
      const [lr, kt, hf, bms, dl, cachedList] = await Promise.all([
        loadLastRead(), loadKhatamProgress(), loadHifzProgress(), loadBookmarks(), getAllDownloadedSurahs(), getCachedSurahsList()
      ]);
      setLastRead(lr);
      setKhatam(kt);
      setHifz(hf);
      setBookmarks(bms);
      setDownloadedSurahIds(new Set(dl.map((d) => d.surahNumber)));
      setCachedTextSurahIds(new Set(cachedList));
    };
    init();
  }, []);

  const handleDownloadJuzAmma = async () => {
    if (cachingJuzAmma) return;
    setCachingJuzAmma(true);
    try {
      const count = await preCacheJuzAmma((done, total) => {
        setJuzAmmaProgress({ done, total });
      });
      const refreshed = await getCachedSurahsList();
      setCachedTextSurahIds(new Set(refreshed));
      showToast({ type: 'success', message: `Juz Amma (${count} Surahs) saved for offline reading.` });
    } catch (err: any) {
      Alert.alert('Download Error', err?.message || 'Failed to cache Juz Amma');
    } finally {
      setCachingJuzAmma(false);
      setJuzAmmaProgress(null);
    }
  };

  useEffect(() => {
    if (activeTab === 'daily' && !dailyAyat) {
      setLoadingDailyAyat(true);
      getDailyAyat().then((a) => { setDailyAyat(a); setLoadingDailyAyat(false); }).catch(() => setLoadingDailyAyat(false));
    }
  }, [activeTab, dailyAyat]);

  const handleSearch = useCallback((q: string) => {
    setSearchQuery(q);
    setFilteredSurahs(searchSurahs(q));
  }, []);

  const handleToggleParah = async (parahNum: number) => {
    const updated = await toggleParahHifz(parahNum);
    setHifz(updated);
  };

  const { refreshing, onRefresh } = usePullToRefresh(async () => {
    const [lr, kt, hf, bms] = await Promise.all([loadLastRead(), loadKhatamProgress(), loadHifzProgress(), loadBookmarks()]);
    setLastRead(lr); setKhatam(kt); setHifz(hf); setBookmarks(bms);
    setDailyAyat(null);
  });

  const khatamPercent = khatam ? Math.min(100, Math.round(((khatam.ayatsRead % TOTAL_AYAT) / TOTAL_AYAT) * 100)) : 0;
  const hifzPercent = hifz ? Math.round((hifz.completedParahs.length / TOTAL_PARAHS) * 100) : 0;

  const renderSurahItem = ({ item }: { item: SurahMeta }) => (
    <TouchableOpacity
      style={styles.surahRow}
      accessibilityRole="button"
      accessibilityLabel={`Surah ${item.number} ${item.englishName}, ${item.totalAyat} verses, Para ${item.parah}, ${item.type}`}
      onPress={() => router.push(('/quran-reader?surah=' + item.number) as any)}
      activeOpacity={0.7}
    >
      <View style={styles.surahNumCircle}>
        <Text style={styles.surahNumText}>{item.number}</Text>
      </View>
      <View style={styles.surahDetailsCol}>
        <View style={styles.surahTitleRow}>
          <Text style={styles.surahEnglishName}>{item.englishName}</Text>
          <Text style={styles.surahArabicName}>{item.arabicName}</Text>
        </View>
        <View style={styles.surahMetaRow}>
          <Text style={styles.surahAyatCount}>{item.totalAyat} Verses • Para {item.parah}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {(downloadedSurahIds.has(item.number) || cachedTextSurahIds.has(item.number)) && (
              <View style={[styles.typeBadge, { backgroundColor: '#E8F5EE' }]}>
                <Ionicons name="cloud-done" size={10} color="#059669" />
                <Text style={[styles.typeBadgeText, { color: '#059669', fontSize: 10, marginLeft: 2 }]}>Offline</Text>
              </View>
            )}
            <View style={[styles.typeBadge, item.type === 'Makki' ? styles.makkiBadge : styles.madaniBadge]}>
              <Text style={[styles.typeBadgeText, item.type === 'Makki' ? styles.makkiBadgeText : styles.madaniBadgeText]}>
                {item.type}
              </Text>
            </View>
          </View>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={16} color="#71817B" />
    </TouchableOpacity>
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.headerRow}>
        <TouchableOpacity style={styles.headerBtn} onPress={() => goBackOrReplace(router)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>القرآن الكريم</Text>
          <Text style={styles.headerSubtitle}>Holy Quran with Roman Urdu & Audio</Text>
        </View>
        <TouchableOpacity
          style={styles.headerBtn}
          onPress={() => setShowReadingControls(true)}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel="Adjust reading preferences"
        >
          <Ionicons name="text-outline" size={20} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* Horizontally Scrollable Responsive Tab Bar */}
      <View style={styles.tabBarWrapper}>
        <ScrollView
          ref={tabScrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.tabBarScroll,
            isTablet && styles.tabBarScrollTablet,
          ]}
          keyboardShouldPersistTaps="handled"
          accessibilityRole="tablist"
        >
          {([
            { id: 'surahs', label: 'Surahs', icon: 'list-outline' },
            { id: 'reader', label: 'Reader', icon: 'book-outline' },
            { id: 'khatam', label: 'Khatam', icon: 'checkmark-circle-outline' },
            { id: 'hifz',   label: 'Hifz',  icon: 'star-outline' },
            { id: 'daily',  label: 'Daily Ayat',   icon: 'sunny-outline' },
          ] as const).map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                style={[
                  styles.tabBtn,
                  isTablet && styles.tabBtnTablet,
                  isSelected && styles.tabBtnSelected,
                ]}
                onPress={() => setActiveTab(tab.id)}
                activeOpacity={0.8}
                accessibilityRole="tab"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${tab.label} tab`}
              >
                <Ionicons name={tab.icon as any} size={15} color={isSelected ? '#032F28' : '#94A3B8'} />
                <Text style={[styles.tabBtnText, isSelected && styles.tabBtnTextSelected]} numberOfLines={1}>{tab.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Tab Content */}
      {activeTab === 'surahs' && (
        <View style={{ flex: 1 }}>
          {/* Prominent Quick-Resume Banner in Surahs list */}
          {lastRead && !searchQuery && (
            <TouchableOpacity
              style={styles.surahLastReadBanner}
              accessibilityRole="button"
              accessibilityLabel={`Resume reading ${lastRead.surahName}, ayah ${lastRead.ayatNumber}`}
              activeOpacity={0.85}
              onPress={() => router.push(('/quran-reader?surah=' + lastRead.surahNumber + '&ayat=' + lastRead.ayatNumber) as any)}
            >
              <View style={styles.surahLastReadIconWrap}>
                <Ionicons name="bookmark" size={18} color="#C6A15B" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.surahLastReadLabel}>جہاں چھوڑا تھا وہیں سے جاری رکھیں</Text>
                <Text style={styles.surahLastReadTitle} numberOfLines={1}>
                  {lastRead.surahName} • آیت #{lastRead.ayatNumber}
                </Text>
              </View>
              <View style={styles.surahLastReadBtn}>
                <Text style={styles.surahLastReadBtnText}>شروع کریں ▶</Text>
              </View>
            </TouchableOpacity>
          )}

          <View style={styles.searchBox}>
            <Ionicons name="search" size={18} color="#71817B" />
            <TextInput
              style={styles.searchInput}
              placeholder="Search Surah (e.g. Yaseen, Baqarah, بقرہ, 36)..."
              placeholderTextColor="#94A3B8"
              value={searchQuery}
              onChangeText={handleSearch}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity
                style={styles.searchClearBtn}
                onPress={() => handleSearch('')}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
              >
                <Ionicons name="close-circle" size={16} color="#94A3B8" />
              </TouchableOpacity>
            )}
          </View>

          {/* 1-Tap Offline Hifz & Juz Amma Pack + Live Radio */}
          {!searchQuery && (
            <>
              <TouchableOpacity
                style={[
                  styles.surahLastReadBanner,
                  { backgroundColor: '#043C32', borderColor: 'rgba(200,168,78,0.45)', marginBottom: 8 },
                ]}
                activeOpacity={0.85}
                onPress={() => router.push('/islamic-radio' as any)}
                accessibilityRole="button"
                accessibilityLabel="Open Live Islamic Radio"
              >
                <View style={styles.surahLastReadIconWrap}>
                  <Ionicons name="radio" size={18} color="#C6A15B" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.surahLastReadLabel}>إذاعة القرآن الكريم • 24/7 LIVE</Text>
                  <Text style={styles.surahLastReadTitle} numberOfLines={1}>
                    Live Haramain, Urdu & Qari Radio
                  </Text>
                </View>
                <View style={styles.surahLastReadBtn}>
                  <Text style={styles.surahLastReadBtnText}>Listen ▶</Text>
                </View>
              </TouchableOpacity>

              <View style={styles.offlinePackBanner}>
              <View style={styles.offlinePackIconBox}>
                <Ionicons name="cloud-download-outline" size={18} color="#075B49" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.offlinePackTitle}>Juz Amma Offline Pack (پارہ 30 مکمل)</Text>
                <Text style={styles.offlinePackSub}>
                  {cachingJuzAmma && juzAmmaProgress
                    ? `Caching: ${juzAmmaProgress.done}/${juzAmmaProgress.total} Surahs...`
                    : '1-Tap: Save all 37 Surahs of Juz 30 for offline Hifz'}
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.offlinePackBtn, cachingJuzAmma && { opacity: 0.6 }]}
                onPress={handleDownloadJuzAmma}
                disabled={cachingJuzAmma}
                hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                accessibilityRole="button"
                accessibilityLabel="Download Juz Amma offline pack"
              >
                {cachingJuzAmma ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.offlinePackBtnText}>محفوظ کریں</Text>
                )}
              </TouchableOpacity>
            </View>
            </>
          )}
          <FlatList
            data={filteredSurahs}
            keyExtractor={(item) => item.number.toString()}
            renderItem={renderSurahItem}
            contentContainerStyle={{ paddingHorizontal: SPACING.md, paddingBottom: insets.bottom + 20 }}
            showsVerticalScrollIndicator={false}
            refreshControl={<ScreenRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Ionicons name="search-outline" size={40} color="#94A3B8" />
                <Text style={styles.emptyText}>No Surah found</Text>
              </View>
            }
          />
        </View>
      )}

      {activeTab === 'reader' && (
        <ScrollView contentContainerStyle={[styles.tabContent, { paddingBottom: insets.bottom + 20 }]}>
          {lastRead ? (
            <View style={styles.lastReadCard}>
              <View style={styles.lastReadIcon}><Ionicons name="bookmark" size={24} color="#C6A15B" /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.lastReadLabel}>Last Read Position:</Text>
                <Text style={styles.lastReadSurah}>{lastRead.surahName}</Text>
                <Text style={styles.lastReadAyat}>Ayat #{lastRead.ayatNumber}</Text>
              </View>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Resume reading ${lastRead.surahName}, ayah ${lastRead.ayatNumber}`}
                style={styles.resumeBtn}
                onPress={() => router.push(('/quran-reader?surah=' + lastRead.surahNumber + '&ayat=' + lastRead.ayatNumber) as any)}
              >
                <Text style={styles.resumeBtnText}>Resume ▶</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.noLastReadCard}>
              <Ionicons name="book-outline" size={48} color="#C6A15B" />
              <Text style={styles.noLastReadTitle}>Start Reciting Quran</Text>
              <Text style={styles.noLastReadSubtitle}>Select a Surah from the Surahs tab to start reading</Text>
            </View>
          )}
          {/* Bookmarked Ayahs Section (2.1) */}
          {bookmarks.length > 0 && (
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={styles.sectionLabel}>محفوظ شدہ آیات (Bookmarked Ayahs)</Text>
                <View style={styles.bookmarkCountBadge}>
                  <Text style={styles.bookmarkCountText}>{bookmarks.length}</Text>
                </View>
              </View>
              {bookmarks.slice(0, 10).map((bm) => (
                <TouchableOpacity
                  key={`${bm.surahNumber}_${bm.ayatNumber}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Open bookmark ${bm.surahName}, ayah ${bm.ayatNumber}`}
                  style={styles.bookmarkCard}
                  activeOpacity={0.8}
                  onPress={() => router.push(('/quran-reader?surah=' + bm.surahNumber + '&ayat=' + bm.ayatNumber) as any)}
                >
                  <View style={styles.bookmarkBadge}>
                    <Ionicons name="bookmark" size={16} color="#C6A15B" />
                    <Text style={styles.bookmarkAyatNum}>#{bm.ayatNumber}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bookmarkSurahName}>{bm.surahName}</Text>
                    {bm.arabicText ? (
                      <Text style={styles.bookmarkArabicSnippet} numberOfLines={1}>
                        {bm.arabicText}
                      </Text>
                    ) : null}
                  </View>
                  <Ionicons name="chevron-forward" size={16} color="#C6A15B" />
                </TouchableOpacity>
              ))}
            </View>
          )}

          <Text style={styles.sectionLabel}>Frequently Read Surahs</Text>
          {[1, 36, 55, 67, 112, 113, 114].map((num) => {
            const s = QURAN_SURAHS[num - 1];
            return (
              <TouchableOpacity
                key={num}
                accessibilityRole="button"
                accessibilityLabel={`Open Surah ${s.englishName}, ${s.totalAyat} verses`}
                style={styles.quickSurahRow}
                onPress={() => router.push(('/quran-reader?surah=' + num) as any)}
              >
                <Text style={styles.quickSurahNum}>{num}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.quickSurahArabic}>{s.arabicName}</Text>
                  <Text style={styles.quickSurahEn}>{s.englishName} • {s.totalAyat} Verses</Text>
                </View>
                <Ionicons name="chevron-forward" size={14} color="#94A3B8" />
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {activeTab === 'khatam' && khatam && (
        <ScrollView contentContainerStyle={[styles.tabContent, { paddingBottom: insets.bottom + 20 }]}>
          <View style={styles.khatamHeroCard}>
            <View style={styles.progressRingOuter}>
              <View style={styles.progressRingInner}>
                <Text style={styles.progressPercent}>{khatamPercent}%</Text>
                <Text style={styles.progressLabel}>Done</Text>
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.khatamTitle}>Quran Khatam Tracker</Text>
              <Text style={styles.khatamStat}>{khatam.ayatsRead % TOTAL_AYAT} / {TOTAL_AYAT} Verses Read</Text>
              <Text style={styles.khatamStat}>Completed Khatams: {khatam.completions}x</Text>
            </View>
          </View>
          <View style={styles.khatamInfoRow}>
            <View style={styles.khatamInfoCard}>
              <Ionicons name="flame-outline" size={20} color="#EA580C" />
              <Text style={styles.khatamInfoNum}>{Math.floor((Date.now() - khatam.startedAt) / 86400000)}</Text>
              <Text style={styles.khatamInfoLabel}>Days Active</Text>
            </View>
            <View style={styles.khatamInfoCard}>
              <Ionicons name="trophy-outline" size={20} color="#C6A15B" />
              <Text style={styles.khatamInfoNum}>{khatam.completions}</Text>
              <Text style={styles.khatamInfoLabel}>Khatams</Text>
            </View>
            <View style={styles.khatamInfoCard}>
              <Ionicons name="book-outline" size={20} color="#075B49" />
              <Text style={styles.khatamInfoNum}>{khatam.ayatsRead}</Text>
              <Text style={styles.khatamInfoLabel}>Total Verses</Text>
            </View>
          </View>
          <Text style={styles.khatamTip}>💡 Reading ayats in the Quran Reader automatically increases this tracker.</Text>
        </ScrollView>
      )}

      {activeTab === 'hifz' && hifz && (
        <ScrollView contentContainerStyle={[styles.tabContent, { paddingBottom: insets.bottom + 20 }]}>
          <View style={styles.hifzHeader}>
            <Text style={styles.hifzTitle}>Hifz Tracker — {hifz.completedParahs.length}/{TOTAL_PARAHS} Paras Memorized</Text>
            <View style={styles.hifzProgressBar}>
              <View style={[styles.hifzProgressFill, { width: (hifzPercent + '%') as any }]} />
            </View>
            <Text style={styles.hifzPercent}>{hifzPercent}% Completed</Text>
          </View>
          {Array.from({ length: 30 }, (_, i) => i + 1).map((paraNum) => {
            const done = hifz.completedParahs.includes(paraNum);
            return (
              <TouchableOpacity
                key={paraNum}
                accessibilityRole="checkbox"
                accessibilityLabel={`Para ${paraNum} memorized`}
                accessibilityState={{ checked: done }}
                style={[styles.paraRow, done && styles.paraRowDone]}
                onPress={() => handleToggleParah(paraNum)}
                activeOpacity={0.8}
              >
                <View style={[styles.paraNumCircle, done && styles.paraNumCircleDone]}>
                  <Text style={[styles.paraNumText, done && { color: '#FFFFFF' }]}>{paraNum}</Text>
                </View>
                <Text style={[styles.paraLabel, done && { color: '#075B49', fontWeight: '800' }]}>
                  Para {paraNum} (پارہ {paraNum})
                </Text>
                <Ionicons
                  name={done ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={done ? '#075B49' : '#E7E4DA'}
                />
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {activeTab === 'daily' && (
        <ScrollView contentContainerStyle={[styles.tabContent, { paddingBottom: insets.bottom + 20 }]}>
          {loadingDailyAyat ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color="#C6A15B" />
              <Text style={styles.loadingText}>Loading Daily Ayat...</Text>
            </View>
          ) : dailyAyat ? (
            <>
              <View style={styles.dailyBadge}>
                <Ionicons name="sunny" size={16} color="#C6A15B" />
                <Text style={styles.dailyBadgeText}>Daily Ayat — {new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
              </View>
              <View style={styles.dailyAyatCard}>
                <Text style={styles.dailyArabic}>{dailyAyat.arabic}</Text>
                <View style={styles.divider} />
                <Text style={styles.dailyRoman}>{dailyAyat.roman}</Text>
                <View style={styles.divider} />
                <Text style={styles.dailyUrdu}>{dailyAyat.urduMeaning}</Text>
                <Text style={styles.dailySurahRef}>— {dailyAyat.surahName}, Ayat #{dailyAyat.ayatNumber}</Text>
              </View>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Share daily ayat from ${dailyAyat.surahName}`}
                style={styles.shareBtn}
                onPress={() => Share.share({ message: dailyAyat.arabic + '\n\n' + dailyAyat.roman + '\n\n' + dailyAyat.urduMeaning + '\n\n— ' + dailyAyat.surahName + ' (' + dailyAyat.ayatNumber + ')\n\nSUFFAH — Digital Madrasa' })}
              >
                <Ionicons name="share-social-outline" size={18} color="#FFFFFF" />
                <Text style={styles.shareBtnText}>Share on WhatsApp / Social</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Read full Surah ${dailyAyat.surahName}`}
                style={styles.readFullBtn}
                onPress={() => router.push(('/quran-reader?surah=' + dailyAyat.surahNumber + '&ayat=' + dailyAyat.ayatNumber) as any)}
              >
                <Ionicons name="book-outline" size={18} color="#075B49" />
                <Text style={styles.readFullBtnText}>Read Full Surah</Text>
              </TouchableOpacity>
            </>
          ) : (
            <View style={styles.loadingBox}>
              <Ionicons name="wifi-outline" size={40} color="#94A3B8" />
              <Text style={styles.loadingText}>Could not load daily ayat</Text>
            </View>
          )}
        </ScrollView>
      )}

      <ReadingControlsSheet
        visible={showReadingControls}
        onClose={() => setShowReadingControls(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#032F28' },
  headerRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.md, paddingBottom: 10, gap: 12 },
  headerBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '900', color: '#C6A15B' },
  headerSubtitle: { fontSize: 11, color: '#FFFFFF', fontWeight: '500', marginTop: 2 },
  tabBarWrapper: {
    marginHorizontal: SPACING.md,
    marginBottom: 12,
  },
  tabBarScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.25)',
    borderRadius: RADIUS.lg,
    padding: 4,
    gap: 6,
  },
  tabBarScrollTablet: {
    minWidth: '100%',
    justifyContent: 'space-between',
  },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: RADIUS.md,
    minHeight: 44,
    minWidth: 78,
    gap: 6,
  },
  tabBtnTablet: {
    flex: 1,
    minWidth: 100,
  },
  tabBtnSelected: {
    backgroundColor: '#C6A15B',
    ...SHADOWS.card,
  },
  tabBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#94A3B8',
  },
  tabBtnTextSelected: {
    color: '#032F28',
    fontWeight: '900',
  },
  tabContent: { padding: SPACING.md, gap: 14 },
  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', marginHorizontal: SPACING.md, marginBottom: 12, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, gap: 10 },
  searchInput: { flex: 1, fontSize: 14, color: '#17332C' },
  searchClearBtn: { padding: 4, alignItems: 'center', justifyContent: 'center' },
  surahRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', paddingHorizontal: 16, paddingVertical: 14, borderRadius: 16, marginBottom: 10, gap: 14, borderWidth: 1, borderColor: '#F0ECE1' },
  surahNumCircle: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#E8F5EE', alignItems: 'center', justifyContent: 'center' },
  surahNumText: { fontSize: 14, fontWeight: '900', color: '#075B49' },
  surahDetailsCol: { flex: 1, gap: 4 },
  surahTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  surahEnglishName: { fontSize: 15, fontWeight: '800', color: '#17332C' },
  surahArabicName: { fontSize: 18, fontWeight: '800', color: '#075B49', writingDirection: 'rtl' },
  surahMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  surahAyatCount: { fontSize: 12, color: '#71817B', fontWeight: '500' },
  typeBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  makkiBadge: { backgroundColor: '#FEF3C7' },
  madaniBadge: { backgroundColor: '#EEF2FF' },
  typeBadgeText: { fontSize: 10, fontWeight: '800' },
  makkiBadgeText: { color: '#B45309' },
  madaniBadgeText: { color: '#4338CA' },
  emptyBox: { alignItems: 'center', paddingVertical: 60, gap: 12 },
  emptyText: { color: '#94A3B8', fontSize: 14 },
  lastReadCard: { backgroundColor: '#043C32', borderRadius: RADIUS.xl, padding: SPACING.md, flexDirection: 'row', alignItems: 'center', gap: 14, borderWidth: 1.5, borderColor: '#C6A15B' },
  lastReadIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(200,168,78,0.15)', alignItems: 'center', justifyContent: 'center' },
  lastReadLabel: { fontSize: 11, color: '#94A3B8', fontWeight: '600' },
  lastReadSurah: { fontSize: 18, fontWeight: '900', color: '#FFFFFF' },
  lastReadAyat: { fontSize: 12, color: '#C6A15B', fontWeight: '700' },
  resumeBtn: { backgroundColor: '#C6A15B', borderRadius: RADIUS.lg, paddingHorizontal: 14, paddingVertical: 10 },
  resumeBtnText: { fontSize: 12, fontWeight: '800', color: '#032F28' },
  noLastReadCard: { backgroundColor: '#043C32', borderRadius: RADIUS.xl, padding: SPACING.xl, alignItems: 'center', gap: 12 },
  noLastReadTitle: { fontSize: 16, fontWeight: '800', color: '#FFFFFF' },
  noLastReadSubtitle: { fontSize: 12, color: '#94A3B8', textAlign: 'center' },
  sectionLabel: { fontSize: 12, fontWeight: '900', color: '#C6A15B', textTransform: 'uppercase', letterSpacing: 0.5 },
  quickSurahRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: RADIUS.lg, padding: SPACING.md, gap: 12 },
  quickSurahNum: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#043C32', textAlign: 'center', lineHeight: 32, color: '#C6A15B', fontWeight: '900', fontSize: 12 },
  quickSurahArabic: { fontSize: 14, fontWeight: '800', color: '#17332C' },
  quickSurahEn: { fontSize: 11, color: '#71817B', marginTop: 2 },
  khatamHeroCard: { backgroundColor: '#043C32', borderRadius: RADIUS.xl, padding: SPACING.lg, flexDirection: 'row', alignItems: 'center', gap: 20, borderWidth: 1.5, borderColor: '#C6A15B' },
  progressRingOuter: { width: 80, height: 80, borderRadius: 40, borderWidth: 6, borderColor: '#C6A15B', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(200,168,78,0.1)' },
  progressRingInner: { alignItems: 'center' },
  progressPercent: { fontSize: 18, fontWeight: '900', color: '#C6A15B' },
  progressLabel: { fontSize: 10, color: '#FFFFFF', fontWeight: '700' },
  khatamTitle: { fontSize: 18, fontWeight: '900', color: '#FFFFFF' },
  khatamStat: { fontSize: 12, color: '#C6A15B', fontWeight: '700', marginTop: 4 },
  khatamInfoRow: { flexDirection: 'row', gap: 10 },
  khatamInfoCard: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: RADIUS.lg, padding: 12, alignItems: 'center', gap: 4 },
  khatamInfoNum: { fontSize: 22, fontWeight: '900', color: '#075B49' },
  khatamInfoLabel: { fontSize: 10, color: '#71817B', fontWeight: '700', textAlign: 'center' },
  khatamTip: { backgroundColor: 'rgba(200,168,78,0.1)', borderRadius: RADIUS.lg, padding: SPACING.md, fontSize: 11, color: '#C6A15B', borderWidth: 1, borderColor: 'rgba(200,168,78,0.3)' },
  hifzHeader: { backgroundColor: '#043C32', borderRadius: RADIUS.xl, padding: SPACING.md, gap: 8, borderWidth: 1, borderColor: '#C6A15B', alignItems: 'center' },
  hifzTitle: { fontSize: 15, fontWeight: '800', color: '#FFFFFF' },
  hifzProgressBar: { width: '100%', height: 8, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 4, overflow: 'hidden' },
  hifzProgressFill: { height: '100%', backgroundColor: '#C6A15B', borderRadius: 4 },
  hifzPercent: { fontSize: 12, color: '#C6A15B', fontWeight: '700' },
  paraRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: RADIUS.lg, paddingHorizontal: SPACING.md, paddingVertical: 12, gap: 14 },
  paraRowDone: { backgroundColor: '#E8F5EE' },
  paraNumCircle: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F0ECE1', alignItems: 'center', justifyContent: 'center' },
  paraNumCircleDone: { backgroundColor: '#075B49' },
  paraNumText: { fontSize: 13, fontWeight: '800', color: '#17332C' },
  paraLabel: { flex: 1, fontSize: 14, fontWeight: '700', color: '#334155' },
  dailyBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(200,168,78,0.15)', borderRadius: RADIUS.full, paddingHorizontal: 14, paddingVertical: 6, alignSelf: 'center', borderWidth: 1, borderColor: 'rgba(200,168,78,0.3)' },
  dailyBadgeText: { fontSize: 12, fontWeight: '700', color: '#C6A15B' },
  dailyAyatCard: { backgroundColor: '#FFFFFF', borderRadius: RADIUS.xl, padding: SPACING.lg, gap: 12 },
  dailyArabic: { fontSize: 26, fontWeight: '700', color: '#17332C', textAlign: 'right', lineHeight: 44, writingDirection: 'rtl' },
  divider: { height: 1, backgroundColor: '#F0ECE1' },
  dailyRoman: { fontSize: 15, fontStyle: 'italic', color: '#4F46E5', lineHeight: 24 },
  dailyUrdu: { fontSize: 16, color: '#334155', textAlign: 'right', lineHeight: 28, writingDirection: 'rtl' },
  dailySurahRef: { fontSize: 12, color: '#71817B', fontWeight: '600', textAlign: 'right' },
  shareBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#25D366', borderRadius: RADIUS.lg, padding: 14, gap: 8 },
  shareBtnText: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },
  readFullBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#E8F5EE', borderRadius: RADIUS.lg, padding: 14, gap: 8, borderWidth: 1, borderColor: '#075B49' },
  readFullBtnText: { fontSize: 14, fontWeight: '800', color: '#075B49' },
  loadingBox: { alignItems: 'center', paddingVertical: 60, gap: 14 },
  loadingText: { color: '#94A3B8', fontSize: 14, fontWeight: '600' },
  surahLastReadBanner: {
    marginHorizontal: SPACING.md,
    marginBottom: 10,
    backgroundColor: '#043C32',
    borderRadius: 14,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1.5,
    borderColor: '#C6A15B',
  },
  surahLastReadIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(200,168,78,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  surahLastReadLabel: {
    fontSize: 10,
    color: '#94A3B8',
    fontWeight: '600',
    writingDirection: 'rtl',
  },
  surahLastReadTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 2,
  },
  surahLastReadBtn: {
    backgroundColor: '#C6A15B',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.md,
  },
  surahLastReadBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#032F28',
  },
  bookmarkCountBadge: {
    backgroundColor: '#C6A15B',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  bookmarkCountText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#032F28',
  },
  bookmarkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.lg,
    padding: 12,
    gap: 12,
    borderWidth: 1,
    borderColor: '#F0ECE1',
  },
  bookmarkBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#043C32',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.md,
  },
  bookmarkAyatNum: {
    fontSize: 11,
    fontWeight: '800',
    color: '#C6A15B',
  },
  bookmarkSurahName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#17332C',
  },
  bookmarkArabicSnippet: {
    fontSize: 13,
    color: '#075B49',
    fontWeight: '600',
    marginTop: 2,
  },
  offlinePackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: SPACING.md,
    marginBottom: 10,
    backgroundColor: '#F0FDF4',
    borderRadius: RADIUS.lg,
    padding: 10,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    gap: 10,
  },
  offlinePackIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  offlinePackTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#075B49',
  },
  offlinePackSub: {
    fontSize: 10.5,
    color: '#075B49',
    marginTop: 1,
  },
  offlinePackBtn: {
    backgroundColor: '#075B49',
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 70,
  },
  offlinePackBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
});
