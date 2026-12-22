import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useDesignTokens } from '@/theme/designSystem';
import { SUFFAH_FONT_FAMILIES } from '@/theme/fonts';

type UIButtonProps = {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'gold' | 'ghost' | 'danger';
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
};

export function UIButton({
  label,
  onPress,
  loading,
  disabled,
  variant = 'primary',
  style,
  accessibilityLabel,
  testID,
}: UIButtonProps) {
  const { colors } = useDesignTokens();
  const isDisabled = Boolean(disabled || loading);

  const variantContainer: ViewStyle =
    variant === 'secondary'
      ? { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }
      : variant === 'gold'
        ? { backgroundColor: colors.secondary, borderWidth: 1, borderColor: colors.goldBorder }
        : variant === 'ghost'
          ? { backgroundColor: 'transparent' }
          : variant === 'danger'
            ? { backgroundColor: colors.error }
            : { backgroundColor: colors.primary };

  const textColor =
    variant === 'secondary'
      ? colors.primary
      : variant === 'ghost'
        ? colors.primary
        : variant === 'gold'
          ? colors.onGold
          : colors.onPrimary;

  return (
    <Pressable
      onPress={() => {
        if (!isDisabled) {
          Haptics.selectionAsync().catch(() => {});
          onPress();
        }
      }}
      disabled={isDisabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ disabled: isDisabled, busy: Boolean(loading) }}
      style={({ pressed }) => [
        styles.base,
        { borderRadius: 14 },
        variantContainer,
        isDisabled && styles.disabled,
        pressed && !isDisabled && styles.pressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <Text style={[styles.text, { color: textColor }]} numberOfLines={1}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.99 }],
  },
  text: {
    fontSize: 15,
    fontFamily: SUFFAH_FONT_FAMILIES.sansSemiBold,
    fontWeight: '600',
    letterSpacing: 0.15,
  },
});
