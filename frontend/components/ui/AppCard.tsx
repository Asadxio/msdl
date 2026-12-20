import React, { PropsWithChildren } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useDesignTokens } from '@/theme/designSystem';

export type AppCardTone = 'default' | 'alt' | 'gold' | 'emerald';

export function AppCard({
  children,
  style,
  tone = 'default',
  padding = 20,
}: PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
  tone?: AppCardTone;
  padding?: number;
}>) {
  const { colors, radius, shadows } = useDesignTokens();

  const toneStyle: ViewStyle =
    tone === 'gold'
      ? { backgroundColor: colors.goldBg, borderColor: colors.goldBorder }
      : tone === 'alt'
        ? { backgroundColor: colors.surfaceAlt, borderColor: colors.border }
        : tone === 'emerald'
          ? { backgroundColor: colors.emeraldDeep, borderColor: 'rgba(216,194,138,0.28)' }
          : { backgroundColor: colors.surface, borderColor: colors.border };

  return (
    <View
      style={[
        styles.card,
        shadows.card,
        { borderRadius: radius.xl, padding },
        toneStyle,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
  },
});
