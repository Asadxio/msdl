import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { goBackOrReplace } from '@/lib/navigation';

/**
 * Branded fallback for any unknown / unmatched Expo Router paths or deep links.
 * Replaces Expo Router's default developer "Unmatched Route" screen.
 */
export default function NotFoundScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.background,
          paddingTop: insets.top + SPACING.lg,
          paddingBottom: Math.max(insets.bottom, SPACING.lg),
        },
      ]}
    >
      <Stack.Screen options={{ title: 'Page Not Found', headerShown: false }} />

      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: isDark ? colors.border : '#E2E8F0',
          },
        ]}
      >
        <View style={[styles.iconBadge, { backgroundColor: isDark ? '#1E293B' : '#ECFDF5' }]}>
          <Ionicons name="compass-outline" size={44} color={COLORS.primary} />
        </View>

        <Text style={[styles.urduHeading, { color: COLORS.primary }]}>صفحہ دستیاب نہیں</Text>
        <Text style={[styles.title, { color: colors.text }]}>Page Not Found</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          Yeh link ya screen maujood nahi hai ya move ho chuki hai. Aap Home screen par wapas ja sakte hain.
        </Text>

        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={() => router.replace('/(tabs)')}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Return to Home Screen"
        >
          <Ionicons name="home-outline" size={18} color="#FFFFFF" />
          <Text style={styles.primaryBtnText}>Home Par Wapas Jayein</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.secondaryBtn,
            { borderColor: isDark ? colors.border : '#CBD5E1' },
          ]}
          onPress={() => goBackOrReplace(router, '/(tabs)')}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={16} color={colors.text} />
          <Text style={[styles.secondaryBtnText, { color: colors.text }]}>Go Back</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    alignItems: 'center',
    borderWidth: 1,
    ...SHADOWS.card,
  },
  iconBadge: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  urduHeading: {
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 4,
    textAlign: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: SPACING.xs,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: SPACING.lg,
  },
  primaryBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    borderRadius: RADIUS.lg,
    marginBottom: SPACING.sm,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
