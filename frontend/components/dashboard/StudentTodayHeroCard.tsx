import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { useDesignTokens } from '@/theme/designSystem';
import { SUFFAH_FONT_FAMILIES } from '@/theme/fonts';
import { useActiveOrganization, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import { SabaqDiaryEntry, subscribeToStudentSabaqDiary } from '@/lib/sabaqDiary';
import { subscribeScopedLiveClasses, type LiveClassListItem } from '@/lib/liveClasses';

export function StudentTodayHeroCard() {
  const router = useRouter();
  const { user, profile } = useAuth();
  const { courses, isEnrolledInCourse } = useData();
  const { activeOrgId } = useActiveOrganization();
  const { colors, isDark } = useDesignTokens();

  const [activeLiveClass, setActiveLiveClass] = useState<LiveClassListItem | null>(null);
  const [latestSabaq, setLatestSabaq] = useState<SabaqDiaryEntry | null>(null);
  const [loading, setLoading] = useState(true);

  const todayStr = new Date().toISOString().slice(0, 10);

  const enrolledCourseIds = useMemo(() => {
    if (!courses || courses.length === 0) return [];
    return courses.filter((c) => isEnrolledInCourse(c.id)).map((c) => c.id);
  }, [courses, isEnrolledInCourse]);

  useEffect(() => {
    if (!profile) {
      setActiveLiveClass(null);
      return;
    }

    const unsubLive = subscribeScopedLiveClasses(
      {
        userUid: user?.uid,
        profile,
        enrolledCourseIds,
        assignedCourseIds: [],
        organizationId: activeOrgId || DEFAULT_ORGANIZATION_ID,
        isDefaultOrg: (activeOrgId || DEFAULT_ORGANIZATION_ID) === DEFAULT_ORGANIZATION_ID,
      },
      (classes) => {
        const live = classes.find((c) => c.status === 'live');
        setActiveLiveClass(live || null);
      }
    );

    return () => unsubLive();
  }, [user?.uid, profile, activeOrgId, enrolledCourseIds]);

  useEffect(() => {
    if (!user?.uid) {
      setLoading(false);
      return;
    }

    const unsubSabaq = subscribeToStudentSabaqDiary(
      user.uid,
      (entries) => {
        if (entries && entries.length > 0) {
          setLatestSabaq(entries[0]);
        } else {
          setLatestSabaq(null);
        }
        setLoading(false);
      },
      activeOrgId || DEFAULT_ORGANIZATION_ID
    );

    return () => unsubSabaq();
  }, [user?.uid, activeOrgId]);

  const isSabaqFromToday = latestSabaq?.date === todayStr;
  const primaryAccent = isDark ? colors.goldBright : colors.primary;

  const getGradeColor = (grade?: string) => {
    switch (grade) {
      case 'Mumtaz':
        return isDark ? '#6EE7B7' : '#059669';
      case 'Jayyid Jiddan':
        return isDark ? '#93C5FD' : '#2563EB';
      case 'Jayyid':
        return isDark ? '#FCD34D' : '#B45309';
      case 'Maqbool':
        return isDark ? '#C4B5FD' : '#7C3AED';
      case 'Doharayein':
        return isDark ? '#FCA5A5' : '#DC2626';
      default:
        return colors.textSecondary;
    }
  };

  return (
    <View style={styles.container}>
      {/* ACTIVE LIVE CLASS HERO BANNER (Top Priority — Audio-Only Purdah) */}
      {activeLiveClass && (
        <TouchableOpacity
          style={styles.liveHeroCard}
          onPress={() => router.push(`/live-class/${activeLiveClass.id}` as any)}
          activeOpacity={0.9}
          accessibilityRole="button"
          accessibilityLabel="Join Live Dars Now"
        >
          <View style={styles.liveHeroTop}>
            <View style={styles.livePulseBadge}>
              <View style={styles.livePulseDot} />
              <Text style={styles.livePulseText}>LIVE CLASS NOW • جاری کلاس</Text>
            </View>
            <Text style={styles.liveUrduText}>استاد لائیو پڑھا رہے ہیں</Text>
          </View>

          <Text style={styles.liveClassTitle} numberOfLines={1}>
            {activeLiveClass.title || activeLiveClass.course_name || 'Live Islamic Dars'}
          </Text>
          <Text style={styles.liveTeacherName} numberOfLines={1}>
            Ustadh: {activeLiveClass.teacher_name || 'Ustaadha'}
          </Text>

          <View style={styles.joinLiveBtn}>
            <Ionicons name="radio" size={16} color="#FFFFFF" />
            <Text style={styles.joinLiveBtnText}>Join Live Dars Now • کلاس میں شامل ہوں</Text>
          </View>
        </TouchableOpacity>
      )}

      {/* TODAY'S SABAQ DIARY HERO CARD */}
      <View
        style={[
          styles.sabaqCard,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={[styles.sabaqCardHeader, { borderBottomColor: colors.border }]}>
          <View style={styles.headerLeft}>
            <View
              style={[
                styles.iconCircle,
                { backgroundColor: isDark ? colors.emeraldTint : '#ECFDF5', borderColor: colors.border },
              ]}
            >
              <Ionicons name="book" size={16} color={primaryAccent} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.sabaqCardTitle, { color: colors.textMain }]} numberOfLines={1}>
                {isSabaqFromToday ? "Today's Sabaq Diary" : 'Daily Sabaq & Dars Diary'}
              </Text>
              <Text style={[styles.sabaqCardUrdu, { color: colors.textSecondary }]} numberOfLines={1}>
                {isSabaqFromToday ? 'آج کا سبق، سبقی اور منزل' : 'روزانہ حفظ و درس ڈائری'}
              </Text>
            </View>
          </View>

          {latestSabaq && (
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor:
                    latestSabaq.status === 'present'
                      ? isDark
                        ? '#064E3B'
                        : '#DCFCE7'
                      : latestSabaq.status === 'absent'
                        ? isDark
                          ? '#7F1D1D'
                          : '#FEE2E2'
                        : isDark
                          ? '#451A03'
                          : '#FEF3C7',
                },
              ]}
            >
              <Text
                style={[
                  styles.statusBadgeText,
                  {
                    color:
                      latestSabaq.status === 'present'
                        ? isDark
                          ? '#6EE7B7'
                          : '#15803D'
                        : latestSabaq.status === 'absent'
                          ? isDark
                            ? '#FCA5A5'
                            : '#B91C1C'
                          : isDark
                            ? '#FCD34D'
                            : '#B45309',
                  },
                ]}
              >
                {latestSabaq.status.toUpperCase()}
              </Text>
            </View>
          )}
        </View>

        {loading ? (
          <ActivityIndicator size="small" color={primaryAccent} style={{ marginVertical: SPACING.md }} />
        ) : latestSabaq ? (
          <View style={styles.sabaqBody}>
            {/* 3 Pillars Grid — stacked label + grade for clean 360dp fit */}
            <View style={styles.pillarsGrid}>
              <View
                style={[
                  styles.pillarItem,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.pillarLabel, { color: colors.textSecondary }]} numberOfLines={1}>
                  SABAQ
                </Text>
                {latestSabaq.sabaq?.grade && (
                  <Text
                    style={[styles.pillarGrade, { color: getGradeColor(latestSabaq.sabaq.grade) }]}
                    numberOfLines={1}
                  >
                    {latestSabaq.sabaq.grade}
                  </Text>
                )}
                <Text style={[styles.pillarText, { color: colors.textMain }]} numberOfLines={2}>
                  {latestSabaq.sabaq?.text || 'No entry'}
                </Text>
                {typeof latestSabaq.sabaq?.mistakes === 'number' && latestSabaq.sabaq.mistakes > 0 && (
                  <Text style={[styles.mistakesText, { color: isDark ? '#FCA5A5' : '#DC2626' }]}>
                    {latestSabaq.sabaq.mistakes} mistakes
                  </Text>
                )}
              </View>

              <View
                style={[
                  styles.pillarItem,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.pillarLabel, { color: colors.textSecondary }]} numberOfLines={1}>
                  SABQI
                </Text>
                {latestSabaq.sabqi?.grade && (
                  <Text
                    style={[styles.pillarGrade, { color: getGradeColor(latestSabaq.sabqi.grade) }]}
                    numberOfLines={1}
                  >
                    {latestSabaq.sabqi.grade}
                  </Text>
                )}
                <Text style={[styles.pillarText, { color: colors.textMain }]} numberOfLines={2}>
                  {latestSabaq.sabqi?.text || 'No review'}
                </Text>
              </View>

              <View
                style={[
                  styles.pillarItem,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.pillarLabel, { color: colors.textSecondary }]} numberOfLines={1}>
                  MANZIL
                </Text>
                {latestSabaq.manzil?.grade && (
                  <Text
                    style={[styles.pillarGrade, { color: getGradeColor(latestSabaq.manzil.grade) }]}
                    numberOfLines={1}
                  >
                    {latestSabaq.manzil.grade}
                  </Text>
                )}
                <Text style={[styles.pillarText, { color: colors.textMain }]} numberOfLines={2}>
                  {latestSabaq.manzil?.text || 'No cycle'}
                </Text>
              </View>
            </View>

            {latestSabaq.teacher_notes && (
              <View
                style={[
                  styles.teacherNoteBox,
                  {
                    backgroundColor: isDark ? colors.emeraldTint : '#F0FDF4',
                    borderColor: isDark ? colors.border : '#BBF7D0',
                  },
                ]}
              >
                <Ionicons name="chatbox-ellipses-outline" size={14} color={primaryAccent} />
                <Text
                  style={[
                    styles.teacherNoteText,
                    { color: isDark ? colors.textMain : '#075B49' },
                  ]}
                  numberOfLines={2}
                >
                  &ldquo;{latestSabaq.teacher_notes}&rdquo; — {latestSabaq.teacher_name || 'Ustaad'}
                </Text>
              </View>
            )}

            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={[styles.openDiaryBtn, { backgroundColor: colors.primary }]}
                onPress={() => router.push('/sabaq-diary' as any)}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Open Full Diary"
              >
                <Ionicons name="journal-outline" size={15} color="#FFFFFF" />
                <Text style={styles.openDiaryBtnText} numberOfLines={1}>
                  Open Diary
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.openQuranBtn,
                  { borderColor: isDark ? colors.goldBorder : '#A7F3D0' },
                ]}
                onPress={() => router.push('/quran-reader' as any)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Open Quran"
              >
                <Ionicons name="book-outline" size={15} color={primaryAccent} />
                <Text style={[styles.openQuranBtnText, { color: primaryAccent }]} numberOfLines={1}>
                  Open Quran
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={styles.emptySabaqBody}>
            <Text style={[styles.emptySabaqTitle, { color: colors.textMain }]}>
              No Sabaq record entered yet
            </Text>
            <Text style={[styles.emptySabaqSubtitle, { color: colors.textSecondary }]}>
              Open your Sabaq diary to review daily recitation targets or read Quran.
            </Text>
            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={[styles.openDiaryBtn, { backgroundColor: colors.primary }]}
                onPress={() => router.push('/sabaq-diary' as any)}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Open Diary"
              >
                <Ionicons name="journal-outline" size={15} color="#FFFFFF" />
                <Text style={styles.openDiaryBtnText} numberOfLines={1}>
                  Open Diary
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.openQuranBtn,
                  { borderColor: isDark ? colors.goldBorder : '#A7F3D0' },
                ]}
                onPress={() => router.push('/quran-reader' as any)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Read Quran"
              >
                <Ionicons name="book-outline" size={15} color={primaryAccent} />
                <Text style={[styles.openQuranBtnText, { color: primaryAccent }]} numberOfLines={1}>
                  Read Quran
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    gap: SPACING.sm,
  },
  liveHeroCard: {
    backgroundColor: '#7F1D1D',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: '#DC2626',
    ...SHADOWS.card,
  },
  liveHeroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 6,
  },
  livePulseBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    gap: 6,
  },
  livePulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  livePulseText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FEE2E2',
    letterSpacing: 0.4,
  },
  liveUrduText: {
    fontSize: 12,
    color: '#FECACA',
    fontWeight: '600',
    fontFamily: SUFFAH_FONT_FAMILIES.urduRegular,
    lineHeight: 22,
  },
  liveClassTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 2,
  },
  liveTeacherName: {
    fontSize: 12.5,
    color: '#FCA5A5',
    marginTop: 2,
    marginBottom: SPACING.sm,
  },
  joinLiveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DC2626',
    paddingVertical: 10,
    minHeight: 48,
    borderRadius: RADIUS.md,
    gap: 8,
    borderWidth: 1,
    borderColor: '#EF4444',
  },
  joinLiveBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  sabaqCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    ...SHADOWS.card,
  },
  sabaqCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingBottom: SPACING.xs,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  sabaqCardTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  sabaqCardUrdu: {
    fontSize: 12,
    fontFamily: SUFFAH_FONT_FAMILIES.urduRegular,
    lineHeight: 22,
    marginTop: 1,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  sabaqBody: {
    marginTop: SPACING.sm,
  },
  pillarsGrid: {
    flexDirection: 'row',
    gap: 6,
  },
  pillarItem: {
    flex: 1,
    minWidth: 0,
    borderRadius: RADIUS.md,
    padding: 8,
    borderWidth: 1,
    gap: 2,
  },
  pillarLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  pillarGrade: {
    fontSize: 12,
    fontWeight: '800',
  },
  pillarText: {
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
    marginTop: 2,
  },
  mistakesText: {
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 3,
  },
  teacherNoteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    marginTop: SPACING.xs,
    gap: 6,
    borderWidth: 1,
  },
  teacherNoteText: {
    flex: 1,
    fontSize: 12.5,
    fontStyle: 'italic',
    lineHeight: 18,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: SPACING.sm,
  },
  openDiaryBtn: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    minHeight: 48,
    borderRadius: RADIUS.md,
    gap: 6,
  },
  openDiaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  openQuranBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    paddingVertical: 10,
    minHeight: 48,
    borderRadius: RADIUS.md,
    gap: 6,
    borderWidth: 1,
  },
  openQuranBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  emptySabaqBody: {
    paddingVertical: SPACING.sm,
  },
  emptySabaqTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  emptySabaqSubtitle: {
    fontSize: 13.5,
    lineHeight: 20,
    marginTop: 2,
    marginBottom: SPACING.xs,
  },
});
