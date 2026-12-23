import React from 'react';
import {
  I18nManager,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useLanguage } from '@/context/LanguageContext';
import { useDesignTokens } from '@/theme/designSystem';

export interface SegmentedOption<T extends string = string> {
  value: T;
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  accessibilityLabel?: string;
  disabled?: boolean;
}

/**
 * Pure helper returning the index of the active option (or -1 if absent).
 */
export function resolveSegmentedActiveIndex<T extends string>(
  options: readonly SegmentedOption<T>[],
  value: T,
): number {
  return options.findIndex((opt) => opt.value === value);
}

export interface SegmentedColorOverride {
  containerBg?: string;
  borderColor?: string;
  activeBg?: string;
  activeText?: string;
  inactiveText?: string;
  iconColor?: string;
}

export interface SegmentedControlProps<T extends string = string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Use horizontal scroll mode when options exceed narrow 360dp widths. */
  scrollable?: boolean;
  /** Compact visual density while preserving >= 44dp touch targets. */
  compact?: boolean;
  /** Enable light selection haptic feedback (off on web). */
  haptics?: boolean;
  /** Optional surface palette override for themed dark/custom modal sheets. */
  colorsOverride?: SegmentedColorOverride;
  accessibilityLabel?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Zero-dependency segmented control built for SUFFAH's emerald/gold/ivory tokens.
 * Guarantees >= 44dp touch targets, RTL layout safety, dark/light contrast,
 * 360dp narrow-screen legibility, and TalkBack tablist/tab semantics.
 */
export function SegmentedControl<T extends string = string>({
  options,
  value,
  onChange,
  scrollable = false,
  compact = false,
  haptics = true,
  colorsOverride,
  accessibilityLabel,
  testID,
  style,
}: SegmentedControlProps<T>) {
  const { isRTL } = useLanguage();
  const { colors, isDark, radius } = useDesignTokens();
  const effectiveRtl = isRTL || Boolean(I18nManager?.isRTL);
  const resolvedContainerBg = colorsOverride?.containerBg ?? colors.surfaceAlt;
  const resolvedBorderColor = colorsOverride?.borderColor ?? colors.border;
  const resolvedActiveBg = colorsOverride?.activeBg ?? colors.primary;
  const resolvedActiveText = colorsOverride?.activeText ?? colors.onPrimary;
  const resolvedInactiveText = colorsOverride?.inactiveText ?? colors.textMain;
  const resolvedInactiveIcon =
    colorsOverride?.iconColor ?? (isDark ? colors.goldBright : colors.primary);

  const handlePress = (opt: SegmentedOption<T>) => {
    if (opt.disabled || opt.value === value) return;
    if (haptics && Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    onChange(opt.value);
  };

  const renderSegments = () =>
    options.map((opt) => {
      const active = opt.value === value;
      const fg = active
        ? resolvedActiveText
        : opt.disabled
          ? colors.textMuted
          : resolvedInactiveText;
      const iconColor = active
        ? resolvedActiveText
        : resolvedInactiveIcon;

      return (
        <Pressable
          key={opt.value}
          onPress={() => handlePress(opt)}
          disabled={opt.disabled}
          testID={testID ? `${testID}-${opt.value}` : undefined}
          accessibilityRole="tab"
          accessibilityLabel={opt.accessibilityLabel ?? opt.label}
          accessibilityState={{ selected: active, disabled: Boolean(opt.disabled) }}
          style={({ pressed }) => [
            scrollable ? styles.segmentScrollItem : styles.segmentEqual,
            {
              backgroundColor: active
                ? resolvedActiveBg
                : scrollable
                  ? resolvedContainerBg
                  : 'transparent',
              borderColor: active
                ? resolvedActiveBg
                : scrollable
                  ? resolvedBorderColor
                  : 'transparent',
              borderRadius: scrollable ? radius.full : radius.md,
              borderWidth: scrollable ? 1 : 0,
              paddingHorizontal: compact ? 10 : 12,
              opacity: opt.disabled ? 0.5 : pressed ? 0.85 : 1,
            },
          ]}
        >
          {opt.icon ? (
            <Ionicons
              name={opt.icon}
              size={compact ? 14 : 15}
              color={iconColor}
            />
          ) : null}
          <Text
            numberOfLines={1}
            style={[
              styles.label,
              {
                color: fg,
                fontSize: compact ? 11.5 : 12.5,
                fontWeight: active ? '800' : '600',
              },
            ]}
          >
            {opt.label}
          </Text>
        </Pressable>
      );
    });

  if (scrollable) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        testID={testID}
        accessibilityRole="tablist"
        accessibilityLabel={accessibilityLabel}
        contentContainerStyle={[
          styles.scrollContainer,
          { flexDirection: effectiveRtl ? 'row-reverse' : 'row' },
          style,
        ]}
      >
        {renderSegments()}
      </ScrollView>
    );
  }

  return (
    <View
      testID={testID}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.container,
        {
          backgroundColor: resolvedContainerBg,
          borderColor: resolvedBorderColor,
          borderRadius: radius.lg,
          flexDirection: effectiveRtl ? 'row-reverse' : 'row',
        },
        style,
      ]}
    >
      {renderSegments()}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 4,
    borderWidth: 1,
    gap: 4,
    alignItems: 'center',
  },
  scrollContainer: {
    gap: 8,
    paddingVertical: 2,
    alignItems: 'center',
  },
  segmentEqual: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
  },
  segmentScrollItem: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
  },
  label: {
    flexShrink: 1,
  },
});
