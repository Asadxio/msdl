import React from 'react';
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDesignTokens } from '@/theme/designSystem';
import { SUFFAH_FONT_FAMILIES } from '@/theme/fonts';

export interface AppHeaderProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  backLabel?: string;
  rightElement?: React.ReactNode;
  tone?: 'surface' | 'emerald';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function AppHeader({
  title,
  subtitle,
  onBack,
  backLabel = 'Go back',
  rightElement,
  tone = 'surface',
  style,
  testID,
}: AppHeaderProps) {
  const { colors, typography, isRtl } = useDesignTokens();
  const insets = useSafeAreaInsets();
  const isEmerald = tone === 'emerald';

  const bg = isEmerald ? colors.emeraldDeep : colors.surface;
  const fg = isEmerald ? '#FFFFFF' : colors.textMain;
  const subFg = isEmerald ? colors.goldBright : colors.goldText;
  const border = isEmerald ? 'rgba(216, 194, 138, 0.25)' : colors.border;
  const backBg = isEmerald ? 'rgba(255,255,255,0.12)' : colors.surfaceAlt;

  return (
    <View
      testID={testID}
      style={[
        styles.header,
        {
          paddingTop: insets.top + 8,
          backgroundColor: bg,
          borderBottomColor: border,
        },
        style,
      ]}
    >
      <View style={styles.sideSlot}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel={backLabel}
            style={({ pressed }) => [
              styles.backBtn,
              { backgroundColor: backBg, opacity: pressed ? 0.78 : 1 },
            ]}
          >
            <Ionicons name={isRtl ? 'chevron-forward' : 'arrow-back'} size={20} color={fg} />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.centerSlot}>
        {subtitle ? (
          <Text
            style={[
              typography.overline,
              {
                color: subFg,
                textAlign: 'center',
                fontFamily: SUFFAH_FONT_FAMILIES.sansSemiBold,
              },
            ]}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        ) : null}
        <Text
          style={[
            typography.h3,
            {
              color: fg,
              textAlign: 'center',
              fontFamily: SUFFAH_FONT_FAMILIES.sansBold,
              letterSpacing: -0.2,
            },
          ]}
          numberOfLines={1}
        >
          {title}
        </Text>
      </View>

      <View style={[styles.sideSlot, styles.rightSlot]}>{rightElement}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    gap: 8,
  },
  sideSlot: {
    minWidth: 48,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  rightSlot: {
    alignItems: 'flex-end',
  },
  centerSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
