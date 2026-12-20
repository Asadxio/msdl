import React from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '@/constants/theme';

export interface TeacherQuizFeedbackModalProps {
  result: any | null;
  teacherNoteInput: string;
  savingNote: boolean;
  onChangeNote: (text: string) => void;
  onClose: () => void;
  onSave: () => void;
  styles: any;
}

export const TeacherQuizFeedbackModal = React.memo(function TeacherQuizFeedbackModal({
  result,
  teacherNoteInput,
  savingNote,
  onChangeNote,
  onClose,
  onSave,
  styles,
}: TeacherQuizFeedbackModalProps) {
  return (
    <Modal visible={!!result} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalContent}>
          <View style={styles.modalHeader}>
            <View>
              <Text style={styles.modalTitle}>Quiz Assessment</Text>
              <Text style={styles.modalSubtitle}>Student Academic Performance</Text>
            </View>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close quiz assessment modal"
            >
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          {result && (
            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }}>
              <View style={styles.modalInfoBox}>
                <Text style={styles.modalLabel}>STUDENT</Text>
                <Text style={styles.modalValue}>
                  {result.student_name || 'Student'} (UID: #{String(result.user_id || '').slice(0, 8)})
                </Text>

                <Text style={[styles.modalLabel, { marginTop: 8 }]}>ASSESSMENT CATEGORY</Text>
                <Text style={styles.modalValue}>{result.category}</Text>

                <View style={styles.modalStatRow}>
                  <View>
                    <Text style={styles.modalLabel}>SCORE</Text>
                    <Text style={styles.modalStatNum}>
                      {result.score} / {result.total}
                    </Text>
                  </View>
                  <View>
                    <Text style={styles.modalLabel}>PERCENTAGE</Text>
                    <Text
                      style={[
                        styles.modalStatNum,
                        { color: result.passed ? '#059669' : '#DC2626' },
                      ]}
                    >
                      {result.percentage}%
                    </Text>
                  </View>
                  <View>
                    <Text style={styles.modalLabel}>RESULT</Text>
                    <Text
                      style={[
                        styles.modalStatNum,
                        { color: result.passed ? '#059669' : '#DC2626' },
                      ]}
                    >
                      {result.passed ? 'PASSED' : 'REVISION'}
                    </Text>
                  </View>
                </View>
              </View>

              <View style={{ marginTop: 12 }}>
                <Text style={styles.modalLabel}>TEACHER ACADEMIC NOTES & FEEDBACK</Text>
                <Text style={styles.noteInstructions}>
                  Provide constructive feedback, study tips, or required revision areas for this student.
                </Text>
                <TextInput
                  style={styles.teacherNoteInput}
                  placeholder="e.g. Excellent grasp of tajweed rules. Review questions 3 and 7 on makharij."
                  placeholderTextColor="#9CA3AF"
                  multiline
                  numberOfLines={4}
                  value={teacherNoteInput}
                  onChangeText={onChangeNote}
                />
              </View>

              {result.reviewed_by ? (
                <Text style={styles.reviewedMetaText}>
                  Last reviewed by: {result.reviewed_by}
                </Text>
              ) : null}

              <TouchableOpacity
                style={[styles.saveNoteBtn, savingNote && { opacity: 0.7 }]}
                disabled={savingNote}
                onPress={onSave}
                accessibilityRole="button"
                accessibilityLabel="Save academic feedback"
              >
                {savingNote ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <>
                    <Ionicons name="save-outline" size={16} color="#fff" />
                    <Text style={styles.saveNoteBtnText}>Save Academic Feedback</Text>
                  </>
                )}
              </TouchableOpacity>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
});
