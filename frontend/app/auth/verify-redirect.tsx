import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View, useColorScheme } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SPACING, getThemeColors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { auth } from '@/lib/firebase';
import { safeReplace } from '@/lib/navigation';

/**
 * In-app landing screen for https://suffah.nooreharam.com/auth/verify-redirect
 * (configured in App Links intentFilters and ActionCodeSettings).
 * Prevents "+not-found" errors when returning from email verification or password reset links.
 */
export default function VerifyRedirectScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string }>();
  const colorScheme = useColorScheme();
  const isDarkMode = colorScheme === 'dark';
  const colors = getThemeColors(isDarkMode);
  const { user, refreshUser, refreshProfile } = useAuth();
  const [statusText, setStatusText] = useState('Confirming your account status…');
  const resolvedRef = useRef(false);

  useEffect(() => {
    if (resolvedRef.current) return;
    resolvedRef.current = true;
    let active = true;
    const resolveRedirect = async () => {
      try {
        if (params?.mode === 'resetPassword') {
          if (active) setStatusText('Returning to sign in…');
          safeReplace(router, '/auth/login');
          return;
        }
        if (auth.currentUser) {
          await refreshUser();
          await refreshProfile();
          if (!active) return;
          if (auth.currentUser.emailVerified) {
            setStatusText('Email verified! Opening SUFFAH…');
            safeReplace(router, '/');
          } else {
            setStatusText('Continuing to verification status…');
            safeReplace(router, '/auth/pending?state=verify-email');
          }
          return;
        }
        if (active) setStatusText('Redirecting to sign in…');
        safeReplace(router, '/auth/login');
      } catch {
        if (!active) return;
        safeReplace(router, auth.currentUser ? '/auth/pending' : '/auth/login');
      }
    };
    const timer = setTimeout(() => {
      void resolveRedirect();
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [params?.mode, refreshProfile, refreshUser, router]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.card, { backgroundColor: isDarkMode ? '#102820' : '#FFFFFF', borderColor: colors.border }]}>
        <ActivityIndicator size="large" color={isDarkMode ? '#34D399' : COLORS.primary} />
        <Text style={[styles.title, { color: colors.text }]}>SUFFAH</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>{statusText}</Text>
        <TouchableOpacity
          style={[styles.button, { backgroundColor: COLORS.primary }]}
          onPress={() => safeReplace(router, user ? '/auth/pending' : '/auth/login')}
          accessibilityRole="button"
          accessibilityLabel="Continue"
          testID="verify-redirect-continue-btn"
        >
          <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
          <Text style={styles.buttonText}>Continue</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.xl,
    alignItems: 'center',
    gap: SPACING.md,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  button: {
    marginTop: SPACING.sm,
    minHeight: 48,
    paddingHorizontal: SPACING.xl,
    borderRadius: RADIUS.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
