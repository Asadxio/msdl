import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { SPACING } from '@/constants/theme';
import { triggerMediumHaptic, triggerSelectionHaptic } from '@/lib/motion';

const PULL_THRESHOLD = 36;
const MAX_PULL_DISTANCE = 56;

interface LightSwitchCordProps {
  /** Optional callback after toggling Light <-> Dark mode */
  onToggleTheme?: (nextMode: 'Light Mode' | 'Dark Mode') => void;
}

/**
 * Tactile Light-Switch Pull Cord for Appearance & Display settings.
 * Users can pull the hanging cord downward OR tap the fixture/switch
 * to switch between Light Mode and Dark Mode with haptics and a smooth glow.
 */
export function LightSwitchCord({ onToggleTheme }: LightSwitchCordProps) {
  const { isDark, themeMode, colors, reduceMotion, setThemeMode } = useTheme();
  const [pulling, setPulling] = useState(false);

  const pullY = useRef(new Animated.Value(0)).current;
  const glowScale = useRef(new Animated.Value(1)).current;
  const glowOpacity = useRef(new Animated.Value(isDark ? 0.25 : 0.7)).current;

  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;
  const reduceMotionRef = useRef(reduceMotion);
  reduceMotionRef.current = reduceMotion;
  const crossedThresholdRef = useRef(false);

  useEffect(() => {
    if (reduceMotion) {
      glowOpacity.setValue(isDark ? 0.25 : 0.75);
      glowScale.setValue(1);
      return;
    }
    Animated.parallel([
      Animated.spring(glowScale, {
        toValue: isDark ? 0.92 : 1.08,
        friction: 6,
        tension: 90,
        useNativeDriver: true,
      }),
      Animated.timing(glowOpacity, {
        toValue: isDark ? 0.25 : 0.85,
        duration: 280,
        useNativeDriver: true,
      }),
    ]).start();
  }, [glowOpacity, glowScale, isDark, reduceMotion]);

  const commitSwitch = useCallback(() => {
    const nextMode: 'Light Mode' | 'Dark Mode' = isDarkRef.current ? 'Light Mode' : 'Dark Mode';
    triggerMediumHaptic();
    void setThemeMode(nextMode);
    onToggleTheme?.(nextMode);
  }, [onToggleTheme, setThemeMode]);

  const releaseCord = useCallback((triggered: boolean) => {
    setPulling(false);
    crossedThresholdRef.current = false;
    if (triggered) {
      commitSwitch();
    }
    if (reduceMotionRef.current) {
      pullY.setValue(0);
      return;
    }
    Animated.spring(pullY, {
      toValue: 0,
      friction: 5,
      tension: 120,
      useNativeDriver: true,
    }).start();
  }, [commitSwitch, pullY]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dy) > 4 && Math.abs(gs.dy) >= Math.abs(gs.dx),
      onPanResponderGrant: () => {
        setPulling(true);
        crossedThresholdRef.current = false;
      },
      onPanResponderMove: (_, gs) => {
        if (reduceMotionRef.current) return;
        const clamped = Math.max(0, Math.min(MAX_PULL_DISTANCE, gs.dy));
        pullY.setValue(clamped);
        if (clamped >= PULL_THRESHOLD && !crossedThresholdRef.current) {
          crossedThresholdRef.current = true;
          triggerSelectionHaptic();
        } else if (clamped < PULL_THRESHOLD) {
          crossedThresholdRef.current = false;
        }
      },
      onPanResponderRelease: (_, gs) => {
        const isTap = Math.abs(gs.dx) < 8 && Math.abs(gs.dy) < 8;
        const pulledFarEnough = gs.dy >= PULL_THRESHOLD;
        releaseCord(isTap || pulledFarEnough);
      },
      onPanResponderTerminate: () => {
        releaseCord(false);
      },
    })
  ).current;

  const cordHeightScale = pullY.interpolate({
    inputRange: [0, MAX_PULL_DISTANCE],
    outputRange: [1, 1.55],
  });

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surfaceAlt,
          borderColor: colors.border,
        },
      ]}
    >
      <View style={styles.leftInfo}>
        <View style={styles.titleRow}>
          <Animated.View
            style={[
              styles.lanternBadge,
              {
                backgroundColor: isDark ? 'rgba(229, 195, 120, 0.18)' : 'rgba(198, 161, 91, 0.22)',
                borderColor: colors.gold,
                transform: [{ scale: glowScale }],
              },
            ]}
          >
            <Animated.View style={{ opacity: glowOpacity }}>
              <Ionicons name={isDark ? 'moon' : 'sunny'} size={18} color={colors.gold} />
            </Animated.View>
          </Animated.View>
          <View style={styles.textCol}>
            <Text style={[styles.title, { color: colors.text }]}>
              {isDark ? 'Night Lamp (Dark Mode)' : 'Daylight (Light Mode)'}
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Pull or tap cord to switch room light ({themeMode})
            </Text>
          </View>
        </View>

        {/* Accessible standard toggle alternative */}
        <View style={[styles.accessibleRow, { borderTopColor: colors.border }]}>
          <Text style={[styles.accessibleLabel, { color: colors.textSecondary }]}>
            Quick Dark Mode Toggle
          </Text>
          <Switch
            value={isDark}
            onValueChange={() => commitSwitch()}
            accessibilityLabel="Switch between Light Mode and Dark Mode"
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor={colors.white}
          />
        </View>
      </View>

      {/* Hanging Pull Cord */}
      <View
        style={styles.cordStage}
        accessible
        accessibilityRole="switch"
        accessibilityState={{ checked: isDark }}
        accessibilityLabel="Pull light switch cord to toggle light and dark mode"
        accessibilityHint="Pull downward or tap to switch interface lighting"
        {...panResponder.panHandlers}
      >
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => {
            if (!pulling) commitSwitch();
          }}
          accessibilityElementsHidden
          style={styles.cordTouchTarget}
        >
          {/* Ceiling bracket */}
          <View style={[styles.ceilingCap, { backgroundColor: colors.gold }]} />

          {/* Stretchy brass cord */}
          <Animated.View
            style={[
              styles.cordLine,
              {
                backgroundColor: colors.gold,
                transform: [{ scaleY: cordHeightScale }],
              },
            ]}
          />

          {/* Tactile Tassel Knob */}
          <Animated.View
            style={[
              styles.cordKnob,
              {
                backgroundColor: isDark ? colors.primary : colors.gold,
                borderColor: colors.surface,
                transform: [{ translateY: reduceMotion ? 0 : pullY }],
              },
            ]}
          >
            <Ionicons
              name={isDark ? 'bulb-outline' : 'bulb'}
              size={15}
              color={colors.white}
            />
          </Animated.View>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    marginBottom: SPACING.sm,
    overflow: 'hidden',
  },
  leftInfo: {
    flex: 1,
    paddingRight: SPACING.sm,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  lanternBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 11,
    marginTop: 2,
    lineHeight: 15,
  },
  accessibleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
  },
  accessibleLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  cordStage: {
    width: 58,
    height: 112,
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  cordTouchTarget: {
    width: 56,
    height: 112,
    alignItems: 'center',
  },
  ceilingCap: {
    width: 18,
    height: 6,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
    opacity: 0.9,
  },
  cordLine: {
    width: 3,
    height: 36,
    borderRadius: 2,
  },
  cordKnob: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -2,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
});
