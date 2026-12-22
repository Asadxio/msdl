import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useToast } from '@/components/ui/ToastProvider';
import { hasSuperAdminAuthority } from '@/lib/founderPolicy';
import { goBackOrReplace } from '@/lib/navigation';
import {
  DEFAULT_PLATFORM_CONFIG,
  savePlatformConfig,
  usePlatformConfig,
} from '@/lib/platformConfig';
import { COLORS, RADIUS, SPACING } from '@/constants/theme';

export default function PlatformControlsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { showToast } = useToast();
  const { user, profile, customClaims } = useAuth();
  const liveConfig = usePlatformConfig();

  const isSuperAdmin = hasSuperAdminAuthority({
    emailVerified: user?.emailVerified,
    customClaims,
    profileRole: profile?.role,
    profileStatus: profile?.status,
  });

  const [maintenanceEnabled, setMaintenanceEnabled] = useState(liveConfig.maintenance_enabled);
  const [maintenanceMessage, setMaintenanceMessage] = useState(liveConfig.maintenance_message);
  const [signupsEnabled, setSignupsEnabled] = useState(liveConfig.signups_enabled);
  const [aiEnabled, setAiEnabled] = useState(liveConfig.ai_enabled);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setMaintenanceEnabled(liveConfig.maintenance_enabled);
    setMaintenanceMessage(liveConfig.maintenance_message || DEFAULT_PLATFORM_CONFIG.maintenance_message);
    setSignupsEnabled(liveConfig.signups_enabled);
    setAiEnabled(liveConfig.ai_enabled);
  }, [
    liveConfig.maintenance_enabled,
    liveConfig.maintenance_message,
    liveConfig.signups_enabled,
    liveConfig.ai_enabled,
  ]);

  if (!isSuperAdmin && profile) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Ionicons name="lock-closed-outline" size={48} color={COLORS.error} />
        <Text style={[styles.errorTitle, { color: colors.text }]}>Super Admin Only</Text>
        <Text style={[styles.errorSub, { color: colors.textMuted }]}>
          Only verified platform Super Admins can modify global feature flags.
        </Text>
        <TouchableOpacity
          style={styles.backHomeBtn}
          onPress={() => goBackOrReplace(router, '/settings')}
          accessibilityRole="button"
          accessibilityLabel="Go back to settings"
        >
          <Text style={styles.backHomeText}>Back to Settings</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await savePlatformConfig({
        maintenance_enabled: maintenanceEnabled,
        maintenance_message: maintenanceMessage.trim() || DEFAULT_PLATFORM_CONFIG.maintenance_message,
        signups_enabled: signupsEnabled,
        ai_enabled: aiEnabled,
      });
      showToast({ type: 'success', message: 'Global platform controls updated live.' });
    } catch (err: any) {
      Alert.alert('Save Failed', err?.message || 'Could not update platform controls.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <View style={[styles.header, { paddingTop: insets.top + 10, backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity
          style={[styles.iconBtn, { backgroundColor: isDark ? '#17332C' : '#F0ECE1' }]}
          onPress={() => goBackOrReplace(router, '/settings')}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>Platform Controls</Text>
        <View style={{ width: 42 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 24) + 28 }]}>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: isDark ? '#34D399' : COLORS.primary }]}>Emergency &amp; Feature Flags</Text>
          <Text style={[styles.sectionSub, { color: colors.textMuted }]}>
            Changes apply live across all installed apps. Super Admins always bypass Maintenance Mode.
          </Text>

          <View style={styles.row}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Maintenance Mode</Text>
              <Text style={[styles.rowSub, { color: colors.textMuted }]}>
                Shows scheduled maintenance screen to non-admin users
              </Text>
            </View>
            <Switch
              value={maintenanceEnabled}
              onValueChange={setMaintenanceEnabled}
              trackColor={{ true: '#D97706' }}
              accessibilityLabel="Global maintenance mode"
            />
          </View>

          <Text style={[styles.fieldLabel, { color: colors.text }]}>Maintenance Message</Text>
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: isDark ? '#132C23' : '#F7F5EF',
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
            multiline
            maxLength={400}
            value={maintenanceMessage}
            onChangeText={setMaintenanceMessage}
            placeholder="Message shown to students & teachers during maintenance"
            placeholderTextColor={colors.textMuted}
          />

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <View style={styles.row}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Allow New Sign-Ups</Text>
              <Text style={[styles.rowSub, { color: colors.textMuted }]}>
                Pause new Email/Password registrations if needed
              </Text>
            </View>
            <Switch
              value={signupsEnabled}
              onValueChange={setSignupsEnabled}
              trackColor={{ true: COLORS.primary }}
              accessibilityLabel="Allow new sign-ups"
            />
          </View>

          <View style={styles.row}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>AI Tutor &amp; Study Assistant</Text>
              <Text style={[styles.rowSub, { color: colors.textMuted }]}>
                Disable temporarily if Gemini quota or API issues occur
              </Text>
            </View>
            <Switch
              value={aiEnabled}
              onValueChange={setAiEnabled}
              trackColor={{ true: COLORS.primary }}
              accessibilityLabel="Enable AI Tutor and Study Assistant"
            />
          </View>

          <TouchableOpacity
            style={[styles.saveBtn, saving && { opacity: 0.65 }]}
            onPress={() => { void handleSave(); }}
            disabled={saving}
            accessibilityRole="button"
            accessibilityLabel="Save global platform controls"
            accessibilityState={{ disabled: saving, busy: saving }}
          >
            {saving ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.saveBtnText}>Publish Platform Controls</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xl },
  errorTitle: { fontSize: 18, fontWeight: '800', marginTop: SPACING.md },
  errorSub: { fontSize: 14, textAlign: 'center', marginTop: 6 },
  backHomeBtn: { marginTop: SPACING.lg, backgroundColor: COLORS.primary, paddingHorizontal: 18, paddingVertical: 10, borderRadius: RADIUS.md },
  backHomeText: { color: '#FFFFFF', fontWeight: '700' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
  },
  iconBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: '800' },
  content: { padding: SPACING.lg },
  card: {
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    gap: 10,
  },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  sectionSub: { fontSize: 12.5, lineHeight: 18, marginBottom: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  rowLabel: { fontSize: 14.5, fontWeight: '700' },
  rowSub: { fontSize: 12, marginTop: 2, lineHeight: 16 },
  fieldLabel: { fontSize: 13, fontWeight: '700', marginTop: 4 },
  input: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    minHeight: 86,
    textAlignVertical: 'top',
    fontSize: 13.5,
  },
  divider: { height: 1, marginVertical: 6 },
  saveBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: SPACING.md,
  },
  saveBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
