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
import { WebView } from 'react-native-webview';
import { RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { goBackOrReplace } from '@/lib/navigation';
import { withTimeout } from '@/lib/errors';
import { loadPrayerSettings } from '@/lib/prayerStorage';
import {
  NearbyMasjid,
  PlaceCategory,
  buildDirectionsUrl,
  buildOsmMapUrl,
  fetchNearbyPlaces,
  geocodeCityOsm,
} from '@/lib/masjidFinderService';

function buildNearbyLeafletMapHtml(
  userLat: number,
  userLon: number,
  userLabel: string,
  places: NearbyMasjid[],
  selectedId: string | null,
  isDark: boolean
): string {
  const safePlacesJson = JSON.stringify(
    places.slice(0, 180).map((p) => ({
      id: p.id,
      name: p.name,
      lat: p.latitude,
      lon: p.longitude,
      dist: p.distanceKm.toFixed(2),
      dir: p.directionLabel,
      address: p.address || '',
    }))
  ).replace(/</g, '\\u003c');
  const safeUserLabel = JSON.stringify(userLabel || 'Your Location').replace(/</g, '\\u003c');
  const safeSelectedId = JSON.stringify(selectedId || '').replace(/</g, '\\u003c');
  const tileUrl = isDark
    ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
    : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: ${isDark ? '#0b1915' : '#f1f5f9'}; }
    .user-dot { width: 16px; height: 16px; border-radius: 50%; background: #0284C7; border: 3px solid #FFFFFF; box-shadow: 0 0 10px rgba(2,132,199,0.8); }
    .pin-dot { width: 28px; height: 28px; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); background: #005F46; border: 2px solid #FFFFFF; box-shadow: 0 3px 8px rgba(0,0,0,0.35); display: flex; align-items: center; justify-content: center; }
    .pin-dot.active { background: #C6A15B; transform: rotate(-45deg) scale(1.18); }
    .pin-inner { transform: rotate(45deg); font-size: 13px; color: #FFFFFF; font-weight: bold; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    try {
      var userLat = ${userLat};
      var userLon = ${userLon};
      var userLabel = ${safeUserLabel};
      var places = ${safePlacesJson};
      var selectedId = ${safeSelectedId};

      var map = L.map('map', { zoomControl: true, attributionControl: false }).setView([userLat, userLon], 14);
      L.tileLayer('${tileUrl}', { maxZoom: 19 }).addTo(map);

      var bounds = [[userLat, userLon]];
      L.marker([userLat, userLon], {
        icon: L.divIcon({ className: '', html: '<div class="user-dot"></div>', iconSize: [16, 16], iconAnchor: [8, 8] })
      }).addTo(map).bindPopup('<b>' + userLabel + '</b>');

      places.forEach(function(p) {
        bounds.push([p.lat, p.lon]);
        var cls = (p.id === selectedId) ? 'pin-dot active' : 'pin-dot';
        var icon = L.divIcon({
          className: '',
          html: '<div class="' + cls + '"><span class="pin-inner">🕌</span></div>',
          iconSize: [28, 28],
          iconAnchor: [14, 28]
        });
        var m = L.marker([p.lat, p.lon], { icon: icon }).addTo(map);
        m.bindPopup('<b>' + p.name + '</b><br/>' + p.dist + ' km • ' + p.dir);
        m.on('click', function() {
          if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'select', id: p.id }));
          }
        });
      });

      if (bounds.length > 1) {
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
      }
    } catch (e) {
      document.getElementById('map').innerHTML = '<div style="padding:24px;font-family:sans-serif;color:#334155;">Map loading requires internet connection. Switch to List View above to inspect all masjids offline/cached.</div>';
    }
  </script>
</body>
</html>`;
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
          const existing = await Location.getForegroundPermissionsAsync();
          const perm = existing.status === 'granted' ? existing : await Location.requestForegroundPermissionsAsync();
          if (perm.status === 'granted') {
            let pos: any = null;
            try {
              pos = await withTimeout(
                Location.getCurrentPositionAsync({
                  accuracy: Location.Accuracy.Balanced,
                }),
                6000,
                'GPS timed out'
              );
            } catch {
              const lastKnownFn = (Location as any).getLastKnownPositionAsync;
              if (typeof lastKnownFn === 'function') {
                pos = await lastKnownFn({ maxAge: 3600000 }).catch(() => null);
              }
            }
            if (pos && Number.isFinite(pos?.coords?.latitude) && Number.isFinite(pos?.coords?.longitude)) {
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
                accessibilityRole="tab"
                accessibilityLabel={cat.id === 'masjid' ? 'Show nearby masjids' : 'Show nearby halal spots'}
                accessibilityState={{ selected: active }}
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
          {coords && (
            <View style={styles.viewToggleGroup}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="List view"
                accessibilityState={{ selected: viewMode === 'list' }}
                style={[styles.viewToggleBtn, viewMode === 'list' && { backgroundColor: colors.primary }]}
                onPress={() => setViewMode('list')}
              >
                <Ionicons name="list" size={14} color={viewMode === 'list' ? '#FFFFFF' : colors.textSecondary} />
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Map view"
                accessibilityState={{ selected: viewMode === 'map' }}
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
            accessibilityRole="button"
            accessibilityLabel={cityQuery.trim() && (locationUnavailable || !coords) ? 'Search city' : placeFilter.trim() ? 'Search entered place' : 'Refresh nearby locations'}
            accessibilityState={{ disabled: searchingCity, busy: searchingCity }}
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
                accessibilityRole="radio"
                accessibilityLabel={`Search radius ${opt.label}`}
                accessibilityState={{ selected: active }}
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
              accessibilityRole="button"
              accessibilityLabel="Open GPS settings"
              style={[styles.retryBtn, { backgroundColor: colors.primary }]}
              onPress={() => void Linking.openSettings().catch(() => {})}
            >
              <Text style={styles.retryText}>Open GPS Settings</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Retry GPS location"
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
            accessibilityRole="button"
            accessibilityLabel="Try loading nearby locations again"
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
      ) : viewMode === 'map' && coords ? (
        <View style={{ flex: 1 }}>
          <WebView
            originWhitelist={['*']}
            source={{
              html: buildNearbyLeafletMapHtml(
                coords.latitude,
                coords.longitude,
                coords.label,
                filteredMasjids,
                selectedMapPlace?.id || null,
                isDark
              ),
            }}
            style={{ flex: 1 }}
            javaScriptEnabled
            domStorageEnabled
            mixedContentMode="always"
            onMessage={(ev) => {
              try {
                const msg = JSON.parse(ev.nativeEvent.data);
                if (msg?.type === 'select' && msg?.id) {
                  const hit = filteredMasjids.find((item) => item.id === msg.id);
                  if (hit) setSelectedMapPlace(hit);
                }
              } catch {}
            }}
          />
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
                accessibilityRole="button"
                accessibilityLabel={`Open directions to ${selectedMapPlace.name}`}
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
