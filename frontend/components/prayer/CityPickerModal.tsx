import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  PRAYER_HERO_THEMES,
  buildPresetCitySettings,
  filterPresetPrayerCities,
  loadPrayerSettings,
  savePrayerSettings,
  type PrayerHeroThemeConfig,
  type PrayerHeroThemeId,
  type PresetPrayerCity,
} from '@/lib/prayerStorage';
import { withTimeout } from '@/lib/errors';
import { SegmentedControl } from '@/components/ui/SegmentedControl';

export interface CityPickerModalProps {
  visible: boolean;
  onClose: () => void;
  activeCity?: string;
  themeId?: PrayerHeroThemeId;
  onCitySaved?: (city: string, state: string, country: string) => void;
}

/**
 * Shared instant City Picker opened directly from Home, Deen Hub, and Prayer Schedule.
 * Provides 1-tap GPS auto-detect, instant offline Indian & global preset cities,
 * and live worldwide geocoding search — eliminating deep Settings confusion.
 */
export const CityPickerModal: React.FC<CityPickerModalProps> = ({
  visible,
  onClose,
  activeCity,
  themeId = 'emerald',
  onCitySaved,
}) => {
  const insets = useSafeAreaInsets();
  const theme: PrayerHeroThemeConfig = PRAYER_HERO_THEMES[themeId] || PRAYER_HERO_THEMES.emerald;
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState<'all' | 'india' | 'global'>('all');
  const [busyAction, setBusyAction] = useState<'gps' | 'search' | string | null>(null);

  const filteredCities = useMemo(
    () => filterPresetPrayerCities(query, region),
    [query, region],
  );

  const handleSelectPreset = async (preset: PresetPrayerCity) => {
    if (busyAction) return;
    setBusyAction(preset.id);
    try {
      const current = await loadPrayerSettings();
      const next = buildPresetCitySettings(current, preset);
      await savePrayerSettings(next);
      onCitySaved?.(preset.city, preset.state, preset.country);
      setQuery('');
      onClose();
    } catch {
      Alert.alert('Unable to Save City', 'Please try selecting your city again.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUseGps = async () => {
    if (busyAction) return;
    setBusyAction('gps');
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Location Permission Denied',
          'You can choose your city instantly from the list below without GPS.',
        );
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
        const rev = await withTimeout(
          Location.reverseGeocodeAsync({ latitude, longitude }),
          8000,
          'Reverse geocoding timed out.',
        );
        if (rev?.length) {
          city = rev[0].city || rev[0].district || rev[0].subregion || 'Current Location';
          state = rev[0].region || '';
          country = rev[0].country || '';
        }
      } catch {
        // Coordinates remain valid even if reverse-geocoding is offline.
      }
      const current = await loadPrayerSettings();
      await savePrayerSettings({
        ...current,
        locationMode: 'auto',
        latitude,
        longitude,
        altitude: altitude || 0,
        city,
        state,
        country,
      });
      onCitySaved?.(city, state, country);
      setQuery('');
      onClose();
    } catch {
      Alert.alert(
        'GPS Unavailable',
        'Could not detect location right now. Please select your city from the list below.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleWorldwideSearch = async () => {
    const clean = query.trim();
    if (!clean || busyAction) return;
    setBusyAction('search');
    try {
      const res = await withTimeout(
        Location.geocodeAsync(clean),
        10000,
        'City lookup timed out.',
      );
      if (!res?.length) {
        Alert.alert('City Not Found', 'Try a nearby major city name or choose from the list.');
        return;
      }
      const { latitude, longitude, altitude } = res[0];
      let city = clean;
      let state = '';
      let country = '';
      try {
        const rev = await withTimeout(
          Location.reverseGeocodeAsync({ latitude, longitude }),
          8000,
          'Reverse geocoding timed out.',
        );
        if (rev?.length) {
          city = rev[0].city || rev[0].district || clean;
          state = rev[0].region || '';
          country = rev[0].country || '';
        }
      } catch {
        // Fallback to entered query label
      }
      const current = await loadPrayerSettings();
      await savePrayerSettings({
        ...current,
        locationMode: 'search',
        latitude,
        longitude,
        altitude: altitude || 0,
        city,
        state,
        country,
      });
      onCitySaved?.(city, state, country);
      setQuery('');
      onClose();
    } catch {
      Alert.alert('Search Unavailable', 'Check your internet connection or pick a preset city below.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View
          testID="city-picker-modal"
          style={[
            styles.sheet,
            {
              backgroundColor: theme.cardBg,
              borderColor: theme.borderColor,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          {/* Header */}
          <View style={[styles.header, { borderBottomColor: theme.borderColor }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: theme.textPrimary }]}>Select Your City</Text>
              <Text style={[styles.subtitle, { color: theme.textMuted }]}>
                Instant accurate prayer timings &amp; Qibla direction
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close city picker"
              style={[styles.closeBtn, { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }]}
            >
              <Ionicons name="close" size={20} color={theme.textPrimary} />
            </TouchableOpacity>
          </View>

          {/* 1-Tap GPS Button */}
          <TouchableOpacity
            testID="city-picker-gps-btn"
            style={[styles.gpsBtn, { backgroundColor: theme.accent }]}
            onPress={() => {
              void handleUseGps();
            }}
            disabled={busyAction !== null}
            accessibilityRole="button"
            accessibilityLabel="Use current GPS location for prayer times"
            activeOpacity={0.85}
          >
            {busyAction === 'gps' ? (
              <ActivityIndicator size="small" color={theme.btnText} />
            ) : (
              <Ionicons name="navigate" size={16} color={theme.btnText} />
            )}
            <Text style={[styles.gpsBtnText, { color: theme.btnText }]}>
              {busyAction === 'gps' ? 'Detecting Location...' : 'Use Current GPS Location'}
            </Text>
          </TouchableOpacity>

          {/* Instant Search Input */}
          <View
            style={[
              styles.searchWrap,
              { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor },
            ]}
          >
            <Ionicons name="search-outline" size={18} color={theme.textMuted} />
            <TextInput
              testID="city-picker-search-input"
              style={[styles.searchInput, { color: theme.textPrimary }]}
              placeholder="Search city (e.g. Kalyan, Mumbai, Delhi)..."
              placeholderTextColor={theme.textMuted}
              value={query}
              onChangeText={setQuery}
              returnKeyType="search"
              onSubmitEditing={() => {
                if (filteredCities.length === 0) void handleWorldwideSearch();
              }}
              accessibilityLabel="Search city name"
            />
            {query.length > 0 ? (
              <TouchableOpacity
                onPress={() => setQuery('')}
                accessibilityRole="button"
                accessibilityLabel="Clear city search"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close-circle" size={18} color={theme.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Region Filter */}
          <SegmentedControl
            testID="city-picker-region-segmented"
            accessibilityLabel="Filter preset cities by region"
            compact
            value={region}
            onChange={(val) => setRegion(val)}
            options={[
              { value: 'all', label: 'All Cities' },
              { value: 'india', label: 'India' },
              { value: 'global', label: 'Global' },
            ]}
          />

          {/* City List */}
          <FlatList
            data={filteredCities}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            style={styles.list}
            contentContainerStyle={{ gap: 6, paddingBottom: 10 }}
            ListEmptyComponent={
              <View style={[styles.emptyBox, { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }]}>
                <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                  No preset match for &ldquo;{query.trim()}&rdquo;.
                </Text>
                <TouchableOpacity
                  style={[styles.searchOnlineBtn, { backgroundColor: theme.pillBg, borderColor: theme.borderColor }]}
                  onPress={() => {
                    void handleWorldwideSearch();
                  }}
                  disabled={busyAction !== null}
                  accessibilityRole="button"
                  accessibilityLabel={`Search worldwide for ${query.trim()}`}
                >
                  {busyAction === 'search' ? (
                    <ActivityIndicator size="small" color={theme.accent} />
                  ) : (
                    <Ionicons name="globe-outline" size={16} color={theme.accent} />
                  )}
                  <Text style={[styles.searchOnlineText, { color: theme.accent }]}>
                    {busyAction === 'search' ? 'Searching...' : `Search "${query.trim()}" Worldwide`}
                  </Text>
                </TouchableOpacity>
              </View>
            }
            ListFooterComponent={
              query.trim().length >= 3 && filteredCities.length > 0 ? (
                <TouchableOpacity
                  style={[styles.searchOnlineBtn, { backgroundColor: theme.pillBg, borderColor: theme.borderColor, marginTop: 6 }]}
                  onPress={() => {
                    void handleWorldwideSearch();
                  }}
                  disabled={busyAction !== null}
                  accessibilityRole="button"
                  accessibilityLabel={`Search exact location for ${query.trim()} online`}
                >
                  {busyAction === 'search' ? (
                    <ActivityIndicator size="small" color={theme.accent} />
                  ) : (
                    <Ionicons name="globe-outline" size={16} color={theme.accent} />
                  )}
                  <Text style={[styles.searchOnlineText, { color: theme.accent }]}>
                    Search &ldquo;{query.trim()}&rdquo; Worldwide
                  </Text>
                </TouchableOpacity>
              ) : null
            }
            renderItem={({ item }) => {
              const selected =
                Boolean(activeCity) &&
                activeCity!.toLowerCase() === item.city.toLowerCase();
              const isSaving = busyAction === item.id;
              return (
                <TouchableOpacity
                  testID={`city-option-${item.id}`}
                  onPress={() => {
                    void handleSelectPreset(item);
                  }}
                  disabled={busyAction !== null}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.city}, ${item.state}, ${item.country}`}
                  accessibilityState={{ selected }}
                  style={[
                    styles.cityRow,
                    {
                      backgroundColor: selected ? theme.activeBg : theme.surfaceBg,
                      borderColor: selected ? theme.accent : theme.borderColor,
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <View style={[styles.pinCircle, { backgroundColor: theme.pillBg }]}>
                    <Ionicons
                      name={selected ? 'location' : 'location-outline'}
                      size={16}
                      color={theme.accent}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.cityName, { color: theme.textPrimary }]} numberOfLines={1}>
                      {item.city}
                    </Text>
                    <Text style={[styles.cityMeta, { color: theme.textMuted }]} numberOfLines={1}>
                      {`${item.state} • ${item.country}`}
                    </Text>
                  </View>
                  {isSaving ? (
                    <ActivityIndicator size="small" color={theme.accent} />
                  ) : selected ? (
                    <Ionicons name="checkmark-circle" size={20} color={theme.accent} />
                  ) : (
                    <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
                  )}
                </TouchableOpacity>
              );
            }}
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(2, 12, 9, 0.62)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '84%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gpsBtn: {
    minHeight: 46,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  gpsBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    minHeight: 46,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 10,
  },
  list: {
    flexGrow: 0,
    maxHeight: 360,
  },
  cityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 54,
  },
  pinCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cityName: {
    fontSize: 14,
    fontWeight: '700',
  },
  cityMeta: {
    fontSize: 11.5,
    marginTop: 1,
  },
  emptyBox: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
    gap: 10,
  },
  emptyText: {
    fontSize: 13,
    textAlign: 'center',
  },
  searchOnlineBtn: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  searchOnlineText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
