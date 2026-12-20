import React, { useEffect, useRef } from 'react';
import {
  Animated,
  I18nManager,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { useDesignTokens } from '@/theme/designSystem';

/**
 * Safely normalizes a value/max pair into an integer percentage from 0 to 100.
 */
export function clampProgressPercent(value: number, max = 100): number {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 100;
  const safeVal = Number.isFinite(value) ? value : 0;
  const raw = (safeVal / safeMax) * 100;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

/**
 * Formats an accessible progress description without altering underlying metrics.
 */
export function formatProgressAccessibilityText(
  label: string,
  value: number,
  max = 100,
): string {
  const pct = clampProgressPercent(value, max);
  return `${label}: ${pct}%`;
}

export interface ProgressIndicatorProps {
  /** Current numeric value (0..max). */
  value: number;
  /** Upper bound (defaults to 100). */
  max?: number;
  /** Visual height of the linear bar in dp (defaults to 8). */
  height?: number;
  /** Override fill color (defaults to semantic primary or gold when completed in dark mode). */
  color?: string;
  /** Override track color (defaults to semantic border/surfaceAlt). */
  trackColor?: string;
  /** Accessible description read by TalkBack/VoiceOver. */
  accessibilityLabel: string;
  /** Show compact percentage label inline beside the bar. */
  showPercent?: boolean;
  /** Disable subtle fade/settle animation on low-end or rapid timers. */
  animated?: boolean;
  /** Force RTL alignment override (otherwise reads LanguageContext & I18nManager). */
  rtl?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Lightweight, zero-SVG linear progress indicator with TalkBack progressbar semantics,
 * restrained native opacity settle, RTL awareness, and Light/Dark theme support.
 */
export const ProgressIndicator: React.FC<ProgressIndicatorProps> = ({
  value,
  max = 100,
  height = 8,
  color,
  trackColor,
  accessibilityLabel,
  showPercent = false,
  animated = true,
  rtl,
  testID,
  style,
}) => {
  const { reduceMotion } = useTheme();
  const { isRTL } = useLanguage();
  const { colors, isDark, radius } = useDesignTokens();

  const pct = clampProgressPercent(value, max);
  const effectiveRtl = rtl ?? (isRTL || Boolean(I18nManager?.isRTL));
  const fillColor =
    color ?? (pct >= 100 && isDark ? colors.goldBright : colors.primary);
  const bgTrack = trackColor ?? (isDark ? 'rgba(148, 163, 184, 0.22)' : colors.border);

  const settleOpacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!animated || reduceMotion) {
      settleOpacity.setValue(1);
      return;
    }
    settleOpacity.setValue(0.75);
    Animated.timing(settleOpacity, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [pct, animated, reduceMotion, settleOpacity]);

  const bar = (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: pct, text: `${pct}%` }}
      style={[
        styles.track,
        {
          height,
          borderRadius: radius.full,
          backgroundColor: bgTrack,
          flexDirection: effectiveRtl ? 'row-reverse' : 'row',
        },
        showPercent ? { flex: 1 } : null,
        !showPercent ? style : null,
      ]}
    >
      <Animated.View
        style={[
          styles.fill,
          {
            width: `${pct}%`,
            backgroundColor: fillColor,
            borderRadius: radius.full,
            opacity: settleOpacity,
          },
        ]}
      />
    </View>
  );

  if (!showPercent) return bar;

  return (
    <View style={[styles.row, { flexDirection: effectiveRtl ? 'row-reverse' : 'row' }, style]}>
      {bar}
      <Text style={[styles.percentText, { color: colors.textMain }]}>{pct}%</Text>
    </View>
  );
};

export interface ProgressStepsProps {
  /** Number of completed steps. */
  completed: number;
  /** Total number of steps. */
  total: number;
  accessibilityLabel: string;
  color?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Compact step-segment progress bar suitable for short quizzes and checklists.
 */
export const ProgressSteps: React.FC<ProgressStepsProps> = ({
  completed,
  total,
  accessibilityLabel,
  color,
  testID,
  style,
}) => {
  const { isRTL } = useLanguage();
  const { colors, isDark, radius } = useDesignTokens();
  const safeTotal = Math.max(1, Math.min(20, Math.floor(total)));
  const safeCompleted = Math.max(0, Math.min(safeTotal, Math.floor(completed)));
  const activeColor = color ?? (isDark ? colors.goldBright : colors.primary);
  const inactiveColor = isDark ? 'rgba(148, 163, 184, 0.22)' : colors.border;
  const effectiveRtl = isRTL || Boolean(I18nManager?.isRTL);

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{
        min: 0,
        max: safeTotal,
        now: safeCompleted,
        text: `${safeCompleted} of ${safeTotal}`,
      }}
      style={[
        styles.stepsRow,
        { flexDirection: effectiveRtl ? 'row-reverse' : 'row' },
        style,
      ]}
    >
      {Array.from({ length: safeTotal }).map((_, idx) => (
        <View
          key={String(idx)}
          style={[
            styles.stepSeg,
            {
              backgroundColor: idx < safeCompleted ? activeColor : inactiveColor,
              borderRadius: radius.full,
            },
          ]}
        />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    gap: 8,
  },
  track: {
    width: '100%',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
  },
  percentText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    minWidth: 34,
    textAlign: 'right',
  },
  stepsRow: {
    width: '100%',
    gap: 4,
    height: 6,
  },
  stepSeg: {
    flex: 1,
    height: '100%',
  },
});
