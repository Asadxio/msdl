import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, StatusBar, TouchableOpacity, ActivityIndicator,
  FlatList, Alert, TextInput, ScrollView, Modal, Dimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { goBackOrReplace } from '@/lib/navigation';
import { Ionicons } from '@expo/vector-icons';
import { collection, deleteDoc, doc, getDocs, limit, orderBy, query, updateDoc, where } from 'firebase/firestore';
import { Audio, type AudioSound, type AVPlaybackStatus } from '@/lib/audioEngine';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { useDesignTokens } from '@/theme/designSystem';
import { useToast } from '@/components/ui/ToastProvider';
import { RecordingsFilterBar } from '@/components/recordings/RecordingsFilterBar';
import { db } from '@/lib/firebase';
import { useAuth } from '@/context/AuthContext';
import { useActiveOrganization, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import { prepareExternalUrl } from '@/lib/links';
import { EmptyState, FullScreenLoader, RetryState, ScreenRefreshControl } from '@/components/ui';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { logFirestoreFailure } from '@/lib/firestoreDebug';
import { useGlobalAudio } from '@/context/GlobalAudioContext';
import {
  formatDuration,
  formatFileSize,
  deleteClassRecording,
  getLocalClassRecordings,
  updateLocalRecordingDetails,
} from '@/lib/classRecording';
import {
  uploadClassRecordingToCloud,
  publishCloudRecording,
  updateCloudRecordingDetails,
  deleteCloudClassRecording,
  resolveAuthenticatedRecordingPlaybackUrl,
} from '@/lib/classRecordingCloud';
import {
  isAudioCached,
  getPlayableAudioUri,
  downloadAudioForOffline,
  deleteCachedAudio,
  getCachedAudioSizeMb,
} from '@/lib/offlineAudioCache';
import { claimAudioFocus, releaseAudioFocus } from '@/lib/audioCoordinator';

const PLAYBACK_SPEEDS = [0.75, 1.0, 1.25, 1.5, 2.0];

type DateFilter = 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'older';

const DATE_FILTERS: { key: DateFilter; label: string; icon: string }[] = [
  { key: 'all', label: 'All Dates', icon: 'calendar-outline' },
  { key: 'today', label: 'Today', icon: 'today-outline' },
  { key: 'yesterday', label: 'Yesterday', icon: 'time-outline' },
  { key: 'week', label: 'This Week', icon: 'calendar' },
  { key: 'month', label: 'This Month', icon: 'albums-outline' },
  { key: 'older', label: 'Older', icon: 'archive-outline' },
];

function parseRecordingDate(item: RecordingItem): Date | null {
  const raw = item.recorded_at || item.created_at;
  if (!raw) return null;
  if (typeof raw.toDate === 'function') {
    return raw.toDate();
  }
  if (raw instanceof Date) {
    return raw;
  }
  if (typeof raw === 'number') {
    return new Date(raw);
  }
  if (typeof raw === 'string') {
    const d = new Date(raw);
    if (!isNaN(d.getTime())) return d;
  }
  return null;
}

function formatRecordingDate(date: Date | null): string {
  if (!date) return 'Class Dars';
  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getDate() === yesterday.getDate() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getFullYear() === yesterday.getFullYear();

  const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  if (isToday) {
    return `Today • ${timeStr}`;
  }
  if (isYesterday) {
    return `Yesterday • ${timeStr}`;
  }
  return `${date.toLocaleDateString('en-US', { day: 'numeric', month: 'short' })} • ${timeStr}`;
}

type RecordingItem = {
  id: string;
  class_id?: string;
  title: string;
  description?: string;
  notes_text?: string;
  file_url: string;
  storage_path?: string;
  course_id?: string;
  organization_id?: string;
  lesson_id?: string;
  teacher_id?: string;
  teacher_name?: string;
  duration_sec?: number;
  size_bytes?: number;
  recorded_at?: any;
  created_at?: any;
  is_local_only?: boolean;
  is_published?: boolean;
  recording_status?: 'draft' | 'uploaded' | 'published' | 'archived';
  visibility?: 'course_enrolled' | 'organization' | 'private';
  is_deleted?: boolean;
};

type CourseMap = Record<string, string>;

export default function RecordingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors, isDark } = useDesignTokens();
  const { showToast } = useToast();
  const { user, profile } = useAuth();
  const { activeOrgId, isDefaultOrg } = useActiveOrganization();
  const { currentTrack, stopTrack: stopGlobalTrack } = useGlobalAudio();
  const searchParams = useLocalSearchParams<{ recording_id?: string; course_id?: string }>();
  const deepLinkRecordingId = Array.isArray(searchParams.recording_id) ? searchParams.recording_id[0] : searchParams.recording_id;
  const deepLinkCourseId = Array.isArray(searchParams.course_id) ? searchParams.course_id[0] : searchParams.course_id;

  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin';
  const isTeacher = profile?.role === 'teacher' || profile?.role === 'assistant_teacher' || isAdmin;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [items, setItems] = useState<RecordingItem[]>([]);
  const [courseMap, setCourseMap] = useState<CourseMap>({});
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [selectedDateFilter, setSelectedDateFilter] = useState<DateFilter>('all');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  // Audio Playback State
  const [soundObj, setSoundObj] = useState<AudioSound | null>(null);
  const [activePlayingId, setActivePlayingId] = useState<string | null>(null);
  const [activePlayingItem, setActivePlayingItem] = useState<RecordingItem | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackLoadingId, setPlaybackLoadingId] = useState<string | null>(null);
  const [playbackPositionMs, setPlaybackPositionMs] = useState(0);
  const [playbackDurationMs, setPlaybackDurationMs] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [fullPlayerVisible, setFullPlayerVisible] = useState(false);

  // Dars Notes & Cloud Details State
  const [editingNotesModal, setEditingNotesModal] = useState(false);
  const [notesInput, setNotesInput] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);

  // Cloud Management State (Teacher / Admin)
  const [cloudUploadingMap, setCloudUploadingMap] = useState<Record<string, number>>({});
  const [editingDetailsModal, setEditingDetailsModal] = useState(false);
  const [editingItem, setEditingItem] = useState<RecordingItem | null>(null);
  const [editTitleInput, setEditTitleInput] = useState('');
  const [editDescInput, setEditDescInput] = useState('');
  const [savingDetails, setSavingDetails] = useState(false);

  // Offline Caching State
  const [offlineMap, setOfflineMap] = useState<Record<string, boolean>>({});
  const [downloadProgressMap, setDownloadProgressMap] = useState<Record<string, number>>({});

  // Check offline cache status for all items
  const checkOfflineCacheForItems = useCallback(async (recordingsList: RecordingItem[]) => {
    const map: Record<string, boolean> = {};
    const currentOrg = activeOrgId || DEFAULT_ORGANIZATION_ID;
    for (const rec of recordingsList) {
        if (rec.is_local_only) {
          map[rec.id] = true;
        } else {
          map[rec.id] = await isAudioCached(rec.id, rec.organization_id || currentOrg);
        }
      }
    setOfflineMap(map);
  }, [activeOrgId]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      if (soundObj) {
        soundObj.unloadAsync().catch(() => {});
      }
    };
  }, [soundObj]);

  const stopActiveSound = useCallback(async () => {
    releaseAudioFocus('dars_recording');
    if (soundObj) {
      await soundObj.stopAsync().catch(() => {});
      await soundObj.unloadAsync().catch(() => {});
      setSoundObj(null);
    }
    setActivePlayingId(null);
    setActivePlayingItem(null);
    setIsPlaying(false);
    setPlaybackPositionMs(0);
    setPlaybackDurationMs(0);
  }, [soundObj]);

  const fetchRecordings = useCallback(async (isInitial = true) => {
    if (isInitial) {
      setLoading(true);
      setLoadError('');
    }
    try {
      const currentOrg = activeOrgId || DEFAULT_ORGANIZATION_ID;

      // 1. Scoped Course Query (always filter organization_id including default org)
      const coursesRef = collection(db, 'courses');
      const coursesQuery = query(coursesRef, where('organization_id', '==', currentOrg), limit(300));

      // 2. For Students: Academic Enrollment Check BEFORE querying recordings so Firestore `list` rules succeed
      const isStudentRole = profile?.role === 'student';
      let enrolledCourseIds: Set<string> | null = null;
      if (isStudentRole && user?.uid) {
        const enrollmentsRef = collection(db, 'enrollments');
        const enrollSnap = await getDocs(
          query(enrollmentsRef, where('user_id', '==', user.uid), where('status', '==', 'active'), limit(100))
        );
        enrolledCourseIds = new Set<string>();
        enrollSnap.forEach((d) => {
          const cId = d.data()?.course_id;
          if (cId) enrolledCourseIds!.add(cId);
        });
      }

      const recordingsRef = collection(db, 'recordings');
      let recordingDocs: any[] = [];
      let courseSnapDocs: any[] = [];

      if (isStudentRole) {
        const courseList = Array.from(enrolledCourseIds || []);
        const [courseSnap, ...recSnaps] = await Promise.all([
          getDocs(coursesQuery),
          ...Array.from({ length: Math.ceil(courseList.length / 10) }, (_, idx) => {
            const chunk = courseList.slice(idx * 10, idx * 10 + 10);
            return getDocs(
              query(
                recordingsRef,
                where('organization_id', '==', currentOrg),
                where('course_id', 'in', chunk),
                where('is_published', '==', true),
                where('is_deleted', '==', false)
              )
            );
          }),
        ]);
        courseSnapDocs = courseSnap.docs;
        recSnaps.forEach((s) => recordingDocs.push(...s.docs));
        recordingDocs.sort((a, b) => {
          const tA = a.data()?.created_at?.toMillis?.() || 0;
          const tB = b.data()?.created_at?.toMillis?.() || 0;
          return tB - tA;
        });
      } else {
        const recordingsQuery = (!isDefaultOrg && activeOrgId)
          ? query(recordingsRef, where('organization_id', '==', currentOrg), orderBy('created_at', 'desc'), limit(200))
          : query(recordingsRef, where('organization_id', '==', currentOrg), orderBy('created_at', 'desc'), limit(200));

        const [recordingSnap, courseSnap] = await Promise.all([
          getDocs(recordingsQuery).catch(() =>
            getDocs(query(recordingsRef, where('organization_id', '==', currentOrg), limit(200)))
          ),
          getDocs(coursesQuery),
        ]);
        recordingDocs = recordingSnap.docs;
        courseSnapDocs = courseSnap.docs;
      }

      const nextMap: CourseMap = {};
      courseSnapDocs.forEach((d) => {
        const data = d.data() as { name?: string };
        nextMap[d.id] = data.name || 'Course';
      });

      const next: RecordingItem[] = [];
      recordingDocs.forEach((d) => {
        const data = d.data() as Partial<RecordingItem> & { status?: string };
        const courseId = data.course_id ? String(data.course_id) : '';
        if ((data.organization_id || DEFAULT_ORGANIZATION_ID) !== currentOrg) {
          return;
        }

        // Academic Isolation: If student, they MUST be enrolled in the course to access recordings
        if (isStudentRole && enrolledCourseIds && (!courseId || !enrolledCourseIds.has(courseId))) {
          return; // Skip non-enrolled recording
        }

        // Purdah & Publication Gate: Students can ONLY see published and non-deleted recordings
        const isPub = data.is_published === true || data.status === 'published' || (data as any).recording_status === 'published';
        const isDel = data.is_deleted === true || data.status === 'deleted';
        if (isStudentRole && (!isPub || isDel)) {
          return; // Skip unpublished or deleted
        }

        if (isDel && !isAdmin) {
          return; // Skip soft-deleted for non-admins
        }

        next.push({
          id: d.id,
          title: String(data.title || ''),
          description: data.description ? String(data.description) : '',
          notes_text: data.notes_text ? String(data.notes_text) : '',
          file_url: String(data.file_url || ''),
          storage_path: data.storage_path ? String(data.storage_path) : '',
          course_id: courseId,
          organization_id: data.organization_id ? String(data.organization_id) : undefined,
          lesson_id: data.lesson_id ? String(data.lesson_id) : '',
          teacher_id: data.teacher_id ? String(data.teacher_id) : '',
          teacher_name: data.teacher_name ? String(data.teacher_name) : '',
          duration_sec: typeof data.duration_sec === 'number' ? data.duration_sec : 0,
          size_bytes: typeof data.size_bytes === 'number' ? data.size_bytes : 0,
          recorded_at: data.recorded_at,
          created_at: data.created_at,
          is_published: isPub,
          recording_status: (data.recording_status as any) || (isPub ? 'published' : 'draft'),
          visibility: (data.visibility as any) || 'course_enrolled',
          is_deleted: !!isDel,
        });
      });
      // Phase P0.1: Merge On-Device Local Recordings for Teachers (deduped against cloud & scoped by org)
      const cloudIds = new Set(next.map((r) => r.id));
      const localItems: RecordingItem[] = [];
      if (isTeacher && user?.uid) {
        try {
          const localSaved = await getLocalClassRecordings(user.uid);
          for (const loc of localSaved) {
            if ((loc.organization_id || DEFAULT_ORGANIZATION_ID) !== currentOrg) continue;
            if ((loc as any).cloud_synced && (loc as any).cloud_id && cloudIds.has((loc as any).cloud_id)) {
              continue;
            }
            localItems.push({
              id: loc.id,
              class_id: (loc as any).class_id || loc.id.replace('rec_local_', ''),
              title: loc.title,
              description: loc.description || '',
              notes_text: '',
              file_url: loc.file_url,
              storage_path: loc.storage_path,
              course_id: loc.course_id,
              organization_id: loc.organization_id,
              teacher_id: loc.teacher_id,
              teacher_name: loc.teacher_name,
              duration_sec: loc.duration_sec,
              size_bytes: loc.size_bytes,
              recorded_at: loc.recorded_at,
              created_at: loc.created_at,
              is_local_only: true,
              is_published: false,
              recording_status: 'draft',
              visibility: 'private',
              is_deleted: false,
            });
          }
        } catch (locErr) {
          console.warn('[Recordings] Failed to load local recordings:', locErr);
        }
      }

      const allItems = [...localItems, ...next];
      setItems(allItems);
      setCourseMap(nextMap);
      await checkOfflineCacheForItems(allItems);

      // Deep link resolution & validation
      if (deepLinkCourseId && nextMap[deepLinkCourseId]) {
        setSelectedCourseId(deepLinkCourseId);
      }
      if (deepLinkRecordingId) {
        const matched = next.find((r) => r.id === deepLinkRecordingId);
        if (!matched) {
          Alert.alert(
            'Recording Unavailable',
            'This recording is either inaccessible under your active enrolled courses or does not belong to your organization.'
          );
        }
      }
    } catch (error: unknown) {
      logFirestoreFailure(
        {
          collection: 'recordings/courses',
          operation: 'get',
          query: 'recordings tenant/enrolled scoped fetch',
          role: profile?.role,
          status: profile?.status,
        },
        error
      );
      if (isInitial) {
        setLoadError('Could not load recordings. Please refresh.');
      }
      throw error;
    } finally {
      if (isInitial) {
        setLoading(false);
      }
    }
  }, [profile?.role, profile?.status, user?.uid, activeOrgId, isDefaultOrg, deepLinkCourseId, deepLinkRecordingId, checkOfflineCacheForItems]);

  const { refreshing, onRefresh } = usePullToRefresh(useCallback(async () => {
    await fetchRecordings(false);
  }, [fetchRecordings]));

  const stopActiveSoundRef = useRef(stopActiveSound);
  stopActiveSoundRef.current = stopActiveSound;

  // Tenant Switch Cleanup: Stop playing audio and clear state when active tenant changes
  useEffect(() => {
    void stopActiveSoundRef.current();
    setItems([]);
    setCourseMap({});
    setSelectedCourseId('');
    fetchRecordings().catch(() => {});
  }, [activeOrgId, isDefaultOrg]);


  // Audio Play / Pause / Load Handler
  const handleTogglePlayback = async (item: RecordingItem) => {
    // If clicking same track that is already loaded
    if (activePlayingId === item.id && soundObj) {
      try {
        if (isPlaying) {
          await soundObj.pauseAsync();
          setIsPlaying(false);
        } else {
          await soundObj.playAsync();
          setIsPlaying(true);
        }
      } catch {
        await stopActiveSound();
      }
      return;
    }

    setPlaybackLoadingId(item.id);
    try {
      // Stop conflicting Quran or devotional global audio if currently active
      await claimAudioFocus('dars_recording', stopActiveSound);
      if (currentTrack) {
        await stopGlobalTrack().catch(() => {});
      }

      if (soundObj) {
        await soundObj.stopAsync().catch(() => {});
        await soundObj.unloadAsync().catch(() => {});
        setSoundObj(null);
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        staysActiveInBackground: true,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });

      // Get playable URI (local file:// if offline, otherwise authenticated short-lived/cached URI)
      let playUri: string;
      if (item.is_local_only || item.file_url.startsWith('file://')) {
        playUri = item.file_url;
      } else {
        const recOrg = item.organization_id || activeOrgId || DEFAULT_ORGANIZATION_ID;
        const cachedAlready = await isAudioCached(item.id, recOrg);
        if (cachedAlready) {
          playUri = await getPlayableAudioUri(item.id, item.file_url, recOrg);
        } else {
          const authUrl = await resolveAuthenticatedRecordingPlaybackUrl(item.id, item.file_url);
          playUri = prepareExternalUrl(authUrl) || authUrl;
        }
      }

      const { sound } = await Audio.Sound.createAsync(
        { uri: playUri },
        { shouldPlay: true, rate: playbackSpeed, shouldCorrectPitch: true },
        (status: AVPlaybackStatus) => {
          if (status.isLoaded) {
            setIsPlaying(status.isPlaying);
            setPlaybackPositionMs(status.positionMillis || 0);
            setPlaybackDurationMs(status.durationMillis || (item.duration_sec ? item.duration_sec * 1000 : 0));
            if (status.didJustFinish) {
              setIsPlaying(false);
              setPlaybackPositionMs(0);
            }
          }
        }
      );

      setSoundObj(sound);
      setActivePlayingId(item.id);
      setActivePlayingItem(item);
      setIsPlaying(true);
    } catch (err: any) {
      console.warn('[Recordings] Playback failed:', err);
      Alert.alert(
        'In-App Playback Unavailable',
        err?.message || 'Could not stream this recording. Please ensure you have an active connection and enrollment.'
      );
    } finally {
      setPlaybackLoadingId(null);
    }
  };

  // Interactive Seek Scrubber Handler
  const handleSeekByRatio = async (ratio: number) => {
    if (!soundObj || playbackDurationMs <= 0) return;
    const targetMs = Math.max(0, Math.min(playbackDurationMs, Math.floor(ratio * playbackDurationMs)));
    setPlaybackPositionMs(targetMs);
    try {
      await soundObj.setPositionAsync(targetMs);
    } catch (err) {
      console.warn('[Recordings] Seek failed:', err);
    }
  };

  // 10s Forward / Rewind Handler
  const handleSkipSeconds = async (deltaSec: number) => {
    if (!soundObj || playbackDurationMs <= 0) return;
    const deltaMs = deltaSec * 1000;
    const targetMs = Math.max(0, Math.min(playbackDurationMs, playbackPositionMs + deltaMs));
    setPlaybackPositionMs(targetMs);
    try {
      await soundObj.setPositionAsync(targetMs);
    } catch (err) {
      console.warn('[Recordings] Skip failed:', err);
    }
  };

  // Playback Speed Handler
  const handleSetSpeed = async (speed: number) => {
    setPlaybackSpeed(speed);
    if (soundObj) {
      try {
        await soundObj.setRateAsync(speed, true);
      } catch (err) {
        console.warn('[Recordings] SetRate failed:', err);
      }
    }
  };

  // Offline Download Handler
  const handleDownloadOffline = async (item: RecordingItem) => {
    try {
      setDownloadProgressMap((prev) => ({ ...prev, [item.id]: 1 }));
      const resolvedUrl = await resolveAuthenticatedRecordingPlaybackUrl(item.id, item.file_url);
      const rawUrl = prepareExternalUrl(resolvedUrl) || resolvedUrl;
      const recOrg = item.organization_id || activeOrgId || DEFAULT_ORGANIZATION_ID;
      await downloadAudioForOffline(
        item.id,
        rawUrl,
        (percent) => {
          setDownloadProgressMap((prev) => ({ ...prev, [item.id]: percent }));
        },
        recOrg
      );
      setOfflineMap((prev) => ({ ...prev, [item.id]: true }));
      showToast({ type: 'success', message: `"${item.title}" saved for offline listening.` });
    } catch (err: any) {
      Alert.alert('Download Error', err?.message || 'Could not download audio.');
    } finally {
      setDownloadProgressMap((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    }
  };

  // Delete Local Offline Cache
  const handleDeleteOffline = async (item: RecordingItem) => {
    Alert.alert('Remove Offline Audio', `Delete the downloaded file for "${item.title}" to free up device space?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await deleteCachedAudio(item.id, item.organization_id || activeOrgId || DEFAULT_ORGANIZATION_ID);
          setOfflineMap((prev) => ({ ...prev, [item.id]: false }));
        },
      },
    ]);
  };

  // Purdah & OD-06: External URL launching is disabled for private Dars recordings (in-app / app-sandboxed offline only).

  const handleUploadToCloud = async (item: RecordingItem) => {
    try {
      setCloudUploadingMap((prev) => ({ ...prev, [item.id]: 1 }));
      await uploadClassRecordingToCloud(
        {
          id: item.id,
          title: item.title,
          description: item.description || '',
          file_url: item.file_url,
          storage_path: item.storage_path || item.file_url,
          duration_sec: item.duration_sec || 0,
          size_bytes: item.size_bytes || 0,
          created_at: item.created_at || new Date().toISOString(),
          class_id: item.class_id || item.id.replace('rec_local_', ''),
          course_id: item.course_id || '',
          teacher_id: item.teacher_id || user?.uid || '',
          teacher_name: item.teacher_name || profile?.name || 'Ustaadha',
          organization_id: item.organization_id || activeOrgId || DEFAULT_ORGANIZATION_ID,
        },
        {
          publishImmediately: false,
          onProgress: (pct) => {
            setCloudUploadingMap((prev) => ({ ...prev, [item.id]: pct }));
          },
        }
      );
      Alert.alert(
        'Uploaded to Cloud ✓',
        `"${item.title}" is now backed up in Madrasa Cloud Storage. Tap "Publish" whenever you want students to access it.`
      );
      await fetchRecordings(false);
    } catch (err: any) {
      Alert.alert(
        'Upload Failed',
        `${err?.message || 'Could not upload recording to cloud.'}\n\nYour recording has been preserved safely on this device.`
      );
    } finally {
      setCloudUploadingMap((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    }
  };

  const handleTogglePublish = (item: RecordingItem) => {
    const newStatus = !item.is_published;
    const actionLabel = newStatus ? 'Publish Recording' : 'Unpublish Recording';
    Alert.alert(
      actionLabel,
      newStatus
        ? `Publish "${item.title}" so enrolled students can listen and download?\n(کیا آپ یہ ریکارڈنگ طالبات کے لیے شائع کرنا چاہتے ہیں؟)`
        : `Unpublish "${item.title}"? Enrolled students will no longer be able to see or stream it.\n(طالبات کے لیے ریکارڈنگ غیر شائع کریں؟)`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: newStatus ? 'Publish (شائع کریں)' : 'Unpublish (چھپائیں)',
          style: newStatus ? 'default' : 'destructive',
          onPress: async () => {
            setUpdatingId(item.id);
            try {
              await publishCloudRecording(item.id, newStatus);
              setItems((prev) =>
                prev.map((it) =>
                  it.id === item.id
                    ? { ...it, is_published: newStatus, recording_status: newStatus ? 'published' : 'draft' }
                    : it
                )
              );
              showToast({ type: 'success', message: newStatus ? 'Recording published for enrolled students.' : 'Recording unpublished.' });
            } catch (err: any) {
              Alert.alert('Update Failed', err?.message || 'Could not change publication status.');
            } finally {
              setUpdatingId(null);
            }
          },
        },
      ]
    );
  };

  const handleOpenEditDetails = (item: RecordingItem) => {
    setEditingItem(item);
    setEditTitleInput(item.title || '');
    setEditDescInput(item.description || '');
    setNotesInput(item.notes_text || '');
    setEditingDetailsModal(true);
  };

  const handleSaveRecordingDetails = async () => {
    if (!editingItem) return;
    if (!editTitleInput.trim()) {
      Alert.alert('Required', 'Please enter a recording title.');
      return;
    }
    setSavingDetails(true);
    try {
      if (!editingItem.is_local_only) {
        await updateCloudRecordingDetails(editingItem.id, {
          title: editTitleInput.trim(),
          description: editDescInput.trim(),
          notes_text: notesInput.trim(),
        });
      } else {
        await updateLocalRecordingDetails(
          editingItem.id,
          { title: editTitleInput.trim(), description: editDescInput.trim() },
          user?.uid
        );
      }
      setItems((prev) =>
        prev.map((it) =>
          it.id === editingItem.id
            ? {
                ...it,
                title: editTitleInput.trim(),
                description: editDescInput.trim(),
                notes_text: notesInput.trim(),
              }
            : it
        )
      );
      if (activePlayingItem?.id === editingItem.id) {
        setActivePlayingItem((prev) =>
          prev
            ? {
                ...prev,
                title: editTitleInput.trim(),
                description: editDescInput.trim(),
                notes_text: notesInput.trim(),
              }
            : null
        );
      }
      setEditingDetailsModal(false);
      setEditingItem(null);
      showToast({ type: 'success', message: 'Recording title and details saved.' });
    } catch (err: any) {
      Alert.alert('Save Failed', err?.message || 'Could not save details.');
    } finally {
      setSavingDetails(false);
    }
  };

  const handleDeleteRecording = (item: RecordingItem) => {
    if (!isDefaultOrg && activeOrgId && item.organization_id && item.organization_id !== activeOrgId) {
      Alert.alert('Permission Denied', 'Cannot delete a recording belonging to another organization.');
      return;
    }
    const canDelete = isAdmin || (isTeacher && item.teacher_id === user?.uid);
    if (!canDelete) return;

    const alertTitle = item.is_local_only ? 'Delete Local Recording' : 'Delete Recording';
    const alertMsg = item.is_local_only
      ? `Delete "${item.title || 'recording'}" permanently from this device storage? This action cannot be undone.`
      : `Delete "${item.title || 'recording'}" permanently from the Madrasa library? Enrolled students will lose access immediately.`;

    Alert.alert(alertTitle, alertMsg, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (activePlayingId === item.id) {
            await stopActiveSound();
          }
          setUpdatingId(item.id);
          try {
            if (item.is_local_only || item.id.startsWith('rec_local_')) {
              await deleteClassRecording(item.id);
            } else {
              await deleteCachedAudio(item.id, item.organization_id || activeOrgId || DEFAULT_ORGANIZATION_ID);
              await deleteCloudClassRecording(item.id, item.storage_path);
            }
            setItems((prev) => prev.filter((it) => it.id !== item.id));
            showToast({ type: 'success', message: 'Recording removed.' });
          } catch (error: unknown) {
            logFirestoreFailure(
              {
                collection: 'recordings',
                operation: 'delete',
                path: `recordings/${item.id}`,
                query: 'delete recording',
                role: profile?.role,
                status: profile?.status,
              },
              error
            );
            Alert.alert('Delete Failed', (error as any)?.message || 'Could not delete recording.');
          } finally {
            setUpdatingId(null);
          }
        },
      },
    ]);
  };

  const sortedItems = useMemo(() => {
    const base = Array.isArray(items) ? items : [];
    const q = search.trim().toLowerCase();

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfYesterday = new Date(startOfToday);
    startOfYesterday.setDate(startOfToday.getDate() - 1);
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setDate(startOfToday.getDate() - 7);
    const startOfMonth = new Date(startOfToday);
    startOfMonth.setDate(startOfToday.getDate() - 30);

    const filtered = base.filter((item) => {
      const matchSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        (item.teacher_name || '').toLowerCase().includes(q) ||
        (courseMap[item.course_id || ''] || '').toLowerCase().includes(q);
      const matchCourse = !selectedCourseId || item.course_id === selectedCourseId;
      if (!matchSearch || !matchCourse) return false;

      if (selectedDateFilter === 'all') return true;
      const d = parseRecordingDate(item);
      if (!d) return selectedDateFilter === 'older';
      const t = d.getTime();

      if (selectedDateFilter === 'today') {
        return t >= startOfToday.getTime();
      }
      if (selectedDateFilter === 'yesterday') {
        return t >= startOfYesterday.getTime() && t < startOfToday.getTime();
      }
      if (selectedDateFilter === 'week') {
        return t >= startOfWeek.getTime();
      }
      if (selectedDateFilter === 'month') {
        return t >= startOfMonth.getTime();
      }
      if (selectedDateFilter === 'older') {
        return t < startOfMonth.getTime();
      }
      return true;
    });

    filtered.sort((a, b) => {
      const da = parseRecordingDate(a)?.getTime() || 0;
      const db = parseRecordingDate(b)?.getTime() || 0;
      return sortOrder === 'desc' ? db - da : da - db;
    });

    return filtered;
  }, [items, search, selectedCourseId, selectedDateFilter, sortOrder, courseMap]);

  const courseOptions = useMemo(
    () => Object.entries(courseMap).map(([id, name]) => ({ id, name })),
    [courseMap]
  );

  const progressRatio = playbackDurationMs > 0 ? Math.min(1, playbackPositionMs / playbackDurationMs) : 0;
  const currentPosSec = Math.floor(playbackPositionMs / 1000);
  const totalDurSec = Math.floor(playbackDurationMs / 1000);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <View style={[styles.header, { paddingTop: insets.top + 10, backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity
          style={[styles.iconBtn, { backgroundColor: colors.surfaceAlt }]}
          onPress={() => goBackOrReplace(router, '/more')}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="arrow-back" size={20} color={colors.textMain} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.textMain }]}>Class Recordings</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>Listen, revise &amp; download Dars sessions</Text>
        </View>
        <TouchableOpacity
          style={[styles.iconBtn, { backgroundColor: colors.surfaceAlt }]}
          onPress={() => fetchRecordings()}
          accessibilityRole="button"
          accessibilityLabel="Refresh recordings"
        >
          <Ionicons name="refresh" size={18} color={colors.primary} />
        </TouchableOpacity>
      </View>

      {loading ? (
        <FullScreenLoader label="Loading recordings…" />
      ) : loadError ? (
        <RetryState
          title="Unable to load recordings"
          message={loadError}
          onRetry={() => {
            void fetchRecordings();
          }}
        />
      ) : (
        <>
          {/* Phase P0.1: Teacher Purdah & Device Retention Banner */}
          {isTeacher && (
            <View style={styles.purdahBanner}>
              <View style={styles.purdahIconContainer}>
                <Ionicons name="shield-checkmark" size={20} color="#059669" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.purdahTitle}>Privacy-First On-Device Recording (Purdah Protection)</Text>
                <Text style={styles.purdahNotice}>
                  Class audio recordings are saved privately on your device by default. Audio is only uploaded to Madrasa Cloud Storage if you explicitly tap Upload, and students cannot listen until you Publish.
                </Text>
                <Text style={styles.purdahWarning}>
                  ⚠️ Notice: Device loss, clearing app data, or uninstalling will permanently remove local recordings.
                </Text>
              </View>
            </View>
          )}

          {/* Search + Course filter + Date filter bar */}
          <RecordingsFilterBar
            search={search}
            onChangeSearch={setSearch}
            courseOptions={courseOptions}
            selectedCourseId={selectedCourseId}
            onSelectCourseId={setSelectedCourseId}
            selectedDateFilter={selectedDateFilter}
            onSelectDateFilter={setSelectedDateFilter}
            sortOrder={sortOrder}
            onToggleSortOrder={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
          />

          <FlatList
            removeClippedSubviews
            initialNumToRender={10}
            maxToRenderPerBatch={10}
            windowSize={5}
            data={sortedItems}
            keyExtractor={(item) => item.id}
            refreshControl={<ScreenRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
            contentContainerStyle={[styles.list, activePlayingItem ? { paddingBottom: 130 } : null]}
            renderItem={({ item }) => {
              const isThisPlaying = activePlayingId === item.id && isPlaying;
              const isThisLoaded = activePlayingId === item.id;
              const isLoadingThis = playbackLoadingId === item.id;
              const isOffline = Boolean(offlineMap[item.id]);
              const downloadPercent = downloadProgressMap[item.id];
              const isCloudUploading = cloudUploadingMap[item.id] !== undefined;
              const canManage = isAdmin || (isTeacher && item.teacher_id === user?.uid);

              return (
                <View style={[styles.card, isThisLoaded && styles.cardActive]}>
                  {/* Card Header Info */}
                  <View style={styles.cardHeader}>
                    <View style={styles.cardInfo}>
                      <View style={styles.cardTitleRow}>
                        <Text style={styles.cardTitle}>{item.title || 'Live Class Recording'}</Text>
                      </View>
                      <View style={styles.metaRow}>
                        <View style={styles.dateMetaBadge}>
                          <Ionicons name="calendar-outline" size={11} color={COLORS.primary} />
                          <Text style={styles.dateMetaText}>{formatRecordingDate(parseRecordingDate(item))}</Text>
                        </View>
                        <Text style={styles.cardMetaCourse}>{courseMap[item.course_id || ''] || 'General Session'}</Text>
                        {item.teacher_name ? (
                          <Text style={styles.cardMetaTeacher}> • {item.teacher_name}</Text>
                        ) : null}
                      </View>
                    </View>

                    {/* Duration / File Size Badge */}
                    {item.duration_sec && item.duration_sec > 0 ? (
                      <View style={styles.durationBadge}>
                        <Ionicons name="time-outline" size={11} color={COLORS.primary} />
                        <Text style={styles.durationText}>{formatDuration(item.duration_sec)}</Text>
                      </View>
                    ) : item.size_bytes && item.size_bytes > 0 ? (
                      <View style={styles.durationBadge}>
                        <Text style={styles.durationText}>{formatFileSize(item.size_bytes)}</Text>
                      </View>
                    ) : null}
                  </View>

                  {item.description ? (
                    <Text style={styles.cardDesc} numberOfLines={2}>
                      {item.description}
                    </Text>
                  ) : null}

                  {/* Badges: Publication Status, On-Device & Offline */}
                  <View style={styles.cardBadgesRow}>
                    {(isTeacher || isAdmin) && (
                      item.is_local_only ? (
                        <View style={styles.localPurdahBadge}>
                          <Ionicons name="shield-checkmark" size={12} color="#059669" />
                          <Text style={styles.localPurdahBadgeText}>On-Device Only • Purdah Protected</Text>
                        </View>
                      ) : item.is_published ? (
                        <View style={styles.pubBadge}>
                          <Ionicons name="checkmark-circle" size={12} color="#075B49" />
                          <Text style={styles.pubBadgeText}>Published (شائع شدہ)</Text>
                        </View>
                      ) : (
                        <View style={styles.draftBadge}>
                          <Ionicons name="eye-off-outline" size={12} color="#B45309" />
                          <Text style={styles.draftBadgeText}>Private Draft (غیر شائع)</Text>
                        </View>
                      )
                    )}

                    {!item.is_local_only && isOffline && (
                      <View style={styles.offlineNotice}>
                        <Ionicons name="checkmark-circle" size={12} color={COLORS.success} />
                        <Text style={styles.offlineNoticeText}>Offline Saved</Text>
                      </View>
                    )}
                  </View>

                  {/* Actions Row */}
                  <View style={styles.cardActionsRow}>
                    {/* Primary In-App Play Button */}
                    <TouchableOpacity
                      style={[styles.playBtn, isThisPlaying && styles.playBtnActive]}
                      onPress={() => void handleTogglePlayback(item)}
                      disabled={isLoadingThis}
                      accessibilityRole="button"
                      accessibilityLabel={`${isThisPlaying ? 'Pause' : isThisLoaded ? 'Resume' : 'Play'} ${item.title || 'recording'}`}
                    >
                      {isLoadingThis ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <>
                          <Ionicons
                            name={isThisPlaying ? 'pause' : 'play'}
                            size={16}
                            color={isThisPlaying ? '#fff' : COLORS.primary}
                          />
                          <Text style={[styles.playBtnText, isThisPlaying && styles.playBtnTextActive]}>
                            {isThisPlaying ? 'Pause' : isThisLoaded ? 'Resume' : 'Listen In-App'}
                          </Text>
                        </>
                      )}
                    </TouchableOpacity>

                    {/* Upload to Cloud Button (Teachers with local-only recordings) */}
                    {item.is_local_only && canManage && (
                      isCloudUploading ? (
                        <View style={styles.uploadProgressBtn}>
                          <ActivityIndicator size="small" color={COLORS.primary} />
                          <Text style={styles.uploadProgressText}>{cloudUploadingMap[item.id]}%</Text>
                        </View>
                      ) : (
                        <TouchableOpacity
                          style={styles.cloudUploadBtn}
                          onPress={() => void handleUploadToCloud(item)}
                          accessibilityRole="button"
                          accessibilityLabel={`Upload ${item.title || 'recording'} to cloud`}
                        >
                          <Ionicons name="cloud-upload-outline" size={14} color="#fff" />
                          <Text style={styles.cloudUploadBtnText}>Upload ☁️</Text>
                        </TouchableOpacity>
                      )
                    )}

                    {/* Publish / Unpublish Toggle (Cloud recordings) */}
                    {!item.is_local_only && canManage && (
                      <TouchableOpacity
                        style={[styles.publishToggleBtn, item.is_published && styles.unpublishBtn]}
                        onPress={() => handleTogglePublish(item)}
                        disabled={updatingId === item.id}
                        accessibilityRole="button"
                        accessibilityLabel={`${item.is_published ? 'Unpublish' : 'Publish'} ${item.title || 'recording'}`}
                      >
                        <Ionicons
                          name={item.is_published ? 'eye-off-outline' : 'share-outline'}
                          size={14}
                          color={item.is_published ? '#991B1B' : '#075B49'}
                        />
                        <Text style={[styles.publishToggleText, item.is_published && styles.unpublishText]}>
                          {item.is_published ? 'Unpublish' : 'Publish'}
                        </Text>
                      </TouchableOpacity>
                    )}

                    {/* Edit Details Button */}
                    {canManage && (
                      <TouchableOpacity
                        style={styles.editBtn}
                        onPress={() => handleOpenEditDetails(item)}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        accessibilityRole="button"
                        accessibilityLabel={`Edit details for ${item.title || 'recording'}`}
                      >
                        <Ionicons name="pencil-outline" size={15} color={COLORS.primary} />
                      </TouchableOpacity>
                    )}

                    {/* Offline Download / Delete Button (Hidden for on-device recordings) */}
                    {!item.is_local_only &&
                      (downloadPercent !== undefined ? (
                        <View style={styles.downloadProgressBtn}>
                          <ActivityIndicator size="small" color={COLORS.primary} />
                          <Text style={styles.downloadPercentText}>{downloadPercent}%</Text>
                        </View>
                      ) : isOffline ? (
                        <TouchableOpacity
                          style={styles.cachedBtn}
                          onPress={() => void handleDeleteOffline(item)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove offline copy of ${item.title || 'recording'}`}
                        >
                          <Ionicons name="cloud-done" size={16} color={COLORS.success} />
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          style={styles.downloadBtn}
                          onPress={() => void handleDownloadOffline(item)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          accessibilityRole="button"
                          accessibilityLabel={`Download ${item.title || 'recording'} for offline listening`}
                        >
                          <Ionicons name="download-outline" size={16} color={COLORS.primary} />
                        </TouchableOpacity>
                      ))}

                    {/* Delete Option */}
                    {canManage && (
                      <TouchableOpacity
                        style={styles.deleteBtn}
                        onPress={() => handleDeleteRecording(item)}
                        disabled={updatingId === item.id}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete ${item.title || 'recording'}`}
                      >
                        {updatingId === item.id ? (
                          <ActivityIndicator size="small" color={COLORS.error} />
                        ) : (
                          <Ionicons name="trash-outline" size={15} color={COLORS.error} />
                        )}
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            }}
            ListEmptyComponent={
              <EmptyState
                title={profile?.role === 'student' && Object.keys(courseMap).length === 0 ? 'No Enrolled Courses' : 'No recordings yet'}
                message={
                  profile?.role === 'student' && Object.keys(courseMap).length === 0
                    ? 'You must be enrolled in an active course to access class recordings.'
                    : search || selectedCourseId || selectedDateFilter !== 'all'
                    ? 'No recordings match your filter.'
                    : 'Live class recordings will appear here once teachers record audio sessions.'
                }
                icon="musical-notes-outline"
              />
            }
          />

          {/* Sticky Bottom Mini-Player with Scrubber & Skip Controls */}
          {activePlayingItem && (
            <View style={[styles.miniPlayer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
              {/* Seek Scrubber Bar on top of miniplayer */}
              <TouchableOpacity
                activeOpacity={1}
                style={styles.scrubberContainer}
                onPress={(e) => {
                  const x = e.nativeEvent.locationX;
                  const width = Dimensions.get('window').width - 32;
                  const ratio = Math.max(0, Math.min(1, x / width));
                  void handleSeekByRatio(ratio);
                }}
                accessibilityRole="adjustable"
                accessibilityLabel={`Recording playback progress ${Math.round(progressRatio * 100)} percent`}
              >
                <View style={styles.scrubberTrack}>
                  <View style={[styles.scrubberProgress, { width: `${progressRatio * 100}%` }]} />
                  <View style={[styles.scrubberKnob, { left: `${progressRatio * 100}%` }]} />
                </View>
              </TouchableOpacity>

              <View style={styles.miniPlayerContent}>
                {/* Expand Player Sheet Button */}
                <TouchableOpacity
                  style={styles.miniPlayerDetails}
                  accessibilityRole="button"
                  accessibilityLabel={`Expand full audio player for ${activePlayingItem.title || 'playing recording'}`}
                  onPress={() => setFullPlayerVisible(true)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.miniPlayerTitle} numberOfLines={1}>
                    {activePlayingItem.title || 'Playing Recording'}
                  </Text>
                  <View style={styles.miniPlayerSubRow}>
                    <Text style={styles.miniPlayerSub}>
                      {formatDuration(currentPosSec)} / {formatDuration(totalDurSec || activePlayingItem.duration_sec || 0)}
                    </Text>
                    {offlineMap[activePlayingItem.id] && (
                      <View style={styles.miniPlayerOfflineBadge}>
                        <Ionicons name="cloud-done" size={10} color={COLORS.success} />
                        <Text style={styles.miniPlayerOfflineText}>Offline</Text>
                      </View>
                    )}
                  </View>
                </TouchableOpacity>

                {/* Quick Controls Row */}
                <View style={styles.miniPlayerControls}>
                  <TouchableOpacity
                    style={styles.skipBtn}
                    onPress={() => void handleSkipSeconds(-10)}
                    hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel="Rewind 10 seconds"
                  >
                    <Ionicons name="play-back" size={16} color={COLORS.primary} />
                    <Text style={styles.skipBtnText}>10s</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.miniPlayerPlayBtn}
                    onPress={() => void handleTogglePlayback(activePlayingItem)}
                    hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel={isPlaying ? 'Pause recording' : 'Play recording'}
                  >
                    <Ionicons name={isPlaying ? 'pause' : 'play'} size={18} color="#fff" />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.skipBtn}
                    onPress={() => void handleSkipSeconds(10)}
                    hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel="Forward 10 seconds"
                  >
                    <Ionicons name="play-forward" size={16} color={COLORS.primary} />
                    <Text style={styles.skipBtnText}>10s</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.speedPill}
                    accessibilityRole="button"
                    accessibilityLabel={`Playback speed ${playbackSpeed}x. Tap to change`}
                    onPress={() => {
                      const nextIdx = (PLAYBACK_SPEEDS.indexOf(playbackSpeed) + 1) % PLAYBACK_SPEEDS.length;
                      void handleSetSpeed(PLAYBACK_SPEEDS[nextIdx]);
                    }}
                  >
                    <Text style={styles.speedPillText}>{playbackSpeed}x</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.miniPlayerCloseBtn}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    accessibilityRole="button"
                    accessibilityLabel="Close audio player"
                    onPress={() => void stopActiveSound()}
                  >
                    <Ionicons name="close" size={18} color={COLORS.textSecondary} />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          )}

          {/* Full Screen / Sheet Audio Player Modal */}
          {activePlayingItem && (
            <Modal
              visible={fullPlayerVisible}
              animationType="slide"
              transparent
              onRequestClose={() => setFullPlayerVisible(false)}
            >
              <View style={styles.modalOverlay}>
                <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 24) }]}>
                  {/* Modal Header */}
                  <View style={styles.modalHeader}>
                    <View style={styles.modalGrabber} />
                    <TouchableOpacity
                      style={styles.modalCloseBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Collapse audio player"
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      onPress={() => setFullPlayerVisible(false)}
                    >
                      <Ionicons name="chevron-down" size={24} color={COLORS.textMain} />
                    </TouchableOpacity>
                  </View>

                  {/* Artwork / Icon Box */}
                  <View style={styles.modalArtwork}>
                    <Ionicons name="mic-circle" size={64} color={COLORS.primary} />
                    <Text style={styles.modalArtworkLabel}>Madrasa Live Session Audio</Text>
                  </View>

                  {/* Title & Teacher Details */}
                  <View style={styles.modalMetaSection}>
                    <Text style={styles.modalTitle} numberOfLines={2}>
                      {activePlayingItem.title || 'Live Class Recording'}
                    </Text>
                    <Text style={styles.modalCourse}>
                      {courseMap[activePlayingItem.course_id || ''] || 'General Course'} • {activePlayingItem.teacher_name || 'Ustaadha'}
                    </Text>
                    {offlineMap[activePlayingItem.id] && (
                      <View style={styles.modalOfflineBadge}>
                        <Ionicons name="checkmark-circle" size={14} color={COLORS.success} />
                        <Text style={styles.modalOfflineText}>Saved Locally on Device (Zero Data Streaming)</Text>
                      </View>
                    )}
                  </View>

                  {/* Interactive Scrubber Slider */}
                  <View style={styles.modalScrubberSection}>
                    <TouchableOpacity
                      activeOpacity={1}
                      style={styles.modalScrubberTouchArea}
                      accessibilityRole="adjustable"
                      accessibilityLabel={`Playback position ${formatDuration(currentPosSec)} of ${formatDuration(totalDurSec || activePlayingItem.duration_sec || 0)}`}
                      onPress={(e) => {
                        const x = e.nativeEvent.locationX;
                        const width = Dimensions.get('window').width - 48;
                        const ratio = Math.max(0, Math.min(1, x / width));
                        void handleSeekByRatio(ratio);
                      }}
                    >
                      <View style={styles.modalScrubberTrack}>
                        <View style={[styles.modalScrubberFill, { width: `${progressRatio * 100}%` }]} />
                        <View style={[styles.modalScrubberThumb, { left: `${progressRatio * 100}%` }]} />
                      </View>
                    </TouchableOpacity>
                    <View style={styles.modalTimeRow}>
                      <Text style={styles.modalTimeText}>{formatDuration(currentPosSec)}</Text>
                      <Text style={styles.modalTimeText}>
                        -{formatDuration(Math.max(0, totalDurSec - currentPosSec))}
                      </Text>
                    </View>
                  </View>

                  {/* Large Controls Row */}
                  <View style={styles.modalControlsRow}>
                    <TouchableOpacity
                      style={styles.modalSkipBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Rewind 10 seconds"
                      onPress={() => void handleSkipSeconds(-10)}
                    >
                      <Ionicons name="play-back" size={24} color={COLORS.primary} />
                      <Text style={styles.modalSkipText}>-10s</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.modalMainPlayBtn}
                      accessibilityRole="button"
                      accessibilityLabel={isPlaying ? 'Pause recording' : 'Play recording'}
                      onPress={() => void handleTogglePlayback(activePlayingItem)}
                    >
                      <Ionicons name={isPlaying ? 'pause' : 'play'} size={32} color="#fff" />
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.modalSkipBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Forward 10 seconds"
                      onPress={() => void handleSkipSeconds(10)}
                    >
                      <Ionicons name="play-forward" size={24} color={COLORS.primary} />
                      <Text style={styles.modalSkipText}>+10s</Text>
                    </TouchableOpacity>
                  </View>

                  {/* Speed Selector Pills */}
                  <View style={styles.modalSpeedSection}>
                    <Text style={styles.modalSpeedLabel}>Playback Speed:</Text>
                    <View style={styles.modalSpeedPillsRow}>
                      {PLAYBACK_SPEEDS.map((spd) => (
                        <TouchableOpacity
                          key={spd}
                          accessibilityRole="radio"
                          accessibilityLabel={`Playback speed ${spd}x`}
                          accessibilityState={{ selected: playbackSpeed === spd }}
                          style={[
                            styles.modalSpeedChoice,
                            playbackSpeed === spd && styles.modalSpeedChoiceActive,
                          ]}
                          onPress={() => void handleSetSpeed(spd)}
                        >
                          <Text
                            style={[
                              styles.modalSpeedChoiceText,
                              playbackSpeed === spd && styles.modalSpeedChoiceTextActive,
                            ]}
                          >
                            {spd}x
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>

                  {/* Dars Notes & Reference Material Section */}
                  <View style={styles.modalNotesSection}>
                    <View style={styles.modalNotesHeader}>
                      <View style={styles.modalNotesTitleRow}>
                        <Ionicons name="book-outline" size={16} color={COLORS.primary} />
                        <Text style={styles.modalNotesTitle}>Dars Notes & Tajweed Rules</Text>
                      </View>
                      {(isAdmin || (isTeacher && activePlayingItem.teacher_id === user?.uid)) && (
                        <TouchableOpacity
                          style={styles.editNotesBtn}
                          accessibilityRole="button"
                          accessibilityLabel={activePlayingItem.notes_text ? 'Edit Dars notes' : 'Add Dars notes'}
                          onPress={() => {
                            setNotesInput(activePlayingItem.notes_text || '');
                            setEditingNotesModal(true);
                          }}
                        >
                          <Ionicons name="create-outline" size={13} color={COLORS.primary} />
                          <Text style={styles.editNotesBtnText}>
                            {activePlayingItem.notes_text ? 'Edit Notes' : '+ Add Notes'}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    {activePlayingItem.notes_text ? (
                      <View style={styles.modalNotesCard}>
                        <Text style={styles.modalNotesText}>{activePlayingItem.notes_text}</Text>
                      </View>
                    ) : (
                      <Text style={styles.modalNotesEmpty}>
                        {isTeacher
                          ? 'No notes attached yet. Tap "+ Add Notes" to write Tajweed points for your students.'
                          : 'Ustaadha has not attached written notes for this Dars.'}
                      </Text>
                    )}
                  </View>
                </View>
              </View>
            </Modal>
          )}

          {/* Edit Dars Notes Modal */}
          {activePlayingItem && (
            <Modal
              visible={editingNotesModal}
              animationType="fade"
              transparent
              onRequestClose={() => setEditingNotesModal(false)}
            >
              <View style={styles.notesModalOverlay}>
                <View style={styles.notesModalCard}>
                  <View style={styles.notesModalHeader}>
                    <Text style={styles.notesModalTitle}>Edit Dars Notes</Text>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Close edit Dars notes modal"
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      onPress={() => setEditingNotesModal(false)}
                    >
                      <Ionicons name="close" size={20} color={COLORS.textSecondary} />
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.notesModalSub}>
                    Write Tajweed guidelines, homework, or lesson summary for students:
                  </Text>
                  <TextInput
                    style={styles.notesTextInput}
                    multiline
                    numberOfLines={4}
                    placeholder="e.g. Surah Al-Mulk Ayah 1-5 Tajweed: focus on Ghunnah on Noon Mushaddad and Ikhfa..."
                    placeholderTextColor={COLORS.textMuted}
                    value={notesInput}
                    onChangeText={setNotesInput}
                    textAlignVertical="top"
                  />
                  <View style={styles.notesModalActions}>
                    <TouchableOpacity
                      style={styles.notesCancelBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Cancel editing Dars notes"
                      onPress={() => setEditingNotesModal(false)}
                    >
                      <Text style={styles.notesCancelText}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.notesSaveBtn, savingNotes && { opacity: 0.7 }]}
                      accessibilityRole="button"
                      accessibilityLabel="Save Dars notes"
                      accessibilityState={{ disabled: savingNotes, busy: savingNotes }}
                      onPress={async () => {
                        if (!activePlayingItem) return;
                        if (activePlayingItem.is_local_only || activePlayingItem.id.startsWith('rec_local_')) {
                          Alert.alert('Upload Required', 'Please upload this local recording to the cloud before saving Dars notes.');
                          return;
                        }
                        setSavingNotes(true);
                        try {
                          await updateCloudRecordingDetails(activePlayingItem.id, {
                            notes_text: notesInput.trim(),
                          });
                          setActivePlayingItem((prev) =>
                            prev ? { ...prev, notes_text: notesInput.trim() } : null
                          );
                          setItems((prev) =>
                            prev.map((it) =>
                              it.id === activePlayingItem.id
                                ? { ...it, notes_text: notesInput.trim() }
                                : it
                            )
                          );
                          setEditingNotesModal(false);
                          showToast({ type: 'success', message: 'Dars notes saved.' });
                        } catch (err: any) {
                          Alert.alert('Save Failed', err?.message || 'Could not save notes.');
                        } finally {
                          setSavingNotes(false);
                        }
                      }}
                      disabled={savingNotes}
                    >
                      {savingNotes ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <Text style={styles.notesSaveText}>Save Notes</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            </Modal>
          )}

          {/* Edit Recording Details Modal (Title, Description, Notes) */}
          <Modal
            visible={editingDetailsModal}
            animationType="fade"
            transparent
            onRequestClose={() => {
              setEditingDetailsModal(false);
              setEditingItem(null);
            }}
          >
            <View style={styles.notesModalOverlay}>
              <View style={styles.notesModalCard}>
                <View style={styles.notesModalHeader}>
                  <Text style={styles.notesModalTitle}>Edit Recording Details</Text>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Close edit recording details modal"
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    onPress={() => {
                      setEditingDetailsModal(false);
                      setEditingItem(null);
                    }}
                  >
                    <Ionicons name="close" size={20} color={COLORS.textSecondary} />
                  </TouchableOpacity>
                </View>

                <Text style={styles.detailsInputLabel}>Title (عنوان):</Text>
                <TextInput
                  style={styles.detailsTextInput}
                  placeholder="Recording title..."
                  placeholderTextColor={COLORS.textMuted}
                  value={editTitleInput}
                  onChangeText={setEditTitleInput}
                />

                <Text style={styles.detailsInputLabel}>Description / Topic (تفصیل / موضوع):</Text>
                <TextInput
                  style={styles.detailsTextInput}
                  placeholder="e.g. Surah Al-Baqarah Ayah 255-257 Tilawat & Tajweed..."
                  placeholderTextColor={COLORS.textMuted}
                  value={editDescInput}
                  onChangeText={setEditDescInput}
                />

                <Text style={styles.detailsInputLabel}>Dars Notes & Homework (درسی نوٹس):</Text>
                <TextInput
                  style={[styles.notesTextInput, { height: 90 }]}
                  multiline
                  numberOfLines={3}
                  placeholder="Tajweed rules, notes, or homework for students..."
                  placeholderTextColor={COLORS.textMuted}
                  value={notesInput}
                  onChangeText={setNotesInput}
                  textAlignVertical="top"
                />

                <View style={styles.notesModalActions}>
                  <TouchableOpacity
                    style={styles.notesCancelBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel recording detail changes"
                    onPress={() => {
                      setEditingDetailsModal(false);
                      setEditingItem(null);
                    }}
                  >
                    <Text style={styles.notesCancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.notesSaveBtn, savingDetails && { opacity: 0.7 }]}
                    accessibilityRole="button"
                    accessibilityLabel="Save recording details"
                    accessibilityState={{ disabled: savingDetails, busy: savingDetails }}
                    onPress={handleSaveRecordingDetails}
                    disabled={savingDetails}
                  >
                    {savingDetails ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={styles.notesSaveText}>Save Changes</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </Modal>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceAlt,
  },
  title: { fontSize: 20, fontWeight: '800', color: COLORS.primary },
  subtitle: { fontSize: 12, color: COLORS.textMuted },
  list: { padding: SPACING.md, gap: 10, paddingBottom: 32 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    ...SHADOWS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  cardActive: {
    borderColor: COLORS.primary,
    backgroundColor: '#F0FAF5',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardInfo: { flex: 1 },
  cardTitle: { fontSize: 14, fontWeight: '700', color: COLORS.textMain },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  cardMetaCourse: { fontSize: 12, fontWeight: '600', color: COLORS.primary },
  cardMetaTeacher: { fontSize: 12, color: COLORS.textSecondary },
  cardDesc: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  durationBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8F5EE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    gap: 3,
  },
  durationText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  offlineNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    gap: 5,
  },
  offlineNoticeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#075B49',
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  playBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.primary,
    backgroundColor: '#E8F5EE',
    gap: 6,
  },
  playBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  playBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  playBtnTextActive: { color: '#fff' },
  downloadBtn: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: '#C6E8D4',
    backgroundColor: '#E8F5EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cachedBtn: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    backgroundColor: '#D1FAE5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadProgressBtn: {
    width: 44,
    height: 36,
    borderRadius: RADIUS.md,
    backgroundColor: '#E8F5EE',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  downloadPercentText: {
    fontSize: 9,
    fontWeight: '700',
    color: COLORS.primary,
  },
  externalBtn: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtn: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FFF1F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterArea: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 8,
  },
  searchInput: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    color: COLORS.textMain,
    fontSize: 14,
  },
  courseFilterRow: { gap: 8, paddingBottom: 4 },
  courseChip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
  },
  courseChipActive: { borderColor: COLORS.primary, backgroundColor: COLORS.surfaceAlt },
  courseChipText: { fontSize: 12, color: COLORS.textMuted, fontWeight: '600' },
  courseChipTextActive: { color: COLORS.primary },

  /* Mini-Player Styles */
  miniPlayer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    ...SHADOWS.header,
  },
  scrubberContainer: {
    height: 12,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  scrubberTrack: {
    height: 3,
    backgroundColor: '#D1E7DD',
    borderRadius: 2,
    position: 'relative',
  },
  scrubberProgress: {
    height: 3,
    backgroundColor: COLORS.primary,
    borderRadius: 2,
  },
  scrubberKnob: {
    position: 'absolute',
    top: -4,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: COLORS.primary,
    marginLeft: -5,
  },
  miniPlayerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingTop: 4,
    gap: 8,
  },
  miniPlayerDetails: { flex: 1 },
  miniPlayerTitle: { fontSize: 13, fontWeight: '700', color: COLORS.textMain },
  miniPlayerSubRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 },
  miniPlayerSub: { fontSize: 11, color: COLORS.primary, fontWeight: '600' },
  miniPlayerOfflineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: RADIUS.sm,
    gap: 2,
  },
  miniPlayerOfflineText: { fontSize: 9, fontWeight: '700', color: '#075B49' },
  miniPlayerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  skipBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  skipBtnText: { fontSize: 8, fontWeight: '700', color: COLORS.primary },
  miniPlayerPlayBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedPill: {
    backgroundColor: '#E8F5EE',
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: '#C6E8D4',
  },
  speedPillText: { fontSize: 10, fontWeight: '700', color: COLORS.primary },
  miniPlayerCloseBtn: { padding: 4 },

  /* Modal Full Player Styles */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: SPACING.lg,
    paddingTop: 12,
    gap: SPACING.md,
  },
  modalHeader: {
    alignItems: 'center',
    position: 'relative',
    paddingBottom: 4,
  },
  modalGrabber: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.border,
  },
  modalCloseBtn: {
    position: 'absolute',
    right: 0,
    top: -4,
    padding: 4,
  },
  modalArtwork: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.lg,
    backgroundColor: '#F0F7F4',
    borderRadius: RADIUS.lg,
    gap: 8,
  },
  modalArtworkLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  modalMetaSection: {
    gap: 4,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textMain,
  },
  modalCourse: {
    fontSize: 13,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  modalOfflineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    gap: 4,
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  modalOfflineText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#075B49',
  },
  modalScrubberSection: {
    gap: 6,
  },
  modalScrubberTouchArea: {
    height: 24,
    justifyContent: 'center',
  },
  modalScrubberTrack: {
    height: 4,
    backgroundColor: '#D1E7DD',
    borderRadius: 2,
    position: 'relative',
  },
  modalScrubberFill: {
    height: 4,
    backgroundColor: COLORS.primary,
    borderRadius: 2,
  },
  modalScrubberThumb: {
    position: 'absolute',
    top: -6,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: COLORS.primary,
    marginLeft: -8,
  },
  modalTimeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  modalTimeText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  modalControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
    paddingVertical: SPACING.xs,
  },
  modalSkipBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  modalSkipText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.primary,
  },
  modalMainPlayBtn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.card,
  },
  modalSpeedSection: {
    gap: 8,
    paddingTop: 4,
  },
  modalSpeedLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  modalSpeedPillsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modalSpeedChoice: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSpeedChoiceActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  modalSpeedChoiceText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  modalSpeedChoiceTextActive: {
    color: '#fff',
  },
  modalNotesSection: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: 8,
    marginTop: 4,
  },
  modalNotesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalNotesTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modalNotesTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  editNotesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: '#E8F5EE',
    borderRadius: RADIUS.sm,
  },
  editNotesBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  modalNotesCard: {
    backgroundColor: COLORS.surface,
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  modalNotesText: {
    fontSize: 12,
    color: COLORS.textMain,
    lineHeight: 18,
  },
  modalNotesEmpty: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontStyle: 'italic',
    lineHeight: 16,
  },
  notesModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  notesModalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    width: '100%',
    maxWidth: 450,
    gap: 12,
    ...SHADOWS.card,
  },
  notesModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  notesModalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textMain,
  },
  notesModalSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  notesTextInput: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    fontSize: 13,
    color: COLORS.textMain,
    minHeight: 100,
  },
  notesModalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  notesCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADIUS.full,
  },
  notesCancelText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  notesSaveBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: RADIUS.full,
  },
  notesSaveText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#fff',
  },
  purdahBanner: {
    flexDirection: 'row',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
    gap: 12,
    alignItems: 'flex-start',
  },
  purdahIconContainer: {
    marginTop: 2,
  },
  purdahTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#075B49',
    marginBottom: 4,
  },
  purdahNotice: {
    fontSize: 12,
    color: '#075B49',
    lineHeight: 17,
  },
  purdahWarning: {
    fontSize: 11,
    fontWeight: '600',
    color: '#B45309',
    marginTop: 4,
  },
  localPurdahBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    alignSelf: 'flex-start',
    gap: 5,
    marginBottom: 8,
  },
  localPurdahBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#075B49',
  },
  subFilterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    marginTop: 8,
    marginBottom: 4,
    gap: 8,
  },
  dateFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  dateChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  dateChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  dateChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  sortToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sortToggleText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  dateMetaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.surfaceAlt,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginRight: 6,
  },
  dateMetaText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.primaryDeep,
  },
  cardBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pubBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#D1FAE5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
    gap: 4,
  },
  pubBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#075B49',
  },
  draftBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
    gap: 4,
  },
  draftBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#B45309',
  },
  cloudUploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    gap: 4,
  },
  cloudUploadBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  uploadProgressBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    backgroundColor: '#E8F5EE',
    gap: 4,
  },
  uploadProgressText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.primary,
  },
  publishToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 9,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    gap: 4,
  },
  unpublishBtn: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  publishToggleText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#075B49',
  },
  unpublishText: {
    color: '#991B1B',
  },
  editBtn: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailsInputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMain,
    marginTop: 6,
    marginBottom: 4,
  },
  detailsTextInput: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontSize: 13,
    color: COLORS.textMain,
  },
});


