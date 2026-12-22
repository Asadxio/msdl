import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDesignTokens } from '@/theme/designSystem';
import { computeCourseMilestones } from '@/lib/courseMilestones';

export interface CourseMilestoneCardProps {
  isEnrolled: boolean;
  totalLessons: number;
  progressMap: Record<string, { completed?: boolean; quizCompleted?: boolean }> | null | undefined;
  courseLessonIds?: Set<string> | string[];
}

export const CourseMilestoneCard = React.memo(function CourseMilestoneCard({
  isEnrolled,
  totalLessons,
  progressMap,
  courseLessonIds,
}: CourseMilestoneCardProps) {
  const { colors, radius, typography } = useDesignTokens();
  const summary = computeCourseMilestones({ isEnrolled, totalLessons, progressMap, courseLessonIds });

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radius.lg,
        },
      ]}
      accessibilityLabel={`Course completion milestones, ${summary.completionPercent} percent complete. Next step: ${summary.nextStepLabel}`}
    >
      <View style={styles.headerRow}>
        <View style={[styles.iconWrap, { backgroundColor: colors.goldBg }]}>
          <Ionicons
            name={summary.sanadReady ? 'ribbon' : 'flag-outline'}
            size={18}
            color={colors.goldText}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[typography.h3, { color: colors.textMain }]}>
            Sanad Pathway &amp; Milestones
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            Next: {summary.nextStepLabel}
          </Text>
        </View>
        <View style={[styles.pctPill, { backgroundColor: colors.emeraldTint }]}>
          <Text style={[styles.pctText, { color: colors.primary }]}>
            {summary.completionPercent}%
          </Text>
        </View>
      </View>

      <View style={styles.stepsList}>
        {summary.steps.map((step) => (
          <View key={step.id} style={[styles.stepRow, { borderTopColor: colors.border }]}>
            <Ionicons
              name={step.completed ? 'checkmark-circle' : 'ellipse-outline'}
              size={18}
              color={step.completed ? colors.primary : colors.textMuted}
            />
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  typography.bodyMedium,
                  { color: step.completed ? colors.textMain : colors.textSecondary },
                ]}
              >
                {step.title}
              </Text>
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                {step.subtitle}
              </Text>
            </View>
            <Text
              style={[
                styles.stepBadge,
                { color: step.completed ? colors.primary : colors.textMuted },
              ]}
            >
              {step.progressText}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pctPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  pctText: {
    fontSize: 12,
    fontWeight: '800',
  },
  stepsList: {
    marginTop: 2,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderTopWidth: 1,
  },
  stepBadge: {
    fontSize: 11,
    fontWeight: '800',
  },
});
