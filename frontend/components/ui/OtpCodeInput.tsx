import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '@/context/ThemeContext';
import { useDesignTokens } from '@/theme/designSystem';

export type OtpCodeStatus = 'idle' | 'error' | 'success';

/**
 * Strips non-digit characters and enforces the configured upper bound.
 */
export function sanitizeOtpValue(raw: string, maxLength: number): string {
  const safeMax = Math.max(1, Math.floor(maxLength));
  return String(raw ?? '').replace(/\D/g, '').slice(0, safeMax);
}

/**
 * Distributes pasted text into fixed or expanding digit slots.
 */
export function distributeOtpPaste(raw: string, maxLength: number): string[] {
  const clean = sanitizeOtpValue(raw, maxLength);
  return clean.split('');
}

export interface OtpCodeInputProps {
  value: string;
  onChangeText: (digits: string) => void;
  /** Initial visible slots (defaults to 6 for OTP; pass 4 for PIN). */
  length?: number;
  /** Optional upper limit larger than `length` to avoid truncating variable-length PINs. */
  maxLength?: number;
  /** Render masked bullets (recommended for privacy PINs). */
  masked?: boolean;
  /** Mode adjusts keyboard autofill hints (`sms-otp` vs `off`). */
  mode?: 'otp' | 'pin';
  status?: OtpCodeStatus;
  disabled?: boolean;
  autoFocus?: boolean;
  onComplete?: (digits: string) => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Zero-dependency OTP / PIN code input compatible with Expo SDK 54 & RN 0.81.5.
 * Uses a single native TextInput overlay so paste, SMS autofill, backspace, and
 * TalkBack remain reliable across Android OEM keyboards and RTL layouts.
 * Digit order is explicitly locked to LTR as required for numeric codes.
 */
export const OtpCodeInput: React.FC<OtpCodeInputProps> = ({
  value,
  onChangeText,
  length = 6,
  maxLength,
  masked = false,
  mode = 'otp',
  status = 'idle',
  disabled = false,
  autoFocus = false,
  onComplete,
  accessibilityLabel = mode === 'pin' ? 'Private PIN input' : 'Verification code input',
  accessibilityHint = mode === 'pin' ? 'Enter your numeric PIN' : 'Enter or paste the numeric code',
  testID,
  style,
}) => {
  const { reduceMotion } = useTheme();
  const { colors, isDark, radius } = useDesignTokens();
  const inputRef = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  const shakeAnim = useRef(new Animated.Value(0)).current;

  const baseLength = Math.max(1, Math.min(8, Math.floor(length)));
  const effectiveMax = Math.max(baseLength, Math.min(12, Math.floor(maxLength ?? baseLength)));
  const digits = sanitizeOtpValue(value, effectiveMax);
  const visibleSlots = Math.min(8, Math.max(baseLength, digits.length));

  useEffect(() => {
    if (status === 'error' && !reduceMotion) {
      Animated.sequence([
        Animated.timing(shakeAnim, { toValue: 6, duration: 55, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: -6, duration: 55, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: 4, duration: 45, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: 0, duration: 45, useNativeDriver: true }),
      ]).start();
    } else {
      shakeAnim.setValue(0);
    }
  }, [status, reduceMotion, shakeAnim]);

  const handleChange = (nextRaw: string) => {
    const clean = sanitizeOtpValue(nextRaw, effectiveMax);
    onChangeText(clean);
    if (mode === 'otp' && clean.length === effectiveMax && onComplete) {
      onComplete(clean);
    }
  };

  const activeIndex = Math.min(digits.length, visibleSlots - 1);
  const overflowCount = Math.max(0, digits.length - visibleSlots);

  const borderForSlot = (idx: number): string => {
    if (status === 'error') return colors.error;
    if (status === 'success') return colors.success;
    if (focused && idx === activeIndex) return isDark ? colors.goldBright : colors.primary;
    if (digits[idx]) return colors.primary;
    return colors.border;
  };

  const backgroundForSlot = (idx: number): string => {
    if (status === 'error') return colors.errorBg;
    if (status === 'success') return colors.successBg;
    if (focused && idx === activeIndex) {
      return isDark ? colors.emeraldTint : '#F4FAF7';
    }
    return colors.surfaceAlt;
  };

  return (
    <Animated.View
      testID={testID}
      style={[
        styles.wrapper,
        { transform: [{ translateX: shakeAnim }] },
        disabled && styles.disabled,
        style,
      ]}
    >
      <Pressable
        onPress={() => {
          if (!disabled) inputRef.current?.focus();
        }}
        accessible={false}
        style={styles.cellsRow}
      >
        {Array.from({ length: visibleSlots }).map((_, idx) => {
          const char = digits[idx] ?? '';
          const isCurrent = focused && idx === activeIndex && digits.length < effectiveMax;
          return (
            <View
              key={String(idx)}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[
                styles.cell,
                {
                  borderColor: borderForSlot(idx),
                  backgroundColor: backgroundForSlot(idx),
                  borderRadius: radius.md,
                  borderWidth: focused && idx === activeIndex ? 2 : 1.25,
                },
              ]}
            >
              <Text
                style={[
                  styles.cellText,
                  {
                    color: status === 'error' ? colors.error : colors.textMain,
                  },
                ]}
              >
                {char ? (masked ? '•' : char) : isCurrent ? '|' : ''}
              </Text>
            </View>
          );
        })}
        {overflowCount > 0 ? (
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[styles.overflowBadge, { backgroundColor: colors.emeraldTint, borderRadius: radius.full }]}
          >
            <Text style={[styles.overflowText, { color: colors.primary }]}>+{overflowCount}</Text>
          </View>
        ) : null}
      </Pressable>

      <TextInput
        ref={inputRef}
        value={digits}
        onChangeText={handleChange}
        editable={!disabled}
        autoFocus={autoFocus}
        keyboardType="number-pad"
        inputMode="numeric"
        maxLength={effectiveMax}
        caretHidden
        secureTextEntry={masked}
        textContentType={mode === 'otp' ? 'oneTimeCode' : 'none'}
        autoComplete={mode === 'otp' ? 'sms-otp' : 'off'}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled }}
        accessibilityValue={{
          text:
            digits.length === 0
              ? 'Empty'
              : masked
                ? `${digits.length} digits entered`
                : `${digits.split('').join(' ')} (${digits.length} of ${effectiveMax})`,
        }}
        style={styles.hiddenInput}
      />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    position: 'relative',
    // Numeric OTP/PIN entry must stay left-to-right even inside RTL locales.
    direction: 'ltr',
  },
  disabled: {
    opacity: 0.55,
  },
  cellsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    direction: 'ltr',
  },
  cell: {
    flex: 1,
    minWidth: 36,
    maxWidth: 52,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellText: {
    fontSize: 20,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    writingDirection: 'ltr',
    textAlign: 'center',
  },
  overflowBadge: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    minHeight: 30,
    justifyContent: 'center',
    alignItems: 'center',
  },
  overflowText: {
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  hiddenInput: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.01,
    fontSize: 18,
    writingDirection: 'ltr',
  },
});
