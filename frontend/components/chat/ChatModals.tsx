import React from 'react';
import { Modal, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '@/constants/theme';

const QUICK_REACTIONS = ['🤲', '❤️', 'جزاک اللہ', 'ماشاء اللہ', 'آمین', 'الحمد للہ', '✅'];

export interface ChatModalsProps {
  showChatOptions: boolean;
  isMuted: boolean;
  isDirectChat: boolean;
  bottomInset: number;
  onCloseChatOptions: () => void;
  onRefreshMessages: () => void;
  onToggleMute: () => void;
  onBlockUser: () => void;
  actionTarget: any | null;
  currentUserId?: string;
  isAdmin: boolean;
  onCloseActionSheet: () => void;
  onToggleReaction: (target: any, emoji: string) => void;
  onReply: (target: any) => void;
  onDeleteForMe: (target: any) => void;
  onCopyText: (target: any) => void;
  onUnsendForEveryone: (target: any) => void;
  onReportMessage: (target: any) => void;
  showAttachments: boolean;
  onCloseAttachments: () => void;
  onPickImage: () => void;
  onPickDocument: () => void;
  previewImageUrl: string | null;
  onClosePreviewImage: () => void;
  styles: any;
}

export const ChatModals = React.memo(function ChatModals({
  showChatOptions,
  isMuted,
  isDirectChat,
  bottomInset,
  onCloseChatOptions,
  onRefreshMessages,
  onToggleMute,
  onBlockUser,
  actionTarget,
  currentUserId,
  isAdmin,
  onCloseActionSheet,
  onToggleReaction,
  onReply,
  onDeleteForMe,
  onCopyText,
  onUnsendForEveryone,
  onReportMessage,
  showAttachments,
  onCloseAttachments,
  onPickImage,
  onPickDocument,
  previewImageUrl,
  onClosePreviewImage,
  styles,
}: ChatModalsProps) {
  return (
    <>
      <Modal
        visible={showChatOptions}
        transparent
        animationType="fade"
        onRequestClose={onCloseChatOptions}
      >
        <TouchableOpacity
          style={styles.menuModalBackdrop}
          activeOpacity={1}
          onPress={onCloseChatOptions}
          accessibilityRole="button"
          accessibilityLabel="Close chat options menu"
        >
          <View style={[styles.menuModalContent, { paddingBottom: Math.max(bottomInset, 16) }]}>
            <View style={styles.menuModalHandle} />
            <Text style={styles.menuModalTitle}>Chat Options</Text>

            <TouchableOpacity
              style={styles.menuOptionRow}
              accessibilityRole="button"
              accessibilityLabel="Refresh messages"
              onPress={() => {
                onCloseChatOptions();
                onRefreshMessages();
              }}
            >
              <Ionicons name="refresh" size={20} color={COLORS.primary} style={styles.menuOptionIcon} />
              <Text style={styles.menuOptionText}>Refresh Messages</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuOptionRow}
              accessibilityRole="button"
              accessibilityLabel={isMuted ? 'Unmute notifications for this chat' : 'Mute notifications for this chat'}
              onPress={() => {
                onCloseChatOptions();
                onToggleMute();
              }}
            >
              <Ionicons
                name={isMuted ? 'notifications-off-outline' : 'notifications-outline'}
                size={20}
                color={COLORS.primary}
                style={styles.menuOptionIcon}
              />
              <Text style={styles.menuOptionText}>
                {isMuted ? 'Unmute Notifications' : 'Mute Notifications'}
              </Text>
            </TouchableOpacity>

            {isDirectChat && (
              <TouchableOpacity
                style={[styles.menuOptionRow, { borderBottomWidth: 0 }]}
                accessibilityRole="button"
                accessibilityLabel="Block user"
                onPress={() => {
                  onCloseChatOptions();
                  onBlockUser();
                }}
              >
                <Ionicons name="ban-outline" size={20} color="#B3261E" style={styles.menuOptionIcon} />
                <Text style={[styles.menuOptionText, { color: '#B3261E' }]}>Block User</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.menuCancelBtn}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              onPress={onCloseChatOptions}
            >
              <Text style={styles.menuCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal
        visible={!!actionTarget}
        transparent
        animationType="fade"
        onRequestClose={onCloseActionSheet}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={onCloseActionSheet}
          accessibilityRole="button"
          accessibilityLabel="Close message actions"
        >
          <View style={styles.actionSheetContainer}>
            <View style={styles.reactionsBar}>
              {QUICK_REACTIONS.map((emoji) => (
                <TouchableOpacity
                  key={emoji}
                  style={styles.reactionBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`React with ${emoji}`}
                  hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                  onPress={() => {
                    if (actionTarget) {
                      onToggleReaction(actionTarget, emoji);
                      onCloseActionSheet();
                    }
                  }}
                >
                  <Text style={styles.reactionBtnEmoji}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.actionOptionsList}>
              <TouchableOpacity
                style={styles.actionOptionRow}
                accessibilityRole="button"
                accessibilityLabel="Reply to message"
                onPress={() => {
                  if (actionTarget) onReply(actionTarget);
                  onCloseActionSheet();
                }}
              >
                <Ionicons name="arrow-undo-outline" size={20} color={COLORS.textMain} />
                <Text style={styles.actionOptionText}>Reply</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.actionOptionRow}
                accessibilityRole="button"
                accessibilityLabel="Delete message for me"
                onPress={() => {
                  if (actionTarget) onDeleteForMe(actionTarget);
                  onCloseActionSheet();
                }}
              >
                <Ionicons name="trash-outline" size={20} color={COLORS.textMain} />
                <Text style={styles.actionOptionText}>Delete for me</Text>
              </TouchableOpacity>

              {actionTarget && !!actionTarget.text && !actionTarget.is_deleted && (
                <TouchableOpacity
                  style={styles.actionOptionRow}
                  accessibilityRole="button"
                  accessibilityLabel="Copy message text"
                  onPress={() => {
                    const target = actionTarget;
                    onCloseActionSheet();
                    onCopyText(target);
                  }}
                >
                  <Ionicons name="copy-outline" size={20} color={COLORS.textMain} />
                  <Text style={styles.actionOptionText}>Copy text</Text>
                </TouchableOpacity>
              )}

              {actionTarget && (actionTarget.sender_id === currentUserId || isAdmin) && !actionTarget.localOnly && (
                <TouchableOpacity
                  style={styles.actionOptionRow}
                  accessibilityRole="button"
                  accessibilityLabel="Delete message for everyone"
                  onPress={() => {
                    if (actionTarget) onUnsendForEveryone(actionTarget);
                    onCloseActionSheet();
                  }}
                >
                  <Ionicons name="trash-bin-outline" size={20} color="#B3261E" />
                  <Text style={[styles.actionOptionText, { color: '#B3261E' }]}>Delete for everyone</Text>
                </TouchableOpacity>
              )}

              {actionTarget && actionTarget.sender_id !== currentUserId && (
                <TouchableOpacity
                  style={styles.actionOptionRow}
                  accessibilityRole="button"
                  accessibilityLabel="Report message"
                  onPress={() => {
                    const target = actionTarget;
                    onCloseActionSheet();
                    onReportMessage(target);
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

      <Modal
        visible={showAttachments}
        transparent
        animationType="slide"
        onRequestClose={onCloseAttachments}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={onCloseAttachments}
          accessibilityRole="button"
          accessibilityLabel="Close attachment picker"
        >
          <View style={styles.attachmentDrawer}>
            <Text style={styles.attachmentDrawerTitle}>Share Content</Text>
            <View style={styles.attachmentOptionsRow}>
              <TouchableOpacity
                style={styles.attachmentOptionBtn}
                accessibilityRole="button"
                accessibilityLabel="Share photos"
                onPress={onPickImage}
              >
                <View style={[styles.attachmentOptionIcon, { backgroundColor: '#E0E7FF' }]}>
                  <Ionicons name="images" size={24} color="#4F46E5" />
                </View>
                <Text style={styles.attachmentOptionLabel}>Photos</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.attachmentOptionBtn}
                accessibilityRole="button"
                accessibilityLabel="Share document"
                onPress={onPickDocument}
              >
                <View style={[styles.attachmentOptionIcon, { backgroundColor: '#FEF3C7' }]}>
                  <Ionicons name="document-text" size={24} color="#D97706" />
                </View>
                <Text style={styles.attachmentOptionLabel}>Document</Text>
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal
        visible={!!previewImageUrl}
        transparent
        animationType="fade"
        onRequestClose={onClosePreviewImage}
      >
        <View style={styles.previewModalBackdrop}>
          <TouchableOpacity
            style={styles.previewModalCloseBtn}
            onPress={onClosePreviewImage}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Close image preview"
          >
            <Ionicons name="close" size={28} color="#fff" />
          </TouchableOpacity>
          {previewImageUrl && (
            <Image
              source={{ uri: previewImageUrl }}
              style={styles.previewModalImage}
              contentFit="contain"
              cachePolicy="memory-disk"
              accessibilityLabel="Full size chat image preview"
            />
          )}
        </View>
      </Modal>
    </>
  );
});
