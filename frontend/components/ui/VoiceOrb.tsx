import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';

export type VoiceOrbState = 'idle' | 'listening' | 'speaking';

interface VoiceOrbProps {
  /** Current audio interaction state */
  state: VoiceOrbState;
  /** Normalized mic volume level 0..1 when listening */
  level?: number;
  /** Optional status caption displayed alongside the orb */
  label?: string;
  /** Compact size variant for tight toolbars */
  size?: number;
}

/**
 * Voice-reactive orb that reflects live microphone input ('listening')
 * and assistant/teacher speech ('speaking') while honoring Reduce Motion.
 */
export function VoiceOrb({
  state,
  level = 0,
  label,
  size = 56,
}: VoiceOrbProps) {
  const { colors, reduceMotion } = useTheme();

  const orbScale = useRef(new Animated.Value(1)).current;
  const ring1Scale = useRef(new Animated.Value(1)).current;
  const ring1Opacity = useRef(new Animated.Value(0)).current;
  const ring2Scale = useRef(new Animated.Value(1)).current;
  const ring2Opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion || state === 'idle') {
      orbScale.stopAnimation();
      ring1Scale.stopAnimation();
      ring1Opacity.stopAnimation();
      ring2Scale.stopAnimation();
      ring2Opacity.stopAnimation();
      orbScale.setValue(1);
      ring1Scale.setValue(1);
      ring1Opacity.setValue(state === 'idle' ? 0 : 0.35);
      ring2Scale.setValue(1);
      ring2Opacity.setValue(0);
      return;
    }

    if (state === 'listening') {
      const clamped = Math.max(0, Math.min(1, level));
      const targetOrb = 1 + clamped * 0.24;
      const targetRing1 = 1.12 + clamped * 0.38;
      const targetRing2 = 1.24 + clamped * 0.56;

      Animated.parallel([
        Animated.spring(orbScale, {
          toValue: targetOrb,
          friction: 6,
          tension: 120,
          useNativeDriver: true,
        }),
        Animated.timing(ring1Scale, {
          toValue: targetRing1,
          duration: 140,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(ring1Opacity, {
          toValue: 0.25 + clamped * 0.4,
          duration: 140,
          useNativeDriver: true,
        }),
        Animated.timing(ring2Scale, {
          toValue: targetRing2,
          duration: 180,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(ring2Opacity, {
          toValue: 0.14 + clamped * 0.28,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
      return;
    }

    // Separate rhythmic gold-emerald shimmer animation for 'speaking' state
    const speakLoop = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(orbScale, {
            toValue: 1.1,
            duration: 520,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(ring1Scale, {
            toValue: 1.38,
            duration: 520,
            useNativeDriver: true,
          }),
          Animated.timing(ring1Opacity, {
            toValue: 0.45,
            duration: 520,
            useNativeDriver: true,
          }),
          Animated.timing(ring2Scale, {
            toValue: 1.6,
            duration: 520,
            useNativeDriver: true,
          }),
          Animated.timing(ring2Opacity, {
            toValue: 0.2,
            duration: 520,
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(orbScale, {
            toValue: 0.96,
            duration: 520,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(ring1Scale, {
            toValue: 1.08,
            duration: 520,
            useNativeDriver: true,
          }),
          Animated.timing(ring1Opacity, {
            toValue: 0.18,
            duration: 520,
            useNativeDriver: true,
          }),
          Animated.timing(ring2Scale, {
            toValue: 1.18,
            duration: 520,
            useNativeDriver: true,
          }),
          Animated.timing(ring2Opacity, {
            toValue: 0.08,
            duration: 520,
            useNativeDriver: true,
          }),
        ]),
      ])
    );
    speakLoop.start();
    return () => {
      speakLoop.stop();
    };
  }, [level, orbScale, reduceMotion, ring1Opacity, ring1Scale, ring2Opacity, ring2Scale, state]);

  const orbBg = state === 'speaking' ? colors.gold : state === 'listening' ? colors.primary : colors.surfaceAlt;
  const ringColor = state === 'speaking' ? colors.gold : colors.primary;
  const iconName: keyof typeof Ionicons.glyphMap =
    state === 'listening' ? 'mic' : state === 'speaking' ? 'volume-high' : 'mic-outline';
  const iconColor = state === 'idle' ? colors.textSecondary : colors.white;

  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityLabel={
        label ||
        (state === 'listening'
          ? 'Microphone active, listening to voice'
          : state === 'speaking'
            ? 'Assistant responding'
            : 'Voice orb ready')
      }
      accessibilityLiveRegion="polite"
    >
      <View style={[styles.stage, { width: size * 1.65, height: size * 1.65 }]}>
        <Animated.View
          style={[
            styles.auraRing,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: ringColor,
              opacity: ring2Opacity,
              transform: [{ scale: ring2Scale }],
            },
          ]}
        />
        <Animated.View
          style={[
            styles.auraRing,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: ringColor,
              opacity: ring1Opacity,
              transform: [{ scale: ring1Scale }],
            },
          ]}
        />
        <Animated.View
          style={[
            styles.coreOrb,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: orbBg,
              borderColor: state === 'listening' ? colors.gold : colors.border,
              transform: [{ scale: orbScale }],
            },
          ]}
        >
          <Ionicons name={iconName} size={Math.round(size * 0.42)} color={iconColor} />
        </Animated.View>
      </View>
      {label ? (
        <Text style={[styles.caption, { color: colors.textSecondary }]} numberOfLines={1}>
          {label}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  auraRing: {
    position: 'absolute',
  },
  coreOrb: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  caption: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
  },
});
