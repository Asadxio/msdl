import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { angleToDigitIndex, triggerLightHaptic, triggerSelectionHaptic } from '@/lib/motion';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
const DIAL_SIZE = 228;
const DIAL_CENTER = DIAL_SIZE / 2;

export { angleToDigitIndex };

interface SafeDialPadProps {
  disabled?: boolean;
  onSelectDigit: (digit: string) => void;
  onDelete: () => void;
  onBiometricPress?: () => void;
  hasBiometrics?: boolean;
  canDelete?: boolean;
}

/**
 * Tactile combination-safe rotary dial for the Privacy Lock screen.
 * Does NOT replace PIN/biometric verification; submits digits directly
 * into the existing authoritative PIN verification pipeline.
 */
export function SafeDialPad({
  disabled = false,
  onSelectDigit,
  onDelete,
  onBiometricPress,
  hasBiometrics = false,
  canDelete = false,
}: SafeDialPadProps) {
  const { colors, reduceMotion } = useTheme();
  const [activeDigit, setActiveDigit] = useState(0);
  const dialRef = useRef<View | null>(null);
  const centerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const activeDigitRef = useRef(0);
  activeDigitRef.current = activeDigit;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  const rotationAnim = useRef(new Animated.Value(0)).current;

  const rotateToIndex = useCallback(
    (index: number) => {
      const wrapped = ((index % 10) + 10) % 10;
      const deg = wrapped * 36;
      if (wrapped !== activeDigitRef.current) {
        triggerSelectionHaptic();
      }
      setActiveDigit(wrapped);
      if (reduceMotion) {
        rotationAnim.setValue(deg);
      } else {
        Animated.spring(rotationAnim, {
          toValue: deg,
          friction: 7,
          tension: 110,
          useNativeDriver: true,
        }).start();
      }
    },
    [reduceMotion, rotationAnim]
  );

  useEffect(() => {
    rotationAnim.setValue(activeDigit * 36);
  }, [activeDigit, rotationAnim]);

  const measureCenter = useCallback(() => {
    dialRef.current?.measureInWindow((x, y, width, height) => {
      if (width > 0 && height > 0) {
        centerRef.current = { x: x + width / 2, y: y + height / 2 };
      }
    });
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabledRef.current,
      onMoveShouldSetPanResponder: (_, gs) =>
        !disabledRef.current && (Math.abs(gs.dx) > 4 || Math.abs(gs.dy) > 4),
      onPanResponderGrant: () => {
        measureCenter();
      },
      onPanResponderMove: (evt) => {
        if (disabledRef.current) return;
        const { pageX, pageY } = evt.nativeEvent;
        const cx = centerRef.current.x;
        const cy = centerRef.current.y;
        if (!cx && !cy) return;
        const dx = pageX - cx;
        const dy = pageY - cy;
        if (Math.hypot(dx, dy) < 18) return;
        const rad = Math.atan2(dy, dx);
        const degClockwiseFromTop = (rad * 180) / Math.PI + 90;
        rotateToIndex(angleToDigitIndex(degClockwiseFromTop));
      },
    })
  ).current;

  const handleConfirmDigit = () => {
    if (disabled) return;
    triggerLightHaptic();
    onSelectDigit(String(activeDigit));
  };

  const rotateInterpolate = rotationAnim.interpolate({
    inputRange: [0, 360],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={styles.wrapper}>
      <View
        ref={dialRef}
        onLayout={measureCenter}
        style={[
          styles.dialOuter,
          {
            backgroundColor: colors.surface,
            borderColor: colors.gold,
          },
        ]}
        {...panResponder.panHandlers}
      >
        {/* Fixed top notch indicator */}
        <View style={[styles.topNotch, { backgroundColor: colors.gold }]} />

        {/* Number Ring */}
        {DIGITS.map((digit, index) => {
          const angleRad = ((index * 36 - 90) * Math.PI) / 180;
          const r = 88;
          const left = DIAL_CENTER + r * Math.cos(angleRad) - 14;
          const top = DIAL_CENTER + r * Math.sin(angleRad) - 14;
          const selected = index === activeDigit;
          return (
            <TouchableOpacity
              key={digit}
              onPress={() => rotateToIndex(index)}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={`Dial digit ${digit}`}
              style={[
                styles.tickButton,
                { left, top },
                selected && { backgroundColor: colors.primary },
              ]}
            >
              <Text
                style={[
                  styles.tickText,
                  { color: selected ? colors.white : colors.text },
                ]}
              >
                {digit}
              </Text>
            </TouchableOpacity>
          );
        })}

        {/* Inner Rotatable Brass-Trimmed Knob */}
        <Animated.View
          style={[
            styles.knob,
            {
              backgroundColor: colors.primaryDeep,
              borderColor: colors.gold,
              transform: [{ rotate: rotateInterpolate }],
            },
          ]}
        >
          <View style={[styles.knobPointer, { backgroundColor: colors.gold }]} />
        </Animated.View>

        {/* Center Confirm Tap Target */}
        <TouchableOpacity
          style={[styles.centerConfirmBtn, { backgroundColor: colors.primary }]}
          onPress={handleConfirmDigit}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`Enter selected digit ${activeDigit}`}
          activeOpacity={0.8}
        >
          <Text style={[styles.centerDigitText, { color: colors.white }]}>
            {activeDigit}
          </Text>
          <Text style={styles.centerSubText}>ENTER</Text>
        </TouchableOpacity>
      </View>

      {/* Accessible Non-Gesture Stepper & Unlock Controls */}
      <View style={styles.controlsRow}>
        <TouchableOpacity
          style={[styles.stepBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={() => rotateToIndex(activeDigit - 1)}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Previous digit"
        >
          <Ionicons name="chevron-back" size={18} color={colors.text} />
        </TouchableOpacity>

        {hasBiometrics && onBiometricPress ? (
          <TouchableOpacity
            style={[styles.stepBtn, { backgroundColor: colors.successBg, borderColor: colors.primary }]}
            onPress={onBiometricPress}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel="Unlock with fingerprint or biometrics"
          >
            <Ionicons name="finger-print" size={20} color={colors.primary} />
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          style={[styles.confirmPill, { backgroundColor: colors.primary }]}
          onPress={handleConfirmDigit}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`Confirm digit ${activeDigit}`}
        >
          <Ionicons name="checkmark" size={16} color={colors.white} />
          <Text style={[styles.confirmPillText, { color: colors.white }]}>
            Digit {activeDigit}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.stepBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={() => rotateToIndex(activeDigit + 1)}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Next digit"
        >
          <Ionicons name="chevron-forward" size={18} color={colors.text} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.stepBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={onDelete}
          disabled={disabled || !canDelete}
          accessibilityRole="button"
          accessibilityLabel="Delete last PIN digit"
        >
          <Ionicons
            name="backspace-outline"
            size={18}
            color={canDelete ? colors.text : colors.textMuted}
          />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    gap: 14,
  },
  dialOuter: {
    width: DIAL_SIZE,
    height: DIAL_SIZE,
    borderRadius: DIAL_SIZE / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  topNotch: {
    position: 'absolute',
    top: -5,
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  tickButton: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickText: {
    fontSize: 13,
    fontWeight: '800',
  },
  knob: {
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 8,
  },
  knobPointer: {
    width: 6,
    height: 14,
    borderRadius: 3,
  },
  centerConfirmBtn: {
    position: 'absolute',
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  centerDigitText: {
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 24,
  },
  centerSubText: {
    fontSize: 8,
    fontWeight: '800',
    color: '#FDE68A',
    letterSpacing: 0.8,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
  },
  confirmPillText: {
    fontSize: 13,
    fontWeight: '800',
  },
});
