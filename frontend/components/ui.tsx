import React, { PropsWithChildren, useEffect, useRef } from 'react';
import {
  Animated,
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { COLORS, RADIUS, SPACING, SHADOWS, TYPOGRAPHY } from '@/constants/theme';
import { useDesignTokens } from '@/theme/designSystem';
import { SkeletonShimmer } from './ui/SkeletonShimmer';

export function FadeInView({ children, style, delay = 0 }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; delay?: number }>) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(8)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 240, delay, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 240, delay, useNativeDriver: true }),
    ]).start();
  }, [delay, opacity, translateY]);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

type ScalePressableProps = PropsWithChildren<PressableProps & {
  style?: StyleProp<ViewStyle>;
  haptic?: boolean;
}>;

export function ScalePressable({
  children,
  style,
  onPress,
  onLongPress,
  testID,
  disabled,
  haptic = true,
  ...pressableProps
}: ScalePressableProps) {
  const scale = useRef(new Animated.Value(1)).current;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      testID={testID}
      disabled={disabled}
      onPressIn={() => {
        if (haptic && !disabled) {
          Haptics.selectionAsync().catch(() => {});
        }
        Animated.spring(scale, { toValue: 0.98, useNativeDriver: true }).start();
      }}
      onPressOut={() => Animated.spring(scale, { toValue: 1, friction: 7, useNativeDriver: true }).start()}
      {...pressableProps}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

export function AppCard({
  children,
  style,
  tone = 'default',
  padding,
}: PropsWithChildren<{ style?: StyleProp<ViewStyle>; tone?: 'default' | 'alt' | 'gold' | 'emerald'; padding?: number }>) {
  const { colors, shadows } = useDesignTokens();
  const toneStyle =
    tone === 'gold'
      ? { backgroundColor: colors.goldBg, borderColor: colors.goldBorder }
      : tone === 'alt'
        ? { backgroundColor: colors.surfaceAlt, borderColor: colors.border }
        : tone === 'emerald'
          ? { backgroundColor: colors.emeraldDeep, borderColor: 'rgba(216,194,138,0.28)' }
          : { backgroundColor: colors.surface, borderColor: colors.border };

  return <View style={[styles.card, shadows.card, toneStyle, padding !== undefined ? { padding } : null, style]}>{children}</View>;
}

export function EmptyState({
  icon,
  title,
  message,
  action,
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title?: string;
  message: string;
  action?: { label: string; onPress: () => void };
  children?: React.ReactNode;
}) {
  const { colors, shadows } = useDesignTokens();
  return (
    <View
      style={[
        styles.emptyStateCard,
        shadows.card,
        { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
      ]}
    >
      <View style={[styles.emptyIconCircle, { backgroundColor: colors.goldBg }]}>
        <Ionicons name={icon} size={32} color={colors.goldText} />
      </View>
      {title ? <Text style={[styles.emptyTitle, { color: colors.textMain }]}>{title}</Text> : null}
      <Text style={[styles.emptyText, { color: colors.textMuted }]}>{message}</Text>
      {action ? (
        <Pressable
          style={[styles.emptyActionBtn, { backgroundColor: colors.primary }]}
          onPress={action.onPress}
          accessibilityRole="button"
          accessibilityLabel={action.label}
        >
          <Text style={[styles.emptyActionText, { color: colors.onPrimary }]}>{action.label}</Text>
        </Pressable>
      ) : null}
      {children}
    </View>
  );
}



export function SkeletonCard({ lines = 2 }: { lines?: number }) {
  const { colors, shadows } = useDesignTokens();
  return (
    <View style={[styles.skeletonCard, shadows.card, { backgroundColor: colors.surface }]}>
      <SkeletonShimmer height={18} width="45%" borderRadius={8} style={{ marginBottom: 4 }} />
      {Array.from({ length: lines }).map((_, i) => (
        <SkeletonShimmer key={String(i)} height={12} width={i === lines - 1 ? '60%' : '100%'} borderRadius={6} style={{ marginTop: 6 }} />
      ))}
    </View>
  );
}

export function FeedbackBanner({ type, message }: { type: 'success' | 'error'; message: string }) {
  const { colors } = useDesignTokens();
  const isError = type === 'error';
  return (
    <View
      style={[
        styles.feedback,
        isError
          ? { borderColor: colors.error, backgroundColor: colors.errorBg }
          : { borderColor: colors.success, backgroundColor: colors.successBg },
      ]}
    >
      <Ionicons name={isError ? 'alert-circle-outline' : 'checkmark-circle-outline'} size={16} color={isError ? colors.error : colors.primary} />
      <Text style={[styles.feedbackText, { color: isError ? colors.error : colors.textMain }]}>{message}</Text>
    </View>
  );
}

type AppInputProps = TextInputProps & {
  label: string;
  leftIcon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
  error?: string;
  success?: boolean;
  rightElement?: React.ReactNode;
  prefix?: React.ReactNode;
};

export const AppInput = React.memo(function AppInput({
  label,
  leftIcon,
  style,
  onFocus,
  onBlur,
  error,
  success,
  rightElement,
  prefix,
  ...props
}: AppInputProps) {
  const { colors } = useDesignTokens();
  const focusAnim = useRef(new Animated.Value(0)).current;

  const animateFocus = React.useCallback((toValue: 0 | 1) => {
    Animated.timing(focusAnim, {
      toValue,
      duration: 180,
      useNativeDriver: false,
    }).start();
  }, [focusAnim]);

  const handleFocus = React.useCallback((e: Parameters<NonNullable<TextInputProps['onFocus']>>[0]) => {
    animateFocus(1);
    onFocus?.(e);
  }, [animateFocus, onFocus]);

  const handleBlur = React.useCallback((e: Parameters<NonNullable<TextInputProps['onBlur']>>[0]) => {
    animateFocus(0);
    onBlur?.(e);
  }, [animateFocus, onBlur]);

  const animatedInputStyle = React.useMemo(() => {
    if (error) {
      return { borderColor: colors.error };
    }
    if (success) {
      return { borderColor: colors.success };
    }
    return {
      borderColor: focusAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [colors.border, colors.primary],
      }),
    };
  }, [focusAnim, error, success, colors.error, colors.success, colors.border, colors.primary]);

  return (
    <View style={[styles.field, style]}>
      <Text style={[styles.label, { color: error ? colors.error : colors.textMuted }]}>{label}</Text>
      <Animated.View style={[styles.inputRow, { backgroundColor: colors.surface }, animatedInputStyle]}>
        {leftIcon ? <Ionicons name={leftIcon} size={18} color={error ? colors.error : colors.textMuted} style={{ marginRight: 4 }} /> : null}
        {prefix ? <View style={{ marginRight: 6 }}>{prefix}</View> : null}
        <TextInput
          {...props}
          style={[styles.input, { color: colors.textMain }]}
          placeholderTextColor={colors.textMuted}
          onFocus={handleFocus}
          onBlur={handleBlur}
        />
        {rightElement}
      </Animated.View>
      {error ? (
        <Text style={[styles.inputErrorText, { color: colors.error }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
});


export { UIButton } from './ui/Button';
export { FullScreenLoader, InlineLoader, InlineError, RetryState, OfflineState, useFeedbackMessage } from './ui/ScreenState';
export { LegalDocScreen } from './ui/LegalDocScreen';
export { SectionCard } from './ui/SectionCard';
export {
  SkeletonShimmer,
  CourseCardSkeleton,
  NoticeSkeleton,
  LibraryBookCardSkeleton,
  CourseDetailSkeleton,
  DashboardHeroSkeleton,
  AdminMetricsSkeleton,
} from './ui/SkeletonShimmer';
export { OtpCodeInput, sanitizeOtpValue, distributeOtpPaste } from './ui/OtpCodeInput';
export type { OtpCodeInputProps, OtpCodeStatus } from './ui/OtpCodeInput';
export {
  ProgressIndicator,
  ProgressSteps,
  clampProgressPercent,
  formatProgressAccessibilityText,
} from './ui/ProgressIndicator';
export type { ProgressIndicatorProps, ProgressStepsProps } from './ui/ProgressIndicator';
export { SegmentedControl, resolveSegmentedActiveIndex } from './ui/SegmentedControl';
export type { SegmentedControlProps, SegmentedOption } from './ui/SegmentedControl';
export {
  AccessibleBarChart,
  computeChartBarRatio,
  buildChartAccessibilitySummary,
} from './ui/AccessibleBarChart';
export type { AccessibleBarChartProps, ChartDatum } from './ui/AccessibleBarChart';
export { AppHeader } from './ui/AppHeader';
export { StatusPill } from './ui/StatusPill';
export { ToastProvider, useToast } from './ui/ToastProvider';
export { ConfirmSheet } from './ui/ConfirmSheet';

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8E5',
    padding: 24,
    ...SHADOWS.card,
  },
  emptyStateCard: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    marginVertical: SPACING.md,
    ...SHADOWS.card,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.goldBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textMain,
    textAlign: 'center',
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: 'center',
    lineHeight: 18,
    fontWeight: '500',
  },
  emptyActionBtn: {
    marginTop: SPACING.sm,
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 12,
    borderRadius: RADIUS.full,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyActionText: {
    color: COLORS.surface,
    fontSize: 14,
    fontWeight: '700',
  },
  field: { gap: SPACING.xs },
  label: {
    fontSize: 12,
    fontWeight: '500',
    color: '#6A6A6A',
    lineHeight: 16,
  },
  inputRow: {
    height: 56,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E5E5',
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.sm,
    gap: SPACING.sm,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 2 },
  },
  input: {
    flex: 1,
    height: '100%',
    ...TYPOGRAPHY.body,
    color: COLORS.text,
    paddingVertical: 0,
  },
  skeletonCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
    ...SHADOWS.card,
  },
  skeletonHeader: {
    height: 18,
    width: '45%',
    borderRadius: 8,
    backgroundColor: COLORS.surfaceAlt,
  },
  skeletonLine: {
    height: 12,
    borderRadius: 6,
    backgroundColor: COLORS.surfaceAlt,
    width: '100%',
  },
  feedback: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  feedbackError: {
    borderColor: '#F9C7C3',
    backgroundColor: '#FDECEC',
  },
  feedbackSuccess: {
    borderColor: '#B6E9CB',
    backgroundColor: '#E6F7EE',
  },
  feedbackText: {
    ...TYPOGRAPHY.body,
    flex: 1,
  },
  inputErrorText: {
    fontSize: 12,
    fontWeight: '600',
    paddingLeft: 4,
    marginTop: 2,
  },
});

export * from './ui/ScreenRefreshControl';
