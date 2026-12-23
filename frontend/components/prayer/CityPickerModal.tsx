import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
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
  buildSavedLocationSettings,
  filterPresetPrayerCities,
  loadPrayerSettings,
  loadSavedLocations,
  removeSavedLocation,
  saveLocationEntry,
  savePrayerSettings,
  type PrayerHeroThemeConfig,
  type PrayerHeroThemeId,
  type PresetPrayerCity,
  type SavedPrayerLocation,
} from '@/lib/prayerStorage';
import { withTimeout } from '@/lib/errors';
import { resolveCityTimeZone } from '@/lib/prayerTimes';
import { syncAndroidPrayerWidgets } from '@/lib/androidWidgetService';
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
  const [savedLocations, setSavedLocations] = useState<SavedPrayerLocation[]>([]);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    loadSavedLocations().then((list) => {
      if (alive) setSavedLocations(list);
    });
    return () => {
      alive = false;
    };
  }, [visible]);

  const handleSelectSaved = async (saved: SavedPrayerLocation) => {
    if (busyAction) return;
    setBusyAction(saved.id);
    try {
      const current = await loadPrayerSettings();
      const next = buildSavedLocationSettings(current, saved);
      await savePrayerSettings(next);
      void syncAndroidPrayerWidgets(next);
      onCitySaved?.(saved.city, saved.state, saved.country);
      setQuery('');
      onClose();
    } catch {
      Alert.alert('Unable to Switch City', 'Please try again.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveCurrentLocation = async () => {
    const current = await loadPrayerSettings();
    if (!current.city || current.city === 'Location unavailable') {
      Alert.alert('Select a City First', 'Choose or detect a city before saving it.');
      return;
    }
    const updated = await saveLocationEntry({
      label: current.city,
      city: current.city,
      state: current.state,
      country: current.country,
      latitude: current.latitude,
      longitude: current.longitude,
      altitude: current.altitude,
      timeZone: current.timeZone,
    });
    setSavedLocations(updated);
  };

  const handleRemoveSaved = async (id: string) => {
    const updated = await removeSavedLocation(id);
    setSavedLocations(updated);
  };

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
      void syncAndroidPrayerWidgets(next);
      const updated = await saveLocationEntry({
        label: preset.city,
        city: preset.city,
        state: preset.state,
        country: preset.country,
        latitude: preset.latitude,
        longitude: preset.longitude,
        altitude: preset.altitude,
        timeZone: preset.timeZone,
      });
      setSavedLocations(updated);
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
      const next = {
        ...current,
        locationMode: 'auto' as const,
        latitude,
        longitude,
        altitude: altitude || 0,
        city,
        state,
        country,
        timeZone: resolveCityTimeZone({ country, city }),
      };
      await savePrayerSettings(next);
      void syncAndroidPrayerWidgets(next);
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
      const next = {
        ...current,
        locationMode: 'search' as const,
        latitude,
        longitude,
        altitude: altitude || 0,
        city,
        state,
        country,
        timeZone: resolveCityTimeZone({ country, city }),
      };
      await savePrayerSettings(next);
      void syncAndroidPrayerWidgets(next);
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

          {/* Saved Locations Bar */}
          <View style={styles.savedHeaderRow}>
            <Text style={[styles.savedTitle, { color: theme.textMuted }]}>
              SAVED LOCATIONS ({savedLocations.length}/10)
            </Text>
            <TouchableOpacity
              onPress={() => void handleSaveCurrentLocation()}
              accessibilityRole="button"
              accessibilityLabel="Save current city to saved locations"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={[styles.saveCurrentBtn, { backgroundColor: theme.pillBg, borderColor: theme.borderColor }]}
            >
              <Ionicons name="bookmark-outline" size={13} color={theme.accent} />
              <Text style={[styles.saveCurrentTxt, { color: theme.accent }]}>Save Current</Text>
            </TouchableOpacity>
          </View>
          {savedLocations.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.savedScroll}
              style={{ flexGrow: 0, marginBottom: 8 }}
            >
              {savedLocations.map((loc) => {
                const isActive = activeCity?.toLowerCase() === loc.city.toLowerCase();
                return (
                  <View
                    key={loc.id}
                    style={[
                      styles.savedChip,
                      {
                        backgroundColor: isActive ? theme.activeBg : theme.surfaceBg,
                        borderColor: isActive ? theme.accent : theme.borderColor,
                      },
                    ]}
                  >
                    <TouchableOpacity
                      onPress={() => void handleSelectSaved(loc)}
                      accessibilityRole="button"
                      accessibilityLabel={`Switch to saved location ${loc.city}`}
                      style={styles.savedChipTap}
                    >
                      <Ionicons
                        name={isActive ? 'location' : 'location-outline'}
                        size={13}
                        color={isActive ? theme.accent : theme.textMuted}
                      />
                      <Text
                        style={[
                          styles.savedChipText,
                          { color: isActive ? theme.textPrimary : theme.textMuted },
                        ]}
                        numberOfLines={1}
                      >
                        {loc.city}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => void handleRemoveSaved(loc.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove saved location ${loc.city}`}
                      hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
                    >
                      <Ionicons name="close" size={13} color={theme.textMuted} />
                    </TouchableOpacity>
                  </View>
                );
              })}
            </ScrollView>
          )}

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
            colorsOverride={{
              containerBg: theme.surfaceBg,
              borderColor: theme.borderColor,
              activeBg: theme.accent,
              activeText: theme.btnText,
              inactiveText: theme.textMuted,
              iconColor: theme.accent,
            }}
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
  savedHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    marginBottom: 6,
  },
  savedTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  saveCurrentBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    minHeight: 30,
    borderRadius: 999,
    borderWidth: 1,
  },
  saveCurrentTxt: {
    fontSize: 11,
    fontWeight: '700',
  },
  savedScroll: {
    gap: 6,
    paddingTop: 2,
    paddingBottom: 6,
  },
  savedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 10,
    paddingRight: 8,
    minHeight: 36,
    borderRadius: 999,
    borderWidth: 1,
  },
  savedChipTap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: 126,
    minWidth: 0,
    flexShrink: 1,
    paddingRight: 2,
  },
  savedChipText: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
});
