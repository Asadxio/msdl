import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View, type DimensionValue, type ViewStyle } from 'react-native';
import { RADIUS, SPACING } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { useDesignTokens } from '@/theme/designSystem';

interface SkeletonProps {
  width?: DimensionValue;
  height?: DimensionValue;
  borderRadius?: number;
  style?: ViewStyle;
  /** Disable shimmer animation for static low-overhead placeholders. */
  animated?: boolean;
  testID?: string;
}

export const SkeletonShimmer: React.FC<SkeletonProps> = ({
  width = '100%',
  height = 20,
  borderRadius = RADIUS.md,
  style,
  animated = true,
  testID,
}) => {
  const { isDark, reduceMotion } = useTheme();
  const shouldAnimate = animated && !reduceMotion;
  const opacity = useRef(new Animated.Value(shouldAnimate ? 0.45 : 0.65)).current;

  useEffect(() => {
    if (!shouldAnimate) {
      opacity.setValue(0.65);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.85,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.4,
          duration: 750,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity, shouldAnimate]);

  const fillColor = isDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(18, 51, 42, 0.08)';

  return (
    <Animated.View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: fillColor,
          opacity,
        },
        style,
      ]}
    />
  );
};

export const CourseCardSkeleton: React.FC<{ width?: DimensionValue }> = ({ width }) => {
  const { colors } = useDesignTokens();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          ...(width !== undefined ? { width } : null),
        },
      ]}
    >
      <SkeletonShimmer height={140} borderRadius={RADIUS.lg} style={{ marginBottom: SPACING.md }} />
      <SkeletonShimmer width="78%" height={18} style={{ marginBottom: SPACING.xs }} />
      <SkeletonShimmer width="48%" height={14} style={{ marginBottom: SPACING.md }} />
      <SkeletonShimmer width="100%" height={8} borderRadius={RADIUS.full} style={{ marginBottom: SPACING.md }} />
      <View style={styles.footerRow}>
        <SkeletonShimmer width={96} height={14} />
        <SkeletonShimmer width={108} height={36} borderRadius={RADIUS.full} />
      </View>
    </View>
  );
};

export const NoticeSkeleton: React.FC = () => {
  const { colors } = useDesignTokens();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.noticeCard,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      <View style={styles.noticeHeader}>
        <SkeletonShimmer width={36} height={36} borderRadius={18} />
        <View style={{ flex: 1 }}>
          <SkeletonShimmer width="60%" height={15} style={{ marginBottom: 6 }} />
          <SkeletonShimmer width="32%" height={11} />
        </View>
      </View>
      <SkeletonShimmer width="95%" height={13} style={{ marginBottom: 6 }} />
      <SkeletonShimmer width="78%" height={13} />
    </View>
  );
};

export const LibraryBookCardSkeleton: React.FC<{ width?: DimensionValue }> = ({ width }) => {
  const { colors } = useDesignTokens();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.bookCard,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          ...(width !== undefined ? { width } : null),
        },
      ]}
    >
      <SkeletonShimmer width={56} height={74} borderRadius={RADIUS.md} />
      <View style={styles.bookMeta}>
        <SkeletonShimmer width="76%" height={16} />
        <SkeletonShimmer width="46%" height={12} />
        <SkeletonShimmer width="100%" height={6} borderRadius={RADIUS.full} style={{ marginTop: 6 }} />
        <SkeletonShimmer width="34%" height={11} />
      </View>
    </View>
  );
};

export const CourseDetailSkeleton: React.FC = () => {
  const { colors } = useDesignTokens();
  return (
    <View
      testID="course-detail-skeleton"
      accessibilityLabel="Loading course details"
      accessibilityRole="progressbar"
      style={styles.detailWrap}
    >
      <SkeletonShimmer height={210} borderRadius={0} />
      <View style={styles.detailTabRow}>
        {[0, 1, 2, 3].map((i) => (
          <SkeletonShimmer key={String(i)} width="23%" height={40} borderRadius={RADIUS.md} />
        ))}
      </View>
      <View style={[styles.detailCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <SkeletonShimmer width="52%" height={16} style={{ marginBottom: SPACING.sm }} />
        <SkeletonShimmer width="100%" height={10} borderRadius={RADIUS.full} style={{ marginBottom: SPACING.xs }} />
        <View style={styles.footerRow}>
          <SkeletonShimmer width={84} height={12} />
          <SkeletonShimmer width={42} height={12} />
          <SkeletonShimmer width={84} height={12} />
        </View>
      </View>
      <View style={[styles.detailCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.noticeHeader}>
          <SkeletonShimmer width={44} height={44} borderRadius={22} />
          <View style={{ flex: 1 }}>
            <SkeletonShimmer width="40%" height={12} style={{ marginBottom: 6 }} />
            <SkeletonShimmer width="68%" height={16} />
          </View>
        </View>
      </View>
      <View style={[styles.detailCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <SkeletonShimmer width="58%" height={15} style={{ marginBottom: SPACING.sm }} />
        <SkeletonShimmer width="96%" height={13} style={{ marginBottom: 6 }} />
        <SkeletonShimmer width="82%" height={13} />
      </View>
    </View>
  );
};

export const DashboardHeroSkeleton: React.FC = () => {
  const { colors } = useDesignTokens();
  return (
    <View
      testID="dashboard-hero-skeleton"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.heroSkeletonWrap}
    >
      <View style={[styles.heroSkeletonMeta, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
        <SkeletonShimmer width={38} height={38} borderRadius={12} />
        <View style={{ flex: 1, gap: 6 }}>
          <SkeletonShimmer width="72%" height={15} />
          <SkeletonShimmer width="48%" height={12} />
        </View>
        <SkeletonShimmer width={44} height={24} borderRadius={RADIUS.full} />
      </View>
      <SkeletonShimmer width="100%" height={8} borderRadius={RADIUS.full} />
      <SkeletonShimmer width="54%" height={12} />
      <SkeletonShimmer width="100%" height={44} borderRadius={12} />
    </View>
  );
};

export const AdminMetricsSkeleton: React.FC = () => {
  const { colors } = useDesignTokens();
  return (
    <View
      testID="admin-metrics-skeleton"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.adminGridWrap}
    >
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <View
          key={String(i)}
          style={[
            styles.adminTile,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <SkeletonShimmer width={34} height={34} borderRadius={10} />
          <SkeletonShimmer width="44%" height={20} style={{ marginTop: 8 }} />
          <SkeletonShimmer width="72%" height={12} style={{ marginTop: 4 }} />
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    padding: SPACING.md,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    marginBottom: SPACING.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  noticeCard: {
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    marginBottom: SPACING.sm,
  },
  noticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: SPACING.sm,
  },
  bookCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    marginBottom: SPACING.sm,
  },
  bookMeta: {
    flex: 1,
    gap: 6,
  },
  detailWrap: {
    flex: 1,
  },
  detailTabRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 6,
  },
  detailCard: {
    marginHorizontal: 14,
    marginBottom: 12,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  heroSkeletonWrap: {
    marginTop: 12,
    gap: 10,
  },
  heroSkeletonMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  adminGridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  adminTile: {
    width: '48%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    minHeight: 100,
  },
});
