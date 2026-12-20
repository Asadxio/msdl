import {
  ref,
  push,
  set,
  get,
  update,
  query as rtdbQuery,
  orderByChild,
  limitToLast,
  onValue,
  off,
  onDisconnect,
  serverTimestamp as rtdbServerTimestamp,
  type DataSnapshot,
} from 'firebase/database';
import { rtdb } from '@/lib/firebase';

export interface RealtimeMessagePayload {
  id?: string;
  client_id?: string;
  chat_id: string;
  sender_id: string;
  sender_name?: string;
  text: string;
  message_type?: 'text' | 'image' | 'video' | 'audio' | 'document';
  media_url?: string;
  media_path?: string;
  media_name?: string;
  media_size?: number;
  reply_to?: string;
  reply_snippet?: string;
  reactions?: Record<string, string>;
  status?: 'sent' | 'delivered' | 'seen';
  created_at?: number;
}

export interface UserPresenceState {
  state: 'online' | 'offline';
  last_changed: number;
}

/**
 * Initialize automatic presence for a logged-in user.
 * Uses Firebase RTDB .info/connected to automatically toggle
 * online when connected and offline on disconnect/background.
 */
export function initUserPresence(userId: string): () => void {
  if (!rtdb || !userId) return () => {};

  try {
    const connectedRef = ref(rtdb, '.info/connected');
    const userStatusRef = ref(rtdb, `status/${userId}`);

    const listener = (snapshot: DataSnapshot) => {
      if (snapshot.val() === false) {
        return;
      }

      onDisconnect(userStatusRef)
        .set({
          state: 'offline',
          last_changed: rtdbServerTimestamp(),
        })
        .then(() => {
          set(userStatusRef, {
            state: 'online',
            last_changed: rtdbServerTimestamp(),
          });
        })
        .catch(() => {});
    };

    onValue(connectedRef, listener);

    return () => {
      off(connectedRef, 'value', listener);
      // Mark offline on logout/cleanup
      set(userStatusRef, {
        state: 'offline',
        last_changed: rtdbServerTimestamp(),
      }).catch(() => {});
    };
  } catch (err) {
    console.warn('[RealtimeChat] initUserPresence error:', err);
    return () => {};
  }
}

/**
 * Subscribe to online/offline state of a specific user
 */
export function subscribeToUserPresence(
  userId: string,
  onStatusChange: (status: UserPresenceState) => void
): () => void {
  if (!rtdb || !userId) return () => {};

  const statusRef = ref(rtdb, `status/${userId}`);
  const listener = (snapshot: DataSnapshot) => {
    const val = snapshot.val();
    if (val && typeof val === 'object') {
      onStatusChange({
        state: val.state === 'online' ? 'online' : 'offline',
        last_changed: typeof val.last_changed === 'number' ? val.last_changed : Date.now(),
      });
    } else {
      onStatusChange({ state: 'offline', last_changed: 0 });
    }
  };

  onValue(statusRef, listener);
  return () => off(statusRef, 'value', listener);
}

/**
 * Subscribe to online/offline state of all users (for chat list / contacts directory).
 * Efficiently streams only changed presence keys over WebSockets.
 */
export function subscribeToAllPresence(
  onPresenceUpdate: (statusMap: Record<string, boolean>) => void
): () => void {
  // Root /status reads are disabled in database.rules.json to prevent cross-tenant user enumeration.
  // Callers should use subscribeToUserPresence(partnerUid, cb) for authorized contacts.
  onPresenceUpdate({});
  return () => {};
}

/**
 * Broadcast user typing status in a chat room.
 * Uses onDisconnect to automatically cancel typing if the connection drops.
 */
export async function setRealtimeTyping(
  chatId: string,
  userId: string,
  userName: string,
  isTyping: boolean
): Promise<void> {
  if (!rtdb || !chatId || !userId) return;

  const typingUserRef = ref(rtdb, `typing/${chatId}/${userId}`);
  try {
    if (isTyping) {
      await onDisconnect(typingUserRef).remove();
      await set(typingUserRef, {
        is_typing: true,
        user_name: userName || 'Someone',
        updated_at: Date.now(),
      });
    } else {
      await set(typingUserRef, null);
    }
  } catch (err) {
    console.warn('[RealtimeChat] setRealtimeTyping error:', err);
  }
}

/**
 * Listen to who is typing in a given chat room.
 * Returns a list of user names currently typing (excluding current user).
 */
export function subscribeToRealtimeTyping(
  chatId: string,
  currentUserId: string,
  onTypingUpdate: (typingNames: string[]) => void
): () => void {
  if (!rtdb || !chatId) return () => {};

  const typingRef = ref(rtdb, `typing/${chatId}`);
  const listener = (snapshot: DataSnapshot) => {
    const val = snapshot.val();
    if (!val || typeof val !== 'object') {
      onTypingUpdate([]);
      return;
    }

    const now = Date.now();
    const activeNames: string[] = [];

    Object.entries(val).forEach(([uid, data]: [string, any]) => {
      if (uid === currentUserId) return;
      // Stale typing check: if older than 8 seconds, ignore
      if (data?.is_typing && now - (data?.updated_at || 0) < 8000) {
        activeNames.push(data.user_name || 'Someone');
      }
    });

    onTypingUpdate(activeNames);
  };

  onValue(typingRef, listener);
  return () => off(typingRef, 'value', listener);
}

/**
 * Send a message via Firebase Realtime Database.
 * Extremely fast (WebSockets) with zero Firestore document read/write costs.
 */
export async function sendRealtimeMessage(
  payload: RealtimeMessagePayload
): Promise<string> {
  if (!rtdb) throw new Error('Realtime Database is not initialized');
  if (!payload.chat_id) throw new Error('Missing chat_id');

  const msgId = payload.id || push(ref(rtdb, `messages/${payload.chat_id}`)).key || `rt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const msgRef = ref(rtdb, `messages/${payload.chat_id}/${msgId}`);

  const finalMessage = {
    id: msgId,
    client_id: payload.client_id || payload.id || null,
    chat_id: payload.chat_id,
    sender_id: payload.sender_id,
    sender_name: payload.sender_name || 'User',
    text: payload.text || '',
    message_type: payload.message_type || 'text',
    media_url: payload.media_url || null,
    media_path: payload.media_path || null,
    media_name: payload.media_name || null,
    media_size: payload.media_size || null,
    reply_to: payload.reply_to || null,
    reply_snippet: payload.reply_snippet || null,
    reactions: payload.reactions || null,
    status: 'sent',
    created_at: payload.created_at || Date.now(),
  };

  await set(msgRef, finalMessage);

  // Update chat summary in RTDB conversations for instant index update
  const convRef = ref(rtdb, `conversations/${payload.chat_id}`);
  set(convRef, {
    last_message: payload.text || (payload.message_type ? `[${payload.message_type}]` : ''),
    last_sender_id: payload.sender_id,
    last_sender_name: payload.sender_name || '',
    updated_at: Date.now(),
  }).catch(() => {});

  return msgId;
}

/**
 * Listen to messages for a specific chat in Realtime Database (capped via limitToLast).
 * Ordered by timestamp descending (latest first).
 */
export function subscribeToRealtimeMessages(
  chatId: string,
  onMessagesReceived: (messages: any[]) => void,
  maxMessages = 50,
): () => void {
  if (!rtdb || !chatId) return () => {};

  const chatMessagesQuery = rtdbQuery(
    ref(rtdb, `messages/${chatId}`),
    orderByChild('created_at'),
    limitToLast(maxMessages),
  );
  const listener = (snapshot: DataSnapshot) => {
    const val = snapshot.val();
    if (!val || typeof val !== 'object') {
      onMessagesReceived([]);
      return;
    }

    const list: any[] = Object.values(val);
    // Sort by created_at descending (latest first)
    list.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
    onMessagesReceived(list);
  };

  onValue(chatMessagesQuery, listener);
  return () => off(chatMessagesQuery, 'value', listener);
}

/**
 * Mark RTDB messages as seen by uid using atomic multi-path update.
 */
export async function markRealtimeMessagesSeen(
  chatId: string,
  messageIds: string[],
  uid: string,
): Promise<void> {
  if (!rtdb || !chatId || !uid || messageIds.length === 0) return;
  const updates: Record<string, any> = {};
  messageIds.slice(0, 20).forEach((mid) => {
    if (!mid) return;
    updates[`messages/${chatId}/${mid}/read_by/${uid}`] = true;
    updates[`messages/${chatId}/${mid}/status`] = 'seen';
  });
  if (Object.keys(updates).length === 0) return;
  await update(ref(rtdb), updates).catch(() => {});
}

export async function deleteRealtimeMessageForMe(
  chatId: string,
  messageId: string,
  uid: string,
): Promise<void> {
  if (!rtdb || !chatId || !messageId || !uid) return;
  await set(ref(rtdb, `messages/${chatId}/${messageId}/deleted_for/${uid}`), true).catch(() => {});
}

export async function unsendRealtimeMessageForEveryone(
  chatId: string,
  messageId: string,
): Promise<void> {
  if (!rtdb || !chatId || !messageId) return;
  await update(ref(rtdb, `messages/${chatId}/${messageId}`), {
    text: '🚫 This message was deleted',
    deleted_for_everyone: true,
    is_deleted: true,
    media_url: null,
    media_path: null,
    media_name: null,
  }).catch(() => {});
}

export async function toggleRealtimeMessageReaction(
  chatId: string,
  messageId: string,
  uid: string,
  emoji: string | null,
): Promise<void> {
  if (!rtdb || !chatId || !messageId || !uid) return;
  await set(ref(rtdb, `messages/${chatId}/${messageId}/reactions/${uid}`), emoji).catch(() => {});
}
