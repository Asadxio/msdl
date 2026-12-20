import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '@/constants/theme';

export interface LiveClassAnnouncementModalProps {
  visible: boolean;
  announcementInput: string;
  hasPinnedAnnouncement: boolean;
  isUpdating: boolean;
  onChangeInput: (value: string) => void;
  onClose: () => void;
  onClear: () => void;
  onSave: () => void;
  styles: any;
}

export const LiveClassAnnouncementModal = React.memo(function LiveClassAnnouncementModal({
  visible,
  announcementInput,
  hasPinnedAnnouncement,
  isUpdating,
  onChangeInput,
  onClose,
  onClear,
  onSave,
  styles,
}: LiveClassAnnouncementModalProps) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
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
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close announcement modal"
            >
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={styles.announcementInputContainer}>
            <TextInput
              style={styles.announcementTextInput}
              value={announcementInput}
              onChangeText={onChangeInput}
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
            {hasPinnedAnnouncement && (
              <TouchableOpacity
                style={[styles.clearAnnouncementBtn, isUpdating && { opacity: 0.6 }]}
                onPress={onClear}
                disabled={isUpdating}
                accessibilityRole="button"
                accessibilityLabel="Clear pinned classroom announcement"
                accessibilityState={{ disabled: isUpdating, busy: isUpdating }}
              >
                <Ionicons name="trash-outline" size={16} color="#DC2626" />
                <Text style={styles.clearAnnouncementBtnText}>Clear Banner</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.saveAnnouncementBtn, isUpdating && { opacity: 0.7 }]}
              onPress={onSave}
              disabled={isUpdating || announcementInput.trim().length === 0}
              accessibilityRole="button"
              accessibilityLabel="Broadcast announcement"
            >
              {isUpdating ? (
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
  );
});
