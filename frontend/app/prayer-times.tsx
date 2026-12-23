import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { goBackOrReplace } from '@/lib/navigation';
import { ScreenRefreshControl } from '@/components/ui';
import { useToast } from '@/components/ui/ToastProvider';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { CityPickerModal } from '@/components/prayer/CityPickerModal';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Modal,
  TextInput,
  Alert,
  ActivityIndicator,
  Animated,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { RADIUS, SPACING } from '@/constants/theme';
import {
  PrayerTime as LibPrayerTime,
  calculatePrayerTimes,
  calculateSunsetTime,
  formatClock,
  formatIshaMethodMeta,
  getLocalDateKey,
  getPrayerCalculationSettings,
  getPrayerWindow,
  resolvePrayerCalculationSettings,
  PRAYER_METHODS,
  getSunProgressPercent,
  getMakruhWindows,
  calculateMoonPhase,
  getHijriDate,
  getMonthlyPrayerTimes,
  getWeeklyPrayerTimes,
  resolveJamaatTime,
  clampPrayerAdjustments,
  type HighLatitudeRule,
  type PrayerAdjustments,
  type JamaatConfig,
  MoonPhaseInfo,
  DailyPrayerRow,
  formatDuration,
  getDayLengthMinutes,
  getSolarAltitude,
  getSunAzimuth,
  getCivilTwilightTimes,
  getQiblaDirection,
  getGoldenHourTimes,
  getPrayerWindowProgress,
  fetchAlAdhanPrayerTimes,
  AlAdhanVerificationResult,
} from '@/lib/prayerTimes';
import {
  loadPrayerSettings,
  savePrayerSettings,
  savePrayerHeroTheme,
  subscribeToPrayerSettings,
  PRAYER_HERO_THEMES,
  type PrayerHeroThemeId,
  PrayerSettings,
  LocationMode,
  DEFAULT_PRAYER_SETTINGS,
  DEFAULT_JAMAAT_CONFIG,
  DEFAULT_PRAYER_ADJUSTMENTS,
  loadQazaRecord,
  saveQazaRecord,
  loadQazaLogs,
  addQazaLog,
  loadQazaTarget,
  saveQazaTarget,
  computeQazaChange,
  formatLocalDateKey,
  QazaRecord,
  QazaLogEntry,
  DEFAULT_QAZA_RECORD,
} from '@/lib/prayerStorage';
import {
  loadPrayerAlarmsConfig,
  savePrayerAlarmsConfig,
  scheduleOfflinePrayerAlarms,
  DEFAULT_PRAYER_ALARMS_CONFIG,
  type PrayerAlarmsConfig,
} from '@/lib/prayerAlarmService';
import {
  DEFAULT_TRAVEL_MODE_STATE,
  QASR_PRAYER_GUIDANCE,
  SAFAR_THRESHOLD_KM_HANAFI,
  calculateHaversineDistanceKm,
  isEligibleForQasrDistance,
  loadTravelModeState,
  saveTravelModeState,
  type TravelModeState,
} from '@/lib/travelQasrService';
import { syncAndroidPrayerWidgets } from '@/lib/androidWidgetService';
import { withTimeout } from '@/lib/errors';

const DARK_OFFICIAL_BG = require('@/assets/images/islamic_header_bg.jpg');
const LIGHT_OFFICIAL_BG = require('@/assets/images/official_ivory_arabesque_bg.jpg');

function fmt(d: Date) {
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
}
function fmtCd(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(sec).padStart(2, '0')}s`;
  return `${m}m ${String(sec).padStart(2, '0')}s`;
}
function compassLabel(deg: number) {
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];
}

type ActiveTab = 'today' | 'monthly' | 'moon' | 'qaza';

export default function PrayerTimesScreen() {
  const router = useRouter();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();

  const [settings, setSettings] = useState<PrayerSettings>(DEFAULT_PRAYER_SETTINGS);
  const [prayerTimes, setPrayerTimes] = useState<LibPrayerTime[] | null>(null);
  const [countdown, setCountdown] = useState('');
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [activeTab, setActiveTab] = useState<ActiveTab>('today');
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [settingsModal, setSettingsModal] = useState(false);
  const [astroExpanded, setAstroExpanded] = useState(false);
  const [travelExpanded, setTravelExpanded] = useState(false);
  const [travelState, setTravelState] = useState<TravelModeState>(DEFAULT_TRAVEL_MODE_STATE);
  const [themeDrawerOpen, setThemeDrawerOpen] = useState(false);
  const [locationTab, setLocationTab] = useState<LocationMode>('auto');
  const [methodOverride, setMethodOverride] = useState('auto');
  const [shafaqType, setShafaqType] = useState<'ahmar' | 'abyad'>('abyad');
  const [asrFactor, setAsrFactor] = useState<1 | 2>(2);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');
  const [manualAlt, setManualAlt] = useState('');
  const [monthlyRows, setMonthlyRows] = useState<DailyPrayerRow[]>([]);
  const [weeklyRows, setWeeklyRows] = useState<DailyPrayerRow[]>([]);
  const [scheduleRange, setScheduleRange] = useState<'weekly' | 'monthly'>('weekly');
  const [moonInfo, setMoonInfo] = useState<MoonPhaseInfo | null>(null);
  const [qaza, setQaza] = useState<QazaRecord>(DEFAULT_QAZA_RECORD);
  const [qazaLogs, setQazaLogs] = useState<QazaLogEntry[]>([]);
  const [now, setNow] = useState(new Date());
  const [solarAlt, setSolarAlt] = useState(0);
  const [sunAz, setSunAz] = useState(0);
  const [qazaTarget, setQazaTarget] = useState(2);
  const [alarmConfig, setAlarmConfig] = useState<PrayerAlarmsConfig>(DEFAULT_PRAYER_ALARMS_CONFIG);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const cdRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [aladhanVerify, setAladhanVerify] = useState<AlAdhanVerificationResult | null>(null);
  const [verifyingAladhan, setVerifyingAladhan] = useState(false);

  const { fontScale } = useWindowDimensions();
  const isLargeFont = fontScale >= 1.15;
  const themeId: PrayerHeroThemeId = settings.heroTheme || 'emerald';
  const theme = PRAYER_HERO_THEMES[themeId] || PRAYER_HERO_THEMES.emerald;
  const isLight = Boolean(theme.isLight);
  const accentText = isLight ? theme.accent : theme.accentSoft;
  const mutedWarnBg = isLight ? 'rgba(180, 83, 9, 0.08)' : 'rgba(217, 119, 6, 0.12)';
  const mutedWarnBorder = isLight ? 'rgba(180, 83, 9, 0.25)' : 'rgba(245, 158, 11, 0.26)';
  const mutedWarnText = isLight ? '#92400E' : '#FCD34D';
  const okColor = isLight ? '#075B49' : '#34D399';
  const isDefaultFallback =
    settings.city === 'Location unavailable' || settings.state === 'Permission needed';

  const handleSelectTheme = useCallback((tid: PrayerHeroThemeId) => {
    setSettings((prev) => ({ ...prev, heroTheme: tid }));
    void savePrayerHeroTheme(tid);
  }, []);

  const handleVerifyAlAdhan = useCallback(async () => {
    if (verifyingAladhan) return;
    setVerifyingAladhan(true);
    try {
      const res = await fetchAlAdhanPrayerTimes({
        latitude: settings.latitude,
        longitude: settings.longitude,
        method: settings.method,
        asrFactor: settings.asrFactor || asrFactor,
      });
      setAladhanVerify(res);
    } catch {
      Alert.alert(
        'AlAdhan Sync',
        'Unable to reach AlAdhan API right now. Offline astronomical times remain active.',
      );
    } finally {
      setVerifyingAladhan(false);
    }
  }, [verifyingAladhan, settings.latitude, settings.longitude, settings.method, settings.asrFactor, asrFactor]);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 0.3, duration: 800, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const st = await loadPrayerSettings();
      const qz = await loadQazaRecord();
      const logs = await loadQazaLogs();
      const target = await loadQazaTarget();
      const ac = await loadPrayerAlarmsConfig();
      const tr = await loadTravelModeState();
      if (!alive) return;
      setSettings(st);
      setLocationTab(st.locationMode);
      setMethodOverride(st.method);
      setShafaqType(st.shafaqType || 'abyad');
      setAsrFactor(st.asrFactor || 2);
      setManualLat(st.latitude.toString());
      setManualLng(st.longitude.toString());
      setManualAlt((st.altitude || 0).toString());
      setQaza(qz);
      setQazaLogs(logs);
      setQazaTarget(target);
      setAlarmConfig(ac);
      setTravelState(tr);
    })();
    const unsub = subscribeToPrayerSettings((sNext) => {
      if (alive) setSettings(sNext);
    });
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const upd = () => {
      const d = new Date();
      setSolarAlt(parseFloat(getSolarAltitude(d, settings.latitude, settings.longitude).toFixed(1)));
      setSunAz(parseFloat(getSunAzimuth(d, settings.latitude, settings.longitude).toFixed(1)));
    };
    upd();
    const t = setInterval(upd, 60000);
    return () => clearInterval(t);
  }, [settings.latitude, settings.longitude]);

  const handleAutoDetect = useCallback(async () => {
    setStatus('loading');
    try {
      const { status: gs } = await Location.requestForegroundPermissionsAsync();
      if (gs !== 'granted') {
        Alert.alert(
          'Location Permission Needed',
          'Tap Select City at the top to choose your city instantly without GPS.',
        );
        setStatus('ready');
        return;
      }
      const pos = await withTimeout(
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        12000,
        'GPS signal timed out.',
      );
      const { latitude, longitude, altitude } = pos.coords;
      let city = 'Current Location';
      let state = '';
      let country = '';
      try {
        const r = await withTimeout(
          Location.reverseGeocodeAsync({ latitude, longitude }),
          8000,
          'Reverse geocoding timed out',
        );
        if (r?.length) {
          city = r[0].city || r[0].district || 'Current Location';
          state = r[0].region || '';
          country = r[0].country || '';
        }
      } catch {
        // Coordinates remain valid offline
      }
      const deviceTimeZone = (() => {
        try {
          return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
        } catch {
          return undefined;
        }
      })();
      await savePrayerSettings({
        ...settings,
        locationMode: 'auto',
        latitude,
        longitude,
        altitude: altitude || 0,
        city,
        state,
        country,
        timeZone: deviceTimeZone,
        method: methodOverride as any,
        shafaqType,
        asrFactor,
      });
      showToast({ type: 'success', message: `Location updated: ${city}${country ? `, ${country}` : ''}` });
    } catch {
      Alert.alert('GPS Unavailable', 'Tap Select City above to choose your city manually.');
    } finally {
      setStatus('ready');
    }
  }, [settings, methodOverride, shafaqType, asrFactor, showToast]);

  const handleSearch = async () => {
    if (!searchQuery.trim()) {
      Alert.alert('Required', 'Enter a city name.');
      return;
    }
    setSearching(true);
    try {
      const res = await Location.geocodeAsync(searchQuery);
      if (res?.length) {
        const { latitude, longitude, altitude } = res[0];
        let city = searchQuery;
        let state = '';
        let country = '';
        try {
          const r = await Location.reverseGeocodeAsync({ latitude, longitude });
          if (r?.length) {
            city = r[0].city || r[0].district || searchQuery;
            state = r[0].region || '';
            country = r[0].country || '';
          }
        } catch {
          // Keep entered name
        }
        await savePrayerSettings({
          ...settings,
          locationMode: 'search',
          latitude,
          longitude,
          altitude: altitude || 0,
          city,
          state,
          country,
          timeZone: undefined,
          method: methodOverride as any,
          shafaqType,
          asrFactor,
        });
        showToast({ type: 'success', message: `Location updated: ${city}, ${country}` });
        setSettingsModal(false);
      } else {
        Alert.alert('Not Found', 'Try a different city name.');
      }
    } catch {
      Alert.alert('Search Failed', 'An error occurred.');
    } finally {
      setSearching(false);
    }
  };

  const handleManualSave = async () => {
    const lat = parseFloat(manualLat);
    const lng = parseFloat(manualLng);
    const alt = parseFloat(manualAlt) || 0;
    if (isNaN(lat) || lat < -90 || lat > 90) {
      Alert.alert('Invalid Latitude', 'Must be -90 to 90.');
      return;
    }
    if (isNaN(lng) || lng < -180 || lng > 180) {
      Alert.alert('Invalid Longitude', 'Must be -180 to 180.');
      return;
    }
    await savePrayerSettings({
      ...settings,
      locationMode: 'manual',
      latitude: lat,
      longitude: lng,
      altitude: alt,
      city: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      state: alt > 0 ? `Alt: ${alt}m` : 'Manual',
      country: 'Override',
      timeZone: undefined,
      method: methodOverride as any,
      shafaqType,
      asrFactor,
    });
    showToast({ type: 'success', message: 'Manual coordinates applied.' });
    setSettingsModal(false);
  };

  const handleApplyCalc = async (m?: string, sh?: 'ahmar' | 'abyad', asr?: 1 | 2) => {
    const nm = m ?? methodOverride;
    const ns = sh ?? shafaqType;
    const na = asr ?? asrFactor;
    if (m) setMethodOverride(nm);
    if (sh) setShafaqType(ns);
    if (asr) setAsrFactor(na);
    const updated = { ...settings, method: nm as any, shafaqType: ns, asrFactor: na };
    await savePrayerSettings(updated);
    void scheduleOfflinePrayerAlarms(updated, alarmConfig).catch(() => {});
  };

  const handleSetHighLatRule = async (rule: HighLatitudeRule) => {
    const updated: PrayerSettings = { ...settings, highLatitudeRule: rule };
    setSettings(updated);
    await savePrayerSettings(updated);
    void scheduleOfflinePrayerAlarms(updated, alarmConfig).catch(() => {});
  };

  const handleAdjustPrayerMinutes = async (
    key: keyof PrayerAdjustments,
    delta: number,
  ) => {
    const base = { ...DEFAULT_PRAYER_ADJUSTMENTS, ...(settings.adjustments || {}) };
    const nextAdj = clampPrayerAdjustments({ ...base, [key]: (base[key] || 0) + delta });
    const updated: PrayerSettings = { ...settings, adjustments: nextAdj };
    setSettings(updated);
    await savePrayerSettings(updated);
    void scheduleOfflinePrayerAlarms(updated, alarmConfig).catch(() => {});
  };

  const handleResetAdjustments = async () => {
    const updated: PrayerSettings = { ...settings, adjustments: { ...DEFAULT_PRAYER_ADJUSTMENTS } };
    setSettings(updated);
    await savePrayerSettings(updated);
    void scheduleOfflinePrayerAlarms(updated, alarmConfig).catch(() => {});
  };

  const handleUpdateJamaat = async (nextJamaat: JamaatConfig) => {
    const updated: PrayerSettings = { ...settings, jamaatConfig: nextJamaat };
    setSettings(updated);
    await savePrayerSettings(updated);
  };

  const handleToggleAlarm = async (key: keyof Omit<PrayerAlarmsConfig, 'reminderMinutesBefore'>) => {
    const nextConfig = { ...alarmConfig, [key]: !alarmConfig[key] };
    setAlarmConfig(nextConfig);
    await savePrayerAlarmsConfig(nextConfig);
    const count = await scheduleOfflinePrayerAlarms(settings, nextConfig);
    if (key === 'enabled') {
      showToast({
        type: nextConfig.enabled ? 'success' : 'info',
        message: nextConfig.enabled
          ? `Scheduled ${count} offline prayer alerts.`
          : 'Offline prayer notifications turned off.',
      });
    }
  };

  const handleSetReminderMinutes = async (mins: number) => {
    const nextConfig = { ...alarmConfig, reminderMinutesBefore: mins };
    setAlarmConfig(nextConfig);
    await savePrayerAlarmsConfig(nextConfig);
    await scheduleOfflinePrayerAlarms(settings, nextConfig);
  };

  const calcSettings = useMemo(
    () =>
      resolvePrayerCalculationSettings({
        ...settings,
        asrFactor: settings.asrFactor || asrFactor,
        shafaqType: settings.shafaqType || shafaqType,
      }),
    [settings, asrFactor, shafaqType],
  );

  const activeTimeZone = calcSettings.timeZone;
  const fmtCity = useCallback((d: Date) => formatClock(d, activeTimeZone), [activeTimeZone]);
  const todayKey = useMemo(() => getLocalDateKey(now, activeTimeZone), [now, activeTimeZone]);

  useEffect(() => {
    try {
      const t = calculatePrayerTimes(
        now,
        settings.latitude,
        settings.longitude,
        calcSettings,
        settings.altitude,
      );
      setPrayerTimes(t);
      setMoonInfo(calculateMoonPhase(now));
      setStatus('ready');
      void syncAndroidPrayerWidgets(settings, now);
    } catch (e) {
      console.error(e);
      setStatus('error');
    }
    // Recalculate whenever location/method or the active city calendar day rolls over midnight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, calcSettings, todayKey]);

  useEffect(() => {
    if (activeTab === 'monthly') {
      setWeeklyRows(
        getWeeklyPrayerTimes(
          now,
          settings.latitude,
          settings.longitude,
          calcSettings,
          settings.altitude,
        ),
      );
      const [yStr, mStr] = todayKey.split('-');
      setMonthlyRows(
        getMonthlyPrayerTimes(
          parseInt(yStr, 10),
          parseInt(mStr, 10) - 1,
          settings.latitude,
          settings.longitude,
          calcSettings,
          settings.altitude,
        ),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, settings, calcSettings, todayKey]);

  const prayerWindow = useMemo(() => {
    if (!prayerTimes || prayerTimes.length === 0) return null;
    return getPrayerWindow(
      prayerTimes,
      now,
      settings.latitude,
      settings.longitude,
      calcSettings,
      settings.altitude,
    );
  }, [prayerTimes, now, settings.latitude, settings.longitude, calcSettings, settings.altitude]);

  const nextPrayer = prayerWindow?.next || null;
  const prevPrayer = prayerWindow?.current || null;

  useEffect(() => {
    if (!nextPrayer) return;
    const tick = () => setCountdown(fmtCd(nextPrayer.time.getTime() - Date.now()));
    tick();
    if (cdRef.current) clearInterval(cdRef.current);
    cdRef.current = setInterval(tick, 1000);
    return () => {
      if (cdRef.current) clearInterval(cdRef.current);
    };
  }, [nextPrayer]);

  const sunPercent = useMemo(() => {
    if (!prayerTimes) return 0;
    const fj = prayerTimes.find((p) => p.name === 'Fajr')?.time;
    const is = prayerTimes.find((p) => p.name === 'Isha')?.time;
    return fj && is ? getSunProgressPercent(now, fj, is) : 0;
  }, [prayerTimes, now]);

  const sunriseTime = prayerTimes?.find((p) => p.name === 'Sunrise')?.time;
  const sunsetTime = useMemo(
    () =>
      calculateSunsetTime(
        now,
        settings.latitude,
        settings.longitude,
        settings.altitude,
        activeTimeZone,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [todayKey, settings.latitude, settings.longitude, settings.altitude, activeTimeZone],
  );
  const dayLenMin = sunriseTime ? getDayLengthMinutes(sunriseTime, sunsetTime) : 0;
  const nightLenMin = 1440 - dayLenMin;

  const makruhWindows = useMemo(() => {
    if (!prayerTimes) return [];
    const sr = prayerTimes.find((p) => p.name === 'Sunrise')?.time;
    const zw = prayerTimes.find((p) => p.name === 'Zawal')?.time;
    return sr && sunsetTime && zw ? getMakruhWindows(sr, sunsetTime, zw) : [];
  }, [prayerTimes, sunsetTime]);

  const isCurrentlyMakruh = useMemo(
    () => makruhWindows.some((w) => now >= w.start && now <= w.end),
    [makruhWindows, now],
  );

  const hijriDate = useMemo(
    () => getHijriDate(now, prayerTimes?.find((p) => p.name === 'Maghrib')?.time),
    [prayerTimes, now],
  );
  const gregorianDate = useMemo(
    () =>
      now.toLocaleDateString('en-GB', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }),
    [now],
  );
  const currentMethodName = useMemo(() => {
    if (settings.method === 'auto') return getPrayerCalculationSettings(settings.country).method;
    return PRAYER_METHODS[settings.method]?.method || 'Custom';
  }, [settings]);

  const civilTwilight = useMemo(() => {
    try {
      return getCivilTwilightTimes(now, settings.latitude, settings.longitude);
    } catch {
      return null;
    }
  }, [now, settings.latitude, settings.longitude]);
  const goldenHour = useMemo(() => {
    try {
      return getGoldenHourTimes(now, settings.latitude, settings.longitude);
    } catch {
      return null;
    }
  }, [now, settings.latitude, settings.longitude]);
  const qiblaDir = useMemo(
    () => getQiblaDirection(settings.latitude, settings.longitude),
    [settings.latitude, settings.longitude],
  );
  const qazaTotal = Object.values(qaza).reduce((a, b) => a + b, 0);

  const { refreshing, onRefresh } = usePullToRefresh(async () => {
    await handleAutoDetect();
  });

  const handleQazaChange = async (key: keyof QazaRecord, delta: number) => {
    const { next, appliedDelta } = computeQazaChange(qaza, key, delta);
    if (appliedDelta === 0) return;
    setQaza(next);
    await saveQazaRecord(next);
    const updatedLogs = await addQazaLog(key, appliedDelta);
    setQazaLogs(updatedLogs);
  };

  const todayStr = useMemo(() => formatLocalDateKey(now), [now]);
  const todayQazaCompleted = useMemo(
    () =>
      qazaLogs
        .filter((l) => l.dateStr === todayStr && l.change < 0)
        .reduce((sum, l) => sum + Math.abs(l.change), 0),
    [qazaLogs, todayStr],
  );

  const solarMarkers = useMemo(() => {
    if (!prayerTimes) return [];
    return ['Fajr', 'Sunrise', 'Zuhr', 'Maghrib', 'Isha']
      .map((name) => ({
        name,
        label: name === 'Zuhr' ? 'Dhuhr' : name,
        time: prayerTimes.find((p) => p.name === name)?.time,
      }))
      .filter((m) => Boolean(m.time));
  }, [prayerTimes]);

  const kindLabel = (kind: string): string => {
    if (kind === 'fard') return 'Fard';
    if (kind === 'sun') return 'Sunrise';
    if (kind === 'nafl') return 'Nafl';
    if (kind === 'makruh') return 'Makruh';
    return 'Solar';
  };

  return (
    <View style={[s.screen, { backgroundColor: theme.pageBg }]}>
      {/* Subtle Official Top Backdrop */}
      <View style={[s.topBackdrop, { height: insets.top + 150 }]} pointerEvents="none">
        <Image
          source={isLight ? LIGHT_OFFICIAL_BG : DARK_OFFICIAL_BG}
          style={[StyleSheet.absoluteFillObject, { opacity: isLight ? 0.85 : 0.45 }]}
          contentFit="cover"
        />
        <View
          style={[
            StyleSheet.absoluteFillObject,
            { backgroundColor: theme.scrimColor, opacity: isLight ? 0.55 : 0.72 },
          ]}
        />
      </View>

      {/* Header */}
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity
          style={[s.hBtn, { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }]}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => goBackOrReplace(router, '/more')}
        >
          <Ionicons name="arrow-back" size={20} color={theme.textPrimary} />
        </TouchableOpacity>

        <View style={s.hCenter}>
          <Text style={[s.hTitle, { color: theme.textPrimary }]}>Prayer Schedule</Text>
          <Text style={[s.hSub, { color: accentText }]}>Official Timings &amp; Qibla</Text>
        </View>

        <TouchableOpacity
          style={[
            s.hBtn,
            {
              backgroundColor: themeDrawerOpen ? theme.activeBg : theme.surfaceBg,
              borderColor: themeDrawerOpen ? theme.accent : theme.borderColor,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Change prayer theme"
          accessibilityState={{ expanded: themeDrawerOpen }}
          onPress={() => setThemeDrawerOpen((prev) => !prev)}
        >
          <Ionicons name="color-palette-outline" size={18} color={accentText} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            s.hBtn,
            {
              backgroundColor: isCurrentlyMakruh ? mutedWarnBg : theme.surfaceBg,
              borderColor: isCurrentlyMakruh ? mutedWarnBorder : theme.borderColor,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Open prayer calculation and alarm settings"
          onPress={() => setSettingsModal(true)}
        >
          {isCurrentlyMakruh ? (
            <Animated.View style={{ opacity: pulseAnim }}>
              <Ionicons name="alert-circle" size={19} color={mutedWarnText} />
            </Animated.View>
          ) : (
            <Ionicons name="settings-outline" size={18} color={theme.textPrimary} />
          )}
        </TouchableOpacity>
      </View>

      {/* Instant Top City Selector Bar (Zero Confusion!) */}
      <View style={s.cityBarRow}>
        <TouchableOpacity
          testID="prayer-top-city-btn"
          onPress={() => setCityPickerOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={
            isDefaultFallback
              ? 'Select your city for accurate prayer timings'
              : `Change city. Current city ${settings.city}`
          }
          style={[
            s.citySelectorPill,
            {
              backgroundColor: isDefaultFallback ? theme.accent : theme.cardBg,
              borderColor: isDefaultFallback ? theme.accent : theme.borderColor,
            },
          ]}
          activeOpacity={0.85}
        >
          <Ionicons
            name="location"
            size={15}
            color={isDefaultFallback ? theme.btnText : accentText}
          />
          <Text
            style={[
              s.citySelectorText,
              { color: isDefaultFallback ? theme.btnText : theme.textPrimary },
            ]}
            numberOfLines={1}
          >
            {isDefaultFallback
              ? 'Select City (Tap Here)'
              : `${settings.city}${settings.state ? `, ${settings.state}` : ''}`}
          </Text>
          <Ionicons
            name="chevron-down"
            size={15}
            color={isDefaultFallback ? theme.btnText : accentText}
          />
        </TouchableOpacity>

        <TouchableOpacity
          testID="prayer-top-gps-btn"
          onPress={() => {
            void handleAutoDetect();
          }}
          accessibilityRole="button"
          accessibilityLabel="Detect location with GPS"
          style={[
            s.gpsMiniBtn,
            { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
          ]}
          activeOpacity={0.85}
        >
          <Ionicons name="navigate-outline" size={16} color={accentText} />
          <Text style={[s.gpsMiniText, { color: theme.textPrimary }]}>GPS</Text>
        </TouchableOpacity>
      </View>

      {/* Quick 10-Theme Official Gallery Drawer */}
      {themeDrawerOpen && (
        <View
          style={[
            s.themeBar,
            { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
          ]}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.themeScroll}
          >
            {(Object.keys(PRAYER_HERO_THEMES) as PrayerHeroThemeId[]).map((tid) => {
              const cfg = PRAYER_HERO_THEMES[tid];
              const selected = theme.id === tid;
              return (
                <TouchableOpacity
                  key={tid}
                  onPress={() => handleSelectTheme(tid)}
                  accessibilityRole="radio"
                  accessibilityLabel={`Select ${cfg.label} theme`}
                  accessibilityState={{ selected }}
                  style={[
                    s.themeChip,
                    {
                      backgroundColor: selected ? theme.activeBg : theme.surfaceBg,
                      borderColor: selected ? theme.accent : theme.borderColor,
                    },
                  ]}
                >
                  <View
                    style={[
                      s.themeSwatch,
                      { backgroundColor: cfg.cardBg, borderColor: cfg.accent },
                    ]}
                  >
                    {selected ? (
                      <Ionicons
                        name="checkmark"
                        size={11}
                        color={cfg.isLight ? cfg.accent : cfg.accentSoft}
                      />
                    ) : null}
                  </View>
                  <Text style={[s.themeChipTxt, { color: theme.textPrimary }]}>
                    {cfg.shortLabel}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* Calm Segmented Tab Bar */}
      <View
        style={[
          s.tabBar,
          { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
        ]}
        accessibilityRole="tablist"
      >
        {([
          { id: 'today', label: 'Today', icon: 'sunny-outline' },
          { id: 'monthly', label: 'Monthly', icon: 'calendar-outline' },
          { id: 'moon', label: 'Moon', icon: 'moon-outline' },
          { id: 'qaza', label: 'Qaza', icon: 'time-outline' },
        ] as const).map((tab) => {
          const sel = activeTab === tab.id;
          return (
            <TouchableOpacity
              key={tab.id}
              style={[s.tab, sel && { backgroundColor: theme.accent }]}
              onPress={() => setActiveTab(tab.id)}
              activeOpacity={0.8}
              accessibilityRole="tab"
              accessibilityState={{ selected: sel }}
              accessibilityLabel={`${tab.label} tab`}
            >
              <Ionicons
                name={tab.icon}
                size={14}
                color={sel ? theme.btnText : theme.textMuted}
              />
              <Text
                style={[
                  s.tabTxt,
                  { color: sel ? theme.btnText : theme.textMuted },
                  sel && { fontWeight: '800' },
                ]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView
        refreshControl={<ScreenRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        {status === 'loading' ? (
          <View style={s.loadBox}>
            <ActivityIndicator size="large" color={theme.accent} />
            <Text style={[s.loadTxt, { color: theme.textMuted }]}>
              Calculating prayer times...
            </Text>
          </View>
        ) : status === 'error' ? (
          <View style={s.loadBox}>
            <Ionicons name="alert-circle-outline" size={44} color={mutedWarnText} />
            <Text style={[s.loadTxt, { color: theme.textMuted }]}>
              Error calculating prayer times.
            </Text>
            <TouchableOpacity
              style={[s.retryBtn, { backgroundColor: theme.accent }]}
              onPress={() => setSettings(DEFAULT_PRAYER_SETTINGS)}
              accessibilityRole="button"
              accessibilityLabel="Retry loading prayer times"
            >
              <Text style={[s.retryTxt, { color: theme.btnText }]}>Try Again</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* ══ TODAY TAB — CALM OFFICIAL LAYOUT ════════════════════════ */}
            {activeTab === 'today' && (
              <>
                {isDefaultFallback ? (
                  <TouchableOpacity
                    onPress={() => setCityPickerOpen(true)}
                    accessibilityRole="button"
                    accessibilityLabel="Tap to select your city for local prayer times"
                    style={[
                      s.noticeBanner,
                      { backgroundColor: mutedWarnBg, borderColor: mutedWarnBorder },
                    ]}
                  >
                    <Ionicons name="information-circle-outline" size={16} color={mutedWarnText} />
                    <Text style={[s.noticeBannerText, { color: mutedWarnText }]}>
                      Default times shown for Makkah. Tap Select City above for your local times.
                    </Text>
                  </TouchableOpacity>
                ) : null}

                {/* Unified Official Hero Card */}
                <View
                  style={[
                    s.heroCard,
                    { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
                  ]}
                >
                  <Image
                    source={isLight ? LIGHT_OFFICIAL_BG : DARK_OFFICIAL_BG}
                    style={[
                      StyleSheet.absoluteFillObject,
                      { opacity: isLight ? 0.65 : 0.24 },
                    ]}
                    contentFit="cover"
                  />
                  <View
                    pointerEvents="none"
                    style={[StyleSheet.absoluteFillObject, { backgroundColor: theme.scrimColor, opacity: isLight ? 0.35 : 0.72 }]}
                  />

                  <View style={s.heroInner}>
                    {/* Date Row */}
                    <View style={s.heroDateBlock}>
                      <Text style={[s.hijri, { color: accentText }]}>{hijriDate}</Text>
                      <Text style={[s.gregorian, { color: theme.textMuted }]}>
                        {gregorianDate} · {currentMethodName}
                      </Text>
                    </View>

                    {/* Divider */}
                    <View style={[s.hairline, { backgroundColor: theme.borderColor }]} />

                    {/* Next Prayer Centerpiece */}
                    {nextPrayer ? (
                      isCurrentlyMakruh ? (
                        <View
                          style={[
                            s.makruhInlineAlert,
                            { backgroundColor: mutedWarnBg, borderColor: mutedWarnBorder },
                          ]}
                        >
                          <Animated.View
                            style={[s.makruhDot, { opacity: pulseAnim, backgroundColor: mutedWarnText }]}
                          />
                          <View style={{ flex: 1 }}>
                            <Text style={[s.makruhAlertTitle, { color: mutedWarnText }]}>
                              Prohibited Time Active
                            </Text>
                            <Text style={[s.makruhAlertSub, { color: theme.textMuted }]}>
                              Avoid offering Salah during this brief solar window.
                            </Text>
                          </View>
                        </View>
                      ) : (
                        <View style={s.nextRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={[s.nextEyebrow, { color: accentText }]}>
                              NEXT PRAYER
                            </Text>
                            <View style={s.nextTitleLine}>
                              <Text style={[s.nextName, { color: theme.textPrimary }]}>
                                {nextPrayer.name === 'Zuhr' ? 'Dhuhr' : nextPrayer.name}
                              </Text>
                              <Text style={[s.nextTime, { color: accentText }]}>
                                {fmtCity(nextPrayer.time)}
                              </Text>
                            </View>
                            {prevPrayer ? (
                              <Text style={[s.prevLabel, { color: theme.textMuted }]}>
                                Current: {prevPrayer.name === 'Zuhr' ? 'Dhuhr' : prevPrayer.name} ·{' '}
                                {Math.max(0, Math.floor((now.getTime() - prevPrayer.time.getTime()) / 60000))}m ago
                              </Text>
                            ) : null}
                          </View>

                          <View style={s.nextRightCol}>
                            <View
                              style={[
                                s.cdPill,
                                { backgroundColor: theme.pillBg, borderColor: theme.borderColor },
                              ]}
                            >
                              <Ionicons name="hourglass-outline" size={14} color={accentText} />
                              <Text style={[s.cdTxt, { color: accentText }]}>{countdown}</Text>
                            </View>

                            <TouchableOpacity
                              style={[
                                s.alarmPill,
                                {
                                  backgroundColor: alarmConfig.enabled
                                    ? theme.accent
                                    : theme.surfaceBg,
                                  borderColor: alarmConfig.enabled
                                    ? theme.accent
                                    : theme.borderColor,
                                },
                              ]}
                              onPress={() => setSettingsModal(true)}
                              activeOpacity={0.8}
                              accessibilityRole="button"
                              accessibilityLabel={
                                alarmConfig.enabled
                                  ? 'Prayer alerts enabled, tap to configure'
                                  : 'Prayer alerts disabled, tap to configure'
                              }
                            >
                              <Ionicons
                                name={alarmConfig.enabled ? 'notifications' : 'notifications-off-outline'}
                                size={13}
                                color={alarmConfig.enabled ? theme.btnText : theme.textMuted}
                              />
                              <Text
                                style={[
                                  s.alarmPillTxt,
                                  { color: alarmConfig.enabled ? theme.btnText : theme.textMuted },
                                ]}
                              >
                                {alarmConfig.enabled ? 'Alerts On' : 'Alerts Off'}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      )
                    ) : null}

                    {/* Refined Minimal Solar Progress Line (No Giant Emoji Sun) */}
                    <View style={s.solarWrap}>
                      <View style={[s.solarTrack, { backgroundColor: theme.borderColor }]}>
                        <View
                          style={[
                            s.solarFill,
                            {
                              width: `${Math.min(100, Math.max(0, sunPercent))}%`,
                              backgroundColor: theme.accent,
                            },
                          ]}
                        />
                        <View
                          style={[
                            s.solarDot,
                            {
                              left: `${Math.min(96, Math.max(4, sunPercent))}%`,
                              backgroundColor: theme.cardBg,
                              borderColor: theme.accent,
                            },
                          ]}
                        >
                          <Ionicons name="sunny-outline" size={11} color={accentText} />
                        </View>
                      </View>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={[
                          s.solarLabels,
                          isLargeFont
                            ? { gap: 16, flexGrow: 1, paddingHorizontal: 4 }
                            : { flexGrow: 1 },
                        ]}
                      >
                        {solarMarkers.map((m) => (
                          <View
                            key={m.name}
                            style={[s.solarMarker, isLargeFont && { minWidth: 70 }]}
                          >
                            <Text style={[s.solarMrkLbl, { color: theme.textMuted }]}>
                              {m.label}
                            </Text>
                            <Text style={[s.solarMrkTime, { color: theme.textPrimary }]}>
                              {m.time ? fmtCity(m.time) : '--'}
                            </Text>
                          </View>
                        ))}
                      </ScrollView>
                    </View>

                    {/* Compact Summary Strip */}
                    <View style={[s.summaryStrip, { borderTopColor: theme.borderColor }]}>
                      <View style={s.summaryItem}>
                        <Text style={[s.summaryLbl, { color: theme.textMuted }]}>DAY</Text>
                        <Text style={[s.summaryVal, { color: theme.textPrimary }]}>
                          {formatDuration(dayLenMin)}
                        </Text>
                      </View>
                      <View style={[s.summaryDiv, { backgroundColor: theme.borderColor }]} />
                      <View style={s.summaryItem}>
                        <Text style={[s.summaryLbl, { color: theme.textMuted }]}>NIGHT</Text>
                        <Text style={[s.summaryVal, { color: theme.textPrimary }]}>
                          {formatDuration(nightLenMin)}
                        </Text>
                      </View>
                      <View style={[s.summaryDiv, { backgroundColor: theme.borderColor }]} />
                      <View style={s.summaryItem}>
                        <Text style={[s.summaryLbl, { color: theme.textMuted }]}>QIBLA</Text>
                        <Text style={[s.summaryVal, { color: theme.textPrimary }]}>
                          {isDefaultFallback
                            ? '—'
                            : `${qiblaDir.toFixed(0)}° ${compassLabel(qiblaDir)}`}
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>

                {/* Clean Unified Prayer Schedule Card (No Rainbow Neon Stripes) */}
                <View
                  style={[
                    s.scheduleCard,
                    { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
                  ]}
                >
                  <View style={[s.scheduleHeader, { borderBottomColor: theme.borderColor }]}>
                    <Text style={[s.sectionHeading, { color: theme.textPrimary }]}>
                      Daily Schedule
                    </Text>
                    <Text style={[s.sectionMeta, { color: theme.textMuted }]}>
                      {(settings.asrFactor || 2) === 2 ? 'Hanafi' : "Shafi'i"} ·{' '}
                      {formatIshaMethodMeta(calcSettings)}
                    </Text>
                  </View>

                  {(prayerTimes || []).map((prayer, idx) => {
                    const isFard = prayer.kind === 'fard';
                    const isNext = nextPrayer?.name === prayer.name;
                    const isPrev = prevPrayer?.name === prayer.name;
                    const winProg = prayerTimes
                      ? getPrayerWindowProgress(prayer, prayerTimes, now)
                      : 0;
                    const showBar = isFard && winProg > 0 && winProg < 1;
                    const dotColor = isNext
                      ? theme.accent
                      : prayer.isMakruh
                        ? mutedWarnText
                        : isFard
                          ? accentText
                          : theme.textMuted;

                    return (
                      <View
                        key={prayer.name}
                        style={[
                          s.pRow,
                          idx > 0 && { borderTopWidth: 1, borderTopColor: theme.borderColor },
                          isNext && { backgroundColor: theme.activeBg },
                          !isFard && !isNext && { opacity: 0.86 },
                        ]}
                      >
                        <View style={[s.pDot, { backgroundColor: dotColor }]} />
                        <View style={s.pCenter}>
                          <View style={s.pNameRow}>
                            <Text
                              style={[
                                s.pName,
                                {
                                  color: isNext ? accentText : theme.textPrimary,
                                  fontWeight: isFard || isNext ? '800' : '600',
                                },
                              ]}
                            >
                              {prayer.name === 'Zuhr' ? 'Dhuhr' : prayer.name}
                            </Text>
                            <Text style={[s.pKindText, { color: theme.textMuted }]}>
                              {kindLabel(prayer.kind)}
                            </Text>
                            {isNext ? (
                              <View style={[s.nextBadge, { backgroundColor: theme.accent }]}>
                                <Text style={[s.nextBadgeTxt, { color: theme.btnText }]}>NEXT</Text>
                              </View>
                            ) : null}
                          </View>
                          {prayer.makruhNote ? (
                            <Text style={[s.pMakruhNote, { color: mutedWarnText }]}>
                              {prayer.makruhNote}
                            </Text>
                          ) : null}
                          {showBar ? (
                            <View style={[s.winBarTrack, { backgroundColor: theme.borderColor }]}>
                              <View
                                style={[
                                  s.winBarFill,
                                  {
                                    width: `${Math.round(winProg * 100)}%`,
                                    backgroundColor: theme.accent,
                                  },
                                ]}
                              />
                            </View>
                          ) : null}
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text
                            style={[
                              s.pTime,
                              {
                                color: isNext || isPrev ? accentText : theme.textPrimary,
                                fontWeight: isFard || isNext ? '800' : '600',
                              },
                            ]}
                          >
                            {prayer.label}
                          </Text>
                          {(() => {
                            const jam = isFard
                              ? resolveJamaatTime(prayer.name, prayer.time, settings.jamaatConfig, activeTimeZone, now)
                              : null;
                            if (!jam) return null;
                            return (
                              <Text style={[s.pJamaatMeta, { color: accentText }]}>
                                {jam.isJumuah ? "Jumu'ah" : 'Jamaat'} {jam.label}
                              </Text>
                            );
                          })()}
                        </View>
                      </View>
                    );
                  })}
                </View>

                {/* Restrained Prohibited (Makruh) Windows Card */}
                <View
                  style={[
                    s.makruhCard,
                    { backgroundColor: mutedWarnBg, borderColor: mutedWarnBorder },
                  ]}
                >
                  <View style={s.makruhCardHdr}>
                    <Ionicons name="time-outline" size={16} color={mutedWarnText} />
                    <Text style={[s.makruhCardTitle, { color: mutedWarnText }]}>
                      Prohibited (Makruh) Windows
                    </Text>
                  </View>
                  {makruhWindows.map((w, i) => {
                    const dur = Math.round((w.end.getTime() - w.start.getTime()) / 60000);
                    return (
                      <View
                        key={i}
                        style={[
                          s.makruhRow,
                          i > 0 && { borderTopWidth: 1, borderTopColor: mutedWarnBorder },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[s.makruhRowLabel, { color: theme.textPrimary }]}>
                            {w.label}
                          </Text>
                          <Text style={[s.makruhRowTime, { color: theme.textMuted }]}>
                            {fmtCity(w.start)} – {fmtCity(w.end)}
                          </Text>
                        </View>
                        <Text style={[s.durText, { color: mutedWarnText }]}>{dur} min</Text>
                      </View>
                    );
                  })}
                </View>

                {/* Collapsible Astronomy & Solar Details (Clean by Default!) */}
                <View
                  style={[
                    s.astroCard,
                    { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
                  ]}
                >
                  <TouchableOpacity
                    style={s.astroToggleRow}
                    onPress={() => setAstroExpanded((prev) => !prev)}
                    accessibilityRole="button"
                    accessibilityLabel="Toggle astronomy and solar verification details"
                    accessibilityState={{ expanded: astroExpanded }}
                  >
                    <View style={s.astroHdrLeft}>
                      <Ionicons name="telescope-outline" size={16} color={accentText} />
                      <Text style={[s.astroTitle, { color: theme.textPrimary }]}>
                        Astronomy &amp; Verification
                      </Text>
                    </View>
                    <Ionicons
                      name={astroExpanded ? 'chevron-up' : 'chevron-down'}
                      size={18}
                      color={theme.textMuted}
                    />
                  </TouchableOpacity>

                  {astroExpanded ? (
                    <View style={[s.astroBody, { borderTopColor: theme.borderColor }]}>
                      <View style={s.astroGrid}>
                        {[
                          { lbl: 'Solar Altitude', val: `${solarAlt > 0 ? '+' : ''}${solarAlt}°` },
                          { lbl: 'Sun Azimuth', val: `${sunAz}° ${compassLabel(sunAz)}` },
                          {
                            lbl: 'Qibla Bearing',
                            val: isDefaultFallback
                              ? 'Select city'
                              : `${qiblaDir.toFixed(1)}° ${compassLabel(qiblaDir)}`,
                          },
                          {
                            lbl: 'Coordinates',
                            val: `${settings.latitude.toFixed(2)}°, ${settings.longitude.toFixed(2)}°`,
                          },
                          ...(civilTwilight
                            ? [
                                {
                                  lbl: 'Civil Twilight',
                                  val: `${fmtCity(civilTwilight.start)} – ${fmtCity(civilTwilight.end)}`,
                                },
                              ]
                            : []),
                          ...(goldenHour
                            ? [
                                {
                                  lbl: 'Golden Hour',
                                  val: `${fmtCity(goldenHour.morningEnd)} / ${fmtCity(goldenHour.eveningStart)}`,
                                },
                              ]
                            : []),
                        ].map((chip) => (
                          <View
                            key={chip.lbl}
                            style={[
                              s.astroTile,
                              { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor },
                            ]}
                          >
                            <Text style={[s.astroTileLbl, { color: theme.textMuted }]}>
                              {chip.lbl}
                            </Text>
                            <Text style={[s.astroTileVal, { color: theme.textPrimary }]}>
                              {chip.val}
                            </Text>
                          </View>
                        ))}
                      </View>

                      <View style={s.verifyRow}>
                        <Text style={[s.astroFooter, { color: theme.textMuted }]}>
                          {aladhanVerify
                            ? `AlAdhan (${aladhanVerify.methodName}): Fajr ${aladhanVerify.fajr} · Asr ${aladhanVerify.asr} · Maghrib ${aladhanVerify.maghrib}`
                            : 'Offline Jean Meeus Astronomical Engine Active'}
                        </Text>
                        <TouchableOpacity
                          style={[
                            s.verifyBtn,
                            { backgroundColor: theme.pillBg, borderColor: theme.borderColor },
                          ]}
                          onPress={() => void handleVerifyAlAdhan()}
                          disabled={verifyingAladhan}
                          accessibilityRole="button"
                          accessibilityLabel="Verify prayer timings via AlAdhan API"
                        >
                          {verifyingAladhan ? (
                            <ActivityIndicator size="small" color={accentText} />
                          ) : (
                            <Ionicons name="checkmark-done-outline" size={14} color={accentText} />
                          )}
                          <Text style={[s.verifyBtnTxt, { color: accentText }]}>
                            {verifyingAladhan ? 'Checking' : 'Verify AlAdhan'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : null}
                </View>

                {/* Travel & Qasr Mode Card */}
                <View
                  style={[
                    s.astroCard,
                    { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
                  ]}
                >
                  <TouchableOpacity
                    style={s.astroToggleRow}
                    onPress={() => setTravelExpanded((prev) => !prev)}
                    accessibilityRole="button"
                    accessibilityLabel="Toggle Travel and Qasr guidance panel"
                    accessibilityState={{ expanded: travelExpanded }}
                  >
                    <View style={s.astroHdrLeft}>
                      <Ionicons name="airplane-outline" size={16} color={accentText} />
                      <Text style={[s.astroTitle, { color: theme.textPrimary }]}>
                        Travel / Qasr Mode{travelState.enabled ? ' (Active)' : ''}
                      </Text>
                    </View>
                    <Ionicons
                      name={travelExpanded ? 'chevron-up' : 'chevron-down'}
                      size={18}
                      color={theme.textMuted}
                    />
                  </TouchableOpacity>
                  {travelExpanded ? (() => {
                    const home = travelState.homeCity;
                    const distKm = home
                      ? calculateHaversineDistanceKm(home.latitude, home.longitude, settings.latitude, settings.longitude)
                      : 0;
                    const qasrEligible = home ? isEligibleForQasrDistance(distKm, SAFAR_THRESHOLD_KM_HANAFI) : false;
                    return (
                      <View style={[s.astroBody, { borderTopColor: theme.borderColor }]}>
                        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                          <TouchableOpacity
                            style={[s.verifyBtn, { backgroundColor: theme.accent, borderColor: theme.accent }]}
                            onPress={() => {
                              const next: TravelModeState = {
                                enabled: true,
                                homeCity: {
                                  city: settings.city,
                                  state: settings.state,
                                  country: settings.country,
                                  latitude: settings.latitude,
                                  longitude: settings.longitude,
                                  altitude: settings.altitude,
                                  timeZone: activeTimeZone,
                                },
                                startedAt: Date.now(),
                              };
                              setTravelState(next);
                              void saveTravelModeState(next);
                              showToast({ type: 'success', message: `Home city saved: ${settings.city}` });
                            }}
                            accessibilityRole="button"
                            accessibilityLabel="Save current city as Home for Travel and Qasr calculations"
                          >
                            <Ionicons name="home-outline" size={14} color={theme.btnText} />
                            <Text style={[s.verifyBtnTxt, { color: theme.btnText }]}>
                              {home ? 'Update Home City' : 'Set Current as Home'}
                            </Text>
                          </TouchableOpacity>
                          {home ? (
                            <TouchableOpacity
                              style={[s.verifyBtn, { backgroundColor: theme.pillBg, borderColor: theme.borderColor }]}
                              onPress={() => {
                                const restored: PrayerSettings = {
                                  ...settings,
                                  locationMode: 'search',
                                  city: home.city,
                                  state: home.state,
                                  country: home.country,
                                  latitude: home.latitude,
                                  longitude: home.longitude,
                                  altitude: home.altitude ?? 0,
                                  timeZone: home.timeZone,
                                };
                                void savePrayerSettings(restored);
                                const cleared: TravelModeState = { ...travelState, enabled: false };
                                setTravelState(cleared);
                                void saveTravelModeState(cleared);
                                showToast({ type: 'success', message: `Returned home to ${home.city}` });
                              }}
                              accessibilityRole="button"
                              accessibilityLabel={`Return home to ${home.city}`}
                            >
                              <Ionicons name="return-up-back-outline" size={14} color={accentText} />
                              <Text style={[s.verifyBtnTxt, { color: accentText }]}>Return to {home.city}</Text>
                            </TouchableOpacity>
                          ) : null}
                          <TouchableOpacity
                            style={[s.verifyBtn, { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }]}
                            onPress={() => router.push('/duas/travel' as any)}
                            accessibilityRole="button"
                            accessibilityLabel="Open Travel Duas"
                          >
                            <Ionicons name="book-outline" size={14} color={accentText} />
                            <Text style={[s.verifyBtnTxt, { color: accentText }]}>Travel Duas</Text>
                          </TouchableOpacity>
                        </View>
                        {home ? (
                          <Text style={[s.bodyMuted, { color: theme.textPrimary }]}>
                            Distance from <Text style={{ fontWeight: '800' }}>{home.city}</Text> to{' '}
                            <Text style={{ fontWeight: '800' }}>{settings.city}</Text>:{' '}
                            <Text style={{ fontWeight: '800', color: accentText }}>{distKm} km</Text>{' '}
                            {qasrEligible
                              ? `(≥ ${SAFAR_THRESHOLD_KM_HANAFI} km reference — Qasr conditions may apply)`
                              : `(< ${SAFAR_THRESHOLD_KM_HANAFI} km reference — resident prayer applies)`}
                          </Text>
                        ) : (
                          <Text style={[s.bodyMuted, { color: theme.textMuted }]}>
                            Save your home city first, then switch to any destination city to check distance and Qasr reference.
                          </Text>
                        )}
                        <View style={{ gap: 6 }}>
                          {QASR_PRAYER_GUIDANCE.map((row) => (
                            <View key={row.prayer} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, borderTopWidth: 1, borderTopColor: theme.borderColor }}>
                              <Text style={{ fontSize: 12.5, fontWeight: '700', color: theme.textPrimary }}>{row.prayer}</Text>
                              <Text style={{ fontSize: 12, color: row.travelFard < row.normalFard ? accentText : theme.textMuted, fontWeight: '700' }}>
                                {row.normalFard} → {row.travelFard} Fard
                              </Text>
                            </View>
                          ))}
                        </View>
                        <Text style={[s.astroFooter, { color: theme.textMuted }]}>
                          General reference (~78 km Hanafi / ~85 km majority). Stay duration and local rulings vary — consult a qualified scholar.
                        </Text>
                      </View>
                    );
                  })() : null}
                </View>
              </>
            )}

            {/* ══ WEEKLY / MONTHLY TIMETABLE TAB ═════════════════════════ */}
            {activeTab === 'monthly' && (
              <View
                style={[
                  s.scheduleCard,
                  {
                    backgroundColor: theme.cardBg,
                    borderColor: theme.borderColor,
                    padding: 12,
                  },
                ]}
              >
                <View style={s.rangeToggleRow}>
                  {([
                    { id: 'weekly' as const, label: 'Weekly (7 Days)' },
                    { id: 'monthly' as const, label: 'Monthly' },
                  ]).map((opt) => {
                    const sel = scheduleRange === opt.id;
                    return (
                      <TouchableOpacity
                        key={opt.id}
                        style={[
                          s.rangePill,
                          {
                            backgroundColor: sel ? theme.accent : theme.surfaceBg,
                            borderColor: sel ? theme.accent : theme.borderColor,
                          },
                        ]}
                        onPress={() => setScheduleRange(opt.id)}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: sel }}
                        accessibilityLabel={`${opt.label} timetable`}
                      >
                        <Text
                          style={[
                            s.rangePillTxt,
                            { color: sel ? theme.btnText : theme.textMuted },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
                  <Text style={[s.sectionHeading, { color: accentText, flex: 1 }]} numberOfLines={1}>
                    {scheduleRange === 'weekly'
                      ? `${settings.city} — 7-Day Prayer Timetable`
                      : `${new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })} — Monthly Timetable`}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                    <Ionicons name="swap-horizontal-outline" size={12} color={theme.textMuted} />
                    <Text style={{ fontSize: 10.5, fontWeight: '600', color: theme.textMuted }}>
                      Swipe for all
                    </Text>
                  </View>
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator>
                  <View>
                    <View style={[s.mRow, { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }]}>
                      {['Date', 'Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].map((h, i) => (
                        <Text
                          key={i}
                          style={[
                            s.mCell,
                            s.mHdr,
                            { color: accentText },
                            i === 0 && { width: 82, textAlign: 'left' },
                          ]}
                        >
                          {h}
                        </Text>
                      ))}
                    </View>
                    {(scheduleRange === 'weekly' ? weeklyRows : monthlyRows).map((row, idx) => {
                      const isToday = getLocalDateKey(row.date, activeTimeZone) === todayKey;
                      return (
                        <View
                          key={idx}
                          style={[
                            s.mRow,
                            { borderBottomColor: theme.borderColor },
                            isToday && {
                              backgroundColor: theme.activeBg,
                              borderColor: theme.accent,
                              borderWidth: 1,
                              borderRadius: 10,
                            },
                          ]}
                        >
                          <View style={{ width: 82 }}>
                            <Text
                              style={[
                                s.mDateTxt,
                                { color: isToday ? accentText : theme.textPrimary },
                              ]}
                            >
                              {row.dayName ? `${row.dayName}, ${row.dateStr}` : row.dateStr}
                            </Text>
                            {row.hijriDay > 0 ? (
                              <Text style={[s.mHijriTxt, { color: theme.textMuted }]}>
                                {row.hijriDay} AH
                              </Text>
                            ) : null}
                          </View>
                          {[row.fajr, row.sunrise, row.zuhr, row.asr, row.maghrib, row.isha].map(
                            (tVal, i) => (
                              <Text
                                key={i}
                                style={[
                                  s.mCell,
                                  s.mTimeTxt,
                                  { color: isToday ? theme.textPrimary : theme.textMuted },
                                ]}
                              >
                                {tVal}
                              </Text>
                            ),
                          )}
                        </View>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>
            )}

            {/* ══ MOON TAB ═══════════════════════════════════════════════ */}
            {activeTab === 'moon' && moonInfo && (
              <View style={s.stackGap}>
                <View
                  style={[
                    s.moonHero,
                    { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
                  ]}
                >
                  <Ionicons name="moon-outline" size={44} color={accentText} />
                  <Text style={[s.moonPhaseTitle, { color: theme.textPrimary }]}>
                    {moonInfo.phaseName}
                  </Text>
                  <Text style={[s.moonPhaseSub, { color: accentText }]}>
                    Lunar Day {moonInfo.phase} of 29 · {Math.round(moonInfo.illumination * 100)}% Illuminated
                  </Text>
                  <View style={[s.moonBarTrack, { backgroundColor: theme.borderColor }]}>
                    <View
                      style={[
                        s.moonBarFill,
                        {
                          width: `${Math.min(100, (moonInfo.phase / 29.5) * 100)}%`,
                          backgroundColor: theme.accent,
                        },
                      ]}
                    />
                  </View>
                </View>

                <View style={s.moonStatsGrid}>
                  {[
                    { num: moonInfo.phase, label: 'Lunar Day' },
                    { num: moonInfo.daysToFullMoon, label: 'Days to Full Moon' },
                    { num: moonInfo.daysToNewMoon, label: 'Days to New Moon' },
                    { num: `${Math.round(moonInfo.illumination * 100)}%`, label: 'Illumination' },
                  ].map((item) => (
                    <View
                      key={item.label}
                      style={[
                        s.moonStatTile,
                        { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
                      ]}
                    >
                      <Text style={[s.moonStatNum, { color: accentText }]}>{item.num}</Text>
                      <Text style={[s.moonStatLbl, { color: theme.textMuted }]}>{item.label}</Text>
                    </View>
                  ))}
                </View>

                <View
                  style={[
                    s.scheduleCard,
                    { backgroundColor: theme.cardBg, borderColor: theme.borderColor, padding: 14, gap: 8 },
                  ]}
                >
                  <Text style={[s.sectionHeading, { color: theme.textPrimary }]}>
                    Ayyam al-Bid (White Days)
                  </Text>
                  <Text style={[s.bodyMuted, { color: theme.textMuted }]}>
                    Fasting on the 13th, 14th, and 15th of each lunar month is Sunnah.
                  </Text>
                  {[13, 14, 15].map((d) => {
                    const isToday = moonInfo.phase === d;
                    return (
                      <View
                        key={d}
                        style={[
                          s.ayyamRow,
                          {
                            backgroundColor: isToday ? theme.accent : theme.surfaceBg,
                            borderColor: theme.borderColor,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            s.ayyamNum,
                            { color: isToday ? theme.btnText : accentText },
                          ]}
                        >
                          {d}
                        </Text>
                        <Text
                          style={[
                            s.ayyamLbl,
                            { color: isToday ? theme.btnText : theme.textPrimary },
                          ]}
                        >
                          {d}th Lunar Day{isToday ? ' (Today)' : ''}
                        </Text>
                      </View>
                    );
                  })}
                </View>

                <TouchableOpacity
                  onPress={() => router.push('/ramadan' as any)}
                  accessibilityRole="button"
                  accessibilityLabel="Open Ramadan and Fasting Hub"
                  style={[
                    s.scheduleCard,
                    {
                      backgroundColor: theme.cardBg,
                      borderColor: theme.accent,
                      padding: 14,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                    },
                  ]}
                >
                  <Ionicons name="moon" size={20} color={accentText} />
                  <View style={{ flex: 1 }}>
                    <Text style={[s.sectionHeading, { color: theme.textPrimary }]}>
                      Ramadan &amp; Fasting Hub
                    </Text>
                    <Text style={[s.bodyMuted, { color: theme.textMuted }]}>
                      Sehri/Iftar countdown, 30-day log, Taraweeh &amp; Qaza fasts
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={accentText} />
                </TouchableOpacity>
              </View>
            )}

            {/* ══ QAZA TAB ═══════════════════════════════════════════════ */}
            {activeTab === 'qaza' && (
              <View style={s.stackGap}>
                <View
                  style={[
                    s.qazaTotalCard,
                    { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
                  ]}
                >
                  <View
                    style={[
                      s.qazaCircle,
                      {
                        backgroundColor: theme.pillBg,
                        borderColor: qazaTotal === 0 ? okColor : theme.accent,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        s.qazaCircleNum,
                        { color: qazaTotal === 0 ? okColor : accentText },
                      ]}
                    >
                      {qazaTotal}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[s.qazaTotalLbl, { color: theme.textPrimary }]}>
                      Total Pending Qaza
                    </Text>
                    <Text style={[s.qazaEst, { color: theme.textMuted }]}>
                      {qazaTotal > 0 && qazaTarget > 0
                        ? `At ${qazaTarget}/day: ~${Math.ceil(qazaTotal / qazaTarget)} days remaining`
                        : 'All recorded Qaza prayers completed.'}
                    </Text>
                    <Text style={[s.qazaTodayMeta, { color: okColor }]}>
                      Completed today: {todayQazaCompleted}
                    </Text>
                  </View>
                </View>

                <View
                  style={[
                    s.targetRow,
                    { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
                  ]}
                >
                  <Text style={[s.targetLbl, { color: theme.textMuted }]}>Daily Target</Text>
                  {[1, 2, 3, 5].map((tg) => (
                    <TouchableOpacity
                      key={tg}
                      style={[
                        s.targetBtn,
                        {
                          backgroundColor: qazaTarget === tg ? theme.accent : theme.surfaceBg,
                          borderColor: theme.borderColor,
                        },
                      ]}
                      onPress={() => {
                        setQazaTarget(tg);
                        void saveQazaTarget(tg);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Set daily Qaza target to ${tg}`}
                      accessibilityState={{ selected: qazaTarget === tg }}
                    >
                      <Text
                        style={[
                          s.targetBtnTxt,
                          { color: qazaTarget === tg ? theme.btnText : theme.textPrimary },
                        ]}
                      >
                        {tg}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {([
                  { key: 'fajr' as const, label: 'Fajr' },
                  { key: 'zuhr' as const, label: 'Dhuhr' },
                  { key: 'asr' as const, label: 'Asr' },
                  { key: 'maghrib' as const, label: 'Maghrib' },
                  { key: 'isha' as const, label: 'Isha' },
                ]).map((item) => {
                  const count = qaza[item.key];
                  return (
                    <View
                      key={item.key}
                      style={[
                        s.qazaRow,
                        { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
                      ]}
                    >
                      <Text style={[s.qazaRowLbl, { color: theme.textPrimary }]}>{item.label}</Text>
                      <View style={s.qazaCounter}>
                        <TouchableOpacity
                          style={[
                            s.qazaBtn,
                            { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor },
                          ]}
                          onPress={() => void handleQazaChange(item.key, -1)}
                          accessibilityRole="button"
                          accessibilityLabel={`Decrement ${item.label} Qaza`}
                        >
                          <Ionicons name="remove" size={18} color={theme.textPrimary} />
                        </TouchableOpacity>
                        <Text style={[s.qazaCount, { color: accentText }]}>{count}</Text>
                        <TouchableOpacity
                          style={[
                            s.qazaBtn,
                            { backgroundColor: theme.accent, borderColor: theme.accent },
                          ]}
                          onPress={() => void handleQazaChange(item.key, 1)}
                          accessibilityRole="button"
                          accessibilityLabel={`Increment ${item.label} Qaza`}
                        >
                          <Ionicons name="add" size={18} color={theme.btnText} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Instant Shared City Picker Modal */}
      <CityPickerModal
        visible={cityPickerOpen}
        onClose={() => setCityPickerOpen(false)}
        activeCity={isDefaultFallback ? undefined : settings.city}
        themeId={theme.id}
        onCitySaved={(c, st) => {
          showToast({ type: 'success', message: `Prayer times updated for ${c}${st ? `, ${st}` : ''}` });
        }}
      />

      {/* Settings Modal (Alarms, Themes, Calculation Methods, Manual Coordinates) */}
      <Modal
        visible={settingsModal}
        animationType="slide"
        transparent
        onRequestClose={() => setSettingsModal(false)}
      >
        <View style={s.modalOverlay}>
          <View
            style={[
              s.modalBox,
              {
                backgroundColor: theme.cardBg,
                borderColor: theme.borderColor,
                paddingBottom: Math.max(insets.bottom, 16),
              },
            ]}
          >
            <View style={[s.modalHdr, { borderBottomColor: theme.borderColor }]}>
              <Text style={[s.modalTitle, { color: theme.textPrimary }]}>
                Prayer Settings &amp; Alerts
              </Text>
              <TouchableOpacity
                onPress={() => setSettingsModal(false)}
                accessibilityRole="button"
                accessibilityLabel="Close prayer times settings"
                style={[s.hBtn, { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }]}
              >
                <Ionicons name="close" size={20} color={theme.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              contentContainerStyle={{ gap: 14, padding: SPACING.lg }}
              showsVerticalScrollIndicator={false}
            >
              {/* Offline Prayer Alarms */}
              <View
                style={[
                  s.alarmCard,
                  { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor },
                ]}
              >
                <View style={s.alarmHdrRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[s.alarmTitle, { color: theme.textPrimary }]}>
                      Offline Prayer Alerts
                    </Text>
                    <Text style={[s.alarmSub, { color: theme.textMuted }]}>
                      Works without internet on your device
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[
                      s.alarmMasterBtn,
                      {
                        backgroundColor: alarmConfig.enabled ? theme.accent : theme.cardBg,
                        borderColor: alarmConfig.enabled ? theme.accent : theme.borderColor,
                      },
                    ]}
                    accessibilityRole="switch"
                    accessibilityLabel="Offline prayer alarms"
                    accessibilityState={{ checked: alarmConfig.enabled }}
                    onPress={() => void handleToggleAlarm('enabled')}
                  >
                    <Text
                      style={[
                        s.alarmMasterTxt,
                        { color: alarmConfig.enabled ? theme.btnText : theme.textMuted },
                      ]}
                    >
                      {alarmConfig.enabled ? 'ON' : 'OFF'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {alarmConfig.enabled ? (
                  <View style={{ marginTop: 12, gap: 8 }}>
                    <Text style={[s.settLabel, { color: accentText }]}>Reminder Timing</Text>
                    <View style={s.reminderRow}>
                      {[
                        { mins: 0, label: 'At Time' },
                        { mins: 10, label: '10m Before' },
                        { mins: 15, label: '15m Before' },
                      ].map((item) => {
                        const sel = (alarmConfig.reminderMinutesBefore || 0) === item.mins;
                        return (
                          <TouchableOpacity
                            key={item.mins}
                            accessibilityRole="radio"
                            accessibilityLabel={`Alarm timing: ${item.label}`}
                            accessibilityState={{ selected: sel }}
                            style={[
                              s.reminderPill,
                              {
                                backgroundColor: sel ? theme.activeBg : theme.cardBg,
                                borderColor: sel ? theme.accent : theme.borderColor,
                              },
                            ]}
                            onPress={() => void handleSetReminderMinutes(item.mins)}
                          >
                            <Text
                              style={[
                                s.reminderTxt,
                                { color: sel ? accentText : theme.textMuted },
                              ]}
                            >
                              {item.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    <View style={s.prayerTogglesGrid}>
                      {[
                        { key: 'fajr' as const, name: 'Fajr' },
                        { key: 'zuhr' as const, name: 'Dhuhr' },
                        { key: 'asr' as const, name: 'Asr' },
                        { key: 'maghrib' as const, name: 'Maghrib' },
                        { key: 'isha' as const, name: 'Isha' },
                        { key: 'tahajjud' as const, name: 'Tahajjud' },
                      ].map((p) => {
                        const active = alarmConfig[p.key] !== false;
                        return (
                          <TouchableOpacity
                            key={p.key}
                            accessibilityRole="checkbox"
                            accessibilityLabel={`${p.name} alert`}
                            accessibilityState={{ checked: active }}
                            style={[
                              s.prayerToggleChip,
                              {
                                backgroundColor: active ? theme.activeBg : theme.cardBg,
                                borderColor: active ? theme.accent : theme.borderColor,
                              },
                            ]}
                            onPress={() => void handleToggleAlarm(p.key)}
                          >
                            <Ionicons
                              name={active ? 'notifications' : 'notifications-off-outline'}
                              size={13}
                              color={active ? accentText : theme.textMuted}
                            />
                            <Text
                              style={[
                                s.prayerToggleTxt,
                                { color: active ? theme.textPrimary : theme.textMuted },
                              ]}
                            >
                              {p.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                ) : null}
              </View>

              {/* 10 Official Themes Gallery */}
              <Text style={[s.settLabel, { color: accentText }]}>Official Theme Gallery (10)</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.themeScroll}
              >
                {(Object.keys(PRAYER_HERO_THEMES) as PrayerHeroThemeId[]).map((tid) => {
                  const cfg = PRAYER_HERO_THEMES[tid];
                  const active = theme.id === tid;
                  return (
                    <TouchableOpacity
                      key={tid}
                      accessibilityRole="radio"
                      accessibilityLabel={`Select ${cfg.label} theme`}
                      accessibilityState={{ selected: active }}
                      onPress={() => handleSelectTheme(tid)}
                      style={[
                        s.themeChip,
                        {
                          backgroundColor: active ? theme.activeBg : theme.surfaceBg,
                          borderColor: active ? theme.accent : theme.borderColor,
                        },
                      ]}
                    >
                      <View
                        style={[
                          s.themeSwatch,
                          { backgroundColor: cfg.cardBg, borderColor: cfg.accent },
                        ]}
                      >
                        {active ? (
                          <Ionicons
                            name="checkmark"
                            size={11}
                            color={cfg.isLight ? cfg.accent : cfg.accentSoft}
                          />
                        ) : null}
                      </View>
                      <Text style={[s.themeChipTxt, { color: theme.textPrimary }]}>
                        {cfg.shortLabel}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Calculation Method */}
              <Text style={[s.settLabel, { color: accentText }]}>Calculation Method</Text>
              {(
                [
                  'auto',
                  'muslimWorldLeague',
                  'egyptian',
                  'karachi',
                  'ummAlQura',
                  'northAmerica',
                ] as const
              ).map((key) => {
                const label =
                  key === 'auto'
                    ? 'Auto (Location Based)'
                    : PRAYER_METHODS[key]?.method || key;
                const sel = methodOverride === key;
                return (
                  <TouchableOpacity
                    key={key}
                    accessibilityRole="radio"
                    accessibilityLabel={`Calculation method ${label}`}
                    accessibilityState={{ selected: sel }}
                    style={[
                      s.settItem,
                      {
                        backgroundColor: sel ? theme.activeBg : theme.surfaceBg,
                        borderColor: sel ? theme.accent : theme.borderColor,
                      },
                    ]}
                    onPress={() => void handleApplyCalc(key)}
                  >
                    <Text
                      style={[
                        s.settItemTxt,
                        { color: sel ? accentText : theme.textPrimary },
                      ]}
                    >
                      {label}
                    </Text>
                    {sel ? <Ionicons name="checkmark-circle" size={18} color={accentText} /> : null}
                  </TouchableOpacity>
                );
              })}

              {/* Asr Method */}
              <Text style={[s.settLabel, { color: accentText }]}>Asr Juristic Method</Text>
              {[
                { val: 2 as const, label: 'Hanafi (Double Shadow)' },
                { val: 1 as const, label: "Shafi'i / Majority (Single Shadow)" },
              ].map((opt) => {
                const sel = asrFactor === opt.val;
                return (
                  <TouchableOpacity
                    key={opt.val}
                    accessibilityRole="radio"
                    accessibilityLabel={`Asr method ${opt.label}`}
                    accessibilityState={{ selected: sel }}
                    style={[
                      s.settItem,
                      {
                        backgroundColor: sel ? theme.activeBg : theme.surfaceBg,
                        borderColor: sel ? theme.accent : theme.borderColor,
                      },
                    ]}
                    onPress={() => void handleApplyCalc(undefined, undefined, opt.val)}
                  >
                    <Text
                      style={[
                        s.settItemTxt,
                        { color: sel ? accentText : theme.textPrimary },
                      ]}
                    >
                      {opt.label}
                    </Text>
                    {sel ? <Ionicons name="checkmark-circle" size={18} color={accentText} /> : null}
                  </TouchableOpacity>
                );
              })}

              {/* Isha Twilight Angle */}
              <Text style={[s.settLabel, { color: accentText }]}>Isha Twilight Angle</Text>
              {[
                { val: 'abyad' as const, label: 'Shafaq Abyad (18°) — Hanafi' },
                { val: 'ahmar' as const, label: 'Shafaq Ahmar (15°) — Majority' },
              ].map((opt) => {
                const sel = shafaqType === opt.val;
                return (
                  <TouchableOpacity
                    key={opt.val}
                    accessibilityRole="radio"
                    accessibilityLabel={`Isha twilight angle ${opt.label}`}
                    accessibilityState={{ selected: sel }}
                    style={[
                      s.settItem,
                      {
                        backgroundColor: sel ? theme.activeBg : theme.surfaceBg,
                        borderColor: sel ? theme.accent : theme.borderColor,
                      },
                    ]}
                    onPress={() => void handleApplyCalc(undefined, opt.val)}
                  >
                    <Text
                      style={[
                        s.settItemTxt,
                        { color: sel ? accentText : theme.textPrimary },
                      ]}
                    >
                      {opt.label}
                    </Text>
                    {sel ? <Ionicons name="checkmark-circle" size={18} color={accentText} /> : null}
                  </TouchableOpacity>
                );
              })}

              {/* High-Latitude Calculation Rule */}
              <Text style={[s.settLabel, { color: accentText }]}>High-Latitude Rule</Text>
              <Text style={[s.bodyMuted, { color: theme.textMuted, marginTop: -8 }]}>
                Used automatically when latitude exceeds ~48° and twilight does not complete.
              </Text>
              {([
                { val: 'middleOfNight' as const, label: 'Middle of the Night (Default)' },
                { val: 'oneSeventh' as const, label: 'One-Seventh of the Night' },
                { val: 'angleBased' as const, label: 'Angle-Based (Angle / 60)' },
                { val: 'none' as const, label: 'None (Standard Astronomical Only)' },
              ]).map((opt) => {
                const sel = (settings.highLatitudeRule || 'middleOfNight') === opt.val;
                return (
                  <TouchableOpacity
                    key={opt.val}
                    accessibilityRole="radio"
                    accessibilityLabel={`High latitude rule ${opt.label}`}
                    accessibilityState={{ selected: sel }}
                    style={[
                      s.settItem,
                      {
                        backgroundColor: sel ? theme.activeBg : theme.surfaceBg,
                        borderColor: sel ? theme.accent : theme.borderColor,
                      },
                    ]}
                    onPress={() => void handleSetHighLatRule(opt.val)}
                  >
                    <Text
                      style={[
                        s.settItemTxt,
                        { color: sel ? accentText : theme.textPrimary },
                      ]}
                    >
                      {opt.label}
                    </Text>
                    {sel ? <Ionicons name="checkmark-circle" size={18} color={accentText} /> : null}
                  </TouchableOpacity>
                );
              })}

              {/* Manual Prayer Time Adjustments (-30 to +30 min) */}
              <View style={s.adjHeaderRow}>
                <Text style={[s.settLabel, { color: accentText }]}>Manual Adjustments (min)</Text>
                <TouchableOpacity
                  onPress={() => void handleResetAdjustments()}
                  accessibilityRole="button"
                  accessibilityLabel="Reset manual prayer time adjustments to zero"
                >
                  <Text style={[s.adjResetTxt, { color: accentText }]}>Reset</Text>
                </TouchableOpacity>
              </View>
              <View style={[s.alarmCard, { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor, gap: 8 }]}>
                {([
                  { key: 'fajr' as const, label: 'Fajr' },
                  { key: 'sunrise' as const, label: 'Sunrise' },
                  { key: 'zuhr' as const, label: 'Dhuhr' },
                  { key: 'asr' as const, label: 'Asr' },
                  { key: 'maghrib' as const, label: 'Maghrib' },
                  { key: 'isha' as const, label: 'Isha' },
                ]).map((item) => {
                  const val = settings.adjustments?.[item.key] || 0;
                  return (
                    <View key={item.key} style={s.adjRow}>
                      <Text style={[s.adjLbl, { color: theme.textPrimary }]}>{item.label}</Text>
                      <View style={s.adjControls}>
                        <TouchableOpacity
                          style={[s.adjBtn, { borderColor: theme.borderColor, backgroundColor: theme.cardBg }]}
                          onPress={() => void handleAdjustPrayerMinutes(item.key, -1)}
                          accessibilityRole="button"
                          accessibilityLabel={`Subtract 1 minute from ${item.label}`}
                        >
                          <Ionicons name="remove" size={15} color={theme.textPrimary} />
                        </TouchableOpacity>
                        <Text style={[s.adjVal, { color: val === 0 ? theme.textMuted : accentText }]}>
                          {val > 0 ? `+${val}` : val}m
                        </Text>
                        <TouchableOpacity
                          style={[s.adjBtn, { borderColor: theme.borderColor, backgroundColor: theme.cardBg }]}
                          onPress={() => void handleAdjustPrayerMinutes(item.key, 1)}
                          accessibilityRole="button"
                          accessibilityLabel={`Add 1 minute to ${item.label}`}
                        >
                          <Ionicons name="add" size={15} color={theme.textPrimary} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </View>

              {/* Jamaat / Iqamah Timings */}
              <View style={[s.alarmCard, { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }]}>
                <View style={s.alarmHdrRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[s.alarmTitle, { color: theme.textPrimary }]}>
                      Jamaat / Iqamah Timings
                    </Text>
                    <Text style={[s.alarmSub, { color: theme.textMuted }]}>
                      Show local masjid congregation offset or fixed Jumu&apos;ah time
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[
                      s.alarmMasterBtn,
                      {
                        backgroundColor: settings.jamaatConfig?.enabled ? theme.accent : theme.cardBg,
                        borderColor: settings.jamaatConfig?.enabled ? theme.accent : theme.borderColor,
                      },
                    ]}
                    accessibilityRole="switch"
                    accessibilityLabel="Show Jamaat timings"
                    accessibilityState={{ checked: Boolean(settings.jamaatConfig?.enabled) }}
                    onPress={() => {
                      const base = settings.jamaatConfig || DEFAULT_JAMAAT_CONFIG;
                      void handleUpdateJamaat({ ...base, enabled: !base.enabled });
                    }}
                  >
                    <Text
                      style={[
                        s.alarmMasterTxt,
                        { color: settings.jamaatConfig?.enabled ? theme.btnText : theme.textMuted },
                      ]}
                    >
                      {settings.jamaatConfig?.enabled ? 'ON' : 'OFF'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {settings.jamaatConfig?.enabled ? (
                  <View style={{ marginTop: 12, gap: 8 }}>
                    {([
                      { key: 'fajr' as const, label: 'Fajr' },
                      { key: 'zuhr' as const, label: 'Dhuhr' },
                      { key: 'asr' as const, label: 'Asr' },
                      { key: 'maghrib' as const, label: 'Maghrib' },
                      { key: 'isha' as const, label: 'Isha' },
                    ]).map((item) => {
                      const base = settings.jamaatConfig || DEFAULT_JAMAAT_CONFIG;
                      const off = base[item.key]?.offsetMinutes ?? 15;
                      return (
                        <View key={item.key} style={s.adjRow}>
                          <Text style={[s.adjLbl, { color: theme.textPrimary }]}>{item.label}</Text>
                          <View style={s.adjControls}>
                            <TouchableOpacity
                              style={[s.adjBtn, { borderColor: theme.borderColor, backgroundColor: theme.cardBg }]}
                              onPress={() =>
                                void handleUpdateJamaat({
                                  ...base,
                                  [item.key]: { mode: 'offset', offsetMinutes: Math.max(0, off - 5) },
                                })
                              }
                              accessibilityRole="button"
                              accessibilityLabel={`Decrease ${item.label} Jamaat offset`}
                            >
                              <Ionicons name="remove" size={15} color={theme.textPrimary} />
                            </TouchableOpacity>
                            <Text style={[s.adjVal, { color: accentText }]}>+{off}m</Text>
                            <TouchableOpacity
                              style={[s.adjBtn, { borderColor: theme.borderColor, backgroundColor: theme.cardBg }]}
                              onPress={() =>
                                void handleUpdateJamaat({
                                  ...base,
                                  [item.key]: { mode: 'offset', offsetMinutes: Math.min(180, off + 5) },
                                })
                              }
                              accessibilityRole="button"
                              accessibilityLabel={`Increase ${item.label} Jamaat offset`}
                            >
                              <Ionicons name="add" size={15} color={theme.textPrimary} />
                            </TouchableOpacity>
                          </View>
                        </View>
                      );
                    })}
                    <View style={s.adjRow}>
                      <Text style={[s.adjLbl, { color: theme.textPrimary }]}>Jumu&apos;ah (HH:MM)</Text>
                      <TextInput
                        style={[
                          s.jumuahInput,
                          {
                            color: theme.textPrimary,
                            borderColor: theme.borderColor,
                            backgroundColor: theme.cardBg,
                          },
                        ]}
                        placeholder="13:30"
                        placeholderTextColor={theme.textMuted}
                        value={settings.jamaatConfig?.jumuahFixedTime || ''}
                        onChangeText={(txt) => {
                          const base = settings.jamaatConfig || DEFAULT_JAMAAT_CONFIG;
                          void handleUpdateJamaat({ ...base, jumuahFixedTime: txt });
                        }}
                        keyboardType="numbers-and-punctuation"
                        maxLength={5}
                        accessibilityLabel="Friday Jumuah fixed time in 24-hour HH:MM format"
                      />
                    </View>
                  </View>
                ) : null}
              </View>

              {/* Manual / Advanced Location Override */}
              <Text style={[s.settLabel, { color: accentText }]}>Advanced Location</Text>
              <View style={[s.locTabRow, { backgroundColor: theme.surfaceBg }]}>
                {(['auto', 'search', 'manual'] as const).map((mode) => (
                  <TouchableOpacity
                    key={mode}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: locationTab === mode }}
                    style={[s.locTab, locationTab === mode && { backgroundColor: theme.accent }]}
                    onPress={() => setLocationTab(mode)}
                  >
                    <Text
                      style={[
                        s.locTabTxt,
                        { color: locationTab === mode ? theme.btnText : theme.textMuted },
                      ]}
                    >
                      {mode === 'auto' ? 'GPS' : mode === 'search' ? 'Search' : 'Manual'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {locationTab === 'auto' ? (
                <TouchableOpacity
                  style={[s.settBtn, { backgroundColor: theme.accent }]}
                  accessibilityRole="button"
                  accessibilityLabel="Detect location via GPS"
                  onPress={() => {
                    void handleAutoDetect();
                    setSettingsModal(false);
                  }}
                >
                  <Ionicons name="location-outline" size={18} color={theme.btnText} />
                  <Text style={[s.settBtnTxt, { color: theme.btnText }]}>Locate via GPS</Text>
                </TouchableOpacity>
              ) : null}
              {locationTab === 'search' ? (
                <>
                  <TextInput
                    style={[
                      s.textInput,
                      {
                        color: theme.textPrimary,
                        borderColor: theme.borderColor,
                        backgroundColor: theme.surfaceBg,
                      },
                    ]}
                    placeholder="City Name (e.g. Kalyan, Mumbai, London)"
                    placeholderTextColor={theme.textMuted}
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                  />
                  <TouchableOpacity
                    style={[s.settBtn, { backgroundColor: theme.accent }]}
                    accessibilityRole="button"
                    accessibilityLabel="Search city"
                    onPress={() => void handleSearch()}
                    disabled={searching}
                  >
                    {searching ? (
                      <ActivityIndicator size="small" color={theme.btnText} />
                    ) : (
                      <>
                        <Ionicons name="search" size={18} color={theme.btnText} />
                        <Text style={[s.settBtnTxt, { color: theme.btnText }]}>Search City</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </>
              ) : null}
              {locationTab === 'manual' ? (
                <>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[s.fieldLbl, { color: theme.textMuted }]}>Latitude</Text>
                      <TextInput
                        style={[
                          s.textInput,
                          {
                            color: theme.textPrimary,
                            borderColor: theme.borderColor,
                            backgroundColor: theme.surfaceBg,
                          },
                        ]}
                        keyboardType="numeric"
                        placeholder="19.24"
                        placeholderTextColor={theme.textMuted}
                        value={manualLat}
                        onChangeText={setManualLat}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[s.fieldLbl, { color: theme.textMuted }]}>Longitude</Text>
                      <TextInput
                        style={[
                          s.textInput,
                          {
                            color: theme.textPrimary,
                            borderColor: theme.borderColor,
                            backgroundColor: theme.surfaceBg,
                          },
                        ]}
                        keyboardType="numeric"
                        placeholder="73.13"
                        placeholderTextColor={theme.textMuted}
                        value={manualLng}
                        onChangeText={setManualLng}
                      />
                    </View>
                  </View>
                  <Text style={[s.fieldLbl, { color: theme.textMuted }]}>Altitude (meters)</Text>
                  <TextInput
                    style={[
                      s.textInput,
                      {
                        color: theme.textPrimary,
                        borderColor: theme.borderColor,
                        backgroundColor: theme.surfaceBg,
                      },
                    ]}
                    keyboardType="numeric"
                    placeholder="0"
                    placeholderTextColor={theme.textMuted}
                    value={manualAlt}
                    onChangeText={setManualAlt}
                  />
                  <TouchableOpacity
                    style={[s.settBtn, { backgroundColor: theme.accent }]}
                    accessibilityRole="button"
                    accessibilityLabel="Save manual location coordinates"
                    onPress={() => void handleManualSave()}
                  >
                    <Ionicons name="checkmark" size={18} color={theme.btnText} />
                    <Text style={[s.settBtnTxt, { color: theme.btnText }]}>Save Coordinates</Text>
                  </TouchableOpacity>
                </>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  topBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 10,
    gap: 8,
  },
  hBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hCenter: { flex: 1, minWidth: 0 },
  hTitle: { fontSize: 17, fontWeight: '800', letterSpacing: -0.2 },
  hSub: { fontSize: 11.5, fontWeight: '600', marginTop: 1 },

  cityBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 10,
    gap: 8,
  },
  citySelectorPill: {
    flex: 1,
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  citySelectorText: { flex: 1, fontSize: 13.5, fontWeight: '700' },
  gpsMiniBtn: {
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  gpsMiniText: { fontSize: 12.5, fontWeight: '700' },

  themeBar: {
    marginHorizontal: 16,
    marginBottom: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 8,
  },
  themeScroll: { paddingHorizontal: 10, gap: 8, alignItems: 'center' },
  themeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    minHeight: 40,
    borderRadius: 999,
    borderWidth: 1,
  },
  themeSwatch: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeChipTxt: { fontSize: 11.5, fontWeight: '700' },

  tabBar: {
    flexDirection: 'row',
    marginHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  tab: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    gap: 4,
  },
  tabTxt: { fontSize: 12, fontWeight: '600' },

  scroll: { paddingHorizontal: 16, paddingTop: 12, gap: 12 },
  stackGap: { gap: 12 },
  loadBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 12 },
  loadTxt: { fontSize: 14, fontWeight: '600' },
  retryBtn: { minHeight: 44, paddingHorizontal: 20, borderRadius: 12, justifyContent: 'center' },
  retryTxt: { fontWeight: '800', fontSize: 14 },

  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  noticeBannerText: { flex: 1, fontSize: 12, fontWeight: '600', lineHeight: 17 },

  heroCard: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  heroInner: { padding: 16, gap: 12 },
  heroDateBlock: { alignItems: 'center', gap: 2 },
  hijri: { fontSize: 20, fontWeight: '900', letterSpacing: 0.2 },
  gregorian: { fontSize: 12, fontWeight: '500', textAlign: 'center' },
  hairline: { height: 1, width: '100%' },

  nextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  nextEyebrow: { fontSize: 10.5, fontWeight: '800', letterSpacing: 1.1 },
  nextTitleLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 2, flexWrap: 'wrap' },
  nextName: { fontSize: 26, fontWeight: '900', letterSpacing: -0.4 },
  nextTime: { fontSize: 17, fontWeight: '800', fontVariant: ['tabular-nums'] },
  prevLabel: { fontSize: 11.5, marginTop: 3 },
  nextRightCol: { alignItems: 'flex-end', gap: 6 },
  cdPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  cdTxt: { fontSize: 13.5, fontWeight: '800', fontVariant: ['tabular-nums'] },
  alarmPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    minHeight: 32,
    borderRadius: 999,
    borderWidth: 1,
  },
  alarmPillTxt: { fontSize: 11.5, fontWeight: '700' },

  makruhInlineAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  makruhDot: { width: 10, height: 10, borderRadius: 5 },
  makruhAlertTitle: { fontSize: 14, fontWeight: '800' },
  makruhAlertSub: { fontSize: 12, marginTop: 2 },

  solarWrap: { gap: 10, marginTop: 2 },
  solarTrack: { height: 4, borderRadius: 2, position: 'relative', justifyContent: 'center' },
  solarFill: { height: 4, borderRadius: 2 },
  solarDot: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    marginLeft: -11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  solarLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  solarMarker: { alignItems: 'center', gap: 2 },
  solarMrkLbl: { fontSize: 10.5, fontWeight: '600' },
  solarMrkTime: { fontSize: 10.5, fontWeight: '700', fontVariant: ['tabular-nums'] },

  summaryStrip: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, paddingTop: 10 },
  summaryItem: { flex: 1, alignItems: 'center', gap: 2 },
  summaryLbl: { fontSize: 10, fontWeight: '700', letterSpacing: 0.7 },
  summaryVal: { fontSize: 12.5, fontWeight: '800', fontVariant: ['tabular-nums'] },
  summaryDiv: { width: 1, height: 24 },

  scheduleCard: { borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  scheduleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  sectionHeading: { fontSize: 14, fontWeight: '800' },
  sectionMeta: { fontSize: 12, fontWeight: '600' },

  pRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 13,
    gap: 12,
  },
  pDot: { width: 7, height: 7, borderRadius: 3.5 },
  pCenter: { flex: 1, gap: 4 },
  pNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  pName: { fontSize: 15 },
  pKindText: { fontSize: 11, fontWeight: '600' },
  nextBadge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  nextBadgeTxt: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.4 },
  pMakruhNote: { fontSize: 11, fontWeight: '500' },
  winBarTrack: { height: 3, borderRadius: 1.5, overflow: 'hidden' },
  winBarFill: { height: '100%', borderRadius: 1.5 },
  pTime: { fontSize: 14.5, fontVariant: ['tabular-nums'] },
  pJamaatMeta: { fontSize: 10.5, fontWeight: '700', fontVariant: ['tabular-nums'], marginTop: 2 },
  rangeToggleRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  rangePill: { flex: 1, minHeight: 38, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  rangePillTxt: { fontSize: 12.5, fontWeight: '700' },
  adjHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  adjResetTxt: { fontSize: 12, fontWeight: '700' },
  adjRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  adjLbl: { fontSize: 13, fontWeight: '700' },
  adjControls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  adjBtn: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  adjVal: { minWidth: 42, textAlign: 'center', fontSize: 12.5, fontWeight: '800', fontVariant: ['tabular-nums'] },
  jumuahInput: { width: 84, height: 36, borderRadius: 10, borderWidth: 1, textAlign: 'center', fontSize: 13, fontWeight: '700' },

  makruhCard: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 6 },
  makruhCardHdr: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 2 },
  makruhCardTitle: { fontSize: 13, fontWeight: '800' },
  makruhRow: { flexDirection: 'row', alignItems: 'center', paddingTop: 8, gap: 8 },
  makruhRowLabel: { fontSize: 12.5, fontWeight: '700' },
  makruhRowTime: { fontSize: 11.5, fontVariant: ['tabular-nums'], marginTop: 1 },
  durText: { fontSize: 11.5, fontWeight: '800', fontVariant: ['tabular-nums'] },

  astroCard: { borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  astroToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48,
  },
  astroHdrLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  astroTitle: { fontSize: 13.5, fontWeight: '700' },
  astroBody: { borderTopWidth: 1, padding: 14, gap: 12 },
  astroGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  astroTile: { width: '48%', borderRadius: 12, borderWidth: 1, padding: 10, gap: 2 },
  astroTileLbl: { fontSize: 10.5, fontWeight: '600' },
  astroTileVal: { fontSize: 12.5, fontWeight: '800', fontVariant: ['tabular-nums'] },
  verifyRow: { gap: 8 },
  astroFooter: { fontSize: 11, lineHeight: 16 },
  verifyBtn: {
    alignSelf: 'flex-start',
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  verifyBtnTxt: { fontSize: 12, fontWeight: '700' },

  mRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
  },
  mCell: { width: 56, textAlign: 'center' },
  mHdr: { fontSize: 11, fontWeight: '800' },
  mDateTxt: { fontSize: 11.5, fontWeight: '700' },
  mHijriTxt: { fontSize: 10 },
  mTimeTxt: { fontSize: 10.5, fontVariant: ['tabular-nums'] },

  moonHero: { borderRadius: 20, borderWidth: 1, padding: 22, alignItems: 'center', gap: 8 },
  moonPhaseTitle: { fontSize: 20, fontWeight: '900' },
  moonPhaseSub: { fontSize: 12.5, fontWeight: '600' },
  moonBarTrack: { width: '88%', height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 4 },
  moonBarFill: { height: '100%', borderRadius: 3 },
  moonStatsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  moonStatTile: { flex: 1, minWidth: '45%', borderRadius: 16, borderWidth: 1, padding: 14, alignItems: 'center', gap: 4 },
  moonStatNum: { fontSize: 24, fontWeight: '900', fontVariant: ['tabular-nums'] },
  moonStatLbl: { fontSize: 11.5, fontWeight: '600' },
  bodyMuted: { fontSize: 12.5, lineHeight: 18 },
  ayyamRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  ayyamNum: { fontSize: 16, fontWeight: '900', minWidth: 26 },
  ayyamLbl: { fontSize: 13, fontWeight: '700' },

  qazaTotalCard: { borderRadius: 18, borderWidth: 1, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 },
  qazaCircle: { width: 60, height: 60, borderRadius: 30, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  qazaCircleNum: { fontSize: 24, fontWeight: '900', fontVariant: ['tabular-nums'] },
  qazaTotalLbl: { fontSize: 15, fontWeight: '800' },
  qazaEst: { fontSize: 12, marginTop: 3 },
  qazaTodayMeta: { fontSize: 12, fontWeight: '700', marginTop: 4 },
  targetRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, borderWidth: 1, padding: 12 },
  targetLbl: { flex: 1, fontSize: 13, fontWeight: '700' },
  targetBtn: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  targetBtnTxt: { fontSize: 14, fontWeight: '800' },
  qazaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 16, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 12 },
  qazaRowLbl: { fontSize: 15, fontWeight: '700' },
  qazaCounter: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  qazaBtn: { width: 42, height: 42, borderRadius: 21, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  qazaCount: { fontSize: 20, fontWeight: '900', minWidth: 32, textAlign: 'center', fontVariant: ['tabular-nums'] },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(2,12,9,0.65)', justifyContent: 'flex-end' },
  modalBox: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, paddingTop: 14, maxHeight: '88%' },
  modalHdr: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: SPACING.lg, paddingBottom: 12, borderBottomWidth: 1 },
  modalTitle: { fontSize: 16.5, fontWeight: '800' },
  alarmCard: { borderRadius: 16, borderWidth: 1, padding: 14 },
  alarmHdrRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  alarmTitle: { fontSize: 14.5, fontWeight: '800' },
  alarmSub: { fontSize: 12, marginTop: 2 },
  alarmMasterBtn: { minHeight: 36, minWidth: 56, borderRadius: 999, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  alarmMasterTxt: { fontSize: 12, fontWeight: '800' },
  reminderRow: { flexDirection: 'row', gap: 8 },
  reminderPill: { flex: 1, minHeight: 38, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  reminderTxt: { fontSize: 12, fontWeight: '700' },
  prayerTogglesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  prayerToggleChip: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1 },
  prayerToggleTxt: { fontSize: 12, fontWeight: '700' },
  settLabel: { fontSize: 11.5, fontWeight: '800', letterSpacing: 0.7, textTransform: 'uppercase' },
  settItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 13, borderRadius: 12, borderWidth: 1 },
  settItemTxt: { fontSize: 13.5, fontWeight: '600', flex: 1 },
  locTabRow: { flexDirection: 'row', borderRadius: 12, padding: 4, gap: 4 },
  locTab: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  locTabTxt: { fontSize: 12.5, fontWeight: '700' },
  textInput: { height: 48, borderRadius: 12, borderWidth: 1, paddingHorizontal: SPACING.md, fontSize: 14 },
  fieldLbl: { fontSize: 11.5, fontWeight: '600', marginBottom: 4 },
  settBtn: { height: 48, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  settBtnTxt: { fontSize: 14, fontWeight: '800' },
});
