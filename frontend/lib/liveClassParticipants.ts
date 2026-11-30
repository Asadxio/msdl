/**
 * SUFFAH – Live Classroom Participant Management & Moderation Service (Stage F)
 *
 * Implements real-time participant roster tracking, active speaker monitoring,
 * teacher moderation controls (force mute, kick/remove with moderation audit log),
 * class announcement broadcasting, and role/course assignment verification.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import type { UserProfile } from '@/context/AuthContext';

export interface LiveParticipant {
  user_id: string;
  agora_uid: number;
  name: string;
  role: 'student' | 'teacher' | 'assistant_teacher' | 'moderator' | 'admin' | 'super_admin';
  joined: boolean;
  audio_enabled: boolean;
  video_enabled: boolean;
  force_muted?: boolean;
  is_speaking?: boolean;
  hand_raised?: boolean;
  joined_at?: any;
  last_seen_at?: any;
  updated_at?: any;
  moderation?: {
    mic_allowed?: boolean;
    camera_allowed?: boolean;
    removed?: boolean;
    moderated_at?: any;
    moderated_by?: string;
    moderation_reason?: string;
  };
}

export interface ModerationEvent {
  type: 'mute' | 'remove';
  target_user: string;
  moderated_by: string;
  timestamp: any;
  reason?: string;
  success: boolean;
}

/**
 * Validates whether an authenticated teacher or admin is assigned to moderate this specific class.
 * Prevents unauthorized teachers from moderating other teachers' classrooms.
 */
export function isTeacherAssignedToClass(
  liveClass: { teacher_id?: string; course_id?: string } | null | undefined,
  userUid?: string,
  profile?: UserProfile | null
): boolean {
  if (!userUid || !profile) return false;
  const role = String(profile.role || '').toLowerCase().trim();
  if (role === 'admin' || role === 'super_admin') return true;
  if (!liveClass) return false;

  if (role === 'teacher' || role === 'assistant_teacher') {
    if (liveClass.teacher_id && liveClass.teacher_id === userUid) return true;
    const assignedCourses = (profile as any)?.assigned_courses;
    if (Array.isArray(assignedCourses) && liveClass.course_id && assignedCourses.includes(liveClass.course_id)) {
      return true;
    }
  }

  return false;
}

/**
 * Registers current user in the live class active participant roster.
 */
export async function joinClassAsParticipant(
  classId: string,
  profile: UserProfile | null,
  agoraUid: number
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !classId) return;

  const ref = doc(db, 'live_classes', classId, 'participants', user.uid);
  const existingSnap = await getDoc(ref).catch(() => null);

  const role = (profile?.role as any) || 'student';
  const validRole = ['student', 'teacher', 'assistant_teacher', 'moderator', 'admin', 'super_admin'].includes(role)
    ? role
    : 'student';

  const payload: Partial<LiveParticipant> = {
    user_id: user.uid,
    agora_uid: agoraUid,
    name: (profile?.name || (role === 'teacher' ? 'Ustaadha' : 'Taliba')).slice(0, 100),
    role: validRole,
    joined: true,
    audio_enabled: false,
    video_enabled: false,
    force_muted: existingSnap?.exists() ? existingSnap.data()?.force_muted || false : false,
    is_speaking: false,
    hand_raised: false,
    joined_at: existingSnap?.exists() ? existingSnap.data()?.joined_at || serverTimestamp() : serverTimestamp(),
    last_seen_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  };

  await setDoc(ref, payload, { merge: true });
}

/**
 * Removes or marks current user as left in the participant roster.
 */
export async function leaveClassAsParticipant(classId: string, userUid: string): Promise<void> {
  if (!classId || !userUid) return;
  const ref = doc(db, 'live_classes', classId, 'participants', userUid);
  try {
    await deleteDoc(ref);
  } catch (err) {
    // Fallback: mark joined: false if delete permissions fail
    await updateDoc(ref, {
      joined: false,
      audio_enabled: false,
      is_speaking: false,
      last_seen_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    }).catch(() => {});
  }
}

/**
 * Subscribes to the live roster of active participants in a classroom.
 */
export function subscribeLiveParticipants(
  classId: string,
  onUpdate: (participants: LiveParticipant[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const participantsRef = collection(db, 'live_classes', classId, 'participants');
  const q = query(participantsRef, where('joined', '==', true));

  return onSnapshot(
    q,
    (snap) => {
      const list: LiveParticipant[] = [];
      snap.forEach((d) => {
        const data = d.data() as LiveParticipant;
        if (data.joined) {
          list.push(data);
        }
      });
      // Sort: Teachers first, then students alphabetically
      list.sort((a, b) => {
        const isATeacher = a.role === 'teacher' || a.role === 'admin' || a.role === 'super_admin';
        const isBTeacher = b.role === 'teacher' || b.role === 'admin' || b.role === 'super_admin';
        if (isATeacher && !isBTeacher) return -1;
        if (!isATeacher && isBTeacher) return 1;
        return (a.name || '').localeCompare(b.name || '');
      });
      onUpdate(list);
    },
    (err) => {
      console.warn('[liveClassParticipants] subscribe error:', err);
      if (onError) onError(err);
    }
  );
}

/**
 * Subscribes to current user's participant doc to detect teacher moderation (force mute or kick).
 */
export function subscribeMyParticipantRecord(
  classId: string,
  userUid: string,
  onUpdate: (record: LiveParticipant | null) => void
): Unsubscribe {
  const ref = doc(db, 'live_classes', classId, 'participants', userUid);
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        onUpdate(snap.data() as LiveParticipant);
      } else {
        onUpdate(null);
      }
    },
    (err) => {
      console.warn('[liveClassParticipants] my participant listener error:', err);
    }
  );
}

/**
 * Teacher moderation: Force mutes or unmutes a specific student.
 */
export async function moderateParticipantMute(
  classId: string,
  targetUid: string,
  targetAgoraUid: number,
  targetName: string,
  targetRole: LiveParticipant['role'],
  forceMute: boolean,
  teacherUid: string
): Promise<void> {
  const participantRef = doc(db, 'live_classes', classId, 'participants', targetUid);

  await updateDoc(participantRef, {
    user_id: targetUid,
    agora_uid: targetAgoraUid,
    name: targetName,
    role: targetRole,
    force_muted: forceMute,
    audio_enabled: forceMute ? false : true,
    last_seen_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });

  // Log moderation audit event
  try {
    const eventsRef = collection(db, 'live_classes', classId, 'moderation_events');
    await addDoc(eventsRef, {
      type: 'mute',
      target_user: targetUid,
      moderated_by: teacherUid,
      timestamp: serverTimestamp(),
      reason: forceMute ? 'Force-muted by teacher' : 'Unmuted by teacher',
      success: true,
    });
  } catch (eventErr) {
    console.warn('[liveClassParticipants] Non-fatal moderation event log warning:', eventErr);
  }
}

/**
 * Teacher moderation: Removes / kicks a participant from the active live session.
 */
export async function removeParticipantFromClass(
  classId: string,
  targetUid: string,
  targetAgoraUid: number,
  targetName: string,
  targetRole: LiveParticipant['role'],
  teacherUid: string,
  reason: string = 'Removed by Ustaadha for classroom discipline'
): Promise<void> {
  const participantRef = doc(db, 'live_classes', classId, 'participants', targetUid);

  // Update moderation object and set joined: false
  await updateDoc(participantRef, {
    user_id: targetUid,
    agora_uid: targetAgoraUid,
    name: targetName,
    role: targetRole,
    joined: false,
    audio_enabled: false,
    video_enabled: false,
    force_muted: true,
    moderation: {
      removed: true,
      mic_allowed: false,
      camera_allowed: false,
      moderated_at: serverTimestamp(),
      moderated_by: teacherUid,
      moderation_reason: reason.slice(0, 500),
    },
    last_seen_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });

  // Write immutable moderation audit event
  try {
    const eventsRef = collection(db, 'live_classes', classId, 'moderation_events');
    await addDoc(eventsRef, {
      type: 'remove',
      target_user: targetUid,
      moderated_by: teacherUid,
      timestamp: serverTimestamp(),
      reason: reason.slice(0, 500),
      success: true,
    });
  } catch (eventErr) {
    console.warn('[liveClassParticipants] Non-fatal moderation event log warning:', eventErr);
  }
}

/**
 * Broadcasts or clears a pinned announcement banner in the classroom.
 */
export async function broadcastClassAnnouncement(
  classId: string,
  announcementText: string | null
): Promise<void> {
  const classRef = doc(db, 'live_classes', classId);
  const cleanText = announcementText ? announcementText.trim().slice(0, 500) : null;

  await updateDoc(classRef, {
    pinned_announcement: cleanText,
    announcement_updated_at_ms: Date.now(),
    updated_at: serverTimestamp(),
  });
}
