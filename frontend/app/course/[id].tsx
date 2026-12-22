/* eslint-disable react-hooks/exhaustive-deps */
/* eslint-disable @typescript-eslint/no-unused-vars */

import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  StatusBar,
  Linking,
  ActivityIndicator,
  AppState,
  Modal,
  TextInput,
} from "react-native";
import { Image } from "expo-image";
import { CourseTabBar } from "@/components/course/CourseTabBar";
import { CourseDetailSkeleton } from "@/components/ui";
import { CourseOverviewTab } from "@/components/course/CourseOverviewTab";
import { CourseLiveRecTab } from "@/components/course/CourseLiveRecTab";
import { CourseAudioDarsTab } from "@/components/course/CourseAudioDarsTab";
import { CourseCurriculumTab } from "@/components/course/CourseCurriculumTab";
import { CourseFormModals } from "@/components/course/CourseFormModals";
import { useLocalSearchParams, useRouter } from "expo-router";
import { goBackOrReplace } from "@/lib/navigation";
import { UniversalShareStudioModal } from "@/components/share/UniversalShareStudioModal";
import type { ShareStudioPayload } from "@/lib/shareStudioRenderer";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { Audio, type AudioSound } from "@/lib/audioEngine";
import { WebView } from "react-native-webview";
import {
  COLORS,
  SPACING,
  RADIUS,
  SHADOWS,
  getCourseImage,
  getTeacherAvatar,
} from "@/constants/theme";
import { useData } from "@/context/DataContext";
import { doesTeacherAssignmentMatch } from "@/lib/teacherIdentity";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { ScalePressable, ScreenRefreshControl, EmptyState } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import { useGlobalAudio } from "@/context/GlobalAudioContext";
import { claimAudioFocus, releaseAudioFocus } from "@/lib/audioCoordinator";

import { normalizeMeetUrl, prepareExternalUrl } from "@/lib/links";
import { filterTeacherAssignedCourses } from "@/lib/enrollments";
import { resolveAuthenticatedRecordingPlaybackUrl } from "@/lib/classRecordingCloud";
import { startLiveClass, subscribeActiveLiveClass, type LiveClass } from "@/lib/liveClasses";
import { loadAssignmentDraft, saveAssignmentDraft } from "@/lib/lmsHardening";
import {
  AUDIO_LESSON_MAX_BYTES,
  deleteAudioLesson,
  fetchAudioLessonsPage,
  updateAudioLesson,
  uploadAudioLesson,
  validateAudioLessonFile,
  type AudioLesson,
} from "@/lib/audioLessons";
import { saveDarsPlaybackPosition, loadDarsPlaybackPosition } from "@/lib/quranStorage";
import { enrollInFreeCourse } from "@/lib/razorpayFunctions";
import { isAuthoritativelyFreeCourse } from "@/lib/officialCourses";
import { DEFAULT_ORGANIZATION_ID } from "@/lib/tenantContext";
import { useToast } from "@/components/ui/ToastProvider";



function sanitizeFileName(fileName?: string | null): string {
  const base = String(fileName || "submission")
    .trim()
    .replace(/[^A-Za-z0-9._-]/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 90);
  return base.length >= 3 ? base : `submission_${Date.now()}`;
}


function formatAudioDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function formatFileSize(bytes: number): string {
  if (!bytes) return "Unknown size";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatAudioUploadDate(value?: { toDate?: () => Date } | null): string {
  try {
    const date = value?.toDate ? value.toDate() : null;
    if (!date) return "Recently uploaded";
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  } catch {
    return "Recently uploaded";
  }
}



function getAssignmentUploadError(error: any): string {
  const message = String(error?.message || "").toLowerCase();
  if (message.includes("permission") || message.includes("unauthorized")) {
    return "Upload permission denied. Please sign in again and retry.";
  }
  if (message.includes("network")) {
    return "Network issue during upload. Please check your internet and retry.";
  }
  if (message.includes("unsupported")) return String(error?.message);
  if (message.includes("too large")) return String(error?.message);
  return "Unable to upload assignment file right now. Please retry.";
}

export default function CourseDetailScreen() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const courseId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const { isMiniPlayerVisible, currentTrack, stopTrack: stopGlobalTrack } = useGlobalAudio();
  const hasActiveMiniPlayer = isMiniPlayerVisible && Boolean(currentTrack);
  const {
    courses,
    teachers,
    loading,
    getModulesForCourse,
    getLessonsForModule,
    lessonProgress,
    markLessonComplete,
    markLessonOpened,
    getAssignmentsForLesson,
    getSubmissionForAssignment,
    getSubmissionsForAssignment,
    submitAssignment,
    reviewSubmission,
    isEnrolledInCourse,
  } = useData();
  const { user, profile } = useAuth();
  const [recordings, setRecordings] = useState<
    {
      id: string;
      title: string;
      description: string;
      file_url: string;
      lesson_id?: string;
    }[]
  >([]);
  const [expandedLessonId, setExpandedLessonId] = useState<string | null>(null);
  const [playerVisible, setPlayerVisible] = useState(false);
  const [playerUrl, setPlayerUrl] = useState("");
  const [playerSourceUrl, setPlayerSourceUrl] = useState("");
  const [playerError, setPlayerError] = useState(false);

  const [activeAssignmentId, setActiveAssignmentId] = useState<string>("");
  const [submissionModalVisible, setSubmissionModalVisible] = useState(false);
  const [submittingAssignment, setSubmittingAssignment] = useState(false);
  const [submissionText, setSubmissionText] = useState("");
  const [externalFileUrl, setExternalFileUrl] = useState("");

  const [reviewModalVisible, setReviewModalVisible] = useState(false);
  const [activeSubmissionId, setActiveSubmissionId] = useState("");
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [reviewGrade, setReviewGrade] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [activeLiveClass, setActiveLiveClass] = useState<LiveClass | null>(null);
  const [startingLiveClass, setStartingLiveClass] = useState(false);
  const [meetUrlModalVisible, setMeetUrlModalVisible] = useState(false);
  const [meetUrlInput, setMeetUrlInput] = useState("");
  const [fatalError] = useState<string>("");
  const [audioLessons, setAudioLessons] = useState<AudioLesson[]>([]);
  const [audioSearch, setAudioSearch] = useState("");
  const [audioCursor, setAudioCursor] = useState<any>(null);
  const [audioHasMore, setAudioHasMore] = useState(false);
  const [loadingAudioLessons, setLoadingAudioLessons] = useState(false);
  const [audioLessonModalVisible, setAudioLessonModalVisible] = useState(false);
  const [editingAudioLesson, setEditingAudioLesson] = useState<AudioLesson | null>(null);
  const [audioTitle, setAudioTitle] = useState("");
  const [audioDescription, setAudioDescription] = useState("");
  const [audioUploading, setAudioUploading] = useState(false);
  const [audioUploadError, setAudioUploadError] = useState("");
  const [audioUrlInput, setAudioUrlInput] = useState("");
  const [activeAudioLesson, setActiveAudioLesson] = useState<AudioLesson | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioPosition, setAudioPosition] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioSpeed, setAudioSpeed] = useState(1.0);
  const audioSpeedRef = useRef(1.0);
  const audioSoundRef = useRef<AudioSound | null>(null);

  const course = courses.find((c) => c.id === courseId);
  const rawClassTime = course?.class_time || course?.time || "";

  // Helper to format/sanitize time strings (e.g. "01 12" -> "1:12 PM", "14:30" -> "2:30 PM")
  const formatScheduleTime = (timeStr?: string) => {
    if (!timeStr) return "";
    const clean = timeStr.trim();
    const match = clean.match(/^(\d{1,2})[\s:.]+(\d{2})(?:\s*([apAP][mM]))?$/);
    if (match) {
      let h = parseInt(match[1], 10);
      const m = match[2];
      const meridiem = match[3] ? match[3].toUpperCase() : (h < 12 ? 'AM' : 'PM');
      const displayH = h > 12 ? h - 12 : (h === 0 ? 12 : h);
      return `${displayH}:${m} ${meridiem}`;
    }
    return clean;
  };

  // Helper to sanitize schedule days and fix common typos (e.g. "Thrusday" -> "Thursday")
  const formatScheduleDay = (scheduleStr?: string) => {
    if (!scheduleStr) return "";
    return scheduleStr
      .replace(/Thrusday/gi, 'Thursday')
      .replace(/Wenesday/gi, 'Wednesday')
      .replace(/Tusday/gi, 'Tuesday')
      .replace(/Satuday/gi, 'Saturday');
  };

  const classTimeLabel = formatScheduleTime(rawClassTime);
  const meetLink = normalizeMeetUrl(
    course?.meet_link || course?.class_link || "",
  );
  const [activeTab, setActiveTab] = useState<'overview' | 'live' | 'audio' | 'curriculum'>('overview');
  const currentTeacher = useMemo(() => {
    const exactId = teachers.find((t) => t.id === user?.uid || (t as any).user_uid === user?.uid);
    if (exactId) return exactId;
    if (!profile?.name) return undefined;
    return teachers.find((t) =>
      doesTeacherAssignmentMatch({ teacher_id: null, teacher_name: t.name }, { id: null, name: profile.name })
    );
  }, [teachers, user?.uid, profile?.name]);

  const isAssignedTeacher = useMemo(() => {
    if (!course) return false;
    return filterTeacherAssignedCourses([course], currentTeacher, user?.uid).length > 0;
  }, [course, currentTeacher, user?.uid]);

  const isAdmin = profile?.role === "admin" || profile?.role === "super_admin";
  const isTeacher = profile?.role === "teacher" || profile?.role === "assistant_teacher";
  const canManageClass = isAdmin || (profile?.role === "teacher" && isAssignedTeacher);
  const isReviewer = isAdmin || (isTeacher && isAssignedTeacher);
  const isEnrolled = courseId ? isEnrolledInCourse(courseId) : false;
  const isStudent = profile?.role === "student";
  const isLockedForStudent = isStudent && !isEnrolled;
  const [enrollingFree, setEnrollingFree] = useState(false);
  const [courseSharePayload, setCourseSharePayload] = useState<ShareStudioPayload | null>(null);

  const handleFreeEnroll = async () => {
    if (!courseId || enrollingFree) return;
    try {
      setEnrollingFree(true);
      await enrollInFreeCourse({ courseId });
      Alert.alert("Mubarak! 🎓", "Aapka is free course mein kamyabi ke sath dakhila ho gaya hai.");
    } catch (err: any) {
      Alert.alert("Enrollment Error", err?.message || "Failed to complete free enrollment.");
    } finally {
      setEnrollingFree(false);
    }
  };


  const courseOrgId = String(course?.organization_id || profile?.organization_id || DEFAULT_ORGANIZATION_ID).trim() || DEFAULT_ORGANIZATION_ID;

  useEffect(() => {
    if (!courseId || isLockedForStudent) {
      setActiveLiveClass(null);
      return;
    }
    const unsub = subscribeActiveLiveClass(courseId, setActiveLiveClass, courseOrgId);
    return unsub;
  }, [courseId, isLockedForStudent, courseOrgId]);

  useEffect(() => {
    if (!courseId || isLockedForStudent) {
      setRecordings([]);
      return;
    }
    const isStaff = profile?.role === 'admin' || profile?.role === 'super_admin' || profile?.role === 'teacher' || profile?.role === 'assistant_teacher';
    try {
      const q = isStaff
        ? query(collection(db, "recordings"), where("course_id", "==", courseId))
        : query(
            collection(db, "recordings"),
            where("course_id", "==", courseId),
            where("is_published", "==", true),
            where("is_deleted", "==", false)
          );
      const unsub = onSnapshot(
        q,
        (snap) => {
          const arr: {
            id: string;
            title: string;
            description: string;
            file_url: string;
            lesson_id?: string;
          }[] = [];
          snap.forEach((d) => {
            const raw = d.data() as any;
            const isPub = raw.is_published === true || raw.status === 'published' || raw.recording_status === 'published';
            const isDel = raw.is_deleted === true || raw.status === 'deleted';
            if (isDel) return;
            if (!isStaff && !isPub) return;
            arr.push({ id: d.id, ...raw });
          });
          setRecordings(arr);
        },
        () => {
          setRecordings([]);
        },
      );
      return unsub;
    } catch {
      setRecordings([]);
      return () => {};
    }
  }, [courseId, isLockedForStudent, profile?.role]);

  const loadAudioLessons = async (reset = true) => {
    if (!courseId || isLockedForStudent) {
      if (reset) setAudioLessons([]);
      return;
    }
    setLoadingAudioLessons(true);
    try {
      const page = await fetchAudioLessonsPage(courseId, audioSearch, reset ? null : audioCursor);
      setAudioLessons((prev) => (reset ? page.lessons : [...prev, ...page.lessons]));
      setAudioCursor(page.cursor);
      setAudioHasMore(page.hasMore);
    } catch (e) {
      console.log("[CourseDetail] loadAudioLessons ERROR", e);
      if (reset) setAudioLessons([]);
    } finally {
      setLoadingAudioLessons(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => { void loadAudioLessons(true); }, 250);
    return () => clearTimeout(t);
  }, [courseId, audioSearch]);

  useEffect(() => () => {
    audioSoundRef.current?.unloadAsync().catch(() => {});
    audioSoundRef.current = null;
  }, []);

  const showJoinNow = useMemo(() => {
    if (!classTimeLabel) return true;
    const match = classTimeLabel.trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
    if (!match) return true;
    let hh = Number(match[1]);
    const mm = Number(match[2]);
    const meridiem = match[3]?.toUpperCase();
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) return true;
    if (meridiem === "PM" && hh < 12) hh += 12;
    if (meridiem === "AM" && hh === 12) hh = 0;
    const now = new Date();
    const slot = new Date();
    slot.setHours(hh, mm, 0, 0);
    return Math.abs(now.getTime() - slot.getTime()) <= 60 * 60 * 1000;
  }, [classTimeLabel]);
  const modules = useMemo(
    () => (course ? getModulesForCourse(course.id) : []),
    [course, getModulesForCourse],
  );
  const generalRecordings = useMemo(
    () => recordings.filter((r) => !r.lesson_id),
    [recordings],
  );
  const safeModules = Array.isArray(modules) ? modules : [];
  const safeProgress = lessonProgress || {};

  const toEmbeddableUrl = (url: string): string => {
    const clean = url.trim();
    if (!clean) return clean;
    const youtubeWatchMatch = clean.match(/youtube\.com\/watch\?v=([^&]+)/i);
    if (youtubeWatchMatch?.[1])
      return `https://www.youtube.com/embed/${youtubeWatchMatch[1]}`;
    const youtubeShortMatch = clean.match(/youtu\.be\/([^?&]+)/i);
    if (youtubeShortMatch?.[1])
      return `https://www.youtube.com/embed/${youtubeShortMatch[1]}`;
    const driveMatch = clean.match(/drive\.google\.com\/file\/d\/([^/]+)/i);
    if (driveMatch?.[1])
      return `https://drive.google.com/file/d/${driveMatch[1]}/preview`;
    return clean;
  };

  const openRecordingPlayer = async (url: string, recordingId?: string, recordingTitle?: string) => {
    try {
      const isEmbedVideo = /youtube\.com|youtu\.be|drive\.google\.com/i.test(url || '');
      if (isEmbedVideo) {
        const embedUrl = toEmbeddableUrl(url);
        if (!embedUrl) return;
        setPlayerError(false);
        setPlayerSourceUrl(url);
        setPlayerUrl(embedUrl);
        setPlayerVisible(true);
        return;
      }

      const resolvedUrl = recordingId
        ? await resolveAuthenticatedRecordingPlaybackUrl(recordingId, url)
        : url;
      if (!resolvedUrl) {
        Alert.alert("Unavailable", "Recording playback URL is not available.");
        return;
      }

      await playAudioLesson({
        id: recordingId ? `rec_${recordingId}` : `rec_${Date.now()}`,
        course_id: courseId || '',
        title: recordingTitle || 'Class Recording',
        audio_url: resolvedUrl,
        teacher_id: course?.teacher_id || '',
        teacher_name: course?.teacher_name || 'Ustaadha',
        duration: 0,
        file_size: 0,
        upload_date: '',
        description: '',
      } as AudioLesson);
    } catch (e: any) {
      Alert.alert("Playback Error", e?.message || "Unable to open recording right now.");
    }
  };

  const resetAudioLessonForm = () => {
    setEditingAudioLesson(null);
    setAudioTitle("");
    setAudioDescription("");
    setAudioUrlInput("");
    setAudioUploadError("");
  };

  const openAudioUploadModal = () => {
    if (!canManageClass) {
      Alert.alert("Access denied", "Only the assigned teacher or an admin can upload audio lessons.");
      return;
    }
    resetAudioLessonForm();
    setAudioLessonModalVisible(true);
  };

  const openAudioEditModal = (lesson: AudioLesson) => {
    if (!canManageClass) {
      Alert.alert("Access denied", "Only the assigned teacher or an admin can edit audio lessons.");
      return;
    }
    setEditingAudioLesson(lesson);
    setAudioTitle(lesson.title);
    setAudioDescription(lesson.description || "");
    setAudioUrlInput(lesson.audio_url || "");
    setAudioUploadError("");
    setAudioLessonModalVisible(true);
  };

  const saveAudioLesson = async () => {
    if (!courseId || !user?.uid) return;
    if (!canManageClass) {
      Alert.alert("Access denied", "Only the assigned main teacher or an admin can manage audio lessons.");
      return;
    }
    if (!audioTitle.trim()) {
      Alert.alert("Title required", "Please enter an audio lesson title.");
      return;
    }
    if (!editingAudioLesson && !audioUrlInput.trim()) {
      Alert.alert("URL required", "Please provide a valid audio link (SoundCloud, Drive, etc.).");
      return;
    }
    setAudioUploading(true);
    setAudioUploadError("");
    try {
      if (editingAudioLesson) {
        await updateAudioLesson(editingAudioLesson.id, { title: audioTitle, description: audioDescription });
      } else {
        await uploadAudioLesson({
          courseId,
          teacherId: user.uid,
          organizationId: courseOrgId,
          title: audioTitle,
          description: audioDescription,
          duration: 0,
          uri: audioUrlInput.trim(),
          fileName: "External Link",
        });
      }
      setAudioLessonModalVisible(false);
      resetAudioLessonForm();
      await loadAudioLessons(true);
    } catch (e: any) {
      setAudioUploadError(e?.message || "Audio lesson save failed. Please retry.");
    } finally {
      setAudioUploading(false);
    }
  };

  const confirmDeleteAudioLesson = (lesson: AudioLesson) => {
    if (!canManageClass) {
      Alert.alert("Access denied", "Only the assigned teacher or an admin can delete audio lessons.");
      return;
    }
    Alert.alert("Delete audio lesson", `Delete “${lesson.title}”? Students will no longer see this audio.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            if (activeAudioLesson?.id === lesson.id) {
              await audioSoundRef.current?.unloadAsync().catch(() => {});
              audioSoundRef.current = null;
              setActiveAudioLesson(null);
              setAudioPlaying(false);
            }
            await deleteAudioLesson(lesson);
            await loadAudioLessons(true);
          } catch (e: any) {
            Alert.alert("Delete failed", e?.message || "Could not delete this audio lesson.");
          }
        },
      },
    ]);
  };

  const playAudioLesson = async (lesson: AudioLesson) => {
    try {
      await claimAudioFocus('dars_recording', async () => {
        await audioSoundRef.current?.stopAsync().catch(() => {});
        await audioSoundRef.current?.unloadAsync().catch(() => {});
        audioSoundRef.current = null;
        setAudioPlaying(false);
      });
      if (currentTrack) {
        await stopGlobalTrack().catch(() => {});
      }
      if (activeAudioLesson?.id !== lesson.id) {
        await audioSoundRef.current?.unloadAsync().catch(() => {});
        const saved = await loadDarsPlaybackPosition(lesson.id);
        const startMillis = saved && saved.positionSeconds > 3 ? saved.positionSeconds * 1000 : 0;
        const currentRate = saved?.speed || audioSpeedRef.current || 1.0;
        setAudioSpeed(currentRate);
        audioSpeedRef.current = currentRate;

        const { sound } = await Audio.Sound.createAsync(
          { uri: lesson.audio_url },
          { shouldPlay: true, positionMillis: startMillis },
          (status) => {
            if (!status.isLoaded) return;
            setAudioPlaying(status.isPlaying);
            const posSec = Math.round((status.positionMillis || 0) / 1000);
            setAudioPosition(posSec);
            setAudioDuration(Math.round((status.durationMillis || lesson.duration * 1000 || 0) / 1000));
            if (posSec > 2) {
              void saveDarsPlaybackPosition(lesson.id, posSec, audioSpeedRef.current);
            }
          },
        );
        await sound.setRateAsync(currentRate, true).catch(() => {});
        audioSoundRef.current = sound;
        setActiveAudioLesson(lesson);
        setAudioPlaying(true);
        return;
      }
      await audioSoundRef.current?.playAsync();
    } catch (e: any) {
      Alert.alert("Playback failed", e?.message || "Could not stream this audio lesson.");
    }
  };

  const handleCycleAudioSpeed = async () => {
    const speeds = [1.0, 1.25, 1.5, 2.0];
    const currentIndex = speeds.indexOf(audioSpeed);
    const nextSpeed = speeds[(currentIndex + 1) % speeds.length];
    setAudioSpeed(nextSpeed);
    audioSpeedRef.current = nextSpeed;
    if (audioSoundRef.current) {
      await audioSoundRef.current.setRateAsync(nextSpeed, true).catch(() => {});
    }
    if (activeAudioLesson) {
      void saveDarsPlaybackPosition(activeAudioLesson.id, audioPosition, nextSpeed);
    }
  };

  const pauseAudioLesson = async () => {
    await audioSoundRef.current?.pauseAsync().catch(() => {});
    setAudioPlaying(false);
  };

  const seekAudioLesson = async (deltaSeconds: number) => {
    const sound = audioSoundRef.current;
    if (!sound) return;
    const nextPosition = Math.max(0, Math.min((audioDuration || activeAudioLesson?.duration || 0) * 1000, (audioPosition + deltaSeconds) * 1000));
    await sound.setPositionAsync(nextPosition).catch(() => {});
  };

  const downloadAudioLesson = async (lesson: AudioLesson) => {
    try {
      const fileName = lesson.file_name || `${lesson.title.replace(/[^A-Za-z0-9._-]/g, "_")}.mp3`;
      const destination = `${FileSystem.documentDirectory}${fileName}`;
      const result = await FileSystem.downloadAsync(lesson.audio_url, destination);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(result.uri, { mimeType: lesson.mime_type || "audio/mpeg", dialogTitle: lesson.title });
      } else {
        await Linking.openURL(result.uri);
      }
    } catch (e: any) {
      Alert.alert("Download failed", e?.message || "Could not download this audio lesson.");
    }
  };


  useEffect(() => {
    if (!user?.uid || !activeAssignmentId || !submissionModalVisible) return;
    const t = setTimeout(() => {
      saveAssignmentDraft(user.uid, {
        assignment_id: activeAssignmentId,
        text: submissionText,
        external_file_url: externalFileUrl,
        updated_at_ms: Date.now(),
      }).catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [user?.uid, activeAssignmentId, submissionText, externalFileUrl, submissionModalVisible]);

  if (loading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <CourseDetailSkeleton />
      </View>
    );
  }

  if (fatalError) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <TouchableOpacity
          style={styles.errorBackBtn}
          accessibilityRole="button"
          accessibilityLabel="Go back to courses"
          onPress={() => goBackOrReplace(router, "/(tabs)/courses")}
        >
          <Ionicons name="arrow-back" size={22} color={COLORS.textMain} />
          <Text style={styles.errorBackText}>Go Back</Text>
        </TouchableOpacity>
        <Text style={styles.errorText}>{fatalError}</Text>
      </View>
    );
  }

  if (!course) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <TouchableOpacity
          style={styles.errorBackBtn}
          accessibilityRole="button"
          accessibilityLabel="Go back to courses"
          onPress={() => goBackOrReplace(router, "/(tabs)/courses")}
        >
          <Ionicons name="arrow-back" size={22} color={COLORS.textMain} />
          <Text style={styles.errorBackText}>Go Back</Text>
        </TouchableOpacity>
        <Text style={styles.errorText}>Course not found</Text>
      </View>
    );
  }

  const teacher = teachers.find(
    (t) =>
      (course.teacher_id &&
        (t.id === course.teacher_id || t.user_uid === course.teacher_id || t.teacher_id === course.teacher_id)) ||
      (course.teacher_name && t.name && t.name.trim().toLowerCase() === course.teacher_name.trim().toLowerCase()),
  );
  const getAudioLessonTeacherName = (teacherId: string) => {
    const match = teachers.find((t) => t.id === teacherId || (t as any).user_id === teacherId || (t as any).uid === teacherId);
    return match?.name || course.teacher_name || "Teacher";
  };
  const courseIndex = courses.findIndex((c) => c.id === courseId);

  const openExternalLink = async (url?: string) => {
    try {
      const link = prepareExternalUrl(url || "");
      if (!link) {
        Alert.alert("Error", "Invalid link");
        return;
      }
      console.log("[CourseDetail] Opening link:", link);
      await Linking.openURL(link).catch(() => {
        Alert.alert("Error", "Invalid link");
      });
    } catch (e) {
      console.log("[CourseDetail] openExternalLink ERROR:", e);
      Alert.alert("Error", "Invalid link");
    }
  };

  const handleJoinClass = () => {
    try {
      if (isLockedForStudent) {
        Alert.alert(
          "Enrollment Required",
          "You are not enrolled in this course. Please enroll to attend live classes and access course materials.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Pay Fee & Unlock Course", onPress: () => router.push({ pathname: '/payment', params: { courseId: course.id } }) }
          ]
        );
        return;
      }
      if (activeLiveClass?.id) {
        safePushLiveClass(activeLiveClass.id);
        return;
      }
      if (meetLink && meetLink.trim().length > 0) {
        Alert.alert(
          "Live Class Status",
          "Interactive classroom is currently offline. Your teacher has also provided an external Google Meet link for this course.\n\nWould you like to open Google Meet now?",
          [
            { text: "Wait for Live Class", style: "cancel" },
            { text: "Open Google Meet", onPress: () => { void openExternalLink(meetLink); } },
          ],
        );
      } else {
        Alert.alert(
          "Live Classroom Offline",
          "There is no active live session at the moment. When your Ustaadha starts the interactive live class, you will receive an instant notification.",
          [{ text: "OK", style: "default" }],
        );
      }
    } catch (e) {
      console.log("[CourseDetail] handleJoinClass ERROR:", e);
      Alert.alert("Error", "Unable to open class right now.");
    }
  };

  const openStartClassModal = () => {
    if (!course || !user?.uid || !profile) return;
    if (!canManageClass) {
      Alert.alert("Access denied", "Only the assigned teacher or an admin can start live classes for this course.");
      return;
    }
    setMeetUrlInput(meetLink || "");
    setMeetUrlModalVisible(true);
  };

  const handleStartLiveClass = async () => {
    if (!course || !user?.uid || !profile) return;
    if (!canManageClass) {
      Alert.alert("Access denied", "Only the assigned teacher or an admin can start live classes for this course.");
      return;
    }
    if (!meetUrlInput.trim()) {
      Alert.alert("Required", "Please enter a valid Google Meet URL.");
      return;
    }
    const meetRegex = /^https?:\/\/(meet\.google\.com\/[a-z0-9\-]+|meet\.google\.com\/lookup\/[a-z0-9\-]+)(?:\?.*)?$/i;
    if (!meetRegex.test(meetUrlInput.trim())) {
      Alert.alert("Invalid URL", "Please enter a valid Google Meet link (e.g. https://meet.google.com/abc-defg-hij)");
      return;
    }
    setMeetUrlModalVisible(false);
    setStartingLiveClass(true);
    try {
      const classId = await startLiveClass({
        courseId: course.id,
        title: course.name,
        teacherId: user.uid,
        teacherName: profile.name || user.email || "Teacher",
        meetUrl: meetUrlInput.trim(),
        profile,
        organizationId: courseOrgId,
      });
      safePushLiveClass(classId);
    } catch (e: any) {
      Alert.alert("Start failed", e?.message || "Could not start live class.");
    } finally {
      setStartingLiveClass(false);
    }
  };

  const openSubmissionModal = async (assignmentId: string) => {
    try {
      if (!assignmentId) return;
      const current = getSubmissionForAssignment(assignmentId);
      setActiveAssignmentId(assignmentId);
      setSubmissionText(current?.text_answer || "");
      setExternalFileUrl(current?.file_url || "");
      if (user?.uid) {
        const draft = await loadAssignmentDraft(user.uid, assignmentId).catch(() => null);
        if (draft) {
          setSubmissionText(draft.text || current?.text_answer || "");
          setExternalFileUrl(draft.external_file_url || current?.file_url || "");
        }
      }
      setSubmissionModalVisible(true);
    } catch (e) {
      console.log("[CourseDetail] openSubmissionModal ERROR:", e);
      Alert.alert("Error", "Unable to open assignment submission.");
    }
  };

  const submitAssignmentHandler = async () => {
    if (!activeAssignmentId) return;
    if (!submissionText.trim() && !externalFileUrl.trim()) {
      Alert.alert(
        "Missing data",
        "Please add a text answer or file URL.",
      );
      return;
    }
    setSubmittingAssignment(true);
    try {
      console.log("[CourseDetail] submitAssignmentHandler started", {
        activeAssignmentId,
      });
      const ok = await submitAssignment({
        assignmentId: activeAssignmentId,
        textAnswer: submissionText.trim(),
        fileUrl: externalFileUrl.trim(),
      });
      if (ok) {
        showToast({ type: 'success', message: 'Assignment submitted successfully.' });
        setSubmissionModalVisible(false);
      } else {
        Alert.alert("Error", "Unable to submit assignment. Please try again.");
      }
    } catch (e) {
      console.log("[CourseDetail] submitAssignmentHandler ERROR:", e);
      Alert.alert("Upload failed", getAssignmentUploadError(e));
    } finally {
      setSubmittingAssignment(false);
    }
  };

  const openReviewModal = (
    submissionId: string,
    feedback?: string,
    grade?: string,
  ) => {
    if (!isReviewer) {
      Alert.alert("Access denied", "Only the assigned teacher or an admin can review submissions.");
      return;
    }
    setActiveSubmissionId(submissionId);
    setReviewFeedback(feedback || "");
    setReviewGrade(grade || "");
    setReviewModalVisible(true);
  };

  const reviewSubmissionHandler = async () => {
    if (!activeSubmissionId) return;
    if (!isReviewer) {
      Alert.alert("Access denied", "Only the assigned teacher or an admin can review submissions.");
      return;
    }
    if (!reviewFeedback.trim()) {
      Alert.alert(
        "Missing feedback",
        "Please enter feedback before reviewing.",
      );
      return;
    }
    setReviewing(true);
    try {
      const ok = await reviewSubmission({
        submissionId: activeSubmissionId,
        feedback: reviewFeedback.trim(),
        grade: reviewGrade.trim(),
      });
      if (ok) {
        Alert.alert("Reviewed", "Feedback and marks saved.");
        setReviewModalVisible(false);
      } else {
        Alert.alert("Error", "Unable to review submission.");
      }
    } catch (e) {
      console.log("[CourseDetail] reviewSubmissionHandler ERROR:", e);
      Alert.alert("Error", "Something went wrong");
    } finally {
      setReviewing(false);
    }
  };

  const safePush = (path: string) => {
    try {
      if (!path) return;
      router.push(path as never);
    } catch {
      // no-op: keep app responsive
    }
  };

  const safePushLiveClass = (liveClassId?: string | null) => {
    try {
      const id = String(liveClassId || "").trim();
      if (!id) return;
      router.push({ pathname: "/live-class/[id]", params: { id } });
    } catch {
      // no-op: keep app responsive
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <StatusBar barStyle="dark-content" />
        <CourseDetailSkeleton />
      </View>
    );
  }

  if (!course) {
    return (
      <View style={[styles.container, { paddingTop: insets.top, paddingHorizontal: SPACING.lg }]}>
        <StatusBar barStyle="dark-content" />
        <TouchableOpacity
          style={{ flexDirection: "row", alignItems: "center", marginTop: SPACING.md, gap: 8 }}
          onPress={() => goBackOrReplace(router, "/(tabs)/courses")}
          accessibilityRole="button"
          accessibilityLabel="Return to courses"
        >
          <Ionicons name="arrow-back" size={22} color={COLORS.textMain} />
          <Text style={{ color: COLORS.textMain, fontWeight: "700", fontSize: 15 }}>Return to Courses</Text>
        </TouchableOpacity>
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 12 }}>
          <Ionicons name="alert-circle-outline" size={64} color={COLORS.textMuted} />
          <Text style={{ fontSize: 20, fontWeight: "800", color: COLORS.textMain }}>Course Not Found</Text>
          <Text style={{ fontSize: 14, color: COLORS.textMuted, textAlign: "center", maxWidth: 280 }}>
            This course is either unavailable or has been archived.
          </Text>
          <TouchableOpacity
            style={{
              marginTop: SPACING.sm,
              backgroundColor: COLORS.primary,
              paddingVertical: 12,
              paddingHorizontal: 24,
              borderRadius: RADIUS.full,
            }}
            onPress={() => goBackOrReplace(router, "/(tabs)/courses")}
            accessibilityRole="button"
            accessibilityLabel="Browse all courses"
          >
            <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 14 }}>Browse All Courses</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: (hasActiveMiniPlayer ? 160 : 70) + Math.max(insets.bottom, 24) }}
      >
        <View style={styles.heroWrapper}>
          <Image
            source={getCourseImage(courseIndex)}
            style={styles.heroImage}
          />
          <LinearGradient
            colors={["transparent", "rgba(0,0,0,0.38)"]}
            locations={[0, 1]}
            style={styles.heroTitleGradient}
            pointerEvents="none"
          />
          <TouchableOpacity
            style={[styles.backBtn, { top: insets.top + 10 }]}
            onPress={() => goBackOrReplace(router, "/(tabs)/courses")}
            accessibilityRole="button"
            accessibilityLabel="Back to courses"
            testID="course-detail-back-btn"
            activeOpacity={0.8}
          >
            <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.backBtn, { top: insets.top + 10, left: undefined, right: 16 }]}
            onPress={() =>
              setCourseSharePayload({
                contentType: "course",
                badgeText: "Islamic Course • درس و تدریس",
                title: course.name,
                subtitle: `${teacher?.name || course.teacher_name || "Qualified Ustaadha"} • ${formatScheduleDay(rawClassTime || "Weekly Live Session")}`,
                englishText: course.description || `Join ${course.name} live interactive sessions at SUFFAH.`,
                attribution: `${(course as any)?.organization_name || "Suffah Digital Madrasa"}${classTimeLabel ? ` • ${classTimeLabel}` : ""}`,
                shareTitle: course.name,
              })
            }
            accessibilityLabel="Share Course"
            activeOpacity={0.8}
          >
            <Ionicons name="share-social-outline" size={20} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={styles.heroContent}>
            <Text style={styles.heroTitle}>{course.name}</Text>
          </View>
        </View>

        
        {/* ─── Segmented Navigation Tabs ─── */}
        <CourseTabBar activeTab={activeTab} onSelectTab={setActiveTab} />

        <View style={styles.body}>
          {/* ══════════════════ TAB 1: OVERVIEW ══════════════════ */}
          {activeTab === 'overview' && (
            <CourseOverviewTab
              course={course}
              teacher={teacher}
              safeProgress={safeProgress}
              safeModules={safeModules}
              getLessonsForModule={getLessonsForModule}
              classTimeLabel={classTimeLabel}
              formatScheduleDay={formatScheduleDay}
              activeLiveClass={activeLiveClass}
              meetLink={meetLink}
              isLockedForStudent={isLockedForStudent}
              enrollingFree={enrollingFree}
              onPressTeacher={(teacherId) => safePush(`/teacher/${teacherId}`)}
              onOpenLiveClass={safePushLiveClass}
              onOpenExternalLink={(url) => { void openExternalLink(url); }}
              onOpenSubjectChat={(teacherId) => {
                if (teacherId && user?.uid && teacherId !== user.uid) {
                  router.push(`/chat/direct_${[user.uid, teacherId].sort().join('_')}` as any);
                } else {
                  router.push('/(tabs)/chats');
                }
              }}
              onFreeEnroll={handleFreeEnroll}
              onPayAndEnroll={(cId) => router.push({ pathname: '/payment', params: { courseId: cId } })}
              onShowAlert={(title, message, buttons) => Alert.alert(title, message, buttons)}
              styles={styles}
            />
          )}

          {/* ══════════════════ TAB 2: LIVE & RECORDINGS ══════════════════ */}
          {activeTab === 'live' && (
            <CourseLiveRecTab
              courseId={course.id}
              isLockedForStudent={isLockedForStudent}
              activeLiveClass={activeLiveClass}
              canManageClass={canManageClass}
              startingLiveClass={startingLiveClass}
              meetLink={meetLink}
              generalRecordings={generalRecordings}
              onPayAndEnroll={(cId) => router.push({ pathname: '/payment', params: { courseId: cId } })}
              onContactAdmin={() => router.push('/(tabs)/chats')}
              onStartLiveClass={openStartClassModal}
              onEnterLiveClass={safePushLiveClass}
              onJoinClass={handleJoinClass}
              onOpenExternalLink={(url) => { void openExternalLink(url); }}
              onOpenRecording={(url, recId, title) => { void openRecordingPlayer(url, recId, title); }}
              styles={styles}
            />
          )}

          {/* ══════════════════ TAB 3: AUDIO DARS ══════════════════ */}
          {activeTab === 'audio' && (
            <CourseAudioDarsTab
              courseId={course.id}
              isLockedForStudent={isLockedForStudent}
              canManageClass={canManageClass}
              audioSearch={audioSearch}
              onChangeAudioSearch={setAudioSearch}
              audioLessons={audioLessons}
              loadingAudioLessons={loadingAudioLessons}
              audioHasMore={audioHasMore}
              activeAudioLesson={activeAudioLesson}
              audioPlaying={audioPlaying}
              audioPosition={audioPosition}
              audioDuration={audioDuration}
              audioSpeed={audioSpeed}
              formatAudioDuration={formatAudioDuration}
              formatAudioUploadDate={formatAudioUploadDate}
              formatFileSize={formatFileSize}
              getAudioLessonTeacherName={getAudioLessonTeacherName}
              onPayAndEnroll={(cId) => router.push({ pathname: '/payment', params: { courseId: cId } })}
              onContactAdmin={() => router.push('/(tabs)/chats')}
              onOpenUploadModal={openAudioUploadModal}
              onPlayLesson={playAudioLesson}
              onPauseLesson={pauseAudioLesson}
              onSeekLesson={seekAudioLesson}
              onCycleSpeed={handleCycleAudioSpeed}
              onDownloadLesson={downloadAudioLesson}
              onEditLesson={openAudioEditModal}
              onDeleteLesson={confirmDeleteAudioLesson}
              onLoadMore={() => { void loadAudioLessons(false); }}
              styles={styles}
            />
          )}

          {/* ══════════════════ TAB 4: CURRICULUM ══════════════════ */}
          {activeTab === 'curriculum' && (
            <CourseCurriculumTab
              courseId={course.id}
              courseName={course?.name || 'Course'}
              isLockedForStudent={isLockedForStudent}
              safeModules={safeModules}
              safeProgress={safeProgress}
              recordings={recordings}
              expandedLessonId={expandedLessonId}
              isReviewer={isReviewer}
              getLessonsForModule={getLessonsForModule}
              getAssignmentsForLesson={getAssignmentsForLesson}
              getSubmissionForAssignment={getSubmissionForAssignment}
              getSubmissionsForAssignment={getSubmissionsForAssignment}
              onPayAndEnroll={(cId) => router.push({ pathname: '/payment', params: { courseId: cId } })}
              onContactAdmin={() => router.push('/(tabs)/chats')}
              onToggleLesson={async (lesson) => {
                try {
                  await markLessonOpened(lesson);
                } catch (e) {
                  console.log('[CourseDetail] markLessonOpened ERROR:', e);
                  Alert.alert('Error', 'Something went wrong');
                } finally {
                  setExpandedLessonId((prev) => (prev === lesson.id ? null : lesson.id));
                }
              }}
              onCompleteLesson={async (lesson) => {
                try {
                  await markLessonComplete(lesson);
                } catch (e) {
                  console.log('[CourseDetail] markLessonComplete ERROR:', e);
                  Alert.alert('Error', 'Something went wrong');
                }
              }}
              onAskAiTutor={(courseTitle, lessonTitle) => {
                router.push({
                  pathname: '/ai-assistant',
                  params: { courseTitle, lessonTitle },
                } as any);
              }}
              onOpenRecording={(url, recId, title) => { void openRecordingPlayer(url, recId, title); }}
              onOpenExternalLink={(url) => { void openExternalLink(url); }}
              onOpenSubmissionModal={(assignmentId) => { void openSubmissionModal(assignmentId); }}
              onOpenReviewModal={openReviewModal}
              styles={styles}
            />
          )}

          {/* Floating Bottom Quick Action */}
          <View style={styles.floatingActionRow}>
            {meetLink && !isLockedForStudent ? (
              <TouchableOpacity
                style={styles.meetQuickActionBtn}
                accessibilityRole="button"
                accessibilityLabel="Open Google Meet link for this course"
                onPress={() => { void openExternalLink(meetLink); }}
                activeOpacity={0.85}
              >
                <Ionicons name="logo-google" size={16} color="#FFF" />
                <Text style={styles.meetQuickActionText}>Google Meet</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={[styles.mainJoinActionBtn, isLockedForStudent ? styles.lockedClassBtn : (activeLiveClass ? styles.liveNowBtn : styles.offlineClassBtn)]}
              testID="join-class-btn"
              accessibilityRole="button"
              accessibilityLabel={isLockedForStudent ? "Enrollment required to join live class" : (activeLiveClass ? "Join live classroom now" : "Live classroom is offline")}
              activeOpacity={0.88}
              onPress={handleJoinClass}
            >
              <Ionicons name={isLockedForStudent ? "lock-closed" : (activeLiveClass ? "radio" : "school-outline")} size={18} color="#FFFFFF" />
              <Text style={styles.mainJoinActionText}>
                {isLockedForStudent ? "Enrollment Required" : (activeLiveClass ? "Join Live Classroom Now" : "Classroom (Offline)")}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      <CourseFormModals
        submissionModalVisible={submissionModalVisible}
        submissionText={submissionText}
        externalFileUrl={externalFileUrl}
        submittingAssignment={submittingAssignment}
        onChangeSubmissionText={setSubmissionText}
        onChangeExternalFileUrl={setExternalFileUrl}
        onCloseSubmissionModal={() => setSubmissionModalVisible(false)}
        onSubmitAssignment={submitAssignmentHandler}
        reviewModalVisible={reviewModalVisible}
        reviewFeedback={reviewFeedback}
        reviewGrade={reviewGrade}
        reviewing={reviewing}
        onChangeReviewFeedback={setReviewFeedback}
        onChangeReviewGrade={setReviewGrade}
        onCloseReviewModal={() => setReviewModalVisible(false)}
        onReviewSubmission={reviewSubmissionHandler}
        audioLessonModalVisible={audioLessonModalVisible}
        editingAudioLesson={editingAudioLesson}
        audioTitle={audioTitle}
        audioDescription={audioDescription}
        audioUrlInput={audioUrlInput}
        audioUploadError={audioUploadError}
        audioUploading={audioUploading}
        onChangeAudioTitle={setAudioTitle}
        onChangeAudioDescription={setAudioDescription}
        onChangeAudioUrlInput={setAudioUrlInput}
        onCloseAudioLessonModal={() => {
          setAudioLessonModalVisible(false);
          resetAudioLessonForm();
        }}
        onSaveAudioLesson={saveAudioLesson}
      />

      <Modal
        visible={playerVisible}
        animationType="slide"
        onRequestClose={() => setPlayerVisible(false)}
      >
        <View style={styles.playerContainer}>
          <View style={[styles.playerTopBar, { paddingTop: insets.top + 8 }]}>
            <TouchableOpacity
              style={styles.playerCloseBtn}
              accessibilityRole="button"
              accessibilityLabel="Close class recording player"
              onPress={() => setPlayerVisible(false)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={20} color={COLORS.textMain} />
            </TouchableOpacity>
            <Text style={styles.playerTitle}>Class Recording</Text>
            <View style={{ width: 36 }} />
          </View>
          {playerUrl && !playerError ? (
            <WebView
              source={{ uri: playerUrl }}
              style={styles.playerWebView}
              allowsFullscreenVideo
              onError={() => setPlayerError(true)}
              onHttpError={() => setPlayerError(true)}
            />
          ) : (
            <View style={styles.loadingContainer}>
              <Text style={styles.loadingText}>
                Couldn&apos;t preview this file. It may be too large.
              </Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <TouchableOpacity
                  style={styles.infoBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Open recording externally"
                  onPress={() => {
                    void openExternalLink(playerSourceUrl || playerUrl);
                  }}
                >
                  <Text style={styles.infoBtnText}>Open Externally</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.infoBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Download or open recording"
                  onPress={() => {
                    void openExternalLink(playerSourceUrl || playerUrl);
                  }}
                >
                  <Text style={styles.infoBtnText}>Download / Open</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      </Modal>

      <Modal
        visible={meetUrlModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setMeetUrlModalVisible(false)}
      >
        <View style={styles.startClassModalOverlay}>
          <View style={styles.startClassModalContent}>
            <View style={styles.startClassModalHeader}>
              <Text style={styles.startClassModalTitle}>Start Live Class</Text>
              <TouchableOpacity
                onPress={() => setMeetUrlModalVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Close start live class modal"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={24} color={COLORS.textMuted} />
              </TouchableOpacity>
            </View>
            <Text style={{ color: COLORS.textMuted, marginBottom: 12, fontSize: 13, lineHeight: 18 }}>
              Starting this session launches the built-in <Text style={{ fontWeight: '700', color: COLORS.primary }}>Purdah Interactive Classroom</Text> (with Tajweed board & live recitations).
            </Text>
            <Text style={{ color: COLORS.textSecondary, marginBottom: 14, fontSize: 12 }}>
              Paste your Google Meet link below (used as the optional screen-share and audio bridge):
            </Text>
            <TextInput
              style={styles.startClassModalInput}
              placeholder="https://meet.google.com/..."
              placeholderTextColor={COLORS.textMuted}
              value={meetUrlInput}
              onChangeText={setMeetUrlInput}
              autoCapitalize="none"
              keyboardType="url"
            />
            <TouchableOpacity
              style={[styles.startClassPrimaryModalBtn, { marginTop: 24 }]}
              accessibilityRole="button"
              accessibilityLabel="Start live class"
              accessibilityState={{ disabled: startingLiveClass, busy: startingLiveClass }}
              onPress={handleStartLiveClass}
              disabled={startingLiveClass}
            >
              {startingLiveClass ? (
                <ActivityIndicator color={COLORS.primary} />
              ) : (
                <Text style={styles.startClassPrimaryModalBtnText}>Start Class</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <UniversalShareStudioModal
        visible={!!courseSharePayload}
        payload={courseSharePayload}
        onClose={() => setCourseSharePayload(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  heroTitleGradient: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 112,
  },
  progressSummaryCard: { backgroundColor: COLORS.surface, borderRadius: RADIUS.xxl, padding: SPACING.lg, borderWidth: 1, borderColor: COLORS.border, ...SHADOWS.card, marginBottom: SPACING.md },
  progressSummaryHeader: { alignItems: 'flex-start', width: '100%' },
  progressSummaryTitle: { fontSize: 16, fontWeight: '800', color: COLORS.textMain, marginBottom: 4 },
  completedBadgeLarge: { position: 'absolute', top: -30, right: 0, backgroundColor: COLORS.goldText, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADIUS.full, gap: 4 },
  completedBadgeLargeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  progressSummaryTrack: { height: 8, borderRadius: 4, backgroundColor: COLORS.surfaceAlt, overflow: 'hidden', width: '100%' },
  progressSummaryFill: { height: '100%', borderRadius: 4, backgroundColor: COLORS.primary },
  progressSummaryStats: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  progressSummaryStatText: { fontSize: 12, fontWeight: '600', color: COLORS.textMuted },
  startClassModalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", alignItems: "center" },
  startClassModalContent: { width: "90%", maxWidth: 400, backgroundColor: COLORS.surface, borderRadius: RADIUS.xxl, padding: SPACING.xl },
  startClassModalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: SPACING.md },
  startClassModalTitle: { fontSize: 20, fontWeight: "bold", color: COLORS.textMain },
  startClassModalInput: { borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md, padding: SPACING.md, color: COLORS.textMain, backgroundColor: COLORS.background },
  startClassPrimaryModalBtn: { backgroundColor: COLORS.primary, padding: SPACING.md, borderRadius: RADIUS.md, alignItems: "center" },
  startClassPrimaryModalBtnText: { color: "#fff", fontWeight: "bold", fontSize: 16 },
  container: { flex: 1, backgroundColor: COLORS.background },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.md,
  },
  loadingText: { fontSize: 14, color: COLORS.textMuted, fontWeight: "500" },
  errorBackBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: SPACING.lg,
  },
  errorBackText: { fontSize: 15, fontWeight: "600", color: COLORS.textMain },
  errorText: {
    fontSize: 16,
    color: COLORS.textMuted,
    textAlign: "center",
    marginTop: 40,
  },

  heroWrapper: { position: "relative", height: 300 },
  heroImage: { width: "100%", height: "100%" },
  backBtn: {
    position: "absolute",
    left: 16,
    width: 48, height: 48, borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.25)",
  },
  heroContent: { position: "absolute", left: 20, right: 20, bottom: 24 },
  heroTitle: { color: "#fff", fontSize: 28, fontWeight: "900", textShadowColor: "rgba(0,0,0,0.5)", textShadowOffset: {width: 0, height: 2}, textShadowRadius: 4 },

  tabBarContainer: {
    flexDirection: "row",
    backgroundColor: "#043C32",
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    gap: 8,
    borderBottomWidth: 2,
    borderBottomColor: "#C6A15B",
  },
  tabItem: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: RADIUS.md,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  tabItemActive: {
    backgroundColor: "#075B49",
    borderWidth: 1,
    borderColor: "#C6A15B",
  },
  tabItemText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#C6A15B",
  },
  tabItemTextActive: {
    color: "#FFFFFF",
    fontWeight: "800",
  },

  scheduleDetailRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  scheduleBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#E8F5EE",
    borderWidth: 1,
    borderColor: "#C6E8D4",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.md,
  },
  scheduleBadgeText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#075B49",
  },

  launchMeetBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#DC2626",
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    marginTop: 6,
  },
  launchMeetBtnText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#FFFFFF",
  },

  floatingActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: SPACING.md,
    paddingTop: SPACING.sm,
    marginBottom: SPACING.xl,
  },
  meetQuickActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#4285F4",
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: RADIUS.lg,
  },
  meetQuickActionText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  mainJoinActionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#075B49",
    paddingVertical: 12,
    borderRadius: RADIUS.lg,
    ...SHADOWS.card,
  },
  mainJoinActionText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#FFFFFF",
  },

  body: { padding: SPACING.lg, gap: SPACING.md },

  teacherCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xxl,
    padding: SPACING.md,
    ...SHADOWS.card,
  },
  teacherAvatar: { width: 48, height: 48, borderRadius: 24 },
  teacherInfo: { flex: 1 },
  teacherLabel: { color: COLORS.textMuted, fontSize: 12 },
  teacherNameText: { color: COLORS.textMain, fontSize: 15, fontWeight: "700" },

  infoCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xxl,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },
  infoCardHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#E8F5EE",
  },
  infoCardTitle: { color: COLORS.textMain, fontWeight: "700", fontSize: 15 },
  infoCardValue: { color: COLORS.textMain, fontSize: 14, fontWeight: "600" },
  infoCardSubValue: { color: COLORS.textMuted, fontSize: 12 },

  moduleBlock: { marginTop: 8 },
  moduleTitle: { color: COLORS.textMain, fontWeight: "700", fontSize: 14 },
  moduleMeta: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  lessonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.xxl,
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    backgroundColor: COLORS.surface,
    marginTop: 8,
    ...SHADOWS.card,
  },
  lessonRowDone: { borderColor: COLORS.primary, backgroundColor: "#F4FAF6" },
  lessonTitle: { fontSize: 14, fontWeight: "700", color: COLORS.textMain },
  lessonMeta: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  lessonDetailCard: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.xxl,
    backgroundColor: COLORS.surface,
    marginTop: 8,
    padding: 10,
    gap: 8,
  },
  completeBtn: {
    backgroundColor: COLORS.goldText,
    borderRadius: RADIUS.full,
    paddingVertical: 9,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    alignSelf: "flex-start",
  },
  completeBtnText: { color: "#fff", fontWeight: "700", fontSize: 12 },
  lessonRecordingBlock: { marginTop: 4, gap: 4 },
  lessonRecordingTitle: {
    color: COLORS.textMain,
    fontSize: 13,
    fontWeight: "700",
  },

  assignmentCard: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.xxl,
    padding: 10,
    backgroundColor: COLORS.surfaceAlt,
    gap: 4,
  },
  assignmentTitle: { color: COLORS.textMain, fontWeight: "700", fontSize: 14 },
  assignmentDesc: { color: COLORS.textMuted, fontSize: 12 },
  assignmentDue: { color: COLORS.goldText, fontSize: 12, fontWeight: "600" },
  assignmentLink: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: "700",
    marginTop: 2,
  },
  assignmentStatus: {
    color: COLORS.textMain,
    fontSize: 12,
    fontWeight: "600",
    marginTop: 4,
  },
  assignmentFeedback: { color: COLORS.textMain, fontSize: 12, marginTop: 2 },
  assignmentGrade: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: "700",
    marginTop: 2,
  },
  studentSubmissionBlock: { marginTop: 4, gap: 4 },
  assignmentActionBtn: {
    marginTop: 4,
    backgroundColor: COLORS.goldBg,
    borderRadius: RADIUS.full,
    paddingVertical: 8,
    paddingHorizontal: SPACING.md,
    alignSelf: "flex-start",
  },
  assignmentActionText: {
    color: COLORS.goldText,
    fontWeight: "700",
    fontSize: 12,
  },

  reviewerBlock: { marginTop: 6, gap: 8 },
  reviewerSubmissionRow: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-start",
    backgroundColor: COLORS.surface,
  },
  reviewerSubmissionMeta: { color: COLORS.textMuted, fontSize: 11 },
  reviewerSubmissionText: {
    color: COLORS.textMain,
    fontSize: 12,
    marginTop: 2,
  },
  reviewBtn: {
    backgroundColor: COLORS.goldBg,
    borderRadius: RADIUS.full,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  reviewBtnText: { color: COLORS.goldText, fontWeight: "700", fontSize: 11 },

  descriptionText: {
    marginTop: 4,
    fontSize: 14,
    color: COLORS.textMuted,
    lineHeight: 21,
  },
  joinBtn: {
    marginTop: 18,
    backgroundColor: COLORS.goldBg,
    borderRadius: RADIUS.full,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
    ...SHADOWS.card,
  },
  joinBtnText: { color: COLORS.goldText, fontWeight: "700", fontSize: 16 },
  liveClassActions: { gap: 10, marginTop: SPACING.md },
  startLiveBtn: {
    backgroundColor: COLORS.secondary,
    borderRadius: RADIUS.full,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
    ...SHADOWS.card,
  },
  liveNowBtn: { backgroundColor: "#16A34A" },
  offlineClassBtn: { backgroundColor: "#71817B" },
  lockedClassBtn: { backgroundColor: "#D97706" },
  meetBackupLinkBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: "#EFF6FF",
    borderWidth: 1,
    borderColor: "#BFDBFE",
    borderRadius: RADIUS.full,
    marginTop: 4,
  },
  meetBackupLinkText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.primary,
  },
  classroomBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
    marginTop: 3,
  },
  purdahSafeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#DCFCE7",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  purdahSafeBadgeText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#075B49",
  },
  liveNowPill: {
    backgroundColor: "#DC2626",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  liveNowPillText: {
    fontSize: 10,
    fontWeight: "900",
    color: "#FFFFFF",
  },
  meetFallbackBtn: { alignItems: "center", paddingVertical: 8 },
  meetFallbackText: { color: COLORS.textMuted, fontSize: 12, fontWeight: "700" },
  disabledBtn: { opacity: 0.65 },
  joinLaterCard: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.xxl,
    padding: SPACING.md,
  },

  recordingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.xxl,
    padding: 10,
    backgroundColor: COLORS.surfaceAlt,
    marginTop: 8,
  },
  recordingTitle: { fontSize: 13, fontWeight: "700", color: COLORS.textMain },
  recordingDesc: { fontSize: 12, color: COLORS.textMuted },
  audioHeaderActions: { flexDirection: "row", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" },
  audioUploadBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderColor: COLORS.goldText,
    borderRadius: RADIUS.full,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  audioUploadBtnText: { color: COLORS.goldText, fontWeight: "800", fontSize: 12 },
  audioSearchInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 9,
    color: COLORS.textMain,
    backgroundColor: COLORS.surfaceAlt,
  },
  audioPlayerCard: {
    borderWidth: 1,
    borderColor: "#B7E4CC",
    borderRadius: RADIUS.xxl,
    padding: 10,
    gap: 8,
    backgroundColor: "#F2FBF6",
  },
  audioPlayerTitle: { color: COLORS.textMain, fontWeight: "800", fontSize: 14 },
  audioPlayerMeta: { color: COLORS.textMuted, fontSize: 12, fontWeight: "600" },
  audioProgressTrack: { height: 6, borderRadius: 3, backgroundColor: "#DCEFE5", overflow: "hidden" },
  audioProgressFill: { height: 6, borderRadius: 3, backgroundColor: COLORS.primary },
  audioControlRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  audioControlBtn: {
    minHeight: 34,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 4,
  },
  audioControlText: { color: COLORS.primary, fontWeight: "800", fontSize: 12 },
  audioSpeedBtn: {
    minHeight: 34,
    borderRadius: RADIUS.full,
    backgroundColor: `${COLORS.primary}15`,
    borderWidth: 1,
    borderColor: `${COLORS.primary}40`,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  audioSpeedBtnText: {
    color: COLORS.primary,
    fontWeight: "800",
    fontSize: 12,
  },
  audioMainControlBtn: {
    width: 48, height: 48, borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.primary,
  },
  audioLessonRow: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.xxl,
    backgroundColor: COLORS.surfaceAlt,
    padding: 10,
    gap: 8,
    marginTop: 8,
  },
  audioLessonPlayArea: { flexDirection: "row", alignItems: "center", gap: 10 },
  audioLessonActions: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  audioIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  loadMoreBtn: { alignItems: "center", paddingVertical: 10 },
  loadMoreText: { color: COLORS.primary, fontWeight: "800", fontSize: 13 },
  recorderPanel: {
    borderWidth: 1,
    borderColor: "#CFE9DB",
    borderRadius: RADIUS.xxl,
    padding: 10,
    gap: 8,
    backgroundColor: "#F7FBF9",
  },
  recorderTitle: { color: COLORS.textMain, fontWeight: "800", fontSize: 13 },
  recorderTimer: { color: COLORS.primary, fontWeight: "900", fontSize: 28, textAlign: "center" },
  recorderButtonRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" },
  recorderPrimaryBtn: {
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  recorderPrimaryText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  recorderSecondaryBtn: {
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.primary,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  recorderSecondaryText: { color: COLORS.primary, fontWeight: "800", fontSize: 12 },
  recorderStopBtn: {
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.error,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  recorderStopText: { color: "#fff", fontWeight: "800", fontSize: 12 },

  secondaryModalBtn: {
    borderWidth: 1,
    borderColor: COLORS.goldText,
    borderRadius: RADIUS.full,
    paddingVertical: 10,
    alignItems: "center",
  },
  secondaryModalBtnText: {
    color: COLORS.goldText,
    fontWeight: "700",
    fontSize: 13,
  },
  assignmentUploadProgress: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.textMuted,
    textAlign: "center",
    marginBottom: SPACING.sm,
  },
  playerContainer: { flex: 1, backgroundColor: "#000" },
  playerTopBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SPACING.md,
    paddingBottom: 8,
    backgroundColor: COLORS.surface,
  },
  playerCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.xxl,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.surfaceAlt,
  },
  playerTitle: { color: COLORS.textMain, fontWeight: "700", fontSize: 15 },
  playerWebView: { flex: 1, backgroundColor: "#000" },
  infoBtn: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  infoBtnText: { color: COLORS.primary, fontWeight: "700", fontSize: 12 },
  liveClassBanner: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.lg,
    borderWidth: 1.5,
    borderColor: COLORS.goldBg,
    shadowColor: "#D4AF37",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  liveClassBannerHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 6,
  },
  pulseDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: COLORS.error,
    marginRight: 8,
  },
  liveClassBannerTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.textMain,
  },
  liveClassBannerSub: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginBottom: 12,
    lineHeight: 18,
  },
  subjectRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: 10,
  },
  subjectIconBox: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.sm,
    backgroundColor: "#ECFDF5",
    alignItems: "center",
    justifyContent: "center",
  },
  subjectTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.textMain,
  },
  subjectSchedule: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  subjectTeacherBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(15, 169, 88, 0.1)",
    borderRadius: RADIUS.full,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  subjectTeacherText: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.primary,
  },
  enrollPromptCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFBEB",
    borderWidth: 1.5,
    borderColor: "#F59E0B",
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.lg,
    flexWrap: "wrap",
  },
  enrollPromptIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#FEF3C7",
    alignItems: "center",
    justifyContent: "center",
  },
  enrollPromptTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#92400E",
  },
  enrollPromptSub: {
    fontSize: 12,
    color: "#B45309",
    lineHeight: 17,
    marginTop: 2,
  },
  enrollPromptBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#D97706",
    borderRadius: RADIUS.full,
    paddingVertical: 8,
    paddingHorizontal: 14,
    alignSelf: "flex-start",
    marginTop: 6,
  },
  enrollPromptBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 12,
  },
  lockedGateCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "#FDE68A",
    marginBottom: SPACING.lg,
    ...SHADOWS.card,
  },
  lockedGateIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#FEF3C7",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: SPACING.md,
  },
  lockedGateTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: COLORS.textMain,
    textAlign: "center",
  },
  lockedGateArabic: {
    fontSize: 16,
    fontWeight: "700",
    color: "#92400E",
    marginTop: 4,
    marginBottom: 8,
  },
  lockedGateDesc: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: "center",
    lineHeight: 19,
    marginBottom: SPACING.lg,
    paddingHorizontal: SPACING.sm,
  },
  lockedGateActionRow: {
    width: "100%",
    gap: 10,
  },
  lockedGatePrimaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.full,
    paddingVertical: 12,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 46,
    ...SHADOWS.card,
  },
  lockedGatePrimaryBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
  lockedGateSecondaryBtn: {
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.full,
    paddingVertical: 12,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 46,
  },
  lockedGateSecondaryBtnText: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: "700",
  },
  askTutorLessonBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#032F28",
    borderWidth: 1,
    borderColor: "#C6A15B",
    borderRadius: RADIUS.md,
    paddingVertical: 9,
    paddingHorizontal: 12,
    gap: 7,
    marginTop: 8,
  },
  askTutorLessonBtnText: {
    color: "#FDFBF4",
    fontSize: 12,
    fontWeight: "800",
  },
});
