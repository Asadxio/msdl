import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDesignTokens } from '@/theme/designSystem';

export type StatusTone = 'emerald' | 'gold' | 'warning' | 'error' | 'info' | 'neutral';

export interface StatusPillProps {
  label: string;
  tone?: StatusTone;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
}

export function StatusPill({ label, tone = 'neutral', icon, style }: StatusPillProps) {
  const { colors, radius } = useDesignTokens();

  const palette = {
    emerald: { bg: colors.successBg, border: colors.primary, text: colors.primary },
    gold: { bg: colors.goldBg, border: colors.goldBorder, text: colors.goldText },
    warning: { bg: colors.warningBg, border: colors.warning, text: colors.warning },
    error: { bg: colors.errorBg, border: colors.error, text: colors.error },
    info: { bg: colors.infoBg, border: colors.info, text: colors.info },
    neutral: { bg: colors.surfaceAlt, border: colors.border, text: colors.textMuted },
  }[tone];

  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderRadius: radius.full,
        },
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={13} color={palette.text} /> : null}
      <Text style={[styles.label, { color: palette.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
