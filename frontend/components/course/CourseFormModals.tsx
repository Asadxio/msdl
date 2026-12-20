import React from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { COLORS, RADIUS, SPACING } from '@/constants/theme';
import { type AudioLesson } from '@/lib/audioLessons';

export interface CourseFormModalsProps {
  // Submit Assignment Modal
  submissionModalVisible: boolean;
  submissionText: string;
  externalFileUrl: string;
  submittingAssignment: boolean;
  onChangeSubmissionText: (text: string) => void;
  onChangeExternalFileUrl: (text: string) => void;
  onCloseSubmissionModal: () => void;
  onSubmitAssignment: () => void;
  // Review Submission Modal
  reviewModalVisible: boolean;
  reviewFeedback: string;
  reviewGrade: string;
  reviewing: boolean;
  onChangeReviewFeedback: (text: string) => void;
  onChangeReviewGrade: (text: string) => void;
  onCloseReviewModal: () => void;
  onReviewSubmission: () => void;
  // Upload / Edit Audio Lesson Modal
  audioLessonModalVisible: boolean;
  editingAudioLesson: AudioLesson | null;
  audioTitle: string;
  audioDescription: string;
  audioUrlInput: string;
  audioUploadError: string;
  audioUploading: boolean;
  onChangeAudioTitle: (text: string) => void;
  onChangeAudioDescription: (text: string) => void;
  onChangeAudioUrlInput: (text: string) => void;
  onCloseAudioLessonModal: () => void;
  onSaveAudioLesson: () => void;
}

export function CourseFormModals({
  submissionModalVisible,
  submissionText,
  externalFileUrl,
  submittingAssignment,
  onChangeSubmissionText,
  onChangeExternalFileUrl,
  onCloseSubmissionModal,
  onSubmitAssignment,
  reviewModalVisible,
  reviewFeedback,
  reviewGrade,
  reviewing,
  onChangeReviewFeedback,
  onChangeReviewGrade,
  onCloseReviewModal,
  onReviewSubmission,
  audioLessonModalVisible,
  editingAudioLesson,
  audioTitle,
  audioDescription,
  audioUrlInput,
  audioUploadError,
  audioUploading,
  onChangeAudioTitle,
  onChangeAudioDescription,
  onChangeAudioUrlInput,
  onCloseAudioLessonModal,
  onSaveAudioLesson,
}: CourseFormModalsProps) {
  return (
    <>
      <Modal
        visible={submissionModalVisible}
        transparent
        animationType="slide"
        onRequestClose={onCloseSubmissionModal}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Submit Assignment</Text>
            <TextInput
              style={[styles.modalInput, styles.modalTextArea]}
              value={submissionText}
              onChangeText={onChangeSubmissionText}
              placeholder="Write your answer..."
              multiline
            />

            <TextInput
              style={styles.modalInput}
              value={externalFileUrl}
              onChangeText={onChangeExternalFileUrl}
              placeholder="Or paste PDF/Image URL"
              autoCapitalize="none"
            />
            <View style={styles.modalActionRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                accessibilityRole="button"
                accessibilityLabel="Cancel assignment submission"
                onPress={onCloseSubmissionModal}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalSubmitBtn}
                accessibilityRole="button"
                accessibilityLabel="Submit assignment"
                accessibilityState={{ disabled: submittingAssignment, busy: submittingAssignment }}
                onPress={onSubmitAssignment}
                disabled={submittingAssignment}
              >
                {submittingAssignment ? (
                  <ActivityIndicator size="small" color={COLORS.primary} />
                ) : (
                  <Text style={styles.modalSubmitText}>Submit</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={reviewModalVisible}
        transparent
        animationType="slide"
        onRequestClose={onCloseReviewModal}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Review Submission</Text>
            <TextInput
              style={[styles.modalInput, styles.modalTextArea]}
              value={reviewFeedback}
              onChangeText={onChangeReviewFeedback}
              placeholder="Write feedback..."
              multiline
            />
            <TextInput
              style={styles.modalInput}
              value={reviewGrade}
              onChangeText={onChangeReviewGrade}
              placeholder="Marks / Grade (optional)"
            />
            <View style={styles.modalActionRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                accessibilityRole="button"
                accessibilityLabel="Cancel submission review"
                onPress={onCloseReviewModal}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalSubmitBtn}
                accessibilityRole="button"
                accessibilityLabel="Save review feedback"
                accessibilityState={{ disabled: reviewing, busy: reviewing }}
                onPress={onReviewSubmission}
                disabled={reviewing}
              >
                {reviewing ? (
                  <ActivityIndicator size="small" color={COLORS.primary} />
                ) : (
                  <Text style={styles.modalSubmitText}>Save Review</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={audioLessonModalVisible}
        transparent
        animationType="slide"
        onRequestClose={onCloseAudioLessonModal}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{editingAudioLesson ? 'Edit Audio Lesson' : 'Upload Audio Lesson'}</Text>
            <TextInput
              style={styles.modalInput}
              value={audioTitle}
              onChangeText={onChangeAudioTitle}
              placeholder="Lesson title"
              placeholderTextColor={COLORS.textMuted}
            />
            <TextInput
              style={[styles.modalInput, styles.modalTextArea]}
              value={audioDescription}
              onChangeText={onChangeAudioDescription}
              placeholder="Description (optional)"
              placeholderTextColor={COLORS.textMuted}
              multiline
            />
            {!editingAudioLesson ? (
              <TextInput
                style={styles.modalInput}
                value={audioUrlInput}
                onChangeText={onChangeAudioUrlInput}
                placeholder="Paste external audio URL..."
                placeholderTextColor={COLORS.textMuted}
                autoCapitalize="none"
              />
            ) : null}
            {audioUploadError ? (
              <View style={styles.retryBox}>
                <Text style={styles.errorTextSmall}>{audioUploadError}</Text>
              </View>
            ) : null}
            <View style={styles.modalActionRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                accessibilityRole="button"
                accessibilityLabel="Cancel audio lesson upload"
                accessibilityState={{ disabled: audioUploading }}
                onPress={onCloseAudioLessonModal}
                disabled={audioUploading}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalSubmitBtn}
                accessibilityRole="button"
                accessibilityLabel={editingAudioLesson ? 'Save audio lesson changes' : 'Upload audio lesson'}
                accessibilityState={{ disabled: audioUploading, busy: audioUploading }}
                onPress={onSaveAudioLesson}
                disabled={audioUploading}
              >
                {audioUploading ? (
                  <ActivityIndicator size="small" color={COLORS.primary} />
                ) : (
                  <Text style={styles.modalSubmitText}>{editingAudioLesson ? 'Save' : 'Upload'}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  retryBox: { gap: 8 },
  errorTextSmall: { color: COLORS.error, fontSize: 12, fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.md,
    gap: 10,
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: COLORS.textMain },
  modalInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: 10,
    color: COLORS.textMain,
    backgroundColor: COLORS.surfaceAlt,
  },
  modalTextArea: { minHeight: 90, textAlignVertical: 'top' },
  modalActionRow: { flexDirection: 'row', gap: 10 },
  modalCancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingVertical: 11,
    alignItems: 'center',
  },
  modalCancelText: { color: COLORS.textMain, fontWeight: '700' },
  modalSubmitBtn: {
    flex: 1,
    backgroundColor: COLORS.goldBg,
    borderRadius: RADIUS.full,
    paddingVertical: 11,
    alignItems: 'center',
  },
  modalSubmitText: { color: COLORS.goldText, fontWeight: '700' },
});
