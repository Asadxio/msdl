import React from 'react';
import { I18nManager, View, Text, StyleSheet, TouchableOpacity, Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SHADOWS, SPACING } from '@/constants/theme';
import { useDesignTokens } from '@/theme/designSystem';
import { useLanguage } from '@/context/LanguageContext';
import { UserProfile } from '@/context/AuthContext';
import { useActiveOrganization } from '@/lib/tenantContext';
import { DashboardHeroSkeleton, ProgressIndicator } from '@/components/ui';
import {
  getStudentRoleBadgeTag,
  getTeacherRoleBadgeTag,
} from '@/lib/studentLabels';

interface ResumeLearningInfo {
  courseId: string;
  courseName: string;
  lessonId: string;
  lessonTitle: string;
}

interface StudentLearningCardProps {
  profile: UserProfile | null;
  resumeCourseName?: string;
  totalLessons?: number;
  lessonsDone?: number;
  completionPercent?: number;
  coursesCount?: number;
  resume?: ResumeLearningInfo | null;
  isLessonPending?: boolean;
  dataLoading?: boolean;
  pulseAnim?: Animated.Value;
}

export function StudentLearningCard({
  profile,
  resumeCourseName,
  totalLessons = 0,
  lessonsDone = 0,
  completionPercent = 0,
  coursesCount = 1,
  resume,
  isLessonPending = false,
  dataLoading = false,
  pulseAnim,
}: StudentLearningCardProps) {
  const router = useRouter();
  const { activeOrgId } = useActiveOrganization();
  const { colors, isDark } = useDesignTokens();
  const { isRTL } = useLanguage();
  const rtlActive = isRTL || Boolean(I18nManager?.isRTL);
  const forwardArrow = rtlActive ? 'arrow-back' : 'arrow-forward';
  const primaryAccent = isDark ? colors.goldBright : colors.primary;

  const roleLabel =
    profile?.role === 'super_admin' || profile?.founder
      ? 'ADMINISTRATOR'
      : profile?.role === 'teacher' || profile?.role === 'assistant_teacher'
        ? getTeacherRoleBadgeTag(profile?.gender, activeOrgId)
        : getStudentRoleBadgeTag(profile?.gender, activeOrgId);

  const courseDisplay =
    resume?.courseName ||
    resumeCourseName ||
    (coursesCount > 0 ? 'Darse Nizami & Classical Studies' : 'Islamic Scholarship');

  const hasLessons = totalLessons > 0;
  const safePercent = Math.min(100, Math.max(0, completionPercent));

  return (
    <View
      style={[
        styles.cardContainer,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      {/* Streamlined Learning Header (no repeated avatar/name from Home Header) */}
      <View style={styles.headerRow}>
        <View style={styles.statusCol}>
          <View style={styles.statusRow}>
            <Text style={[styles.myLearningEyebrow, { color: colors.textMuted }]}>
              CONTINUE LEARNING
            </Text>
            <View
              style={[
                styles.activePill,
                { backgroundColor: isDark ? colors.emeraldTint : 'rgba(7, 91, 73, 0.08)' },
              ]}
            >
              <View style={[styles.activeDot, { backgroundColor: primaryAccent }]} />
              <Text style={[styles.activeText, { color: primaryAccent }]}>Active</Text>
            </View>
          </View>
          <Text style={[styles.roleTag, { color: colors.goldText }]} numberOfLines={1}>
            {roleLabel}
          </Text>
        </View>

        <TouchableOpacity
          style={[
            styles.profileBtn,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
          onPress={() => router.push('/(tabs)/about')}
          accessibilityRole="button"
          accessibilityLabel="Open Student Profile"
          activeOpacity={0.8}
        >
          <Ionicons name="person-circle-outline" size={22} color={primaryAccent} />
        </TouchableOpacity>
      </View>

      {dataLoading ? (
        <DashboardHeroSkeleton />
      ) : resume ? (
        <>
          <TouchableOpacity
            style={[
              styles.courseMetaBox,
              {
                backgroundColor: isDark ? colors.surfaceAlt : '#FCFBF7',
                borderColor: isDark ? colors.border : '#EFECE2',
              },
            ]}
            onPress={() => router.push(`/course/${resume.courseId}` as any)}
            accessibilityRole="button"
            accessibilityLabel={`Continue ${resume.courseName}, lesson ${resume.lessonTitle}`}
            activeOpacity={0.85}
          >
            <View style={styles.courseIconBox}>
              <Ionicons name="play" size={16} color="#D8C28A" />
              {isLessonPending && pulseAnim && (
                <Animated.View style={[styles.pendingPulseDot, { opacity: pulseAnim }]} />
              )}
            </View>
            <View style={styles.courseTextCol}>
              <Text style={[styles.courseTitle, { color: colors.textMain }]} numberOfLines={1}>
                {courseDisplay}
              </Text>
              <Text style={[styles.courseSubtitle, { color: colors.textMuted }]} numberOfLines={1}>
                {resume.lessonTitle}
              </Text>
              {isLessonPending && (
                <Text style={[styles.pendingLessonLabel, { color: colors.warning }]}>
                  Sabaq mukammal nahi hua
                </Text>
              )}
            </View>
            <View style={[styles.percentBadge, { backgroundColor: colors.primary }]}>
              <Text style={styles.percentText}>{hasLessons ? `${safePercent}%` : 'Enrolled'}</Text>
            </View>
          </TouchableOpacity>

          <View style={styles.progressContainer}>
            <ProgressIndicator
              value={hasLessons ? safePercent : 0}
              height={7}
              color={colors.primary}
              trackColor={colors.border}
              accessibilityLabel={
                hasLessons
                  ? `${courseDisplay} progress: ${lessonsDone} of ${totalLessons} lessons completed`
                  : `${courseDisplay} progress`
              }
            />
            <Text style={[styles.progressMetaText, { color: colors.textMuted }]}>
              {hasLessons
                ? `${lessonsDone}/${totalLessons} Lessons (${safePercent}%)`
                : 'Ready to continue study track'}
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.primaryCtaBtn, { backgroundColor: colors.primary }]}
            onPress={() => router.push(`/course/${resume.courseId}` as any)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Continue Learning"
          >
            <Text style={styles.primaryCtaText}>Continue Learning</Text>
            <Ionicons name={forwardArrow} size={15} color="#FFFFFF" />
          </TouchableOpacity>
        </>
      ) : (
        <>
          <View
            style={[
              styles.courseMetaBox,
              {
                backgroundColor: isDark ? colors.surfaceAlt : '#FCFBF7',
                borderColor: isDark ? colors.border : '#EFECE2',
              },
            ]}
          >
            <View style={styles.courseIconBox}>
              <Ionicons name="school" size={18} color="#D8C28A" />
            </View>
            <View style={styles.courseTextCol}>
              <Text style={[styles.courseTitle, { color: colors.textMain }]} numberOfLines={1}>
                {resumeCourseName ||
                  (coursesCount > 0 ? `${coursesCount} Courses Available` : 'Course Catalog')}
              </Text>
              <Text style={[styles.courseSubtitle, { color: colors.textMuted }]}>
                {hasLessons ? `${totalLessons} Lessons Enrolled` : 'Browse catalog to enroll'}
              </Text>
            </View>
            <View style={[styles.percentBadge, { backgroundColor: colors.primary }]}>
              <Text style={styles.percentText}>{hasLessons ? `${safePercent}%` : 'Catalog'}</Text>
            </View>
          </View>

          <View style={styles.progressContainer}>
            <ProgressIndicator
              value={hasLessons ? safePercent : 0}
              height={7}
              color={colors.primary}
              trackColor={colors.border}
              accessibilityLabel={
                hasLessons
                  ? `Learning progress: ${lessonsDone} of ${totalLessons} lessons completed`
                  : 'Learning progress'
              }
            />
            <Text style={[styles.progressMetaText, { color: colors.textMuted }]}>
              {hasLessons
                ? `${lessonsDone} of ${totalLessons} Lessons Completed`
                : 'Ready to continue study track'}
            </Text>
          </View>

          <View style={[styles.emptyJourneyBox, { borderTopColor: colors.border }]}>
            <Text style={[styles.emptyJourneyTitle, { color: colors.textMain }]}>
              Start Your Journey
            </Text>
            <Text style={[styles.emptyJourneySubtitle, { color: colors.textMuted }]}>
              Explore our structured curriculum and enroll today.
            </Text>
            <TouchableOpacity
              style={[styles.primaryCtaBtn, { backgroundColor: colors.primary }]}
              onPress={() => router.push('/(tabs)/courses')}
              accessibilityRole="button"
              accessibilityLabel="Explore Courses"
              activeOpacity={0.85}
            >
              <Text style={styles.primaryCtaText}>Explore Courses</Text>
              <Ionicons name={forwardArrow} size={15} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    borderRadius: 20,
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    padding: SPACING.md,
    borderWidth: 1,
    ...SHADOWS.premiumCard,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  statusCol: {
    flex: 1,
    minWidth: 0,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  myLearningEyebrow: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  activePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  activeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  activeText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  roleTag: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
    letterSpacing: 0.5,
  },
  profileBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  courseMetaBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    padding: 10,
    marginTop: 10,
    borderWidth: 1,
    gap: 10,
  },
  courseIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#043C32',
    alignItems: 'center',
    justifyContent: 'center',
  },
  courseTextCol: {
    flex: 1,
    minWidth: 0,
  },
  courseTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  courseSubtitle: {
    fontSize: 12.5,
    marginTop: 1,
  },
  percentBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  percentText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  progressContainer: {
    marginTop: 10,
    gap: 6,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  progressMetaText: {
    fontSize: 12,
    fontWeight: '500',
  },
  pendingPulseDot: {
    position: 'absolute',
    top: -2,
    end: -2,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#F59E0B',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  pendingLessonLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  primaryCtaBtn: {
    marginTop: 12,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 16,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryCtaText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  emptyJourneyBox: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  emptyJourneyTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  emptyJourneySubtitle: {
    fontSize: 13.5,
    lineHeight: 20,
    marginTop: 3,
  },
  skeletonWrap: {
    marginTop: 14,
    gap: 8,
  },
  skeletonLineWide: {
    height: 14,
    width: '72%',
    borderRadius: 6,
  },
  skeletonLineNarrow: {
    height: 11,
    width: '48%',
    borderRadius: 6,
  },
  skeletonTrack: {
    height: 8,
    width: '100%',
    borderRadius: 4,
    marginTop: 4,
  },
});
