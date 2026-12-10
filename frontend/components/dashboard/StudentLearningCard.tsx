import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform, Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { UserProfile } from '@/context/AuthContext';
import { useActiveOrganization } from '@/lib/tenantContext';
import {
  getStudentRoleTitle,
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

  const studentName = profile?.name || getStudentRoleTitle(profile?.gender, activeOrgId);
  const roleLabel =
    profile?.role === 'super_admin' || profile?.founder
      ? 'ADMINISTRATOR'
      : profile?.role === 'teacher' || profile?.role === 'assistant_teacher'
      ? getTeacherRoleBadgeTag(profile?.gender, activeOrgId)
      : getStudentRoleBadgeTag(profile?.gender, activeOrgId);

  const courseDisplay = resume?.courseName || resumeCourseName || (coursesCount > 0 ? 'Darse Nizami & Classical Studies' : 'Islamic Scholarship');

  const hasLessons = totalLessons > 0;
  const safePercent = Math.min(100, Math.max(0, completionPercent));

  return (
    <View style={styles.cardContainer}>
      {/* Top Identity Header */}
      <View style={styles.headerRow}>
        <View style={styles.avatarWrap}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarText}>
              {studentName.charAt(0).toUpperCase()}
            </Text>
          </View>
          <View style={styles.onlineBadge} />
        </View>

        <View style={styles.studentInfoCol}>
          <View style={styles.statusRow}>
            <Text style={styles.myLearningEyebrow}>CONTINUE LEARNING</Text>
            <View style={styles.activePill}>
              <View style={styles.activeDot} />
              <Text style={styles.activeText}>Active</Text>
            </View>
          </View>
          <Text style={styles.studentName} numberOfLines={1} adjustsFontSizeToFit>
            {studentName}
          </Text>
          <Text style={styles.roleTag}>{roleLabel}</Text>
        </View>

        <TouchableOpacity
          style={styles.profileBtn}
          onPress={() => router.push('/(tabs)/about')}
          accessibilityRole="button"
          accessibilityLabel="Open Student Profile"
          activeOpacity={0.8}
        >
          <Ionicons name="person-circle-outline" size={24} color={COLORS.primary} />
        </TouchableOpacity>
      </View>

      {dataLoading ? (
        <View style={styles.skeletonWrap}>
          <View style={styles.skeletonLineWide} />
          <View style={styles.skeletonLineNarrow} />
          <View style={styles.skeletonTrack} />
        </View>
      ) : resume ? (
        <>
          {/* Enrolled Course & Next Lesson Resume Box */}
          <TouchableOpacity
            style={styles.courseMetaBox}
            onPress={() => router.push(`/course/${resume.courseId}` as any)}
            accessibilityRole="button"
            accessibilityLabel={`Continue ${resume.courseName}, lesson ${resume.lessonTitle}`}
            activeOpacity={0.85}
          >
            <View style={styles.courseIconBox}>
              <Ionicons name="play" size={16} color="#C6A15B" />
              {isLessonPending && pulseAnim && (
                <Animated.View style={[styles.pendingPulseDot, { opacity: pulseAnim }]} />
              )}
            </View>
            <View style={styles.courseTextCol}>
              <Text style={styles.courseTitle} numberOfLines={1}>
                {courseDisplay}
              </Text>
              <Text style={styles.courseSubtitle} numberOfLines={1}>
                {resume.lessonTitle}
              </Text>
              {isLessonPending && (
                <Text style={styles.pendingLessonLabel}>⏳ Sabaq mukammal nahi hua</Text>
              )}
            </View>
            <View style={styles.percentBadge}>
              <Text style={styles.percentText}>{hasLessons ? `${safePercent}%` : 'Enrolled'}</Text>
            </View>
          </TouchableOpacity>

          {/* Progress Bar */}
          <View style={styles.progressContainer}>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${hasLessons ? safePercent : 0}%` }]} />
            </View>
            <View style={styles.progressFooterRow}>
              <Text style={styles.progressMetaText}>
                {hasLessons
                  ? `${lessonsDone}/${totalLessons} Lessons (${safePercent}%)`
                  : 'Ready to continue study track'}
              </Text>
              <TouchableOpacity
                onPress={() => router.push('/(tabs)/about')}
                style={styles.viewProfileLink}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="View Profile"
              >
                <Text style={styles.viewProfileText}>View Profile</Text>
                <Ionicons name="arrow-forward" size={12} color={COLORS.primary} />
              </TouchableOpacity>
            </View>
          </View>

          <TouchableOpacity
            style={styles.primaryCtaBtn}
            onPress={() => router.push(`/course/${resume.courseId}` as any)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Continue Learning"
          >
            <Text style={styles.primaryCtaText}>Continue Learning</Text>
            <Ionicons name="arrow-forward" size={15} color="#FFFFFF" />
          </TouchableOpacity>
        </>
      ) : (
        <>
          {/* Course Summary + Start Your Journey Empty State */}
          <View style={styles.courseMetaBox}>
            <View style={styles.courseIconBox}>
              <Ionicons name="school" size={18} color="#C6A15B" />
            </View>
            <View style={styles.courseTextCol}>
              <Text style={styles.courseTitle} numberOfLines={1}>
                {resumeCourseName || (coursesCount > 0 ? `${coursesCount} Courses Available` : 'Course Catalog')}
              </Text>
              <Text style={styles.courseSubtitle}>
                {hasLessons ? `${totalLessons} Lessons Enrolled` : 'Browse catalog to enroll'}
              </Text>
            </View>
            <View style={styles.percentBadge}>
              <Text style={styles.percentText}>{hasLessons ? `${safePercent}%` : 'Catalog'}</Text>
            </View>
          </View>

          <View style={styles.progressContainer}>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${hasLessons ? safePercent : 0}%` }]} />
            </View>
            <View style={styles.progressFooterRow}>
              <Text style={styles.progressMetaText}>
                {hasLessons
                  ? `${lessonsDone} of ${totalLessons} Lessons Completed`
                  : 'Ready to continue study track'}
              </Text>
              <TouchableOpacity
                onPress={() => router.push('/(tabs)/about')}
                style={styles.viewProfileLink}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="View Profile"
              >
                <Text style={styles.viewProfileText}>View Profile</Text>
                <Ionicons name="arrow-forward" size={12} color={COLORS.primary} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.emptyJourneyBox}>
            <Text style={styles.emptyJourneyTitle}>Start Your Journey</Text>
            <Text style={styles.emptyJourneySubtitle}>
              You haven&apos;t started any courses yet. Explore our structured curriculum and enroll today.
            </Text>
            <TouchableOpacity
              style={styles.primaryCtaBtn}
              onPress={() => router.push('/(tabs)/courses')}
              accessibilityRole="button"
              accessibilityLabel="Explore Courses"
              activeOpacity={0.85}
            >
              <Text style={styles.primaryCtaText}>Explore Courses</Text>
              <Ionicons name="arrow-forward" size={15} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: '#E7E4DA',
    ...SHADOWS.premiumCard,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarWrap: {
    position: 'relative',
  },
  avatarCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#043C32',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#C6A15B',
  },
  avatarText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
    fontFamily: Platform.OS === 'ios' ? 'System' : 'sans-serif-medium',
  },
  onlineBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#10B981',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  studentInfoCol: {
    flex: 1,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  myLearningEyebrow: {
    fontSize: 12,
    fontWeight: '800',
    color: '#71817B',
    letterSpacing: 1.0,
  },
  activePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(7, 91, 73, 0.08)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
  },
  activeDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#075B49',
  },
  activeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#075B49',
    letterSpacing: 0.3,
  },
  studentName: {
    fontSize: 18,
    fontWeight: '800',
    color: '#17332C',
    letterSpacing: -0.3,
  },
  roleTag: {
    fontSize: 12,
    fontWeight: '700',
    color: '#C6A15B',
    marginTop: 1,
    letterSpacing: 0.6,
  },
  profileBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#F7F5EF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E7E4DA',
  },
  courseMetaBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FCFBF7',
    borderRadius: 14,
    padding: 10,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#EFECE2',
    gap: 10,
  },
  courseIconBox: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#043C32',
    alignItems: 'center',
    justifyContent: 'center',
  },
  courseTextCol: {
    flex: 1,
  },
  courseTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#17332C',
  },
  courseSubtitle: {
    fontSize: 12,
    color: '#71817B',
    marginTop: 1,
  },
  percentBadge: {
    backgroundColor: '#075B49',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  percentText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  progressContainer: {
    marginTop: 10,
  },
  progressTrack: {
    height: 6,
    backgroundColor: '#E7E4DA',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#075B49',
    borderRadius: 3,
  },
  progressFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  progressMetaText: {
    fontSize: 12,
    color: '#71817B',
    fontWeight: '500',
  },
  viewProfileLink: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: 4,
    gap: 4,
  },
  viewProfileText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#075B49',
  },
  pendingPulseDot: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#F59E0B',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  pendingLessonLabel: {
    fontSize: 12,
    color: '#D97706',
    fontWeight: '700',
    marginTop: 2,
  },
  primaryCtaBtn: {
    marginTop: 12,
    backgroundColor: COLORS.primary,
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
    borderTopColor: '#EFECE2',
  },
  emptyJourneyTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#17332C',
  },
  emptyJourneySubtitle: {
    fontSize: 14,
    color: '#71817B',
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
    backgroundColor: '#EFECE2',
  },
  skeletonLineNarrow: {
    height: 11,
    width: '48%',
    borderRadius: 6,
    backgroundColor: '#F5F2EA',
  },
  skeletonTrack: {
    height: 8,
    width: '100%',
    borderRadius: 4,
    backgroundColor: '#EFECE2',
    marginTop: 4,
  },
});
