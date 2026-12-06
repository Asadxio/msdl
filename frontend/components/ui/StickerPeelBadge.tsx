import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { triggerLightHaptic } from '@/lib/motion';

interface StickerPeelBadgeProps {
  /** Only transitions to peeled state when existing app logic confirms completion */
  completed: boolean;
  /** Completed content revealed underneath after the corner sticker peels off */
  children: React.ReactNode;
  /** Optional diameter of square badge */
  size?: number;
  /** Accessible label describing the badge & completion state */
  accessibilityLabel?: string;
}

/**
 * Interactive Sticker-Peel completion seal.
 * When `completed` is genuinely true, lifts the metallic top sticker from its
 * curled corner and peels it away to reveal the completed badge beneath.
 * Includes a tap-based accessible reveal alternative and respects Reduce Motion.
 */
export function StickerPeelBadge({
  completed,
  children,
  size = 44,
  accessibilityLabel = 'Completion achievement badge',
}: StickerPeelBadgeProps) {
  const { colors, reduceMotion } = useTheme();
  const [revealed, setRevealed] = useState(completed);
  const peelProgress = useRef(new Animated.Value(completed ? 1 : 0)).current;
  const prevCompletedRef = useRef(completed);

  const runPeelAnimation = (toRevealed: boolean) => {
    if (reduceMotion) {
      peelProgress.setValue(toRevealed ? 1 : 0);
      setRevealed(toRevealed);
      if (toRevealed) triggerLightHaptic();
      return;
    }

    Animated.timing(peelProgress, {
      toValue: toRevealed ? 1 : 0,
      duration: 520,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && toRevealed) {
        setRevealed(true);
        triggerLightHaptic();
      } else if (finished && !toRevealed) {
        setRevealed(false);
      }
    });
  };

  useEffect(() => {
    if (completed && !prevCompletedRef.current) {
      prevCompletedRef.current = true;
      runPeelAnimation(true);
    } else if (!completed) {
      prevCompletedRef.current = false;
      setRevealed(false);
      peelProgress.setValue(0);
    } else if (completed && prevCompletedRef.current && !revealed) {
      setRevealed(true);
      peelProgress.setValue(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [completed, reduceMotion]);

  const stickerTranslateX = peelProgress.interpolate({
    inputRange: [0, 0.45, 1],
    outputRange: [0, 8, size * 0.9],
  });
  const stickerTranslateY = peelProgress.interpolate({
    inputRange: [0, 0.45, 1],
    outputRange: [0, -8, -size * 0.85],
  });
  const stickerRotate = peelProgress.interpolate({
    inputRange: [0, 0.45, 1],
    outputRange: ['0deg', '-14deg', '-32deg'],
  });
  const stickerScale = peelProgress.interpolate({
    inputRange: [0, 0.45, 1],
    outputRange: [1, 1.06, 0.65],
  });
  const stickerOpacity = peelProgress.interpolate({
    inputRange: [0, 0.65, 1],
    outputRange: [1, 0.9, 0],
  });
  const curlScale = peelProgress.interpolate({
    inputRange: [0, 0.4, 1],
    outputRange: [0.4, 1.2, 0.5],
  });

  return (
    <TouchableOpacity
      style={[styles.container, { width: size, height: size }]}
      onPress={() => {
        if (completed && !reduceMotion) {
          // Allow replaying the peel celebrate gently without altering completion state
          peelProgress.setValue(0);
          runPeelAnimation(true);
        }
      }}
      disabled={!completed}
      activeOpacity={0.85}
      accessible
      accessibilityRole="button"
      accessibilityLabel={`${accessibilityLabel}, ${completed ? 'completed' : 'pending'}`}
    >
      {/* Underlying completed badge */}
      <View style={styles.underneath}>{children}</View>

      {/* Top Metallic Corner-Curl Sticker Layer */}
      {(!completed || !revealed) && !reduceMotion ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.stickerOverlay,
            {
              width: size,
              height: size,
              borderRadius: size * 0.32,
              backgroundColor: colors.goldBg,
              borderColor: colors.gold,
              opacity: stickerOpacity,
              transform: [
                { translateX: stickerTranslateX },
                { translateY: stickerTranslateY },
                { rotate: stickerRotate },
                { scale: stickerScale },
              ],
            },
          ]}
        >
          <Ionicons
            name={completed ? 'sparkles' : 'ellipse-outline'}
            size={Math.max(14, Math.round(size * 0.44))}
            color={colors.goldText}
          />
          {/* Subtle curled corner triangle */}
          <Animated.View
            style={[
              styles.curledCorner,
              {
                borderTopColor: colors.gold,
                transform: [{ scale: curlScale }],
              },
            ]}
          />
        </Animated.View>
      ) : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  underneath: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickerOverlay: {
    position: 'absolute',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
    overflow: 'hidden',
  },
  curledCorner: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 0,
    height: 0,
    borderStyle: 'solid',
    borderRightWidth: 10,
    borderTopWidth: 10,
    borderRightColor: 'transparent',
    opacity: 0.75,
  },
});
