/**
 * SUFFAH – Live Classroom Real-Time Chat Service (Stage D)
 *
 * Implements a Google Meet-inspired real-time messaging, announcements,
 * pinned messages, teacher moderation, and chat permission controls for live classes.
 */

import {
  collection,
  doc,
  addDoc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  limit,
  serverTimestamp,
  onSnapshot,
  where,
  Timestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';

export interface LiveClassChatMessage {
  id: string;
  class_id: string;
  organization_id: string;
  sender_id: string;
  sender_name: string;
  sender_role: string;
  text: string;
  is_announcement: boolean;
  is_pinned: boolean;
  is_deleted: boolean;
  created_at: any;
  updated_at?: any;
}

export interface LiveClassChatSettings {
  chat_enabled: boolean;
  muted_chat_uids: string[];
  pinned_message_id?: string | null;
}

// Client-side rate limiting tracker (UID -> timestamp)
const lastSendTimestamps: Record<string, number> = {};
const MIN_SEND_INTERVAL_MS = 2000; // 2 seconds minimum interval between messages
const MAX_MESSAGE_LENGTH = 2000;

/**
 * Checks if a string contains Arabic or Urdu unicode ranges
 */
export function isRTLText(text: string): boolean {
  if (!text) return false;
  const rtlRegex = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  return rtlRegex.test(text);
}

/**
 * Formats timestamps into readable short time
 */
export function formatMessageTime(createdAt: any): string {
  if (!createdAt) return '';
  try {
    let date: Date;
    if (typeof createdAt.toDate === 'function') {
      date = createdAt.toDate();
    } else if (createdAt instanceof Date) {
      date = createdAt;
    } else if (typeof createdAt === 'number') {
      date = new Date(createdAt);
    } else {
      return '';
    }
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

/**
 * Validates text and enforces client-side rate limiting before dispatch
 */
export function validateChatMessageInput(
  text: string,
  userId: string
): { valid: boolean; error?: string } {
  const trimmed = text.trim();
  if (!trimmed) {
    return { valid: false, error: 'Message cannot be empty.' };
  }
  if (trimmed.length > MAX_MESSAGE_LENGTH) {
    return {
      valid: false,
      error: `Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters.`,
    };
  }

  const now = Date.now();
  const lastSend = lastSendTimestamps[userId] || 0;
  if (now - lastSend < MIN_SEND_INTERVAL_MS) {
    const waitSec = Math.ceil((MIN_SEND_INTERVAL_MS - (now - lastSend)) / 1000);
    return {
      valid: false,
      error: `Please wait ${waitSec}s before sending another message.`,
    };
  }

  return { valid: true };
}

/**
 * Sends a real-time message inside a live class
 */
export async function sendLiveClassMessage(params: {
  classId: string;
  orgId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  text: string;
  isAnnouncement?: boolean;
  isPinned?: boolean;
}): Promise<string> {
  const {
    classId,
    orgId,
    senderId,
    senderName,
    senderRole,
    text,
    isAnnouncement = false,
    isPinned = false,
  } = params;

  if (!classId) throw new Error('classId is required.');
  if (!senderId) throw new Error('senderId is required.');

  const validation = validateChatMessageInput(text, senderId);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid message.');
  }

  const targetOrgId = orgId || DEFAULT_ORGANIZATION_ID;
  const messagesCol = collection(db, 'live_classes', classId, 'messages');

  const payload = {
    class_id: classId,
    organization_id: targetOrgId,
    sender_id: senderId,
    sender_name: senderName.trim().substring(0, 100) || 'Participant',
    sender_role: senderRole || 'student',
    text: text.trim().substring(0, MAX_MESSAGE_LENGTH),
    is_announcement: Boolean(isAnnouncement),
    is_pinned: Boolean(isPinned),
    is_deleted: false,
    created_at: serverTimestamp(),
  };

  const docRef = await addDoc(messagesCol, payload);

  // Update client-side rate limit timestamp
  lastSendTimestamps[senderId] = Date.now();

  // If this is pinned, update class settings pinned_message_id
  if (isPinned) {
    try {
      const classRef = doc(db, 'live_classes', classId);
      await updateDoc(classRef, {
        pinned_message_id: docRef.id,
        updated_at: serverTimestamp(),
      });
    } catch (err) {
      console.warn('[LiveClassChat] Could not set pinned_message_id on class doc:', err);
    }
  }

  return docRef.id;
}

/**
 * Subscribes to real-time chat messages for a live classroom.
 * Loads the latest messages ordered chronologically with bounds.
 */
export function subscribeLiveClassMessages(
  classId: string,
  onUpdate: (messages: LiveClassChatMessage[]) => void,
  limitCount = 50,
  onError?: (err: any) => void
): () => void {
  if (!classId) return () => {};

  const messagesCol = collection(db, 'live_classes', classId, 'messages');
  const q = query(messagesCol, orderBy('created_at', 'desc'), limit(limitCount));

  const unsubscribe = onSnapshot(
    q,
    (snapshot) => {
      const list: LiveClassChatMessage[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        list.push({
          id: docSnap.id,
          class_id: d.class_id || classId,
          organization_id: d.organization_id || DEFAULT_ORGANIZATION_ID,
          sender_id: d.sender_id,
          sender_name: d.sender_name || 'Participant',
          sender_role: d.sender_role || 'student',
          text: d.is_deleted ? 'This message was deleted by a moderator.' : d.text || '',
          is_announcement: Boolean(d.is_announcement),
          is_pinned: Boolean(d.is_pinned),
          is_deleted: Boolean(d.is_deleted),
          created_at: d.created_at,
          updated_at: d.updated_at,
        });
      });

      // Reverse so oldest of the 50 is first, newest at the bottom
      list.reverse();
      onUpdate(list);
    },
    (err) => {
      console.warn('[LiveClassChat] onSnapshot error:', err);
      if (onError) onError(err);
    }
  );

  return unsubscribe;
}

/**
 * Soft deletes a message (shows placeholder instead of breaking timeline).
 * Students omit `text` so the update complies strictly with sender self-update
 * Firestore rules (`affectedKeys().hasOnly(['is_deleted', 'updated_at'])`), while
 * teachers/moderators may also redact `text`.
 */
export async function deleteLiveClassMessage(
  classId: string,
  messageId: string,
  isSoftDelete = true,
  isModerator = false
): Promise<void> {
  const msgRef = doc(db, 'live_classes', classId, 'messages', messageId);
  if (isSoftDelete) {
    const payload: Record<string, any> = {
      is_deleted: true,
      updated_at: serverTimestamp(),
    };
    if (isModerator) {
      payload.text = 'This message was deleted by a moderator.';
    }
    await updateDoc(msgRef, payload);
  } else {
    await deleteDoc(msgRef);
  }
}

/**
 * Toggles the pinned status of an announcement message
 */
export async function togglePinLiveClassMessage(
  classId: string,
  messageId: string,
  isPinned: boolean
): Promise<void> {
  const msgRef = doc(db, 'live_classes', classId, 'messages', messageId);
  await updateDoc(msgRef, {
    is_pinned: isPinned,
    updated_at: serverTimestamp(),
  });

  const classRef = doc(db, 'live_classes', classId);
  await updateDoc(classRef, {
    pinned_message_id: isPinned ? messageId : null,
    updated_at: serverTimestamp(),
  });
}

/**
 * Updates class chat settings (chat_enabled, muted_chat_uids, etc.)
 */
export async function updateLiveClassChatSettings(
  classId: string,
  settings: Partial<LiveClassChatSettings>
): Promise<void> {
  const classRef = doc(db, 'live_classes', classId);
  const payload: any = {
    updated_at: serverTimestamp(),
  };

  if (settings.chat_enabled !== undefined) {
    payload.chat_enabled = Boolean(settings.chat_enabled);
  }
  if (settings.muted_chat_uids !== undefined) {
    payload.muted_chat_uids = settings.muted_chat_uids;
  }
  if (settings.pinned_message_id !== undefined) {
    payload.pinned_message_id = settings.pinned_message_id;
  }

  await updateDoc(classRef, payload);
}

/**
 * Mutes or unmutes a specific student from sending chat messages
 */
export async function toggleParticipantChatMute(
  classId: string,
  currentMutedUids: string[],
  targetUid: string,
  shouldMute: boolean
): Promise<void> {
  const updatedMuted = shouldMute
    ? Array.from(new Set([...currentMutedUids, targetUid]))
    : currentMutedUids.filter((uid) => uid !== targetUid);

  await updateLiveClassChatSettings(classId, {
    muted_chat_uids: updatedMuted,
  });
}
