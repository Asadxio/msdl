import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import { hasSuperAdminAuthority } from '@/lib/founderPolicy';
import { usePlatformConfig } from '@/lib/platformConfig';

/**
 * Displays a global maintenance overlay for regular users when enabled by a
 * Super Admin. Super Admins see a compact top ribbon instead so they can
 * always inspect the app and turn maintenance mode back off.
 */
export function MaintenanceBanner() {
  const config = usePlatformConfig();
  const { user, profile, customClaims } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  if (!config.maintenance_enabled) return null;

  const isSuperAdmin = hasSuperAdminAuthority({
    emailVerified: user?.emailVerified,
    customClaims,
    profileRole: profile?.role,
    profileStatus: profile?.status,
  });

  if (isSuperAdmin) {
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Maintenance mode is active. Tap to open Platform Controls"
        onPress={() => router.push('/admin/platform-controls' as any)}
        style={[styles.adminBanner, { paddingTop: Math.max(insets.top, 6) }]}
      >
        <Ionicons name="construct" size={14} color="#FEF3C7" />
        <Text style={styles.adminBannerText} numberOfLines={1}>
          Maintenance Mode ACTIVE (Admin Bypass) — Tap to manage
        </Text>
      </TouchableOpacity>
    );
  }

  return (
    <View style={[styles.overlay, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
      <View style={styles.card}>
        <View style={styles.iconCircle}>
          <Ionicons name="construct-outline" size={34} color="#D97706" />
        </View>
        <Text style={styles.title}>Scheduled Maintenance</Text>
        <Text style={styles.body}>{config.maintenance_message}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  adminBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#92400E',
    paddingBottom: 6,
    paddingHorizontal: 12,
    zIndex: 9998,
  },
  adminBannerText: {
    color: '#FEF3C7',
    fontSize: 12,
    fontWeight: '700',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(6, 36, 26, 0.96)',
    zIndex: 9997,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#17332C',
    marginBottom: 8,
    textAlign: 'center',
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    color: '#71817B',
    textAlign: 'center',
  },
});
