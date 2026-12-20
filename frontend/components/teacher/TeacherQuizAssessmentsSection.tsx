import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';

export interface TeacherQuizResult {
  id: string;
  user_id: string;
  student_name?: string;
  category: string;
  course_id?: string;
  score: number;
  total: number;
  percentage: number;
  passed: boolean;
  submittedAt?: any;
  created_at?: any;
  teacher_notes?: string;
  feedback?: string;
  reviewed_at?: any;
  reviewed_by?: string;
}

export interface TeacherQuizAssessmentsSharedStyles {
  sectionContainer: StyleProp<ViewStyle>;
  sectionHeaderRow: StyleProp<ViewStyle>;
  sectionTitle: StyleProp<TextStyle>;
  sectionSubtitle: StyleProp<TextStyle>;
  countBadge: StyleProp<ViewStyle>;
  countBadgeText: StyleProp<TextStyle>;
  allClearCard: StyleProp<ViewStyle>;
  allClearTitle: StyleProp<TextStyle>;
  allClearSubtitle: StyleProp<TextStyle>;
}

export interface TeacherQuizAssessmentsSectionProps {
  quizResults: TeacherQuizResult[];
  loadingQuizzes: boolean;
  onSelectResult: (result: TeacherQuizResult) => void;
  sharedStyles: TeacherQuizAssessmentsSharedStyles;
}

export function TeacherQuizAssessmentsSection({
  quizResults,
  loadingQuizzes,
  onSelectResult,
  sharedStyles,
}: TeacherQuizAssessmentsSectionProps) {
  return (
    <View style={sharedStyles.sectionContainer}>
      <View style={sharedStyles.sectionHeaderRow}>
        <View>
          <Text style={sharedStyles.sectionTitle}>Recent Quiz Assessments</Text>
          <Text style={sharedStyles.sectionSubtitle}>Performance across assigned courses</Text>
        </View>
        <View style={sharedStyles.countBadge}>
          <Text style={sharedStyles.countBadgeText}>{quizResults.length}</Text>
        </View>
      </View>

      {loadingQuizzes ? (
        <ActivityIndicator size="small" color={COLORS.primary} style={{ marginVertical: 16 }} />
      ) : quizResults.length > 0 ? (
        quizResults.map((qr) => {
          const dateStr = qr.created_at?.toDate
            ? qr.created_at.toDate().toLocaleDateString()
            : qr.submittedAt
            ? new Date(qr.submittedAt).toLocaleDateString()
            : 'Recent';

          return (
            <View key={qr.id} style={styles.quizResultCard}>
              <View style={styles.quizResultHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.quizStudentName} numberOfLines={1}>
                    {qr.student_name || `Student (${qr.user_id.slice(0, 6).toUpperCase()})`}
                  </Text>
                  <Text style={styles.quizCategoryName} numberOfLines={1}>
                    {qr.category}
                  </Text>
                </View>

                <View
                  style={[
                    styles.quizStatusBadge,
                    { backgroundColor: qr.passed ? '#ECFDF5' : '#FEF2F2' },
                  ]}
                >
                  <Ionicons
                    name={qr.passed ? 'checkmark-circle' : 'alert-circle'}
                    size={12}
                    color={qr.passed ? '#059669' : '#DC2626'}
                  />
                  <Text
                    style={[
                      styles.quizStatusText,
                      { color: qr.passed ? '#059669' : '#DC2626' },
                    ]}
                  >
                    {qr.passed ? 'Passed' : 'Needs Rev.'}
                  </Text>
                </View>
              </View>

              <View style={styles.quizMetricsRow}>
                <View style={styles.quizMetricItem}>
                  <Text style={styles.quizMetricLabel}>SCORE</Text>
                  <Text style={styles.quizMetricValue}>
                    {qr.score}/{qr.total}
                  </Text>
                </View>
                <View style={styles.quizMetricItem}>
                  <Text style={styles.quizMetricLabel}>PERCENTAGE</Text>
                  <Text
                    style={[
                      styles.quizMetricValue,
                      { color: qr.passed ? '#059669' : '#DC2626' },
                    ]}
                  >
                    {qr.percentage}%
                  </Text>
                </View>
                <View style={styles.quizMetricItem}>
                  <Text style={styles.quizMetricLabel}>DATE</Text>
                  <Text style={styles.quizMetricValue}>{dateStr}</Text>
                </View>
              </View>

              {qr.teacher_notes ? (
                <View style={styles.feedbackPreview}>
                  <Ionicons name="chatbubble-ellipses-outline" size={12} color="#4B5563" />
                  <Text style={styles.feedbackPreviewText} numberOfLines={1}>
                    Note: {qr.teacher_notes}
                  </Text>
                </View>
              ) : null}

              <TouchableOpacity
                style={styles.viewQuizDetailBtn}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={`${qr.teacher_notes ? 'View or edit feedback' : 'Add teacher feedback'} for ${qr.student_name || 'student'} on ${qr.category}`}
                onPress={() => onSelectResult(qr)}
              >
                <Ionicons name="create-outline" size={14} color={COLORS.primary} />
                <Text style={styles.viewQuizDetailText}>
                  {qr.teacher_notes ? 'View / Edit Feedback' : 'Add Teacher Feedback'}
                </Text>
              </TouchableOpacity>
            </View>
          );
        })
      ) : (
        <View style={sharedStyles.allClearCard}>
          <Ionicons name="school-outline" size={32} color="#9CA3AF" />
          <Text style={sharedStyles.allClearTitle}>No Quiz Results Found</Text>
          <Text style={sharedStyles.allClearSubtitle}>
            No student quiz assessments recorded for your assigned courses yet.
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  quizResultCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },
  quizResultHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  quizStudentName: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  quizCategoryName: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  quizStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    gap: 4,
  },
  quizStatusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  quizMetricsRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.sm,
    padding: 8,
    marginTop: 4,
    marginBottom: 8,
    justifyContent: 'space-around',
  },
  quizMetricItem: {
    alignItems: 'center',
  },
  quizMetricLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textSecondary,
    letterSpacing: 0.5,
  },
  quizMetricValue: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textMain,
    marginTop: 2,
  },
  feedbackPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginBottom: 8,
    gap: 6,
    borderLeftWidth: 2,
    borderLeftColor: COLORS.primary,
  },
  feedbackPreviewText: {
    fontSize: 11,
    color: '#4B5563',
    fontStyle: 'italic',
    flex: 1,
  },
  viewQuizDetailBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    backgroundColor: '#ECFDF5',
    gap: 6,
    borderWidth: 1,
    borderColor: '#D1FAE5',
  },
  viewQuizDetailText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
});
