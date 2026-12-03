import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import { RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { goBackOrReplace } from '@/lib/navigation';
import { loadPrayerSettings } from '@/lib/prayerStorage';
import {
  NearbyMasjid,
  PlaceCategory,
  buildDirectionsUrl,
  buildOsmMapUrl,
  fetchNearbyPlaces,
  geocodeCityOsm,
} from '@/lib/masjidFinderService';

let NativeMapView: any = null;
let NativeMarker: any = null;
let NativeUrlTile: any = null;
if (Platform.OS !== 'web') {
  try {
    const maps = require('react-native-maps');
    NativeMapView = maps.default || maps.MapView;
    NativeMarker = maps.Marker;
    NativeUrlTile = maps.UrlTile;
  } catch {
    NativeMapView = null;
  }
}

const RADIUS_OPTIONS = [
  { meters: 1000, label: '1 km' },
  { meters: 3000, label: '3 km' },
  { meters: 5000, label: '5 km' },
  { meters: 10000, label: '10 km' },
] as const;

export default function NearbyMasjidsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();

  const [category, setCategory] = useState<PlaceCategory>('masjid');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number; label: string } | null>(null);
  const [radiusMeters, setRadiusMeters] = useState<number>(5000);
  const [masjids, setMasjids] = useState<NearbyMasjid[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [locationUnavailable, setLocationUnavailable] = useState<boolean>(false);
  const [usingFallbackLoc, setUsingFallbackLoc] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [cityQuery, setCityQuery] = useState<string>('');
  const [searchingCity, setSearchingCity] = useState<boolean>(false);
  const [placeFilter, setPlaceFilter] = useState<string>('');
  const [selectedMapPlace, setSelectedMapPlace] = useState<NearbyMasjid | null>(null);

  const loadPlacesForCoords = useCallback(
    async (lat: number, lon: number, label: string, isFallback: boolean, targetRadius: number, targetCategory: PlaceCategory) => {
      setLoading(true);
      setError(null);
      setLocationUnavailable(false);
      setUsingFallbackLoc(isFallback);
      setCoords({ latitude: lat, longitude: lon, label });
      try {
        const found = await fetchNearbyPlaces(lat, lon, targetRadius, targetCategory);
        setMasjids(found);
        setSelectedMapPlace(found[0] || null);
      } catch (err: any) {
        setError(err?.message || 'Unable to load nearby locations right now.');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const loadLocationAndMasjids = useCallback(
    async (targetRadius: number, targetCategory: PlaceCategory) => {
      setLoading(true);
      setError(null);
      setLocationUnavailable(false);
      try {
        let lat: number | null = null;
        let lon: number | null = null;
        let label = 'Current GPS Location';
        let isFallback = false;

        try {
          const perm = await Location.requestForegroundPermissionsAsync();
          if (perm.status === 'granted') {
            const pos = await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced,
            });
            if (Number.isFinite(pos.coords.latitude) && Number.isFinite(pos.coords.longitude)) {
              lat = pos.coords.latitude;
              lon = pos.coords.longitude;
            }
          }
        } catch {
          // Proceed to saved preference check
        }

        if (lat === null || lon === null) {
          const saved = await loadPrayerSettings();
          const hasSavedCity = Boolean(saved.city && saved.city !== 'Location unavailable');
          if (hasSavedCity && Number.isFinite(saved.latitude) && Number.isFinite(saved.longitude)) {
            lat = saved.latitude;
            lon = saved.longitude;
            label = saved.city;
            isFallback = true;
          } else {
            setLocationUnavailable(true);
            setCoords(null);
            setMasjids([]);
            setLoading(false);
            return;
          }
        }

        await loadPlacesForCoords(lat, lon, label, isFallback, targetRadius, targetCategory);
      } catch (err: any) {
        setError(err?.message || 'Unable to load nearby locations right now.');
        setLoading(false);
      }
    },
    [loadPlacesForCoords]
  );

  useEffect(() => {
    if (coords && !usingFallbackLoc && !locationUnavailable) {
      void loadPlacesForCoords(coords.latitude, coords.longitude, coords.label, false, radiusMeters, category);
    } else {
      void loadLocationAndMasjids(radiusMeters, category);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [radiusMeters, category]);

  const handleCitySearch = async () => {
    if (!cityQuery.trim() || searchingCity) return;
    setSearchingCity(true);
    setError(null);
    try {
      const geo = await geocodeCityOsm(cityQuery);
      if (!geo) {
        setError(`Could not find "${cityQuery.trim()}". Try entering a nearby city or town name.`);
        return;
      }
      await loadPlacesForCoords(geo.latitude, geo.longitude, geo.label, true, radiusMeters, category);
    } catch {
      setError('Unable to geocode city right now. Check your internet connection.');
    } finally {
      setSearchingCity(false);
    }
  };

  const filteredMasjids = useMemo(() => {
    const q = placeFilter.trim().toLowerCase();
    if (!q) return masjids;
    return masjids.filter(
      (m) => m.name.toLowerCase().includes(q) || (m.address || '').toLowerCase().includes(q)
    );
  }, [masjids, placeFilter]);

  const handleOpenDirections = (masjid: NearbyMasjid) => {
    void Haptics.selectionAsync();
    const url = buildDirectionsUrl(masjid.latitude, masjid.longitude, masjid.name);
    Linking.openURL(url).catch(() => {
      Linking.openURL(buildOsmMapUrl(masjid.latitude, masjid.longitude)).catch(() => {});
    });
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      {/* Emerald Header */}
      <View style={[styles.header, { backgroundColor: colors.primaryDeep }]}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => goBackOrReplace(router, '/more')}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerAr}>المَسَاجِدُ وَالحَلَال</Text>
          <Text style={styles.headerTitle}>
            {category === 'halal' ? 'Halal Spots Compass' : 'Nearby Masjids'}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => void loadLocationAndMasjids(radiusMeters, category)}
          accessibilityLabel="Refresh nearby places"
        >
          <Ionicons name="refresh" size={20} color="#E5C378" />
        </TouchableOpacity>
      </View>

      {/* Location, Category & Radius Bar */}
      <View style={styles.controlsWrap}>
        <View style={styles.radiusRow}>
          {(
            [
              { id: 'masjid' as const, label: 'Masjids (مساجد)', icon: 'business-outline' as const },
              { id: 'halal' as const, label: 'Halal Spots (حلال)', icon: 'restaurant-outline' as const },
            ]
          ).map((cat) => {
            const active = category === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                style={[
                  styles.radiusPill,
                  {
                    flexDirection: 'row',
                    justifyContent: 'center',
                    gap: 6,
                    backgroundColor: active ? colors.primary : colors.surface,
                    borderColor: active ? colors.gold : colors.border,
                  },
                ]}
                onPress={() => setCategory(cat.id)}
              >
                <Ionicons name={cat.icon} size={14} color={active ? '#FFFFFF' : colors.primary} />
                <Text style={[styles.radiusText, { color: active ? '#FFFFFF' : colors.text }]}>
                  {cat.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View
          style={[
            styles.locationBanner,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Ionicons
            name={usingFallbackLoc ? 'location-outline' : 'navigate'}
            size={18}
            color={colors.gold}
          />
          <View style={{ flex: 1 }}>
            <Text style={[styles.locTitle, { color: colors.text }]} numberOfLines={1}>
              {locationUnavailable
                ? 'GPS Location Needed (Search City Below)'
                : coords
                  ? `${coords.label}${usingFallbackLoc ? ' (Manual/Saved)' : ''}`
                  : 'Locating...'}
            </Text>
            {coords && !locationUnavailable && (
              <Text style={[styles.locCoords, { color: colors.textSecondary }]}>
                {coords.latitude.toFixed(4)}°, {coords.longitude.toFixed(4)}° • OpenStreetMap ({masjids.length})
              </Text>
            )}
          </View>
          {coords && NativeMapView && (
            <View style={styles.viewToggleGroup}>
              <TouchableOpacity
                style={[styles.viewToggleBtn, viewMode === 'list' && { backgroundColor: colors.primary }]}
                onPress={() => setViewMode('list')}
              >
                <Ionicons name="list" size={14} color={viewMode === 'list' ? '#FFFFFF' : colors.textSecondary} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.viewToggleBtn, viewMode === 'map' && { backgroundColor: colors.primary }]}
                onPress={() => setViewMode('map')}
              >
                <Ionicons name="map" size={14} color={viewMode === 'map' ? '#FFFFFF' : colors.textSecondary} />
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Zero-cost City Search Bar + Place Filter */}
        <View style={styles.searchRow}>
          <TextInput
            value={locationUnavailable || !coords ? cityQuery : placeFilter}
            onChangeText={(txt) => {
              if (locationUnavailable || !coords) setCityQuery(txt);
              else setPlaceFilter(txt);
            }}
            placeholder={
              locationUnavailable || !coords
                ? 'Enter city name (e.g., Karachi, Delhi)...'
                : `Filter ${masjids.length} found ${category === 'halal' ? 'spots' : 'masjids'} or search city...`
            }
            placeholderTextColor={colors.textMuted}
            onSubmitEditing={() => {
              if (locationUnavailable || !coords) void handleCitySearch();
              else if (placeFilter.trim() && filteredMasjids.length === 0) {
                setCityQuery(placeFilter);
                setTimeout(() => { void handleCitySearch(); }, 0);
              }
            }}
            style={[styles.searchInput, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]}
          />
          <TouchableOpacity
            style={[styles.searchGoBtn, { backgroundColor: colors.primary }]}
            onPress={() => {
              if (cityQuery.trim() && (locationUnavailable || !coords)) {
                void handleCitySearch();
              } else if (placeFilter.trim()) {
                setCityQuery(placeFilter);
                void geocodeCityOsm(placeFilter).then((geo) => {
                  if (geo) {
                    setPlaceFilter('');
                    void loadPlacesForCoords(geo.latitude, geo.longitude, geo.label, true, radiusMeters, category);
                  }
                });
              } else {
                void loadLocationAndMasjids(radiusMeters, category);
              }
            }}
            disabled={searchingCity}
          >
            {searchingCity ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="search" size={16} color="#FFFFFF" />
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.radiusRow}>
          {RADIUS_OPTIONS.map((opt) => {
            const active = radiusMeters === opt.meters;
            return (
              <TouchableOpacity
                key={opt.meters}
                style={[
                  styles.radiusPill,
                  {
                    backgroundColor: active ? colors.primary : colors.surface,
                    borderColor: active ? colors.gold : colors.border,
                  },
                ]}
                onPress={() => setRadiusMeters(opt.meters)}
              >
                <Text style={[styles.radiusText, { color: active ? '#FFFFFF' : colors.text }]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Content: Location Required / Loading / Error / Map or List */}
      {locationUnavailable ? (
        <View style={styles.centerBox}>
          <Ionicons name="location-outline" size={48} color={colors.gold} />
          <Text style={[styles.centerText, { color: colors.text }]}>
            Location access is disabled or unavailable. Grant GPS permission or enter any city above to find Masjids.
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TouchableOpacity
              style={[styles.retryBtn, { backgroundColor: colors.primary }]}
              onPress={() => void Linking.openSettings().catch(() => {})}
            >
              <Text style={styles.retryText}>Open GPS Settings</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.retryBtn, { backgroundColor: colors.gold }]}
              onPress={() => void loadLocationAndMasjids(radiusMeters, category)}
            >
              <Text style={styles.retryText}>Retry GPS</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.gold} />
          <Text style={[styles.centerText, { color: colors.textSecondary }]}>
            Scanning {category === 'halal' ? 'Halal places' : 'Masjids'} around you...
          </Text>
        </View>
      ) : error ? (
        <View style={styles.centerBox}>
          <Ionicons name="cloud-offline-outline" size={46} color={colors.error} />
          <Text style={[styles.centerText, { color: colors.error }]}>{error}</Text>
          <TouchableOpacity
            style={[styles.retryBtn, { backgroundColor: colors.primary }]}
            onPress={() =>
              coords
                ? void loadPlacesForCoords(coords.latitude, coords.longitude, coords.label, usingFallbackLoc, radiusMeters, category)
                : void loadLocationAndMasjids(radiusMeters, category)
            }
          >
            <Text style={styles.retryText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : viewMode === 'map' && NativeMapView && coords ? (
        <View style={{ flex: 1 }}>
          <NativeMapView
            style={{ flex: 1 }}
            initialRegion={{
              latitude: coords.latitude,
              longitude: coords.longitude,
              latitudeDelta: Math.max(0.02, (radiusMeters / 111000) * 2.2),
              longitudeDelta: Math.max(0.02, (radiusMeters / 111000) * 2.2),
            }}
          >
            {NativeUrlTile ? (
              <NativeUrlTile
                urlTemplate="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                maximumZ={19}
              />
            ) : null}
            {NativeMarker ? (
              <NativeMarker
                coordinate={{ latitude: coords.latitude, longitude: coords.longitude }}
                title={coords.label}
                pinColor="#0284C7"
              />
            ) : null}
            {NativeMarker &&
              filteredMasjids.map((m) => (
                <NativeMarker
                  key={m.id}
                  coordinate={{ latitude: m.latitude, longitude: m.longitude }}
                  title={m.name}
                  description={`${m.distanceKm.toFixed(2)} km • ${m.directionLabel}`}
                  pinColor={selectedMapPlace?.id === m.id ? '#C6A15B' : '#005F46'}
                  onPress={() => setSelectedMapPlace(m)}
                />
              ))}
          </NativeMapView>
          {selectedMapPlace && (
            <View
              style={[
                styles.mapDetailFloat,
                { backgroundColor: colors.surface, borderColor: colors.border, bottom: insets.bottom + 14 },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.masjidName, { color: colors.text }]} numberOfLines={1}>
                  {selectedMapPlace.name}
                </Text>
                <Text style={[styles.masjidAddress, { color: colors.textSecondary }]} numberOfLines={1}>
                  {selectedMapPlace.distanceKm.toFixed(2)} km • {selectedMapPlace.directionLabel} (
                  {Math.round(selectedMapPlace.bearingDeg)}°)
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.dirBtn, { backgroundColor: colors.primary }]}
                onPress={() => handleOpenDirections(selectedMapPlace)}
              >
                <Ionicons name="navigate-outline" size={16} color="#FFFFFF" />
                <Text style={styles.dirText}>Go</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      ) : (
        <FlatList
          data={filteredMasjids}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + 32 }]}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <Ionicons name="compass-outline" size={46} color={colors.textMuted} />
              <Text style={[styles.centerText, { color: colors.textSecondary }]}>
                No mapped {category === 'halal' ? 'Halal spots' : 'Masjids'} found within {radiusMeters / 1000} km. Try expanding to 10 km.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <View
              style={[
                styles.masjidCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View
                style={[
                  styles.masjidIcon,
                  { backgroundColor: isDark ? colors.surfaceAlt : '#ECFDF5' },
                ]}
              >
                <Ionicons
                  name={category === 'halal' ? 'restaurant' : 'business'}
                  size={22}
                  color={colors.primary}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.masjidName, { color: colors.text }]} numberOfLines={2}>
                  {item.name}
                </Text>
                {item.address ? (
                  <Text style={[styles.masjidAddress, { color: colors.textSecondary }]} numberOfLines={1}>
                    {item.address}
                  </Text>
                ) : null}
                <View style={styles.metaRow}>
                  <View style={[styles.distBadge, { backgroundColor: colors.goldBg }]}>
                    <Ionicons
                      name="arrow-up"
                      size={12}
                      color={colors.goldText}
                      style={{ transform: [{ rotate: `${Math.round(item.bearingDeg)}deg` }] }}
                    />
                    <Text style={[styles.distText, { color: colors.goldText }]}>
                      {item.distanceKm.toFixed(2)} km • {item.directionLabel} ({Math.round(item.bearingDeg)}°)
                    </Text>
                  </View>
                </View>
              </View>
              <TouchableOpacity
                style={[styles.dirBtn, { backgroundColor: colors.primary }]}
                onPress={() => handleOpenDirections(item)}
                accessibilityLabel={`Get directions to ${item.name}`}
              >
                <Ionicons name="navigate-outline" size={16} color="#FFFFFF" />
                <Text style={styles.dirText}>Map</Text>
              </TouchableOpacity>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
  },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerAr: { fontSize: 12, fontWeight: '700', color: '#E5C378' },
  headerTitle: { fontSize: 18, fontWeight: '900', color: '#FFFFFF' },
  controlsWrap: { padding: SPACING.md, paddingBottom: 6, gap: 10 },
  locationBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  locTitle: { fontSize: 13.5, fontWeight: '800' },
  locCoords: { fontSize: 11, fontWeight: '500', marginTop: 2 },
  radiusRow: { flexDirection: 'row', gap: 8 },
  radiusPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    alignItems: 'center',
  },
  radiusText: { fontSize: 12, fontWeight: '700' },
  listContent: { padding: SPACING.md, gap: 10 },
  masjidCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    ...SHADOWS.card,
  },
  masjidIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  masjidName: { fontSize: 14.5, fontWeight: '800' },
  masjidAddress: { fontSize: 12, marginTop: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  distBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  distText: { fontSize: 11, fontWeight: '700' },
  dirBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    minHeight: 42,
  },
  dirText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 12,
  },
  centerText: { fontSize: 13.5, fontWeight: '600', textAlign: 'center' },
  retryBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: RADIUS.md },
  retryText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  viewToggleGroup: { flexDirection: 'row', gap: 4, padding: 3, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.06)' },
  viewToggleBtn: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8 },
  searchRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  searchInput: {
    flex: 1,
    height: 40,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  searchGoBtn: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapDetailFloat: {
    position: 'absolute',
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    ...SHADOWS.card,
  },
});
