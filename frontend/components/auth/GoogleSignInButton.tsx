import React from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useColorScheme,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getThemeColors } from '@/constants/theme';

export interface GoogleSignInButtonProps {
  label?: string;
  dividerLabel?: string;
  loading?: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}

/**
 * Official Google Sign-In button with optional divider for Auth screens.
 * Supports light/dark mode and >= 52dp accessible tap target.
 */
export function GoogleSignInButton({
  label = 'Continue with Google',
  dividerLabel = 'or continue with email',
  loading = false,
  disabled = false,
  onPress,
  testID = 'google-signin-btn',
}: GoogleSignInButtonProps) {
  const colorScheme = useColorScheme();
  const isDarkMode = colorScheme === 'dark';
  const colors = getThemeColors(isDarkMode);

  if (Platform.OS === 'web') {
    return null;
  }

  return (
    <View style={styles.wrap}>
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={onPress}
        disabled={disabled || loading}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: disabled || loading, busy: loading }}
        testID={testID}
        style={[
          styles.button,
          {
            backgroundColor: isDarkMode ? '#FFFFFF' : '#FFFFFF',
            borderColor: isDarkMode ? '#E7E4DA' : '#E7E4DA',
            opacity: disabled || loading ? 0.72 : 1,
          },
        ]}
      >
        {loading ? (
          <View style={styles.innerRow}>
            <ActivityIndicator size="small" color="#17332C" />
            <Text style={styles.buttonText}>Connecting to Google…</Text>
          </View>
        ) : (
          <View style={styles.innerRow}>
            <View style={styles.badge}>
              <Ionicons name="logo-google" size={18} color="#EA4335" />
            </View>
            <Text style={styles.buttonText}>{label}</Text>
          </View>
        )}
      </TouchableOpacity>

      <View style={styles.dividerRow}>
        <View style={[styles.dividerLine, { backgroundColor: isDarkMode ? '#24463A' : '#E2E8E5' }]} />
        <Text style={[styles.dividerText, { color: colors.textMuted }]}>{dividerLabel}</Text>
        <View style={[styles.dividerLine, { backgroundColor: isDarkMode ? '#24463A' : '#E2E8E5' }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    gap: 14,
  },
  button: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1.2,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  innerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  badge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#17332C',
    letterSpacing: 0.2,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
});
