import React, { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDesignTokens } from '@/theme/designSystem';
import { UIButton } from './Button';

export function FullScreenLoader({ label = 'Loading...' }: { label?: string }) {
  const { colors } = useDesignTokens();
  return (
    <View style={[styles.fullCenter, { backgroundColor: colors.background }]}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={[styles.mutedText, { color: colors.textMuted }]}>{label}</Text>
    </View>
  );
}

export function InlineLoader({ label = 'Loading...' }: { label?: string }) {
  const { colors } = useDesignTokens();
  return (
    <View style={styles.inlineLoader}>
      <ActivityIndicator size="small" color={colors.primary} />
      <Text style={[styles.inlineText, { color: colors.textMuted }]}>{label}</Text>
    </View>
  );
}

export function InlineError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { colors, radius } = useDesignTokens();
  return (
    <View
      style={[
        styles.errorBox,
        {
          backgroundColor: colors.errorBg,
          borderColor: colors.error,
          borderRadius: radius.md,
        },
      ]}
    >
      <Ionicons name="alert-circle" size={18} color={colors.error} />
      <Text style={[styles.errorText, { color: colors.error }]}>{message}</Text>
      {onRetry ? <UIButton label="Retry" onPress={onRetry} variant="secondary" /> : null}
    </View>
  );
}

export function RetryState({
  title = 'Something went wrong',
  message,
  onRetry,
  retrying,
}: {
  title?: string;
  message: string;
  onRetry: () => void;
  retrying?: boolean;
}) {
  const { colors } = useDesignTokens();
  return (
    <View style={[styles.fullCenter, { backgroundColor: colors.background }]}>
      <Ionicons name="refresh-circle-outline" size={38} color={colors.error} />
      <Text style={[styles.stateTitle, { color: colors.textMain }]}>{title}</Text>
      <Text style={[styles.stateSub, { color: colors.textMuted }]}>{message}</Text>
      <UIButton label={retrying ? 'Retrying...' : 'Try Again'} onPress={onRetry} loading={retrying} />
    </View>
  );
}

export function OfflineState({ onRetry }: { onRetry?: () => void }) {
  const { colors } = useDesignTokens();
  return (
    <View style={[styles.fullCenter, { backgroundColor: colors.background }]}>
      <Ionicons name="cloud-offline-outline" size={40} color={colors.warning} />
      <Text style={[styles.stateTitle, { color: colors.textMain }]}>You are offline</Text>
      <Text style={[styles.stateSub, { color: colors.textMuted }]}>
        Check your internet connection and try again. Downloaded lessons remain available offline.
      </Text>
      {onRetry ? <UIButton label="Retry Connection" onPress={onRetry} variant="secondary" /> : null}
    </View>
  );
}

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
}: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors } = useDesignTokens();
  return (
    <View style={[styles.fullCenter, { backgroundColor: colors.background }]}>
      <Ionicons name="file-tray-outline" size={34} color={colors.textMuted} />
      <Text style={[styles.stateTitle, { color: colors.textMain }]}>{title}</Text>
      <Text style={[styles.stateSub, { color: colors.textMuted }]}>{message}</Text>
      {actionLabel && onAction ? <UIButton label={actionLabel} onPress={onAction} /> : null}
    </View>
  );
}

export function useFeedbackMessage() {
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const showError = useCallback((text: string) => setMessage({ type: 'error', text }), []);
  const showSuccess = useCallback((text: string) => setMessage({ type: 'success', text }), []);
  const clearMessage = useCallback(() => setMessage(null), []);
  return { message, showError, showSuccess, clearMessage };
}

const styles = StyleSheet.create({
  fullCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  inlineLoader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
  },
  inlineText: { fontSize: 13, fontWeight: '600' },
  mutedText: { fontSize: 14, fontWeight: '600' },
  errorBox: {
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  errorText: { fontSize: 13, fontWeight: '600' },
  stateTitle: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  stateSub: { fontSize: 14, textAlign: 'center' },
});
