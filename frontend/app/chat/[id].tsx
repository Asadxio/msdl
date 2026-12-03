/* eslint-disable react-hooks/exhaustive-deps */
/* eslint-disable @typescript-eslint/no-unused-vars */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, StatusBar, TextInput, AppState,
  KeyboardAvoidingView, Platform, FlatList, ActivityIndicator, Alert, Image, Modal,
  PanResponder, Animated, Linking,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { goBackOrReplace } from '@/lib/navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
  arrayRemove, arrayUnion, collection, deleteField, doc, getDoc, getDocs, increment, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, startAfter, updateDoc, where,
} from 'firebase/firestore';
import { getStorage, ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as Clipboard from 'expo-clipboard';
import * as ImageManipulator from 'expo-image-manipulator';
import { Audio, type AVPlaybackStatus } from 'expo-av';
import { COLORS, SPACING, RADIUS, SHADOWS } from '@/constants/theme';
import { db, functions } from '@/lib/firebase';
import { httpsCallable } from 'firebase/functions';
import { useAuth } from '@/context/AuthContext';
import { useActiveOrganization, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import { dispatchNotification } from '@/lib/dispatchNotification';
import { EmptyState, FeedbackBanner, ScalePressable, SkeletonCard } from '@/components/ui';
import * as Network from 'expo-network';
import { completeItem, enqueue, lockReadyItems, nextBackoffMs, patchItem, type QueueItem } from '@/lib/chatReliability';
import { dedupeMessages, mergeServerAndLocal } from '@/lib/chatReconciliation';
import { logChatMetric } from '@/lib/chatTelemetry';
import { ReportReasonModal } from '@/components/ReportReasonModal';
import { submitUgcReport, type ReportReason } from '@/lib/ugcReports';
import { logFirestoreFailure } from '@/lib/firestoreDebug';
import { canSendMessage, canDeleteMessageForEveryone, canDeleteMessageForEveryoneWithWindow, canAddReaction } from '@/lib/chatPermissions';
import { withTimeout } from '@/lib/errors';
import { isFounderEmail } from '@/lib/founderPolicy';
import {
  setRealtimeTyping,
  subscribeToRealtimeTyping,
  subscribeToUserPresence,
  sendRealtimeMessage,
  subscribeToRealtimeMessages,
  markRealtimeMessagesSeen,
  deleteRealtimeMessageForMe,
  unsendRealtimeMessageForEveryone,
  toggleRealtimeMessageReaction,
} from '@/lib/realtimeChatService';

type ChatMeta = {
  id: string;
  type: 'direct' | 'group' | 'broadcast';
  organization_id?: string;
  name?: string;
  participants: string[];
  participant_names?: Record<string, string>;
  last_message?: string;
  typing?: Record<string, { is_typing: boolean; updated_at?: { toDate?: () => Date } }>;
  pinned_by?: string[];
  hidden_by?: string[];
  archived_by?: string[];
  muted_by?: string[];
  blocked_pairs?: string[];
  unread_counts?: Record<string, number>;
};

type MessageDeliveryStatus = 'pending' | 'uploading' | 'retrying' | 'failed' | 'sent' | 'delivered' | 'seen';

type MessageItem = {
  id: string;
  text: string;
  sender_id: string;
  sender_name?: string;
  created_at?: { toDate?: () => Date };
  read_by?: string[];
  client_id?: string;
  localOnly?: boolean;
  failed?: boolean;
  deleted_for_everyone?: boolean;
  is_deleted?: boolean;
  deleted_for?: string[];
  message_type?: 'text' | 'image' | 'video' | 'audio' | 'document';
  media_url?: string;
  media_name?: string;
  reply_to?: string;
  reply_snippet?: string;
  media_size?: number;
  reactions?: Record<string, string>;
  status?: MessageDeliveryStatus;
};

function normalizeChatMeta(id: string, raw: any): ChatMeta {
  const safe = raw && typeof raw === 'object' ? raw : {};
  return {
    id,
    type: safe.type === 'group' || safe.type === 'broadcast' ? safe.type : 'direct',
    organization_id: typeof safe.organization_id === 'string' && safe.organization_id.trim() ? safe.organization_id.trim() : DEFAULT_ORGANIZATION_ID,
    name: typeof safe.name === 'string' ? safe.name : '',
    participants: Array.isArray(safe.participants) ? safe.participants.filter((p: unknown) => typeof p === 'string') : [],
    participant_names: safe.participant_names && typeof safe.participant_names === 'object' ? safe.participant_names : {},
    last_message: typeof safe.last_message === 'string' ? safe.last_message : '',
    typing: safe.typing && typeof safe.typing === 'object' ? safe.typing : {},
    unread_counts: safe.unread_counts && typeof safe.unread_counts === 'object' ? safe.unread_counts : {},
    pinned_by: Array.isArray(safe.pinned_by) ? safe.pinned_by.filter((v: unknown) => typeof v === 'string') : [],
    hidden_by: Array.isArray(safe.hidden_by) ? safe.hidden_by.filter((v: unknown) => typeof v === 'string') : [],
    archived_by: Array.isArray(safe.archived_by) ? safe.archived_by.filter((v: unknown) => typeof v === 'string') : [],
    muted_by: Array.isArray(safe.muted_by) ? safe.muted_by.filter((v: unknown) => typeof v === 'string') : [],
    blocked_pairs: Array.isArray(safe.blocked_pairs) ? safe.blocked_pairs.filter((v: unknown) => typeof v === 'string') : [],
  };
}

function toUidArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((v: unknown): v is string => typeof v === 'string');
  }
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .filter(([, flag]) => !!flag)
      .map(([uid]) => uid);
  }
  return [];
}

function normalizeMessage(id: string, raw: any): MessageItem {
  const safe = raw && typeof raw === 'object' ? raw : {};
  const isDeleted = !!safe.deleted_for_everyone || !!safe.is_deleted;
  return {
    id,
    text: isDeleted ? '🚫 This message was deleted' : (typeof safe.text === 'string' ? safe.text : ''),
    sender_id: typeof safe.sender_id === 'string' ? safe.sender_id : '',
    sender_name: typeof safe.sender_name === 'string' ? safe.sender_name : 'User',
    created_at: safe.created_at || null,
    read_by: toUidArray(safe.read_by),
    client_id: typeof safe.client_id === 'string' ? safe.client_id : undefined,
    localOnly: !!safe.localOnly,
    failed: !!safe.failed,
    deleted_for_everyone: isDeleted,
    is_deleted: isDeleted,
    deleted_for: toUidArray(safe.deleted_for),
    message_type: safe.message_type === 'image' || safe.message_type === 'video' || safe.message_type === 'audio' || safe.message_type === 'document' ? safe.message_type : 'text',
    media_url: isDeleted ? undefined : (typeof safe.media_url === 'string' ? safe.media_url : undefined),
    media_name: isDeleted ? undefined : (typeof safe.media_name === 'string' ? safe.media_name : undefined),
    media_size: typeof safe.media_size === 'number' ? safe.media_size : undefined,
    reply_to: typeof safe.reply_to === 'string' ? safe.reply_to : undefined,
    reply_snippet: typeof safe.reply_snippet === 'string' ? safe.reply_snippet : undefined,
    reactions: safe.reactions && typeof safe.reactions === 'object' ? safe.reactions : {},
    status: safe.status === 'pending' || safe.status === 'uploading' || safe.status === 'retrying' || safe.status === 'failed' || safe.status === 'delivered' || safe.status === 'seen' ? safe.status : 'sent',
  };
}

const PAGE_SIZE = 20;

function fmtTime(msg: MessageItem) {
  try {
    const raw = msg.created_at;
    const dt = (raw as any)?.toDate
      ? (raw as any).toDate()
      : typeof raw === 'number'
      ? new Date(raw)
      : typeof (raw as any)?.seconds === 'number'
      ? new Date((raw as any).seconds * 1000)
      : null;
    if (!dt) return '';
    return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function toMillis(msg: MessageItem): number {
  try {
    const raw = msg.created_at;
    if (typeof raw === 'number' && !isNaN(raw)) return raw;
    const dt = (raw as any)?.toDate ? (raw as any).toDate() : null;
    if (dt && !isNaN(dt.getTime())) return dt.getTime();
  } catch {
    // ignore
  }
  if (typeof (msg as any).created_at_ms === 'number' && (msg as any).created_at_ms > 0) {
    return (msg as any).created_at_ms;
  }
  if (msg.localOnly || msg.status === 'pending' || !msg.created_at) {
    return Date.now();
  }
  return 0;
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}


function VoiceNotePlayer({
  mediaUrl,
  durationSec,
  mine,
  isUploading,
  playThroughEarpiece,
}: {
  mediaUrl?: string;
  durationSec?: number;
  mine: boolean;
  isUploading?: boolean;
  playThroughEarpiece?: boolean;
}) {
  const [sound, setSound] = useState<Audio.Sound | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState((durationSec || 0) * 1000);

  useEffect(() => {
    return () => {
      if (sound) {
        sound.unloadAsync().catch(() => {});
      }
    };
  }, [sound]);

  const togglePlayback = async () => {
    if (!mediaUrl || isUploading) return;

    if (sound) {
      if (isPlaying) {
        await sound.pauseAsync().catch(() => {});
        setIsPlaying(false);
      } else {
        await sound.playAsync().catch(() => {});
        setIsPlaying(true);
      }
      return;
    }

    try {
      setIsLoading(true);
      await Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        playThroughEarpieceAndroid: !!playThroughEarpiece,
      });

      const { sound: newSound } = await Audio.Sound.createAsync(
        { uri: mediaUrl },
        { shouldPlay: true },
        (status: AVPlaybackStatus) => {
          if (!status.isLoaded) {
            if (status.error) {
              setIsPlaying(false);
              setIsLoading(false);
            }
            return;
          }
          setPositionMs(status.positionMillis || 0);
          if (status.durationMillis) {
            setDurationMs(status.durationMillis);
          }
          setIsPlaying(status.isPlaying);
          if (status.didJustFinish) {
            setIsPlaying(false);
            setPositionMs(0);
          }
        }
      );

      setSound(newSound);
      setIsPlaying(true);
    } catch {
      Alert.alert('Playback Error', 'Could not play voice note.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSeek = async (ratio: number) => {
    if (!sound || !durationMs) return;
    const seekTo = Math.max(0, Math.min(durationMs, durationMs * ratio));
    await sound.setPositionAsync(seekTo).catch(() => {});
    setPositionMs(seekTo);
  };

  const formatSec = (ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const progressPercent = durationMs > 0 ? Math.min(100, Math.max(0, (positionMs / durationMs) * 100)) : 0;

  return (
    <View style={[styles.voiceNoteWrap, mine && styles.voiceNoteWrapMine]}>
      <TouchableOpacity
        style={[styles.voicePlayBtn, mine && styles.voicePlayBtnMine]}
        onPress={togglePlayback}
        activeOpacity={0.7}
        disabled={isUploading || isLoading}
      >
        {isLoading ? (
          <ActivityIndicator size="small" color={mine ? '#fff' : COLORS.primary} />
        ) : (
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={20}
            color={mine ? '#fff' : COLORS.primary}
          />
        )}
      </TouchableOpacity>

      <View style={styles.voiceProgressWrap}>
        <TouchableOpacity
          activeOpacity={1}
          style={styles.voiceBarTrack}
          onPress={(e) => {
            const width = 140;
            const x = Math.max(0, Math.min(width, e.nativeEvent.locationX));
            handleSeek(x / width);
          }}
        >
          <View
            style={[
              styles.voiceBarFill,
              mine && styles.voiceBarFillMine,
              { width: `${progressPercent}%` },
            ]}
          />
        </TouchableOpacity>

        <View style={styles.voiceTimeRow}>
          <Text style={[styles.voiceTimeText, mine && { color: 'rgba(255,255,255,0.85)' }]}>
            {isPlaying || positionMs > 0 ? formatSec(positionMs) : (durationMs > 0 ? formatSec(durationMs) : '0:00')}
          </Text>
          <Ionicons
            name="mic"
            size={12}
            color={mine ? 'rgba(255,255,255,0.7)' : COLORS.textMuted}
          />
        </View>
      </View>
    </View>
  );
}

/**
 * Swipeable Message Container for Swipe-to-Reply
 */
const SwipeableMessageRow = React.memo(function SwipeableMessageRow({
  children,
  onSwipeReply,
  onLongPress,
  disabled,
}: {
  children: React.ReactNode;
  onSwipeReply: () => void;
  onLongPress: () => void;
  disabled?: boolean;
}) {
  const panX = useRef(new Animated.Value(0)).current;
  const replyTriggeredRef = useRef(false);

  const panResponder = useMemo(() => {
    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        if (disabled) return false;
        // Only horizontal swipe to right (dx > 12) without major vertical displacement
        return gestureState.dx > 12 && Math.abs(gestureState.dy) < 18;
      },
      onPanResponderMove: (_, gestureState) => {
        if (disabled) return;
        if (gestureState.dx > 0) {
          const clamped = Math.min(gestureState.dx, 70);
          panX.setValue(clamped);
          if (clamped >= 50 && !replyTriggeredRef.current) {
            replyTriggeredRef.current = true;
            try {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            } catch {}
          }
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (disabled) return;
        if (gestureState.dx >= 50 || replyTriggeredRef.current) {
          onSwipeReply();
        }
        replyTriggeredRef.current = false;
        Animated.spring(panX, {
          toValue: 0,
          useNativeDriver: true,
          bounciness: 4,
        }).start();
      },
      onPanResponderTerminate: () => {
        replyTriggeredRef.current = false;
        Animated.spring(panX, {
          toValue: 0,
          useNativeDriver: true,
        }).start();
      },
    });
  }, [disabled, onSwipeReply, panX]);

  const replyIconOpacity = panX.interpolate({
    inputRange: [0, 25, 50],
    outputRange: [0, 0.4, 1],
    extrapolate: 'clamp',
  });

  const replyIconScale = panX.interpolate({
    inputRange: [0, 40, 55],
    outputRange: [0.6, 0.9, 1.15],
    extrapolate: 'clamp',
  });

  return (
    <View style={styles.swipeableContainer}>
      <Animated.View
        style={[
          styles.swipeReplyIconWrap,
          {
            opacity: replyIconOpacity,
            transform: [{ scale: replyIconScale }],
          },
        ]}
      >
        <View style={styles.swipeReplyCircle}>
          <Ionicons name="arrow-undo" size={16} color="#fff" />
        </View>
      </Animated.View>

      <Animated.View
        {...panResponder.panHandlers}
        style={{ transform: [{ translateX: panX }] }}
      >
        <TouchableOpacity
          activeOpacity={0.88}
          onLongPress={onLongPress}
          delayLongPress={260}
        >
          {children}
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
});

const MessageBubble = React.memo(function MessageBubble({
  isBroadcast,
  canViewBroadcastReceipts,
  item,
  mine,
  showSender,
  seenByOthers,
  playThroughEarpiece,
  onReactionPress,
  onReplySnippetPress,
  onImagePress,
  onDocumentPress,
  onRetry,
  onReport,
  onDelete,
}: {
  isBroadcast?: boolean;
  canViewBroadcastReceipts?: boolean;
  item: MessageItem;
  mine: boolean;
  showSender: boolean;
  seenByOthers: boolean;
  playThroughEarpiece?: boolean;
  onReactionPress?: (emoji: string) => void;
  onReplySnippetPress?: (replyToId?: string) => void;
  onImagePress?: (imageUrl: string) => void;
  onDocumentPress?: (item: MessageItem) => void;
  onRetry?: () => void;
  onReport: () => void;
  onDelete?: () => void;
}) {
  // Aggregate reaction emojis and counts
  const reactionCounts = useMemo(() => {
    if (!item.reactions || typeof item.reactions !== 'object') return [];
    const counts: Record<string, number> = {};
    Object.values(item.reactions).forEach((emoji) => {
      if (typeof emoji === 'string') {
        counts[emoji] = (counts[emoji] || 0) + 1;
      }
    });
    return Object.entries(counts);
  }, [item.reactions]);

  const isUploading = item.status === 'uploading';
  const isFailed = item.failed || item.status === 'failed';

  const tickIcon = useMemo(() => {
    if (isFailed) return 'alert-circle';
    if (isUploading || item.localOnly || item.status === 'pending') return 'time-outline';
    if (seenByOthers || item.status === 'seen' || item.status === 'delivered') return 'checkmark-done';
    return 'checkmark';
  }, [isFailed, isUploading, item.localOnly, item.status, seenByOthers]);

  const isSeen = seenByOthers || item.status === 'seen';

  return (
    <View style={[styles.bubbleWrap, mine ? styles.mineWrap : styles.otherWrap]}>
      <View style={[styles.bubble, mine ? styles.mineBubble : styles.otherBubble, isFailed && styles.failedBubble]}>
        {showSender ? <Text style={styles.sender}>{item.sender_name || 'User'}</Text> : null}
        
        {/* Quoted reply snippet */}
        {item.reply_snippet ? (
          <TouchableOpacity
            style={[styles.bubbleReply, mine && styles.bubbleReplyMine]}
            onPress={() => onReplySnippetPress?.(item.reply_to)}
            activeOpacity={0.75}
          >
            <View style={[styles.bubbleReplyBar, mine && styles.bubbleReplyBarMine]} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.bubbleReplySender, mine && { color: '#fff' }]} numberOfLines={1}>
                {item.reply_to ? 'Replied Message' : 'Quoted Message'}
              </Text>
              <Text style={[styles.bubbleReplyText, mine && { color: 'rgba(255,255,255,0.9)' }]} numberOfLines={2}>
                {item.reply_snippet}
              </Text>
            </View>
          </TouchableOpacity>
        ) : null}

        {/* Text message */}
        {item.text ? (
          <Text style={[styles.msgText, mine && { color: '#fff' }, item.is_deleted && styles.deletedMsgText]}>
            {item.text}
          </Text>
        ) : null}

        {/* Image Attachment with WhatsApp-style aspect ratio & upload indicator */}
        {item.message_type === 'image' && item.media_url ? (
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => {
              if (!isUploading && item.media_url) {
                onImagePress?.(item.media_url);
              }
            }}
            style={styles.imageContainer}
          >
            <Image source={{ uri: item.media_url }} style={styles.msgImage} resizeMode="cover" />
            {isUploading && (
              <View style={styles.imageUploadingOverlay}>
                <ActivityIndicator size="small" color="#fff" />
                <Text style={styles.imageUploadingText}>Uploading...</Text>
              </View>
            )}
          </TouchableOpacity>
        ) : null}

                {/* Voice Note / Audio Player */}
        {item.message_type === 'audio' && item.media_url ? (
          <VoiceNotePlayer
            mediaUrl={item.media_url}
            durationSec={item.media_size}
            mine={mine}
            isUploading={isUploading}
            playThroughEarpiece={playThroughEarpiece}
          />
        ) : null}

        {/* Document Attachment Card */}
        {item.message_type === 'document' && item.media_url ? (
          <TouchableOpacity
            style={[styles.documentCard, mine && styles.documentCardMine]}
            activeOpacity={0.75}
            disabled={isUploading}
            onPress={() => onDocumentPress?.(item)}
            accessibilityLabel={`Open document ${item.media_name || 'Document'}`}
          >
            <View style={[styles.documentIconWrap, mine && styles.documentIconWrapMine]}>
              <Ionicons name="document-text" size={24} color={mine ? '#fff' : COLORS.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.documentName, mine && { color: '#fff' }]} numberOfLines={1}>
                {item.media_name || 'Document'}
              </Text>
              <Text style={[styles.documentSize, mine && { color: 'rgba(255,255,255,0.8)' }]}>
                {isUploading ? 'Uploading...' : (formatFileSize(item.media_size) || 'Tap to open attachment')}
              </Text>
            </View>
            {isUploading ? (
              <ActivityIndicator size="small" color={mine ? '#fff' : COLORS.primary} />
            ) : (
              <Ionicons name="download-outline" size={18} color={mine ? '#fff' : COLORS.textMuted} />
            )}
          </TouchableOpacity>
        ) : null}

        {/* Failed state with Retry CTA */}
        {isFailed && (
          <TouchableOpacity
            style={styles.retryRow}
            onPress={() => onRetry?.()}
            activeOpacity={0.7}
          >
            <Ionicons name="refresh-circle" size={16} color={mine ? '#FDE047' : '#B3261E'} />
            <Text style={[styles.retryText, mine && { color: '#FDE047' }]}>Failed. Tap to retry</Text>
          </TouchableOpacity>
        )}

        {/* Meta row: Time + Actions + Ticks */}
        <View style={styles.metaRow}>
          {isBroadcast && canViewBroadcastReceipts && (
            <View style={styles.broadcastReceiptTag}>
              <Ionicons name="eye-outline" size={12} color={mine ? 'rgba(255,255,255,0.9)' : COLORS.primary} />
              <Text style={[styles.broadcastReceiptText, mine && { color: 'rgba(255,255,255,0.9)' }]}>
                {`Seen by ${item.read_by?.length || 0}`}
              </Text>
            </View>
          )}
          <Text style={[styles.time, mine && { color: 'rgba(255,255,255,0.85)' }]}>{fmtTime(item)}</Text>
          {mine ? (
            <Ionicons
              name={tickIcon}
              size={13}
              color={isFailed ? '#F87171' : isSeen ? '#38BDF8' : 'rgba(255,255,255,0.85)'}
            />
          ) : null}
        </View>
      </View>

      {/* Reaction Pills beneath Bubble */}
      {reactionCounts.length > 0 && (
        <View style={[styles.reactionsRow, mine ? styles.reactionsRowMine : styles.reactionsRowOther]}>
          {reactionCounts.map(([emoji, count]) => (
            <TouchableOpacity
              key={emoji}
              style={styles.reactionPill}
              onPress={() => onReactionPress?.(emoji)}
              activeOpacity={0.7}
            >
              <Text style={styles.reactionEmoji}>{emoji}</Text>
              {count > 1 && <Text style={styles.reactionCount}>{count}</Text>}
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
});


function formatLastSeen(timestamp: any) {
  if (!timestamp) return 'Offline';
  const date = typeof timestamp === 'number'
    ? new Date(timestamp)
    : timestamp.toDate
    ? timestamp.toDate()
    : new Date((timestamp.seconds || 0) * 1000);
  if (isNaN(date.getTime()) || date.getTime() === 0) return 'Offline';
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  const minutes = Math.floor(diff / 60000);
  
  if (minutes < 2) return 'Just now';
  
  const isToday = date.getDate() === now.getDate() && date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
  if (isToday) {
    return 'Last seen today at ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday = date.getDate() === yesterday.getDate() && date.getMonth() === yesterday.getMonth() && date.getFullYear() === yesterday.getFullYear();
  if (isYesterday) {
    return 'Last seen yesterday at ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  
  return 'Last seen ' + date.toLocaleDateString();
}

function formatDateSeparator(date?: Date | null): string {
  if (!date) return '';
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

export default function ChatDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();

  const [chat, setChat] = useState<ChatMeta | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [lastCursor, setLastCursor] = useState<any>(null);
  const [isSendingText, setIsSendingText] = useState(false);
  const [sendError, setSendError] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [playThroughEarpiece, setPlayThroughEarpiece] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [reportTarget, setReportTarget] = useState<MessageItem | null>(null);
  const [replyTarget, setReplyTarget] = useState<MessageItem | null>(null);
  const [actionTarget, setActionTarget] = useState<MessageItem | null>(null);
  const [showAttachments, setShowAttachments] = useState(false);
  const [showChatOptions, setShowChatOptions] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [targetPresence, setTargetPresence] = useState<{ is_online: boolean; last_seen?: any } | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const recordingRef = useRef<Audio.Recording | null>(null);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [targetProfile, setTargetProfile] = useState<{ name: string; avatar: string; photo_url?: string; role?: string } | null>(null);
  const [chatNotFound, setChatNotFound] = useState(false);
  const [chatDocExists, setChatDocExists] = useState<boolean>(!id?.startsWith('direct_'));
  const chatDocExistsRef = useRef<boolean>(!id?.startsWith('direct_'));

  useEffect(() => {
    chatDocExistsRef.current = chatDocExists;
  }, [chatDocExists]);

  // Deterministic direct chat participant resolution
  const isDirectId = typeof id === 'string' && id.startsWith('direct_');
  const directTargetId = useMemo(() => {
    if (!isDirectId || !user?.uid || typeof id !== 'string') return undefined;
    const raw = id.startsWith('direct_') ? id.slice(7) : id;
    if (raw.startsWith(user.uid + '_')) {
      return raw.slice(user.uid.length + 1);
    }
    if (raw.endsWith('_' + user.uid)) {
      return raw.slice(0, -(user.uid.length + 1));
    }
    const parts = raw.split('_').filter(Boolean);
    if (parts.includes(user.uid)) {
      return parts.find((p) => p !== user.uid);
    }
    return parts.length === 2 ? (parts[0] === user.uid ? parts[1] : parts[0]) : undefined;
  }, [id, isDirectId, user?.uid]);

  const isDirectParticipant = useMemo(() => {
    if (!isDirectId || !user?.uid) return false;
    return !!directTargetId;
  }, [directTargetId, isDirectId, user?.uid]);

  const directParticipants = useMemo(() => {
    if (!user?.uid || !directTargetId) return [];
    return [user.uid, directTargetId].sort();
  }, [directTargetId, user?.uid]);

  const targetId = chat?.type === 'direct' ? chat?.participants.find((p) => p !== user?.uid) : directTargetId;
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listRef = useRef<FlatList<MessageItem>>(null);
  const chatUnsubRef = useRef<(() => void) | null>(null);
  const messagesUnsubRef = useRef<(() => void) | null>(null);
  const flushingRef = useRef(false);
  const onlineRef = useRef(true);
  const lastFlushAtRef = useRef(0);
  const lastSnapshotWasCacheRef = useRef(false);
  const lastAckedRef = useRef<string>('');
  const lastTopMsgIdRef = useRef<string>('');

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (recordingRef.current) {
        void recordingRef.current.stopAndUnloadAsync().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    if (feedback) {
      const t = setTimeout(() => setFeedback(null), 3000);
      return () => clearTimeout(t);
    }
  }, [feedback]);

  // Load target public profile (verify same madrasa campus)
  useEffect(() => {
    const otherId = targetId || directTargetId;
    if (!otherId) return;
    const expectedOrg = (profile?.organization_id || DEFAULT_ORGANIZATION_ID).trim();
    let active = true;
    getDoc(doc(db, 'public_profiles', otherId))
      .then((snap) => {
        if (!active) return;
        if (snap.exists()) {
          const data = snap.data();
          const targetOrg = (data.organization_id || DEFAULT_ORGANIZATION_ID).trim();
          if (targetOrg !== expectedOrg && !isFounderEmail(profile?.email || user?.email || '')) {
            setSendError('Messaging across different madrasas is not permitted.');
            setTargetProfile(null);
            return;
          }
          setTargetProfile({
            name: data.name || 'User',
            avatar: data.avatar || 'person',
            photo_url: data.photo_url || '',
            role: data.role || 'student',
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [directTargetId, targetId, profile?.organization_id, profile?.email, user?.email]);

  // Target Presence listener (Realtime Database WebSocket + Firestore fallback)
  useEffect(() => {
    const otherId = targetId || directTargetId;
    if (!otherId) return;

    // 1. RTDB instant WebSocket presence
    const unsubRtdb = subscribeToUserPresence(otherId, (status) => {
      setTargetPresence({
        is_online: status.state === 'online',
        last_seen: status.last_changed,
      });
    });

    // 2. Fallback to Firestore presence
    const unsubFirestore = onSnapshot(doc(db, 'presence', otherId), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        setTargetPresence((prev) => {
          if (prev?.is_online) return prev; // RTDB already says online
          return {
            is_online: !!data?.is_online,
            last_seen: data?.last_seen,
          };
        });
      }
    });

    return () => {
      unsubRtdb();
      unsubFirestore();
    };
  }, [directTargetId, targetId]);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setSendError('');
    setChatNotFound(false);
    chatUnsubRef.current?.();
    try {
      const unsub = onSnapshot(
        doc(db, 'chats', id),
        (snap) => {
          if (!snap.exists()) {
            setChatDocExists(false);
            if (isDirectParticipant && directTargetId && user?.uid) {
              const syntheticChat: ChatMeta = {
                id,
                type: 'direct',
                name: targetProfile?.name || 'Direct Chat',
                participants: directParticipants,
                participant_names: {
                  [user.uid]: profile?.name || 'You',
                  [directTargetId]: targetProfile?.name || 'User',
                },
                last_message: '',
                unread_counts: { [user.uid]: 0, [directTargetId]: 0 },
                pinned_by: [],
                hidden_by: [],
                archived_by: [],
                muted_by: [],
                blocked_pairs: [],
              };
              setChat(syntheticChat);
              setLoading(false);
              setChatNotFound(false);
            } else {
              setChat(null);
              setLoading(false);
              setChatNotFound(true);
            }
            return;
          }
          setChatDocExists(true);
          setChat(normalizeChatMeta(snap.id, snap.data()));
          setLoading(false);
          setChatNotFound(false);
        },
        (error) => {
          logFirestoreFailure({ collection: 'chats', operation: 'listen', query: `doc chats/${id}` }, error);
          console.log('[ChatDetail] chat listener ERROR', error);
          if (isDirectParticipant && directTargetId && user?.uid) {
            setChatDocExists(false);
            const syntheticChat: ChatMeta = {
              id,
              type: 'direct',
              name: targetProfile?.name || 'Direct Chat',
              participants: directParticipants,
              participant_names: {
                [user.uid]: profile?.name || 'You',
                [directTargetId]: targetProfile?.name || 'User',
              },
              last_message: '',
              unread_counts: {},
              pinned_by: [],
              hidden_by: [],
              archived_by: [],
              muted_by: [],
              blocked_pairs: [],
            };
            setChat(syntheticChat);
            setLoading(false);
            setChatNotFound(false);
          } else {
            setChat(null);
            setLoading(false);
            setSendError('Could not load chat. Please try again.');
          }
        },
      );
      chatUnsubRef.current = unsub;
    } catch (error) {
      logFirestoreFailure({ collection: 'chats', operation: 'listen', query: `doc chats/${id} setup` }, error);
      console.log('[ChatDetail] chat listener setup ERROR', error);
      setChat(null);
      setLoading(false);
      setSendError('Could not load chat. Please try again.');
    }
    return () => {
      chatUnsubRef.current?.();
      chatUnsubRef.current = null;
    };
  }, [directParticipants, directTargetId, id, isDirectParticipant, profile?.name, targetProfile?.name, user?.uid]);

  useEffect(() => {
    if (!id) return;
    if (isDirectId && !chatDocExists) {
      setLastCursor(null);
      setHasMore(false);
      return;
    }
    setLastCursor(null);
    setHasMore(true);

    const initialQ = query(
      collection(db, 'messages'),
      where('chat_id', '==', id),
      orderBy('created_at', 'desc'),
      limit(PAGE_SIZE),
    );

    messagesUnsubRef.current?.();
    try {
      const unsub = onSnapshot(
        initialQ,
        async (snap) => {
          const latest = snap.docs.map((d) => normalizeMessage(d.id, d.data()));
          setMessages((prev) => dedupeMessages(mergeServerAndLocal(latest, prev)) as MessageItem[]);
          setLastCursor(snap.docs.length ? snap.docs[snap.docs.length - 1] : null);
          setHasMore(snap.docs.length === PAGE_SIZE);

          if (user?.uid) {
            const unread = latest.filter((m) => m.sender_id !== user.uid && !m.read_by?.includes(user.uid));
            if (unread.length > 0) {
              const newest = unread[0].id;
              if (lastAckedRef.current !== newest) {
                lastAckedRef.current = newest;
                const batchIds = unread.slice(0, 20).map((m) => m.id);
                await Promise.all(batchIds.map(async (mid) => {
                  await updateDoc(doc(db, 'messages', mid), { read_by: arrayUnion(user.uid), status: 'seen', seen_at: serverTimestamp() }).catch(() => {});
                }));
                void markRealtimeMessagesSeen(id, batchIds, user.uid);
                logChatMetric({ name: 'delivery_seen_written', chat_id: id, value: batchIds.length, ts: Date.now() });
              }
            }
          }
          if (lastSnapshotWasCacheRef.current && !snap.metadata.fromCache) {
            void refreshMessages();
          }
          lastSnapshotWasCacheRef.current = snap.metadata.fromCache;
        },
        (error) => {
          logFirestoreFailure({ collection: 'messages', operation: 'listen', query: `where chat_id == ${id} orderBy created_at desc limit ${PAGE_SIZE}` }, error);
          console.log('[ChatDetail] messages listener ERROR', error);
          if (!isDirectParticipant) {
            setSendError('Could not load messages. Please try again.');
          }
        },
      );
      messagesUnsubRef.current = unsub;
    } catch (error) {
      logFirestoreFailure({ collection: 'messages', operation: 'listen', query: `where chat_id == ${id} orderBy created_at desc limit ${PAGE_SIZE} setup` }, error);
      console.log('[ChatDetail] messages listener setup ERROR', error);
      if (!isDirectParticipant) {
        setSendError('Could not load messages. Please try again.');
      }
    }

    return () => {
      messagesUnsubRef.current?.();
      messagesUnsubRef.current = null;
    };
  }, [chatDocExists, id, isDirectId, isDirectParticipant, user?.uid]);

  // Realtime Database messages listener (<50ms WebSocket delivery) with on-demand RTDB ACL sync
  useEffect(() => {
    if (!id) return;
    if (chatDocExists && functions) {
      void httpsCallable(functions, 'syncMyChatRtdbAccess')({ chatId: id }).catch(() => {});
    }
    const unsub = subscribeToRealtimeMessages(id, (rtdbMsgs) => {
      if (rtdbMsgs && rtdbMsgs.length > 0) {
        const normalized = rtdbMsgs.map((m) => normalizeMessage(m.id || m.client_id, m));
        setMessages((prev) => dedupeMessages(mergeServerAndLocal(normalized, prev)) as MessageItem[]);
      }
    });
    return () => unsub();
  }, [id, chatDocExists]);

  const loadMore = async () => {
    if (!id || !lastCursor || !hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const olderQ = query(
        collection(db, 'messages'),
        where('chat_id', '==', id),
        orderBy('created_at', 'desc'),
        startAfter(lastCursor),
        limit(PAGE_SIZE),
      );
      const snap = await getDocs(olderQ);
      const older = snap.docs.map((d) => normalizeMessage(d.id, d.data()));
      setMessages((prev) => {
        const existing = new Set(prev.map((m) => m.id));
        const uniqueOlder = older.filter((m) => !existing.has(m.id));
        return [...prev, ...uniqueOlder];
      });
      setLastCursor(snap.docs.length ? snap.docs[snap.docs.length - 1] : lastCursor);
      setHasMore(snap.docs.length === PAGE_SIZE);

      if (user?.uid) {
        const firstUnread = older.find((m) => m.sender_id !== user.uid && !m.read_by?.includes(user.uid));
        if (firstUnread) {
          updateDoc(doc(db, 'messages', firstUnread.id), { read_by: arrayUnion(user.uid) }).catch(() => {});
        }
      }
    } catch (error) {
      logFirestoreFailure({ collection: 'messages', operation: 'get', query: `where chat_id == ${id} orderBy created_at desc startAfter cursor limit ${PAGE_SIZE}` }, error);
      console.log('[ChatDetail] loadMore ERROR', error);
      setSendError('Could not load older messages. Please try again.');
    } finally {
      setLoadingMore(false);
    }
  };

  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin' || isFounderEmail(profile?.email || '');
  const isTeacher = profile?.role === 'teacher' || profile?.role === 'assistant_teacher';
  const chatParticipants = useMemo(() => {
    if (Array.isArray(chat?.participants) && chat.participants.length > 0) {
      return chat.participants.filter((uid) => typeof uid === 'string');
    }
    if (isDirectParticipant) return directParticipants;
    return [];
  }, [chat?.participants, directParticipants, isDirectParticipant]);

  const canAccess = useMemo(() => {
    if (!user?.uid) return false;
    if (isDirectParticipant) return true;
    if (!chat) return false;
    return chat.type === 'broadcast' || chatParticipants.includes(user.uid);
  }, [chat, chatParticipants, isDirectParticipant, user?.uid]);

  const isComposerBlocked = useMemo(() => {
    if (!user?.uid) return true;
    if (chat?.type === 'broadcast') return !isAdmin;
    const other = directTargetId || (chat?.type === 'direct' ? chat?.participants?.find((p) => p !== user.uid) : '');
    if (other && ((chat?.blocked_pairs || []).includes(`${user.uid}:${other}`) || (chat?.blocked_pairs || []).includes(`${other}:${user.uid}`))) {
      return true;
    }
    return false;
  }, [chat?.blocked_pairs, chat?.participants, chat?.type, directTargetId, isAdmin, user?.uid]);

  const canSendMessages = !isComposerBlocked;
  const canSend = text.trim().length > 0 && canSendMessages;

  // Realtime Database Typing Listener (Instant sub-100ms updates, 0 Firestore costs)
  const [realtimeTypingNames, setRealtimeTypingNames] = useState<string[]>([]);

  useEffect(() => {
    if (!id || !user?.uid) return;
    const unsub = subscribeToRealtimeTyping(id, user.uid, (names) => {
      setRealtimeTypingNames(names);
    });
    return () => unsub();
  }, [id, user?.uid]);

  const typingUserNames = useMemo(() => {
    if (realtimeTypingNames.length > 0) return realtimeTypingNames;
    if (!chat?.typing || !user?.uid) return [];
    const now = Date.now();
    const names: string[] = [];
    Object.entries(chat.typing).forEach(([uid, val]) => {
      const typingVal = val as any;
      const lastMs = typingVal?.updated_at?.toDate ? typingVal.updated_at.toDate().getTime() : 0;
      if (uid !== user.uid && typingVal?.is_typing === true && now - lastMs < 10000) {
        const name = chat.participant_names?.[uid] || (uid === directTargetId ? targetProfile?.name : undefined) || 'Someone';
        names.push(name);
      }
    });
    return names;
  }, [chat?.participant_names, chat?.typing, directTargetId, realtimeTypingNames, targetProfile?.name, user?.uid]);

  const othersTyping = typingUserNames.length > 0;

  const typingStatusText = useMemo(() => {
    if (typingUserNames.length === 0) return '';
    if (typingUserNames.length === 1) {
      return `${typingUserNames[0]} is typing... (لکھ رہے ہیں...)`;
    }
    if (typingUserNames.length === 2) {
      return `${typingUserNames[0]} and ${typingUserNames[1]} are typing...`;
    }
    return `${typingUserNames.length} people are typing...`;
  }, [typingUserNames]);

  const setTyping = useCallback((isTyping: boolean) => {
    if (!id || !user?.uid || !canSendMessages) return;
    // Broadcast instantly to Realtime Database with 0 Firestore document cost
    void setRealtimeTyping(id, user.uid, profile?.name || user.displayName || user.email || 'User', isTyping);
  }, [canSendMessages, id, profile?.name, user?.displayName, user?.email, user?.uid]);

  const onType = useCallback((value: string) => {
    setText(value);
    setTyping(!!value.trim());
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => setTyping(false), 2000);
  }, [setTyping]);

  const ensureParentChatDoc = useCallback(async () => {
    if (!id || !user?.uid) return;
    if (chatDocExistsRef.current) return;
    try {
      const chatDocRef = doc(db, 'chats', id);
      const chatDocSnap = await getDoc(chatDocRef).catch(() => null);
      if (!chatDocSnap || !chatDocSnap.exists()) {
        const participants = chatParticipants.length > 0 ? chatParticipants : (directParticipants.length > 0 ? directParticipants : [user.uid]);
        const participant_names: Record<string, string> = {
          [user.uid]: profile?.name || user.email || 'You',
        };
        if (directTargetId) {
          participant_names[directTargetId] = targetProfile?.name || 'User';
        }
        const resolvedChatOrg = chat?.organization_id || profile?.organization_id || DEFAULT_ORGANIZATION_ID;
        await setDoc(chatDocRef, {
          type: chat?.type || (isDirectId ? 'direct' : 'group'),
          organization_id: resolvedChatOrg,
          name: chat?.name || '',
          participants,
          participant_names,
          last_message: '',
          last_sender_id: user.uid,
          created_by: user.uid,
          created_at: serverTimestamp(),
          updated_at: serverTimestamp(),
          typing: {},
          unread_counts: { [user.uid]: 0, ...(directTargetId ? { [directTargetId]: 0 } : {}) },
          pinned_by: [],
          hidden_by: [],
          archived_by: [],
          muted_by: [],
          blocked_pairs: [],
        }, { merge: true });
        chatDocExistsRef.current = true;
        setChatDocExists(true);
      } else {
        chatDocExistsRef.current = true;
        setChatDocExists(true);
      }
    } catch (e: any) {
      console.warn('[ensureParentChatDoc] non-fatal Firestore write skipped:', e?.code || e?.message || e);
    }
  }, [chat?.name, chat?.organization_id, chat?.type, chatParticipants, directParticipants, directTargetId, id, isDirectId, profile?.name, profile?.organization_id, targetProfile?.name, user?.email, user?.uid]);

  const send = useCallback(async () => {
    if (!id || !user?.uid) return;
    const msg = text.trim();
    if (!msg) return;
    if (chat?.type === 'broadcast' && !isAdmin) {
      setSendError('Only administrators can send messages in broadcast channels.');
      return;
    }

    const clientId = `${user.uid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const msgId = `${id}_${clientId}`;
    const optimisticMessage: MessageItem = {
      id: msgId,
      text: msg,
      sender_id: user.uid,
      sender_name: profile?.name || user.email || 'User',
      created_at: { toDate: () => new Date() },
      read_by: [user.uid],
      client_id: clientId,
      localOnly: true,
      status: 'pending',
      ...(replyTarget ? { reply_to: replyTarget.id, reply_snippet: replyTarget.text } : {}),
    };

    // 1. Instant UI update (<15ms): immediate optimistic bubble
    setMessages((prev) => [optimisticMessage, ...prev]);
    // 2. Immediate composer clear (<15ms)
    setText('');
    const curReply = replyTarget;
    setReplyTarget(null);
    setSendError('');
    // 3. Keep composer active and unlock immediately for next message (<15ms)
    setIsSendingText(false);

    // 4. Background write pipeline (non-blocking)
    void (async () => {
      try {
        const resolvedOrgId = chat?.organization_id || profile?.organization_id || DEFAULT_ORGANIZATION_ID;
        const outboxItem: QueueItem = {
          id: msgId,
          chat_id: id,
          organization_id: resolvedOrgId,
          created_at_ms: Date.now(),
          status: 'pending',
          retry_count: 0,
          next_retry_at_ms: Date.now(),
          message_type: 'text',
          text: msg,
          sender_id: user.uid,
          sender_name: profile?.name || user.email || 'User',
          read_by: [user.uid],
          ...(curReply ? { reply_to: curReply.id, reply_snippet: curReply.text || curReply.media_name || '' } : {}),
          push_dedupe_id: `chat:${id}:${clientId}`,
        };
        await enqueue(id, outboxItem).catch(() => {});

        // Instant Realtime Database delivery (<50ms WebSocket delivery)
        await sendRealtimeMessage({
          id: msgId,
          client_id: clientId,
          chat_id: id,
          sender_id: user.uid,
          sender_name: profile?.name || user.email || 'User',
          text: msg,
          message_type: 'text',
          reply_to: curReply?.id,
          reply_snippet: curReply?.text,
          status: 'sent',
          created_at: Date.now(),
        });

        setMessages((prev) =>
          prev.map((m) =>
            m.client_id === clientId || m.id === msgId
              ? { ...m, status: 'sent', localOnly: false, failed: false }
              : m
          )
        );

        // Background archival to Firestore; only complete outbox item once archived
        void (async () => {
          try {
            await ensureParentChatDoc();
            await withTimeout(
              setDoc(doc(db, 'messages', msgId), {
                chat_id: id,
                organization_id: resolvedOrgId,
                text: msg,
                sender_id: user.uid,
                sender_name: profile?.name || user.email || 'User',
                created_at: serverTimestamp(),
                read_by: [user.uid],
                client_id: clientId,
                deleted_for: [],
                deleted_for_everyone: false,
                is_deleted: false,
                message_type: 'text',
                media_url: '',
                media_name: '',
                media_size: 0,
                status: 'sent',
                reactions: {},
                ...(curReply ? { reply_to: curReply.id, reply_snippet: curReply.text } : {}),
              }),
              10000,
              'Archiving message timed out'
            );

            // Update parent chat metadata and unread counts
            const chatDocRef = doc(db, 'chats', id);
            const participants = chatParticipants.length > 0 ? chatParticipants : (directParticipants.length > 0 ? directParticipants : [user.uid]);
            const unreadUpdates: Record<string, any> = { [`unread_counts.${user.uid}`]: 0 };
            participants.forEach((uid) => {
              if (uid !== user.uid) unreadUpdates[`unread_counts.${uid}`] = increment(1);
            });

            await updateDoc(chatDocRef, {
              last_message: msg,
              last_sender_id: user.uid,
              updated_at: serverTimestamp(),
              ...(chat?.type !== 'broadcast' ? { hidden_by: arrayRemove(user.uid) } : {}),
              [`typing.${user.uid}`]: { is_typing: false, updated_at: serverTimestamp() },
              ...unreadUpdates,
            });
            await completeItem(id, outboxItem.id).catch(() => {});
          } catch (archiveErr) {
            console.warn('[Chat] Firestore archival deferred to outbox retry:', archiveErr);
            await patchItem(id, outboxItem.id, { status: 'retrying', next_retry_at_ms: Date.now() + 2500 }).catch(() => {});
          }
        })();

        // Fire-and-forget notification dispatch
        const participants = chatParticipants.length > 0 ? chatParticipants : (directParticipants.length > 0 ? directParticipants : [user.uid]);
        const recipientIds = participants.filter((uid) => uid !== user.uid);
        if (recipientIds.length > 0) {
          const pushDedupeId = `chat:${id}:${clientId}`;
          void dispatchNotification({
            channel: 'chat',
            event: 'chat_message',
            title: profile?.name || 'New message',
            body: msg,
            recipientIds,
            organization_id: chat?.organization_id || profile?.organization_id || DEFAULT_ORGANIZATION_ID,
            data: { chat_id: id },
            dedupeId: pushDedupeId,
          }).catch(() => {});
        }
      } catch (error: any) {
        logFirestoreFailure({ collection: 'messages', operation: 'set', query: `doc messages/${msgId} send text` }, error);
        // Only mark THIS individual message as failed — never remove bubble, never block future messages
        setMessages((prev) => prev.map((m) => (m.client_id === clientId || m.id === msgId ? { ...m, failed: true, status: 'failed', localOnly: true } : m)));
        const detail = error instanceof Error ? error.message : (error?.code || error?.message || String(error));
        setSendError(detail);
      }
    })();
  }, [chat?.organization_id, chat?.type, chatParticipants, directParticipants, ensureParentChatDoc, id, isAdmin, profile?.name, profile?.organization_id, replyTarget, text, user?.email, user?.uid]);

  const uploadAndSendMessage = async (
    localUri: string,
    type: 'image' | 'document' | 'audio',
    fileName: string,
    fileSize: number,
    mimeType?: string,
  ) => {
    if (!id || !user?.uid) return;
    if (fileSize > 20 * 1024 * 1024) {
      setSendError('File is too large. Maximum size is 20 MB.');
      return;
    }

    const clientId = `${user.uid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const optimisticMediaMessage: MessageItem = {
      id: `${id}_${clientId}`,
      text: '',
      sender_id: user.uid,
      sender_name: profile?.name || user.email || 'User',
      created_at: { toDate: () => new Date() },
      read_by: [user.uid],
      client_id: clientId,
      localOnly: true,
      message_type: type,
      media_url: localUri,
      media_name: fileName,
      media_size: fileSize,
      status: 'uploading',
      ...(replyTarget ? { reply_to: replyTarget.id, reply_snippet: replyTarget.text || replyTarget.media_name } : {}),
    };

    // Instant local preview in message list
    setMessages((prev) => [optimisticMediaMessage, ...prev]);
    const curReply = replyTarget;
    setReplyTarget(null);
    setSendError('');
    setUploadingMedia(true);

    // Background upload pipeline (independent of text input)
    (async () => {
      try {
        // 1. MUST ensure parent chat doc exists BEFORE Storage upload to satisfy Storage rules!
        await ensureParentChatDoc();

        // 2. Fetch blob & prepare storage path
        const resp = await fetch(localUri);
        const blob = await resp.blob();
        const cleanName = fileName.replace(/[^A-Za-z0-9._-]/g, '_').slice(-60);
        const storagePath = `chat_media/${id}/${user.uid}/${Date.now()}_${cleanName}`;
        const storageRefObj = storageRef(getStorage(), storagePath);
        const resolvedContentType = mimeType || (type === 'image' ? 'image/jpeg' : 'application/pdf');

        // 3. Upload to Storage with timeout protection (45s upload, 15s downloadUrl)
        await withTimeout(
          uploadBytes(storageRefObj, blob, { contentType: resolvedContentType }),
          45000,
          'Chat media upload timed out. Please check your network connection.'
        );
        const downloadUrl = await withTimeout(
          getDownloadURL(storageRefObj),
          15000,
          'Failed to retrieve chat media URL.'
        );

        // 4. Outbox enqueue & Firestore message write
        const resolvedOrgId = chat?.organization_id || profile?.organization_id || DEFAULT_ORGANIZATION_ID;
        const outboxItem: QueueItem = {
          id: `${id}_${clientId}`,
          chat_id: id,
          organization_id: resolvedOrgId,
          created_at_ms: Date.now(),
          status: 'pending',
          retry_count: 0,
          next_retry_at_ms: Date.now(),
          message_type: type,
          media_url: downloadUrl,
          media_name: fileName,
          media_size: fileSize,
          mime_type: resolvedContentType,
          text: '',
          sender_id: user.uid,
          sender_name: profile?.name || user.email || 'User',
          read_by: [user.uid],
          ...(curReply ? { reply_to: curReply.id, reply_snippet: curReply.text || curReply.media_name || '' } : {}),
          push_dedupe_id: `chat:${id}:${clientId}`,
        };
        await enqueue(id, outboxItem);

        // 4. Instant Realtime Database broadcast (<50ms WebSocket delivery)
        await sendRealtimeMessage({
          id: `${id}_${clientId}`,
          client_id: clientId,
          chat_id: id,
          sender_id: user.uid,
          sender_name: profile?.name || user.email || 'User',
          text: '',
          message_type: type,
          media_url: downloadUrl,
          media_name: fileName,
          media_size: fileSize,
          reply_to: curReply?.id,
          reply_snippet: curReply?.text || curReply?.media_name,
          status: 'sent',
          created_at: Date.now(),
        });

        // 5. Update local message to sent immediately
        setMessages((prev) =>
          prev.map((m) =>
            m.client_id === clientId || m.id === `${id}_${clientId}`
              ? { ...m, media_url: downloadUrl, status: 'sent', localOnly: false, failed: false }
              : m
          )
        );

        // 6. Firestore archival in background; mark outbox completed only on success
        void (async () => {
          try {
            await setDoc(doc(db, 'messages', `${id}_${clientId}`), {
              chat_id: id,
              organization_id: resolvedOrgId,
              text: '',
              sender_id: user.uid,
              sender_name: profile?.name || user.email || 'User',
              created_at: serverTimestamp(),
              read_by: [user.uid],
              client_id: clientId,
              deleted_for: [],
              deleted_for_everyone: false,
              is_deleted: false,
              message_type: type,
              media_url: downloadUrl,
              media_name: fileName,
              media_size: fileSize,
              mime_type: resolvedContentType,
              status: 'sent',
              reactions: {},
              ...(curReply ? { reply_to: curReply.id, reply_snippet: curReply.text || curReply.media_name || '' } : {}),
            });

            const chatDocRef = doc(db, 'chats', id);
            const participants = chatParticipants.length > 0 ? chatParticipants : (directParticipants.length > 0 ? directParticipants : [user.uid]);
            const unreadUpdates: Record<string, any> = { [`unread_counts.${user.uid}`]: 0 };
            participants.forEach((uid) => {
              if (uid !== user.uid) unreadUpdates[`unread_counts.${uid}`] = increment(1);
            });

            await updateDoc(chatDocRef, {
              last_message: type === 'image' ? '📷 Photo' : type === 'audio' ? '🎤 Voice Note' : `📄 ${fileName}`,
              last_sender_id: user.uid,
              updated_at: serverTimestamp(),
              ...(chat?.type !== 'broadcast' ? { hidden_by: arrayRemove(user.uid) } : {}),
              ...unreadUpdates,
            });
            await completeItem(id, outboxItem.id).catch(() => {});
          } catch (archiveErr) {
            console.warn('[Chat] Firestore media archival deferred to outbox retry:', archiveErr);
            await patchItem(id, outboxItem.id, { status: 'retrying', next_retry_at_ms: Date.now() + 2500 }).catch(() => {});
          }
        })();
      } catch (err: unknown) {
        logFirestoreFailure({ collection: 'messages', operation: 'set', query: `upload ${type} chat media` }, err);
        setMessages((prev) => prev.map((m) => (m.client_id === clientId ? { ...m, failed: true, status: 'failed', localOnly: true } : m)));
        setSendError(type === 'image' ? "Photo couldn't be uploaded. Check your connection and retry." : "Document couldn't be uploaded. Tap to retry.");
      } finally {
        setUploadingMedia(false);
      }
    })();
  };

  const retryMessage = useCallback(async (msgItem: MessageItem) => {
    if (!id || !user?.uid) return;
    if (msgItem.message_type === 'image' || msgItem.message_type === 'document' || msgItem.message_type === 'audio') {
      if (msgItem.media_url) {
        await uploadAndSendMessage(msgItem.media_url, msgItem.message_type, msgItem.media_name || 'file', msgItem.media_size || 0);
      }
    } else if (msgItem.text) {
      setSendError('');
      setText(msgItem.text);
      setMessages((prev) => prev.filter((m) => m.id !== msgItem.id));
    }
  }, [id, uploadAndSendMessage, user?.uid]);

  const pickImage = async () => {
    setShowAttachments(false);
    if (!id || !user?.uid || !canSendMessages) return;
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission needed', 'Allow photos access to share images.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.85,
        allowsEditing: false,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) return;
      const asset = result.assets[0];

      // Optimize image dimensions & compression before upload
      let uploadUri = asset.uri;
      try {
        const manipResult = await ImageManipulator.manipulateAsync(
          asset.uri,
          [{ resize: { width: 1600 } }],
          { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG }
        );
        uploadUri = manipResult.uri;
      } catch {
        uploadUri = asset.uri;
      }

      await uploadAndSendMessage(uploadUri, 'image', asset.fileName || 'image.jpg', asset.fileSize || 0, 'image/jpeg');
    } catch {
      setSendError('Could not attach photo.');
    }
  };

    // Voice Note Recording Logic (6.1)
    const startVoiceRecording = async () => {
      if (!id || !user?.uid || !canSendMessages) return;
      try {
        const { status } = await Audio.requestPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert('Microphone Permission Needed', 'Please allow microphone access to record voice notes.');
          return;
        }

        await Audio.setAudioModeAsync({
          allowsRecordingIOS: true,
          playsInSilentModeIOS: true,
        });

        const { recording } = await Audio.Recording.createAsync(
          Audio.RecordingOptionsPresets.HIGH_QUALITY
        );
        recordingRef.current = recording;
        setIsRecording(true);
        setRecordingDuration(0);

        const startTime = Date.now();
        if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = setInterval(() => {
          const elapsedSec = Math.floor((Date.now() - startTime) / 1000);
          setRecordingDuration(elapsedSec);
          // 30 seconds max limit
          if (elapsedSec >= 30) {
            void stopAndSendVoiceRecording();
          }
        }, 500);
      } catch (err) {
        console.warn('[ChatDetail] Error starting voice note recording:', err);
        Alert.alert('Recording Error', 'Could not access device microphone.');
        setIsRecording(false);
      }
    };

    const stopAndSendVoiceRecording = async () => {
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }

      const rec = recordingRef.current;
      recordingRef.current = null;
      const durationSec = recordingDuration;
      setIsRecording(false);
      setRecordingDuration(0);

      if (!rec) return;

      try {
        await rec.stopAndUnloadAsync();
        const uri = rec.getURI();
        if (!uri) return;

        if (durationSec < 1) {
          Alert.alert('Recording too short', 'Please record for at least 1 second.');
          return;
        }

        const fileName = `voice_note_${Date.now()}.m4a`;
        await uploadAndSendMessage(uri, 'audio', fileName, durationSec, 'audio/m4a');
      } catch (err) {
        console.warn('[ChatDetail] Error stopping voice recording:', err);
        setSendError('Failed to send voice note.');
      } finally {
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: false,
          playsInSilentModeIOS: true,
        }).catch(() => {});
      }
    };

    const cancelVoiceRecording = async () => {
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      const rec = recordingRef.current;
      recordingRef.current = null;
      setIsRecording(false);
      setRecordingDuration(0);

      if (!rec) return;
      try {
        await rec.stopAndUnloadAsync();
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: false,
        });
      } catch {}
    };

    const pickAudio = async () => {
    setShowAttachments(false);
    if (!id || !user?.uid || !canSendMessages) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['audio/*'],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) return;
      const asset = result.assets[0];
      await uploadAndSendMessage(asset.uri, 'audio', asset.name || 'voice_note.m4a', asset.size || 0, asset.mimeType || 'audio/m4a');
    } catch {
      setSendError('Could not attach voice note / audio.');
    }
  };

  const pickDocument = async () => {
    setShowAttachments(false);
    if (!id || !user?.uid || !canSendMessages) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain'],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) return;
      const asset = result.assets[0];
      await uploadAndSendMessage(asset.uri, 'document', asset.name, asset.size || 0, asset.mimeType);
    } catch {
      setSendError('Could not attach document.');
    }
  };

  const flushOutbox = useCallback(async () => {
    if (!id || !user?.uid || flushingRef.current || !onlineRef.current) return;
    const now = Date.now();
    if (now - lastFlushAtRef.current < 1500) return;
    lastFlushAtRef.current = now;
    const started = Date.now();
    flushingRef.current = true;
    try {
      const ready = await lockReadyItems(id, Date.now());
      logChatMetric({ name: 'queue_size', chat_id: id, value: ready.length, ts: Date.now() });
      logChatMetric({ name: 'flush_started', chat_id: id, value: ready.length, ts: Date.now() });
      for (const item of ready) {
        try {
          await ensureParentChatDoc();
          const resolvedOrgId = item.organization_id || chat?.organization_id || profile?.organization_id || DEFAULT_ORGANIZATION_ID;
          await setDoc(doc(db, 'messages', item.id), {
            chat_id: id,
            organization_id: resolvedOrgId,
            text: item.text,
            sender_id: item.sender_id,
            sender_name: item.sender_name,
            created_at: serverTimestamp(),
            read_by: item.read_by,
            client_id: item.id.replace(`${id}_`, ''),
            deleted_for: [],
            deleted_for_everyone: false,
            is_deleted: false,
            message_type: item.message_type,
            media_url: item.media_url || '',
            media_name: item.media_name || '',
            media_size: item.media_size || 0,
            ...(item.mime_type ? { mime_type: item.mime_type } : {}),
            ...(item.reply_to ? { reply_to: item.reply_to, reply_snippet: item.reply_snippet || '' } : {}),
            reactions: {},
            status: 'sent',
            sent_at: serverTimestamp(),
            retry_count: item.retry_count,
            failed_reason: '',
            push_dedupe_id: item.push_dedupe_id,
          }, { merge: true });

          const participants = chatParticipants.length > 0 ? chatParticipants : (directParticipants.length > 0 ? directParticipants : [user.uid]);
          const unreadUpdates: Record<string, any> = { [`unread_counts.${user.uid}`]: 0 };
          participants.forEach((uid) => {
            if (uid !== user.uid) unreadUpdates[`unread_counts.${uid}`] = increment(1);
          });
          const lastSummary = item.message_type === 'image'
            ? '📷 Photo'
            : item.message_type === 'audio'
            ? '🎤 Voice Note'
            : item.message_type === 'document'
            ? `📄 ${item.media_name || 'Document'}`
            : item.text;
          await updateDoc(doc(db, 'chats', id), {
            last_message: lastSummary,
            last_sender_id: user.uid,
            updated_at: serverTimestamp(),
            ...(chat?.type !== 'broadcast' ? { hidden_by: arrayRemove(user.uid) } : {}),
            ...unreadUpdates,
          }).catch(() => {});

          await completeItem(id, item.id);
        } catch (e: any) {
          const retryCount = (item.retry_count || 0) + 1;
          const terminal = retryCount >= 5;
          if (item.message_type !== 'text') {
            logChatMetric({ name: 'upload_failed', chat_id: id, ts: Date.now(), meta: { type: item.message_type, retry_count: retryCount } });
          }
          if (terminal) {
            logChatMetric({ name: 'retry_exhausted', chat_id: id, ts: Date.now(), meta: { message_id: item.id, retry_count: retryCount } });
          }
          await patchItem(id, item.id, {
            retry_count: retryCount,
            status: terminal ? 'failed' : 'retrying',
            failed_reason: e?.message || 'flush_failed',
            next_retry_at_ms: Date.now() + (terminal ? 0 : nextBackoffMs(retryCount)),
            locked_until_ms: 0,
          });
        }
      }
      logChatMetric({ name: 'flush_finished', chat_id: id, duration_ms: Date.now() - started, ts: Date.now() });
    } catch (error: any) {
      logChatMetric({ name: 'flush_error', chat_id: id, ts: Date.now(), meta: { message: error?.message || 'unknown' } });
    } finally {
      flushingRef.current = false;
    }
  }, [chat?.organization_id, chat?.type, chatParticipants, directParticipants, ensureParentChatDoc, id, profile?.organization_id, user?.uid]);

  useEffect(() => {
    if (!id) return;
    let netTimer: ReturnType<typeof setInterval> | null = null;
    const timer = setInterval(() => { void flushOutbox(); }, 4000);
    const hydrateNet = async () => {
      try {
        const state = await Network.getNetworkStateAsync();
        const nextOnline = !!state.isConnected && state.isInternetReachable !== false;
        const wasOnline = onlineRef.current;
        onlineRef.current = nextOnline;
        if (!wasOnline && nextOnline) void flushOutbox();
      } catch {
        onlineRef.current = true;
      }
    };
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void hydrateNet();
        void flushOutbox();
      }
    });
    netTimer = setInterval(() => { void hydrateNet(); }, 5000);
    void hydrateNet();
    void flushOutbox();
    return () => {
      clearInterval(timer);
      if (netTimer) clearInterval(netTimer);
      sub.remove();
    };
  }, [flushOutbox, id]);

  const refreshMessages = useCallback(async () => {
    if (!id || manualRefreshing) return;
    
    setManualRefreshing(true);
    try {
      const [chatSnap, messageSnap] = await Promise.all([
        getDoc(doc(db, 'chats', id)),
        getDocs(query(
          collection(db, 'messages'),
          where('chat_id', '==', id),
          orderBy('created_at', 'desc'),
          limit(PAGE_SIZE),
        )),
      ]);
      if (chatSnap.exists()) {
        setChat(normalizeChatMeta(chatSnap.id, chatSnap.data()));
      }
      const latest = messageSnap.docs.map((d) => normalizeMessage(d.id, d.data()));
      setMessages((prev) => {
        const confirmedClientIds = new Set(latest.map((m) => m.client_id).filter(Boolean));
        const pending = prev.filter((m) => m.localOnly && !confirmedClientIds.has(m.client_id));
        return [...latest, ...pending].sort((a, b) => toMillis(b) - toMillis(a));
      });
      setLastCursor(messageSnap.docs.length ? messageSnap.docs[messageSnap.docs.length - 1] : null);
      setHasMore(messageSnap.docs.length === PAGE_SIZE);
    } catch (error: unknown) {
      logFirestoreFailure({ collection: 'chats/messages', operation: 'get', query: `doc chats/${id} + messages where chat_id == ${id}` }, error);
      setSendError('Could not refresh chat. Please try again.');
    } finally {
      setManualRefreshing(false);
    }
  }, [id, manualRefreshing]);

  const deleteForMe = useCallback(async (message: MessageItem) => {
    if (!user?.uid) return;
    setMessages((prev) => prev.map((m) => (m.id === message.id ? { ...m, deleted_for: Array.from(new Set([...(m.deleted_for || []), user.uid])) } : m)));
    if (message.localOnly) {
      setMessages((prev) => prev.filter((m) => m.id !== message.id));
      return;
    }
    try {
      await Promise.all([
        withTimeout(
          updateDoc(doc(db, 'messages', message.id), {
            deleted_for: arrayUnion(user.uid),
          }),
          8000,
          'Deleting message timed out'
        ),
        id ? deleteRealtimeMessageForMe(id, message.id, user.uid) : Promise.resolve(),
      ]);
    } catch (error: unknown) {
      logFirestoreFailure({ collection: 'messages', operation: 'update', query: `doc messages/${message.id} delete_for me` }, error);
      setSendError('Could not delete message. Please try again.');
    }
  }, [id, user?.uid]);

  const unsendForEveryone = useCallback(async (message: MessageItem) => {
    if (!user?.uid) return;
    
    // Check permission with 30-minute window (admins bypass)
    const msgContext = {
      id: message.id,
      sender_id: message.sender_id,
      chat_id: id || '',
      created_at_ms: toMillis(message),
    };
    const canDelete = canDeleteMessageForEveryoneWithWindow(
      { uid: user.uid, role: profile?.role || 'student' },
      msgContext,
    );

    if (!canDelete) {
      Alert.alert(
        'Deletion Period Expired',
        'Messages can only be deleted for everyone within 30 minutes of sending.',
      );
      return;
    }

    Alert.alert(
      'Delete for everyone?',
      'This message will be deleted for all participants in this chat.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete for everyone',
          style: 'destructive',
          onPress: async () => {
            try {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === message.id
                    ? { ...m, text: '🚫 This message was deleted', deleted_for_everyone: true, is_deleted: true, media_url: undefined, media_name: undefined }
                    : m
                )
              );
              await Promise.all([
                withTimeout(
                  updateDoc(doc(db, 'messages', message.id), {
                    text: '🚫 This message was deleted',
                    deleted_for_everyone: true,
                    is_deleted: true,
                    unsent_by: user.uid,
                    unsent_at: serverTimestamp(),
                    media_url: '',
                    media_name: '',
                  }),
                  8000,
                  'Unsending message timed out'
                ),
                id ? unsendRealtimeMessageForEveryone(id, message.id) : Promise.resolve(),
              ]);
              setFeedback({ type: 'success', text: 'Message deleted for everyone' });
            } catch (error: unknown) {
              logFirestoreFailure({ collection: 'messages', operation: 'update', query: `doc messages/${message.id} unsend for everyone` }, error);
              setSendError('Could not delete message. Please try again.');
            }
          },
        },
      ],
    );
  }, [id, profile?.role, user?.uid]);

  const toggleReaction = useCallback(async (message: MessageItem, emoji: string) => {
    if (!user?.uid || !id) return;
    const currentReaction = message.reactions?.[user.uid];
    const removing = currentReaction === emoji;
    try {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== message.id) return m;
          const nextReactions = { ...(m.reactions || {}) };
          if (removing) delete nextReactions[user.uid];
          else nextReactions[user.uid] = emoji;
          return { ...m, reactions: nextReactions };
        })
      );
      await Promise.all([
        removing
          ? updateDoc(doc(db, 'messages', message.id), { [`reactions.${user.uid}`]: deleteField() })
          : updateDoc(doc(db, 'messages', message.id), { [`reactions.${user.uid}`]: emoji }),
        toggleRealtimeMessageReaction(id, message.id, user.uid, removing ? null : emoji),
      ]);
    } catch (err: unknown) {
      logFirestoreFailure({ collection: 'messages', operation: 'update', query: `doc messages/${message.id} reaction ${emoji}` }, err);
    }
  }, [id, user?.uid]);

  const openMessageActions = useCallback((item: MessageItem) => {
    setActionTarget(item);
  }, []);

  const submitMessageReport = useCallback(async (reason: ReportReason) => {
    if (!user?.uid || !reportTarget) return;
    const target = reportTarget;
    setReportTarget(null);
    try {
      await submitUgcReport({
        reportedBy: user.uid,
        targetType: 'chat_message',
        targetId: target.id,
        reason,
        accusedUserId: target.sender_id,
        metadata: { chat_id: id || '', message_type: target.message_type || 'text' },
      });
      Alert.alert('Report submitted', 'Thank you. An admin will review this message.');
    } catch {
      setSendError('Could not report message.');
    }
  }, [id, reportTarget, user?.uid]);

  const toggleMuteChat = useCallback(async () => {
    if (!id || !user?.uid || !chat) return;
    const muted = (chat.muted_by || []).includes(user.uid);
    await updateDoc(doc(db, 'chats', id), { muted_by: muted ? arrayRemove(user.uid) : arrayUnion(user.uid) });
  }, [chat, id, user?.uid]);

  const blockOtherUser = useCallback(async () => {
    if (!id || !user?.uid || !chat || chat.type !== 'direct') return;
    const other = chatParticipants.find((p) => p !== user.uid);
    if (!other) return;
    await updateDoc(doc(db, 'chats', id), {
      blocked_pairs: arrayUnion(`${user.uid}:${other}`),
      hidden_by: arrayUnion(user.uid),
    });
    setSendError('User blocked. Messaging disabled for this chat.');
  }, [chat, chatParticipants, id, user?.uid]);

  useEffect(() => {
    if (!id || !user?.uid || !chat) return;
    if (chat.type === 'broadcast' && !isAdmin) {
      void AsyncStorage.setItem(`broadcast_read_${user.uid}_${id}`, String(Date.now())).catch(() => {});
      return;
    }
    const currentUnread = chat.unread_counts?.[user.uid] || 0;
    if (currentUnread > 0) {
      updateDoc(doc(db, 'chats', id), { [`unread_counts.${user.uid}`]: 0 }).catch(() => {});
    }
  }, [chat, chat?.unread_counts, id, isAdmin, user?.uid]);

  useEffect(() => {
    lastTopMsgIdRef.current = '';
  }, [id]);

  useEffect(() => () => {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    if (id && user?.uid) {
      void setRealtimeTyping(id, user.uid, '', false);
    }
  }, [id, user?.uid]);

  useEffect(() => {
    const topMsgId = messages[0]?.id || '';
    if (topMsgId && topMsgId !== lastTopMsgIdRef.current) {
      const prevTop = lastTopMsgIdRef.current;
      lastTopMsgIdRef.current = topMsgId;
      if (prevTop || messages.length <= PAGE_SIZE) {
        listRef.current?.scrollToOffset({ offset: 0, animated: true });
      }
    }
  }, [messages]);

  const visibleMessages = useMemo(() => {
    let list = messages.filter((m) => !m.deleted_for?.includes(user?.uid || ''));
    if (isSearchOpen && searchQuery.trim().length > 0) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((m) =>
        (m.text && m.text.toLowerCase().includes(q)) ||
        (m.media_name && m.media_name.toLowerCase().includes(q))
      );
    }
    return list;
  }, [isSearchOpen, messages, searchQuery, user?.uid]);
  const keyExtractor = useCallback((item: MessageItem) => item.id, []);
  const listFooter = useMemo(() => (loadingMore ? <ActivityIndicator size="small" color={COLORS.primary} /> : null), [loadingMore]);
  const listEmpty = useMemo(() => (
    <View style={styles.emptyWrap}>
      <EmptyState icon="chatbubble-ellipses-outline" message="No messages yet. Start the conversation." />
    </View>
  ), []);

  const copyMessageText = useCallback(async (msg: MessageItem) => {
    if (!msg.text) return;
    try {
      await Clipboard.setStringAsync(msg.text);
      setFeedback({ type: 'success', text: 'Message copied to clipboard' });
    } catch {
      setFeedback({ type: 'error', text: 'Failed to copy message' });
    }
  }, []);

  const scrollToQuotedMessage = useCallback((replyToId?: string) => {
    if (!replyToId) {
      setFeedback({ type: 'error', text: 'Original message unavailable' });
      return;
    }
    const index = visibleMessages.findIndex((m) => m.id === replyToId || m.client_id === replyToId);
    if (index !== -1 && listRef.current) {
      try {
        listRef.current.scrollToIndex({ index, animated: true, viewPosition: 0.5 });
      } catch {
        // FlatList scroll fallback
      }
    } else {
      setFeedback({ type: 'error', text: 'Original message unavailable' });
    }
  }, [visibleMessages]);

  const openDocumentAttachment = useCallback(async (item: MessageItem) => {
    if (!item.media_url) return;
    try {
      await Linking.openURL(item.media_url);
    } catch {
      Alert.alert('Unable to Open Document', 'Could not open this attachment on your device.');
    }
  }, []);

  const renderMessage = useCallback(({ item, index }: { item: MessageItem; index: number }) => {
    const mine = item.sender_id === user?.uid;
    const otherReaders = (item.read_by || []).filter((uid) => uid !== item.sender_id);
    const seenByOthers = otherReaders.length > 0 || item.status === 'seen';

    // Date separator logic for inverted list (index + 1 is the older item)
    const rawMsgDate = item.created_at;
    const msgDate = (rawMsgDate as any)?.toDate
      ? (rawMsgDate as any).toDate()
      : typeof rawMsgDate === 'number'
      ? new Date(rawMsgDate)
      : typeof (rawMsgDate as any)?.seconds === 'number'
      ? new Date((rawMsgDate as any).seconds * 1000)
      : null;
    const olderMsg = visibleMessages[index + 1];
    const rawOlderDate = olderMsg?.created_at;
    const olderDate = (rawOlderDate as any)?.toDate
      ? (rawOlderDate as any).toDate()
      : typeof rawOlderDate === 'number'
      ? new Date(rawOlderDate)
      : typeof (rawOlderDate as any)?.seconds === 'number'
      ? new Date((rawOlderDate as any).seconds * 1000)
      : null;
    const isNewDay = !olderDate || (msgDate && msgDate.toDateString() !== olderDate.toDateString());

    return (
      <View>
        {isNewDay && msgDate && (
          <View style={styles.dateSeparatorWrap}>
            <View style={styles.dateSeparatorPill}>
              <Text style={styles.dateSeparatorText}>{formatDateSeparator(msgDate)}</Text>
            </View>
          </View>
        )}
        <SwipeableMessageRow
          disabled={!canSendMessages || item.is_deleted || item.deleted_for_everyone}
          onSwipeReply={() => {
            setReplyTarget(item);
            setFeedback({ type: 'success', text: `Replying to ${item.sender_name || 'User'}` });
          }}
          onLongPress={() => openMessageActions(item)}
        >
          <MessageBubble
            isBroadcast={chat?.type === 'broadcast'}
            canViewBroadcastReceipts={isAdmin || isTeacher}
            item={{ ...item, text: item.deleted_for_everyone ? '🚫 This message was deleted' : item.text }}
            mine={mine}
            showSender={!mine && chat?.type !== 'direct'}
            seenByOthers={seenByOthers}
            playThroughEarpiece={playThroughEarpiece}
            onReactionPress={(emoji) => toggleReaction(item, emoji)}
            onReplySnippetPress={(replyToId) => scrollToQuotedMessage(replyToId)}
            onImagePress={(imgUrl) => setPreviewImageUrl(imgUrl)}
            onDocumentPress={(docItem) => { void openDocumentAttachment(docItem); }}
            onRetry={() => void retryMessage(item)}
            onReport={() => setReportTarget(item)}
            onDelete={() => openMessageActions(item)}
          />
        </SwipeableMessageRow>
      </View>
    );
  }, [chat?.type, isAdmin, isTeacher, openDocumentAttachment, openMessageActions, retryMessage, scrollToQuotedMessage, toggleReaction, user?.uid, visibleMessages]);

  if (loading) {
    return (
      <View style={[styles.skeletonWrap, { paddingTop: insets.top + SPACING.md }]}>
        <SkeletonCard lines={3} />
        <SkeletonCard lines={2} />
        <SkeletonCard lines={3} />
      </View>
    );
  }

  if (!user?.uid) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <Ionicons name="lock-closed-outline" size={48} color={COLORS.primary} style={{ marginBottom: SPACING.md }} />
        <Text style={styles.blockedTitle}>Authentication Required</Text>
        <Text style={styles.blockedText}>Please sign in to access messages.</Text>
        <TouchableOpacity onPress={() => goBackOrReplace(router, '/(tabs)/chats')} style={styles.backPlainBtn}>
          <Text style={styles.backPlainText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!canAccess) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <Ionicons name="shield-outline" size={48} color="#B3261E" style={{ marginBottom: SPACING.md }} />
        <Text style={styles.blockedTitle}>Access Restricted</Text>
        <Text style={styles.blockedText}>You do not have permission to view this conversation.</Text>
        <TouchableOpacity onPress={() => goBackOrReplace(router, '/(tabs)/chats')} style={styles.backPlainBtn}>
          <Text style={styles.backPlainText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (chatNotFound && !isDirectParticipant) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <Ionicons name="chatbubbles-outline" size={48} color={COLORS.textMuted} style={{ marginBottom: SPACING.md }} />
        <Text style={styles.blockedTitle}>Chat Unavailable</Text>
        <Text style={styles.blockedText}>This conversation does not exist or has been removed.</Text>
        <TouchableOpacity onPress={() => goBackOrReplace(router, '/(tabs)/chats')} style={styles.backPlainBtn}>
          <Text style={styles.backPlainText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const otherUid = chatParticipants.find((p) => p !== user?.uid) || directTargetId;
  const otherName = otherUid ? (chat?.participant_names?.[otherUid] || targetProfile?.name || 'Direct Chat') : 'Direct Chat';
  const title = chat?.type === 'group' ? (chat.name || 'Group Chat') : chat?.type === 'broadcast' ? (chat?.name || 'Announcements') : otherName;
  const otherRole = targetProfile?.role;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <ScalePressable style={styles.backBtn} onPress={() => goBackOrReplace(router, '/(tabs)/chats')}>
          <Ionicons name="arrow-back" size={20} color={COLORS.textMain} />
        </ScalePressable>
        
        {chat?.type === 'direct' && otherUid && (
          <View style={styles.headerAvatarWrap}>
            {targetProfile?.photo_url ? (
              <Image source={{ uri: targetProfile.photo_url }} style={styles.headerAvatar} />
            ) : (
              <View style={styles.headerAvatarFallback}>
                <Ionicons name="person" size={16} color={COLORS.primary} />
              </View>
            )}
            {targetPresence?.is_online ? <View style={styles.headerOnlineBadge} /> : null}
          </View>
        )}

        <View style={{ flex: 1, minWidth: 0, marginLeft: chat?.type === 'direct' ? 4 : 0, justifyContent: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={styles.topTitle} numberOfLines={1}>{title}</Text>
            {chat?.type === 'direct' && otherRole ? (
              <View style={[
                styles.headerRoleBadge,
                otherRole === 'teacher' && styles.headerRoleTeacher,
                otherRole === 'admin' && styles.headerRoleAdmin,
              ]}>
                <Text style={[
                  styles.headerRoleText,
                  otherRole === 'teacher' && styles.headerRoleTextTeacher,
                  otherRole === 'admin' && styles.headerRoleTextAdmin,
                ]}>
                  {otherRole.toUpperCase()}
                </Text>
              </View>
            ) : null}
          </View>
          {othersTyping ? (
            <Text style={styles.typingText} numberOfLines={1}>
              {typingStatusText}
            </Text>
          ) : (
            targetPresence ? (
              <Text style={[styles.presenceText, targetPresence.is_online && styles.presenceOnline]} numberOfLines={1}>
                {targetPresence.is_online ? '● Online' : formatLastSeen(targetPresence.last_seen)}
              </Text>
            ) : null
          )}
        </View>

        <ScalePressable
          style={[styles.backBtn, isSearchOpen && { backgroundColor: COLORS.primary }]}
          onPress={() => {
            setIsSearchOpen((prev) => {
              if (prev) setSearchQuery('');
              return !prev;
            });
          }}
          accessibilityLabel="Search messages"
        >
          <Ionicons name="search-outline" size={18} color={isSearchOpen ? '#fff' : COLORS.primary} />
        </ScalePressable>

        <ScalePressable
          style={styles.backBtn}
          onPress={() => setShowChatOptions(true)}
          accessibilityLabel="More options"
        >
          <Ionicons name="ellipsis-vertical" size={18} color={COLORS.primary} />
        </ScalePressable>
      </View>

      {/* In-Chat Search Bar (6.3) */}
      {isSearchOpen && (
        <View style={styles.searchBarContainer}>
          <Ionicons name="search" size={16} color={COLORS.textMuted} style={{ marginRight: 6 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search messages..."
            placeholderTextColor={COLORS.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoFocus
          />
          {searchQuery.trim().length > 0 && (
            <View style={styles.searchCountBadge}>
              <Text style={styles.searchCountText}>
                {`${visibleMessages.length} found`}
              </Text>
            </View>
          )}
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      )}

      {feedback && (
        <View style={styles.feedbackWrap}>
          <FeedbackBanner type={feedback.type} message={feedback.text} />
        </View>
      )}

      <FlatList
        ref={listRef}
        inverted
        data={visibleMessages}
        keyExtractor={keyExtractor}
        contentContainerStyle={styles.list}
        onEndReached={loadMore}
        onEndReachedThreshold={0.2}
        initialNumToRender={14}
        maxToRenderPerBatch={12}
        updateCellsBatchingPeriod={40}
        windowSize={6}
        removeClippedSubviews
        ListFooterComponent={listFooter}
        ListEmptyComponent={listEmpty}
        renderItem={renderMessage}
      />

      <ReportReasonModal
        visible={!!reportTarget}
        title="Report message"
        onClose={() => setReportTarget(null)}
        onSelectReason={(reason) => { void submitMessageReport(reason); }}
      />

      {/* Chat Options Overflow Modal */}
      <Modal
        visible={showChatOptions}
        transparent
        animationType="fade"
        onRequestClose={() => setShowChatOptions(false)}
      >
        <TouchableOpacity
          style={styles.menuModalBackdrop}
          activeOpacity={1}
          onPress={() => setShowChatOptions(false)}
        >
          <View style={[styles.menuModalContent, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={styles.menuModalHandle} />
            <Text style={styles.menuModalTitle}>Chat Options</Text>

            <TouchableOpacity
              style={styles.menuOptionRow}
              onPress={() => {
                setShowChatOptions(false);
                refreshMessages();
              }}
            >
              <Ionicons name="refresh" size={20} color={COLORS.primary} style={styles.menuOptionIcon} />
              <Text style={styles.menuOptionText}>Refresh Messages</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuOptionRow}
              onPress={() => {
                setShowChatOptions(false);
                void toggleMuteChat();
              }}
            >
              <Ionicons
                name={(chat?.muted_by || []).includes(user?.uid || '') ? 'notifications-off-outline' : 'notifications-outline'}
                size={20}
                color={COLORS.primary}
                style={styles.menuOptionIcon}
              />
              <Text style={styles.menuOptionText}>
                {(chat?.muted_by || []).includes(user?.uid || '') ? 'Unmute Notifications' : 'Mute Notifications'}
              </Text>
            </TouchableOpacity>

            {chat?.type === 'direct' && (
              <TouchableOpacity
                style={[styles.menuOptionRow, { borderBottomWidth: 0 }]}
                onPress={() => {
                  setShowChatOptions(false);
                  void blockOtherUser();
                }}
              >
                <Ionicons name="ban-outline" size={20} color="#B3261E" style={styles.menuOptionIcon} />
                <Text style={[styles.menuOptionText, { color: '#B3261E' }]}>Block User</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.menuCancelBtn}
              onPress={() => setShowChatOptions(false)}
            >
              <Text style={styles.menuCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Message Action & Reactions Sheet Modal */}
      <Modal
        visible={!!actionTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setActionTarget(null)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setActionTarget(null)}
        >
          <View style={styles.actionSheetContainer}>
            {/* Quick Reactions Bar */}
            <View style={styles.reactionsBar}>
              {['🤲', '❤️', 'جزاک اللہ', 'ماشاء اللہ', 'آمین', 'الحمد للہ', '✅'].map((emoji) => (
                <TouchableOpacity
                  key={emoji}
                  style={styles.reactionBtn}
                  onPress={() => {
                    if (actionTarget) {
                      void toggleReaction(actionTarget, emoji);
                      setActionTarget(null);
                    }
                  }}
                >
                  <Text style={styles.reactionBtnEmoji}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Actions List */}
            <View style={styles.actionOptionsList}>
              <TouchableOpacity
                style={styles.actionOptionRow}
                onPress={() => {
                  if (actionTarget) setReplyTarget(actionTarget);
                  setActionTarget(null);
                }}
              >
                <Ionicons name="arrow-undo-outline" size={20} color={COLORS.textMain} />
                <Text style={styles.actionOptionText}>Reply</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.actionOptionRow}
                onPress={() => {
                  if (actionTarget) void deleteForMe(actionTarget);
                  setActionTarget(null);
                }}
              >
                <Ionicons name="trash-outline" size={20} color={COLORS.textMain} />
                <Text style={styles.actionOptionText}>Delete for me</Text>
              </TouchableOpacity>

              {actionTarget && !!actionTarget.text && !actionTarget.is_deleted && (
                <TouchableOpacity
                  style={styles.actionOptionRow}
                  onPress={() => {
                    const target = actionTarget;
                    setActionTarget(null);
                    void copyMessageText(target);
                  }}
                >
                  <Ionicons name="copy-outline" size={20} color={COLORS.textMain} />
                  <Text style={styles.actionOptionText}>Copy text</Text>
                </TouchableOpacity>
              )}

              {actionTarget && (actionTarget.sender_id === user?.uid || isAdmin) && !actionTarget.localOnly && (
                <TouchableOpacity
                  style={styles.actionOptionRow}
                  onPress={() => {
                    if (actionTarget) void unsendForEveryone(actionTarget);
                    setActionTarget(null);
                  }}
                >
                  <Ionicons name="trash-bin-outline" size={20} color="#B3261E" />
                  <Text style={[styles.actionOptionText, { color: '#B3261E' }]}>Delete for everyone</Text>
                </TouchableOpacity>
              )}

              {actionTarget && actionTarget.sender_id !== user?.uid && (
                <TouchableOpacity
                  style={styles.actionOptionRow}
                  onPress={() => {
                    const target = actionTarget;
                    setActionTarget(null);
                    setReportTarget(target);
                  }}
                >
                  <Ionicons name="flag-outline" size={20} color="#B3261E" />
                  <Text style={[styles.actionOptionText, { color: '#B3261E' }]}>Report message</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Attachment Drawer Modal */}
      <Modal
        visible={showAttachments}
        transparent
        animationType="slide"
        onRequestClose={() => setShowAttachments(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setShowAttachments(false)}
        >
          <View style={styles.attachmentDrawer}>
            <Text style={styles.attachmentDrawerTitle}>Share Content</Text>
            <View style={styles.attachmentOptionsRow}>
              <TouchableOpacity style={styles.attachmentOptionBtn} onPress={pickImage}>
                <View style={[styles.attachmentOptionIcon, { backgroundColor: '#E0E7FF' }]}>
                  <Ionicons name="images" size={24} color="#4F46E5" />
                </View>
                <Text style={styles.attachmentOptionLabel}>Photos</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.attachmentOptionBtn} onPress={pickDocument}>
                <View style={[styles.attachmentOptionIcon, { backgroundColor: '#FEF3C7' }]}>
                  <Ionicons name="document-text" size={24} color="#D97706" />
                </View>
                <Text style={styles.attachmentOptionLabel}>Document</Text>
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Full-screen Image Preview Modal */}
      <Modal
        visible={!!previewImageUrl}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImageUrl(null)}
      >
        <View style={styles.previewModalBackdrop}>
          <TouchableOpacity
            style={styles.previewModalCloseBtn}
            onPress={() => setPreviewImageUrl(null)}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="close" size={28} color="#fff" />
          </TouchableOpacity>
          {previewImageUrl && (
            <Image
              source={{ uri: previewImageUrl }}
              style={styles.previewModalImage}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>

      {/* Composer Area */}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Real-time Typing Indicator Bar above composer */}
        {othersTyping && (
          <View style={styles.floatingTypingBar}>
            <View style={styles.typingDotWrap}>
              <View style={[styles.typingDot, { opacity: 0.8 }]} />
              <View style={[styles.typingDot, { opacity: 0.6 }]} />
              <View style={[styles.typingDot, { opacity: 0.4 }]} />
            </View>
            <Text style={styles.floatingTypingText} numberOfLines={1}>
              {typingStatusText}
            </Text>
          </View>
        )}

        {/* Reply Quote Banner */}
        {replyTarget && (
          <View style={styles.replyBanner}>
            <View style={styles.replyBannerBar} />
            <Ionicons
              name={
                replyTarget.message_type === 'audio'
                  ? 'mic'
                  : replyTarget.message_type === 'image'
                  ? 'image'
                  : replyTarget.message_type === 'document'
                  ? 'document-text'
                  : 'chatbubble-ellipses-outline'
              }
              size={18}
              color={COLORS.primary}
              style={{ marginRight: 4 }}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.replyBannerSender}>Replying to {replyTarget.sender_name || 'User'}</Text>
              <Text style={styles.replyBannerSnippet} numberOfLines={1}>
                {replyTarget.message_type === 'audio'
                  ? '🎤 Voice Message'
                  : replyTarget.message_type === 'image'
                  ? '📷 Photo'
                  : replyTarget.message_type === 'document'
                  ? `📄 ${replyTarget.media_name || 'Document'}`
                  : (replyTarget.text || 'Message')}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setReplyTarget(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close-circle" size={20} color={COLORS.textMuted} />
            </TouchableOpacity>
          </View>
        )}

        {sendError ? <Text style={styles.sendError}>{sendError}</Text> : null}

        {isRecording ? (
          <View style={[styles.recordingRow, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <View style={styles.recordingIndicatorWrap}>
              <View style={styles.recordingPulseDot} />
              <Text style={styles.recordingTimerText}>
                {`0:${recordingDuration < 10 ? '0' : ''}${recordingDuration} / 0:30`}
              </Text>
            </View>
            <View style={styles.recordingActions}>
              <TouchableOpacity
                style={styles.recordingCancelBtn}
                onPress={() => { void cancelVoiceRecording(); }}
                accessibilityLabel="Cancel voice recording"
              >
                <Ionicons name="trash-outline" size={20} color="#B91C1C" />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.recordingSendBtn}
                onPress={() => { void stopAndSendVoiceRecording(); }}
                accessibilityLabel="Send voice recording"
              >
                <Ionicons name="send" size={18} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={[styles.inputRow, { paddingBottom: Math.max(insets.bottom, 10) }]}>
            {canSendMessages && (
              <TouchableOpacity
                style={styles.attachBtn}
                activeOpacity={0.7}
                onPress={() => setShowAttachments(true)}
                disabled={uploadingMedia}
                accessibilityLabel="Attach media or document"
              >
                <Ionicons name="add" size={24} color={COLORS.primary} />
              </TouchableOpacity>
            )}

            <TextInput
              style={[styles.input, isComposerBlocked && styles.inputDisabled]}
              value={text}
              onChangeText={onType}
              placeholder={isComposerBlocked ? 'Only admins can send broadcast messages' : 'Type a message...'}
              placeholderTextColor={COLORS.textMuted}
              editable={!isComposerBlocked}
              multiline
            />

            {canSendMessages && text.trim().length === 0 ? (
              <TouchableOpacity
                style={[styles.sendBtn, uploadingMedia && { opacity: 0.5 }]}
                activeOpacity={0.7}
                onPress={() => { void startVoiceRecording(); }}
                disabled={uploadingMedia}
                accessibilityLabel="Record voice note"
              >
                <Ionicons name="mic" size={20} color="#fff" />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.sendBtn, (!canSend || text.trim().length === 0) && { opacity: 0.4 }]}
                activeOpacity={0.7}
                onPress={() => { void send(); }}
                disabled={!canSend || text.trim().length === 0}
                accessibilityLabel="Send message"
              >
                <Ionicons name="send" size={18} color="#fff" />
              </TouchableOpacity>
            )}
          </View>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  skeletonWrap: { flex: 1, paddingHorizontal: SPACING.md, gap: SPACING.sm },
  blockedText: { fontSize: 15, color: COLORS.textMuted, marginBottom: 10 },
  emptyWrap: { alignItems: 'center', justifyContent: 'center' },
  backPlainBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: RADIUS.full, borderWidth: 1, borderColor: COLORS.border },
  backPlainText: { color: COLORS.textMain, fontWeight: '600' },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: SPACING.md, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border, backgroundColor: COLORS.surface },
  backBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.surfaceAlt },
  topTitle: { fontSize: 16, fontWeight: '700', color: COLORS.textMain, flexShrink: 1 },
  typingText: { fontSize: 12, color: COLORS.secondary, marginTop: 1 },
  list: { padding: SPACING.md, gap: 8 },
  emptyState: { alignItems: 'center', justifyContent: 'center', paddingVertical: SPACING.xl, gap: 8 },
  emptyText: {
    fontSize: 16,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: SPACING.md,
  },
  bubbleWrap: { width: '100%', marginBottom: 4 },
  mineWrap: { alignItems: 'flex-end' },
  otherWrap: { alignItems: 'flex-start' },
  bubble: { maxWidth: '82%', borderRadius: 16, paddingHorizontal: SPACING.md, paddingVertical: 8 },
  mineBubble: { backgroundColor: COLORS.primary, borderBottomRightRadius: 4 },
  otherBubble: { backgroundColor: COLORS.surface, borderBottomLeftRadius: 4, borderWidth: 1, borderColor: COLORS.border },
  failedBubble: { borderColor: '#FCA5A5', borderWidth: 1 },
  sender: { fontSize: 11, color: COLORS.secondary, fontWeight: '700', marginBottom: 4 },
  msgText: { fontSize: 14, color: COLORS.textMain, lineHeight: 20 },
  deletedMsgText: { fontStyle: 'italic', opacity: 0.8 },
  metaRow: { marginTop: 4, flexDirection: 'row', gap: 6, justifyContent: 'flex-end', alignItems: 'center' },
  time: { fontSize: 10, color: COLORS.textMuted },
  inputRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: SPACING.md, paddingVertical: 10,
    borderTopWidth: 1, borderTopColor: COLORS.border, backgroundColor: COLORS.surface,
  },
  attachBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.surfaceAlt },
  sendError: {
    color: '#B3261E',
    paddingHorizontal: SPACING.md,
    paddingTop: 8,
    fontSize: 12,
  },
  input: {
    flex: 1,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    color: COLORS.textMain,
    fontSize: 14,
    maxHeight: 100,
  },
  inputDisabled: { opacity: 0.7 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.primary },
  imageContainer: {
    position: 'relative',
    marginTop: 4,
    borderRadius: 12,
    overflow: 'hidden',
  },
  msgImage: {
    width: 240,
    height: 200,
    borderRadius: 12,
    backgroundColor: '#E5E7EB',
  },
  imageUploadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
  },
  imageUploadingText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '600',
  },
  retryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
    paddingVertical: 2,
  },
  retryText: {
    fontSize: 11,
    color: '#B3261E',
    fontWeight: '600',
  },
  previewModalBackdrop: {
    flex: 1,
    backgroundColor: '#000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewModalCloseBtn: {
    position: 'absolute',
    top: 48,
    right: 20,
    zIndex: 10,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewModalImage: {
    width: '100%',
    height: '80%',
  },
  documentCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, backgroundColor: COLORS.surfaceAlt, borderRadius: RADIUS.md, marginTop: 4, borderWidth: 1, borderColor: COLORS.border },
  documentCardMine: { backgroundColor: 'rgba(255,255,255,0.15)', borderColor: 'rgba(255,255,255,0.3)' },
  documentIconWrap: { width: 36, height: 36, borderRadius: 8, backgroundColor: COLORS.goldBg, alignItems: 'center', justifyContent: 'center' },
  documentIconWrapMine: { backgroundColor: 'rgba(255,255,255,0.25)' },
  documentName: { fontSize: 13, fontWeight: '700', color: COLORS.textMain },
  documentSize: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  presenceText: {
    fontSize: 12,
    color: '#059669',
    fontWeight: '500',
  },
  replyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceAlt,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: 8,
  },
  replyBannerBar: { width: 4, height: '100%', backgroundColor: COLORS.primary, borderRadius: 2 },
  replyBannerSender: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  replyBannerSnippet: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  bubbleReply: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.05)',
    padding: 6,
    borderRadius: RADIUS.sm,
    marginBottom: 4,
    gap: 6,
  },
  bubbleReplyMine: {
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  bubbleReplyBar: {
    width: 3,
    height: '100%',
    backgroundColor: COLORS.primary,
    borderRadius: 2,
  },
  bubbleReplyBarMine: {
    backgroundColor: '#fff',
  },
  bubbleReplySender: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
    marginBottom: 1,
  },
  bubbleReplyText: {
    fontSize: 12,
    color: '#4B5563',
  },
  reactionsRow: { flexDirection: 'row', gap: 4, marginTop: 2, paddingHorizontal: 4 },
  reactionsRowMine: { justifyContent: 'flex-end' },
  reactionsRowOther: { justifyContent: 'flex-start' },
  reactionPill: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 6, paddingVertical: 2, borderRadius: RADIUS.full, ...SHADOWS.card },
  reactionEmoji: { fontSize: 12 },
  reactionCount: { fontSize: 10, fontWeight: '700', color: COLORS.textSecondary },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  actionSheetContainer: { backgroundColor: COLORS.surface, borderTopLeftRadius: RADIUS.xl, borderTopRightRadius: RADIUS.xl, padding: SPACING.lg, paddingBottom: SPACING.xl, gap: SPACING.md },
  reactionsBar: { flexDirection: 'row', justifyContent: 'space-around', backgroundColor: COLORS.surfaceAlt, paddingVertical: 10, paddingHorizontal: 8, borderRadius: RADIUS.full, borderWidth: 1, borderColor: COLORS.border },
  reactionBtn: { paddingHorizontal: 8, paddingVertical: 6, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  reactionBtnEmoji: { fontSize: 16, fontWeight: '700', color: COLORS.textMain },
  actionOptionsList: { gap: 6 },
  actionOptionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 8 },
  actionOptionText: { fontSize: 15, fontWeight: '600', color: COLORS.textMain },
  attachmentDrawer: { backgroundColor: COLORS.surface, borderTopLeftRadius: RADIUS.xl, borderTopRightRadius: RADIUS.xl, padding: SPACING.lg, paddingBottom: SPACING.xl },
  attachmentDrawerTitle: { fontSize: 16, fontWeight: '700', color: COLORS.textMain, marginBottom: SPACING.md },
  attachmentOptionsRow: { flexDirection: 'row', gap: SPACING.lg },
  attachmentOptionBtn: { alignItems: 'center', gap: 8 },
  attachmentOptionIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  attachmentOptionLabel: { fontSize: 12, fontWeight: '600', color: COLORS.textMain },
  dateSeparatorWrap: { alignItems: 'center', marginVertical: SPACING.sm },
  dateSeparatorPill: {
    backgroundColor: COLORS.surfaceAlt,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  dateSeparatorText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  feedbackWrap: { paddingHorizontal: SPACING.md, paddingTop: 4 },
  blockedTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textMain,
    marginBottom: 6,
  },
  headerAvatarWrap: {
    position: 'relative',
    marginRight: 4,
  },
  headerAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  headerAvatarFallback: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  headerOnlineBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#10B981',
    borderWidth: 1.5,
    borderColor: COLORS.surface,
  },
  headerRoleBadge: {
    backgroundColor: COLORS.surfaceAlt,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexShrink: 0,
    alignSelf: 'center',
  },
  headerRoleTeacher: {
    backgroundColor: '#EDE9FE',
    borderColor: '#C4B5FD',
  },
  headerRoleAdmin: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
  },
  headerRoleText: {
    fontSize: 9,
    fontWeight: '700',
    color: COLORS.textMuted,
    letterSpacing: 0.4,
  },
  headerRoleTextTeacher: {
    color: '#6D28D9',
  },
  headerRoleTextAdmin: {
    color: '#92400E',
  },
  presenceOnline: {
    color: '#059669',
    fontWeight: '600',
  },
  voiceNoteWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    paddingHorizontal: 8,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.md,
    marginTop: 4,
    minWidth: 200,
  },
  voiceNoteWrapMine: {
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  voicePlayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.card,
  },
  voicePlayBtnMine: {
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  voiceProgressWrap: {
    flex: 1,
    gap: 4,
  },
  voiceBarTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(0,0,0,0.1)',
    overflow: 'hidden',
    width: '100%',
  },
  voiceBarFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: COLORS.primary,
  },
  voiceBarFillMine: {
    backgroundColor: '#fff',
  },
  voiceTimeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  voiceTimeText: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  broadcastReceiptTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(0,0,0,0.06)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 8,
  },
  broadcastReceiptText: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.primary,
  },
  searchBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textMain,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  searchCountBadge: {
    backgroundColor: COLORS.surfaceAlt,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
    marginRight: 8,
  },
  searchCountText: {
    fontSize: 11,
    color: COLORS.primary,
    fontWeight: '600',
  },
  recordingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: '#FEF2F2',
  },
  recordingIndicatorWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  recordingPulseDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#EF4444',
  },
  recordingTimerText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#B91C1C',
  },
  recordingActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  recordingCancelBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordingSendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingTypingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    backgroundColor: COLORS.surfaceAlt,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  typingDotWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  typingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.primary,
  },
  floatingTypingText: {
    fontSize: 12,
    color: COLORS.primary,
    fontWeight: '600',
    flex: 1,
  },
  swipeableContainer: {
    position: 'relative',
    width: '100%',
  },
  swipeReplyIconWrap: {
    position: 'absolute',
    left: 8,
    top: '50%',
    marginTop: -16,
    zIndex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swipeReplyCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.card,
  },
  menuModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  menuModalContent: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
  },
  menuModalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.border,
    alignSelf: 'center',
    marginBottom: SPACING.md,
  },
  menuModalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textMain,
    marginBottom: SPACING.md,
  },
  menuOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  menuOptionIcon: {
    width: 28,
    marginRight: 12,
  },
  menuOptionText: {
    fontSize: 15,
    fontWeight: '500',
    color: COLORS.textMain,
    flex: 1,
  },
  menuCancelBtn: {
    marginTop: SPACING.md,
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceAlt,
  },
  menuCancelText: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
});

