import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { goBackOrReplace } from '@/lib/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Share, StyleSheet,
  Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Audio, type AudioSound } from '@/lib/audioEngine';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import {
  QURAN_READING_THEMES,
  QuranAyatRow,
  type QuranReadingThemeId,
} from '@/components/quran/QuranAyatRow';
import { useGlobalAudio } from '@/context/GlobalAudioContext';
import { claimAudioFocus, releaseAudioFocus } from '@/lib/audioCoordinator';
import {
  fetchSurah, QuranAyat, SurahData,
  getAyatAudioUrl, getFullSurahUrduAudioUrl,
} from '@/lib/quranApi';
import {
  AyahTiming,
  CURATED_QARIS,
  DEFAULT_TAFSIR_EDITION_SLUG,
  QuranReciter,
  canQariPlayPerAyah,
  fetchAyahTimings,
  findActiveAyatFromPosition,
  getPreferredQari,
  getPreferredTafsirEdition,
  getQariAyatAudioUrl,
  getQariFullSurahAudioUrl,
  getReciterById,
  savePreferredQari,
} from '@/lib/quranExtrasService';
import { TafsirBottomSheet } from '@/components/quran/TafsirBottomSheet';
import { QuranReaderSettingsOverlay } from '@/components/quran/QuranReaderSettingsOverlay';
import { QariPickerModal } from '@/components/quran/QariPickerModal';
import { UniversalShareStudioModal } from '@/components/share/UniversalShareStudioModal';
import type { ShareStudioPayload } from '@/lib/shareStudioRenderer';
import {
  isSurahAudioDownloaded,
  getPlayableSurahAudioUri,
  getSurahAudioSizeMb,
  downloadSurahAudio,
  deleteDownloadedSurahAudio,
} from '@/lib/quranAudioDownloader';
import {
  showMediaPlaybackNotification,
  dismissMediaPlaybackNotification,
} from '@/lib/mediaNotificationManager';
import {
  addBookmark, removeBookmark, loadBookmarks, incrementKhatamAyats,
  loadFontSize, loadShowRoman,
  saveFontSize, saveLastRead, saveShowRoman,
  saveQuranAudioPlayback, loadQuranAudioPlayback,
  savePreferredAudioSpeed, loadPreferredAudioSpeed,
  loadNotesForSurah, saveQuranNote, deleteQuranNote,
  resolveNextAyatPlayback, createLatestRequestGuard,
  type QuranNote, type AyatRepeatRange,
  type QuranAudioPlaybackState,
} from '@/lib/quranStorage';
import { getSurahByNumber } from '@/constants/quranSurahs';

export default function QuranReaderScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { readingPreferences, updateReadingPreferences } = useTheme();
  const {
    playTrack: playGlobalTrack,
    stopTrack: stopGlobalTrack,
    currentTrack: globalTrack,
    isPlaying: isGlobalPlaying,
    positionMs: globalPositionMs,
  } = useGlobalAudio();
  const params = useLocalSearchParams<{ surah: string; ayat?: string }>();
  const surahNum = parseInt(params.surah || '1', 10);
  const initialAyat = parseInt(params.ayat || '1', 10);

  const surahMeta = getSurahByNumber(surahNum);
  const [surahData, setSurahData] = useState<SurahData | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [isOffline, setIsOffline] = useState(false);
  const [showRoman, setShowRoman] = useState(true);
  const [fontSize, setFontSize] = useState(22);
  const [bookmarkedAyats, setBookmarkedAyats] = useState<Set<number>>(new Set());
  const [showSettings, setShowSettings] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Multi-Qari, Ayah-Timing Sync & Tafsir State
  const [selectedQari, setSelectedQari] = useState<QuranReciter>(CURATED_QARIS[0]);
  const selectedQariRef = useRef<QuranReciter>(CURATED_QARIS[0]);
  const [showQariModal, setShowQariModal] = useState(false);
  const [ayahTimings, setAyahTimings] = useState<AyahTiming[]>([]);
  const ayahTimingsRef = useRef<AyahTiming[]>([]);
  const lastSyncedAyatRef = useRef<number | null>(null);
  const [tafsirEditionSlug, setTafsirEditionSlug] = useState<string>(DEFAULT_TAFSIR_EDITION_SLUG);
  const [tafsirTargetAyat, setTafsirTargetAyat] = useState<QuranAyat | null>(null);
  // Madrasa Hifz Loop, Range Repeat, Sleep Timer, Notes, Self-Test & Quick Jump State
  const [hifzLoopCount, setHifzLoopCount] = useState<number>(1); // 1, 3, 5, 7, 0 (Infinity loop)
  const hifzLoopCountRef = useRef<number>(1);
  const hifzRepeatDoneRef = useRef<number>(0);
  const [repeatRange, setRepeatRange] = useState<AyatRepeatRange>({
    enabled: false,
    startAyat: 1,
    endAyat: 5,
    loops: 3,
  });
  const repeatRangeRef = useRef<AyatRepeatRange>({
    enabled: false,
    startAyat: 1,
    endAyat: 5,
    loops: 3,
  });
  const rangeLoopDoneRef = useRef<number>(0);
  const [sleepTimerMinutes, setSleepTimerMinutes] = useState<number>(0);
  const [sleepTimerEndsAt, setSleepTimerEndsAt] = useState<number | null>(null);
  const [sleepTimerNow, setSleepTimerNow] = useState<number>(Date.now());
  const [surahNotes, setSurahNotes] = useState<Record<number, QuranNote>>({});
  const [noteTargetAyat, setNoteTargetAyat] = useState<QuranAyat | null>(null);
  const [noteDraft, setNoteDraft] = useState<string>('');
  const [hifzSelfTestMode, setHifzSelfTestMode] = useState(false);
  const [revealedTranslations, setRevealedTranslations] = useState<Set<number>>(new Set());
  const [jumpAyatInput, setJumpAyatInput] = useState('');
  const [readingTheme, setReadingTheme] = useState<QuranReadingThemeId>('paper');
  const readingPalette = QURAN_READING_THEMES[readingTheme];

  useEffect(() => {
    hifzLoopCountRef.current = hifzLoopCount;
    hifzRepeatDoneRef.current = 0;
  }, [hifzLoopCount]);

  useEffect(() => {
    repeatRangeRef.current = repeatRange;
    rangeLoopDoneRef.current = 0;
  }, [repeatRange]);

  useEffect(() => {
    let alive = true;
    loadNotesForSurah(surahNum).then((map) => {
      if (alive) setSurahNotes(map);
    });
    return () => {
      alive = false;
    };
  }, [surahNum]);

  // Offline Audio Download State
  const [isAudioDownloaded, setIsAudioDownloaded] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [downloadedSizeMb, setDownloadedSizeMb] = useState<number>(0);

  // Audio Player & Speed / Resume State
  const [sound, setSound] = useState<AudioSound | null>(null);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [playingAyatNum, setPlayingAyatNum] = useState<number | null>(null); // null = full surah or none
  const [isFullSurahPlaying, setIsFullSurahPlaying] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [resumeCandidate, setResumeCandidate] = useState<QuranAudioPlaybackState | null>(null);
  const [dismissResumeBanner, setDismissResumeBanner] = useState(false);
  const playbackSpeedRef = useRef(1.0);

  const flatListRef = useRef<FlatList<QuranAyat>>(null);
  const scrolledToInitial = useRef(false);
  const soundRef = useRef<AudioSound | null>(null);
  const surahDataRef = useRef<SurahData | null>(null);
  const autoAdvanceRef = useRef(true);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const activePlayRequestId = useRef(0);
  const loadSurahGuardRef = useRef(createLatestRequestGuard());
  const isStoppingOrPausingRef = useRef(false);
  const hasShownNotificationForSurahRef = useRef(false);
  const currentAudioUrlRef = useRef<string | null>(null);
  const currentPositionMsRef = useRef<number>(0);
  const isPlayingAudioRef = useRef(false);
  const isFullSurahRef = useRef(false);
  const playingAyatNumRef = useRef<number | null>(null);
  const handoffTriggeredRef = useRef(false);
  const countedAyatsRef = useRef<Set<number>>(new Set());
  const lastViewSavedAyatRef = useRef<number>(initialAyat);
  const lastViewSavedMsRef = useRef<number>(0);
  const viewabilityConfigRef = useRef({ itemVisiblePercentThreshold: 60 });

  useEffect(() => {
    countedAyatsRef.current = new Set();
    lastViewSavedAyatRef.current = initialAyat;
    lastViewSavedMsRef.current = 0;
  }, [surahNum, initialAyat]);

  const recordAyatProgress = useCallback(
    (ayatNum: number, countForKhatam: boolean) => {
      if (!surahMeta || !Number.isFinite(ayatNum) || ayatNum < 1) return;
      const nowMs = Date.now();
      if (ayatNum !== lastViewSavedAyatRef.current && nowMs - lastViewSavedMsRef.current >= 1500) {
        lastViewSavedAyatRef.current = ayatNum;
        lastViewSavedMsRef.current = nowMs;
        void saveLastRead({
          surahNumber: surahNum,
          ayatNumber: ayatNum,
          surahName: surahMeta.englishName,
          timestamp: nowMs,
        });
      }
      if (countForKhatam && !countedAyatsRef.current.has(ayatNum)) {
        countedAyatsRef.current.add(ayatNum);
        void incrementKhatamAyats(1);
      }
    },
    [surahNum, surahMeta],
  );

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: Array<{ item?: QuranAyat }> }) => {
      const topItem = viewableItems?.[0]?.item;
      if (!topItem || !surahMeta) return;
      const nowMs = Date.now();
      if (
        topItem.number !== lastViewSavedAyatRef.current &&
        nowMs - lastViewSavedMsRef.current >= 1500
      ) {
        lastViewSavedAyatRef.current = topItem.number;
        lastViewSavedMsRef.current = nowMs;
        void saveLastRead({
          surahNumber: surahNum,
          ayatNumber: topItem.number,
          surahName: surahMeta.englishName,
          timestamp: nowMs,
        });
      }
    },
  ).current;

  useEffect(() => {
    isPlayingAudioRef.current = isPlayingAudio;
  }, [isPlayingAudio]);

  useEffect(() => {
    isFullSurahRef.current = isFullSurahPlaying;
  }, [isFullSurahPlaying]);

  useEffect(() => {
    playingAyatNumRef.current = playingAyatNum;
  }, [playingAyatNum]);

  useEffect(() => {
    surahDataRef.current = surahData;
  }, [surahData]);

  useEffect(() => {
    autoAdvanceRef.current = autoAdvance;
  }, [autoAdvance]);

  useEffect(() => {
    selectedQariRef.current = selectedQari;
  }, [selectedQari]);

  useEffect(() => {
    ayahTimingsRef.current = ayahTimings;
  }, [ayahTimings]);

  useEffect(() => {
    hifzRepeatDoneRef.current = 0;
  }, [playingAyatNum]);

  const handleCycleHifzLoop = () => {
    const cycle = [1, 3, 5, 7, 0];
    const idx = cycle.indexOf(hifzLoopCount);
    const next = cycle[(idx + 1) % cycle.length];
    setHifzLoopCount(next);
    setToastMessage(
      next === 0
        ? 'Hifz Loop: Continuous (∞)'
        : next === 1
        ? 'Hifz Repeat: Single (1x)'
        : `Hifz Repeat: ${next}x per Ayat`
    );
    setTimeout(() => setToastMessage(null), 1800);
  };

  useEffect(() => {
    getPreferredQari().then((qari) => setSelectedQari(qari));
    getPreferredTafsirEdition().then((slug) => setTafsirEditionSlug(slug));
    AsyncStorage.getItem('@msdl_quran_reading_theme')
      .then((val) => {
        if (val === 'paper' || val === 'white' || val === 'sepia' || val === 'night') {
          setReadingTheme(val);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedQari.mp3QuranReadId) {
      setAyahTimings([]);
      return;
    }
    let cancelled = false;
    fetchAyahTimings(surahNum, selectedQari.mp3QuranReadId).then((list) => {
      if (!cancelled) setAyahTimings(list);
    });
    return () => {
      cancelled = true;
    };
  }, [surahNum, selectedQari]);

  const scrollToAyat = useCallback((ayatNum: number) => {
    const list = surahDataRef.current?.ayats || [];
    const idx = list.findIndex((a) => a.number === ayatNum);
    if (idx >= 0 && flatListRef.current) {
      try {
        flatListRef.current.scrollToIndex({ index: idx, animated: true, viewPosition: 0.15 });
      } catch {
        flatListRef.current.scrollToOffset({ offset: idx * 180, animated: true });
      }
    }
  }, []);

  useEffect(() => {
    Promise.all([
      loadShowRoman(),
      loadFontSize(),
      loadPreferredAudioSpeed(),
      loadQuranAudioPlayback(surahNum),
      loadBookmarks(),
    ]).then(([roman, size, speed, savedPos, bms]) => {
      setShowRoman(roman ?? readingPreferences.showTransliteration);
      setFontSize(readingPreferences.arabicFontSize || size);
      if (speed) {
        setPlaybackSpeed(speed);
        playbackSpeedRef.current = speed;
      }
      if (savedPos && (savedPos.ayatNumber > 1 || savedPos.positionMillis > 2000 || savedPos.isFullSurah)) {
        if (savedPos.qariId && savedPos.qariId !== selectedQariRef.current.id) {
          setSelectedQari(getReciterById(savedPos.qariId));
        }
        setResumeCandidate(savedPos);
      }
      const thisSurahBookmarks = new Set(
        bms.filter((b) => b.surahNumber === surahNum).map((b) => b.ayatNumber)
      );
      setBookmarkedAyats(thisSurahBookmarks);
      if (initialAyat > 1) {
        setToastMessage(`Resumed at Ayat #${initialAyat}`);
        setTimeout(() => setToastMessage(null), 3000);
      }
    });

    // Check offline audio status
    void checkOfflineAudioStatus();

    return () => {
      activePlayRequestId.current++;
      const shouldHandoff = isPlayingAudioRef.current && !!currentAudioUrlRef.current && !handoffTriggeredRef.current;
      const handoffUrl = currentAudioUrlRef.current;
      const handoffPos = currentPositionMsRef.current;
      const handoffIsFull = isFullSurahRef.current;
      const handoffAyat = playingAyatNumRef.current;
      const handoffQari = selectedQariRef.current;
      if (soundRef.current) {
        const s = soundRef.current;
        soundRef.current = null;
        try {
          s.setOnPlaybackStatusUpdate(null);
          s.stopAsync().catch(() => {});
          s.unloadAsync().catch(() => {});
        } catch (e) {}
      }
      void dismissMediaPlaybackNotification();
      if (shouldHandoff && handoffUrl) {
        handoffTriggeredRef.current = true;
        void playGlobalTrack(
          {
            id: `quran_${surahNum}_${handoffIsFull ? 'full' : (handoffAyat ?? 1)}`,
            titleEn: `${surahMeta?.englishName || 'Surah ' + surahNum}${handoffIsFull ? ' (Full Recitation)' : ` • Verse ${handoffAyat ?? 1}`}`,
            titleAr: surahMeta?.arabicName,
            artistOrSource: handoffQari.nameEn,
            category: 'quran',
            audioUrl: handoffUrl,
          },
          undefined,
          handoffPos,
        );
      } else {
        releaseAudioFocus('quran_reader');
      }
    };
  }, [surahNum, initialAyat]);

  const checkOfflineAudioStatus = useCallback(async (qariIdOverride?: string) => {
    try {
      const qId = qariIdOverride || selectedQariRef.current.id;
      const downloaded = await isSurahAudioDownloaded(surahNum, qId);
      setIsAudioDownloaded(downloaded);
      if (downloaded) {
        const size = await getSurahAudioSizeMb(surahNum, qId);
        setDownloadedSizeMb(size);
      } else {
        setDownloadedSizeMb(0);
      }
    } catch {
      // best-effort check
    }
  }, [surahNum]);

  useEffect(() => {
    void checkOfflineAudioStatus(selectedQari.id);
  }, [selectedQari.id, checkOfflineAudioStatus]);

  const handleDownloadAudio = async () => {
    if (downloadProgress !== null || !surahMeta) return;
    try {
      setDownloadProgress(1);
      const qari = selectedQariRef.current;
      const remoteUrl = qari.isUrduTranslationMode
        ? null
        : getQariFullSurahAudioUrl(qari, surahNum);
      const meta = await downloadSurahAudio(
        surahNum,
        surahMeta.englishName,
        (pct) => {
          setDownloadProgress(pct);
        },
        { qariId: qari.id, remoteUrl },
      );
      setIsAudioDownloaded(true);
      setDownloadedSizeMb(meta.sizeMb);
      setToastMessage(`Downloaded ${surahMeta.englishName} audio (${meta.sizeMb} MB) for offline use`);
      setTimeout(() => setToastMessage(null), 3500);
    } catch (err: any) {
      setToastMessage(err?.message || 'Download failed');
      setTimeout(() => setToastMessage(null), 3500);
    } finally {
      setDownloadProgress(null);
    }
  };

  const handleDeleteAudio = () => {
    const qari = selectedQariRef.current;
    const surahLabel = surahMeta?.englishName || `Surah ${surahNum}`;
    Alert.alert(
      'Delete Offline Audio?',
      `Remove downloaded ${surahLabel} audio (${downloadedSizeMb} MB) for ${qari.nameEn} from this device?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteDownloadedSurahAudio(surahNum, qari.id);
              setIsAudioDownloaded(false);
              setDownloadedSizeMb(0);
              setToastMessage('Offline audio deleted to free storage');
              setTimeout(() => setToastMessage(null), 3000);
            } catch {
              // best-effort
            }
          },
        },
      ],
    );
  };

  const handleCycleSpeed = async () => {
    const speeds = [1.0, 1.25, 1.5, 2.0];
    const currentIndex = speeds.indexOf(playbackSpeed);
    const nextSpeed = speeds[(currentIndex + 1) % speeds.length];
    setPlaybackSpeed(nextSpeed);
    playbackSpeedRef.current = nextSpeed;
    await savePreferredAudioSpeed(nextSpeed);
    if (soundRef.current) {
      await soundRef.current.setRateAsync(nextSpeed, true).catch(() => {});
    }
  };

  useEffect(() => {
    loadSurahGuardRef.current = createLatestRequestGuard();
    return () => {
      loadSurahGuardRef.current.dispose();
    };
  }, []);

  const loadSurah = useCallback(async () => {
    const requestId = loadSurahGuardRef.current.next();
    surahDataRef.current = null;
    setSurahData(null);
    setStatus('loading');
    try {
      if (!surahMeta) throw new Error('Invalid surah number');
      const data = await fetchSurah(surahNum, surahMeta.blogSlug, surahMeta.englishName);
      if (!loadSurahGuardRef.current.isCurrent(requestId)) {
        return;
      }
      surahDataRef.current = data;
      setSurahData(data);
      setIsOffline(data.source === 'cache' || data.source === 'starter');
      setStatus('ready');
      await saveLastRead({
        surahNumber: surahNum,
        ayatNumber: initialAyat,
        surahName: surahMeta.englishName,
        timestamp: Date.now(),
      });
    } catch (err) {
      if (!loadSurahGuardRef.current.isCurrent(requestId)) {
        return;
      }
      console.error('loadSurah error:', err);
      setStatus('error');
    }
  }, [surahNum, surahMeta, initialAyat]);

  useEffect(() => {
    void loadSurah();
  }, [loadSurah]);

  useEffect(() => {
    if (status !== 'ready' || !surahData || scrolledToInitial.current) return;
    if (initialAyat > 1) {
      setTimeout(() => {
        scrollToAyat(initialAyat);
        scrolledToInitial.current = true;
      }, 400);
    }
  }, [status, surahData, initialAyat, scrollToAyat]);

  // Clean Unload Helper: Detaches listener FIRST to avoid triggering false didJustFinish
  const unloadActiveSound = async () => {
    isStoppingOrPausingRef.current = true;
    if (soundRef.current) {
      const s = soundRef.current;
      soundRef.current = null;
      try {
        s.setOnPlaybackStatusUpdate(null);
        await s.stopAsync().catch(() => {});
        await s.unloadAsync().catch(() => {});
      } catch (e) {
        // ignore
      }
    }
    setSound(null);
  };

  // Full Stop Audio & dismiss media notification
  const stopCurrentAudio = useCallback(async () => {
    activePlayRequestId.current++;
    releaseAudioFocus('quran_reader');
    currentAudioUrlRef.current = null;
    currentPositionMsRef.current = 0;
    await unloadActiveSound();
    setIsPlayingAudio(false);
    setPlayingAyatNum(null);
    setIsFullSurahPlaying(false);
    hasShownNotificationForSurahRef.current = false;
    void dismissMediaPlaybackNotification();
    isStoppingOrPausingRef.current = false;
  }, []);

  const handleSelectSleepTimer = useCallback((minutes: number) => {
    setSleepTimerMinutes(minutes);
    if (minutes <= 0) {
      setSleepTimerEndsAt(null);
      setToastMessage('Sleep timer turned off');
    } else {
      const endsAt = Date.now() + minutes * 60 * 1000;
      setSleepTimerNow(Date.now());
      setSleepTimerEndsAt(endsAt);
      setToastMessage(`Sleep timer set for ${minutes} min`);
    }
    setTimeout(() => setToastMessage(null), 2200);
  }, []);

  useEffect(() => {
    if (!sleepTimerEndsAt) return;
    const id = setInterval(() => {
      const nowMs = Date.now();
      setSleepTimerNow(nowMs);
      if (nowMs >= sleepTimerEndsAt) {
        clearInterval(id);
        setSleepTimerEndsAt(null);
        setSleepTimerMinutes(0);
        void stopCurrentAudio();
        setToastMessage('Sleep timer finished — playback stopped');
        setTimeout(() => setToastMessage(null), 3000);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [sleepTimerEndsAt, stopCurrentAudio]);

  const sleepTimerRemainingLabel = sleepTimerEndsAt
    ? (() => {
        const secs = Math.max(0, Math.ceil((sleepTimerEndsAt - sleepTimerNow) / 1000));
        const m = Math.floor(secs / 60);
        const s = secs % 60;
        return `${m}:${String(s).padStart(2, '0')}`;
      })()
    : null;

  const handleOpenNote = useCallback((ayat: QuranAyat) => {
    setNoteTargetAyat(ayat);
    setNoteDraft(surahNotes[ayat.number]?.text || '');
  }, [surahNotes]);

  const handleSaveNote = async () => {
    if (!noteTargetAyat || !surahMeta) return;
    const trimmed = noteDraft.trim();
    if (!trimmed) {
      await deleteQuranNote(surahNum, noteTargetAyat.number);
    } else {
      await saveQuranNote({
        surahNumber: surahNum,
        ayatNumber: noteTargetAyat.number,
        surahName: surahMeta.englishName,
        text: trimmed,
        updatedAt: Date.now(),
      });
    }
    const updated = await loadNotesForSurah(surahNum);
    setSurahNotes(updated);
    setNoteTargetAyat(null);
    setNoteDraft('');
    setToastMessage(trimmed ? 'Note saved' : 'Note removed');
    setTimeout(() => setToastMessage(null), 1800);
  };

  const handleDeleteNote = async () => {
    if (!noteTargetAyat) return;
    await deleteQuranNote(surahNum, noteTargetAyat.number);
    const updated = await loadNotesForSurah(surahNum);
    setSurahNotes(updated);
    setNoteTargetAyat(null);
    setNoteDraft('');
    setToastMessage('Note deleted');
    setTimeout(() => setToastMessage(null), 1800);
  };

  // Pause Audio: Keeps sound loaded, pauses audio, preserves active verse
  const pauseCurrentAudio = async () => {
    isStoppingOrPausingRef.current = true;
    if (soundRef.current) {
      try {
        await soundRef.current.pauseAsync();
      } catch (e) {
        console.warn('pauseAsync error:', e);
      }
    }
    setIsPlayingAudio(false);
    isStoppingOrPausingRef.current = false;
  };

  // Resume Audio: Continues playing loaded verse without reloading
  const resumeCurrentAudio = async () => {
    if (soundRef.current) {
      try {
        await soundRef.current.playAsync();
        setIsPlayingAudio(true);
        return;
      } catch (e) {
        console.warn('resumeAsync error:', e);
      }
    }
    if (playingAyatNum !== null) {
      void playAyatAudio(playingAyatNum);
    } else if (isFullSurahPlaying) {
      void playFullSurahAudio();
    }
  };

  // 1-Tap Toggle Play/Pause
  const togglePlayPause = async () => {
    if (isPlayingAudio) {
      await pauseCurrentAudio();
    } else {
      await resumeCurrentAudio();
    }
  };

  const playAyatAudio = async (ayatNum: number, initialPositionMs = 0) => {
    const thisRequestId = ++activePlayRequestId.current;

    try {
      setAudioLoading(true);
      handoffTriggeredRef.current = false;

      // If user tapped the currently active verse, toggle between pause and play
      if (soundRef.current && playingAyatNum === ayatNum && initialPositionMs === 0) {
        if (isPlayingAudio) {
          await pauseCurrentAudio();
          setAudioLoading(false);
          return;
        } else {
          await resumeCurrentAudio();
          setAudioLoading(false);
          return;
        }
      }

      // Stop any conflicting global/azaan/dars audio and claim focus
      await claimAudioFocus('quran_reader', stopCurrentAudio);
      await stopGlobalTrack().catch(() => {});

      // Concurrency protection: safely unload previous audio with listener detached
      await unloadActiveSound();

      if (activePlayRequestId.current !== thisRequestId) {
        return; // A newer request has already started
      }

      // Immediately highlight and smooth-shift viewport to this verse
      setPlayingAyatNum(ayatNum);
      setIsPlayingAudio(true);
      setIsFullSurahPlaying(false);
      scrollToAyat(ayatNum);

      await Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        staysActiveInBackground: true,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });

      const qari = selectedQariRef.current;
      if (!canQariPlayPerAyah(qari)) {
        setAudioLoading(false);
        setToastMessage(`${qari.nameEn} supports full-Surah streaming. Playing full Surah instead.`);
        setTimeout(() => setToastMessage(null), 2800);
        void playFullSurahAudio(0);
        return;
      }
      const audioUrl = getQariAyatAudioUrl(qari, surahNum, ayatNum);
      currentAudioUrlRef.current = audioUrl;
      currentPositionMsRef.current = initialPositionMs;
      const { sound: newSound } = await Audio.Sound.createAsync(
        { uri: audioUrl },
        { shouldPlay: true, positionMillis: initialPositionMs > 0 ? initialPositionMs : 0 }
      );

      // If a newer request arrived while loading, cancel this instance immediately
      if (activePlayRequestId.current !== thisRequestId) {
        newSound.setOnPlaybackStatusUpdate(null);
        await newSound.stopAsync().catch(() => {});
        await newSound.unloadAsync().catch(() => {});
        return;
      }

      await newSound.setRateAsync(playbackSpeedRef.current, true).catch(() => {});

      soundRef.current = newSound;
      setSound(newSound);

      // Single Notification Policy: Show ONCE per Surah session, never beep on every verse!
      if (!hasShownNotificationForSurahRef.current) {
        hasShownNotificationForSurahRef.current = true;
        void showMediaPlaybackNotification({
          title: `Surah ${surahMeta?.englishName || 'Surah ' + surahNum}`,
          subtitle: `Recitation: ${qari.nameEn}`,
          isPlaying: true,
          playbackRate: playbackSpeedRef.current,
          surahNumber: surahNum,
          ayatNumber: ayatNum,
        });
      }

      let lastSavedWallMs = 0;
      newSound.setOnPlaybackStatusUpdate((playbackStatus) => {
        // Discard callbacks from aborted or in-flight cancelled tracks
        if (activePlayRequestId.current !== thisRequestId || isStoppingOrPausingRef.current) {
          return;
        }

        if (!playbackStatus.isLoaded) return;

        currentPositionMsRef.current = playbackStatus.positionMillis || 0;
        if (
          playbackStatus.positionMillis &&
          playbackStatus.positionMillis > 1000 &&
          (playbackStatus.didJustFinish || Date.now() - lastSavedWallMs >= 5000)
        ) {
          lastSavedWallMs = Date.now();
          void saveQuranAudioPlayback({
            surahNumber: surahNum,
            ayatNumber: ayatNum,
            positionMillis: playbackStatus.positionMillis,
            durationMillis: playbackStatus.durationMillis || 0,
            playbackRate: playbackSpeedRef.current,
            qariId: qari.id,
            isFullSurah: false,
            timestamp: Date.now(),
          });
        }

        if (playbackStatus.didJustFinish) {
          recordAyatProgress(ayatNum, true);
          const currentData = surahDataRef.current;
          const total = currentData?.totalAyat || surahMeta?.totalAyat || 0;
          const step = resolveNextAyatPlayback({
            currentAyat: ayatNum,
            totalAyat: total,
            singleRepeatTarget: hifzLoopCountRef.current,
            singleRepeatDone: hifzRepeatDoneRef.current,
            autoAdvance: autoAdvanceRef.current,
            range: repeatRangeRef.current,
            rangeLoopDone: rangeLoopDoneRef.current,
          });
          hifzRepeatDoneRef.current = step.nextSingleDone;
          rangeLoopDoneRef.current = step.nextRangeDone;
          if (step.action === 'replay_same') {
            void newSound.replayAsync().catch(() => {});
          } else if (step.action === 'play_ayat') {
            void playAyatAudio(step.ayatNumber);
          } else {
            setIsPlayingAudio(false);
            setPlayingAyatNum(null);
            hasShownNotificationForSurahRef.current = false;
            void dismissMediaPlaybackNotification();
          }
        }
      });
    } catch (error) {
      console.warn('Audio play error:', error);
      setIsPlayingAudio(false);
      setPlayingAyatNum(null);
      hasShownNotificationForSurahRef.current = false;
      void dismissMediaPlaybackNotification();
    } finally {
      if (activePlayRequestId.current === thisRequestId) {
        setAudioLoading(false);
      }
    }
  };

  const playFullSurahAudio = async (initialPositionMs = 0) => {
    const thisRequestId = ++activePlayRequestId.current;
    try {
      setAudioLoading(true);
      handoffTriggeredRef.current = false;
      if (soundRef.current && isFullSurahPlaying && initialPositionMs === 0) {
        if (isPlayingAudio) {
          await pauseCurrentAudio();
          setAudioLoading(false);
          return;
        } else {
          await resumeCurrentAudio();
          setAudioLoading(false);
          return;
        }
      }
      await claimAudioFocus('quran_reader', stopCurrentAudio);
      await stopGlobalTrack().catch(() => {});
      await unloadActiveSound();
      if (activePlayRequestId.current !== thisRequestId) return;

      await Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        staysActiveInBackground: true,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });

      const qari = selectedQariRef.current;
      let streamUri: string | null = null;
      let usingUrduTranslation = false;

      if (!qari.isUrduTranslationMode) {
        const qariRemote = getQariFullSurahAudioUrl(qari, surahNum);
        const playable = await getPlayableSurahAudioUri(surahNum, qari.id, qariRemote);
        if (playable.isOffline || qariRemote) {
          streamUri = playable.uri;
        }
      }
      if (!streamUri) {
        const playable = await getPlayableSurahAudioUri(surahNum, 'urdu_translation');
        streamUri = playable.uri;
        usingUrduTranslation = true;
      }

      if (qari.mp3QuranReadId && ayahTimingsRef.current.length === 0) {
        const loadedTimings = await fetchAyahTimings(surahNum, qari.mp3QuranReadId);
        if (loadedTimings.length > 0) {
          setAyahTimings(loadedTimings);
          ayahTimingsRef.current = loadedTimings;
        }
      }

      currentAudioUrlRef.current = streamUri;
      currentPositionMsRef.current = initialPositionMs;
      const { sound: newSound } = await Audio.Sound.createAsync(
        { uri: streamUri },
        { shouldPlay: true, positionMillis: initialPositionMs > 0 ? initialPositionMs : 0 }
      );
      if (activePlayRequestId.current !== thisRequestId) {
        newSound.setOnPlaybackStatusUpdate(null);
        await newSound.stopAsync().catch(() => {});
        await newSound.unloadAsync().catch(() => {});
        return;
      }
      await newSound.setRateAsync(playbackSpeedRef.current, true).catch(() => {});

      soundRef.current = newSound;
      setSound(newSound);
      setIsPlayingAudio(true);
      setIsFullSurahPlaying(true);
      lastSyncedAyatRef.current = null;
      setPlayingAyatNum(ayahTimingsRef.current.length > 0 ? 1 : null);

      // Display Lock-Screen & Notification shade controls for full surah
      void showMediaPlaybackNotification({
        title: `Surah ${surahMeta?.englishName || surahNum} (Full Audio)`,
        subtitle: usingUrduTranslation ? 'Arabic Recitation with Urdu Translation' : `Recitation: ${qari.nameEn}`,
        isPlaying: true,
        playbackRate: playbackSpeedRef.current,
        surahNumber: surahNum,
      });

      let lastSavedWallMs = 0;
      newSound.setOnPlaybackStatusUpdate((playbackStatus) => {
        if (activePlayRequestId.current !== thisRequestId || isStoppingOrPausingRef.current) {
          return;
        }
        if (!playbackStatus.isLoaded) return;
        const posMs = playbackStatus.positionMillis || 0;
        currentPositionMsRef.current = posMs;
        if (ayahTimingsRef.current.length > 0) {
          const syncedAyat = findActiveAyatFromPosition(ayahTimingsRef.current, posMs);
          if (syncedAyat && syncedAyat !== lastSyncedAyatRef.current) {
            lastSyncedAyatRef.current = syncedAyat;
            setPlayingAyatNum(syncedAyat);
            scrollToAyat(syncedAyat);
            recordAyatProgress(syncedAyat, true);
          }
        }
        if (posMs > 2000 && (playbackStatus.didJustFinish || Date.now() - lastSavedWallMs >= 10000)) {
          lastSavedWallMs = Date.now();
          void saveQuranAudioPlayback({
            surahNumber: surahNum,
            ayatNumber: lastSyncedAyatRef.current || 1,
            positionMillis: posMs,
            durationMillis: playbackStatus.durationMillis || 0,
            playbackRate: playbackSpeedRef.current,
            qariId: qari.id,
            isFullSurah: true,
            timestamp: Date.now(),
          });
        }
        if (playbackStatus.didJustFinish) {
          setIsPlayingAudio(false);
          setIsFullSurahPlaying(false);
          setPlayingAyatNum(null);
          lastSyncedAyatRef.current = null;
          void dismissMediaPlaybackNotification();
        }
      });
    } catch (error) {
      console.warn('Full surah audio error:', error);
      setIsPlayingAudio(false);
      setIsFullSurahPlaying(false);
      setPlayingAyatNum(null);
      lastSyncedAyatRef.current = null;
      void dismissMediaPlaybackNotification();
    } finally {
      if (activePlayRequestId.current === thisRequestId) {
        setAudioLoading(false);
      }
    }
  };

  const handleBookmarkToggle = async (ayat: QuranAyat) => {
    const key = ayat.number;
    const already = bookmarkedAyats.has(key);
    if (already) {
      await removeBookmark(surahNum, ayat.number);
      setBookmarkedAyats((prev) => { const next = new Set(prev); next.delete(key); return next; });
      setToastMessage(`Ayat #${ayat.number} bookmark removed`);
      setTimeout(() => setToastMessage(null), 2500);
    } else {
      await addBookmark({ surahNumber: surahNum, ayatNumber: ayat.number, surahName: surahMeta?.englishName || '', arabicText: ayat.arabic, savedAt: Date.now() });
      setBookmarkedAyats((prev) => new Set([...prev, key]));
      setToastMessage(`Ayat #${ayat.number} bookmarked!`);
      setTimeout(() => setToastMessage(null), 2500);
    }
  };

  const changeFontSize = async (delta: number) => {
    const nextSize = Math.max(16, Math.min(36, fontSize + delta));
    setFontSize(nextSize);
    await saveFontSize(nextSize);
    setToastMessage(`Font Size: ${nextSize}px`);
    setTimeout(() => setToastMessage(null), 1500);
  };

  const [sharePayload, setSharePayload] = useState<ShareStudioPayload | null>(null);

  const handleShare = (ayat: QuranAyat) => {
    const text = ayat.arabic + (showRoman && ayat.roman ? '\n\n' + ayat.roman : '') + '\n\n' + ayat.urduMeaning + '\n\n— ' + (surahMeta?.englishName || '') + ', Ayat ' + ayat.number + '\n\nSuffah Islamic App • https://suffah.nooreharam.com/';
    setSharePayload({
      contentType: 'quran',
      badgeText: `Al-Quran • Surah ${surahNum}`,
      title: `${surahMeta?.arabicName || ''} (${surahMeta?.englishName || `Surah ${surahNum}`})`,
      subtitle: `Ayat ${ayat.number}`,
      arabicText: ayat.arabic,
      urduText: ayat.urduMeaning,
      englishText: showRoman && ayat.roman ? ayat.roman : undefined,
      attribution: `${surahMeta?.englishName || `Surah ${surahNum}`}, Ayat ${ayat.number}`,
      shareTitle: `${surahMeta?.englishName || `Surah ${surahNum}`} : ${ayat.number}`,
      plainTextFallback: text,
    });
  };

  const navigateSurah = async (direction: -1 | 1) => {
    await stopCurrentAudio();
    const next = surahNum + direction;
    if (next >= 1 && next <= 114) {
      scrolledToInitial.current = false;
      router.replace(('/quran-reader?surah=' + next) as any);
    }
  };

  const showBismillah = surahNum !== 1 && surahNum !== 9;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.headerRow}>
        <TouchableOpacity
          style={styles.headerBtn}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => goBackOrReplace(router, '/quran')}
        >
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerArabic}>{surahMeta?.arabicName || ''}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center' }}>
            <Text style={styles.headerEn}>{surahMeta?.englishName} ({surahNum})</Text>
            {(isAudioDownloaded || isOffline) && (
              <View style={styles.isOfflineBadge}>
                <Ionicons name="cloud-done" size={10} color="#6EE7B7" />
                <Text style={styles.isOfflineBadgeText}>Offline Ready • آف لائن دستیاب</Text>
              </View>
            )}
          </View>
        </View>
        <TouchableOpacity
          style={styles.headerBtn}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel="Reader settings"
          onPress={() => setShowSettings(true)}
        >
          <Ionicons name="options-outline" size={20} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* Resume Playback Banner ("Jahan chora tha wahan se shuru") */}
      {resumeCandidate && !dismissResumeBanner && !isPlayingAudio && (
        <View style={styles.resumeBanner}>
          <View style={styles.resumeInfo}>
            <View style={styles.resumeIconWrap}>
              <Ionicons name="play" size={14} color="#032F28" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.resumeTitle}>جہاں سے چھوڑا تھا وہیں سے سنیں</Text>
              <Text style={styles.resumeSubtitle}>
                Resume: Verse {resumeCandidate.ayatNumber} of {surahMeta?.englishName || 'Surah'}
              </Text>
            </View>
          </View>
          <View style={styles.resumeActions}>
            <TouchableOpacity
              style={styles.resumeBtn}
              accessibilityRole="button"
              accessibilityLabel={`Resume listening from verse ${resumeCandidate.ayatNumber}`}
              onPress={() => {
                setDismissResumeBanner(true);
                if (resumeCandidate.isFullSurah) {
                  void playFullSurahAudio(resumeCandidate.positionMillis || 0);
                } else {
                  void playAyatAudio(resumeCandidate.ayatNumber, resumeCandidate.positionMillis || 0);
                }
              }}
            >
              <Ionicons name="play" size={13} color="#FFFFFF" />
              <Text style={styles.resumeBtnText}>سنیں (Play)</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.resumeDismissBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Dismiss resume banner"
              onPress={() => setDismissResumeBanner(true)}
            >
              <Ionicons name="close" size={16} color="#94A3B8" />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Top Controls Bar */}
      <View style={styles.statusBar}>
        <TouchableOpacity
          onPress={() => navigateSurah(-1)}
          disabled={surahNum <= 1}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Previous Surah"
          accessibilityState={{ disabled: surahNum <= 1 }}
        >
          <Ionicons name="chevron-back" size={18} color={surahNum > 1 ? '#C6A15B' : '#334155'} />
        </TouchableOpacity>

        {/* Quick Font Size Controls (2.3) */}
        <View style={styles.quickFontControls}>
          <TouchableOpacity
            style={styles.quickFontBtn}
            onPress={() => void changeFontSize(-2)}
            disabled={fontSize <= 16}
            accessibilityLabel="Decrease Font Size"
          >
            <Text style={[styles.quickFontBtnText, fontSize <= 16 && styles.quickFontBtnTextDisabled]}>A-</Text>
          </TouchableOpacity>
          <Text style={styles.quickFontSizeDisplay}>{fontSize}</Text>
          <TouchableOpacity
            style={styles.quickFontBtn}
            onPress={() => void changeFontSize(2)}
            disabled={fontSize >= 36}
            accessibilityLabel="Increase Font Size"
          >
            <Text style={[styles.quickFontBtnText, fontSize >= 36 && styles.quickFontBtnTextDisabled]}>A+</Text>
          </TouchableOpacity>
        </View>

        {/* Full Surah Audio Button (From user website collection) */}
        <TouchableOpacity
          style={[styles.audioPillBtn, isFullSurahPlaying && isPlayingAudio && styles.audioPillBtnActive]}
          onPress={() => { void playFullSurahAudio(); }}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={isFullSurahPlaying && isPlayingAudio ? 'Pause full Surah audio' : 'Play full Surah audio'}
          accessibilityState={{ selected: isFullSurahPlaying && isPlayingAudio }}
        >
          {audioLoading && isFullSurahPlaying ? (
            <ActivityIndicator size="small" color={isPlayingAudio ? '#FFFFFF' : '#032F28'} />
          ) : (
            <Ionicons name={isFullSurahPlaying && isPlayingAudio ? 'pause' : 'play'} size={14} color={isFullSurahPlaying && isPlayingAudio ? '#FFFFFF' : '#032F28'} />
          )}
          <Text style={[styles.audioPillText, isFullSurahPlaying && isPlayingAudio && styles.audioPillTextActive]}>
            {isFullSurahPlaying && isPlayingAudio ? 'Playing' : 'Audio'}
          </Text>
        </TouchableOpacity>

        {/* 1-Tap Offline Audio Download Manager Button */}
        <TouchableOpacity
          style={[
            styles.downloadPillBtn,
            isAudioDownloaded && styles.downloadPillBtnDownloaded,
            downloadProgress !== null && styles.downloadPillBtnDownloading,
          ]}
          onPress={isAudioDownloaded ? handleDeleteAudio : handleDownloadAudio}
          activeOpacity={0.8}
          accessibilityLabel={isAudioDownloaded ? `Offline ready ${downloadedSizeMb}MB. Tap to delete.` : 'Download audio for offline listening'}
        >
          {downloadProgress !== null ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <ActivityIndicator size="small" color="#C6A15B" />
              <Text style={styles.downloadPillText}>{downloadProgress}%</Text>
            </View>
          ) : isAudioDownloaded ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Ionicons name="cloud-done" size={13} color="#059669" />
              <Text style={[styles.downloadPillText, { color: '#059669' }]}>{downloadedSizeMb}MB</Text>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Ionicons name="arrow-down-circle-outline" size={14} color="#C6A15B" />
              <Text style={styles.downloadPillText}>Offline</Text>
            </View>
          )}
        </TouchableOpacity>

        <TouchableOpacity onPress={() => navigateSurah(1)} disabled={surahNum >= 114} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel="Next surah" accessibilityState={{ disabled: surahNum >= 114 }}>
          <Ionicons name="chevron-forward" size={18} color={surahNum < 114 ? '#C6A15B' : '#334155'} />
        </TouchableOpacity>
      </View>

      {/* Multi-Qari & Live Radio Control Bar */}
      <View style={styles.qariStrip}>
        <TouchableOpacity
          style={styles.qariStripBtn}
          onPress={() => setShowQariModal(true)}
          accessibilityRole="button"
          accessibilityLabel={`Current reciter ${selectedQari.nameEn}. Tap to switch Qari`}
        >
          <Ionicons name="mic-outline" size={14} color="#C6A15B" />
          <Text style={styles.qariStripText} numberOfLines={1}>
            Qari: {selectedQari.nameEn}
          </Text>
          {ayahTimings.length > 0 && !selectedQari.isUrduTranslationMode && (
            <View style={styles.syncChip}>
              <Text style={styles.syncChipText}>SYNC</Text>
            </View>
          )}
          <Ionicons name="chevron-down" size={13} color="#C6A15B" />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.radioShortcutBtn}
          onPress={() => {
            void stopCurrentAudio();
            router.push('/islamic-radio' as any);
          }}
          accessibilityRole="button"
          accessibilityLabel="Open 24/7 Islamic Radio"
        >
          <Ionicons name="radio-outline" size={14} color="#6EE7B7" />
          <Text style={styles.radioShortcutText}>Live Radio</Text>
        </TouchableOpacity>
      </View>

      {/* Floating Reader Toast Message (bottom-anchored so toolbar Audio pill is never obstructed) */}
      {toastMessage && (
        <View
          pointerEvents="none"
          style={[
            styles.toastWrap,
            {
              bottom:
                Math.max(insets.bottom, 12) +
                (playingAyatNum !== null || isFullSurahPlaying || audioLoading ? 116 : 20),
            },
          ]}
        >
          <View style={styles.toastCard}>
            <Ionicons name="information-circle" size={16} color="#C6A15B" />
            <Text style={styles.toastText}>{toastMessage}</Text>
          </View>
        </View>
      )}

      {/* Content */}
      {status === 'loading' ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#C6A15B" />
          <Text style={styles.loadingText}>Loading Surah...</Text>
        </View>
      ) : status === 'error' ? (
        <View style={styles.centerBox}>
          <Ionicons name="cloud-offline-outline" size={54} color="#EF4444" />
          <Text style={styles.errorText}>Unable to load Surah</Text>
          <Text style={[styles.loadingText, { marginTop: 4, marginBottom: 16, fontSize: 13, color: '#94A3B8' }]}>
            Please check internet connection & tap Try Again
          </Text>
          <TouchableOpacity style={styles.retryBtn} onPress={loadSurah} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel="Retry loading surah">
            <Ionicons name="reload" size={16} color="#032F28" style={{ marginRight: 6 }} />
            <Text style={styles.retryBtnText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          data={surahData?.ayats || []}
          keyExtractor={(item) => String(item.number)}
          style={{ backgroundColor: readingPalette.screenBg }}
          contentContainerStyle={[
            styles.scrollContent,
            {
              backgroundColor: readingPalette.screenBg,
              paddingTop: 12,
              paddingBottom: insets.bottom + (playingAyatNum !== null || isFullSurahPlaying || audioLoading ? 128 : 30),
            },
          ]}
          showsVerticalScrollIndicator={false}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={7}
          removeClippedSubviews={Platform.OS === 'android'}
          viewabilityConfig={viewabilityConfigRef.current}
          onViewableItemsChanged={onViewableItemsChanged}
          onScrollToIndexFailed={(info) => {
            setTimeout(() => {
              flatListRef.current?.scrollToOffset({
                offset: info.averageItemLength * info.index,
                animated: true,
              });
            }, 80);
          }}
          ListHeaderComponent={
            showBismillah ? (
              <View style={[styles.bismillahCard, { marginBottom: 12 }]}>
                <Text style={styles.bismillahText}>بِسۡمِ اللّٰہِ الرَّحۡمٰنِ الرَّحِیۡمِ</Text>
                {showRoman && <Text style={styles.bismillahRoman}>Bismillāhi r-raḥmāni r-raḥīm</Text>}
              </View>
            ) : null
          }
          renderItem={({ item: ayat }) => (
            <QuranAyatRow
              ayat={ayat}
              fontSize={fontSize}
              showRoman={showRoman}
              isBookmarked={bookmarkedAyats.has(ayat.number)}
              hasNote={Boolean(surahNotes[ayat.number]?.text)}
              notePreview={surahNotes[ayat.number]?.text}
              isPlaying={isPlayingAudio && playingAyatNum === ayat.number}
              hifzSelfTestMode={hifzSelfTestMode}
              isTranslationRevealed={revealedTranslations.has(ayat.number)}
              palette={readingPalette}
              onOpenTafsir={setTafsirTargetAyat}
              onOpenNote={handleOpenNote}
              onPlayAyat={playAyatAudio}
              onToggleBookmark={handleBookmarkToggle}
              onShareAyat={handleShare}
              onRevealTranslation={(ayatNum) =>
                setRevealedTranslations((prev) => new Set([...prev, ayatNum]))
              }
            />
          )}
        />
      )}

      {/* Compact 2-Tier Floating Audio Player Bar (Zero-clipping across phones & tablets) */}
      {(playingAyatNum !== null || isFullSurahPlaying || audioLoading) && (
        <View style={[styles.floatingPlayer, { bottom: Math.max(insets.bottom, 10) + 6 }]}>
          <View style={styles.floatingTopRow}>
            <View style={styles.playingIndicatorDot}>
              {audioLoading ? (
                <ActivityIndicator size="small" color="#C6A15B" />
              ) : (
                <Ionicons
                  name={isPlayingAudio ? 'volume-medium' : 'pause-circle'}
                  size={15}
                  color="#C6A15B"
                />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.floatingTitle} numberOfLines={1}>
                {playingAyatNum !== null
                  ? `${surahMeta?.englishName || 'Surah'} • Ayat ${playingAyatNum}/${surahData?.totalAyat || surahMeta?.totalAyat || 7}`
                  : `${surahMeta?.englishName || 'Surah'} • Full Recitation`}
                {sleepTimerRemainingLabel ? ` · ⏱ ${sleepTimerRemainingLabel}` : ''}
              </Text>
              <Text style={styles.floatingSubtitle} numberOfLines={1}>
                {selectedQari.nameEn} · {
                  !isPlayingAudio
                    ? 'Paused'
                    : hifzLoopCount !== 1
                    ? `Loop ${hifzLoopCount === 0 ? '∞' : `${hifzLoopCount}x`}`
                    : isFullSurahPlaying
                    ? 'Full Surah Mode'
                    : autoAdvance
                    ? 'Auto-Next'
                    : 'Single Ayat'
                }
              </Text>
            </View>
            <TouchableOpacity
              style={styles.floatingDismissBtn}
              onPress={stopCurrentAudio}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Dismiss Player"
            >
              <Ionicons name="close" size={16} color="#E7E4DA" />
            </TouchableOpacity>
          </View>

          <View style={styles.floatingControls}>
            {/* Prev Verse or -10s */}
            <TouchableOpacity
              style={[styles.floatingBtn, playingAyatNum !== null && playingAyatNum <= 1 && styles.floatingBtnDisabled]}
              onPress={() => {
                if (playingAyatNum !== null) {
                  const cur = playingAyatNum;
                  if (cur > 1) {
                    const targetTiming = isFullSurahPlaying
                      ? ayahTimingsRef.current.find((t) => t.ayah === cur - 1)
                      : undefined;
                    if (targetTiming && soundRef.current) {
                      void soundRef.current.setPositionAsync(targetTiming.startTimeMs);
                      setPlayingAyatNum(cur - 1);
                      scrollToAyat(cur - 1);
                    } else {
                      void playAyatAudio(cur - 1);
                    }
                  }
                } else if (soundRef.current) {
                  const target = Math.max(0, currentPositionMsRef.current - 10000);
                  void soundRef.current.setPositionAsync(target);
                }
              }}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              disabled={playingAyatNum !== null && playingAyatNum <= 1}
              accessibilityLabel={playingAyatNum !== null ? 'Previous Verse' : 'Rewind 10 seconds'}
            >
              <Ionicons
                name="play-skip-back"
                size={15}
                color={playingAyatNum !== null && playingAyatNum <= 1 ? '#71817B' : '#FFFFFF'}
              />
            </TouchableOpacity>

            {/* Play/Pause Button */}
            <TouchableOpacity
              style={styles.floatingPlayBtn}
              onPress={togglePlayPause}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityLabel={isPlayingAudio ? 'Pause Audio' : 'Play Audio'}
            >
              <Ionicons name={isPlayingAudio ? 'pause' : 'play'} size={18} color="#032F28" />
            </TouchableOpacity>

            {/* Next Verse or +10s */}
            <TouchableOpacity
              style={[
                styles.floatingBtn,
                playingAyatNum !== null &&
                  playingAyatNum >= (surahData?.totalAyat || surahMeta?.totalAyat || 999) &&
                  styles.floatingBtnDisabled,
              ]}
              onPress={() => {
                if (playingAyatNum !== null) {
                  const cur = playingAyatNum;
                  const total = surahData?.totalAyat || surahMeta?.totalAyat || 999;
                  if (cur < total) {
                    const targetTiming = isFullSurahPlaying
                      ? ayahTimingsRef.current.find((t) => t.ayah === cur + 1)
                      : undefined;
                    if (targetTiming && soundRef.current) {
                      void soundRef.current.setPositionAsync(targetTiming.startTimeMs);
                      setPlayingAyatNum(cur + 1);
                      scrollToAyat(cur + 1);
                    } else {
                      void playAyatAudio(cur + 1);
                    }
                  }
                } else if (soundRef.current) {
                  const target = currentPositionMsRef.current + 10000;
                  void soundRef.current.setPositionAsync(target);
                }
              }}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              disabled={
                playingAyatNum !== null &&
                playingAyatNum >= (surahData?.totalAyat || surahMeta?.totalAyat || 999)
              }
              accessibilityLabel={playingAyatNum !== null ? 'Next Verse' : 'Forward 10 seconds'}
            >
              <Ionicons
                name="play-skip-forward"
                size={15}
                color={
                  playingAyatNum !== null &&
                  playingAyatNum >= (surahData?.totalAyat || surahMeta?.totalAyat || 999)
                    ? '#71817B'
                    : '#FFFFFF'
                }
              />
            </TouchableOpacity>

            {/* Hifz Loop Repeat Button (1x / 3x / 5x / 7x / Infinity) */}
            <TouchableOpacity
              style={[
                styles.floatingSpeedBtn,
                hifzLoopCount !== 1 && { backgroundColor: '#C6A15B' },
              ]}
              onPress={handleCycleHifzLoop}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityLabel={`Hifz verse repeat ${hifzLoopCount === 0 ? 'infinite' : hifzLoopCount + 'x'}`}
            >
              <Text
                style={[
                  styles.floatingSpeedText,
                  hifzLoopCount !== 1 && { color: '#032F28' },
                ]}
              >
                {hifzLoopCount === 0 ? '∞' : `${hifzLoopCount}x↺`}
              </Text>
            </TouchableOpacity>

            {/* Speed Selector Button */}
            <TouchableOpacity
              style={styles.floatingSpeedBtn}
              onPress={handleCycleSpeed}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityLabel={`Playback speed ${playbackSpeed}x. Tap to change.`}
            >
              <Text style={styles.floatingSpeedText}>{playbackSpeed}x</Text>
            </TouchableOpacity>

            {/* 1-Click Bookmark Active Verse */}
            {playingAyatNum !== null && (
              <TouchableOpacity
                style={[
                  styles.floatingAutoBtn,
                  bookmarkedAyats.has(playingAyatNum) && styles.floatingAutoBtnActive,
                ]}
                onPress={async () => {
                  const targetAyat = surahData?.ayats.find((a) => a.number === playingAyatNum);
                  if (targetAyat) {
                    await handleBookmarkToggle(targetAyat);
                  }
                }}
                hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                accessibilityLabel="Bookmark currently playing verse"
              >
                <Ionicons
                  name={bookmarkedAyats.has(playingAyatNum) ? 'bookmark' : 'bookmark-outline'}
                  size={14}
                  color={bookmarkedAyats.has(playingAyatNum) ? '#032F28' : '#FFFFFF'}
                />
              </TouchableOpacity>
            )}

            {/* Auto Advance Toggle */}
            <TouchableOpacity
              style={[styles.floatingAutoBtn, autoAdvance && styles.floatingAutoBtnActive]}
              onPress={() => setAutoAdvance((prev) => !prev)}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityLabel="Toggle Continuous Auto-Play"
            >
              <Ionicons name="repeat" size={14} color={autoAdvance ? '#032F28' : '#94A3B8'} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Settings Panel */}
      <QuranReaderSettingsOverlay
        visible={showSettings}
        showRoman={showRoman}
        hifzSelfTestMode={hifzSelfTestMode}
        hifzLoopCount={hifzLoopCount}
        repeatRange={repeatRange}
        sleepTimerMinutes={sleepTimerMinutes}
        sleepTimerRemainingLabel={sleepTimerRemainingLabel}
        totalAyat={surahData?.totalAyat || surahMeta?.totalAyat || 1}
        jumpAyatInput={jumpAyatInput}
        readingTheme={readingTheme}
        fontSize={fontSize}
        onDismiss={() => setShowSettings(false)}
        onToggleRoman={() => {
          void (async () => {
            const v = !showRoman;
            setShowRoman(v);
            await saveShowRoman(v);
            await updateReadingPreferences({ showTransliteration: v });
          })();
        }}
        onToggleHifzSelfTest={() => {
          setRevealedTranslations(new Set());
          setHifzSelfTestMode((v) => !v);
        }}
        onSelectLoopCount={setHifzLoopCount}
        onUpdateRepeatRange={setRepeatRange}
        onSelectSleepTimer={handleSelectSleepTimer}
        onChangeJumpAyat={setJumpAyatInput}
        onJumpToAyat={() => {
          const target = parseInt(jumpAyatInput.trim(), 10);
          const maxAyat = surahData?.totalAyat || surahMeta?.totalAyat || 286;
          if (target >= 1 && target <= maxAyat) {
            scrollToAyat(target);
            setShowSettings(false);
            setJumpAyatInput('');
          }
        }}
        onSelectTheme={(themeKey) => {
          void (async () => {
            setReadingTheme(themeKey);
            await AsyncStorage.setItem('@msdl_quran_reading_theme', themeKey).catch(() => {});
          })();
        }}
        onSelectFontSize={(size) => {
          void (async () => {
            setFontSize(size);
            await saveFontSize(size);
            await updateReadingPreferences({ arabicFontSize: size });
          })();
        }}
        styles={styles}
      />

      {/* Tafsir Bottom Sheet Modal */}
      <TafsirBottomSheet
        visible={tafsirTargetAyat !== null}
        onClose={() => setTafsirTargetAyat(null)}
        surahNumber={surahNum}
        surahName={surahMeta?.englishName || `Surah ${surahNum}`}
        ayatNumber={tafsirTargetAyat?.number || 1}
        arabicText={tafsirTargetAyat?.arabic || ''}
        editionSlug={tafsirEditionSlug}
        onChangeEdition={setTafsirEditionSlug}
      />

      {/* Qari Switcher Modal */}
      <QariPickerModal
        visible={showQariModal}
        onClose={() => setShowQariModal(false)}
        selectedQariId={selectedQari.id}
        onSelectQari={(qari) => {
          void stopCurrentAudio();
          void savePreferredQari(qari);
          setSelectedQari(qari);
          setToastMessage(`Reciter: ${qari.nameEn}`);
          setTimeout(() => setToastMessage(null), 2000);
        }}
      />

      <UniversalShareStudioModal
        visible={!!sharePayload}
        payload={sharePayload}
        onClose={() => setSharePayload(null)}
      />

      {/* Personal Ayat Note Editor Modal */}
      <Modal
        visible={noteTargetAyat !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setNoteTargetAyat(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' }}
        >
          <View
            style={{
              backgroundColor: readingPalette.cardBg,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              padding: SPACING.lg,
              paddingBottom: Math.max(insets.bottom, 16) + 12,
              gap: 12,
              borderTopWidth: 1,
              borderColor: readingPalette.border,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 16, fontWeight: '800', color: readingPalette.arabicColor }}>
                Personal Note — {surahMeta?.englishName || `Surah ${surahNum}`} {noteTargetAyat?.number}
              </Text>
              <TouchableOpacity
                onPress={() => setNoteTargetAyat(null)}
                accessibilityRole="button"
                accessibilityLabel="Close note editor"
              >
                <Ionicons name="close" size={22} color={readingPalette.mutedColor} />
              </TouchableOpacity>
            </View>
            <TextInput
              style={{
                borderWidth: 1,
                borderColor: readingPalette.border,
                borderRadius: 12,
                padding: 12,
                minHeight: 110,
                textAlignVertical: 'top',
                fontSize: 14,
                color: readingPalette.arabicColor,
                backgroundColor: readingPalette.romanBg,
              }}
              placeholder="Write your reflection, Tajweed reminder, or Hifz note..."
              placeholderTextColor={readingPalette.mutedColor}
              multiline
              value={noteDraft}
              onChangeText={setNoteDraft}
              accessibilityLabel="Personal Quran reflection note"
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              {noteTargetAyat && surahNotes[noteTargetAyat.number] ? (
                <TouchableOpacity
                  onPress={() => void handleDeleteNote()}
                  style={{
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                    minHeight: 44,
                    justifyContent: 'center',
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: '#DC2626',
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Delete saved note"
                >
                  <Text style={{ color: '#DC2626', fontWeight: '700' }}>Delete</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                onPress={() => void handleSaveNote()}
                style={{
                  paddingHorizontal: 20,
                  paddingVertical: 10,
                  minHeight: 44,
                  justifyContent: 'center',
                  borderRadius: 10,
                  backgroundColor: '#075B49',
                }}
                accessibilityRole="button"
                accessibilityLabel="Save note"
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>Save Note</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#032F28' },
  headerRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.md, paddingBottom: 6, gap: 12 },
  headerBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerArabic: { fontSize: 18, fontWeight: '900', color: '#C6A15B' },
  headerEn: { fontSize: 11, color: '#FFFFFF', fontWeight: '600' },
  statusBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: SPACING.md, paddingBottom: 8, gap: 8 },
  audioPillBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#C6A15B', paddingHorizontal: 12, paddingVertical: 6, borderRadius: RADIUS.full, gap: 6 },
  audioPillBtnActive: { backgroundColor: '#075B49', borderWidth: 1, borderColor: '#C6A15B' },
  audioPillText: { fontSize: 11, fontWeight: '800', color: '#032F28' },
  audioPillTextActive: { color: '#FFFFFF' },
  downloadPillBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(200,168,78,0.4)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: RADIUS.full, gap: 4 },
  downloadPillBtnDownloaded: { backgroundColor: 'rgba(5, 150, 105, 0.15)', borderColor: '#059669' },
  downloadPillBtnDownloading: { backgroundColor: 'rgba(200, 168, 78, 0.15)', borderColor: '#C6A15B' },
  downloadPillText: { fontSize: 11, fontWeight: '700', color: '#C6A15B' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  loadingText: { color: '#C6A15B', fontSize: 15, fontWeight: '700' },
  errorText: { color: '#EF4444', fontSize: 14, fontWeight: '700' },
  retryBtn: { backgroundColor: '#075B49', paddingHorizontal: 24, paddingVertical: 12, borderRadius: RADIUS.lg },
  retryBtnText: { color: '#FFFFFF', fontWeight: '700' },
  scrollContent: { paddingHorizontal: SPACING.md, gap: 12, paddingTop: 4 },
  bismillahCard: { backgroundColor: '#043C32', borderRadius: RADIUS.xl, padding: SPACING.lg, alignItems: 'center', gap: 6, borderWidth: 1, borderColor: 'rgba(200,168,78,0.4)' },
  bismillahText: { fontSize: 22, fontWeight: '700', color: '#C6A15B', textAlign: 'center' },
  bismillahRoman: { fontSize: 13, fontStyle: 'italic', color: '#94A3B8', textAlign: 'center' },
  ayatCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 18, gap: 14, borderWidth: 1, borderColor: '#F0ECE1', ...SHADOWS.card, shadowOpacity: 0.05 },
  ayatCardPlaying: { borderColor: '#C6A15B', backgroundColor: '#FFFDF5', borderWidth: 1.5 },
  ayatHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#F7F5EF', paddingBottom: 10 },
  ayatNumBadge: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#E8F5EE', alignItems: 'center', justifyContent: 'center' },
  ayatNumText: { fontSize: 13, fontWeight: '900', color: '#075B49' },
  ayatActions: { flexDirection: 'row', gap: 8 },
  actionBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: '#F0ECE1' },
  actionBtnActive: { backgroundColor: '#C6A15B' },
  arabicText: { color: '#17332C', textAlign: 'right', fontWeight: '700', paddingVertical: 4 },
  romanContainer: { backgroundColor: '#F7F5EF', borderRadius: 12, padding: 12, borderLeftWidth: 3, borderLeftColor: '#4F46E5', gap: 6 },
  urduContainer: { backgroundColor: '#F0FDF4', borderRadius: 12, padding: 12, borderRightWidth: 3, borderRightColor: '#075B49', gap: 6 },
  sectionHeaderBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sectionBadgeLabel: { fontSize: 11, fontWeight: '800', color: '#4F46E5', textTransform: 'uppercase' },
  romanText: { fontSize: 14, color: '#334155', lineHeight: 22, fontWeight: '500' },
  urduText: { fontSize: 15, color: '#064E3B', textAlign: 'right', lineHeight: 28, fontWeight: '600' },
  settingsOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 100 },
  settingsDismiss: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  settingsPanel: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: SPACING.lg, gap: 16 },
  settingsHandle: { width: 40, height: 4, backgroundColor: '#E7E4DA', borderRadius: 2, alignSelf: 'center', marginBottom: 4 },
  settingsTitle: { fontSize: 16, fontWeight: '800', color: '#17332C' },
  settingsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  settingsLabel: { fontSize: 14, color: '#334155', fontWeight: '600' },
  toggle: { width: 48, height: 26, borderRadius: 13, backgroundColor: '#E7E4DA', padding: 2 },
  toggleOn: { backgroundColor: '#075B49' },
  toggleThumb: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' },
  toggleThumbOn: { transform: [{ translateX: 22 }] },
  fontSizeRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  fontBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADIUS.md, backgroundColor: '#F0ECE1', borderWidth: 1, borderColor: '#E7E4DA' },
  fontBtnActive: { backgroundColor: '#075B49', borderColor: '#075B49' },
  fontBtnText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  floatingPlayer: {
    position: 'absolute',
    left: SPACING.md,
    right: SPACING.md,
    maxWidth: 520,
    alignSelf: 'center',
    backgroundColor: '#032F28',
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
    borderWidth: 1,
    borderColor: '#C6A15B',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 8,
    zIndex: 90,
  },
  floatingTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  floatingDismissBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playingIndicatorDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(200, 168, 78, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#C6A15B',
  },
  floatingSubtitle: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#E7E4DA',
  },
  floatingControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  floatingBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingBtnDisabled: {
    opacity: 0.4,
  },
  floatingPlayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#C6A15B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingAutoBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingAutoBtnActive: {
    backgroundColor: '#C6A15B',
  },
  floatingSpeedBtn: {
    minWidth: 34,
    paddingHorizontal: 8,
    height: 30,
    borderRadius: 12,
    backgroundColor: 'rgba(200, 168, 78, 0.22)',
    borderWidth: 1,
    borderColor: '#C6A15B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingSpeedText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#C6A15B',
  },
  resumeBanner: {
    marginHorizontal: SPACING.md,
    marginBottom: 8,
    backgroundColor: '#043C32',
    borderRadius: RADIUS.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#C6A15B',
    gap: 8,
  },
  resumeInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  resumeIconWrap: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#C6A15B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resumeTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#C6A15B',
  },
  resumeSubtitle: {
    fontSize: 10,
    color: '#94A3B8',
  },
  resumeActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  resumeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#075B49',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: '#C6A15B',
    gap: 4,
  },
  resumeBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  resumeDismissBtn: {
    padding: 4,
  },
  quickFontControls: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: RADIUS.full,
    paddingHorizontal: 6,
    paddingVertical: 2,
    gap: 4,
  },
  quickFontBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  quickFontBtnText: {
    color: '#C6A15B',
    fontSize: 13,
    fontWeight: '800',
  },
  quickFontBtnTextDisabled: {
    color: '#71817B',
  },
  quickFontSizeDisplay: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    minWidth: 18,
    textAlign: 'center',
  },
  toastWrap: {
    position: 'absolute',
    left: SPACING.md,
    right: SPACING.md,
    alignItems: 'center',
    zIndex: 99,
  },
  toastCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#043C32',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: '#C6A15B',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 6,
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  isOfflineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: RADIUS.full,
    borderWidth: 0.5,
    borderColor: '#6EE7B7',
  },
  isOfflineBadgeText: {
    color: '#A7F3D0',
    fontSize: 9.5,
    fontWeight: '700',
  },
  qariStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingBottom: 8,
    gap: 8,
  },
  qariStripBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderWidth: 1,
    borderColor: 'rgba(200,168,78,0.35)',
    borderRadius: RADIUS.full,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  qariStripText: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  syncChip: {
    backgroundColor: 'rgba(16, 185, 129, 0.25)',
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  syncChipText: {
    color: '#6EE7B7',
    fontSize: 9,
    fontWeight: '900',
  },
  radioShortcutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(110, 231, 183, 0.4)',
    borderRadius: RADIUS.full,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  radioShortcutText: {
    color: '#A7F3D0',
    fontSize: 11,
    fontWeight: '800',
  },
  tafsirPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#E8F5EE',
  },
  tafsirPillText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#075B49',
  },
});
