import React, { useEffect, useState, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  StyleSheet,
  Linking,
  ScrollView,
  Animated,
  Modal,
  TextInput,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Ionicons } from '@expo/vector-icons';
import { collection, getDocs, limit, query, where, addDoc, serverTimestamp, writeBatch, doc, updateDoc, increment } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '@/lib/firebase';
import { useAuth } from '@/context/AuthContext';
import { withTimeout } from '@/lib/errors';
import {
  subscribeLiveClass,
  endLiveClass,
  canCurrentUserJoinLiveClass,
  updatePurdahBoardState,
  raiseHandForRecitation,
  grantMicrophone,
  lowerHandRecitation,
  muteAllStudents,
  unmuteAllStudents,
  killAllVideo,
  toggleEmergencyPrivacyShield,
  type LiveClass,
} from '@/lib/liveClasses';
import { TajweedBoard, type TajweedBoardView } from '@/components/classroom/TajweedBoard';
import { LiveVoiceWaveform } from '@/components/classroom/LiveVoiceWaveform';
import { InClassMushafSync, type SyncedQuranPage } from '@/components/classroom/InClassMushafSync';
import {
  startClassRecording,
  stopAndSaveRecording,
  cancelClassRecording,
  pauseClassRecording,
  resumeClassRecording,
  formatDuration,
  type SavedRecording,
} from '@/lib/classRecording';
import { uploadClassRecordingToCloud } from '@/lib/classRecordingCloud';
import type { Audio } from 'expo-av';
import { COLORS, SPACING, RADIUS, SHADOWS } from '@/constants/theme';
import { goBackOrReplace } from '@/lib/navigation';
import { dispatchNotification } from '@/lib/dispatchNotification';
import { useActiveOrganization, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import { getAttendanceDocId, getInstitutionalDateString } from '@/lib/attendanceId';
import { agoraVoice, getAgoraAppId, type AgoraSpeakerInfo, type AgoraConnectionStatus } from '@/lib/agoraVoice';
import { LiveClassChatDrawer } from '@/components/classroom/LiveClassChatDrawer';
import { subscribeLiveClassMessages } from '@/lib/liveClassChat';
import {
  isTeacherAssignedToClass,
  joinClassAsParticipant,
  leaveClassAsParticipant,
  subscribeLiveParticipants,
  subscribeMyParticipantRecord,
  moderateParticipantMute,
  removeParticipantFromClass,
  broadcastClassAnnouncement,
  type LiveParticipant,
} from '@/lib/liveClassParticipants';


export default function LiveClassroomScreen() {
  const { id } = useLocalSearchParams();
  const classId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const { activeOrgId } = useActiveOrganization();

  const [liveClass, setLiveClass] = useState<LiveClass | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [micMuted, setMicMuted] = useState(true);
  const [waveAnim] = useState(new Animated.Value(1));
  const userExplicitlyLeftRef = useRef(false);

  // In-App Agora Voice Engine State
  const [voiceConnected, setVoiceConnected] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<AgoraConnectionStatus>('disconnected');
  const [voiceErrorMsg, setVoiceErrorMsg] = useState<string | null>(null);
  const [remoteCount, setRemoteCount] = useState(0);
  const [isEchoTesting, setIsEchoTesting] = useState(false);
  const [agoraActiveSpeakers, setAgoraActiveSpeakers] = useState<number[]>([]);

  // Inbuilt Audio Recording State
  const [recordingInstance, setRecordingInstance] = useState<Audio.Recording | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isRecordingPaused, setIsRecordingPaused] = useState(false);
  const [recordingDurationSec, setRecordingDurationSec] = useState(0);
  const [isSavingRecording, setIsSavingRecording] = useState(false);
  const [isUploadingRecording, setIsUploadingRecording] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [saveProgress, setSaveProgress] = useState(0);
  const [savedRecording, setSavedRecording] = useState<SavedRecording | null>(null);

  // In-Class Attendance State
  const [attendanceModalVisible, setAttendanceModalVisible] = useState(false);
  const [attendanceStudents, setAttendanceStudents] = useState<
    Array<{ id: string; name: string; email: string; status: 'present' | 'absent' }>
  >([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [attendanceSubmittedCount, setAttendanceSubmittedCount] = useState<number | null>(null);

  // Live Push Notification State
  const [notifyingStudents, setNotifyingStudents] = useState(false);
  const [notifiedStudents, setNotifiedStudents] = useState(false);

  // Privacy Master Switch busy states
  const [mutingAll, setMutingAll] = useState(false);
  const [togglingVideo, setTogglingVideo] = useState(false);
  const [togglingShield, setTogglingShield] = useState(false);

  // Real-Time Google Meet-Style Live Classroom Chat State
  const [chatDrawerVisible, setChatDrawerVisible] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  // Stage F: Live Participant Roster & Classroom Moderation State
  const [participants, setParticipants] = useState<LiveParticipant[]>([]);
  const [rosterModalVisible, setRosterModalVisible] = useState(false);
  const [moderatingUid, setModeratingUid] = useState<string | null>(null);

  // Stage F: Pinned Announcement State
  const [announcementModalVisible, setAnnouncementModalVisible] = useState(false);
  const [announcementInput, setAnnouncementInput] = useState('');
  const [isUpdatingAnnouncement, setIsUpdatingAnnouncement] = useState(false);

  useEffect(() => {
    if (!classId) {
      setLoading(false);
      return;
    }
    const unsub = subscribeLiveClass(classId, async (data) => {
      setLiveClass(data);
      setLoading(false);
      if (data?.status === 'ended') {
        Alert.alert('Class Ended', 'This live class has ended.');
        goBackOrReplace(router, '/(tabs)/courses');
        return;
      }
      if (data && profile) {
        const allowed = await canCurrentUserJoinLiveClass(data, profile);
        if (!allowed) {
          Alert.alert('Access Denied', 'You are not enrolled in this course.');
          goBackOrReplace(router, '/(tabs)/courses');
          return;
        }
      }
    });
    return () => unsub();
  }, [classId, router]);

  // Unread live classroom chat counter subscription (tracks seen IDs so >50 messages still increments)
  useEffect(() => {
    if (!classId) return;
    let initialized = false;
    const seenIds = new Set<string>();

    const unsubChat = subscribeLiveClassMessages(
      classId as string,
      (messages) => {
        if (!initialized) {
          messages.forEach((m) => seenIds.add(m.id));
          initialized = true;
          return;
        }

        let addedUnread = 0;
        for (const m of messages) {
          if (!seenIds.has(m.id)) {
            seenIds.add(m.id);
            if (!chatDrawerVisible && m.sender_id !== user?.uid && !m.is_deleted) {
              addedUnread += 1;
            }
          }
        }
        if (addedUnread > 0) {
          setUnreadChatCount((prev) => prev + addedUnread);
        }
      },
      50,
      (err) => {
        console.warn('[LiveClassroom] chat listener error:', err);
      }
    );

    return () => unsubChat();
  }, [classId, chatDrawerVisible, user?.uid]);

  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin';
  const isTeacher = useMemo(() => {
    return isTeacherAssignedToClass(liveClass, user?.uid, profile);
  }, [liveClass, user?.uid, profile]);

  const isSpeaking =
    liveClass?.active_speaker_uid === user?.uid ||
    (isTeacher && !liveClass?.active_speaker_uid && !micMuted) ||
    agoraActiveSpeakers.length > 0;

  // Stable 32-bit positive integer UID for Agora RTC
  const numericUid = useMemo(() => {
    if (!user?.uid) return Math.floor(Math.random() * 899999) + 100000;
    let hash = 0;
    for (let i = 0; i < user.uid.length; i++) {
      hash = ((hash << 5) - hash + user.uid.charCodeAt(i)) | 0;
    }
    return (Math.abs(hash) % 899999) + 100000;
  }, [user?.uid]);

  // Stage F: Participant Roster Registration Lifecycle (join on enter, leave on exit)
  useEffect(() => {
    if (!classId || !user?.uid) return;
    joinClassAsParticipant(classId as string, profile, numericUid).catch((err) => {
      console.warn('[LiveClassroom] Failed to register as participant:', err);
    });

    return () => {
      leaveClassAsParticipant(classId as string, user.uid).catch(() => {});
    };
  }, [classId, user?.uid, numericUid, profile]);

  // Stage F: Subscribe to live participant roster
  useEffect(() => {
    if (!classId) return;
    const unsubRoster = subscribeLiveParticipants(
      classId as string,
      (roster) => {
        setParticipants(roster);
      },
      (err) => {
        console.warn('[LiveClassroom] Participant roster error:', err);
      }
    );
    return () => unsubRoster();
  }, [classId]);

  // Stage F: Detect teacher moderation targeting current user (force-mute or remove)
  useEffect(() => {
    if (!classId || !user?.uid) return;
    const unsubSelf = subscribeMyParticipantRecord(classId as string, user.uid, (selfRecord) => {
      if (!selfRecord) return;

      // 1. Participant was removed/kicked by teacher
      if (selfRecord.moderation?.removed) {
        userExplicitlyLeftRef.current = true;
        agoraVoice.leaveVoiceRoom().catch(() => {});
        Alert.alert(
          'Removed from Live Class • کلاس سے اخراج',
          selfRecord.moderation.moderation_reason ||
            'You have been removed from this live class session by the Ustaadha for classroom discipline.\n(آپ کو استاذہ کی جانب سے کلاس سے الگ کر دیا گیا ہے)'
        );
        goBackOrReplace(router, '/(tabs)/courses');
        return;
      }

      // 2. Participant was force-muted by teacher
      if (selfRecord.force_muted && !isTeacher) {
        setMicMuted(true);
        agoraVoice.setMute(true).catch(() => {});
      }
    });

    return () => unsubSelf();
  }, [classId, user?.uid, isTeacher, router]);

  // Phase 80: Realtime In-App Voice Engine via Agora.io RTC
  useEffect(() => {
    if (!classId || !liveClass) return;

    let mounted = true;
    const initVoice = async () => {
      try {
        setVoiceStatus('connecting');
        const joined = await agoraVoice.joinVoiceRoom({
          classId: classId as string,
          organizationId: liveClass?.organization_id || activeOrgId,
          uid: numericUid,
          isTeacher,
          initialMuted: isTeacher ? false : true,
          classTitle: liveClass?.title,
          teacherName: liveClass?.teacher_name,
          preferredAppId: liveClass?.agora_app_id,
        });
        if (mounted && joined) {
          setMicMuted(agoraVoice.getIsMuted());
          setVoiceConnected(true);
          setVoiceStatus('connected');
        }
      } catch (err: any) {
        console.warn('[LiveClassroom] Agora voice room error:', err);
        if (mounted) {
          setVoiceStatus('failed');
          setVoiceErrorMsg(err?.message || 'Failed to start in-app voice');
        }
      }
    };

    initVoice();

    // Update session metadata for persistent floating banner & sticky notification
    if (liveClass) {
      agoraVoice.updateSessionMetadata({
        classTitle: liveClass.title,
        teacherName: liveClass.teacher_name,
      });
    }

    const unsubVoice = agoraVoice.subscribe({
      onConnectionChange: (status, reasonMsg) => {
        if (!mounted) return;
        setVoiceStatus(status);
        if (status === 'connected') {
          setVoiceConnected(true);
          setVoiceErrorMsg(null);
        } else if (status === 'failed') {
          setVoiceConnected(false);
          if (reasonMsg) setVoiceErrorMsg(reasonMsg);
        } else if (status === 'connecting' || status === 'reconnecting') {
          setVoiceConnected(false);
        }
      },
      onJoinSuccess: () => {
        if (!mounted) return;
        setVoiceConnected(true);
        setVoiceStatus('connected');
        setVoiceErrorMsg(null);
        setRemoteCount(agoraVoice.getInRoomState().remoteCount);
      },
      onUserJoined: () => {
        if (!mounted) return;
        setRemoteCount(agoraVoice.getInRoomState().remoteCount);
      },
      onUserOffline: () => {
        if (!mounted) return;
        setRemoteCount(agoraVoice.getInRoomState().remoteCount);
      },
      onMuteChanged: (muted) => {
        if (mounted) setMicMuted(muted);
      },
      onVolumeIndicator: (speakers, _totalVolume, speaking) => {
        if (!mounted) return;
        if (speaking) {
          setAgoraActiveSpeakers(speakers.filter((s) => s.volume > 10).map((s) => s.uid));
        } else {
          setAgoraActiveSpeakers([]);
        }
      },
      onError: (errCode, msg) => {
        if (!mounted) return;
        setVoiceErrorMsg(msg);
        setVoiceConnected(false);
        setVoiceStatus('failed');
      },
      onAccountRotated: async (newAppId, accountLabel) => {
        if (!mounted) return;
        console.log(`[LiveClassroom] Teacher Agora voice rotated to ${accountLabel} (${newAppId.slice(0, 8)}...)`);
        if (isTeacher && classId) {
          try {
            await updateDoc(doc(db, 'live_classes', classId as string), {
              agora_app_id: newAppId,
              telecom_failover_count: increment(1),
              updated_at: serverTimestamp(),
            });
          } catch (syncErr) {
            console.warn('[LiveClassroom] Failed to sync rotated agora_app_id to Firestore:', syncErr);
          }
        }
      },
    });

    return () => {
      mounted = false;
      unsubVoice();
      // Crucial: Only leave RTC audio session when user explicitly taps "Leave Class" or "End Class",
      // NOT when navigating to library, courses, attendance, or minimizing app to background!
      if (userExplicitlyLeftRef.current) {
        agoraVoice.leaveVoiceRoom().catch(() => {});
      }
    };
  }, [classId, isTeacher, !!liveClass]);

  // High-Availability Multi-Account Sync: If teacher rotates Agora pool account,
  // students automatically transition to the new account without interrupting the class!
  useEffect(() => {
    if (!liveClass?.agora_app_id || !classId) return;
    const currentAppId = agoraVoice.getCurrentAppId();
    if (currentAppId && currentAppId.toLowerCase() !== liveClass.agora_app_id.toLowerCase()) {
      console.log(`[LiveClassroom] In-class agora_app_id changed to ${liveClass.agora_app_id.slice(0, 8)}... Auto-switching account!`);
      agoraVoice.switchRoomAccount(liveClass.agora_app_id).catch((err) => {
        console.warn('[LiveClassroom] Student auto-switch account failed:', err);
      });
    }
  }, [liveClass?.agora_app_id, classId]);

  // Reactive Privacy Enforcement: force student mic mute when Ustaadha locks audio or triggers shield
  useEffect(() => {
    if (!isTeacher && liveClass) {
      if (liveClass.audio_muted_all || liveClass.privacy_shield_active) {
        setMicMuted(true);
        agoraVoice.setMute(true).catch(() => {});
      }
    }
  }, [isTeacher, liveClass?.audio_muted_all, liveClass?.privacy_shield_active]);

  // Audio wave animation pulse
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(waveAnim, { toValue: 1.3, duration: 600, useNativeDriver: true }),
        Animated.timing(waveAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [waveAnim]);

  // Recording Timer effect
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    if (isRecording && !isRecordingPaused) {
      timer = setInterval(() => {
        setRecordingDurationSec((prev) => prev + 1);
      }, 1000);
    } else if (!isRecording) {
      setRecordingDurationSec(0);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isRecording, isRecordingPaused]);

  // Phase 79: Safety unmount cleanup using ref so saving a finished take never deletes the temp URI
  const activeRecordingRef = useRef<Audio.Recording | null>(null);
  const isStartingRecordingRef = useRef(false);

  useEffect(() => {
    return () => {
      if (activeRecordingRef.current) {
        cancelClassRecording(activeRecordingRef.current).catch(() => {});
        activeRecordingRef.current = null;
      }
    };
  }, []);

  // Inbuilt Class Audio Recording handlers
  const handleStartAudioRecording = async () => {
    if (!isTeacher || isStartingRecordingRef.current || activeRecordingRef.current) return;
    isStartingRecordingRef.current = true;
    try {
      const rec = await startClassRecording();
      activeRecordingRef.current = rec;
      setRecordingInstance(rec);
      setIsRecording(true);
      setIsRecordingPaused(false);
      setSavedRecording(null);
    } catch (err: any) {
      Alert.alert('Recording Error', err?.message || 'Could not start recording. Please check microphone permission.');
    } finally {
      isStartingRecordingRef.current = false;
    }
  };

  const handlePauseAudioRecording = async () => {
    if (!recordingInstance || !isRecording || isRecordingPaused) return;
    try {
      await pauseClassRecording(recordingInstance);
      setIsRecordingPaused(true);
    } catch (err: any) {
      Alert.alert('Pause Error', err?.message || 'Could not pause recording.');
    }
  };

  const handleResumeAudioRecording = async () => {
    if (!recordingInstance || !isRecording || !isRecordingPaused) return;
    try {
      await resumeClassRecording(recordingInstance);
      setIsRecordingPaused(false);
    } catch (err: any) {
      Alert.alert('Resume Error', err?.message || 'Could not resume recording.');
    }
  };

  const handleStopAndSaveAudioRecording = () => {
    if (!recordingInstance || !liveClass || !user || !profile) return;
    const currentRec = recordingInstance;
    const currentDuration = recordingDurationSec;

    Alert.alert(
      'Audio Recording',
      'Choose an action for this recording session:',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Discard Take',
          style: 'destructive',
          onPress: async () => {
            try {
              await cancelClassRecording(currentRec);
            } catch {}
            setRecordingInstance(null);
            setIsRecording(false);
            setIsRecordingPaused(false);
            setRecordingDurationSec(0);
          },
        },
        {
          text: 'Save Locally Only',
          onPress: async () => {
            setIsSavingRecording(true);
            setIsRecording(false);
            setIsRecordingPaused(false);
            try {
              const saved = await stopAndSaveRecording(
                currentRec,
                {
                  classId: (classId as string) || '',
                  classTitle: liveClass.title || 'Live Class Session',
                  courseId: liveClass.course_id || '',
                  teacherId: user.uid,
                  teacherName: profile.name || liveClass.teacher_name || 'Ustaadha',
                  organizationId: (liveClass as any)?.organization_id || activeOrgId || undefined,
                  durationSec: currentDuration,
                },
                (progress) => setSaveProgress(progress)
              );
              activeRecordingRef.current = null;
              setRecordingInstance(null);
              setSavedRecording(saved);
              Alert.alert(
                'Recording Saved Locally ✓',
                `"${saved.title}" has been saved exclusively to your device storage (Purdah & Privacy Protection).\n\nNotice: It is not uploaded to the cloud. Uninstalling the app or clearing app data will remove local recordings.`
              );
            } catch (err: any) {
              setRecordingInstance(null);
              Alert.alert('Save Failed', err?.message || 'Could not save recording.');
            } finally {
              setIsSavingRecording(false);
              setSaveProgress(0);
            }
          },
        },
        {
          text: 'Save & Publish to Cloud',
          onPress: async () => {
            setIsSavingRecording(true);
            setIsRecording(false);
            setIsRecordingPaused(false);
            let savedLocal: SavedRecording | null = null;
            try {
              savedLocal = await stopAndSaveRecording(
                currentRec,
                {
                  classId: (classId as string) || '',
                  classTitle: liveClass.title || 'Live Class Session',
                  courseId: liveClass.course_id || '',
                  teacherId: user.uid,
                  teacherName: profile.name || liveClass.teacher_name || 'Ustaadha',
                  organizationId: (liveClass as any)?.organization_id || activeOrgId || undefined,
                  durationSec: currentDuration,
                },
                (progress) => setSaveProgress(progress)
              );
              activeRecordingRef.current = null;
              setRecordingInstance(null);
              setSavedRecording(savedLocal);
            } catch (err: any) {
              activeRecordingRef.current = null;
              setRecordingInstance(null);
              setIsSavingRecording(false);
              setSaveProgress(0);
              Alert.alert('Save Failed', err?.message || 'Could not save local recording.');
              return;
            }

            setIsSavingRecording(false);
            setSaveProgress(0);

            // Cloud Upload & Publication
            if (savedLocal) {
              setIsUploadingRecording(true);
              setUploadProgress(0);
              try {
                await uploadClassRecordingToCloud(savedLocal, {
                  publishImmediately: true,
                  onProgress: (pct) => setUploadProgress(pct),
                });
                Alert.alert(
                  'Recording Published ✓',
                  `"${savedLocal.title}" has been securely uploaded to Madrasa Cloud Storage and published for enrolled students.`
                );
              } catch (uploadErr: any) {
                Alert.alert(
                  'Cloud Upload Failed',
                  `${uploadErr?.message || 'Could not upload to cloud storage.'}\n\nYour recording has been safely preserved on this device. You can retry the upload anytime from the Madrasa Recordings library.`
                );
              } finally {
                setIsUploadingRecording(false);
                setUploadProgress(0);
              }
            }
          },
        },
      ]
    );
  };

  // In-Class Attendance handlers
  const handleOpenAttendanceModal = async () => {
    if (!isTeacher || !liveClass) return;
    setAttendanceModalVisible(true);
    setLoadingStudents(true);
    try {
      let studentList: Array<{ id: string; name: string; email: string; status: 'present' | 'absent' }> = [];
      const targetOrg = (liveClass.organization_id || activeOrgId || DEFAULT_ORGANIZATION_ID).trim();
      const isDefaultLiveOrg = targetOrg === DEFAULT_ORGANIZATION_ID;
      const loadScopedStudentDocs = () =>
        getDocs(
          isDefaultLiveOrg
            ? query(collection(db, 'users'), where('role', '==', 'student'), limit(500))
            : query(collection(db, 'users'), where('organization_id', '==', targetOrg), limit(500))
        );

      // Try fetching enrolled students for this course
      if (liveClass.course_id) {
        const enrollmentsSnap = await getDocs(
          isDefaultLiveOrg
            ? query(
                collection(db, 'enrollments'),
                where('course_id', '==', liveClass.course_id),
                where('status', '==', 'active'),
                limit(500)
              )
            : query(
                collection(db, 'enrollments'),
                where('organization_id', '==', targetOrg),
                where('course_id', '==', liveClass.course_id),
                where('status', '==', 'active'),
                limit(500)
              )
        );
        const userIds = enrollmentsSnap.docs.map((d) => d.data().user_id).filter(Boolean);
        if (userIds.length > 0) {
          const usersSnap = await loadScopedStudentDocs();
          usersSnap.forEach((docSnap) => {
            if (userIds.includes(docSnap.id)) {
              const uData = docSnap.data();
              if (!isDefaultLiveOrg && uData.role !== 'student') return;
              if (uData.status === 'approved' || uData.status === 'active' || !uData.status) {
                studentList.push({
                  id: docSnap.id,
                  name: uData.name || 'Taliba',
                  email: uData.email || '',
                  status: 'present',
                });
              }
            }
          });
        }
      }

      // Fallback: if no enrollment records found, load approved and active students in same madrasa
      if (studentList.length === 0) {
        const usersSnap = await loadScopedStudentDocs();
        usersSnap.forEach((docSnap) => {
          const uData = docSnap.data();
          if (!isDefaultLiveOrg && uData.role !== 'student') return;
          if (uData.status === 'approved' || uData.status === 'active' || !uData.status) {
            studentList.push({
              id: docSnap.id,
              name: uData.name || 'Taliba',
              email: uData.email || '',
              status: 'present',
            });
          }
        });
      }

      // If students participated in Tilawat recitation queue, ensure they are marked 'present'
      const recitedUids = (liveClass.recitation_queue || []).map((q) => q.uid);
      studentList = studentList.map((st) => ({
        ...st,
        status: recitedUids.includes(st.id) ? 'present' : st.status,
      }));

      studentList.sort((a, b) => a.name.localeCompare(b.name));
      setAttendanceStudents(studentList);
    } catch (err: any) {
      console.warn('[LiveClass] Fetching attendance students error:', err);
    } finally {
      setLoadingStudents(false);
    }
  };

  const handleToggleStudentAttendance = (studentId: string) => {
    setAttendanceStudents((prev) =>
      prev.map((st) =>
        st.id === studentId ? { ...st, status: st.status === 'present' ? 'absent' : 'present' } : st
      )
    );
  };

  const handleSubmitInClassAttendance = async () => {
    if (!user || !profile || !liveClass || attendanceStudents.length === 0) return;
    setSavingAttendance(true);
    const dateStr = getInstitutionalDateString(new Date());
    const courseId = (liveClass.course_id || '').trim() || 'general';
    try {
      const batchCallable = httpsCallable(functions, 'markCourseAttendanceBatch');
      const presentCount = attendanceStudents.filter((s) => s.status === 'present').length;
      const BATCH_SLICE = 250;
      let totalMarked = 0;
      let totalSkipped = 0;

      for (let i = 0; i < attendanceStudents.length; i += BATCH_SLICE) {
        const chunk = attendanceStudents.slice(i, i + BATCH_SLICE);
        const res = await withTimeout(
          batchCallable({
            courseId,
            date: dateStr,
            organizationId: liveClass.organization_id || DEFAULT_ORGANIZATION_ID,
            liveClassId: (classId as string) || '',
            markedBy: 'live_class',
            students: chunk.map((st) => ({
              userId: st.id,
              userName: st.name,
              userEmail: st.email,
              status: st.status,
            })),
          }),
          20000,
          'Saving in-class attendance batch timed out'
        );
        const payload = (res?.data || {}) as { markedCount?: number; skippedCount?: number };
        totalMarked += Number(payload.markedCount || 0);
        totalSkipped += Number(payload.skippedCount || 0);
      }

      setAttendanceSubmittedCount(presentCount);
      setAttendanceModalVisible(false);
      Alert.alert(
        'Attendance Recorded ✓',
        totalSkipped > 0
          ? `Recorded attendance for ${totalMarked} students (${presentCount} Present, ${totalSkipped} skipped).`
          : `Recorded attendance for ${totalMarked} students (${presentCount} Present).`
      );
    } catch (err: any) {
      Alert.alert('Attendance Error', err?.message || 'Failed to submit attendance.');
    } finally {
      setSavingAttendance(false);
    }
  };

  const handleSendPushAlertToStudents = async () => {
    if (!liveClass || !user || !profile) return;
    setNotifyingStudents(true);
    try {
      let recipientUids: string[] = [];
      const targetOrg = (liveClass.organization_id || activeOrgId || DEFAULT_ORGANIZATION_ID).trim();
      const isDefaultLiveOrg = targetOrg === DEFAULT_ORGANIZATION_ID;
      if (liveClass.course_id) {
        const enrollSnap = await getDocs(
          isDefaultLiveOrg
            ? query(
                collection(db, 'enrollments'),
                where('course_id', '==', liveClass.course_id),
                where('status', '==', 'active'),
                limit(500)
              )
            : query(
                collection(db, 'enrollments'),
                where('organization_id', '==', targetOrg),
                where('course_id', '==', liveClass.course_id),
                where('status', '==', 'active'),
                limit(500)
              )
        );
        recipientUids = enrollSnap.docs.map((d) => d.data().user_id).filter(Boolean);
      }
      if (recipientUids.length === 0) {
        const usersSnap = await getDocs(
          isDefaultLiveOrg
            ? query(collection(db, 'users'), where('role', '==', 'student'), where('status', '==', 'approved'), limit(500))
            : query(collection(db, 'users'), where('organization_id', '==', targetOrg), limit(500))
        );
        recipientUids = usersSnap.docs
          .filter((d) => {
            if (isDefaultLiveOrg) return true;
            const uData = d.data();
            return uData.role === 'student' && uData.status === 'approved';
          })
          .map((d) => d.id)
          .filter(Boolean);
      }

      await dispatchNotification({
        channel: 'live_classes',
        event: 'live_class_started',
        title: `🔴 Live Class: ${liveClass.title}`,
        body: `Ustaadha ${profile.name || liveClass.teacher_name || 'Faculty'} is now live. Tap to join class now!`,
        recipientIds: recipientUids,
        organization_id: targetOrg,
        route: { pathname: `/live-class/${classId}` },
        dedupeId: `live_alert_${classId}_${Date.now()}`,
      });

      setNotifiedStudents(true);
      Alert.alert(
        'Push Alert Sent 🔔',
        `Instant notification dispatched to ${recipientUids.length} enrolled students.`
      );
    } catch (err: any) {
      Alert.alert('Alert Error', err?.message || 'Failed to dispatch push notification.');
    } finally {
      setNotifyingStudents(false);
    }
  };

  const handleToggleEchoTest = async () => {
    if (isEchoTesting) {
      agoraVoice.stopAudioLoopbackTest();
      setIsEchoTesting(false);
      Alert.alert('Loopback Test Stopped', 'Reconnecting to class audio...');
      agoraVoice.joinVoiceRoom({
        classId: classId as string,
        organizationId: liveClass?.organization_id || activeOrgId,
        isTeacher,
        initialMuted: micMuted,
      });
    } else {
      Alert.alert(
        'Mic & Speaker Loopback Test 🎙️',
        'Speak into your phone now. In 3 seconds, your voice will repeat back through your phone speaker to confirm your microphone and speaker work 100% on this device.\n\n(اپنے فون میں بولیں، 3 سیکنڈ بعد آپ کو اپنی آواز سنائی دے گی تاکہ مائیک اور سپیکر کی تصدیق ہو سکے)',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Start Test (شروع کریں)',
            onPress: async () => {
              setIsEchoTesting(true);
              const started = await agoraVoice.startAudioLoopbackTest();
              if (started) {
                setTimeout(() => {
                  agoraVoice.stopAudioLoopbackTest();
                  setIsEchoTesting(false);
                  agoraVoice.joinVoiceRoom({
                    classId: classId as string,
                    organizationId: liveClass?.organization_id || activeOrgId,
                    isTeacher,
                    initialMuted: micMuted,
                  });
                }, 7000);
              } else {
                setIsEchoTesting(false);
                Alert.alert('Test Error', 'Could not start loopback test. Please check microphone permission.');
              }
            },
          },
        ]
      );
    }
  };

  const handleShowVoiceDiagnostics = () => {
    const debug = agoraVoice.getDebugInfo();
    const failoverCount = liveClass?.telecom_failover_count || 0;
    Alert.alert(
      'Live Voice Diagnostics 🎙️',
      `• Account: ${debug.accountLabel} (Pool: ${debug.poolTotal} accounts)\n• App ID: ${debug.appId}\n• Channel: ${debug.channel || 'None'}\n• Failovers: ${failoverCount}\n• Token: ${debug.tokenPrefix} (${debug.tokenLength} chars)\n• Status: ${voiceStatus.toUpperCase()}\n${voiceErrorMsg ? `\n⚠️ Error: ${voiceErrorMsg}` : ''}\n\nHigh-availability voice options:`,
      [
        { text: 'Close', style: 'cancel' },
        {
          text: '🔄 Retry (Token)',
          onPress: async () => {
            setVoiceStatus('connecting');
            await agoraVoice.retryJoin('token');
          },
        },
        {
          text: '⚡ Switch to Next Account',
          onPress: async () => {
            setVoiceStatus('connecting');
            await agoraVoice.handleFailoverToNextAccount();
          },
        },
      ]
    );
  };

  const handleJoinExternalMeet = async () => {
    if (!liveClass || !user || !profile) return;
    setJoining(true);
    try {
      const allowed = await canCurrentUserJoinLiveClass(liveClass, profile);
      if (!allowed) {
        Alert.alert('Access denied', 'You are not enrolled in this course.');
        return;
      }

      // If meet_url is specified use it; otherwise fallback to canonical Jitsi room for seamless classroom bridge
      const rawMeetUrl = (liveClass.meet_url || '').trim();
      const fallbackRoomName = `mslb-class-${(liveClass.course_id || liveClass.id || 'general').replace(/[^a-zA-Z0-9]/g, '')}`;
      const effectiveUrl = rawMeetUrl.length > 0 ? rawMeetUrl : `https://meet.jit.si/${fallbackRoomName}`;

      const canOpen = await Linking.canOpenURL(effectiveUrl).catch(() => false);
      if (canOpen) {
        await Linking.openURL(effectiveUrl);
      } else {
        await WebBrowser.openBrowserAsync(effectiveUrl, {
          presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN,
        });
      }
    } catch (e: any) {
      Alert.alert('Error joining class', e?.message || 'Could not launch live meeting.');
    } finally {
      setJoining(false);
    }
  };

  const handleEndClass = () => {
    if (!classId || !isTeacher) return;
    Alert.alert('End Class', 'Are you sure you want to end this live class for everyone?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'End Class',
        style: 'destructive',
        onPress: async () => {
          try {
            userExplicitlyLeftRef.current = true;
            await agoraVoice.leaveVoiceRoom();
            await endLiveClass(classId, profile);
            goBackOrReplace(router, '/(tabs)/courses');
          } catch (e: any) {
            Alert.alert('Error', e?.message || 'Could not end class.');
          }
        },
      },
    ]);
  };

  const handleLeaveVoice = () => {
    Alert.alert(
      'Leave Class Audio • آواز سے الگ ہوں',
      'Are you sure you want to disconnect from this live audio class?\n(کیا آپ لائیو کلاس آڈیو سے الگ ہونا چاہتے ہیں؟)',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave Class',
          style: 'destructive',
          onPress: async () => {
            userExplicitlyLeftRef.current = true;
            await agoraVoice.leaveVoiceRoom();
            goBackOrReplace(router, '/(tabs)/courses');
          },
        },
      ]
    );
  };

  // Privacy Master Switch Handlers (Ustaadha Controls)
  const handleToggleMuteAll = async () => {
    if (!classId || !isTeacher) return;
    const isCurrentlyMuted = !!liveClass?.audio_muted_all;
    setMutingAll(true);
    try {
      if (isCurrentlyMuted) {
        await unmuteAllStudents(classId, profile);
        Alert.alert('Microphones Open', 'Students may now unmute themselves when invited.');
      } else {
        await muteAllStudents(classId, profile);
        agoraVoice.setMute(false).catch(() => {});
        Alert.alert(
          'Mute All Active 🔇',
          'In-app student recitation microphones have been muted. Note: Google Meet runs in a separate app — please verify your Google Meet microphone is muted directly in the Meet app.\n\n(نوٹ: ایپ تلاوت مائیک بند کر دیا گیا ہے۔ گوگل میٹ ایپ میں مائیک خود بند رکھیے)'
        );
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to toggle Mute All');
    } finally {
      setMutingAll(false);
    }
  };

  const handleToggleKillVideo = async () => {
    if (!classId || !isTeacher) return;
    const isCurrentlyDisabled = !!liveClass?.camera_disabled_all;
    setTogglingVideo(true);
    try {
      await killAllVideo(classId, profile, !isCurrentlyDisabled);
      if (!isCurrentlyDisabled) {
        Alert.alert(
          'Video Killed for Privacy 📷🚫',
          'In-app video controls are disabled. Classroom is strictly audio & Mushaf mode. Note: Google Meet runs externally — verify your camera is turned off in Google Meet.\n\n(نوٹ: ایپ ویڈیو لاک ہے۔ گوگل میٹ میں کیمرہ خود بند رکھیے)'
        );
      } else {
        Alert.alert('Video Allowed', 'Video feeds are now allowed under teacher discretion.');
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to toggle video privacy');
    } finally {
      setTogglingVideo(false);
    }
  };

  const handleToggleEmergencyShield = () => {
    if (!classId || !isTeacher) return;
    const isShieldActive = !!liveClass?.privacy_shield_active;

    if (!isShieldActive) {
      Alert.alert(
        'Activate Emergency Privacy Shield? 🛡️',
        'This locks the in-app recitation queue, clears active speakers, and sets classroom to Emergency Pardah mode.\n\n⚠️ IMPORTANT: Google Meet runs in a separate external app. Please switch to Google Meet and verify your microphone and camera are turned off.\n\n(اہم نوٹ: یہ شیلڈ ایپ تلاوت کو مقفل کرتی ہے۔ گوگل میٹ ایپ میں اپنا مائیک اور کیمرہ خود بند رکھیے)',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Activate Shield Now',
            style: 'destructive',
            onPress: async () => {
              setTogglingShield(true);
              try {
                agoraVoice.setMute(true).catch(() => {});
                await toggleEmergencyPrivacyShield(classId, profile, true);
                Alert.alert(
                  'Emergency Shield Active 🛡️',
                  'In-app privacy lockdown engaged. In-app queue is locked. Please check Google Meet to ensure external mic & camera are off.\n\n(ایپ پردہ فعال ہے۔ گوگل میٹ میں مائیک اور کیمرہ کی تصدیق فرمائیں)'
                );
              } catch (err: any) {
                Alert.alert('Error', err?.message || 'Failed to engage emergency shield');
              } finally {
                setTogglingShield(false);
              }
            },
          },
        ]
      );
    } else {
      Alert.alert(
        'Deactivate Emergency Privacy Shield?',
        'Release emergency lockdown and restore normal classroom mode?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Deactivate Shield',
            onPress: async () => {
              setTogglingShield(true);
              try {
                await toggleEmergencyPrivacyShield(classId, profile, false);
                Alert.alert('Shield Deactivated', 'Classroom returned to standard live mode.');
              } catch (err: any) {
                Alert.alert('Error', err?.message || 'Failed to deactivate shield');
              } finally {
                setTogglingShield(false);
              }
            },
          },
        ]
      );
    }
  };

  // Board state change handlers
  const handleViewModeChange = async (mode: TajweedBoardView) => {
    if (!classId || !isTeacher) return;
    await updatePurdahBoardState(classId, { active_board_view: mode }).catch(() => {});
  };

  const handleToggleHighlight = async (word: string) => {
    if (!classId || !isTeacher) return;
    const current = liveClass?.highlighted_words || [];
    const updated = current.includes(word) ? current.filter((w) => w !== word) : [...current, word];
    await updatePurdahBoardState(classId, { highlighted_words: updated }).catch(() => {});
  };

  const handleSyncQuranPage = async (page: SyncedQuranPage) => {
    if (!classId || !isTeacher) return;
    try {
      await updatePurdahBoardState(classId, {
        current_ayah_or_page: JSON.stringify(page),
      });
    } catch (err) {
      console.warn('Failed to sync Quran page:', err);
    }
  };

  // Student Recitation Queue handlers
  const handleRaiseHand = async () => {
    if (!classId || !user || !profile) return;
    try {
      await raiseHandForRecitation(classId, {
        uid: user.uid,
        name: profile.name || 'Taliba',
      });
      Alert.alert('Hand Raised', 'You have been added to the Tilawat queue. The Ustaadha will grant your turn.');
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not raise hand');
    }
  };

  const handleGrantMic = async (studentUid: string, studentName: string) => {
    if (!classId || !isTeacher) return;
    await grantMicrophone(classId, studentUid, studentName).catch(() => {});
  };

  const handleLowerHand = async (studentUid: string) => {
    if (!classId || !isTeacher) return;
    await lowerHandRecitation(classId, studentUid).catch(() => {});
  };

  const isStudentWaitingInQueue = useMemo(() => {
    if (!user?.uid || !liveClass?.recitation_queue) return false;
    return liveClass.recitation_queue.some((q) => q.uid === user.uid && q.status === 'waiting');
  }, [user?.uid, liveClass?.recitation_queue]);

  // Stage F: Participant Moderation Handlers
  const handleToggleParticipantMute = async (participant: LiveParticipant) => {
    if (!isTeacher || !classId || !user?.uid) return;
    if (participant.user_id === user.uid) {
      Alert.alert('Notice', 'Use the main microphone button to mute or unmute yourself.');
      return;
    }
    const isCurrentlyForceMuted = !!participant.force_muted;
    setModeratingUid(participant.user_id);
    try {
      await moderateParticipantMute(
        classId as string,
        participant.user_id,
        participant.agora_uid,
        participant.name,
        participant.role,
        !isCurrentlyForceMuted,
        user.uid
      );
    } catch (err: any) {
      Alert.alert('Moderation Error', err?.message || 'Failed to update participant mute state.');
    } finally {
      setModeratingUid(null);
    }
  };

  const handleRemoveParticipant = (participant: LiveParticipant) => {
    if (!isTeacher || !classId || !user?.uid) return;
    if (participant.user_id === user.uid) {
      Alert.alert('Notice', 'You cannot remove yourself. Use "Leave Class" or "End Class" instead.');
      return;
    }
    if (participant.role === 'teacher' || participant.role === 'admin' || participant.role === 'super_admin') {
      Alert.alert('Notice', 'Teachers and administrators cannot be removed from the classroom.');
      return;
    }

    Alert.alert(
      'Remove Participant • طالبہ کو الگ کریں',
      `Are you sure you want to remove "${participant.name}" from this live session?\n\n(کیا آپ واقعی اس طالبہ کو کلاس سے الگ کرنا چاہتے ہیں؟)`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove (الگ کریں)',
          style: 'destructive',
          onPress: async () => {
            setModeratingUid(participant.user_id);
            try {
              await removeParticipantFromClass(
                classId as string,
                participant.user_id,
                participant.agora_uid,
                participant.name,
                participant.role,
                user.uid,
                'Removed by Ustaadha for classroom discipline'
              );
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Failed to remove participant.');
            } finally {
              setModeratingUid(null);
            }
          },
        },
      ]
    );
  };

  // Stage F: Classroom Announcement Handlers
  const handleOpenAnnouncementModal = () => {
    setAnnouncementInput(liveClass?.pinned_announcement || '');
    setAnnouncementModalVisible(true);
  };

  const handleSaveAnnouncement = async () => {
    if (!classId || !isTeacher) return;
    setIsUpdatingAnnouncement(true);
    try {
      await broadcastClassAnnouncement(classId as string, announcementInput.trim());
      setAnnouncementModalVisible(false);
      Alert.alert('Announcement Broadcast ✓', 'Pinned announcement has been published to all students.');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to broadcast announcement.');
    } finally {
      setIsUpdatingAnnouncement(false);
    }
  };

  const handleClearAnnouncement = async () => {
    if (!classId || !isTeacher) return;
    setIsUpdatingAnnouncement(true);
    try {
      await broadcastClassAnnouncement(classId as string, null);
      setAnnouncementInput('');
      setAnnouncementModalVisible(false);
      Alert.alert('Announcement Cleared', 'Pinned announcement removed from classroom.');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to clear announcement.');
    } finally {
      setIsUpdatingAnnouncement(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={COLORS.primary} size="large" />
      </View>
    );
  }

  if (!liveClass) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTitle}>Class not found</Text>
        <TouchableOpacity style={styles.secondaryBtn} onPress={() => goBackOrReplace(router, '/(tabs)/courses')}>
          <Text style={styles.secondaryBtnText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const currentBoardView: TajweedBoardView = liveClass.active_board_view || 'mushaf';
  const highlightedWords = liveClass.highlighted_words || [];
  const currentAyah = liveClass.current_ayah_or_page || 1;
  const activeSpeakerName = liveClass.active_speaker_name || liveClass.teacher_name;

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => goBackOrReplace(router, '/(tabs)/courses')} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={COLORS.text} />
        </TouchableOpacity>
        <View style={styles.headerTitleContainer}>
          <Text style={styles.title} numberOfLines={1}>
            {liveClass.title}
          </Text>
          <Text style={styles.subtitle}>Ustaadha: {liveClass.teacher_name}</Text>
        </View>
        <View style={styles.headerRightActions}>
          <TouchableOpacity
            style={styles.rosterHeaderBtn}
            onPress={() => setRosterModalVisible(true)}
            accessibilityLabel="View Active Participants"
          >
            <Ionicons name="people" size={14} color={COLORS.primary} />
            <Text style={styles.rosterHeaderBtnText}>
              {participants.length > 0 ? participants.length : remoteCount + 1}
            </Text>
          </TouchableOpacity>
          <View style={styles.livePill}>
            <View style={styles.liveDot} />
            <Text style={styles.livePillText}>LIVE</Text>
          </View>
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Stage F: Pinned Classroom Announcement Banner */}
        {liveClass.pinned_announcement ? (
          <View style={styles.announcementBanner}>
            <View style={styles.announcementIconBox}>
              <Ionicons name="megaphone" size={18} color="#0D9488" />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.announcementHeaderRow}>
                <Text style={styles.announcementTitle}>اعلان • Classroom Announcement</Text>
                {isTeacher && (
                  <TouchableOpacity
                    style={styles.announcementEditBtn}
                    onPress={handleOpenAnnouncementModal}
                  >
                    <Ionicons name="create-outline" size={13} color="#0D9488" />
                    <Text style={styles.announcementEditBtnText}>Edit</Text>
                  </TouchableOpacity>
                )}
              </View>
              <Text style={styles.announcementText}>{liveClass.pinned_announcement}</Text>
            </View>
          </View>
        ) : isTeacher ? (
          <TouchableOpacity
            style={styles.addAnnouncementBanner}
            onPress={handleOpenAnnouncementModal}
          >
            <Ionicons name="megaphone-outline" size={16} color={COLORS.primary} />
            <Text style={styles.addAnnouncementText}>+ Pin Announcement for Classroom (اعلان لگائیں)</Text>
          </TouchableOpacity>
        ) : null}
        {/* Emergency Privacy Shield Banner (Shown when Lockdown is engaged) */}
        {liveClass.privacy_shield_active && (
          <View style={styles.emergencyShieldBanner}>
            <View style={styles.emergencyShieldIconBox}>
              <Ionicons name="shield" size={24} color="#B91C1C" />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.purdahRow}>
                <Text style={styles.emergencyShieldTitle}>ہنگامی پردہ شیلڈ • Emergency Shield Active</Text>
              </View>
              <Text style={styles.emergencyShieldSub}>
                Ustaadha has initiated an instant privacy lockdown. In-app student microphones and queue are locked. Reminder: Verify your Google Meet app microphone and camera are turned off. (گوگل میٹ میں اپنا مائیک اور کیمرہ بند رکھیے)
              </Text>
            </View>
          </View>
        )}

        {/* Purdah Protection Banner */}
        <View style={styles.purdahBanner}>
          <View style={styles.purdahIconBox}>
            <Ionicons name="shield-checkmark" size={18} color="#92400E" />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.purdahRow}>
              <Text style={styles.purdahTitle}>
                {liveClass.camera_disabled_all ? 'حجاب و پردہ موڈ • Video Killed' : 'Purdah Mode Active'}
              </Text>
              <View style={styles.cameraOffBadge}>
                <Ionicons name="videocam-off" size={11} color="#92400E" />
                <Text style={styles.cameraOffText}>
                  {liveClass.camera_disabled_all ? 'Camera Strictly OFF' : 'Camera Locked OFF'}
                </Text>
              </View>
            </View>
            <Text style={styles.purdahSub}>
              {liveClass.camera_disabled_all
                ? 'Camera feeds strictly disabled. Classroom is running in safe audio & Tajweed Mushaf mode.'
                : 'Audio-first Quranic recitation & modesty protection enabled for all sisters.'}
            </Text>
          </View>
        </View>

        {/* Live Audio & Voice Instructions Banner */}
        <View style={styles.voiceGuideBanner}>
          <TouchableOpacity
            style={styles.voiceGuideIconBox}
            onPress={handleShowVoiceDiagnostics}
          >
            <Ionicons
              name={voiceConnected ? 'volume-high' : voiceStatus === 'failed' ? 'alert-circle' : 'hourglass'}
              size={20}
              color={voiceConnected ? '#059669' : voiceStatus === 'failed' ? '#DC2626' : '#D97706'}
            />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <View style={styles.voiceGuideTitleRow}>
              <Text style={styles.voiceGuideTitle}>Live Audio • لائیو آواز</Text>
              <TouchableOpacity
                onPress={handleShowVoiceDiagnostics}
                style={[
                  styles.voiceLiveBadge,
                  voiceConnected && { backgroundColor: '#ECFDF5' },
                  voiceStatus === 'failed' && { backgroundColor: '#FEE2E2' },
                ]}
              >
                <View
                  style={[
                    styles.voiceLiveDot,
                    voiceConnected && { backgroundColor: '#10B981' },
                    voiceStatus === 'failed' && { backgroundColor: '#EF4444' },
                  ]}
                />
                <Text
                  style={[
                    styles.voiceLiveBadgeText,
                    voiceConnected && { color: '#047857' },
                    voiceStatus === 'failed' && { color: '#B91C1C' },
                  ]}
                >
                  {voiceConnected
                    ? remoteCount === 0
                      ? 'Voice Online (1 in Room)'
                      : `Voice Online (${remoteCount + 1} Connected)`
                    : voiceStatus === 'failed'
                    ? 'Audio Error (Tap Info)'
                    : 'Connecting Audio...'}
                </Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.voiceGuideSub}>
              {voiceConnected
                ? remoteCount === 0
                  ? 'Aapki live aawaz connect hai (Room mein sirf aap hain). Dosre sathi ke aane par dono taraf aawaz aayegi.'
                  : 'Live aawaz chal rahi hai. Bolne ya chup rehne ke liye Microphone button use karein.'
                : voiceStatus === 'failed'
                ? voiceErrorMsg || 'Audio connect nahi ho saki. Info button tap karein.'
                : 'In-app voice engine se connection قائم ho raha hai...'}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.voiceGuideActionBtn}
            onPress={handleToggleEchoTest}
          >
            <Ionicons name={isEchoTesting ? 'stop-circle' : 'mic'} size={13} color="#fff" />
            <Text style={styles.voiceGuideActionBtnText}>{isEchoTesting ? 'Stop Test' : 'Mic Test'}</Text>
          </TouchableOpacity>
        </View>

        {/* Teacher Privacy Master Toolbar (حجاب و صوتی کنٹرول) */}
        {isTeacher && (
          <View style={styles.privacyMasterCard}>
            <View style={styles.privacyMasterHeader}>
              <View style={styles.privacyMasterTitleRow}>
                <Ionicons name="shield-half" size={16} color={COLORS.primary} />
                <Text style={styles.privacyMasterTitle}>حجاب و صوتی کنٹرول • Privacy & Mic Master Switch</Text>
              </View>
              <Text style={styles.privacyMasterSubtitle}>
                Teacher 1-tap instant privacy enforcement for the entire classroom
              </Text>
            </View>

            <View style={styles.privacyActionsRow}>
              {/* Mute All Button */}
              <TouchableOpacity
                style={[
                  styles.privacyActionBtn,
                  liveClass.audio_muted_all ? styles.privacyActionBtnMuted : styles.privacyActionBtnNormal,
                  mutingAll && { opacity: 0.6 },
                ]}
                onPress={handleToggleMuteAll}
                disabled={mutingAll}
              >
                {mutingAll ? (
                  <ActivityIndicator size="small" color={liveClass.audio_muted_all ? '#991B1B' : COLORS.primary} />
                ) : (
                  <>
                    <Ionicons
                      name={liveClass.audio_muted_all ? 'mic-off' : 'mic'}
                      size={18}
                      color={liveClass.audio_muted_all ? '#991B1B' : COLORS.primary}
                    />
                    <Text
                      style={[
                        styles.privacyActionBtnText,
                        liveClass.audio_muted_all && styles.privacyActionBtnTextMuted,
                      ]}
                    >
                      {liveClass.audio_muted_all ? 'Unmute Allowed' : 'Mute All (سب خاموش)'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>

              {/* Kill Video Button */}
              <TouchableOpacity
                style={[
                  styles.privacyActionBtn,
                  liveClass.camera_disabled_all ? styles.privacyActionBtnVideoKilled : styles.privacyActionBtnNormal,
                  togglingVideo && { opacity: 0.6 },
                ]}
                onPress={handleToggleKillVideo}
                disabled={togglingVideo}
              >
                {togglingVideo ? (
                  <ActivityIndicator size="small" color={liveClass.camera_disabled_all ? '#B45309' : COLORS.primary} />
                ) : (
                  <>
                    <Ionicons
                      name={liveClass.camera_disabled_all ? 'videocam-off' : 'videocam'}
                      size={18}
                      color={liveClass.camera_disabled_all ? '#B45309' : COLORS.primary}
                    />
                    <Text
                      style={[
                        styles.privacyActionBtnText,
                        liveClass.camera_disabled_all && styles.privacyActionBtnTextVideoKilled,
                      ]}
                    >
                      {liveClass.camera_disabled_all ? 'Allow Video' : 'Kill Video (پردہ)'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>

            {/* Emergency Shield 1-Tap Toggle */}
            <TouchableOpacity
              style={[
                styles.emergencyShieldBtn,
                liveClass.privacy_shield_active && styles.emergencyShieldBtnActive,
                togglingShield && { opacity: 0.6 },
              ]}
              onPress={handleToggleEmergencyShield}
              disabled={togglingShield}
            >
              {togglingShield ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <>
                  <Ionicons
                    name={liveClass.privacy_shield_active ? 'shield-checkmark' : 'warning'}
                    size={16}
                    color="#fff"
                  />
                  <Text style={styles.emergencyShieldBtnText}>
                    {liveClass.privacy_shield_active
                      ? 'Release Emergency Privacy Shield'
                      : 'Emergency Privacy Shield (ہنگامی پردہ)'}
                  </Text>
                </>
              )}
            </TouchableOpacity>

            {/* Stage F: Live Operations & Participant Control Quick Bar */}
            <View style={styles.rosterActionRow}>
              <TouchableOpacity
                style={styles.rosterOpenBtn}
                onPress={() => setRosterModalVisible(true)}
              >
                <Ionicons name="people" size={15} color={COLORS.primary} />
                <Text style={styles.rosterOpenBtnText}>
                  Active Participants ({participants.length}) • Moderation
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.announcementTriggerBtn}
                onPress={handleOpenAnnouncementModal}
              >
                <Ionicons name="megaphone" size={15} color="#0D9488" />
                <Text style={styles.announcementTriggerBtnText}>
                  {liveClass.pinned_announcement ? 'Edit Announcement' : 'Pin Announcement'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Audio Wave & Active Reciter Bar (Live Voice Waveform / Speaking Indicator) */}
        <LiveVoiceWaveform
          isSpeaking={isSpeaking}
          speakerName={activeSpeakerName}
          isTeacher={Boolean(isTeacher && !liveClass.active_speaker_uid)}
          voiceConnected={voiceConnected}
          remoteCount={remoteCount}
        />
        {/* Islamic Purdah Classroom — HD Audio Stream */}

        {/* In-Class Live Mushaf Page Sync */}
        <InClassMushafSync
          isTeacher={isTeacher}
          currentAyahOrPage={liveClass.current_ayah_or_page}
          onSyncPage={handleSyncQuranPage}
        />

        {/* Interactive Tajweed & Makharij Board */}
        <View style={styles.boardSection}>
          <TajweedBoard
            viewMode={currentBoardView}
            isTeacher={isTeacher}
            highlightedWords={highlightedWords}
            currentAyahOrPage={currentAyah}
            onViewModeChange={handleViewModeChange}
            onToggleHighlight={handleToggleHighlight}
          />
        </View>

        {/* Tilawat / Recitation Queue */}
        <View style={styles.queueCard}>
          <View style={styles.queueHeader}>
            <View style={styles.queueTitleRow}>
              <Ionicons name="people-outline" size={16} color={COLORS.primary} />
              <Text style={styles.queueTitle}>Tilawat Recitation Queue ({liveClass.recitation_queue?.length || 0})</Text>
            </View>
            {!isTeacher && (
              <TouchableOpacity
                style={[styles.raiseHandBtn, isStudentWaitingInQueue && styles.raiseHandBtnActive]}
                onPress={handleRaiseHand}
                disabled={isStudentWaitingInQueue}
              >
                <Ionicons name="hand-right" size={14} color="#fff" />
                <Text style={styles.raiseHandBtnText}>
                  {isStudentWaitingInQueue ? 'In Recitation Queue' : 'Raise Hand for Tilawat'}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {(!liveClass.recitation_queue || liveClass.recitation_queue.length === 0) ? (
            <Text style={styles.emptyQueueText}>No students in recitation queue. Tap "Raise Hand" to recite for Ustaadha.</Text>
          ) : (
            <View style={styles.queueList}>
              {liveClass.recitation_queue.map((q, idx) => (
                <View key={idx} style={styles.queueItem}>
                  <View style={styles.queueItemLeft}>
                    <Text style={styles.queueNum}>#{idx + 1}</Text>
                    <Text style={styles.queueItemName}>{q.name}</Text>
                    {q.status === 'speaking' && (
                      <View style={styles.speakingBadge}>
                        <Text style={styles.speakingBadgeText}>RECITE NOW</Text>
                      </View>
                    )}
                  </View>
                  {isTeacher && (
                    <View style={styles.queueItemActions}>
                      {q.status !== 'speaking' ? (
                        <TouchableOpacity
                          style={styles.grantBtn}
                          onPress={() => handleGrantMic(q.uid, q.name)}
                        >
                          <Ionicons name="mic" size={12} color="#fff" />
                          <Text style={styles.grantBtnText}>Grant Mic</Text>
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          style={styles.lowerBtn}
                          onPress={() => handleLowerHand(q.uid)}
                        >
                          <Ionicons name="checkmark" size={12} color="#fff" />
                          <Text style={styles.lowerBtnText}>Done</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                </View>
              ))}
            </View>
          )}
        </View>

        {/* Inbuilt Live Class Audio Recording (Teacher Controls / Student Indicator) */}
        {isTeacher ? (
          <View style={[styles.recordingCard, isRecording && styles.recordingCardActive]}>
            <View style={styles.recordingHeader}>
              <View style={styles.recordingTitleRow}>
                <Ionicons name="mic-circle" size={22} color={isRecording ? (isRecordingPaused ? '#D97706' : COLORS.error) : COLORS.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.recordingTitle}>Inbuilt Class Audio Recording</Text>
                  <Text style={styles.recordingSub}>
                    {isRecording
                      ? (isRecordingPaused ? 'Recording paused • Tap Resume to continue' : 'Microphone audio recording in progress')
                      : 'Auto-saves to Madrasa Recordings library'}
                  </Text>
                </View>
              </View>
              {isRecording && (
                <View style={[styles.recBadge, isRecordingPaused && styles.recBadgePaused]}>
                  <View style={[styles.recDot, isRecordingPaused && styles.recDotPaused]} />
                  <Text style={[styles.recText, isRecordingPaused && styles.recTextPaused]}>
                    {isRecordingPaused ? `PAUSED (${formatDuration(recordingDurationSec)})` : `REC ${formatDuration(recordingDurationSec)}`}
                  </Text>
                </View>
              )}
            </View>

            <Text style={styles.recordingDiscloseNote}>
              🎙️ Teacher Microphone Audio (استاذہ کی آواز) • Student VoIP audio is excluded to preserve student purdah & modesty.
            </Text>

            {isSavingRecording || isUploadingRecording ? (
              <View style={styles.savingRow}>
                <ActivityIndicator size="small" color={COLORS.primary} />
                <Text style={styles.savingText}>
                  {isUploadingRecording
                    ? `Uploading to Madrasa Cloud Storage (${uploadProgress}%)...`
                    : `Saving recording locally (${saveProgress}%)...`}
                </Text>
              </View>
            ) : isRecording ? (
              <View style={styles.recControlsRow}>
                {isRecordingPaused ? (
                  <TouchableOpacity
                    style={styles.resumeRecBtn}
                    onPress={handleResumeAudioRecording}
                  >
                    <Ionicons name="play" size={16} color="#fff" />
                    <Text style={styles.resumeRecBtnText}>Resume</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={styles.pauseRecBtn}
                    onPress={handlePauseAudioRecording}
                  >
                    <Ionicons name="pause" size={16} color="#4B5563" />
                    <Text style={styles.pauseRecBtnText}>Pause</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.stopRecBtnFlex}
                  onPress={handleStopAndSaveAudioRecording}
                >
                  <Ionicons name="stop" size={16} color="#fff" />
                  <Text style={styles.stopRecBtnText}>Stop & Save Class Recording</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.startRecBtn}
                onPress={handleStartAudioRecording}
              >
                <Ionicons name="radio-button-on" size={18} color="#fff" />
                <Text style={styles.startRecBtnText}>Start Audio Recording</Text>
              </TouchableOpacity>
            )}

            {savedRecording && !isRecording && !isSavingRecording && !isUploadingRecording && (
              <View style={styles.savedNotice}>
                <Ionicons name="checkmark-circle" size={16} color={COLORS.success} />
                <Text style={styles.savedNoticeText} numberOfLines={1}>
                  Saved: {savedRecording.title} ({formatDuration(savedRecording.duration_sec)})
                </Text>
              </View>
            )}

            {/* In-Class 1-Tap Attendance Trigger Button */}
            <TouchableOpacity
              style={styles.attendanceTriggerBtn}
              onPress={handleOpenAttendanceModal}
            >
              <Ionicons name="clipboard-outline" size={17} color={COLORS.primary} />
              <Text style={styles.attendanceTriggerText}>
                {attendanceSubmittedCount !== null
                  ? `Attendance Saved (${attendanceSubmittedCount} Present) • Tap to Edit`
                  : 'Take Class Attendance (1-Tap Register)'}
              </Text>
            </TouchableOpacity>

            {/* Instant Push Alert to Enrolled Students */}
            <TouchableOpacity
              style={[styles.notifyStudentsBtn, notifyingStudents && { opacity: 0.7 }]}
              onPress={handleSendPushAlertToStudents}
              disabled={notifyingStudents}
            >
              {notifyingStudents ? (
                <ActivityIndicator size="small" color={COLORS.primary} />
              ) : (
                <>
                  <Ionicons
                    name={notifiedStudents ? 'notifications-circle' : 'notifications-outline'}
                    size={17}
                    color={COLORS.primary}
                  />
                  <Text style={styles.notifyStudentsText}>
                    {notifiedStudents
                      ? '🔔 Push Alert Sent (Tap to Resend)'
                      : '🔔 Send Push Alert to Students'}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.studentAudioBadge}>
            <Ionicons name="volume-medium" size={16} color={COLORS.primary} />
            <Text style={styles.studentAudioText}>
              High-fidelity Quranic audio stream active • Modesty protected
            </Text>
          </View>
        )}

        {/* Audio Controls & External Bridge */}
        <View style={styles.controlsCard}>
          {/* Student Mute Lockdown Banner */}
          {!isTeacher && (liveClass.audio_muted_all || liveClass.privacy_shield_active) && (
            <View style={styles.studentMuteLockBanner}>
              <Ionicons name="lock-closed" size={14} color="#991B1B" />
              <Text style={styles.studentMuteLockText}>
                {liveClass.privacy_shield_active
                  ? 'Microphone locked: Emergency Privacy Shield active (Verify Google Meet mic is off)'
                  : 'Microphone locked by Ustaadha (Mute All active). Verify Google Meet mic is off.'}
              </Text>
            </View>
          )}

          <TouchableOpacity
            style={[
              styles.micBtn,
              !micMuted && styles.micBtnActive,
              !isTeacher && (liveClass.audio_muted_all || liveClass.privacy_shield_active) && styles.micBtnDisabled,
            ]}
            onPress={async () => {
              if (!isTeacher && (liveClass.audio_muted_all || liveClass.privacy_shield_active)) {
                Alert.alert(
                  'Microphone Locked 🔒',
                  liveClass.privacy_shield_active
                    ? 'Ustaadha has engaged the Emergency Privacy Shield. All audio streams are secured.'
                    : 'Ustaadha has activated Mute All for class discipline and modesty. Please raise your hand in the Tilawat Queue to request a turn.'
                );
                return;
              }
              const nextMuted = !micMuted;
              setMicMuted(nextMuted);
              await agoraVoice.setMute(nextMuted).catch(() => {});
            }}
          >
            <Ionicons
              name={micMuted ? 'mic-off' : 'mic'}
              size={20}
              color={micMuted ? COLORS.textSecondary : '#fff'}
            />
            <Text style={[styles.micBtnText, !micMuted && styles.micBtnTextActive]}>
              {micMuted ? 'Microphone Muted (مائیک بند)' : 'Microphone Active (آواز فعال)'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.meetBridgeBtn,
              joining && { opacity: 0.7 },
              liveClass.camera_disabled_all && !isTeacher && styles.meetBridgeBtnDisabled,
            ]}
            onPress={() => {
              if (liveClass.camera_disabled_all && !isTeacher) {
                Alert.alert(
                  'Video Bridge Disabled 📷🚫',
                  'External camera/video bridge is disabled under Pardah Mode. To hear and participate in the live voice discussion, you may join for Audio Only. Please keep your camera turned OFF.\n\n(پردہ کی خاطر اپنا کیمرہ بند رکھیے اور صرف آواز کے لیے شامل ہوئیے)',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Join Audio Only (صرف آواز)',
                      onPress: () => handleJoinExternalMeet(),
                    },
                  ]
                );
                return;
              }
              handleJoinExternalMeet();
            }}
            disabled={joining}
          >
            {joining ? (
              <ActivityIndicator color={COLORS.primary} size="small" />
            ) : (
              <>
                <Ionicons
                  name={
                    liveClass.camera_disabled_all
                      ? 'videocam-off-outline'
                      : liveClass?.meet_url
                      ? 'logo-google'
                      : 'videocam-outline'
                  }
                  size={16}
                  color={liveClass.camera_disabled_all ? COLORS.textSecondary : COLORS.primary}
                />
                <Text
                  style={[
                    styles.meetBridgeBtnText,
                    liveClass.camera_disabled_all && { color: COLORS.textSecondary },
                  ]}
                >
                  {liveClass.camera_disabled_all
                    ? 'Join Audio • Video Bridge Locked (Pardah Mode)'
                    : liveClass?.meet_url
                    ? 'Join Audio / Google Meet (آواز کے لیے شامل ہوں)'
                    : 'Live Voice / Meet Room'}
                </Text>
              </>
            )}
          </TouchableOpacity>

          {/* Real-time Live Classroom Chat / Discussion Button */}
          <TouchableOpacity
            style={styles.chatEntryBtn}
            onPress={() => {
              setUnreadChatCount(0);
              setChatDrawerVisible(true);
            }}
          >
            <View style={styles.chatEntryBtnLeft}>
              <Ionicons name="chatbubbles-outline" size={18} color={COLORS.primary} />
              <Text style={styles.chatEntryBtnText}>In-Class Chat & Q&A (گفتگو)</Text>
            </View>
            {unreadChatCount > 0 ? (
              <View style={styles.chatBadgeInline}>
                <Text style={styles.chatBadgeInlineText}>{unreadChatCount} new</Text>
              </View>
            ) : (
              <Ionicons name="chevron-forward" size={16} color={COLORS.textSecondary} />
            )}
          </TouchableOpacity>

          {/* Explicit Leave Call Button for All (Students, Teachers, Admins) */}
          <TouchableOpacity
            style={styles.leaveCallBtn}
            onPress={handleLeaveVoice}
          >
            <Ionicons name="call" size={16} color="#DC2626" style={{ transform: [{ rotate: '135deg' }] }} />
            <Text style={styles.leaveCallBtnText}>Leave Audio Session (کلاس سے الگ ہوں)</Text>
          </TouchableOpacity>

          {isTeacher && (
            <TouchableOpacity style={styles.dangerBtn} onPress={handleEndClass}>
              <Ionicons name="stop-circle-outline" size={16} color={COLORS.error} />
              <Text style={styles.dangerBtnText}>End Live Class Session (سب کے لیے بند)</Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      {/* In-Class Live Attendance Modal */}
      <Modal
        visible={attendanceModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setAttendanceModalVisible(false)}
      >
        <View style={styles.attModalOverlay}>
          <View style={styles.attModalContent}>
            {/* Header */}
            <View style={styles.attModalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.attModalTitle}>📋 Class Attendance Register</Text>
                <Text style={styles.attModalSub} numberOfLines={1}>
                  {liveClass.title} • {new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.attModalCloseBtn}
                onPress={() => setAttendanceModalVisible(false)}
              >
                <Ionicons name="close" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            {loadingStudents ? (
              <View style={styles.attModalLoading}>
                <ActivityIndicator color={COLORS.primary} size="large" />
                <Text style={styles.attModalLoadingText}>Loading student roster...</Text>
              </View>
            ) : (
              <>
                {/* Quick Action Bar */}
                <View style={styles.attQuickBar}>
                  <Text style={styles.attCountText}>
                    {attendanceStudents.filter((s) => s.status === 'present').length} Present •{' '}
                    {attendanceStudents.filter((s) => s.status === 'absent').length} Absent
                  </Text>
                  <TouchableOpacity
                    style={styles.attMarkAllBtn}
                    onPress={() =>
                      setAttendanceStudents((prev) => prev.map((s) => ({ ...s, status: 'present' })))
                    }
                  >
                    <Text style={styles.attMarkAllText}>Mark All Present</Text>
                  </TouchableOpacity>
                </View>

                {/* Students List */}
                <ScrollView style={styles.attStudentsList} showsVerticalScrollIndicator={false}>
                  {attendanceStudents.length === 0 ? (
                    <Text style={styles.attEmptyText}>No approved students found in roster.</Text>
                  ) : (
                    attendanceStudents.map((st, idx) => (
                      <View key={st.id || idx} style={styles.attStudentRow}>
                        <View style={styles.attStudentInfo}>
                          <Text style={styles.attStudentName}>{st.name}</Text>
                          {st.email ? <Text style={styles.attStudentEmail}>{st.email}</Text> : null}
                        </View>

                        <TouchableOpacity
                          style={[
                            styles.attStatusChip,
                            st.status === 'present' ? styles.attStatusPresent : styles.attStatusAbsent,
                          ]}
                          onPress={() => handleToggleStudentAttendance(st.id)}
                        >
                          <Ionicons
                            name={st.status === 'present' ? 'checkmark-circle' : 'close-circle'}
                            size={14}
                            color={st.status === 'present' ? '#065F46' : '#991B1B'}
                          />
                          <Text
                            style={[
                              styles.attStatusText,
                              st.status === 'present' ? styles.attTextPresent : styles.attTextAbsent,
                            ]}
                          >
                            {st.status === 'present' ? 'Present' : 'Absent'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ))
                  )}
                </ScrollView>

                {/* Submit Action */}
                <TouchableOpacity
                  style={[styles.attSubmitBtn, savingAttendance && { opacity: 0.7 }]}
                  onPress={handleSubmitInClassAttendance}
                  disabled={savingAttendance || attendanceStudents.length === 0}
                >
                  {savingAttendance ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <>
                      <Ionicons name="checkmark-done" size={18} color="#fff" />
                      <Text style={styles.attSubmitBtnText}>Save & Submit Attendance</Text>
                    </>
                  )}
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Stage F: Active Participant Roster & Moderation Modal */}
      <Modal
        visible={rosterModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setRosterModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>
                  حاضرینِ کلاس • Active Participants ({participants.length})
                </Text>
                <Text style={styles.modalSubtitle} numberOfLines={1}>
                  {liveClass.title}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setRosterModalVisible(false)}
              >
                <Ionicons name="close" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.rosterList} showsVerticalScrollIndicator={false}>
              {participants.length === 0 ? (
                <View style={styles.rosterEmptyContainer}>
                  <Ionicons name="people-outline" size={36} color={COLORS.textSecondary} />
                  <Text style={styles.rosterEmptyText}>No active participants connected yet.</Text>
                </View>
              ) : (
                participants.map((p) => {
                  const isCurrent = p.user_id === user?.uid;
                  const isParticipantTeacher =
                    p.role === 'teacher' || p.role === 'admin' || p.role === 'super_admin';
                  const isParticipantSpeaking =
                    p.is_speaking ||
                    (p.agora_uid && agoraActiveSpeakers.includes(p.agora_uid)) ||
                    (isParticipantTeacher && !p.force_muted && isSpeaking);

                  return (
                    <View key={p.user_id} style={styles.rosterItem}>
                      <View style={styles.rosterAvatar}>
                        <Text style={styles.rosterAvatarText}>
                          {(p.name || 'T').charAt(0).toUpperCase()}
                        </Text>
                      </View>

                      <View style={styles.rosterInfo}>
                        <View style={styles.rosterNameRow}>
                          <Text style={styles.rosterName} numberOfLines={1}>
                            {p.name} {isCurrent ? '(You)' : ''}
                          </Text>
                          <View
                            style={[
                              styles.rosterRoleBadge,
                              isParticipantTeacher ? styles.rosterRoleTeacher : styles.rosterRoleStudent,
                            ]}
                          >
                            <Text
                              style={[
                                styles.rosterRoleText,
                                isParticipantTeacher
                                  ? styles.rosterRoleTextTeacher
                                  : styles.rosterRoleTextStudent,
                              ]}
                            >
                              {p.role === 'admin' || p.role === 'super_admin'
                                ? 'Admin'
                                : p.role === 'teacher'
                                ? 'Ustaadha'
                                : 'Taliba'}
                            </Text>
                          </View>
                        </View>

                        {/* Mic / Audio Status indicator */}
                        <View style={styles.rosterAudioStatusRow}>
                          {isParticipantSpeaking ? (
                            <View style={styles.speakingIndicator}>
                              <Ionicons name="volume-high" size={13} color="#059669" />
                              <Text style={styles.speakingText}>Speaking...</Text>
                            </View>
                          ) : p.force_muted ? (
                            <View style={styles.forceMutedIndicator}>
                              <Ionicons name="lock-closed" size={12} color="#D97706" />
                              <Text style={styles.forceMutedText}>Force Muted</Text>
                            </View>
                          ) : p.audio_enabled ? (
                            <View style={styles.micOpenIndicator}>
                              <Ionicons name="mic" size={12} color="#059669" />
                              <Text style={styles.micOpenText}>Mic Available</Text>
                            </View>
                          ) : (
                            <View style={styles.micMutedIndicator}>
                              <Ionicons name="mic-off" size={12} color={COLORS.textSecondary} />
                              <Text style={styles.micMutedText}>Muted</Text>
                            </View>
                          )}
                        </View>
                      </View>

                      {/* Teacher Moderation Controls */}
                      {isTeacher && !isCurrent && (
                        <View style={styles.rosterModerationActions}>
                          <TouchableOpacity
                            style={[
                              styles.rosterMuteBtn,
                              p.force_muted && styles.rosterUnmuteBtn,
                              moderatingUid === p.user_id && { opacity: 0.6 },
                            ]}
                            onPress={() => handleToggleParticipantMute(p)}
                            disabled={moderatingUid === p.user_id}
                          >
                            <Ionicons
                              name={p.force_muted ? 'mic' : 'mic-off'}
                              size={13}
                              color={p.force_muted ? '#059669' : '#DC2626'}
                            />
                            <Text
                              style={[
                                styles.rosterMuteBtnText,
                                p.force_muted && styles.rosterUnmuteBtnText,
                              ]}
                            >
                              {p.force_muted ? 'Unmute' : 'Mute'}
                            </Text>
                          </TouchableOpacity>

                          {!isParticipantTeacher && (
                            <TouchableOpacity
                              style={[
                                styles.rosterKickBtn,
                                moderatingUid === p.user_id && { opacity: 0.6 },
                              ]}
                              onPress={() => handleRemoveParticipant(p)}
                              disabled={moderatingUid === p.user_id}
                            >
                              <Ionicons name="person-remove" size={13} color="#DC2626" />
                            </TouchableOpacity>
                          )}
                        </View>
                      )}
                    </View>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Stage F: Pinned Announcement Modal */}
      <Modal
        visible={announcementModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setAnnouncementModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>📢 Pinned Announcement</Text>
                <Text style={styles.modalSubtitle}>
                  Broadcast a sticky banner at the top of the classroom for all students.
                </Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setAnnouncementModalVisible(false)}
              >
                <Ionicons name="close" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={styles.announcementInputContainer}>
              <TextInput
                style={styles.announcementTextInput}
                value={announcementInput}
                onChangeText={setAnnouncementInput}
                placeholder="Type important classroom announcement or instruction here... (مثلاً: صفحہ نمبر 45 کھولیں، تلاوت شروع ہو چکی ہے)"
                placeholderTextColor={COLORS.textSecondary}
                multiline
                numberOfLines={4}
                maxLength={500}
                textAlignVertical="top"
              />
              <Text style={styles.charCountText}>
                {announcementInput.length} / 500 characters
              </Text>
            </View>

            <View style={styles.announcementActionsRow}>
              {liveClass.pinned_announcement && (
                <TouchableOpacity
                  style={[styles.clearAnnouncementBtn, isUpdatingAnnouncement && { opacity: 0.6 }]}
                  onPress={handleClearAnnouncement}
                  disabled={isUpdatingAnnouncement}
                >
                  <Ionicons name="trash-outline" size={16} color="#DC2626" />
                  <Text style={styles.clearAnnouncementBtnText}>Clear Banner</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[styles.saveAnnouncementBtn, isUpdatingAnnouncement && { opacity: 0.7 }]}
                onPress={handleSaveAnnouncement}
                disabled={isUpdatingAnnouncement || announcementInput.trim().length === 0}
              >
                {isUpdatingAnnouncement ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <>
                    <Ionicons name="megaphone" size={16} color="#fff" />
                    <Text style={styles.saveAnnouncementBtnText}>Broadcast Announcement</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Floating Action Button for In-Class Chat */}
      <TouchableOpacity
        style={[
          styles.floatingChatFab,
          { bottom: Math.max(insets.bottom, SPACING.md) + 20 },
        ]}
        onPress={() => {
          setUnreadChatCount(0);
          setChatDrawerVisible(true);
        }}
        activeOpacity={0.85}
        accessibilityLabel="Open In-Class Chat"
      >
        <Ionicons name="chatbubble-ellipses" size={24} color="#FFFFFF" />
        {unreadChatCount > 0 && (
          <View style={styles.chatFabBadge}>
            <Text style={styles.chatFabBadgeText}>
              {unreadChatCount > 99 ? '99+' : unreadChatCount}
            </Text>
          </View>
        )}
      </TouchableOpacity>

      {/* Google Meet-Style Live Class Chat Drawer */}
      <LiveClassChatDrawer
        visible={chatDrawerVisible}
        onClose={() => setChatDrawerVisible(false)}
        classId={classId as string}
        orgId={liveClass?.organization_id || activeOrgId || DEFAULT_ORGANIZATION_ID}
        isTeacher={isTeacher}
        currentUserId={user?.uid || ''}
        currentUserName={profile?.name || user?.displayName || 'Participant'}
        currentUserRole={profile?.role || 'student'}
        chatEnabled={liveClass?.chat_enabled ?? true}
        mutedChatUids={liveClass?.muted_chat_uids || []}
        pinnedMessageId={liveClass?.pinned_message_id}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.background },
  errorTitle: { color: COLORS.text, fontSize: 18, fontWeight: '700', marginBottom: SPACING.md },
  secondaryBtn: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingVertical: 12,
    paddingHorizontal: SPACING.lg,
  },
  secondaryBtnText: { color: COLORS.text, fontSize: 15, fontWeight: '500' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backBtn: { padding: SPACING.xs },
  headerTitleContainer: { flex: 1, marginLeft: SPACING.sm },
  title: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
  subtitle: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '400' },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FDECEC',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    gap: 4,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: COLORS.error },
  livePillText: { fontSize: 10, fontWeight: '700', color: COLORS.error },
  scroll: { flex: 1 },
  scrollContent: { padding: SPACING.md, gap: SPACING.md },
  purdahBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    borderRadius: RADIUS.lg,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 10,
  },
  purdahIconBox: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FDE68A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  purdahRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  purdahTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#92400E',
  },
  cameraOffBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FDE68A',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
    gap: 3,
  },
  cameraOffText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#92400E',
  },
  purdahSub: {
    fontSize: 10,
    color: '#B45309',
    lineHeight: 14,
  },
  voiceGuideBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderRadius: RADIUS.lg,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    gap: 10,
    marginTop: 4,
  },
  voiceGuideIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceGuideTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  voiceGuideTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E40AF',
  },
  voiceLiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
    gap: 4,
  },
  voiceLiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#2563EB',
  },
  voiceLiveBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#1E40AF',
  },
  voiceGuideSub: {
    fontSize: 11,
    color: '#1E3A8A',
    lineHeight: 16,
  },
  voiceGuideActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2563EB',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    gap: 5,
  },
  voiceGuideActionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#fff',
  },
  speakerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 12,
    ...SHADOWS.card,
  },
  speakerAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E8F5EE',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  pulseRing: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: COLORS.primary,
    opacity: 0.5,
  },
  speakerLabel: {
    fontSize: 10,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  speakerName: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  audioWaveIndicator: {
    alignItems: 'center',
    gap: 2,
  },
  waveText: {
    fontSize: 9,
    fontWeight: '700',
    color: COLORS.primary,
  },
  boardSection: {
    width: '100%',
  },
  queueCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },
  queueHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
  queueTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  queueTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  raiseHandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    gap: 4,
  },
  raiseHandBtnActive: {
    backgroundColor: COLORS.secondary,
  },
  raiseHandBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#fff',
  },
  emptyQueueText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontStyle: 'italic',
    paddingVertical: 4,
  },
  queueList: {
    gap: 6,
  },
  queueItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.background,
    padding: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  queueItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  queueNum: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  queueItemName: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  speakingBadge: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
  },
  speakingBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#065F46',
  },
  queueItemActions: {
    flexDirection: 'row',
    gap: 6,
  },
  grantBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    gap: 3,
  },
  grantBtnText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#fff',
  },
  lowerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#10B981',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    gap: 3,
  },
  lowerBtnText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#fff',
  },
  controlsCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.sm,
    ...SHADOWS.card,
  },
  micBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.background,
    borderRadius: RADIUS.full,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  micBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  micBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  micBtnTextActive: {
    color: '#fff',
  },
  meetBridgeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E8F5EE',
    borderRadius: RADIUS.full,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#C6E8D4',
    gap: 8,
  },
  meetBridgeBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  dangerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FDECEC',
    borderRadius: RADIUS.full,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    gap: 6,
  },
  dangerBtnText: {
    color: COLORS.error,
    fontSize: 12,
    fontWeight: '700',
  },
  leaveCallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
    borderRadius: RADIUS.full,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#FECACA',
    gap: 6,
    marginTop: 4,
  },
  leaveCallBtnText: {
    color: '#DC2626',
    fontSize: 12,
    fontWeight: '700',
  },
  recordingCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 10,
    ...SHADOWS.card,
  },
  recordingCardActive: {
    borderColor: '#FCA5A5',
    backgroundColor: '#FFF8F8',
  },
  recordingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recordingTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  recordingTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  recordingSub: {
    fontSize: 10,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  recBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FDE8E8',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    gap: 5,
  },
  recBadgePaused: {
    backgroundColor: '#FEF3C7',
  },
  recDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.error,
  },
  recDotPaused: {
    backgroundColor: '#D97706',
  },
  recText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.error,
  },
  recTextPaused: {
    color: '#B45309',
  },
  recordingDiscloseNote: {
    fontSize: 10,
    color: COLORS.textSecondary,
    lineHeight: 14,
    backgroundColor: '#F9FAFB',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  recControlsRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  pauseRecBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E5E7EB',
    borderRadius: RADIUS.full,
    paddingVertical: 12,
    gap: 6,
  },
  pauseRecBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#374151',
  },
  resumeRecBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#D97706',
    borderRadius: RADIUS.full,
    paddingVertical: 12,
    gap: 6,
  },
  resumeRecBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#fff',
  },
  stopRecBtnFlex: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.error,
    borderRadius: RADIUS.full,
    paddingVertical: 12,
    gap: 6,
  },
  startRecBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.full,
    paddingVertical: 12,
    gap: 8,
  },
  startRecBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#fff',
  },
  stopRecBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.error,
    borderRadius: RADIUS.full,
    paddingVertical: 12,
    gap: 8,
  },
  stopRecBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#fff',
  },
  savingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.background,
    padding: 12,
    borderRadius: RADIUS.md,
    gap: 8,
  },
  savingText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  savedNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8F5EE',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.md,
    gap: 6,
  },
  savedNoticeText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.success,
    flex: 1,
  },
  studentAudioBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8F5EE',
    borderRadius: RADIUS.lg,
    padding: SPACING.sm,
    gap: 8,
    borderWidth: 1,
    borderColor: '#C6E8D4',
  },
  studentAudioText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.primary,
    flex: 1,
  },
  attendanceTriggerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E8F5EE',
    borderWidth: 1,
    borderColor: '#C6E8D4',
    borderRadius: RADIUS.full,
    paddingVertical: 10,
    gap: 6,
    marginTop: 2,
  },
  attendanceTriggerText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  notifyStudentsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: RADIUS.full,
    paddingVertical: 10,
    gap: 6,
    marginTop: 2,
  },
  notifyStudentsText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B45309',
  },
  attModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  attModalContent: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xl,
    maxHeight: '80%',
    gap: 12,
  },
  attModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  attModalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textMain,
  },
  attModalSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  attModalCloseBtn: {
    padding: 6,
  },
  attModalLoading: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 10,
  },
  attModalLoadingText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  attQuickBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surfaceAlt,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
  },
  attCountText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  attMarkAllBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: '#E8F5EE',
    borderRadius: RADIUS.sm,
  },
  attMarkAllText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  attStudentsList: {
    maxHeight: 300,
  },
  attEmptyText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 20,
  },
  attStudentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  attStudentInfo: {
    flex: 1,
  },
  attStudentName: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  attStudentEmail: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  attStatusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    gap: 4,
  },
  attStatusPresent: {
    backgroundColor: '#D1FAE5',
    borderColor: '#A7F3D0',
    borderWidth: 1,
  },
  attStatusAbsent: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FECACA',
    borderWidth: 1,
  },
  attStatusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  attTextPresent: {
    color: '#065F46',
  },
  attTextAbsent: {
    color: '#991B1B',
  },
  attSubmitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.full,
    paddingVertical: 14,
    gap: 8,
    marginTop: 4,
  },
  attSubmitBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#fff',
  },
  // Emergency Privacy Shield styles
  emergencyShieldBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1.5,
    borderColor: '#F87171',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: 12,
    marginBottom: SPACING.sm,
  },
  emergencyShieldIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emergencyShieldTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#991B1B',
  },
  emergencyShieldSub: {
    fontSize: 11,
    color: '#B91C1C',
    marginTop: 2,
    lineHeight: 16,
  },
  // Privacy Master Card (Teacher toolbar)
  privacyMasterCard: {
    backgroundColor: '#fff',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },
  privacyMasterHeader: {
    marginBottom: SPACING.sm,
  },
  privacyMasterTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  privacyMasterTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  privacyMasterSubtitle: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  privacyActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  privacyActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    gap: 6,
  },
  privacyActionBtnNormal: {
    backgroundColor: '#F3F4F6',
    borderColor: '#E5E7EB',
  },
  privacyActionBtnMuted: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  privacyActionBtnVideoKilled: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  privacyActionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  privacyActionBtnTextMuted: {
    color: '#991B1B',
  },
  privacyActionBtnTextVideoKilled: {
    color: '#B45309',
  },
  emergencyShieldBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DC2626',
    borderRadius: RADIUS.md,
    paddingVertical: 11,
    gap: 8,
  },
  emergencyShieldBtnActive: {
    backgroundColor: '#059669',
  },
  emergencyShieldBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#fff',
  },
  // Student Lockout Banners & States
  studentMuteLockBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
    marginBottom: SPACING.sm,
  },
  studentMuteLockText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#991B1B',
    flex: 1,
  },
  micBtnDisabled: {
    backgroundColor: '#F3F4F6',
    borderColor: '#E5E7EB',
    opacity: 0.7,
  },
  meetBridgeBtnDisabled: {
    backgroundColor: '#F3F4F6',
    borderColor: '#E5E7EB',
    opacity: 0.7,
  },
  // In-Class Chat Entry & FAB Styles
  chatEntryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: SPACING.xs,
  },
  chatEntryBtnLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  chatEntryBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
  },
  chatBadgeInline: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  chatBadgeInlineText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  floatingChatFab: {
    position: 'absolute',
    right: SPACING.md,
    width: 52,
    height: 52,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.md,
    elevation: 6,
    zIndex: 50,
  },
  chatFabBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#DC2626',
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  chatFabBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FFFFFF',
  },

  // Stage F: Header right actions & participant roster badge
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rosterHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    gap: 4,
    borderWidth: 1,
    borderColor: '#DCFCE7',
  },
  rosterHeaderBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },

  // Stage F: Pinned Announcement Banner
  announcementBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F0FDFA',
    borderRadius: RADIUS.lg,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: '#CCFBF1',
    gap: 10,
  },
  announcementIconBox: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#CCFBF1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  announcementHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  announcementTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F766E',
  },
  announcementEditBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 2,
    backgroundColor: '#CCFBF1',
    borderRadius: RADIUS.sm,
  },
  announcementEditBtnText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#0F766E',
  },
  announcementText: {
    fontSize: 12,
    color: '#134E4A',
    lineHeight: 17,
  },
  addAnnouncementBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0FDFA',
    borderRadius: RADIUS.lg,
    paddingVertical: 9,
    paddingHorizontal: SPACING.md,
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderStyle: 'dashed',
    gap: 6,
  },
  addAnnouncementText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },

  // Stage F: Teacher Control Center Roster & Announcement Quick Bar
  rosterActionRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  rosterOpenBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0FDF4',
    borderRadius: RADIUS.md,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#DCFCE7',
    gap: 5,
  },
  rosterOpenBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.primary,
  },
  announcementTriggerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0FDFA',
    borderRadius: RADIUS.md,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#CCFBF1',
    gap: 5,
  },
  announcementTriggerBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#0D9488',
  },

  // Stage F: Modals Layout
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    maxHeight: '82%',
    paddingBottom: 28,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text,
  },
  modalSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  modalCloseBtn: {
    padding: SPACING.xs,
  },

  // Stage F: Participant Roster List
  rosterList: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  rosterEmptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    gap: SPACING.sm,
  },
  rosterEmptyText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  rosterItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.background,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rosterAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: SPACING.sm,
  },
  rosterAvatarText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0369A1',
  },
  rosterInfo: {
    flex: 1,
    marginRight: SPACING.xs,
  },
  rosterNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rosterName: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
    flexShrink: 1,
  },
  rosterRoleBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: RADIUS.full,
  },
  rosterRoleTeacher: {
    backgroundColor: '#FEF3C7',
  },
  rosterRoleStudent: {
    backgroundColor: '#DCFCE7',
  },
  rosterRoleText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  rosterRoleTextTeacher: {
    color: '#B45309',
  },
  rosterRoleTextStudent: {
    color: '#15803D',
  },
  rosterAudioStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  speakingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  speakingText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#059669',
  },
  forceMutedIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  forceMutedText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#D97706',
  },
  micOpenIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  micOpenText: {
    fontSize: 10.5,
    color: '#059669',
  },
  micMutedIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  micMutedText: {
    fontSize: 10.5,
    color: COLORS.textSecondary,
  },
  rosterModerationActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rosterMuteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 8,
    paddingVertical: 4.5,
    borderRadius: RADIUS.sm,
    gap: 3,
  },
  rosterUnmuteBtn: {
    backgroundColor: '#ECFDF5',
  },
  rosterMuteBtnText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#DC2626',
  },
  rosterUnmuteBtnText: {
    color: '#059669',
  },
  rosterKickBtn: {
    backgroundColor: '#FEE2E2',
    padding: 5.5,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Stage F: Announcement Input & Actions
  announcementInputContainer: {
    padding: SPACING.md,
  },
  announcementTextInput: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    fontSize: 14,
    color: COLORS.text,
    minHeight: 100,
  },
  charCountText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginTop: 4,
  },
  announcementActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: SPACING.md,
    gap: SPACING.sm,
  },
  clearAnnouncementBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    paddingVertical: 10,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    gap: 4,
  },
  clearAnnouncementBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#DC2626',
  },
  saveAnnouncementBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingVertical: 10,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    gap: 6,
  },
  saveAnnouncementBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#fff',
  },
});
