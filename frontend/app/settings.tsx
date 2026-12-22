import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  ActivityIndicator, View, Text, TextInput, StyleSheet, StatusBar, TouchableOpacity, Switch, Alert, ScrollView, Linking, Platform, Modal, Share
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { goBackOrReplace } from '@/lib/navigation';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING, TYPOGRAPHY } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { hasSuperAdminAuthority } from '@/lib/founderPolicy';
import { useHiddenOwnerTrigger } from '@/lib/ownerGate';
import { useTutorial } from '@/context/TutorialContext';
import { useTheme } from '@/context/ThemeContext';
import { useToast } from '@/components/ui/ToastProvider';
import { LightSwitchCord } from '@/components/ui/LightSwitchCord';
import {
  formatMinuteOfDay,
  getNotificationPreferences,
  resolveDeviceTimeZone,
  updateNotificationPreferences,
  type NotificationChannel,
} from '@/lib/notificationCenter';
import Constants from 'expo-constants';
import { WHATSAPP_HELP_URL, MADRASA_WEBSITE_URL, MADRASA_WEBSITE_DISPLAY, PLAY_STORE_WEB_URL, normalizeWhatsAppUrl } from '@/lib/links';
import AdminHealthDashboard from '@/components/AdminHealthDashboard';
import { useLanguage, type Language } from '@/context/LanguageContext';
import { LanguageSwitcherSheet } from '@/components/LanguageSwitcherSheet';
import { BugReportModal, FeatureSuggestModal, FaqModal } from '@/components/SupportModals';
import { TeacherAccessCodeModal } from '@/components/teacher/TeacherAccessCodeModal';
import {
  SettingsSupportSection,
  getSupportSectionTitle,
} from '@/components/settings/SettingsSupportSection';
import * as Notifications from 'expo-notifications';
import { useData } from '@/context/DataContext';
import { subscribeToTelemetryErrors, type TelemetryErrorDoc } from '@/lib/telemetry';
import {
  getAppStorageBreakdown,
  clearQuranAudioStorage,
  clearAppCacheDirectory,
  clearAllDisposableStorage,
  formatBytes,
  type StorageBreakdown,
} from '@/lib/storageCleaner';
import { openGooglePlayStore } from '@/lib/inAppReview';
import {
  syncAutomatedNotificationSchedules,
  PREF_DAILY_HADITH_KEY,
  PREF_DAILY_TILAWAT_KEY,
  PREF_BEDTIME_DUA_KEY,
  PREF_SUNNAH_FASTING_KEY,
  PREF_WEEKLY_QUIZ_KEY,
  dispatchTestSpiritualNotification,
} from '@/lib/scheduledDailyNotifications';
import {
  isAppLockEnabled,
  isBiometricEnabled,
  getLockTimeoutMs,
  saveAppLockConfig,
  verifyAppPin,
  disableAppLock,
  isLockedOut,
  getRemainingLockoutSeconds,
  hydrateAppLockSecurityState,
  checkBiometricCapabilities,
  authenticateWithBiometrics,
  TIMEOUT_OPTIONS,
  APP_LOCK_BIOMETRIC_KEY,
  APP_LOCK_TIMEOUT_KEY,
  type BiometricCapabilities,
} from '@/lib/appLock';
import {
  loadPrayerSettings,
  savePrayerSettings,
  type PrayerSettings,
} from '@/lib/prayerStorage';
import { getAzaanPreferences, saveAzaanPreferences } from '@/lib/azaanAudioService';
import {
  loadPrayerAlarmsConfig,
  savePrayerAlarmsConfig,
  scheduleOfflinePrayerAlarms,
} from '@/lib/prayerAlarmService';
import { httpsCallable } from 'firebase/functions';
import { functions } from '@/lib/firebase';
import { useActiveOrganization, DEFAULT_ORGANIZATION_ID, DEFAULT_ORGANIZATION_NAME } from '@/lib/tenantContext';
import { getWifiOnlyDownloads, setWifiOnlyDownloads } from '@/lib/downloadPreferences';
import {
  DEFAULT_TEACHER_AVAILABILITY,
  formatDaysSummary,
  getTeacherAvailability,
  saveTeacherAvailability,
  type TeacherAvailability,
} from '@/lib/teacherAvailability';

const NOTIFICATION_PREF_KEY = 'settings_notifications_enabled';
const LARGE_TEXT_PREF_KEY = 'settings_large_text';
const THEME_PREF_KEY = 'settings_theme';
const FONT_SIZE_PREF_KEY = 'settings_font_size';
const REDUCE_MOTION_PREF_KEY = 'settings_reduce_motion';
const PRAYER_METHOD_KEY = 'settings_prayer_method';
const PRAYER_MADHAB_KEY = 'settings_prayer_madhab';
const PRAYER_NOTIF_KEY = 'settings_prayer_notifications';
const ISLAMIC_REMINDERS_KEY = 'settings_islamic_reminders';
const NOTIF_SOUND_KEY = 'settings_notif_sound';
const NOTIF_VIBRATION_KEY = 'settings_notif_vibration';
const NOTIF_QUIET_KEY = 'settings_notif_quiet';
const AZAN_SOUND_KEY = 'settings_azan_sound';
const FRIDAY_REMINDER_KEY = 'settings_friday_reminder';

const PRAYER_CALC_METHODS: { key: PrayerSettings['method']; label: string }[] = [
  { key: 'ummAlQura', label: 'Umm al-Qura' },
  { key: 'muslimWorldLeague', label: 'Muslim World League' },
  { key: 'karachi', label: 'University of Islamic Sciences, Karachi' },
  { key: 'northAmerica', label: 'ISNA (North America)' },
  { key: 'egyptian', label: 'Egyptian General Authority' },
  { key: 'auto', label: 'Auto by Location' },
];

type SectionProps = {
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  children: React.ReactNode;
  defaultOpen?: boolean;
};

function SettingsSection({ title, icon, children, defaultOpen = true }: SectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  const { colors, isDark } = useTheme();
  return (
    <View style={[styles.section, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <TouchableOpacity
        style={styles.sectionHeader}
        onPress={() => setOpen(!open)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`${title} section`}
        accessibilityState={{ expanded: open }}
      >
        <View style={styles.sectionHeaderLeft}>
          <View style={[styles.sectionIconCircle, isDark && { backgroundColor: '#132C23' }]}>
            <Ionicons name={icon} size={18} color={isDark ? '#34D399' : COLORS.primary} />
          </View>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
      </TouchableOpacity>
      {open && <View style={styles.sectionContent}>{children}</View>}
    </View>
  );
}

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, profile, customClaims, signOut, refreshProfile } = useAuth();
  const { activeOrg, activeOrgId } = useActiveOrganization();
  const isSuperAdmin = hasSuperAdminAuthority({
    emailVerified: user?.emailVerified,
    customClaims,
    profileRole: profile?.role,
    profileStatus: profile?.status,
  });
  const isAdminUser = isSuperAdmin || profile?.role === 'admin';
  const isTeacherRole = profile?.role === 'teacher' || profile?.role === 'assistant_teacher';
  const isModeratorRole = profile?.role === 'moderator';
  const isStaffOrAdmin = isAdminUser || isTeacherRole || isModeratorRole;
  const isSignedIn = Boolean(user?.uid);
  const providerIds = (user?.providerData || []).map((p) => p?.providerId).filter(Boolean);
  const isGoogleLinked = providerIds.includes('google.com');
  const hasPasswordProvider = providerIds.includes('password');
  const isGoogleOnlyUser = isGoogleLinked && !hasPasswordProvider;
  const handleHiddenOwnerTap = useHiddenOwnerTrigger({
    allowed: isSuperAdmin,
    onUnlock: () => router.push('/admin/organizations'),
  });
  const { setShowTutorial, setCurrentStep } = useTutorial();
  const { language, setLanguage, languageName } = useLanguage();
  const { showToast } = useToast();
  const {
    themeMode,
    fontSizeScale,
    colors,
    isDark,
    reduceMotion: themeReduceMotion,
    setThemeMode,
    setFontSizeScale,
    setReduceMotion: setThemeReduceMotion,
  } = useTheme();
  const [langModalVisible, setLangModalVisible] = useState(false);
  const [bugModalVisible, setBugModalVisible] = useState(false);
  const [featureModalVisible, setFeatureModalVisible] = useState(false);
  const [faqModalVisible, setFaqModalVisible] = useState(false);
  const [teacherCodeModalVisible, setTeacherCodeModalVisible] = useState(false);
  const [accountModalVisible, setAccountModalVisible] = useState(false);
  const [customQuietVisible, setCustomQuietVisible] = useState(false);
  const [customQuietStart, setCustomQuietStart] = useState(22 * 60);
  const [customQuietEnd, setCustomQuietEnd] = useState(6 * 60);
  const [licensesModalVisible, setLicensesModalVisible] = useState(false);
  const [wifiOnlyDownloads, setWifiOnlyDownloadsState] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);
  const [editProfileVisible, setEditProfileVisible] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editPhotoUrl, setEditPhotoUrl] = useState('');
  const [editWhatsappConsent, setEditWhatsappConsent] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [teacherHoursVisible, setTeacherHoursVisible] = useState(false);
  const [teacherAvailability, setTeacherAvailability] = useState<TeacherAvailability>(DEFAULT_TEACHER_AVAILABILITY);
  const [savingTeacherHours, setSavingTeacherHours] = useState(false);
  
  const { refetch, refetchLearning, refetchBooks } = useData();
  const [syncingData, setSyncingData] = useState(false);

  // Storage & Cache Cleaner State
  const [storageStats, setStorageStats] = useState<StorageBreakdown | null>(null);
  const [loadingStorage, setLoadingStorage] = useState(false);
  const [cleaningStorage, setCleaningStorage] = useState(false);

  const loadStorageStats = useCallback(async () => {
    setLoadingStorage(true);
    try {
      const stats = await getAppStorageBreakdown();
      setStorageStats(stats);
    } catch {
    } finally {
      setLoadingStorage(false);
    }
  }, []);

  useEffect(() => {
    loadStorageStats();
  }, [loadStorageStats]);

  const handleClearQuranAudios = () => {
    const sizeStr = storageStats ? formatBytes(storageStats.quranAudioBytes) : '0 B';
    Alert.alert(
      'Delete Offline Quran Audios',
      `Are you sure you want to remove downloaded Quran audio recitations (${sizeStr})? Your reading bookmarks, notes, and progress will remain 100% safe. You can re-download surahs anytime.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Audio',
          style: 'destructive',
          onPress: async () => {
            setCleaningStorage(true);
            try {
              const res = await clearQuranAudioStorage();
              await loadStorageStats();
              showToast({ type: 'success', message: `Freed ${formatBytes(res.freedBytes)} across ${res.deletedCount} surah audio files.` });
            } catch {
              Alert.alert('Error', 'Failed to remove some audio files.');
            } finally {
              setCleaningStorage(false);
            }
          },
        },
      ]
    );
  };

  const handleClearTempCacheModern = () => {
    const sizeStr = storageStats ? formatBytes(storageStats.cacheBytes) : '0 B';
    Alert.alert(
      'Clear App Cache',
      `Clear temporary cache files (${sizeStr})? Fast loading is preserved and your active login session is not affected.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear Cache',
          style: 'destructive',
          onPress: async () => {
            setCleaningStorage(true);
            try {
              const res = await clearAppCacheDirectory();
              await loadStorageStats();
              showToast({ type: 'success', message: `Successfully cleaned ${formatBytes(res.freedBytes)} of temporary cache.` });
            } catch {
              Alert.alert('Error', 'Failed to clear cache.');
            } finally {
              setCleaningStorage(false);
            }
          },
        },
      ]
    );
  };

  const handleClearAllStorageModern = () => {
    const sizeStr = storageStats ? formatBytes(storageStats.totalDisposableBytes) : '0 B';
    Alert.alert(
      'Clean All Offline Media & Cache',
      `This will reclaim up to ${sizeStr} by clearing offline audio recitations and temporary app caches. Your account, login session, bookmarks, and quiz certificates will remain completely safe.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clean Everything',
          style: 'destructive',
          onPress: async () => {
            setCleaningStorage(true);
            try {
              const res = await clearAllDisposableStorage();
              await loadStorageStats();
              showToast({ type: 'success', message: `Successfully reclaimed ${formatBytes(res.totalFreedBytes)} of device storage!` });
            } catch {
              Alert.alert('Error', 'Failed to complete cleaning.');
            } finally {
              setCleaningStorage(false);
            }
          },
        },
      ]
    );
  };

  // Admin Diagnostics State
  const [diagLogsVisible, setDiagLogsVisible] = useState(false);
  const [diagLogs, setDiagLogs] = useState<TelemetryErrorDoc[]>([]);
  const [diagLogsLoading, setDiagLogsLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [statusAuth, setStatusAuth] = useState<'Checking...' | 'Connected' | 'Disconnected'>('Checking...');
  const [statusDb, setStatusDb] = useState<'Checking...' | 'Connected' | 'Disconnected'>('Checking...');
  const [statusNet, setStatusNet] = useState<'Checking...' | 'Connected' | 'Disconnected'>('Checking...');
  const [statusPush, setStatusPush] = useState<'Checking...' | 'Connected' | 'Disconnected'>('Checking...');

  useEffect(() => {
    if (!diagLogsVisible || !isAdminUser) return;
    setDiagLogsLoading(true);
    const unsub = subscribeToTelemetryErrors({ maxLimit: 30 }, (logs) => {
      setDiagLogs(logs);
      setDiagLogsLoading(false);
    });
    return () => unsub();
  }, [diagLogsVisible, isAdminUser]);

  const checkDiagnostics = async () => {
    if (!isAdminUser) return;
    setChecking(true);
    setStatusAuth('Checking...');
    setStatusDb('Checking...');
    setStatusNet('Checking...');
    setStatusPush('Checking...');
    
    setStatusAuth(user?.uid ? 'Connected' : 'Disconnected');
    try {
      await fetch('https://dns.google', { method: 'HEAD', mode: 'no-cors' });
      setStatusNet('Connected');
    } catch {
      setStatusNet('Disconnected');
    }
    
    try {
      const { db } = require('@/lib/firebase');
      setStatusDb(db ? 'Connected' : 'Disconnected');
    } catch {
      setStatusDb('Disconnected');
    }
    
    try {
      const Notifications = require('expo-notifications');
      const settings = await Notifications.getPermissionsAsync();
      setStatusPush(settings.granted ? 'Connected' : 'Disconnected');
    } catch {
      setStatusPush('Disconnected');
    }
    setChecking(false);
  };

  useEffect(() => {
    if (isAdminUser) {
      checkDiagnostics();
    }
  }, [isAdminUser]);

  // Notification State
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [notifSound, setNotifSound] = useState(true);
  const [notifVibration, setNotifVibration] = useState(true);
  const [notifQuiet, setNotifQuiet] = useState(false);
  const [quietStartMinute, setQuietStartMinute] = useState(22 * 60);
  const [quietEndMinute, setQuietEndMinute] = useState(6 * 60);
  const [quietTimezone, setQuietTimezone] = useState(() => resolveDeviceTimeZone());
  const [loadingNotifPrefs, setLoadingNotifPrefs] = useState(false);
  const [savingNotifPrefs, setSavingNotifPrefs] = useState(false);
  const savingNotifRef = useRef(false);
  const [channelPrefs, setChannelPrefs] = useState<Record<NotificationChannel, boolean>>({
    chat: true, story: true, live_class: true, calls: true, assignments: true, announcements: true, attendance: true, admin: true,
  });

  // Appearance State
  const [largeText, setLargeText] = useState(false);
  const [theme, setTheme] = useState<'System Default' | 'Light Mode' | 'Dark Mode'>('System Default');
  const [fontSize, setFontSize] = useState<'Small' | 'Medium' | 'Large' | 'Extra Large'>('Medium');
  const reduceMotion = themeReduceMotion;
  const [themeModalVisible, setThemeModalVisible] = useState(false);
  const [fontSizeModalVisible, setFontSizeModalVisible] = useState(false);

  // Privacy & Security State
  const [appLockEnabled, setAppLockEnabled] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricCaps, setBiometricCaps] = useState<BiometricCapabilities>({
    hasHardware: false,
    isEnrolled: false,
    biometricType: 'NONE',
  });
  const [lockTimeout, setLockTimeout] = useState(0);
  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [inputPin, setInputPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinStep, setPinStep] = useState<'enter' | 'verify_change' | 'create' | 'confirm'>('enter');
  const [pinProcessing, setPinProcessing] = useState(false);
  const pinProcessingRef = useRef(false);

  const toggleBiometric = async (value: boolean) => {
    if (value) {
      if (!biometricCaps.hasHardware) {
        Alert.alert('Hardware Not Supported', 'Your device does not have biometric hardware (fingerprint or face sensor).');
        return;
      }
      if (!biometricCaps.isEnrolled) {
        Alert.alert('No Biometrics Enrolled', 'Please register your fingerprint or face in your phone Settings first.');
        return;
      }
      const res = await authenticateWithBiometrics('Confirm your fingerprint to enable biometric unlock');
      if (res.success) {
        setBiometricEnabled(true);
        await AsyncStorage.setItem(APP_LOCK_BIOMETRIC_KEY, 'true');
        showToast({ type: 'success', message: 'Biometric unlock enabled. You can now unlock Suffah using your fingerprint.' });
      } else {
        Alert.alert('Verification Failed', 'Biometric could not be verified. Unlock was not enabled.');
      }
    } else {
      setBiometricEnabled(false);
      await AsyncStorage.setItem(APP_LOCK_BIOMETRIC_KEY, 'false');
    }
  };

  // Islamic Features State
  const [prayerMethod, setPrayerMethod] = useState<PrayerSettings['method']>('ummAlQura');
  const [prayerMadhab, setPrayerMadhab] = useState<'hanafi' | 'shafi'>('hanafi');
  const [prayerNotifications, setPrayerNotifications] = useState(true);
  const [islamicReminders, setIslamicReminders] = useState(true);
  const [dailyHadithReminder, setDailyHadithReminder] = useState(true);
  const [dailyTilawatReminder, setDailyTilawatReminder] = useState(true);
  const [bedtimeDuaReminder, setBedtimeDuaReminder] = useState(true);
  const [sunnahFastingReminder, setSunnahFastingReminder] = useState(true);
  const [weeklyQuizReminder, setWeeklyQuizReminder] = useState(true);
  const [azanSound, setAzanSound] = useState(true);
  const [fridayReminder, setFridayReminder] = useState(true);

  const initialFontScaleRef = useRef(fontSizeScale);

  useEffect(() => {
    setTheme(themeMode);
    setFontSize(fontSizeScale);
    if (fontSizeScale === 'Large' || fontSizeScale === 'Extra Large') {
      setLargeText(true);
    }
  }, [themeMode, fontSizeScale]);

  useEffect(() => {
    const loadPrefs = async () => {
      try {
        const [
          vals,
          appLockVal,
          bioVal,
          timeoutVal,
          caps,
          prayerSettings,
          azaanPrefs,
          prayerAlarmCfg,
        ] = await Promise.all([
          Promise.all([
            AsyncStorage.getItem(NOTIFICATION_PREF_KEY),
            AsyncStorage.getItem(LARGE_TEXT_PREF_KEY),
            AsyncStorage.getItem(ISLAMIC_REMINDERS_KEY),
            AsyncStorage.getItem(NOTIF_SOUND_KEY),
            AsyncStorage.getItem(NOTIF_VIBRATION_KEY),
            AsyncStorage.getItem(NOTIF_QUIET_KEY),
            AsyncStorage.getItem(FRIDAY_REMINDER_KEY),
            AsyncStorage.getItem(THEME_PREF_KEY),
            AsyncStorage.getItem(FONT_SIZE_PREF_KEY),
            AsyncStorage.getItem(REDUCE_MOTION_PREF_KEY),
            AsyncStorage.getItem(PREF_DAILY_HADITH_KEY),
            AsyncStorage.getItem(PREF_DAILY_TILAWAT_KEY),
            AsyncStorage.getItem(PREF_BEDTIME_DUA_KEY),
            AsyncStorage.getItem(PREF_SUNNAH_FASTING_KEY),
            AsyncStorage.getItem(PREF_WEEKLY_QUIZ_KEY),
          ]),
          isAppLockEnabled(),
          isBiometricEnabled(),
          getLockTimeoutMs(),
          checkBiometricCapabilities(),
          loadPrayerSettings(),
          getAzaanPreferences(),
          loadPrayerAlarmsConfig(),
        ]);

        setNotificationsEnabled(vals[0] !== 'false');
        setLargeText(vals[1] === 'true' || initialFontScaleRef.current === 'Large' || initialFontScaleRef.current === 'Extra Large');
        setIslamicReminders(vals[2] !== 'false');
        setNotifSound(vals[3] !== 'false');
        setNotifVibration(vals[4] !== 'false');
        setNotifQuiet(vals[5] === 'true');
        setFridayReminder(vals[6] !== 'false');
        if (vals[7] && (vals[7] === 'System Default' || vals[7] === 'Light Mode' || vals[7] === 'Dark Mode')) {
          setTheme(vals[7] as any);
        }
        if (vals[8] && (vals[8] === 'Small' || vals[8] === 'Medium' || vals[8] === 'Large' || vals[8] === 'Extra Large')) {
          setFontSize(vals[8] as any);
        }
        void setThemeReduceMotion(vals[9] === 'true');
        setAppLockEnabled(appLockVal);
        setBiometricEnabled(bioVal);
        setLockTimeout(timeoutVal);
        setBiometricCaps(caps);
        setPrayerMethod(prayerSettings.method || 'ummAlQura');
        setPrayerMadhab(prayerSettings.asrFactor === 1 ? 'shafi' : 'hanafi');
        setAzanSound(azaanPrefs.enabled !== false);
        setPrayerNotifications(prayerAlarmCfg.enabled !== false);
        setWifiOnlyDownloadsState(await getWifiOnlyDownloads());
        setDailyHadithReminder(vals[10] !== 'false');
        setDailyTilawatReminder(vals[11] !== 'false');
        setBedtimeDuaReminder(vals[12] !== 'false');
        setSunnahFastingReminder(vals[13] !== 'false');
        setWeeklyQuizReminder(vals[14] !== 'false');
      } catch {}
    };
    loadPrefs().catch(() => {});
  }, []);

  useEffect(() => {
    if (!user?.uid) return;
    let active = true;
    setLoadingNotifPrefs(true);
    getNotificationPreferences(user.uid)
      .then((prefs) => {
        if (!active) return;
        setChannelPrefs(prefs.channels);
        setNotificationsEnabled(Object.values(prefs.channels).some(Boolean));
        setNotifSound(prefs.sound_enabled !== false);
        setNotifVibration(prefs.vibration_enabled !== false);
        setNotifQuiet(Boolean(prefs.quiet_hours?.enabled));
        setQuietStartMinute(prefs.quiet_hours?.start_minute ?? 22 * 60);
        setQuietEndMinute(prefs.quiet_hours?.end_minute ?? 6 * 60);
        setQuietTimezone(prefs.quiet_hours?.timezone || resolveDeviceTimeZone());
      })
      .catch(() => {
        if (active) {
          showToast({ type: 'error', message: 'Could not load saved notification preferences.' });
        }
      })
      .finally(() => {
        if (active) setLoadingNotifPrefs(false);
      });
    return () => {
      active = false;
    };
  }, [user?.uid, showToast]);

  const toggleBooleanPref = async (key: string, value: boolean, setter: React.Dispatch<React.SetStateAction<boolean>>) => {
    setter(value);
    await AsyncStorage.setItem(key, value ? 'true' : 'false').catch(() => {});
    if (
      key === ISLAMIC_REMINDERS_KEY ||
      key === FRIDAY_REMINDER_KEY ||
      key === PREF_DAILY_HADITH_KEY ||
      key === PREF_DAILY_TILAWAT_KEY ||
      key === PREF_BEDTIME_DUA_KEY ||
      key === PREF_SUNNAH_FASTING_KEY ||
      key === PREF_WEEKLY_QUIZ_KEY
    ) {
      syncAutomatedNotificationSchedules().catch(() => {});
    }
  };

  const persistNotificationPatch = async (
    patch: Parameters<typeof updateNotificationPreferences>[1],
    successMsg: string,
    rollback?: () => void,
  ) => {
    if (!user?.uid) return;
    if (savingNotifRef.current) return;
    savingNotifRef.current = true;
    setSavingNotifPrefs(true);
    try {
      await updateNotificationPreferences(user.uid, patch);
      showToast({ type: 'success', message: successMsg });
    } catch (err: any) {
      rollback?.();
      showToast({
        type: 'error',
        message: err?.message || 'Failed to save notification preference. Please retry.',
      });
    } finally {
      savingNotifRef.current = false;
      setSavingNotifPrefs(false);
    }
  };

  const toggleNotifBehavior = async (field: 'sound' | 'vibration' | 'quiet', value: boolean) => {
    if (savingNotifRef.current) return;
    if (field === 'sound') {
      const prev = notifSound;
      setNotifSound(value);
      await AsyncStorage.setItem(NOTIF_SOUND_KEY, value ? 'true' : 'false').catch(() => {});
      await persistNotificationPatch(
        { sound_enabled: value },
        `Notification sound ${value ? 'enabled' : 'muted'}.`,
        () => setNotifSound(prev),
      );
    } else if (field === 'vibration') {
      const prev = notifVibration;
      setNotifVibration(value);
      await AsyncStorage.setItem(NOTIF_VIBRATION_KEY, value ? 'true' : 'false').catch(() => {});
      await persistNotificationPatch(
        { vibration_enabled: value },
        `Notification vibration ${value ? 'enabled' : 'turned off'}.`,
        () => setNotifVibration(prev),
      );
    } else {
      const prev = notifQuiet;
      const tz = quietTimezone || resolveDeviceTimeZone();
      setNotifQuiet(value);
      await AsyncStorage.setItem(NOTIF_QUIET_KEY, value ? 'true' : 'false').catch(() => {});
      syncAutomatedNotificationSchedules().catch(() => {});
      await persistNotificationPatch(
        {
          quiet_hours: {
            enabled: value,
            start_minute: quietStartMinute,
            end_minute: quietEndMinute,
            timezone: tz,
          },
        },
        value
          ? `Quiet hours active (${formatMinuteOfDay(quietStartMinute)} – ${formatMinuteOfDay(quietEndMinute)}).`
          : 'Quiet hours turned off.',
        () => setNotifQuiet(prev),
      );
    }
  };

  const selectQuietHoursWindow = async (startMinute: number, endMinute: number) => {
    if (savingNotifRef.current) return;
    const prevStart = quietStartMinute;
    const prevEnd = quietEndMinute;
    const tz = quietTimezone || resolveDeviceTimeZone();
    setQuietStartMinute(startMinute);
    setQuietEndMinute(endMinute);
    setQuietTimezone(tz);
    await persistNotificationPatch(
      {
        quiet_hours: {
          enabled: notifQuiet,
          start_minute: startMinute,
          end_minute: endMinute,
          timezone: tz,
        },
      },
      `Quiet window set to ${formatMinuteOfDay(startMinute)} – ${formatMinuteOfDay(endMinute)} (${tz}).`,
      () => {
        setQuietStartMinute(prevStart);
        setQuietEndMinute(prevEnd);
      },
    );
  };

  const handleToggleLargeText = async (enabled: boolean) => {
    setLargeText(enabled);
    const targetScale = enabled ? 'Large' : 'Medium';
    setFontSize(targetScale);
    void setFontSizeScale(targetScale);
    await AsyncStorage.multiSet([
      [LARGE_TEXT_PREF_KEY, enabled ? 'true' : 'false'],
      [FONT_SIZE_PREF_KEY, targetScale],
    ]).catch(() => {});
  };

  const handlePrayerMethodSelect = async (methodKey: PrayerSettings['method']) => {
    setPrayerMethod(methodKey);
    const current = await loadPrayerSettings();
    const updated: PrayerSettings = { ...current, method: methodKey };
    await savePrayerSettings(updated);
    await AsyncStorage.setItem(PRAYER_METHOD_KEY, methodKey).catch(() => {});
    scheduleOfflinePrayerAlarms(updated).catch(() => {});
  };

  const handlePrayerMadhabSelect = async (madhab: 'hanafi' | 'shafi') => {
    setPrayerMadhab(madhab);
    const current = await loadPrayerSettings();
    const updated: PrayerSettings = { ...current, asrFactor: madhab === 'hanafi' ? 2 : 1 };
    await savePrayerSettings(updated);
    await AsyncStorage.setItem(PRAYER_MADHAB_KEY, madhab).catch(() => {});
    scheduleOfflinePrayerAlarms(updated).catch(() => {});
  };

  const handleToggleAzanSound = async (enabled: boolean) => {
    setAzanSound(enabled);
    await AsyncStorage.setItem(AZAN_SOUND_KEY, enabled ? 'true' : 'false').catch(() => {});
    const prefs = await getAzaanPreferences();
    const updatedPrefs = { ...prefs, enabled };
    await saveAzaanPreferences(updatedPrefs);
    scheduleOfflinePrayerAlarms(undefined, undefined, { customAzaanPrefs: updatedPrefs }).catch(() => {});
  };

  const handleTogglePrayerNotifications = async (enabled: boolean) => {
    setPrayerNotifications(enabled);
    await AsyncStorage.setItem(PRAYER_NOTIF_KEY, enabled ? 'true' : 'false').catch(() => {});
    const cfg = await loadPrayerAlarmsConfig();
    const updatedCfg = { ...cfg, enabled };
    await savePrayerAlarmsConfig(updatedCfg);
    scheduleOfflinePrayerAlarms(undefined, updatedCfg).catch(() => {});
  };

  const handleResetSettingsToDefaults = () => {
    Alert.alert(
      'Reset Preferences to Default',
      'Reset theme, font size, prayer method, notification toggles, and audio defaults? Your account, bookmarks, and App Lock PIN remain safe.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: async () => {
            try {
              await AsyncStorage.multiRemove([
                NOTIFICATION_PREF_KEY,
                LARGE_TEXT_PREF_KEY,
                THEME_PREF_KEY,
                FONT_SIZE_PREF_KEY,
                REDUCE_MOTION_PREF_KEY,
                PRAYER_METHOD_KEY,
                PRAYER_MADHAB_KEY,
                PRAYER_NOTIF_KEY,
                ISLAMIC_REMINDERS_KEY,
                NOTIF_SOUND_KEY,
                NOTIF_VIBRATION_KEY,
                NOTIF_QUIET_KEY,
                AZAN_SOUND_KEY,
                FRIDAY_REMINDER_KEY,
                PREF_DAILY_HADITH_KEY,
                PREF_DAILY_TILAWAT_KEY,
                PREF_BEDTIME_DUA_KEY,
                PREF_SUNNAH_FASTING_KEY,
                PREF_WEEKLY_QUIZ_KEY,
              ]);
              setTheme('System Default');
              setFontSize('Medium');
              void setThemeMode('System Default');
              void setFontSizeScale('Medium');
              setLargeText(false);
              void setThemeReduceMotion(false);
              setNotificationsEnabled(true);
              setChannelPrefs({
                chat: true, story: true, live_class: true, calls: true,
                assignments: true, announcements: true, attendance: true, admin: true,
              });
              setNotifSound(true);
              setNotifVibration(true);
              setNotifQuiet(false);
              setQuietStartMinute(22 * 60);
              setQuietEndMinute(6 * 60);
              const resetTz = resolveDeviceTimeZone();
              setQuietTimezone(resetTz);
              setIslamicReminders(true);
              setDailyHadithReminder(true);
              setDailyTilawatReminder(true);
              setBedtimeDuaReminder(true);
              setSunnahFastingReminder(true);
              setWeeklyQuizReminder(true);
              setFridayReminder(true);
              setAzanSound(true);
              setPrayerNotifications(true);
              setPrayerMethod('ummAlQura');
              setPrayerMadhab('hanafi');
              if (user?.uid) {
                await updateNotificationPreferences(user.uid, {
                  channels: {
                    chat: true, story: true, live_class: true, calls: true,
                    assignments: true, announcements: true, attendance: true, admin: true,
                  },
                  sound_enabled: true,
                  vibration_enabled: true,
                  quiet_hours: {
                    enabled: false,
                    start_minute: 22 * 60,
                    end_minute: 6 * 60,
                    timezone: resetTz,
                  },
                }).catch(() => {});
              }
              const curPrayer = await loadPrayerSettings();
              const defaultPrayer: PrayerSettings = { ...curPrayer, method: 'ummAlQura', asrFactor: 2 };
              await savePrayerSettings(defaultPrayer);
              const cfg = await loadPrayerAlarmsConfig();
              await savePrayerAlarmsConfig({ ...cfg, enabled: true });
              scheduleOfflinePrayerAlarms(defaultPrayer, { ...cfg, enabled: true }).catch(() => {});
              syncAutomatedNotificationSchedules({ masterEnabled: true }).catch(() => {});
              showToast({ type: 'success', message: 'All app preferences have been restored to factory defaults.' });
            } catch {
              Alert.alert('Error', 'Could not reset all preferences.');
            }
          },
        },
      ]
    );
  };

  const toggleNotifications = async (value: boolean) => {
    if (savingNotifRef.current) return;
    const prevEnabled = notificationsEnabled;
    const prevChannels = channelPrefs;
    const nextChannels = Object.keys(channelPrefs).reduce(
      (acc, k) => ({ ...acc, [k]: value }),
      {} as Record<NotificationChannel, boolean>,
    );
    setNotificationsEnabled(value);
    setChannelPrefs(nextChannels);
    await AsyncStorage.setItem(NOTIFICATION_PREF_KEY, value ? 'true' : 'false').catch(() => {});
    syncAutomatedNotificationSchedules({ masterEnabled: value }).catch(() => {});
    await persistNotificationPatch(
      { channels: nextChannels },
      value ? 'All notification channels enabled.' : 'All notification channels muted.',
      () => {
        setNotificationsEnabled(prevEnabled);
        setChannelPrefs(prevChannels);
      },
    );
  };

  const toggleChannel = async (channel: NotificationChannel, value: boolean) => {
    if (savingNotifRef.current) return;
    const prevChannels = channelPrefs;
    const prevEnabled = notificationsEnabled;
    const next = { ...channelPrefs, [channel]: value };
    setChannelPrefs(next);
    setNotificationsEnabled(Object.values(next).some(Boolean));
    await persistNotificationPatch(
      { channels: next },
      `${channel.replace('_', ' ')} notifications ${value ? 'enabled' : 'muted'}.`,
      () => {
        setChannelPrefs(prevChannels);
        setNotificationsEnabled(prevEnabled);
      },
    );
  };

  const handleTestNotification = async () => {
    try {
      if (Platform.OS === 'android' || Platform.OS === 'ios') {
        const { status: existingStatus } = await Notifications.getPermissionsAsync();
        let finalStatus = existingStatus;
        if (existingStatus !== 'granted') {
          const { status } = await Notifications.requestPermissionsAsync();
          finalStatus = status;
        }

        if (finalStatus === 'granted') {
          await Notifications.scheduleNotificationAsync({
            content: {
              title: 'Suffah Notification 🔔',
              body: 'Test notification delivered successfully with sound & vibration!',
              data: { type: 'test_notification' },
              sound: notifSound ? 'default' : undefined,
            },
            trigger: null,
          });
          showToast({ type: 'success', message: 'A test notification has been dispatched to your device status bar.' });
          return;
        }
      }
    } catch (e) {
      console.warn('[Settings] Failed to schedule local test notification:', e);
    }
    Alert.alert('Test Notification', 'This is a test notification alert.');
  };

  const activeMethodLabel =
    PRAYER_CALC_METHODS.find((m) => m.key === prayerMethod)?.label || 'Umm al-Qura';

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <View style={[styles.header, { paddingTop: insets.top + 10, backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity
          style={[styles.iconBtn, isDark && { backgroundColor: '#17332C' }]}
          onPress={() => goBackOrReplace(router, '/more')}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>Settings Center</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        
        {/* Connected Campus / Active Madrasa Banner */}
        <View style={[styles.campusCard, isDark && { backgroundColor: '#0E241C', borderColor: '#1E4D3A' }]}>
          <View style={styles.campusCardLeft}>
            <View style={[styles.campusIconCircle, isDark && { backgroundColor: '#133829' }]}>
              <Ionicons name="business" size={18} color={isDark ? '#34D399' : COLORS.primary} />
            </View>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={[styles.campusEyebrow, isDark && { color: '#34D399' }]}>CONNECTED CAMPUS / ادارہ</Text>
              <Text style={[styles.campusTitle, { color: colors.text }]} numberOfLines={1}>{activeOrg?.name || DEFAULT_ORGANIZATION_NAME}</Text>
              <Text style={[styles.campusSub, { color: colors.textMuted }]} numberOfLines={1}>
                {[activeOrg?.city, activeOrg?.state, activeOrg?.country].filter(Boolean).join(', ') || 'Global Digital Madrasa'}
              </Text>
            </View>
          </View>
          <TouchableOpacity
            style={[styles.switchCampusPill, isDark && { backgroundColor: '#132C23', borderColor: '#2E5043' }]}
            onPress={() => router.push('/select-madrasa')}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Switch madrasa campus from ${activeOrg?.name || DEFAULT_ORGANIZATION_NAME}`}
          >
            <Ionicons name="swap-horizontal" size={14} color={isDark ? '#34D399' : COLORS.primary} style={{ marginRight: 4 }} />
            <Text style={[styles.switchCampusPillText, isDark && { color: '#34D399' }]}>Switch</Text>
          </TouchableOpacity>
        </View>

        {/* Faculty Access Banner — shown only to guests, students, and pending users */}
        {!isStaffOrAdmin && (
          <TouchableOpacity
            style={[styles.facultyBanner, isDark && { backgroundColor: '#2B2009', borderColor: '#78350F' }]}
            onPress={() => setTeacherCodeModalVisible(true)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Enter faculty access code"
          >
            <View style={styles.facultyBannerLeft}>
              <View style={[styles.facultyIconCircle, isDark && { backgroundColor: '#3B2808' }]}>
                <Ionicons name="key" size={20} color={isDark ? '#FCD34D' : '#D97706'} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.facultyBannerTitle, isDark && { color: '#FDE68A' }]}>Enter Teacher Code / استاد کوڈ</Text>
                <Text style={[styles.facultyBannerSub, isDark && { color: '#FCD34D' }]}>
                  Activate your Ustaadh / Ustaadha account & access your assigned courses.
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={isDark ? '#FCD34D' : '#D97706'} />
          </TouchableOpacity>
        )}

        {/* Section 1: Notifications */}
        <SettingsSection title="Notifications" icon="notifications-outline">
          {!isSignedIn ? (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => router.push('/auth/login')}
              accessibilityRole="button"
              accessibilityLabel="Sign in to sync preferences and receive class alerts"
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                padding: 12,
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: isDark ? '#1E4D3A' : '#A7F3D0',
                backgroundColor: isDark ? '#0E241C' : '#ECFDF5',
                marginBottom: 4,
              }}
            >
              <Ionicons name="cloud-offline-outline" size={20} color={isDark ? '#34D399' : COLORS.primary} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>Local Mode (Guest)</Text>
                <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 1 }}>
                  Prayer reminders work offline. Sign in to sync settings &amp; receive class/chat alerts.
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={isDark ? '#34D399' : COLORS.primary} />
            </TouchableOpacity>
          ) : null}
          {loadingNotifPrefs || savingNotifPrefs ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 8 }}>
              <ActivityIndicator size="small" color={COLORS.primary} />
              <Text style={[styles.rowSubtext, { color: colors.textMuted }]}>
                {loadingNotifPrefs ? 'Loading saved notification preferences…' : 'Saving preference…'}
              </Text>
            </View>
          ) : null}
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: colors.text }]}>Enable Notifications</Text>
            <Switch value={notificationsEnabled} disabled={savingNotifPrefs} onValueChange={toggleNotifications} trackColor={{ true: COLORS.primary }} />
          </View>
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: colors.text }]}>Notification Sound</Text>
            <Switch value={notifSound} disabled={savingNotifPrefs} onValueChange={(v) => void toggleNotifBehavior('sound', v)} trackColor={{ true: COLORS.primary }} />
          </View>
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: colors.text }]}>Vibration</Text>
            <Switch value={notifVibration} disabled={savingNotifPrefs} onValueChange={(v) => void toggleNotifBehavior('vibration', v)} trackColor={{ true: COLORS.primary }} />
          </View>
          <View style={styles.row}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Quiet Hours</Text>
              <Text style={[styles.rowSubtext, { color: colors.textMuted }]}>
                {formatMinuteOfDay(quietStartMinute)} – {formatMinuteOfDay(quietEndMinute)} ({quietTimezone})
              </Text>
            </View>
            <Switch value={notifQuiet} disabled={savingNotifPrefs} onValueChange={(v) => void toggleNotifBehavior('quiet', v)} trackColor={{ true: COLORS.primary }} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            {[
              { label: '10 PM – 6 AM', start: 22 * 60, end: 6 * 60 },
              { label: '11 PM – 5:30 AM', start: 23 * 60, end: 5 * 60 + 30 },
              { label: '9 PM – 5 AM', start: 21 * 60, end: 5 * 60 },
              { label: '1:30 PM – 3 PM', start: 13 * 60 + 30, end: 15 * 60 },
            ].map((preset) => {
              const selected = quietStartMinute === preset.start && quietEndMinute === preset.end;
              return (
                <TouchableOpacity
                  key={preset.label}
                  disabled={savingNotifPrefs}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Set quiet hours to ${preset.label}`}
                  onPress={() => void selectQuietHoursWindow(preset.start, preset.end)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: RADIUS.full,
                    borderWidth: 1,
                    borderColor: selected ? (isDark ? '#34D399' : COLORS.primary) : colors.border,
                    backgroundColor: selected ? (isDark ? 'rgba(52,211,153,0.16)' : 'rgba(7,91,73,0.12)') : colors.surface,
                  }}
                >
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: selected ? (isDark ? '#34D399' : COLORS.primary) : colors.text }}>
                    {preset.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              disabled={savingNotifPrefs}
              accessibilityRole="button"
              accessibilityLabel="Set custom quiet hours time window"
              onPress={() => {
                setCustomQuietStart(quietStartMinute);
                setCustomQuietEnd(quietEndMinute);
                setCustomQuietVisible(true);
              }}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: RADIUS.full,
                borderWidth: 1,
                borderColor: isDark ? '#34D399' : COLORS.primary,
                backgroundColor: isDark ? '#0E241C' : '#F0FDF4',
              }}
            >
              <Text style={{ fontSize: 11.5, fontWeight: '700', color: isDark ? '#34D399' : COLORS.primary }}>
                Custom…
              </Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity
            style={[styles.actionButton, isDark && { backgroundColor: '#132C23', borderWidth: 1, borderColor: '#2E5043' }]}
            accessibilityRole="button"
            accessibilityLabel="Send test notification"
            onPress={handleTestNotification}
          >
            <Text style={[styles.actionButtonText, isDark && { color: '#34D399' }]}>Test Notification</Text>
          </TouchableOpacity>

          {isSignedIn ? (
            <>
              <Text style={styles.sectionSubtitle}>Notification Channels</Text>
              <View style={styles.channelGrid}>
                <View style={styles.row}><Text style={[styles.rowLabel, { color: colors.text }]}>Chat</Text><Switch value={channelPrefs.chat} disabled={savingNotifPrefs} accessibilityLabel="Chat notifications" onValueChange={(v) => toggleChannel('chat', v)} trackColor={{ true: COLORS.primary }} /></View>
                <View style={styles.row}><Text style={[styles.rowLabel, { color: colors.text }]}>Status &amp; Stories</Text><Switch value={channelPrefs.story} disabled={savingNotifPrefs} accessibilityLabel="Status and story notifications" onValueChange={(v) => toggleChannel('story', v)} trackColor={{ true: COLORS.primary }} /></View>
                <View style={styles.row}><Text style={[styles.rowLabel, { color: colors.text }]}>Live Classes</Text><Switch value={channelPrefs.live_class} disabled={savingNotifPrefs} accessibilityLabel="Live class notifications" onValueChange={(v) => toggleChannel('live_class', v)} trackColor={{ true: COLORS.primary }} /></View>
                <View style={styles.row}><Text style={[styles.rowLabel, { color: colors.text }]}>Calls</Text><Switch value={channelPrefs.calls} disabled={savingNotifPrefs} accessibilityLabel="Call notifications" onValueChange={(v) => toggleChannel('calls', v)} trackColor={{ true: COLORS.primary }} /></View>
                <View style={styles.row}><Text style={[styles.rowLabel, { color: colors.text }]}>Assignments</Text><Switch value={channelPrefs.assignments} disabled={savingNotifPrefs} accessibilityLabel="Assignment notifications" onValueChange={(v) => toggleChannel('assignments', v)} trackColor={{ true: COLORS.primary }} /></View>
                <View style={styles.row}><Text style={[styles.rowLabel, { color: colors.text }]}>Announcements</Text><Switch value={channelPrefs.announcements} disabled={savingNotifPrefs} accessibilityLabel="Announcement notifications" onValueChange={(v) => toggleChannel('announcements', v)} trackColor={{ true: COLORS.primary }} /></View>
                <View style={styles.row}><Text style={[styles.rowLabel, { color: colors.text }]}>Attendance Alerts</Text><Switch value={channelPrefs.attendance} disabled={savingNotifPrefs} accessibilityLabel="Attendance alert notifications" onValueChange={(v) => toggleChannel('attendance', v)} trackColor={{ true: COLORS.primary }} /></View>
                {isAdminUser ? (
                  <View style={styles.row}><Text style={[styles.rowLabel, { color: colors.text }]}>Admin Alerts</Text><Switch value={channelPrefs.admin} disabled={savingNotifPrefs} accessibilityLabel="Admin alert notifications" onValueChange={(v) => toggleChannel('admin', v)} trackColor={{ true: COLORS.primary }} /></View>
                ) : null}
              </View>
            </>
          ) : null}
        </SettingsSection>

        {/* Section 2: Appearance & Display */}
        <SettingsSection title="Appearance & Display" icon="color-palette-outline" defaultOpen={false}>
          <LightSwitchCord />

          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="button"
            accessibilityLabel={`Theme, currently ${theme}`}
            onPress={() => setThemeModalVisible(true)}
          >
            <View style={styles.linkRowLeft}>
              <Ionicons name="moon-outline" size={20} color={COLORS.primary} />
              <View>
                <Text style={[styles.linkText, { color: colors.text }]}>Theme</Text>
                <Text style={[styles.linkSubtext, { color: colors.textMuted }]}>{theme}</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="button"
            accessibilityLabel={`Font size, currently ${fontSize}`}
            onPress={() => setFontSizeModalVisible(true)}
          >
            <View style={styles.linkRowLeft}>
              <Ionicons name="text-outline" size={20} color={COLORS.primary} />
              <View>
                <Text style={[styles.linkText, { color: colors.text }]}>Font Size</Text>
                <Text style={[styles.linkSubtext, { color: colors.textMuted }]}>{fontSize}</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: colors.text }]}>Large Text Mode</Text>
            <Switch value={largeText} accessibilityLabel="Large text mode" onValueChange={(v) => void handleToggleLargeText(v)} trackColor={{ true: COLORS.primary }} />
          </View>
          
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: colors.text }]}>Reduce Motion</Text>
            <Switch
              value={reduceMotion}
              accessibilityLabel="Reduce motion animations"
              onValueChange={(v) => {
                void setThemeReduceMotion(v);
              }}
              trackColor={{ true: COLORS.primary }}
            />
          </View>

          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="button"
            accessibilityLabel="Replay app tutorial"
            onPress={() => {
            setCurrentStep('dashboard');
            setShowTutorial(true);
          }}>
            <View style={styles.linkRowLeft}>
              <Ionicons name="play-circle-outline" size={20} color={COLORS.primary} />
              <Text style={[styles.linkText, { color: colors.text }]}>Replay Tutorial</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        </SettingsSection>

        {/* Section 3: Islamic Features */}
        <SettingsSection title="Islamic Features" icon="star-outline" defaultOpen={false}>
          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="button"
            accessibilityLabel={`Prayer calculation method, currently ${activeMethodLabel}`}
            onPress={() => {
            Alert.alert('Calculation Method', 'Select preferred prayer calculation method:', [
              ...PRAYER_CALC_METHODS.map((m) => ({
                text: m.label,
                onPress: () => { void handlePrayerMethodSelect(m.key); },
              })),
              { text: 'Cancel', style: 'cancel' },
            ]);
          }}>
            <View style={styles.linkRowLeft}>
              <Ionicons name="compass-outline" size={20} color={COLORS.primary} />
              <View>
                <Text style={[styles.linkText, { color: colors.text }]}>Prayer Calculation Method</Text>
                <Text style={[styles.linkSubtext, { color: colors.textMuted }]}>{activeMethodLabel}</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="button"
            accessibilityLabel={`Madhab for Asr prayer, currently ${prayerMadhab === 'hanafi' ? 'Hanafi' : 'Shafi'}`}
            onPress={() => {
            Alert.alert('Madhab', 'Select preferred Asr juristic method:', [
              { text: 'Hanafi (Shadow 2x)', onPress: () => { void handlePrayerMadhabSelect('hanafi'); } },
              { text: 'Shafi / Standard (Shadow 1x)', onPress: () => { void handlePrayerMadhabSelect('shafi'); } },
              { text: 'Cancel', style: 'cancel' },
            ]);
          }}>
            <View style={styles.linkRowLeft}>
              <Ionicons name="library-outline" size={20} color={COLORS.primary} />
              <View>
                <Text style={[styles.linkText, { color: colors.text }]}>Madhab</Text>
                <Text style={[styles.linkSubtext, { color: colors.textMuted }]}>
                  {prayerMadhab === 'hanafi' ? 'Hanafi' : 'Shafi'}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: colors.text }]}>Azan Sound</Text>
            <Switch value={azanSound} accessibilityLabel="Azan sound" onValueChange={(v) => void handleToggleAzanSound(v)} trackColor={{ true: COLORS.primary }} />
          </View>
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: colors.text }]}>Prayer Notifications</Text>
            <Switch value={prayerNotifications} accessibilityLabel="Prayer notifications" onValueChange={(v) => void handleTogglePrayerNotifications(v)} trackColor={{ true: COLORS.primary }} />
          </View>
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: colors.text }]}>Friday Reminder</Text>
            <Switch value={fridayReminder} accessibilityLabel="Friday reminder" onValueChange={(v) => toggleBooleanPref(FRIDAY_REMINDER_KEY, v, setFridayReminder)} trackColor={{ true: COLORS.primary }} />
          </View>
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: colors.text }]}>Islamic Reminders (All)</Text>
            <Switch value={islamicReminders} accessibilityLabel="All Islamic reminders" onValueChange={(v) => toggleBooleanPref(ISLAMIC_REMINDERS_KEY, v, setIslamicReminders)} trackColor={{ true: COLORS.primary }} />
          </View>
          <View style={styles.row}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Morning Hadith & Azkar (06:30 AM)</Text>
              <Text style={[styles.rowSubtext, { color: colors.textMuted }]}>Daily authentic Hadith & morning Azkar</Text>
            </View>
            <Switch value={dailyHadithReminder} accessibilityLabel="Morning Hadith and Azkar reminder" onValueChange={(v) => toggleBooleanPref(PREF_DAILY_HADITH_KEY, v, setDailyHadithReminder)} trackColor={{ true: COLORS.primary }} />
          </View>
          <View style={styles.row}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Daily Quran Tilawat (04:30 PM)</Text>
              <Text style={[styles.rowSubtext, { color: colors.textMuted }]}>Asr daily Quran reading reminder</Text>
            </View>
            <Switch value={dailyTilawatReminder} accessibilityLabel="Daily Quran Tilawat reminder" onValueChange={(v) => toggleBooleanPref(PREF_DAILY_TILAWAT_KEY, v, setDailyTilawatReminder)} trackColor={{ true: COLORS.primary }} />
          </View>
          <View style={styles.row}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Bedtime Dua & Azkar (09:15 PM)</Text>
              <Text style={[styles.rowSubtext, { color: colors.textMuted }]}>Night Duas & Ayat-ul-Kursi before sleep</Text>
            </View>
            <Switch value={bedtimeDuaReminder} accessibilityLabel="Bedtime Dua and Azkar reminder" onValueChange={(v) => toggleBooleanPref(PREF_BEDTIME_DUA_KEY, v, setBedtimeDuaReminder)} trackColor={{ true: COLORS.primary }} />
          </View>
          <View style={styles.row}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Sunnah Fasting (Mon & Thu)</Text>
              <Text style={[styles.rowSubtext, { color: colors.textMuted }]}>Fasting reminder on Sun & Wed evening</Text>
            </View>
            <Switch value={sunnahFastingReminder} accessibilityLabel="Sunnah fasting reminder" onValueChange={(v) => toggleBooleanPref(PREF_SUNNAH_FASTING_KEY, v, setSunnahFastingReminder)} trackColor={{ true: COLORS.primary }} />
          </View>
          <View style={styles.row}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Weekly Revision & Quiz (Saturday)</Text>
              <Text style={[styles.rowSubtext, { color: colors.textMuted }]}>Weekly sabaq revision reminder at 11:00 AM</Text>
            </View>
            <Switch value={weeklyQuizReminder} accessibilityLabel="Weekly revision and quiz reminder" onValueChange={(v) => toggleBooleanPref(PREF_WEEKLY_QUIZ_KEY, v, setWeeklyQuizReminder)} trackColor={{ true: COLORS.primary }} />
          </View>
          <TouchableOpacity
            style={[styles.actionButton, { marginTop: 12 }, isDark && { backgroundColor: '#132C23', borderWidth: 1, borderColor: '#2E5043' }]}
            accessibilityRole="button"
            accessibilityLabel="Send test spiritual notification"
            onPress={async () => {
              try {
                await dispatchTestSpiritualNotification('hadith');
                showToast({ type: 'success', message: 'ایک نمونہ حدیث و ذکر کا نوٹیفکیشن آپ کے فون پر بھیج دیا گیا ہے۔' });
              } catch (err: any) {
                Alert.alert('Error', err?.message || 'Failed to dispatch test reminder.');
              }
            }}
          >
            <Text style={[styles.actionButtonText, isDark && { color: '#34D399' }]}>🌸 Test Spiritual Notification</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="button"
            accessibilityLabel="Configure prayer alarms and Azaan reciter"
            onPress={() => router.push('/prayer-times')}
          >
            <View style={styles.linkRowLeft}>
              <Ionicons name="time-outline" size={20} color={COLORS.primary} />
              <View>
                <Text style={[styles.linkText, { color: colors.text }]}>Prayer Alarms & Azaan Reciter</Text>
                <Text style={[styles.linkSubtext, { color: colors.textMuted }]}>Configure per-prayer alerts & reciter voice</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        </SettingsSection>

        {/* Section 4: Audio, Reading & Account */}
        <SettingsSection title="Audio, Reading & Account" icon="book-outline" defaultOpen={false}>
          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="button"
            accessibilityLabel="Open Quran reading and audio settings"
            onPress={() => router.push('/quran-reader')}
          >
            <View style={styles.linkRowLeft}>
              <Ionicons name="book-outline" size={20} color={COLORS.primary} />
              <View>
                <Text style={[styles.linkText, { color: colors.text }]}>Quran Reading & Audio Settings</Text>
                <Text style={[styles.linkSubtext, { color: colors.textMuted }]}>Select Qari, font size, translation & Tajweed</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="button"
            accessibilityLabel="Open account and profile"
            onPress={() => setAccountModalVisible(true)}
          >
            <View style={styles.linkRowLeft}>
              <Ionicons name="person-circle-outline" size={20} color={COLORS.primary} />
              <View>
                <Text style={[styles.linkText, { color: colors.text }]}>Account & Profile</Text>
                <Text style={[styles.linkSubtext, { color: colors.textMuted }]}>
                  {profile?.email || user?.email || 'Manage student profile & password'}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="button"
            accessibilityLabel="Reset all preferences to default"
            accessibilityHint="Opens confirmation dialog before resetting settings"
            onPress={handleResetSettingsToDefaults}
          >
            <View style={styles.linkRowLeft}>
              <Ionicons name="refresh-circle-outline" size={20} color="#D97706" />
              <View>
                <Text style={[styles.linkText, { color: '#D97706' }]}>Reset All Preferences to Default</Text>
                <Text style={[styles.linkSubtext, { color: colors.textMuted }]}>Restore notification, appearance & prayer defaults</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        </SettingsSection>

        {/* Section 5: Privacy & Security */}
        <SettingsSection title="Privacy & Security" icon="shield-checkmark-outline" defaultOpen={false}>
          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="button"
            accessibilityLabel={`App Lock, currently ${appLockEnabled ? 'enabled' : 'disabled'}`}
            onPress={() => {
            if (appLockEnabled) {
              setPinStep('enter');
              setInputPin('');
              setPinModalVisible(true);
            } else {
              setPinStep('create');
              setInputPin('');
              setConfirmPin('');
              setPinModalVisible(true);
            }
          }}>
            <View style={styles.linkRowLeft}>
              <Ionicons name="lock-closed-outline" size={20} color={COLORS.primary} />
              <View>
                <Text style={[styles.linkText, { color: colors.text }]}>App Lock (PIN / Fingerprint)</Text>
                <Text style={[styles.linkSubtext, { color: colors.textMuted }]}>
                  {appLockEnabled
                    ? `Enabled • ${biometricEnabled ? 'Fingerprint & PIN' : 'PIN Only'}`
                    : 'Disabled (Tap to protect app)'}
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {appLockEnabled && <Ionicons name="checkmark-circle" size={18} color="#16A34A" />}
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>
          </TouchableOpacity>

          {appLockEnabled && (
            <>
              {biometricCaps.hasHardware && (
                <View style={styles.row}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={[styles.rowLabel, { color: colors.text }]}>Biometric Unlock</Text>
                    <Text style={[styles.rowSubtext, { color: colors.textMuted }]}>Use Fingerprint or Face to open app</Text>
                  </View>
                  <Switch
                    value={biometricEnabled}
                    accessibilityLabel="Biometric unlock"
                    onValueChange={toggleBiometric}
                    trackColor={{ true: COLORS.primary }}
                  />
                </View>
              )}

              <TouchableOpacity
                style={styles.linkRow}
                accessibilityRole="button"
                accessibilityLabel={`Auto-lock timeout, currently ${TIMEOUT_OPTIONS.find((o) => o.value === lockTimeout)?.label || 'Immediately on exit'}`}
                onPress={() => {
                  const options = TIMEOUT_OPTIONS;
                  Alert.alert('Auto-Lock Timeout', 'When should the app lock after leaving?', [
                    ...options.map((opt) => ({
                      text: opt.label,
                      onPress: async () => {
                        setLockTimeout(opt.value);
                        await AsyncStorage.setItem(APP_LOCK_TIMEOUT_KEY, opt.value.toString());
                      },
                    })),
                    { text: 'Cancel', style: 'cancel' },
                  ]);
                }}
              >
                <View style={styles.linkRowLeft}>
                  <Ionicons name="timer-outline" size={20} color={COLORS.primary} />
                  <View>
                    <Text style={[styles.linkText, { color: colors.text }]}>Auto-Lock Timeout</Text>
                    <Text style={[styles.linkSubtext, { color: colors.textMuted }]}>
                      {TIMEOUT_OPTIONS.find((o) => o.value === lockTimeout)?.label || 'Immediately on exit'}
                    </Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.linkRow}
                accessibilityRole="button"
                accessibilityLabel="Change security PIN"
                onPress={() => {
                  setPinStep('verify_change');
                  setInputPin('');
                  setConfirmPin('');
                  setPinModalVisible(true);
                }}
              >
                <View style={styles.linkRowLeft}>
                  <Ionicons name="key-outline" size={20} color={COLORS.primary} />
                  <View>
                    <Text style={[styles.linkText, { color: colors.text }]}>Change Security PIN</Text>
                    <Text style={[styles.linkSubtext, { color: colors.textMuted }]}>Verify existing PIN before updating</Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </>
          )}

          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="button"
            accessibilityLabel="Data export and deletion requests"
            onPress={() => router.push('/data-privacy')}
          >
            <View style={styles.linkRowLeft}>
              <Ionicons name="download-outline" size={20} color={isDark ? '#34D399' : COLORS.primary} />
              <Text style={[styles.linkText, { color: colors.text }]}>Data Export / Deletion Requests</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        </SettingsSection>

        {/* Section: Storage & Offline Data */}
        <SettingsSection title="Storage & Offline Data" icon="server-outline" defaultOpen={false}>
          <View style={[styles.storageSummaryCard, isDark && { backgroundColor: '#132C23', borderColor: '#2E5043' }]}>
            <View style={styles.storageSummaryHeader}>
              <View>
                <Text style={[styles.storageCardTitle, { color: colors.text }]}>Reclaimable Device Space</Text>
                <Text style={[styles.storageCardSubtitle, { color: colors.textMuted }]}>Offline audios &amp; temporary files</Text>
              </View>
              <View style={[styles.storageBadge, isDark && { backgroundColor: '#0C2D42' }]}>
                <Text style={[styles.storageBadgeText, isDark && { color: '#7DD3FC' }]}>
                  {loadingStorage ? 'Calculating...' : storageStats ? formatBytes(storageStats.totalDisposableBytes) : '0 B'}
                </Text>
              </View>
            </View>

            <View style={styles.storageMetricRow}>
              <View style={[styles.storageMetricItem, isDark && { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Ionicons name="musical-notes-outline" size={18} color={isDark ? '#34D399' : COLORS.primary} />
                <View style={{ marginLeft: 8 }}>
                  <Text style={[styles.storageMetricLabel, { color: colors.textMuted }]}>Quran Audios</Text>
                  <Text style={[styles.storageMetricValue, { color: colors.text }]}>
                    {storageStats ? `${formatBytes(storageStats.quranAudioBytes)} (${storageStats.quranAudioCount} surahs)` : '0 B'}
                  </Text>
                </View>
              </View>
              <View style={[styles.storageMetricItem, isDark && { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Ionicons name="file-tray-full-outline" size={18} color={isDark ? '#38BDF8' : '#0284C7'} />
                <View style={{ marginLeft: 8 }}>
                  <Text style={[styles.storageMetricLabel, { color: colors.textMuted }]}>App Cache</Text>
                  <Text style={[styles.storageMetricValue, { color: colors.text }]}>
                    {storageStats ? formatBytes(storageStats.cacheBytes) : '0 B'}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          <TouchableOpacity
            style={styles.linkRow}
            onPress={() => router.push('/offline-downloads' as any)}
            accessibilityRole="button"
            accessibilityLabel="Open Offline Downloads and Storage Manager"
          >
            <View style={styles.linkRowLeft}>
              <Ionicons name="cloud-download-outline" size={20} color={COLORS.primary} />
              <View>
                <Text style={[styles.linkText, { color: colors.text }]}>Offline Download Manager</Text>
                <Text style={[styles.linkSubtext, { color: colors.textMuted }]}>Manage Quran audio, Dars recordings &amp; cache</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <View style={styles.row}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Download on Wi-Fi Only</Text>
              <Text style={[styles.rowSubtext, { color: colors.textMuted }]}>Save mobile data on Quran &amp; Dars downloads</Text>
            </View>
            <Switch
              value={wifiOnlyDownloads}
              accessibilityLabel="Download on Wi-Fi only"
              onValueChange={(v) => {
                setWifiOnlyDownloadsState(v);
                void setWifiOnlyDownloads(v);
                showToast({
                  type: 'success',
                  message: v ? 'Wi-Fi-only downloads enabled.' : 'Downloads allowed on mobile data and Wi-Fi.',
                });
              }}
              trackColor={{ true: COLORS.primary }}
            />
          </View>

          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="button"
            accessibilityLabel="Delete downloaded Quran audios"
            accessibilityState={{ disabled: cleaningStorage || !storageStats || storageStats.quranAudioBytes === 0 }}
            onPress={handleClearQuranAudios}
            disabled={cleaningStorage || !storageStats || storageStats.quranAudioBytes === 0}
          >
            <View style={styles.linkRowLeft}>
              <Ionicons name="trash-outline" size={20} color="#DC2626" />
              <View>
                <Text style={[styles.linkText, { color: colors.text }]}>Delete Quran Audios</Text>
                <Text style={[styles.linkSubtext, { color: colors.textMuted }]}>Free space by removing downloaded MP3s</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="button"
            accessibilityLabel="Clear temporary cache"
            accessibilityState={{ disabled: cleaningStorage }}
            onPress={handleClearTempCacheModern}
            disabled={cleaningStorage}
          >
            <View style={styles.linkRowLeft}>
              <Ionicons name="sparkles-outline" size={20} color={COLORS.primary} />
              <View>
                <Text style={[styles.linkText, { color: colors.text }]}>Clear Temporary Cache</Text>
                <Text style={[styles.linkSubtext, { color: colors.textMuted }]}>Fast 1-tap image &amp; temporary file cleanup</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="button"
            accessibilityLabel="Clean all offline storage"
            accessibilityState={{ disabled: cleaningStorage }}
            onPress={handleClearAllStorageModern}
            disabled={cleaningStorage}
          >
            <View style={styles.linkRowLeft}>
              <Ionicons name="nuclear-outline" size={20} color="#D97706" />
              <View>
                <Text style={[styles.linkText, { color: colors.text }]}>Clean All Offline Storage</Text>
                <Text style={[styles.linkSubtext, { color: colors.textMuted }]}>Reclaim maximum space while preserving account</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.linkRow, { borderBottomWidth: 0 }]}
            accessibilityRole="button"
            accessibilityLabel="Refresh storage statistics"
            accessibilityState={{ disabled: loadingStorage, busy: loadingStorage }}
            onPress={loadStorageStats}
            disabled={loadingStorage}
          >
            <View style={styles.linkRowLeft}>
              <Ionicons name="refresh-outline" size={20} color={COLORS.primary} />
              <Text style={[styles.linkText, { color: colors.text }]}>{loadingStorage ? 'Analyzing storage...' : 'Refresh Storage Stats'}</Text>
            </View>
            <Ionicons name="sync" size={16} color={COLORS.textMuted} />
          </TouchableOpacity>
        </SettingsSection>

        {/* Section 6: Language */}
        <SettingsSection title="Language / زبان / भाषा / اللغة" icon="language-outline" defaultOpen={false}>
          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="button"
            accessibilityLabel={`App language, currently ${languageName}`}
            onPress={() => setLangModalVisible(true)}
          >
            <View style={styles.linkRowLeft}>
              <Ionicons name="earth-outline" size={20} color={isDark ? '#34D399' : COLORS.primary} />
              <View>
                <Text style={[styles.linkText, { color: colors.text }]}>App Language (ایپ کی زبان)</Text>
                <Text style={[styles.linkSubtext, { color: colors.textMuted }]}>{languageName}</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={[styles.badge, { backgroundColor: isDark ? '#0C2D42' : '#E0F2FE', borderColor: isDark ? '#075985' : '#BAE6FD' }]}>
                <Text style={[styles.badgeText, { color: isDark ? '#7DD3FC' : '#0369A1' }]}>{language.toUpperCase()}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>
          </TouchableOpacity>
        </SettingsSection>

        {/* Role Section: Teacher Tools */}
        {isTeacherRole && (
          <SettingsSection title="Teacher Tools / استاد ٹولز" icon="school-outline" defaultOpen={false}>
            <TouchableOpacity
              style={styles.linkRow}
              accessibilityRole="button"
              accessibilityLabel="Configure teacher office hours and auto reply"
              onPress={async () => {
                if (user?.uid) {
                  const loaded = await getTeacherAvailability(user.uid);
                  setTeacherAvailability(loaded);
                }
                setTeacherHoursVisible(true);
              }}
            >
              <View style={styles.linkRowLeft}>
                <Ionicons name="time-outline" size={20} color={isDark ? '#34D399' : COLORS.primary} />
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={[styles.linkText, { color: colors.text }]}>Office Hours &amp; Auto-Reply</Text>
                  <Text style={[styles.linkSubtext, { color: colors.textMuted }]} numberOfLines={1}>
                    {teacherAvailability.enabled
                      ? `${formatMinuteOfDay(teacherAvailability.start_minute)} – ${formatMinuteOfDay(teacherAvailability.end_minute)} • ${formatDaysSummary(teacherAvailability.days)}`
                      : 'Always available (tap to schedule hours)'}
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>
            {[
              { label: 'Live Classes & Purdah Controls', sub: 'Audio-only shield, Mute All & participant moderation', icon: 'radio-outline' as const, route: '/live-class' },
              { label: 'My Lessons', sub: 'Manage syllabus & lecture materials', icon: 'book-outline' as const, route: '/teacher/lessons' },
              { label: 'Assignments', sub: 'Review submissions & grade students', icon: 'clipboard-outline' as const, route: '/teacher/assignments' },
              { label: 'My Students', sub: 'View enrolled Talib / Taliba roster', icon: 'people-outline' as const, route: '/teacher/students' },
              { label: 'Student Progress', sub: 'Track attendance & course completion', icon: 'trending-up-outline' as const, route: '/teacher/progress' },
              { label: 'Class Recordings', sub: 'Manage published audio recordings', icon: 'recording-outline' as const, route: '/recordings' },
            ].map((item) => (
              <TouchableOpacity
                key={item.route}
                style={styles.linkRow}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                onPress={() => router.push(item.route as any)}
              >
                <View style={styles.linkRowLeft}>
                  <Ionicons name={item.icon} size={20} color={isDark ? '#34D399' : COLORS.primary} />
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={[styles.linkText, { color: colors.text }]}>{item.label}</Text>
                    <Text style={[styles.linkSubtext, { color: colors.textMuted }]} numberOfLines={1}>{item.sub}</Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            ))}
          </SettingsSection>
        )}

        {/* Role Section: Campus Admin & Platform Controls */}
        {isAdminUser && (
          <SettingsSection title="Campus Admin Controls" icon="business-outline" defaultOpen={false}>
            {[
              { label: 'Madrasa Profile, Fees & Branding', sub: 'Logo, UPI/Bank details, fee & social links', icon: 'settings-outline' as const, route: '/admin/organization-settings' },
              { label: 'Users & Approvals', sub: 'Approve students, assign teachers & roles', icon: 'people-outline' as const, route: '/admin/users' },
              { label: 'Payments & Receipts', sub: 'Verify UTR proofs & fee history', icon: 'wallet-outline' as const, route: '/admin/payments' },
              { label: 'Security Dashboard', sub: 'Threat monitoring & anomaly CSV export', icon: 'shield-checkmark-outline' as const, route: '/admin/security' },
              { label: 'Privacy & Deletion Requests', sub: 'Review user data export & deletion tickets', icon: 'document-lock-outline' as const, route: '/admin/privacy-requests' },
              { label: 'Moderation', sub: 'Review flagged messages & safety reports', icon: 'flag-outline' as const, route: '/admin/moderation' },
              { label: 'Analytics', sub: 'Enrollment, attendance & growth insights', icon: 'bar-chart-outline' as const, route: '/admin/analytics' },
            ].map((item) => (
              <TouchableOpacity
                key={item.route}
                style={styles.linkRow}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                onPress={() => router.push(item.route as any)}
              >
                <View style={styles.linkRowLeft}>
                  <Ionicons name={item.icon} size={20} color={isDark ? '#34D399' : COLORS.primary} />
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={[styles.linkText, { color: colors.text }]}>{item.label}</Text>
                    <Text style={[styles.linkSubtext, { color: colors.textMuted }]} numberOfLines={1}>{item.sub}</Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            ))}
          </SettingsSection>
        )}

        {isSuperAdmin && (
          <SettingsSection title="Platform Controls (Super Admin)" icon="layers-outline" defaultOpen={false}>
            <TouchableOpacity
              style={styles.linkRow}
              accessibilityRole="button"
              accessibilityLabel="Global maintenance mode and feature flags"
              onPress={() => router.push('/admin/platform-controls' as any)}
            >
              <View style={styles.linkRowLeft}>
                <Ionicons name="options-outline" size={20} color={isDark ? '#FCD34D' : '#B45309'} />
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={[styles.linkText, { color: colors.text }]}>Maintenance Mode &amp; Feature Flags</Text>
                  <Text style={[styles.linkSubtext, { color: colors.textMuted }]} numberOfLines={1}>Pause signups, AI Tutor, or enable maintenance banner</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.linkRow}
              accessibilityRole="button"
              accessibilityLabel="Manage multi-tenant organizations"
              onPress={() => router.push('/admin/organizations')}
            >
              <View style={styles.linkRowLeft}>
                <Ionicons name="globe-outline" size={20} color={isDark ? '#FCD34D' : '#B45309'} />
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={[styles.linkText, { color: colors.text }]}>Organizations &amp; Tenants</Text>
                  <Text style={[styles.linkSubtext, { color: colors.textMuted }]} numberOfLines={1}>Provision madrasas, plans, quotas &amp; status</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          </SettingsSection>
        )}

        {/* Section 7: Support */}
        <SettingsSection
          title={getSupportSectionTitle(language)}
          icon="help-buoy-outline"
          defaultOpen={false}
        >
          <SettingsSupportSection
            language={language}
            activeOrg={activeOrg}
            activeOrgId={activeOrgId}
            onOpenBugModal={() => setBugModalVisible(true)}
            onOpenFeatureModal={() => setFeatureModalVisible(true)}
            onOpenFeatureRequests={() => router.push('/feature-requests' as any)}
            onOpenFaqModal={() => setFaqModalVisible(true)}
            sharedStyles={{
              linkRow: styles.linkRow,
              linkRowLeft: styles.linkRowLeft,
              linkText: [styles.linkText, { color: colors.text }],
              linkSubtext: [styles.linkSubtext, { color: colors.textMuted }],
            }}
          />
        </SettingsSection>

        {/* Section: Admin Diagnostics (Admin Only) */}
        {isAdminUser && (
          <SettingsSection title="Developer & Diagnostics" icon="construct-outline" defaultOpen={false}>
            <AdminHealthDashboard 
              onClearCache={() => {
                Alert.alert('Clear Local Cache', 'Are you sure you want to clear local cached data?', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Clear',
                    style: 'destructive',
                    onPress: async () => {
                      const res = await clearAppCacheDirectory().catch(() => ({ freedBytes: 0, deletedFiles: 0 }));
                      await loadStorageStats();
                      showToast({ type: 'success', message: `Cache cleared (${formatBytes(res.freedBytes)} freed).` });
                    },
                  },
                ]);
              }}
              onSyncData={async () => {
                if (syncingData) return;
                setSyncingData(true);
                try {
                  refetch();
                  await Promise.all([
                    refetchLearning().catch(() => {}),
                    refetchBooks().catch(() => {}),
                  ]);
                  await checkDiagnostics();
                  showToast({ type: 'success', message: 'All local course data, books, and telemetry refreshed from Firestore.' });
                } catch (e: any) {
                  Alert.alert('Sync Warning', e?.message || 'Sync encountered partial network latency.');
                } finally {
                  setSyncingData(false);
                }
              }}
              onOpenLogs={() => setDiagLogsVisible(true)}
              checkDiagnosticsParent={checkDiagnostics}
            />

            <TouchableOpacity
              style={styles.linkRow}
              accessibilityRole="button"
              accessibilityLabel="Open feature requests portal"
              onPress={() => router.push('/admin/feature-requests' as any)}
            >
              <View style={styles.linkRowLeft}>
                <Ionicons name="bulb-outline" size={20} color="#F59E0B" />
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={[styles.linkText, { color: colors.text }]}>Feature Requests Portal</Text>
                  <Text style={[styles.linkSubtext, { color: colors.textMuted }]} numberOfLines={1}>Review student suggestions, update statuses &amp; notify users</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>
          </SettingsSection>
        )}

        {/* Section 8: App Information & Legal */}
        <SettingsSection title="App Information & Legal" icon="information-circle-outline" defaultOpen={false}>
          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="link"
            accessibilityLabel="Rate Suffah app on Google Play"
            onPress={openGooglePlayStore}
          >
            <View style={styles.linkRowLeft}>
              <Ionicons name="star" size={20} color="#F59E0B" />
              <View>
                <Text style={[styles.linkText, { color: colors.text }]}>Rate App on Google Play ⭐</Text>
                <Text style={[styles.linkSubtext, { color: colors.textMuted }]}>Support authentic Islamic education worldwide</Text>
              </View>
            </View>
            <Ionicons name="open-outline" size={18} color={COLORS.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="button"
            accessibilityLabel="Share Google Play download link"
            onPress={() => {
              void Share.share({
                message: `Suffah: Digital Madrasa App Google Play Store se download karein:\n${PLAY_STORE_WEB_URL}`,
                title: 'Share Suffah App',
              });
            }}
          >
            <View style={styles.linkRowLeft}>
              <Ionicons name="share-social-outline" size={20} color={COLORS.primary} />
              <View>
                <Text style={[styles.linkText, { color: colors.text }]}>Share App Link (Google Play)</Text>
                <Text style={[styles.linkSubtext, { color: colors.textMuted }]}>Send official Play Store download link to students &amp; madrasas</Text>
              </View>
            </View>
            <Ionicons name="share-outline" size={18} color={COLORS.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="button"
            accessibilityLabel="Privacy Policy and Terms"
            onPress={() => router.push('/terms')}
          >
            <View style={styles.linkRowLeft}>
              <Ionicons name="document-text-outline" size={20} color={isDark ? '#34D399' : COLORS.primary} />
              <Text style={[styles.linkText, { color: colors.text }]}>Privacy Policy &amp; Terms</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.linkRow}
            accessibilityRole="button"
            accessibilityLabel="Open source licenses"
            onPress={() => setLicensesModalVisible(true)}
          >
            <View style={styles.linkRowLeft}>
              <Ionicons name="code-slash-outline" size={20} color={isDark ? '#34D399' : COLORS.primary} />
              <Text style={[styles.linkText, { color: colors.text }]}>Open Source Licenses</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.aboutCard, isDark && { backgroundColor: '#132C23', borderColor: '#2E5043' }]}
            activeOpacity={1}
            accessibilityRole="text"
            accessibilityLabel={`Suffah Digital Madrasa Portal, version ${Constants.expoConfig?.version || '1.0.0'}, build ${Constants.expoConfig?.ios?.buildNumber || Constants.expoConfig?.android?.versionCode || '1'}`}
            onPress={handleHiddenOwnerTap}
          >
            <Text style={[styles.aboutTitle, { color: colors.text }]}>Suffah: Digital Madrasa Portal</Text>
            <Text style={[styles.aboutText, { color: colors.textMuted }]}>App Version: {Constants.expoConfig?.version || '1.0.0'}</Text>
            <Text style={[styles.aboutText, { color: colors.textMuted }]}>Build Number: {Constants.expoConfig?.ios?.buildNumber || Constants.expoConfig?.android?.versionCode || '1'}</Text>
            <View style={[styles.aboutDivider, isDark && { backgroundColor: 'rgba(255,255,255,0.08)' }]} />
            <Text style={[styles.aboutSubText, { color: colors.textMuted }]}>Developed with ❤️ for Islamic Education</Text>
          </TouchableOpacity>
        </SettingsSection>
      </ScrollView>
      <Modal visible={diagLogsVisible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDiagLogsVisible(false)}>
        <View style={[styles.container, { backgroundColor: colors.background }]}>
          <View style={[styles.header, { paddingTop: insets.top + 10, backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
            <TouchableOpacity
              style={[styles.iconBtn, isDark && { backgroundColor: '#17332C' }]}
              accessibilityRole="button"
              accessibilityLabel="Close diagnostics logs"
              onPress={() => setDiagLogsVisible(false)}
            >
              <Ionicons name="close" size={22} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.title, { color: colors.text }]}>Diagnostics &amp; Error Logs</Text>
            <TouchableOpacity
              style={[styles.iconBtn, isDark && { backgroundColor: '#17332C' }]}
              accessibilityRole="button"
              accessibilityLabel="Refresh diagnostics"
              onPress={() => checkDiagnostics()}
            >
              <Ionicons name="refresh" size={20} color={isDark ? '#34D399' : COLORS.primary} />
            </TouchableOpacity>
          </View>

          {diagLogsLoading ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="sync" size={32} color={isDark ? '#34D399' : COLORS.primary} />
              <Text style={{ marginTop: 12, color: colors.textMuted, fontSize: 15 }}>Loading live telemetry...</Text>
            </View>
          ) : diagLogs.length === 0 ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
              <Ionicons name="checkmark-circle-outline" size={48} color={COLORS.success} style={{ marginBottom: 16 }} />
              <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700', marginBottom: 6 }}>System Operating Cleanly</Text>
              <Text style={{ color: colors.textMuted, fontSize: 14, textAlign: 'center' }}>No active telemetry exceptions or runtime errors recorded.</Text>
            </View>
          ) : (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textMuted, marginBottom: 4 }}>
                RECENT TELEMETRY EVENTS ({diagLogs.length})
              </Text>
              {diagLogs.map((item) => {
                const isCrit = item.severity === 'critical';
                const isHigh = item.severity === 'high';
                const badgeColor = isCrit ? COLORS.error : isHigh ? '#F59E0B' : (isDark ? '#34D399' : COLORS.primary);
                const dateStr = item.created_at?.toDate
                  ? item.created_at.toDate().toLocaleString()
                  : new Date().toLocaleTimeString();

                return (
                  <View
                    key={item.id || item.fingerprint}
                    style={{
                      backgroundColor: colors.surface,
                      borderRadius: 14,
                      padding: 14,
                      borderWidth: 1,
                      borderColor: colors.border,
                      gap: 6,
                    }}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <View
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 2,
                            borderRadius: 6,
                            backgroundColor: badgeColor + '18',
                          }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '800', color: badgeColor, textTransform: 'uppercase' }}>
                            {item.severity}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textMuted }}>
                          {item.category}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 11, color: colors.textMuted }}>{dateStr}</Text>
                    </View>

                    <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>
                      {item.message || 'Unknown runtime event'}
                    </Text>

                    {item.screen_route ? (
                      <Text style={{ fontSize: 12, color: colors.textMuted }}>
                        Route: <Text style={{ fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }}>{item.screen_route}</Text>
                      </Text>
                    ) : null}

                    {item.user_email ? (
                      <Text style={{ fontSize: 12, color: colors.textMuted }}>User: {item.user_email}</Text>
                    ) : null}

                    {item.occurrence_count > 1 ? (
                      <View style={{ alignSelf: 'flex-start', backgroundColor: isDark ? '#17332C' : '#F0ECE1', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 }}>
                        <Text style={{ fontSize: 11, color: isDark ? '#E7E4DA' : '#71817B', fontWeight: '600' }}>
                          Occurrences: {item.occurrence_count}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </ScrollView>
          )}
        </View>
      </Modal>

      <Modal visible={themeModalVisible} animationType={reduceMotion ? 'none' : 'fade'} transparent onRequestClose={() => setThemeModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.langModalContent, { backgroundColor: colors.surface }]}>
            <View style={styles.langModalHeader}>
              <Text style={[styles.langModalTitle, { color: colors.text }]}>Select App Theme</Text>
              <TouchableOpacity
                onPress={() => setThemeModalVisible(false)}
                style={styles.iconBtn}
                accessibilityRole="button"
                accessibilityLabel="Close theme selector"
              >
                <Ionicons name="close" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>
            <Text style={[styles.langModalSub, { color: colors.textMuted }]}>Choose your preferred appearance mode:</Text>
            {(['System Default', 'Light Mode', 'Dark Mode'] as const).map((tOpt) => {
              const isSelected = theme === tOpt;
              return (
                <TouchableOpacity
                  key={tOpt}
                  style={[styles.langOptionCard, { backgroundColor: colors.background, borderColor: colors.border }, isSelected && styles.langOptionCardSelected]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={tOpt}
                  onPress={async () => {
                    setTheme(tOpt);
                    void setThemeMode(tOpt);
                    await AsyncStorage.setItem(THEME_PREF_KEY, tOpt);
                    setThemeModalVisible(false);
                    showToast({ type: 'success', message: `App theme set to ${tOpt}.` });
                  }}
                  activeOpacity={0.8}
                >
                  <View style={styles.langOptionLeft}>
                    <View style={[styles.langRadio, isSelected && styles.langRadioSelected]}>
                      {isSelected && <View style={styles.langRadioInner} />}
                    </View>
                    <Text style={[styles.langOptionTitle, { color: colors.text }, isSelected && { color: COLORS.primary, fontWeight: '700' }]}>{tOpt}</Text>
                  </View>
                  {isSelected && <Ionicons name="checkmark-circle" size={24} color={COLORS.primary} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </Modal>

      <Modal visible={fontSizeModalVisible} animationType={reduceMotion ? 'none' : 'fade'} transparent onRequestClose={() => setFontSizeModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.langModalContent, { backgroundColor: colors.surface }]}>
            <View style={styles.langModalHeader}>
              <Text style={[styles.langModalTitle, { color: colors.text }]}>Select Font Size</Text>
              <TouchableOpacity
                onPress={() => setFontSizeModalVisible(false)}
                style={styles.iconBtn}
                accessibilityRole="button"
                accessibilityLabel="Close font size picker"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>
            <Text style={[styles.langModalSub, { color: colors.textMuted }]}>Adjust reading text size across the application:</Text>
            {(['Small', 'Medium', 'Large', 'Extra Large'] as const).map((fsOpt) => {
              const isSelected = fontSize === fsOpt;
              return (
                <TouchableOpacity
                  key={fsOpt}
                  style={[styles.langOptionCard, { backgroundColor: colors.background, borderColor: colors.border }, isSelected && styles.langOptionCardSelected]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`${fsOpt} font size`}
                  onPress={async () => {
                    setFontSize(fsOpt);
                    const isLargePreset = fsOpt === 'Large' || fsOpt === 'Extra Large';
                    setLargeText(isLargePreset);
                    void setFontSizeScale(fsOpt);
                    await AsyncStorage.multiSet([
                      [FONT_SIZE_PREF_KEY, fsOpt],
                      [LARGE_TEXT_PREF_KEY, isLargePreset ? 'true' : 'false'],
                    ]);
                    setFontSizeModalVisible(false);
                    showToast({ type: 'success', message: `Reading font size set to ${fsOpt}.` });
                  }}
                  activeOpacity={0.8}
                >
                  <View style={styles.langOptionLeft}>
                    <View style={[styles.langRadio, isSelected && styles.langRadioSelected]}>
                      {isSelected && <View style={styles.langRadioInner} />}
                    </View>
                    <Text style={[styles.langOptionTitle, { color: colors.text }, isSelected && { color: COLORS.primary, fontWeight: '700' }]}>{fsOpt}</Text>
                  </View>
                  {isSelected && <Ionicons name="checkmark-circle" size={24} color={COLORS.primary} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </Modal>

      <Modal
        visible={pinModalVisible}
        animationType={reduceMotion ? 'none' : 'fade'}
        transparent
        onRequestClose={() => {
          if (!pinProcessingRef.current) {
            setPinModalVisible(false);
          }
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.langModalContent, { alignItems: 'center', paddingVertical: SPACING.xl, backgroundColor: colors.surface }]}>
            <View style={styles.sectionIconCircle}>
              <Ionicons name="lock-closed" size={24} color={COLORS.primary} />
            </View>
            <Text style={[styles.langModalTitle, { marginTop: SPACING.md, textAlign: 'center', color: colors.text }]}>
              {pinStep === 'enter'
                ? 'Enter Security PIN to Disable'
                : pinStep === 'verify_change'
                  ? 'Verify Current Security PIN'
                  : pinStep === 'create'
                    ? 'Create a 4-Digit PIN'
                    : 'Confirm 4-Digit PIN'}
            </Text>
            <Text style={[styles.langModalSub, { textAlign: 'center', marginBottom: SPACING.lg, color: colors.textMuted }]}>
              {pinStep === 'enter'
                ? 'Enter your existing security PIN to disable App Lock.'
                : pinStep === 'verify_change'
                  ? 'Enter your current 4-digit PIN before setting a new PIN.'
                  : pinStep === 'create'
                    ? 'Set up a 4-digit PIN to secure your Madrasa app.'
                    : 'Re-enter your PIN to confirm setup.'}
            </Text>

            <View style={{ flexDirection: 'row', gap: 12, marginBottom: SPACING.xl }}>
              {[0, 1, 2, 3].map((idx) => {
                const char = inputPin[idx] || '';
                return (
                  <View key={idx} style={[styles.langOptionCard, { width: 56, height: 64, justifyContent: 'center', alignItems: 'center', padding: 0, backgroundColor: colors.background, borderColor: colors.border }]}>
                    <Text style={{ fontSize: 28, fontWeight: '800', color: COLORS.primary }}>{char ? '•' : ''}</Text>
                  </View>
                );
              })}
            </View>

            {/* Numeric Keypad */}
            {pinProcessing && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: SPACING.md }}>
                <ActivityIndicator size="small" color={COLORS.primary} />
                <Text style={{ fontSize: 13, fontWeight: '600', color: colors.textMuted }}>
                  Securing PIN...
                </Text>
              </View>
            )}
            <View style={{ width: '100%', maxWidth: 280, gap: 12 }}>
              {[['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['Cancel', '0', '⌫']].map((row, rIdx) => (
                <View key={rIdx} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                  {row.map((btn, bIdx) => (
                    <TouchableOpacity
                      key={bIdx}
                      disabled={pinProcessing}
                      accessibilityRole="button"
                      accessibilityLabel={btn === '⌫' ? 'Delete last digit' : btn === 'Cancel' ? 'Cancel PIN entry' : `Digit ${btn}`}
                      style={[styles.langOptionCard, { flex: 1, height: 52, justifyContent: 'center', alignItems: 'center', padding: 0, backgroundColor: btn === 'Cancel' || btn === '⌫' ? (isDark ? '#17332C' : '#F0ECE1') : colors.background, borderColor: colors.border, opacity: pinProcessing ? 0.55 : 1 }]}
                      onPress={async () => {
                        if (pinProcessingRef.current) return;
                        if (btn === 'Cancel') {
                          setPinModalVisible(false);
                          setInputPin('');
                        } else if (btn === '⌫') {
                          setInputPin((prev) => prev.slice(0, -1));
                        } else {
                          const nextPin = inputPin + btn;
                          if (nextPin.length <= 4) {
                            setInputPin(nextPin);
                            if (nextPin.length === 4) {
                              if (pinStep === 'enter' || pinStep === 'verify_change') {
                                pinProcessingRef.current = true;
                                setPinProcessing(true);
                                try {
                                  await hydrateAppLockSecurityState();
                                  if (isLockedOut()) {
                                    Alert.alert('Locked Out', `Too many failed attempts. Wait ${getRemainingLockoutSeconds()}s before trying again.`);
                                    setInputPin('');
                                    return;
                                  }
                                  const valid = await verifyAppPin(nextPin);
                                  if (valid) {
                                    if (pinStep === 'enter') {
                                      setAppLockEnabled(false);
                                      setBiometricEnabled(false);
                                      await disableAppLock();
                                      setPinModalVisible(false);
                                      setInputPin('');
                                      showToast({ type: 'info', message: 'App Lock PIN and biometrics have been disabled.' });
                                    } else {
                                      setPinStep('create');
                                      setConfirmPin('');
                                      setInputPin('');
                                    }
                                  } else {
                                    const waitSec = getRemainingLockoutSeconds();
                                    Alert.alert(
                                      'Incorrect PIN',
                                      waitSec > 0
                                        ? `Too many failed attempts. Please wait ${waitSec}s.`
                                        : 'Please enter your valid security PIN.'
                                    );
                                    setInputPin('');
                                  }
                                } finally {
                                  pinProcessingRef.current = false;
                                  setPinProcessing(false);
                                }
                              } else if (pinStep === 'create') {
                                setConfirmPin(nextPin);
                                setPinStep('confirm');
                                setInputPin('');
                              } else if (pinStep === 'confirm') {
                                if (nextPin === confirmPin) {
                                  pinProcessingRef.current = true;
                                  setPinProcessing(true);
                                  try {
                                    const saveRes = await saveAppLockConfig(nextPin, biometricEnabled, lockTimeout);
                                    if (!saveRes.success) {
                                      Alert.alert('Security Error', saveRes.error || 'Could not save your PIN in secure storage.');
                                      setInputPin('');
                                      setConfirmPin('');
                                      return;
                                    }
                                    setAppLockEnabled(true);
                                    setPinModalVisible(false);
                                    setInputPin('');
                                    setConfirmPin('');
                                    showToast({ type: 'success', message: 'App Lock enabled — your 4-digit PIN is securely hashed and saved.' });
                                  } finally {
                                    pinProcessingRef.current = false;
                                    setPinProcessing(false);
                                  }
                                } else {
                                  Alert.alert('PIN Mismatch', 'The PINs did not match. Let\'s try again.');
                                  setPinStep('create');
                                  setInputPin('');
                                  setConfirmPin('');
                                }
                              }
                            }
                          }
                        }
                      }}
                      activeOpacity={0.7}
                    >
                      <Text style={{ fontSize: btn === 'Cancel' || btn === '⌫' ? 15 : 22, fontWeight: '700', color: btn === 'Cancel' ? '#EF4444' : colors.text }}>{btn}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ))}
            </View>
          </View>
        </View>
      </Modal>

      <BugReportModal visible={bugModalVisible} onClose={() => setBugModalVisible(false)} />
      <FeatureSuggestModal visible={featureModalVisible} onClose={() => setFeatureModalVisible(false)} />
      <FaqModal visible={faqModalVisible} onClose={() => setFaqModalVisible(false)} />
      <LanguageSwitcherSheet visible={langModalVisible} onClose={() => setLangModalVisible(false)} />
      <TeacherAccessCodeModal
        visible={teacherCodeModalVisible}
        onClose={() => setTeacherCodeModalVisible(false)}
      />

      {/* Account & Profile Overview Modal */}
      <Modal
        visible={accountModalVisible}
        animationType={reduceMotion ? 'none' : 'fade'}
        transparent
        onRequestClose={() => setAccountModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.langModalContent, { backgroundColor: colors.surface }]}>
            <View style={styles.langModalHeader}>
              <Text style={[styles.langModalTitle, { color: colors.text }]}>Account &amp; Profile</Text>
              <TouchableOpacity
                onPress={() => setAccountModalVisible(false)}
                style={styles.iconBtn}
                accessibilityRole="button"
                accessibilityLabel="Close account modal"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>

            <View style={{ paddingVertical: SPACING.sm, gap: 6 }}>
              <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>
                {profile?.name || user?.displayName || 'Suffah Member'}
              </Text>
              <Text style={{ fontSize: 13, color: colors.textMuted }}>
                {profile?.email || user?.email || 'No email linked'}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: RADIUS.full, backgroundColor: isDark ? '#0E241C' : '#ECFDF5', borderWidth: 1, borderColor: isDark ? '#1E4D3A' : '#A7F3D0' }}>
                  <Text style={{ fontSize: 11, color: isDark ? '#34D399' : COLORS.primary, fontWeight: '700', textTransform: 'uppercase' }}>
                    {profile?.role || 'student'} • {profile?.status || 'active'}
                  </Text>
                </View>
                {isSignedIn ? (
                  <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: RADIUS.full, backgroundColor: isDark ? '#0C2D42' : '#E0F2FE', borderWidth: 1, borderColor: isDark ? '#075985' : '#BAE6FD' }}>
                    <Text style={{ fontSize: 11, color: isDark ? '#7DD3FC' : '#0369A1', fontWeight: '700' }}>
                      {isGoogleLinked && hasPasswordProvider ? 'Google + Email' : isGoogleLinked ? 'Google Account' : 'Email & Password'}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={{ fontSize: 12, color: colors.textMuted }}>
                Campus: {activeOrg?.name || DEFAULT_ORGANIZATION_NAME}
              </Text>
            </View>

            {profile?.is_minor ? (
              <View style={{ padding: 10, borderRadius: RADIUS.md, backgroundColor: isDark ? '#2B2009' : '#FFFBEB', borderWidth: 1, borderColor: isDark ? '#78350F' : '#FDE68A', marginVertical: 6 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: isDark ? '#FDE68A' : '#92400E' }}>Parent / Guardian On File</Text>
                <Text style={{ fontSize: 12, color: isDark ? '#FCD34D' : '#78350F', marginTop: 2 }}>
                  {profile.guardian_name || 'Guardian recorded'}
                  {profile.guardian_phone ? ` • ${profile.guardian_phone}` : ''}
                </Text>
                <Text style={{ fontSize: 11, color: isDark ? '#FDE68A' : '#92400E', marginTop: 2 }}>
                  To update guardian contact details, please contact your madrasa admin.
                </Text>
              </View>
            ) : null}

            <TouchableOpacity
              style={styles.linkRow}
              accessibilityRole="button"
              accessibilityLabel="Edit profile details"
              onPress={() => {
                setEditName(profile?.name || user?.displayName || '');
                setEditPhone(profile?.phone || '');
                setEditPhotoUrl(profile?.photo_url || '');
                setEditWhatsappConsent(Boolean((profile as any)?.whatsapp_consent !== false));
                setAccountModalVisible(false);
                setEditProfileVisible(true);
              }}
            >
              <View style={styles.linkRowLeft}>
                <Ionicons name="create-outline" size={20} color={isDark ? '#34D399' : COLORS.primary} />
                <Text style={[styles.linkText, { color: colors.text }]}>Edit Profile (Name, Phone, Photo)</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.linkRow}
              accessibilityRole="button"
              accessibilityLabel="View payment history and receipts"
              onPress={() => {
                setAccountModalVisible(false);
                router.push('/payment-history' as any);
              }}
            >
              <View style={styles.linkRowLeft}>
                <Ionicons name="receipt-outline" size={20} color={isDark ? '#34D399' : COLORS.primary} />
                <Text style={[styles.linkText, { color: colors.text }]}>Payment History &amp; Receipts</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.linkRow}
              accessibilityRole="button"
              accessibilityLabel="Change email address"
              onPress={() => {
                setAccountModalVisible(false);
                router.push('/auth/change-email');
              }}
            >
              <View style={styles.linkRowLeft}>
                <Ionicons name="mail-outline" size={20} color={isDark ? '#34D399' : COLORS.primary} />
                <Text style={[styles.linkText, { color: colors.text }]}>Change Email Address</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>

            {isGoogleOnlyUser ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 }}>
                <Ionicons name="logo-google" size={18} color={colors.textMuted} />
                <Text style={{ fontSize: 12.5, color: colors.textMuted, flex: 1 }}>
                  Password is managed by your Google account.
                </Text>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.linkRow}
                accessibilityRole="button"
                accessibilityLabel="Reset password"
                onPress={() => {
                  setAccountModalVisible(false);
                  router.push('/auth/forgot-password');
                }}
              >
                <View style={styles.linkRowLeft}>
                  <Ionicons name="key-outline" size={20} color={isDark ? '#34D399' : COLORS.primary} />
                  <Text style={[styles.linkText, { color: colors.text }]}>Reset Password</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.linkRow}
              accessibilityRole="button"
              accessibilityLabel="Data and privacy controls"
              onPress={() => {
                setAccountModalVisible(false);
                router.push('/data-privacy');
              }}
            >
              <View style={styles.linkRowLeft}>
                <Ionicons name="shield-checkmark-outline" size={20} color={COLORS.primary} />
                <Text style={[styles.linkText, { color: colors.text }]}>Data &amp; Privacy Controls</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.linkRow}
              disabled={revokingSessions}
              accessibilityRole="button"
              accessibilityLabel="Sign out from all devices"
              onPress={() => {
                Alert.alert(
                  'Sign Out From All Devices',
                  'This revokes active login sessions on every phone and signs you out here. Continue?',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Log Out All',
                      style: 'destructive',
                      onPress: async () => {
                        setRevokingSessions(true);
                        try {
                          const fn = httpsCallable(functions, 'revokeMySessions');
                          await fn({});
                          setAccountModalVisible(false);
                          await signOut();
                          router.replace('/auth/login');
                        } catch (err: any) {
                          Alert.alert('Error', err?.message || 'Could not revoke sessions. Please retry.');
                        } finally {
                          setRevokingSessions(false);
                        }
                      },
                    },
                  ]
                );
              }}
            >
              <View style={styles.linkRowLeft}>
                <Ionicons name="phone-portrait-outline" size={20} color="#D97706" />
                <Text style={[styles.linkText, { color: '#D97706' }]}>
                  {revokingSessions ? 'Revoking sessions…' : 'Sign Out From All Devices'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#D97706" />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.linkRow, { borderBottomWidth: 0 }]}
              accessibilityRole="button"
              accessibilityLabel="Sign out"
              accessibilityHint="Opens confirmation dialog before signing out"
              onPress={() => {
                Alert.alert('Sign Out', 'Kya aap apna account sign out karna chahte hain?', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Sign Out',
                    style: 'destructive',
                    onPress: async () => {
                      setAccountModalVisible(false);
                      try {
                        await signOut();
                        router.replace('/auth/login');
                      } catch (err: any) {
                        Alert.alert('Error', err?.message || 'Sign out failed.');
                      }
                    },
                  },
                ]);
              }}
            >
              <View style={styles.linkRowLeft}>
                <Ionicons name="log-out-outline" size={20} color="#DC2626" />
                <Text style={[styles.linkText, { color: '#DC2626' }]}>Sign Out</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#DC2626" />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Custom Quiet Hours Modal */}
      <Modal
        visible={customQuietVisible}
        animationType={reduceMotion ? 'none' : 'fade'}
        transparent
        onRequestClose={() => setCustomQuietVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.langModalContent, { backgroundColor: colors.surface }]}>
            <View style={styles.langModalHeader}>
              <Text style={[styles.langModalTitle, { color: colors.text }]}>Custom Quiet Hours</Text>
              <TouchableOpacity
                onPress={() => setCustomQuietVisible(false)}
                style={[styles.iconBtn, isDark && { backgroundColor: '#17332C' }]}
                accessibilityRole="button"
                accessibilityLabel="Close custom quiet hours"
              >
                <Ionicons name="close" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>
            <Text style={[styles.langModalSub, { color: colors.textMuted }]}>
              Adjust start and end time in 30-minute steps ({quietTimezone}).
            </Text>

            {[
              { label: 'Start Time', value: customQuietStart, setter: setCustomQuietStart },
              { label: 'End Time', value: customQuietEnd, setter: setCustomQuietEnd },
            ].map((row) => (
              <View key={row.label} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 }}>
                <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>{row.label}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Decrease ${row.label} by 30 minutes`}
                    onPress={() => row.setter((v) => (v - 30 + 1440) % 1440)}
                    style={[styles.iconBtn, { width: 36, height: 36, backgroundColor: isDark ? '#132C23' : '#F0ECE1' }]}
                  >
                    <Ionicons name="remove" size={18} color={colors.text} />
                  </TouchableOpacity>
                  <Text style={{ minWidth: 76, textAlign: 'center', fontSize: 14, fontWeight: '700', color: isDark ? '#34D399' : COLORS.primary }}>
                    {formatMinuteOfDay(row.value)}
                  </Text>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Increase ${row.label} by 30 minutes`}
                    onPress={() => row.setter((v) => (v + 30) % 1440)}
                    style={[styles.iconBtn, { width: 36, height: 36, backgroundColor: isDark ? '#132C23' : '#F0ECE1' }]}
                  >
                    <Ionicons name="add" size={18} color={colors.text} />
                  </TouchableOpacity>
                </View>
              </View>
            ))}

            <TouchableOpacity
              style={[styles.actionButton, { backgroundColor: COLORS.primary, marginTop: 16 }]}
              accessibilityRole="button"
              accessibilityLabel="Save custom quiet hours"
              onPress={() => {
                setCustomQuietVisible(false);
                void selectQuietHoursWindow(customQuietStart, customQuietEnd);
              }}
            >
              <Text style={[styles.actionButtonText, { color: '#FFFFFF' }]}>Save Quiet Window</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Edit Profile Modal */}
      <Modal
        visible={editProfileVisible}
        animationType={reduceMotion ? 'none' : 'fade'}
        transparent
        onRequestClose={() => setEditProfileVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.langModalContent, { backgroundColor: colors.surface }]}>
            <View style={styles.langModalHeader}>
              <Text style={[styles.langModalTitle, { color: colors.text }]}>Edit Profile</Text>
              <TouchableOpacity
                onPress={() => setEditProfileVisible(false)}
                style={[styles.iconBtn, isDark && { backgroundColor: '#17332C' }]}
                accessibilityRole="button"
                accessibilityLabel="Close edit profile"
              >
                <Ionicons name="close" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={[styles.langModalSub, { color: colors.textMuted }]}>
                Display name can be updated once every 30 days. Role and campus stay admin-managed.
              </Text>
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.text, marginBottom: 4 }}>Full Name</Text>
              <TextInput
                value={editName}
                onChangeText={setEditName}
                placeholder="Your full name"
                placeholderTextColor={colors.textMuted}
                style={{ borderWidth: 1, borderColor: colors.border, backgroundColor: isDark ? '#132C23' : '#F7F5EF', color: colors.text, borderRadius: RADIUS.md, padding: 10, marginBottom: 10 }}
              />
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.text, marginBottom: 4 }}>Mobile Number</Text>
              <TextInput
                value={editPhone}
                onChangeText={setEditPhone}
                placeholder="+91..."
                keyboardType="phone-pad"
                placeholderTextColor={colors.textMuted}
                style={{ borderWidth: 1, borderColor: colors.border, backgroundColor: isDark ? '#132C23' : '#F7F5EF', color: colors.text, borderRadius: RADIUS.md, padding: 10, marginBottom: 10 }}
              />
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.text, marginBottom: 4 }}>Profile Photo URL (HTTPS, optional)</Text>
              <TextInput
                value={editPhotoUrl}
                onChangeText={setEditPhotoUrl}
                placeholder="https://..."
                autoCapitalize="none"
                placeholderTextColor={colors.textMuted}
                style={{ borderWidth: 1, borderColor: colors.border, backgroundColor: isDark ? '#132C23' : '#F7F5EF', color: colors.text, borderRadius: RADIUS.md, padding: 10, marginBottom: 10 }}
              />
              <View style={styles.row}>
                <Text style={[styles.rowLabel, { color: colors.text, flex: 1 }]}>WhatsApp Madrasa Updates</Text>
                <Switch
                  value={editWhatsappConsent}
                  onValueChange={setEditWhatsappConsent}
                  trackColor={{ true: COLORS.primary }}
                  accessibilityLabel="WhatsApp madrasa updates opt in"
                />
              </View>
              <TouchableOpacity
                disabled={savingProfile}
                style={[styles.actionButton, { backgroundColor: COLORS.primary, marginTop: 14, opacity: savingProfile ? 0.65 : 1 }]}
                accessibilityRole="button"
                accessibilityLabel="Save profile changes"
                onPress={async () => {
                  setSavingProfile(true);
                  try {
                    const fn = httpsCallable(functions, 'updateMyProfile');
                    await fn({
                      name: editName.trim(),
                      phone: editPhone.trim(),
                      photo_url: editPhotoUrl.trim(),
                      whatsapp_consent: editWhatsappConsent,
                    });
                    if (user?.uid) {
                      await refreshProfile();
                    }
                    setEditProfileVisible(false);
                    showToast({ type: 'success', message: 'Profile updated successfully.' });
                  } catch (err: any) {
                    Alert.alert('Update Failed', err?.message || 'Could not update profile.');
                  } finally {
                    setSavingProfile(false);
                  }
                }}
              >
                {savingProfile ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={[styles.actionButtonText, { color: '#FFFFFF' }]}>Save Profile</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Teacher Office Hours Modal */}
      <Modal
        visible={teacherHoursVisible}
        animationType={reduceMotion ? 'none' : 'fade'}
        transparent
        onRequestClose={() => setTeacherHoursVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.langModalContent, { backgroundColor: colors.surface, maxHeight: '82%' }]}>
            <View style={styles.langModalHeader}>
              <Text style={[styles.langModalTitle, { color: colors.text }]}>Office Hours &amp; Auto-Reply</Text>
              <TouchableOpacity
                onPress={() => setTeacherHoursVisible(false)}
                style={[styles.iconBtn, isDark && { backgroundColor: '#17332C' }]}
                accessibilityRole="button"
                accessibilityLabel="Close teacher office hours"
              >
                <Ionicons name="close" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.row}>
                <Text style={[styles.rowLabel, { color: colors.text, flex: 1 }]}>Enable Office Hours</Text>
                <Switch
                  value={teacherAvailability.enabled}
                  onValueChange={(v) => setTeacherAvailability((prev) => ({ ...prev, enabled: v }))}
                  trackColor={{ true: COLORS.primary }}
                  accessibilityLabel="Enable teacher office hours"
                />
              </View>
              {[
                { key: 'start_minute' as const, label: 'Start Time' },
                { key: 'end_minute' as const, label: 'End Time' },
              ].map((item) => (
                <View key={item.key} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 }}>
                  <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text }}>{item.label}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Decrease ${item.label}`}
                      onPress={() => setTeacherAvailability((prev) => ({ ...prev, [item.key]: (prev[item.key] - 30 + 1440) % 1440 }))}
                      style={[styles.iconBtn, { width: 34, height: 34, backgroundColor: isDark ? '#132C23' : '#F0ECE1' }]}
                    >
                      <Ionicons name="remove" size={16} color={colors.text} />
                    </TouchableOpacity>
                    <Text style={{ minWidth: 74, textAlign: 'center', fontSize: 13.5, fontWeight: '700', color: isDark ? '#34D399' : COLORS.primary }}>
                      {formatMinuteOfDay(teacherAvailability[item.key])}
                    </Text>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Increase ${item.label}`}
                      onPress={() => setTeacherAvailability((prev) => ({ ...prev, [item.key]: (prev[item.key] + 30) % 1440 }))}
                      style={[styles.iconBtn, { width: 34, height: 34, backgroundColor: isDark ? '#132C23' : '#F0ECE1' }]}
                    >
                      <Ionicons name="add" size={16} color={colors.text} />
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.text, marginTop: 8, marginBottom: 6 }}>Available Days</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((dayLabel, idx) => {
                  const active = teacherAvailability.days.includes(idx);
                  return (
                    <TouchableOpacity
                      key={dayLabel}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() =>
                        setTeacherAvailability((prev) => {
                          const nextDays = prev.days.includes(idx)
                            ? prev.days.filter((d) => d !== idx)
                            : [...prev.days, idx].sort();
                          return { ...prev, days: nextDays.length ? nextDays : [idx] };
                        })
                      }
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: RADIUS.full,
                        borderWidth: 1,
                        borderColor: active ? (isDark ? '#34D399' : COLORS.primary) : colors.border,
                        backgroundColor: active ? (isDark ? 'rgba(52,211,153,0.16)' : 'rgba(7,91,73,0.12)') : colors.surface,
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '700', color: active ? (isDark ? '#34D399' : COLORS.primary) : colors.text }}>
                        {dayLabel}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.text, marginBottom: 4 }}>Auto-Reply Message</Text>
              <TextInput
                value={teacherAvailability.auto_reply_message}
                onChangeText={(txt) => setTeacherAvailability((prev) => ({ ...prev, auto_reply_message: txt }))}
                multiline
                maxLength={300}
                placeholderTextColor={colors.textMuted}
                style={{ borderWidth: 1, borderColor: colors.border, backgroundColor: isDark ? '#132C23' : '#F7F5EF', color: colors.text, borderRadius: RADIUS.md, padding: 10, minHeight: 74, textAlignVertical: 'top' }}
              />
              <TouchableOpacity
                disabled={savingTeacherHours}
                style={[styles.actionButton, { backgroundColor: COLORS.primary, marginTop: 14, opacity: savingTeacherHours ? 0.65 : 1 }]}
                accessibilityRole="button"
                accessibilityLabel="Save teacher office hours"
                onPress={async () => {
                  setSavingTeacherHours(true);
                  try {
                    const saved = await saveTeacherAvailability({
                      ...teacherAvailability,
                      timezone: teacherAvailability.timezone || resolveDeviceTimeZone(),
                    });
                    setTeacherAvailability(saved);
                    setTeacherHoursVisible(false);
                    showToast({ type: 'success', message: 'Office hours saved.' });
                  } catch (err: any) {
                    Alert.alert('Save Failed', err?.message || 'Could not save office hours.');
                  } finally {
                    setSavingTeacherHours(false);
                  }
                }}
              >
                {savingTeacherHours ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={[styles.actionButtonText, { color: '#FFFFFF' }]}>Save Office Hours</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Open Source Licenses Modal */}
      <Modal
        visible={licensesModalVisible}
        animationType={reduceMotion ? 'none' : 'fade'}
        transparent
        onRequestClose={() => setLicensesModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.langModalContent, { backgroundColor: colors.surface, maxHeight: '75%' }]}>
            <View style={styles.langModalHeader}>
              <Text style={[styles.langModalTitle, { color: colors.text }]}>Open Source Licenses</Text>
              <TouchableOpacity
                onPress={() => setLicensesModalVisible(false)}
                style={[styles.iconBtn, isDark && { backgroundColor: '#17332C' }]}
                accessibilityRole="button"
                accessibilityLabel="Close open source licenses"
              >
                <Ionicons name="close" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {[
                { name: 'React Native', license: 'MIT License — Meta Platforms, Inc.' },
                { name: 'Expo SDK & Expo Router', license: 'MIT License — 650 Industries, Inc.' },
                { name: 'Firebase JS SDK', license: 'Apache-2.0 License — Google LLC' },
                { name: '@react-native-google-signin/google-signin', license: 'MIT License' },
                { name: 'expo-audio / expo-video / expo-image', license: 'MIT License — 650 Industries, Inc.' },
                { name: 'expo-notifications / expo-secure-store', license: 'MIT License — 650 Industries, Inc.' },
                { name: '@expo/vector-icons (Ionicons)', license: 'MIT License' },
                { name: 'react-native-safe-area-context', license: 'MIT License' },
              ].map((pkg) => (
                <View key={pkg.name} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>{pkg.name}</Text>
                  <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>{pkg.license}</Text>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F5EF' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.05)',
    backgroundColor: '#FFFFFF',
  },
  iconBtn: {
    width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#F0ECE1',
  },
  title: { fontSize: 22, fontWeight: '800', color: '#17332C', letterSpacing: -0.5 },
  scrollContent: { paddingBottom: SPACING.xxl + 40, paddingTop: SPACING.md },
  facultyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FEF3C7',
    borderWidth: 1.5,
    borderColor: '#FCD34D',
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
    ...SHADOWS.card,
  },
  facultyBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  facultyIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  facultyBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#92400E',
    marginBottom: 2,
  },
  facultyBannerSub: {
    fontSize: 12,
    color: '#78350F',
    lineHeight: 16,
  },
  
  section: {
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.xl,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    ...SHADOWS.card,
    shadowOpacity: 0.05,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.03)',
    overflow: 'hidden',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACING.lg,
  },
  sectionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sectionIconCircle: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: '#EEF2FF',
    alignItems: 'center', justifyContent: 'center',
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#17332C', letterSpacing: 0.2 },
  sectionContent: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.lg,
    gap: 16,
  },
  sectionSubtitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#94A3B8',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
  },
  
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 48,
  },
  rowLabel: { fontSize: 15, color: '#334155', fontWeight: '600' },
  rowSubtext: { fontSize: 13, color: '#71817B', marginTop: 2 },
  
  channelGrid: { gap: 12 },
  
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm,
    minHeight: 48,
  },
  linkRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  linkText: { fontSize: 15, color: '#334155', fontWeight: '600' },
  linkSubtext: { fontSize: 13, color: '#71817B', fontWeight: '400', marginTop: 2 },
  disabledRow: {
    opacity: 0.7,
  },
  
  badge: {
    backgroundColor: '#F0ECE1',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#71817B',
    textTransform: 'uppercase',
  },

  actionButton: {
    backgroundColor: '#EEF2FF',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: SPACING.sm,
  },
  actionButtonText: {
    color: '#4F46E5',
    fontWeight: '700',
    fontSize: 14,
  },

  aboutCard: {
    backgroundColor: '#F7F5EF',
    borderRadius: 16,
    padding: SPACING.md,
    marginTop: SPACING.sm,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.05)',
  },
  aboutTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#17332C',
    marginBottom: 8,
  },
  aboutText: {
    fontSize: 13,
    color: '#71817B',
    marginBottom: 4,
  },
  aboutDivider: {
    height: 1,
    backgroundColor: 'rgba(0,0,0,0.05)',
    marginVertical: 12,
  },
  aboutSubText: {
    fontSize: 12,
    color: '#94A3B8',
    marginBottom: 2,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  langModalContent: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    ...SHADOWS.card,
  },
  langModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
  langModalTitle: {
    ...TYPOGRAPHY.heading,
    fontSize: 18,
    color: COLORS.textMain,
  },
  langModalSub: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginBottom: SPACING.md,
    lineHeight: 18,
  },
  langOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    borderColor: '#E7E4DA',
    marginBottom: SPACING.sm,
    backgroundColor: '#F7F5EF',
  },
  langOptionCardSelected: {
    borderColor: COLORS.primary,
    backgroundColor: '#F0FDF4',
  },
  langOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
  },
  langRadio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#E7E4DA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  langRadioSelected: {
    borderColor: COLORS.primary,
  },
  langRadioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: COLORS.primary,
  },
  langOptionTitle: {
    fontSize: 15,
    color: COLORS.textMain,
    fontWeight: '600',
  },
  langOptionDesc: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  storageSummaryCard: {
    backgroundColor: '#F7F5EF',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: '#E7E4DA',
    marginBottom: SPACING.sm,
  },
  storageSummaryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  storageCardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  storageCardSubtitle: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  storageBadge: {
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
  },
  storageBadgeText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0369A1',
  },
  storageMetricRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  storageMetricItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: '#F0ECE1',
  },
  storageMetricLabel: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  storageMetricValue: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMain,
    marginTop: 2,
  },
  campusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  campusCardLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  campusIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#D1FAE5',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  campusEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.primary,
    letterSpacing: 0.8,
  },
  campusTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textMain,
    marginTop: 1,
  },
  campusSub: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  switchCampusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#6EE7B7',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  switchCampusPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
});
