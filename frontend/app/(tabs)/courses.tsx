import { ScreenRefreshControl, EmptyState, FadeInView, ScalePressable, CourseCardSkeleton, ProgressIndicator, SegmentedControl } from "@/components/ui";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import React, { memo, useMemo, useRef, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, ScrollView, StatusBar, TouchableOpacity, TextInput, useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { COLORS, SPACING, RADIUS, SHADOWS, TYPOGRAPHY, getCourseImage } from '@/constants/theme';
import { useDesignTokens } from '@/theme/designSystem';
import { useData, Course } from '@/context/DataContext';
import { useAuth } from '@/context/AuthContext';
import { useActiveOrganization, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import { getStudentRoleTitle } from '@/lib/studentLabels';
import { PerforatedPassModal } from '@/components/ui/PerforatedPassModal';
import { getPerformanceState, registerPerformanceSurface, trackPerformanceMetric } from '@/lib/performanceEngine';


const CourseCard = memo(function CourseCard({
  course,
  index,
  cardWidth,
  onOpenPass,
}: {
  course: Course;
  index: number;
  cardWidth?: number;
  onOpenPass?: (course: Course) => void;
}) {
  const router = useRouter();
  const { getCourseProgress, isEnrolledInCourse } = useData();
  const { profile } = useAuth();
  const progress = getCourseProgress(course.id);
  const enrolled = isEnrolledInCourse(course.id);
  
  const handlePress = () => {
    try {
      if (!course?.id) return;
      router.push(`/course/${course.id}`);
    } catch (e) {
      console.log('[Courses] navigation ERROR:', e);
    }
  };

  const isCompleted = progress.completionPercent === 100 && (progress.totalLessons || 0) > 0;
  const isInProgress = !isCompleted && (progress.completionPercent > 0 || (progress.lessonsDone || 0) > 0);
  
  let statusText = isCompleted ? 'COMPLETED' : (isInProgress ? 'IN PROGRESS' : 'NEW');
  let statusBg = isCompleted ? 'rgba(16, 185, 129, 0.15)' : (isInProgress ? 'rgba(245, 158, 11, 0.15)' : 'rgba(15, 169, 88, 0.15)');
  let statusColor = isCompleted ? '#059669' : (isInProgress ? '#D97706' : COLORS.primary);

  if (profile?.role === 'student' && !enrolled) {
    statusText = 'ENROLLMENT REQUIRED';
    statusBg = 'rgba(217, 119, 6, 0.12)';
    statusColor = '#D97706';
  } else if (profile?.role === 'student' && enrolled) {
    statusText = isCompleted ? 'COMPLETED' : (isInProgress ? 'ENROLLED • IN PROGRESS' : 'ENROLLED • ACTIVE');
  }

  const subjectsCount = Array.isArray(course.subjects) ? course.subjects.length : 0;

  return (
    <ScalePressable
      style={[styles.card, cardWidth ? { width: cardWidth } : null]}
      testID={`course-card-${course.id}`}
      onPress={handlePress}
      accessible={true}
      accessibilityRole="button"
      accessibilityLabel={`Course: ${course.name}, Instructor: ${course.teacher_name}, Status: ${statusText}, Progress: ${progress.completionPercent}%`}
    >
      <View style={styles.imageContainer}>
        <Image source={getCourseImage(index)} style={styles.cardImage} contentFit="cover" cachePolicy="memory-disk" />
        <View style={[styles.statusBadge, { backgroundColor: statusBg }]}>
          <Text style={[styles.statusText, { color: statusColor }]}>{statusText}</Text>
        </View>
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.courseName} numberOfLines={2}>{course.name}</Text>
        <View style={styles.teacherRow}>
          <Ionicons name="person-circle-outline" size={16} color={COLORS.secondary} />
          <Text style={styles.teacherName} numberOfLines={1}>{course.teacher_name || 'Ustaadha'}</Text>
        </View>
        {subjectsCount > 0 ? (
          <View style={styles.subjectsBadgeRow}>
            <Ionicons name="book-outline" size={13} color="#059669" />
            <Text style={styles.subjectsBadgeText}>{subjectsCount} Academic Subjects</Text>
          </View>
        ) : null}
        <View style={styles.progressSection}>
          <View style={styles.progressRow}>
            <Text style={styles.progressLabel}>Progress</Text>
            <Text style={styles.progressPercent}>{progress.completionPercent}%</Text>
          </View>
          <ProgressIndicator
            value={progress.completionPercent}
            height={6}
            color={isCompleted ? '#059669' : COLORS.primary}
            trackColor={COLORS.surfaceAlt}
            accessibilityLabel={`${course.name} completion progress`}
          />
          <View style={styles.lessonsMetaRow}>
            <Text style={styles.progressMeta}>
              {progress.totalLessons && progress.totalLessons > 0
                ? `${progress.lessonsDone || 0} of ${progress.totalLessons} lessons completed`
                : 'Curriculum preparing'}
            </Text>
          </View>
        </View>
        <View style={styles.actionBtnRow}>
          <View style={[styles.attendBtn, (enrolled || isInProgress) && styles.attendBtnActive]}>
            <Text style={[styles.attendBtnText, (enrolled || isInProgress) && styles.attendBtnTextActive]}>
              {enrolled ? (isInProgress ? 'Continue Sabaq' : 'Enter Class') : 'View Syllabus & Overview'}
            </Text>
            <Ionicons 
              name={enrolled ? (isInProgress ? "play" : "arrow-forward") : "information-circle-outline"} 
              size={14} 
              color={(enrolled || isInProgress) ? COLORS.surface : COLORS.primary} 
            />
          </View>
          {enrolled && onOpenPass ? (
            <TouchableOpacity
              style={styles.passMiniBtn}
              onPress={(e) => {
                e.stopPropagation?.();
                onOpenPass(course);
              }}
              accessible
              accessibilityRole="button"
              accessibilityLabel={`Open class entry pass for ${course.name}`}
              activeOpacity={0.8}
            >
              <Ionicons name="ticket-outline" size={16} color={COLORS.primary} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </ScalePressable>
  );
});

export default function CoursesScreen() {
  const { width: windowWidth } = useWindowDimensions();
  const isTablet = windowWidth >= 600;
  const numColumns = isTablet ? 2 : 1;
  const listGap = SPACING.lg;
  const horizontalPadding = SPACING.lg * 2;
  const availableWidth = Math.max(0, windowWidth - horizontalPadding);
  const cardWidth = isTablet
    ? Math.floor((availableWidth - ((numColumns - 1) * listGap)) / numColumns)
    : undefined;

  const { refreshing, onRefresh } = usePullToRefresh(async () => {
    if (refetch) await refetch();
  });
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors, isDark } = useDesignTokens();
  const { profile } = useAuth();
  const { activeOrgId } = useActiveOrganization();
  const { courses, loading, refetch, getCourseProgress, isEnrolledInCourse, enrolledCourses } = useData();

  const lastFocusFetchRef = useRef<number>(0);
  // Auto-fetch fresh courses whenever screen is opened / focused (throttled to max once every 60s)
  useFocusEffect(
    useCallback(() => {
      const now = Date.now();
      if (now - lastFocusFetchRef.current > 60000) {
        lastFocusFetchRef.current = now;
        if (refetch) {
          refetch();
        }
      }
    }, [refetch])
  );


  const safeCourses = useMemo(() => (Array.isArray(courses) ? courses : []), [courses]);
  const [academicTab, setAcademicTab] = useState<'enrolled' | 'catalog'>('enrolled');
  const autoSwitchedCatalogRef = useRef(false);
  const [search, setSearch] = useState('');
  const [teacherFilter, setTeacherFilter] = useState('all');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [selectedPassCourse, setSelectedPassCourse] = useState<Course | null>(null);

  const perfRef = useRef(registerPerformanceSurface({ surface: 'courses_feed', maxRendersPerMinute: 90, lowEndSafe: true }));
  
  const isStudent = profile?.role === 'student';
  const isTeacher = profile?.role === 'teacher' || profile?.role === 'assistant_teacher';
  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin' || Boolean(profile?.founder);

  React.useEffect(() => {
    if (!loading && isStudent && !autoSwitchedCatalogRef.current && enrolledCourses.length === 0) {
      autoSwitchedCatalogRef.current = true;
      setAcademicTab('catalog');
    }
  }, [loading, isStudent, enrolledCourses.length]);

  const baseCourses = useMemo(() => {
    const targetOrgId = (activeOrgId || profile?.organization_id || DEFAULT_ORGANIZATION_ID).trim();
    const orgScopedCourses = safeCourses.filter((c) => (c?.organization_id || DEFAULT_ORGANIZATION_ID) === targetOrgId);

    if (isStudent) {
      return academicTab === 'enrolled'
        ? orgScopedCourses.filter((c) => isEnrolledInCourse(c.id))
        : orgScopedCourses;
    }
    if (isTeacher) {
      return enrolledCourses.filter((c) => (c?.organization_id || DEFAULT_ORGANIZATION_ID) === targetOrgId);
    }
    return orgScopedCourses;
  }, [isStudent, isTeacher, academicTab, safeCourses, isEnrolledInCourse, enrolledCourses, activeOrgId, profile?.organization_id]);

  const teacherOptions = useMemo(
    () => ['all', ...Array.from(new Set(baseCourses.map((course) => String(course?.teacher_name || '').trim()).filter(Boolean)))],
    [baseCourses],
  );

  const myEnrolledCount = useMemo(() => {
    const targetOrgId = (activeOrgId || profile?.organization_id || DEFAULT_ORGANIZATION_ID).trim();
    return safeCourses.filter((c) => {
      const cOrg = c?.organization_id || DEFAULT_ORGANIZATION_ID;
      if (cOrg !== targetOrgId) return false;
      return isEnrolledInCourse(c.id);
    }).length;
  }, [safeCourses, isEnrolledInCourse, activeOrgId, profile?.organization_id]);

  const stats = useMemo(() => {
    let total = baseCourses.length;
    let active = 0;
    let completed = 0;
    baseCourses.forEach(c => {
      const prog = getCourseProgress(c.id);
      if (prog) {
        if (prog.completionPercent === 100 && prog.totalLessons > 0) {
          completed += 1;
        } else if (prog.completionPercent > 0 || prog.lessonsDone > 0) {
          active += 1;
        }
      }
    });
    return { total, active, completed };
  }, [baseCourses, getCourseProgress]);

  const filteredCourses = useMemo(() => {
    perfRef.current.touch();
    const q = search.trim().toLowerCase();
    return baseCourses.filter((course) => {
      const safeName = String(course?.name || '').toLowerCase();
      const safeTeacher = String(course?.teacher_name || '').toLowerCase();
      const safeDescription = String(course?.description || '').toLowerCase();
      const matchesSearch = !q || safeName.includes(q) || safeTeacher.includes(q) || safeDescription.includes(q);
      const matchesTeacher = teacherFilter === 'all' || String(course?.teacher_name || '') === teacherFilter;
      return matchesSearch && matchesTeacher;
    });
  }, [baseCourses, search, teacherFilter]);

  const perfState = getPerformanceState();
  if (perfState.lowEndMode && filteredCourses.length > 100) trackPerformanceMetric('courses_low_end_large_list', filteredCourses.length);

  const headerTitleText = useMemo(() => {
    if (isTeacher) return 'My Teaching Classes & Subjects';
    if (profile?.role === 'super_admin' || profile?.founder) return 'Madrasa Academic LMS';
    return academicTab === 'enrolled' ? 'My Enrolled Classes' : 'Madrasa Course Catalog';
  }, [isTeacher, profile?.role, profile?.founder, academicTab]);

  const handleClearSearch = useCallback(() => {
    setSearch('');
  }, []);

  const handleResetFilters = useCallback(() => {
    setSearch('');
    setTeacherFilter('all');
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <FadeInView style={[styles.header, { paddingTop: insets.top + SPACING.sm, backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, { color: colors.textMain }]}>{headerTitleText}</Text>
          </View>
          <TouchableOpacity style={styles.refreshBtn} onPress={refetch} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessible={true} accessibilityRole="button" accessibilityLabel="Refresh courses">
            <Ionicons name="refresh-outline" size={14} color={colors.primary} />
            <Text style={[styles.refreshText, { color: colors.primary }]}>Refresh</Text>
          </TouchableOpacity>
        </View>

        {/* Unified Learn Hub 1-Tap Strip */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 10 }}>
          {[
            { label: 'Live Dars', icon: 'radio-outline' as const, route: '/(tabs)/live-class' },
            { label: 'Recordings', icon: 'play-circle-outline' as const, route: '/recordings' },
            { label: 'Library', icon: 'library-outline' as const, route: '/(tabs)/library' },
            { label: 'Quiz', icon: 'help-circle-outline' as const, route: '/(tabs)/quiz' },
            { label: 'Sabaq Diary', icon: 'journal-outline' as const, route: '/sabaq-diary' },
            { label: 'Progress', icon: 'stats-chart-outline' as const, route: '/(tabs)/progress' },
            { label: 'Sanad', icon: 'ribbon-outline' as const, route: '/(tabs)/certificate' },
          ].map((hubLink) => (
            <TouchableOpacity
              key={hubLink.route}
              onPress={() => router.push(hubLink.route as any)}
              accessibilityRole="button"
              accessibilityLabel={`Open ${hubLink.label}`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: RADIUS.full,
                backgroundColor: colors.surfaceAlt,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <Ionicons name={hubLink.icon} size={14} color={colors.primary} />
              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMain }}>{hubLink.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Student Academic Scoping Segmented Tabs */}
        {isStudent ? (
          <View style={{ marginBottom: SPACING.sm }}>
            <SegmentedControl
              testID="courses-academic-segmented"
              accessibilityLabel="Course scope filter"
              value={academicTab}
              onChange={(val) => setAcademicTab(val)}
              compact
              options={[
                {
                  value: 'enrolled',
                  label: `My Enrolled (${myEnrolledCount})`,
                  icon: 'school',
                  accessibilityLabel: `My Enrolled Classes tab, ${myEnrolledCount} courses`,
                },
                {
                  value: 'catalog',
                  label: `Catalog (${safeCourses.length})`,
                  icon: 'library-outline',
                  accessibilityLabel: `Course Catalog tab, ${safeCourses.length} courses`,
                },
              ]}
            />
          </View>
        ) : null}

        {/* Premium Statistic Chips */}
        <View style={styles.statsRow}>
          <View style={styles.statChip}>
            <Ionicons name="library-outline" size={14} color={COLORS.primary} />
            <Text style={styles.statChipText}>Total: <Text style={styles.statChipVal}>{stats.total}</Text></Text>
          </View>
          <View style={styles.statChip}>
            <Ionicons name="flame-outline" size={14} color="#F59E0B" />
            <Text style={styles.statChipText}>Active: <Text style={styles.statChipVal}>{stats.active}</Text></Text>
          </View>
          <View style={styles.statChip}>
            <Ionicons name="checkmark-circle-outline" size={14} color="#10B981" />
            <Text style={styles.statChipText}>Completed: <Text style={styles.statChipVal}>{stats.completed}</Text></Text>
          </View>
        </View>

        {/* Improved Search Bar */}
        <View style={[styles.searchBox, isSearchFocused && styles.searchBoxFocused]}>
          <Ionicons name="search-outline" size={18} color={isSearchFocused ? COLORS.primary : COLORS.textMuted} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search classes, ustaadha, or subjects..."
            placeholderTextColor={COLORS.textMuted}
            value={search}
            onChangeText={setSearch}
            onFocus={() => setIsSearchFocused(true)}
            onBlur={() => setIsSearchFocused(false)}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={handleClearSearch} style={styles.clearBtn} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessible={true} accessibilityRole="button" accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        {/* Improved Teacher Filter Chips */}
        {teacherOptions.length > 2 ? (
          <FlatList
            data={teacherOptions}
            horizontal
            keyExtractor={(item) => item}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.teacherFilterList}
            renderItem={({ item }) => {
              const selected = teacherFilter === item;
              return (
                <TouchableOpacity
                  style={[styles.teacherChip, selected && styles.teacherChipSelected]}
                  onPress={() => setTeacherFilter(item)}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel={item === 'all' ? 'Filter: All Teachers' : `Filter: ${item}`}
                >
                  {selected && <Ionicons name="checkmark" size={12} color={COLORS.surface} style={{ marginRight: 4 }} />}
                  <Text style={[styles.teacherChipText, selected && styles.teacherChipTextSelected]}>
                    {item === 'all' ? 'All Teachers' : item}
                  </Text>
                </TouchableOpacity>
              );
            }}
          />
        ) : null}
      </FadeInView>

      {loading ? (
        <ScrollView
          testID="courses-loading-skeleton"
          contentContainerStyle={[
            styles.listContent,
            isTablet ? { flexDirection: 'row', flexWrap: 'wrap', gap: listGap } : null,
          ]}
          showsVerticalScrollIndicator={false}
        >
          <CourseCardSkeleton width={cardWidth} />
          <CourseCardSkeleton width={cardWidth} />
          <CourseCardSkeleton width={cardWidth} />
        </ScrollView>
      ) : filteredCourses.length === 0 ? (
        <EmptyState 
          icon={isStudent && academicTab === 'enrolled' ? "school-outline" : "search-outline"} 
          title={
            isStudent && academicTab === 'enrolled'
              ? "No Enrolled Classes"
              : safeCourses.length === 0
              ? "No Courses Published Yet"
              : "No Matching Courses"
          } 
          message={
            isStudent && academicTab === 'enrolled'
              ? "You are not enrolled in any classes yet. Browse our Madrasa catalog or contact Administration to get enrolled."
              : safeCourses.length === 0
              ? isAdmin
                ? "Create your first course and assign subjects & faculty from Manage Academics."
                : "Your Madrasa has not published courses yet. Please check back soon or contact your Administration."
              : "We couldn't find any courses matching your search keyword or selected filter."
          }
          action={
            isStudent && academicTab === 'enrolled'
              ? { label: "Browse Course Catalog", onPress: () => setAcademicTab('catalog') }
              : safeCourses.length === 0 && isAdmin
              ? { label: "Create Course", onPress: () => router.push('/admin/manage-academics') }
              : safeCourses.length > 0
              ? { label: "Reset Filters", onPress: handleResetFilters }
              : undefined
          }
        />
      ) : (
        <FlatList
          key={`courses-grid-${numColumns}`}
          data={filteredCourses}
          numColumns={numColumns}
          columnWrapperStyle={numColumns > 1 ? styles.columnWrapper : undefined}
          refreshControl={<ScreenRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          keyExtractor={(item) => String(item.id)}
          renderItem={({ item, index }) => (
            <CourseCard
              course={item}
              index={index}
              cardWidth={cardWidth}
              onOpenPass={(c) => setSelectedPassCourse(c)}
            />
          )}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          initialNumToRender={isTablet ? 8 : 5}
          maxToRenderPerBatch={isTablet ? 8 : 6}
          updateCellsBatchingPeriod={40}
          windowSize={5}
          removeClippedSubviews
          testID="courses-list"
        />
      )}

      <PerforatedPassModal
        visible={Boolean(selectedPassCourse)}
        pass={
          selectedPassCourse
            ? {
                title: selectedPassCourse.name,
                teacherName: selectedPassCourse.teacher_name || 'Madrasa Faculty',
                studentName: profile?.name || getStudentRoleTitle(profile?.gender, activeOrgId),
                badgeText: 'VERIFIED SABAQ ENTRY PASS',
                statusLabel: 'Active Enrolled Access',
              }
            : null
        }
        onClose={() => setSelectedPassCourse(null)}
        onProceed={() => {
          const targetId = selectedPassCourse?.id;
          setSelectedPassCourse(null);
          if (targetId) {
            router.push(`/course/${targetId}`);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  header: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    ...SHADOWS.header,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: SPACING.sm },
  headerTitle: { fontSize: 26, fontWeight: '900', color: COLORS.textMain, letterSpacing: -0.5 },
  refreshBtn: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: 4, 
    borderWidth: 1, 
    borderColor: 'rgba(15,169,88,0.3)', 
    borderRadius: RADIUS.full, 
    backgroundColor: 'rgba(15,169,88,0.08)', 
    paddingHorizontal: 12, 
    paddingVertical: 6,
    minHeight: 36,
  },
  refreshText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  statsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  statChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  statChipText: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  statChipVal: {
    fontWeight: '800',
    color: COLORS.textMain,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingHorizontal: SPACING.md,
    minHeight: 48,
  },
  searchBoxFocused: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.surface,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  searchIcon: { marginRight: 8 },
  searchInput: {
    flex: 1,
    color: COLORS.textMain,
    fontSize: 14,
    fontWeight: '500',
    paddingVertical: 10,
  },
  clearBtn: {
    padding: 4,
    marginLeft: 4,
  },
  teacherFilterList: { paddingTop: SPACING.md, gap: 8, paddingRight: 16 },
  teacherChip: { 
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1, 
    borderColor: COLORS.border, 
    backgroundColor: COLORS.surface, 
    borderRadius: RADIUS.full, 
    paddingHorizontal: 14, 
    paddingVertical: 8,
    minHeight: 36,
  },
  teacherChipSelected: { borderColor: COLORS.primary, backgroundColor: COLORS.primary },
  teacherChipText: { fontSize: 13, fontWeight: '600', color: COLORS.textMuted },
  teacherChipTextSelected: { color: COLORS.surface, fontWeight: '700' },
  listContent: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.lg, gap: SPACING.lg },
  columnWrapper: { gap: SPACING.lg },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },
  imageContainer: {
    position: 'relative',
    width: '100%',
    height: 140,
    backgroundColor: COLORS.surfaceAlt,
  },
  cardImage: { width: '100%', height: '100%' },
  statusBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  cardBody: { padding: SPACING.lg, gap: SPACING.md },
  courseName: { ...TYPOGRAPHY.heading, fontSize: 17, color: COLORS.textMain, fontWeight: '800', lineHeight: 23 },
  teacherRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  teacherName: { ...TYPOGRAPHY.body, color: COLORS.textSecondary, flex: 1, fontSize: 13, fontWeight: '600' },
  progressSection: { gap: 6 },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressLabel: { fontSize: 12, fontWeight: '700', color: COLORS.textMain },
  progressPercent: { fontSize: 13, fontWeight: '800', color: COLORS.primary },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: COLORS.surfaceAlt, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3, backgroundColor: COLORS.primary },
  lessonsMetaRow: { flexDirection: 'row', justifyContent: 'flex-end' },
  progressMeta: { fontSize: 11, color: COLORS.textSecondary, fontWeight: '600' },
  actionBtnRow: { marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 8 },
  passMiniBtn: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.goldBg,
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attendBtn: {
    flex: 1,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.full,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  attendBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  attendBtnText: { color: COLORS.primary, fontSize: 13, fontWeight: '800' },
  attendBtnTextActive: { color: COLORS.surface },
  segmentedTabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.full,
    padding: 4,
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4,
  },
  segmentedTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    minHeight: 48,
    borderRadius: RADIUS.full,
    gap: 6,
  },
  segmentedTabActive: {
    backgroundColor: COLORS.surface,
    ...SHADOWS.card,
  },
  segmentedTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  segmentedTabTextActive: {
    color: COLORS.primary,
    fontWeight: '800',
  },
  subjectsBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
    alignSelf: 'flex-start',
  },
  subjectsBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#059669',
  },
});
