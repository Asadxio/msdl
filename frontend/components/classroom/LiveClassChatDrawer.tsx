import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  Modal,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  Pressable,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SPACING, RADIUS, SHADOWS } from '@/constants/theme';
import {
  type LiveClassChatMessage,
  subscribeLiveClassMessages,
  sendLiveClassMessage,
  deleteLiveClassMessage,
  togglePinLiveClassMessage,
  updateLiveClassChatSettings,
  toggleParticipantChatMute,
  isRTLText,
  formatMessageTime,
} from '@/lib/liveClassChat';

export interface LiveClassChatDrawerProps {
  visible: boolean;
  onClose: () => void;
  classId: string;
  orgId: string;
  isTeacher: boolean;
  currentUserId: string;
  currentUserName: string;
  currentUserRole: string;
  chatEnabled?: boolean;
  mutedChatUids?: string[];
  pinnedMessageId?: string | null;
}

export function LiveClassChatDrawer({
  visible,
  onClose,
  classId,
  orgId,
  isTeacher,
  currentUserId,
  currentUserName,
  currentUserRole,
  chatEnabled = true,
  mutedChatUids = [],
  pinnedMessageId = null,
}: LiveClassChatDrawerProps) {
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<LiveClassChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [isAnnouncement, setIsAnnouncement] = useState(false);
  const [rateLimitNotice, setRateLimitNotice] = useState<string | null>(null);

  // Moderation Action Sheet State
  const [actionSheetVisible, setActionSheetVisible] = useState(false);
  const [activeMessage, setActiveMessage] = useState<LiveClassChatMessage | null>(null);

  const flatListRef = useRef<FlatList>(null);

  // Subscribe to real-time messages
  useEffect(() => {
    if (!classId || !visible) return;

    setLoading(true);
    const unsubscribe = subscribeLiveClassMessages(
      classId,
      (newMessages) => {
        setMessages(newMessages);
        setLoading(false);
      },
      50,
      (err) => {
        console.warn('[LiveClassChatDrawer] subscribe error:', err);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [classId, visible]);

  // Derived state
  const isMuted = useMemo(
    () => mutedChatUids.includes(currentUserId),
    [mutedChatUids, currentUserId]
  );

  const pinnedMessage = useMemo(() => {
    if (!pinnedMessageId) return null;
    return messages.find((m) => m.id === pinnedMessageId) || null;
  }, [pinnedMessageId, messages]);

  const canPost = isTeacher || (chatEnabled && !isMuted);

  // Send message
  const handleSendMessage = async () => {
    const trimmed = inputText.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setRateLimitNotice(null);

    try {
      await sendLiveClassMessage({
        classId,
        orgId,
        senderId: currentUserId,
        senderName: currentUserName,
        senderRole: currentUserRole,
        text: trimmed,
        isAnnouncement: isTeacher ? isAnnouncement : false,
        isPinned: false,
      });

      setInputText('');
      if (isAnnouncement) setIsAnnouncement(false);
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    } catch (err: any) {
      const msg = err?.message || 'Failed to send message.';
      setRateLimitNotice(msg);
      setTimeout(() => setRateLimitNotice(null), 3000);
    } finally {
      setSending(false);
    }
  };

  // Toggle Chat Enabled Master Switch
  const handleToggleChatEnabled = async () => {
    if (!isTeacher) return;
    const nextState = !chatEnabled;
    try {
      await updateLiveClassChatSettings(classId, { chat_enabled: nextState });
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not update chat settings.');
    }
  };

  // Open Moderation Menu for a Message
  const handleOpenMessageActions = (msg: LiveClassChatMessage) => {
    const canModerate = isTeacher || msg.sender_id === currentUserId;
    if (!canModerate) return;
    setActiveMessage(msg);
    setActionSheetVisible(true);
  };

  // Delete Message
  const handleDeleteMessage = async () => {
    if (!activeMessage) return;
    setActionSheetVisible(false);
    try {
      await deleteLiveClassMessage(classId, activeMessage.id, true, isTeacher);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to delete message.');
    }
  };

  // Pin / Unpin Message
  const handleTogglePin = async () => {
    if (!activeMessage || !isTeacher) return;
    setActionSheetVisible(false);
    const nextPin = !activeMessage.is_pinned;
    try {
      await togglePinLiveClassMessage(classId, activeMessage.id, nextPin);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to update pinned message.');
    }
  };

  // Mute / Unmute Participant
  const handleToggleMuteSender = async () => {
    if (!activeMessage || !isTeacher) return;
    setActionSheetVisible(false);
    const targetUid = activeMessage.sender_id;
    if (targetUid === currentUserId) return;

    const isCurrentlyMuted = mutedChatUids.includes(targetUid);
    try {
      await toggleParticipantChatMute(classId, mutedChatUids, targetUid, !isCurrentlyMuted);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to update participant status.');
    }
  };

  // Render Single Message Item
  const renderMessageItem = ({ item }: { item: LiveClassChatMessage }) => {
    const isSelf = item.sender_id === currentUserId;
    const isMsgTeacher = item.sender_role === 'teacher';
    const isMsgAdmin = item.sender_role === 'admin';
    const isRtl = isRTLText(item.text);

    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${isSelf ? 'Your' : item.sender_name + "'s"} message: ${item.is_deleted ? 'deleted' : item.text}. Long press for actions`}
        onLongPress={() => handleOpenMessageActions(item)}
        style={({ pressed }) => [
          styles.msgRow,
          isSelf ? styles.msgRowSelf : styles.msgRowOther,
          pressed && styles.msgRowPressed,
        ]}
      >
        <View
          style={[
            styles.msgCard,
            isSelf ? styles.msgCardSelf : styles.msgCardOther,
            item.is_announcement && styles.msgCardAnnouncement,
            item.is_deleted && styles.msgCardDeleted,
          ]}
        >
          {/* Header: Sender Name, Role Badge, Announcement Badge, Time */}
          <View style={styles.msgHeader}>
            <View style={styles.msgHeaderLeft}>
              <Text
                style={[
                  styles.senderName,
                  isSelf && styles.senderNameSelf,
                  (isMsgTeacher || isMsgAdmin) && styles.senderNameTeacher,
                ]}
                numberOfLines={1}
              >
                {isSelf ? 'You' : item.sender_name}
              </Text>

              {isMsgTeacher && (
                <View style={styles.roleBadgeTeacher}>
                  <Text style={styles.roleBadgeTextTeacher}>Teacher (استاذہ)</Text>
                </View>
              )}

              {isMsgAdmin && (
                <View style={styles.roleBadgeAdmin}>
                  <Text style={styles.roleBadgeTextAdmin}>Admin</Text>
                </View>
              )}

              {item.is_announcement && (
                <View style={styles.announcementBadge}>
                  <Ionicons name="megaphone" size={10} color="#B45309" />
                  <Text style={styles.announcementBadgeText}>Announcement</Text>
                </View>
              )}

              {item.is_pinned && (
                <View style={styles.pinnedTag}>
                  <Ionicons name="pin" size={10} color="#92400E" />
                </View>
              )}
            </View>

            <View style={styles.msgHeaderRight}>
              <Text style={styles.msgTime}>{formatMessageTime(item.created_at)}</Text>
              {(isTeacher || isSelf) && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Message options for ${isSelf ? 'your' : item.sender_name + "'s"} message`}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  onPress={() => handleOpenMessageActions(item)}
                  style={styles.moreBtn}
                >
                  <Ionicons name="ellipsis-horizontal" size={14} color={COLORS.textSecondary} />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Body */}
          <Text
            style={[
              styles.msgText,
              isSelf && styles.msgTextSelf,
              item.is_announcement && styles.msgTextAnnouncement,
              item.is_deleted && styles.msgTextDeleted,
              isRtl && styles.msgTextRTL,
            ]}
            selectable
          >
            {item.is_deleted ? 'This message was deleted by a moderator.' : item.text}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <KeyboardAvoidingView
          style={styles.drawerContainer}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 40 : 0}
        >
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.headerIconWrap}>
                <Ionicons name="chatbubbles" size={20} color={COLORS.primary} />
              </View>
              <View>
                <Text style={styles.headerTitle}>In-Class Messages (کلاس گفتگو)</Text>
                <Text style={styles.headerSubtitle}>
                  {chatEnabled ? 'Live discussion active' : 'Chat paused by teacher'}
                </Text>
              </View>
            </View>

            <View style={styles.headerRight}>
              {/* Teacher Chat Toggle Switch */}
              {isTeacher && (
                <TouchableOpacity
                  style={[
                    styles.teacherToggleBtn,
                    chatEnabled ? styles.teacherToggleActive : styles.teacherToggleOff,
                  ]}
                  onPress={handleToggleChatEnabled}
                  accessibilityLabel="Toggle chat status"
                >
                  <Ionicons
                    name={chatEnabled ? 'chatbubble-ellipses' : 'chatbubble-ellipses-outline'}
                    size={14}
                    color={chatEnabled ? '#065F46' : '#991B1B'}
                  />
                  <Text
                    style={[
                      styles.teacherToggleText,
                      chatEnabled ? styles.teacherToggleTextActive : styles.teacherToggleTextOff,
                    ]}
                  >
                    {chatEnabled ? 'Chat ON' : 'Chat OFF'}
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.closeBtn}
                onPress={onClose}
                accessibilityLabel="Close chat"
              >
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Pinned Announcement Banner */}
          {pinnedMessage && (
            <View style={styles.pinnedBanner}>
              <View style={styles.pinnedBannerIcon}>
                <Ionicons name="pin" size={16} color="#B45309" />
              </View>
              <View style={styles.pinnedBannerContent}>
                <View style={styles.pinnedBannerMeta}>
                  <Text style={styles.pinnedBannerTitle}>Pinned Announcement (اہم اعلان)</Text>
                  <Text style={styles.pinnedBannerAuthor}>by {pinnedMessage.sender_name}</Text>
                </View>
                <Text
                  style={[
                    styles.pinnedBannerText,
                    isRTLText(pinnedMessage.text) && styles.msgTextRTL,
                  ]}
                  numberOfLines={2}
                >
                  {pinnedMessage.text}
                </Text>
              </View>
              {isTeacher && (
                <TouchableOpacity
                  style={styles.unpinBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Unpin classroom announcement"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  onPress={() => togglePinLiveClassMessage(classId, pinnedMessage.id, false)}
                >
                  <Ionicons name="close-circle" size={18} color="#B45309" />
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Rate limit warning toast */}
          {rateLimitNotice && (
            <View style={styles.rateLimitBanner}>
              <Ionicons name="time-outline" size={14} color="#991B1B" />
              <Text style={styles.rateLimitText}>{rateLimitNotice}</Text>
            </View>
          )}

          {/* Messages List */}
          {loading ? (
            <View style={styles.centerLoading}>
              <ActivityIndicator size="large" color={COLORS.primary} />
              <Text style={styles.loadingText}>Loading messages...</Text>
            </View>
          ) : (
            <FlatList
              ref={flatListRef}
              data={messages}
              keyExtractor={(item) => item.id}
              renderItem={renderMessageItem}
              contentContainerStyle={styles.listContent}
              onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
              onLayout={() => flatListRef.current?.scrollToEnd({ animated: true })}
              ListEmptyComponent={
                <View style={styles.emptyContainer}>
                  <Ionicons name="chatbubbles-outline" size={44} color="#D1D5DB" />
                  <Text style={styles.emptyTitle}>No messages yet</Text>
                  <Text style={styles.emptySubtitle}>
                    {canPost
                      ? 'Be the first to say salam or ask a question.'
                      : 'Messages from the teacher will appear here.'}
                  </Text>
                </View>
              }
            />
          )}

          {/* Bottom Message Composer */}
          <View style={[styles.composerContainer, { paddingBottom: Math.max(insets.bottom, SPACING.sm) }]}>
            {!canPost ? (
              <View style={styles.disabledComposer}>
                <Ionicons
                  name={isMuted ? 'mic-off' : 'lock-closed'}
                  size={16}
                  color={COLORS.textSecondary}
                />
                <Text style={styles.disabledComposerText}>
                  {isMuted
                    ? 'You have been muted from sending messages in this class.'
                    : 'Chat is currently disabled by the teacher.'}
                </Text>
              </View>
            ) : (
              <>
                {/* Teacher Announcement Mode Toggle */}
                {isTeacher && (
                  <View style={styles.teacherComposerToolbar}>
                    <TouchableOpacity
                      accessibilityRole="switch"
                      accessibilityLabel="Send as official announcement"
                      accessibilityState={{ checked: isAnnouncement }}
                      style={[
                        styles.announcementToggle,
                        isAnnouncement && styles.announcementToggleActive,
                      ]}
                      onPress={() => setIsAnnouncement(!isAnnouncement)}
                    >
                      <Ionicons
                        name="megaphone-outline"
                        size={14}
                        color={isAnnouncement ? '#B45309' : COLORS.textSecondary}
                      />
                      <Text
                        style={[
                          styles.announcementToggleText,
                          isAnnouncement && styles.announcementToggleTextActive,
                        ]}
                      >
                        Official Announcement (اعلان)
                      </Text>
                    </TouchableOpacity>

                    <Text style={styles.charCount}>{inputText.length}/2000</Text>
                  </View>
                )}

                <View style={styles.inputRow}>
                  <TextInput
                    style={[
                      styles.inputField,
                      isAnnouncement && styles.inputFieldAnnouncement,
                      isRTLText(inputText) && styles.inputFieldRTL,
                    ]}
                    value={inputText}
                    onChangeText={setInputText}
                    placeholder={
                      isAnnouncement
                        ? 'Type class announcement...'
                        : 'Send a message to class (پیغام بھیجیں)...'
                    }
                    placeholderTextColor={COLORS.textSecondary}
                    maxLength={2000}
                    multiline
                    returnKeyType="default"
                  />

                  <TouchableOpacity
                    style={[
                      styles.sendBtn,
                      (!inputText.trim() || sending) && styles.sendBtnDisabled,
                      isAnnouncement && styles.sendBtnAnnouncement,
                    ]}
                    onPress={handleSendMessage}
                    disabled={!inputText.trim() || sending}
                    accessibilityLabel="Send message"
                  >
                    {sending ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Ionicons
                        name="send"
                        size={16}
                        color={!inputText.trim() ? '#9CA3AF' : '#fff'}
                      />
                    )}
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>

        {/* Message Moderation Action Sheet Modal */}
        <Modal
          visible={actionSheetVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setActionSheetVisible(false)}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close message actions"
            style={styles.actionModalOverlay}
            onPress={() => setActionSheetVisible(false)}
          >
            <View style={styles.actionModalContent}>
              <View style={styles.actionModalHeader}>
                <Text style={styles.actionModalTitle}>Message Actions</Text>
                <Text style={styles.actionModalSub} numberOfLines={1}>
                  {activeMessage?.sender_name}
                </Text>
              </View>

              {/* Pin / Unpin (Teacher only) */}
              {isTeacher && activeMessage && !activeMessage.is_deleted && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={activeMessage.is_pinned ? 'Unpin announcement' : 'Pin message as announcement'}
                  style={styles.actionBtn}
                  onPress={handleTogglePin}
                >
                  <Ionicons
                    name={activeMessage.is_pinned ? 'pin-outline' : 'pin'}
                    size={18}
                    color="#B45309"
                  />
                  <Text style={styles.actionBtnText}>
                    {activeMessage.is_pinned ? 'Unpin Announcement' : 'Pin as Announcement'}
                  </Text>
                </TouchableOpacity>
              )}

              {/* Mute / Unmute Participant (Teacher only, not self) */}
              {isTeacher &&
                activeMessage &&
                activeMessage.sender_id !== currentUserId && (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={mutedChatUids.includes(activeMessage.sender_id) ? `Unmute ${activeMessage.sender_name} from chat` : `Mute ${activeMessage.sender_name} from chat`}
                    style={styles.actionBtn}
                    onPress={handleToggleMuteSender}
                  >
                    <Ionicons
                      name={
                        mutedChatUids.includes(activeMessage.sender_id)
                          ? 'volume-high-outline'
                          : 'volume-mute-outline'
                      }
                      size={18}
                      color="#DC2626"
                    />
                    <Text style={[styles.actionBtnText, { color: '#DC2626' }]}>
                      {mutedChatUids.includes(activeMessage.sender_id)
                        ? `Unmute ${activeMessage.sender_name} from Chat`
                        : `Mute ${activeMessage.sender_name} from Chat`}
                    </Text>
                  </TouchableOpacity>
                )}

              {/* Delete Message (Author or Teacher) */}
              {activeMessage && !activeMessage.is_deleted && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Delete message"
                  style={styles.actionBtn}
                  onPress={handleDeleteMessage}
                >
                  <Ionicons name="trash-outline" size={18} color="#DC2626" />
                  <Text style={[styles.actionBtnText, { color: '#DC2626' }]}>Delete Message</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Cancel message action"
                style={[styles.actionBtn, styles.actionCancelBtn]}
                onPress={() => setActionSheetVisible(false)}
              >
                <Text style={styles.actionCancelBtnText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Modal>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  drawerContainer: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    height: '75%',
    maxHeight: 700,
    ...SHADOWS.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
  },
  headerIconWrap: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.full,
    backgroundColor: '#E8F5E9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  headerSubtitle: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  teacherToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  teacherToggleActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  teacherToggleOff: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  teacherToggleText: {
    fontSize: 11,
    fontWeight: '700',
  },
  teacherToggleTextActive: {
    color: '#065F46',
  },
  teacherToggleTextOff: {
    color: '#991B1B',
  },
  closeBtn: {
    padding: 6,
    borderRadius: RADIUS.full,
  },
  pinnedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFBEB',
    borderBottomWidth: 1,
    borderBottomColor: '#FDE68A',
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    gap: SPACING.xs,
  },
  pinnedBannerIcon: {
    width: 28,
    height: 28,
    borderRadius: RADIUS.full,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinnedBannerContent: {
    flex: 1,
  },
  pinnedBannerMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pinnedBannerTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400E',
  },
  pinnedBannerAuthor: {
    fontSize: 10,
    color: '#B45309',
  },
  pinnedBannerText: {
    fontSize: 12,
    color: '#78350F',
    marginTop: 2,
  },
  unpinBtn: {
    padding: 4,
  },
  rateLimitBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#FECACA',
  },
  rateLimitText: {
    fontSize: 12,
    color: '#991B1B',
    fontWeight: '600',
  },
  centerLoading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  loadingText: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  listContent: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: SPACING.xs,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: SPACING.xs,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  emptySubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'center',
    paddingHorizontal: SPACING.lg,
  },
  msgRow: {
    marginVertical: 3,
  },
  msgRowSelf: {
    alignItems: 'flex-end',
  },
  msgRowOther: {
    alignItems: 'flex-start',
  },
  msgRowPressed: {
    opacity: 0.85,
  },
  msgCard: {
    maxWidth: '85%',
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
  },
  msgCardSelf: {
    backgroundColor: '#F3F4F6',
    borderColor: '#E5E7EB',
  },
  msgCardOther: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E5E7EB',
  },
  msgCardAnnouncement: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  msgCardDeleted: {
    backgroundColor: '#F9FAFB',
    borderColor: '#E5E7EB',
    opacity: 0.8,
  },
  msgHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
    gap: 8,
  },
  msgHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexWrap: 'wrap',
    flex: 1,
  },
  msgHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  senderName: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  senderNameSelf: {
    color: COLORS.primary,
  },
  senderNameTeacher: {
    color: '#065F46',
  },
  roleBadgeTeacher: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: RADIUS.sm,
  },
  roleBadgeTextTeacher: {
    fontSize: 9,
    fontWeight: '700',
    color: '#166534',
  },
  roleBadgeAdmin: {
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: RADIUS.sm,
  },
  roleBadgeTextAdmin: {
    fontSize: 9,
    fontWeight: '700',
    color: '#1E40AF',
  },
  announcementBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: RADIUS.sm,
  },
  announcementBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#92400E',
  },
  pinnedTag: {
    paddingHorizontal: 2,
  },
  msgTime: {
    fontSize: 10,
    color: COLORS.textSecondary,
  },
  moreBtn: {
    padding: 2,
  },
  msgText: {
    fontSize: 13,
    color: COLORS.text,
    lineHeight: 18,
  },
  msgTextSelf: {
    color: COLORS.text,
  },
  msgTextAnnouncement: {
    color: '#78350F',
    fontWeight: '500',
  },
  msgTextDeleted: {
    fontStyle: 'italic',
    color: '#9CA3AF',
  },
  msgTextRTL: {
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  composerContainer: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.xs,
    backgroundColor: COLORS.surface,
  },
  disabledComposer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    backgroundColor: '#F3F4F6',
    borderRadius: RADIUS.md,
  },
  disabledComposerText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  teacherComposerToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  announcementToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
  },
  announcementToggleActive: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
  },
  announcementToggleText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  announcementToggleTextActive: {
    color: '#92400E',
  },
  charCount: {
    fontSize: 10,
    color: COLORS.textSecondary,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  inputField: {
    flex: 1,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: COLORS.text,
    maxHeight: 90,
  },
  inputFieldAnnouncement: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  inputFieldRTL: {
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: '#E5E7EB',
  },
  sendBtnAnnouncement: {
    backgroundColor: '#D97706',
  },
  actionModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  actionModalContent: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: SPACING.xs,
    ...SHADOWS.md,
  },
  actionModalHeader: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingBottom: SPACING.xs,
    marginBottom: SPACING.xs,
  },
  actionModalTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  actionModalSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: RADIUS.md,
  },
  actionBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
  },
  actionCancelBtn: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    marginTop: SPACING.xs,
    justifyContent: 'center',
  },
  actionCancelBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
});
