import React, { useMemo, useRef } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { COLORS, SHADOWS } from '@/constants/theme';

export interface SwipeableMessageRowProps {
  children: React.ReactNode;
  onSwipeReply: () => void;
  onLongPress: () => void;
  disabled?: boolean;
}

/**
 * Swipeable Message Container for Swipe-to-Reply
 */
export const SwipeableMessageRow = React.memo(function SwipeableMessageRow({
  children,
  onSwipeReply,
  onLongPress,
  disabled,
}: SwipeableMessageRowProps) {
  const panX = useRef(new Animated.Value(0)).current;
  const replyTriggeredRef = useRef(false);

  const panResponder = useMemo(() => {
    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        if (disabled) return false;
        // Only horizontal swipe to right (dx > 12) without major vertical displacement
        return gestureState.dx > 12 && Math.abs(gestureState.dy) < 18;
      },
      onPanResponderMove: (_, gestureState) => {
        if (disabled) return;
        if (gestureState.dx > 0) {
          const clamped = Math.min(gestureState.dx, 70);
          panX.setValue(clamped);
          if (clamped >= 50 && !replyTriggeredRef.current) {
            replyTriggeredRef.current = true;
            try {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            } catch {}
          }
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (disabled) return;
        if (gestureState.dx >= 50 || replyTriggeredRef.current) {
          onSwipeReply();
        }
        replyTriggeredRef.current = false;
        Animated.spring(panX, {
          toValue: 0,
          useNativeDriver: true,
          bounciness: 4,
        }).start();
      },
      onPanResponderTerminate: () => {
        replyTriggeredRef.current = false;
        Animated.spring(panX, {
          toValue: 0,
          useNativeDriver: true,
        }).start();
      },
    });
  }, [disabled, onSwipeReply, panX]);

  const replyIconOpacity = panX.interpolate({
    inputRange: [0, 25, 50],
    outputRange: [0, 0.4, 1],
    extrapolate: 'clamp',
  });

  const replyIconScale = panX.interpolate({
    inputRange: [0, 40, 55],
    outputRange: [0.6, 0.9, 1.15],
    extrapolate: 'clamp',
  });

  return (
    <View style={styles.swipeableContainer}>
      <Animated.View
        style={[
          styles.swipeReplyIconWrap,
          {
            opacity: replyIconOpacity,
            transform: [{ scale: replyIconScale }],
          },
        ]}
      >
        <View style={styles.swipeReplyCircle}>
          <Ionicons name="arrow-undo" size={16} color="#fff" />
        </View>
      </Animated.View>

      <Animated.View
        {...panResponder.panHandlers}
        style={{ transform: [{ translateX: panX }] }}
      >
        <TouchableOpacity
          activeOpacity={0.88}
          onLongPress={onLongPress}
          delayLongPress={260}
          accessibilityRole="button"
          accessibilityLabel="Message actions"
          accessibilityHint="Long press to react, reply, or delete"
        >
          {children}
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  swipeableContainer: {
    position: 'relative',
    width: '100%',
  },
  swipeReplyIconWrap: {
    position: 'absolute',
    left: 8,
    top: '50%',
    marginTop: -16,
    zIndex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swipeReplyCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.card,
  },
});
