import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useDesignTokens } from '@/theme/designSystem';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastOptions {
  message: string;
  type?: ToastType;
  durationMs?: number;
}

interface ToastContextValue {
  showToast: (options: ToastOptions | string) => void;
  hideToast: () => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
  hideToast: () => {},
});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { colors, radius, shadows, reduceMotion } = useDesignTokens();
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState<{ message: string; type: ToastType } | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(-12)).current;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hideToast = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (reduceMotion) {
      opacity.setValue(0);
      setCurrent(null);
      return;
    }
    Animated.parallel([
      Animated.timing(opacity, { toValue: 0, duration: 160, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: -12, duration: 160, useNativeDriver: true }),
    ]).start(({ finished }) => {
      if (finished) setCurrent(null);
    });
  }, [opacity, reduceMotion, translateY]);

  const showToast = useCallback(
    (options: ToastOptions | string) => {
      const normalized = typeof options === 'string' ? { message: options } : options;
      const type: ToastType = normalized.type || 'info';
      const durationMs = normalized.durationMs ?? 2800;

      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }

      if (type === 'error') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      } else if (type === 'success') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }

      setCurrent({ message: normalized.message, type });
      if (reduceMotion) {
        opacity.setValue(1);
        translateY.setValue(0);
      } else {
        opacity.setValue(0);
        translateY.setValue(-12);
        Animated.parallel([
          Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
          Animated.timing(translateY, { toValue: 0, duration: 180, useNativeDriver: true }),
        ]).start();
      }

      timerRef.current = setTimeout(() => {
        hideToast();
      }, durationMs);
    },
    [hideToast, opacity, reduceMotion, translateY],
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const tone = current
    ? {
        success: {
          bg: colors.successBg,
          border: colors.success,
          icon: 'checkmark-circle' as const,
          iconColor: colors.success,
          text: colors.textMain,
        },
        error: {
          bg: colors.errorBg,
          border: colors.error,
          icon: 'alert-circle' as const,
          iconColor: colors.error,
          text: colors.textMain,
        },
        warning: {
          bg: colors.warningBg,
          border: colors.warning,
          icon: 'warning' as const,
          iconColor: colors.warning,
          text: colors.textMain,
        },
        info: {
          bg: colors.surface,
          border: colors.primary,
          icon: 'information-circle' as const,
          iconColor: colors.primary,
          text: colors.textMain,
        },
      }[current.type]
    : null;

  return (
    <ToastContext.Provider value={{ showToast, hideToast }}>
      {children}
      {current && tone ? (
        <View
          pointerEvents="box-none"
          style={[styles.host, { top: Math.max(insets.top, 12) + 8 }]}
        >
          <Animated.View
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
            style={[
              styles.pill,
              shadows.floating,
              {
                backgroundColor: tone.bg,
                borderColor: tone.border,
                borderRadius: radius.lg,
                opacity,
                transform: [{ translateY }],
              },
            ]}
          >
            <Ionicons name={tone.icon} size={20} color={tone.iconColor} />
            <Text style={[styles.message, { color: tone.text }]} numberOfLines={3}>
              {current.message}
            </Text>
            <Pressable
              onPress={hideToast}
              accessibilityLabel="Dismiss notification"
              accessibilityRole="button"
              hitSlop={8}
            >
              <Ionicons name="close" size={18} color={colors.textMuted} />
            </Pressable>
          </Animated.View>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 10000,
    alignItems: 'center',
  },
  pill: {
    width: '100%',
    maxWidth: 460,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
  },
  message: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 19,
  },
});
