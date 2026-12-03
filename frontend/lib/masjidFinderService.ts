import AsyncStorage from '@react-native-async-storage/async-storage';

export type PlaceCategory = 'masjid' | 'halal';

export interface NearbyMasjid {
  id: string;
  name: string;
  category: PlaceCategory;
  latitude: number;
  longitude: number;
  distanceKm: number;
  bearingDeg: number;
  directionLabel: string;
  address?: string;
  source: 'Overpass' | 'Nominatim';
}

const CACHE_KEY_PREFIX = '@suffah_nearby_masjids_v1_';

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Great-circle Haversine distance in kilometers.
 */
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export function calculateBearingDeg(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
  return ((toDeg(Math.atan2(y, x)) % 360) + 360) % 360;
}

export function formatCompassDirection(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

export function buildDirectionsUrl(lat: number, lon: number, label: string): string {
  const q = encodeURIComponent(label || 'Masjid');
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&query=${q}`;
}

export function buildOsmMapUrl(lat: number, lon: number): string {
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`;
}

export async function geocodeCityOsm(
  cityQuery: string
): Promise<{ latitude: number; longitude: number; label: string } | null> {
  const clean = cityQuery.trim();
  if (!clean) return null;
  const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(clean)}&limit=1`;
  const res = await fetchWithTimeout(
    url,
    { headers: { 'User-Agent': 'SUFFAH-Islamic-App/1.0' } },
    10000
  );
  if (!res.ok) return null;
  const arr = await res.json();
  const first = Array.isArray(arr) ? arr[0] : null;
  const lat = Number(first?.lat);
  const lon = Number(first?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const label = String(first?.display_name || clean)
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(', ');
  return { latitude: lat, longitude: lon, label };
}

export function parseOverpassElements(
  elements: any[],
  userLat: number,
  userLon: number,
  category: PlaceCategory = 'masjid'
): NearbyMasjid[] {
  const results: NearbyMasjid[] = [];
  const seen = new Set<string>();

  for (const el of elements || []) {
    const lat = Number(el?.lat ?? el?.center?.lat);
    const lon = Number(el?.lon ?? el?.center?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const tags = el?.tags || {};
    const name = String(
      tags['name:en'] ||
        tags.name ||
        tags['name:ur'] ||
        tags['name:ar'] ||
        (category === 'halal' ? 'Halal Spot' : 'Nearby Masjid')
    ).trim();

    const dedupeKey = `${name.toLowerCase()}_${lat.toFixed(4)}_${lon.toFixed(4)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const addressParts = [
      tags['addr:street'],
      tags['addr:suburb'] || tags['addr:neighbourhood'],
      tags['addr:city'],
    ].filter(Boolean);

    const bearingDeg = calculateBearingDeg(userLat, userLon, lat, lon);
    results.push({
      id: `osm_${category}_${el?.type || 'node'}_${el?.id || results.length}`,
      name,
      category,
      latitude: lat,
      longitude: lon,
      distanceKm: calculateDistanceKm(userLat, userLon, lat, lon),
      bearingDeg,
      directionLabel: formatCompassDirection(bearingDeg),
      address: addressParts.length > 0 ? addressParts.join(', ') : undefined,
      source: 'Overpass',
    });
  }

  return results.sort((a, b) => a.distanceKm - b.distanceKm);
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs = 12000
): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://z.overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

function deduplicateNearbyPlaces(items: NearbyMasjid[]): NearbyMasjid[] {
  const unique: NearbyMasjid[] = [];
  for (const candidate of items) {
    const candName = candidate.name.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, '');
    const duplicateIdx = unique.findIndex((existing) => {
      const sameSpot =
        Math.abs(existing.latitude - candidate.latitude) < 0.00035 &&
        Math.abs(existing.longitude - candidate.longitude) < 0.00035;
      if (!sameSpot) return false;
      const exName = existing.name.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, '');
      return exName === candName || exName.includes(candName) || candName.includes(exName) || candName === 'nearbymasjid';
    });

    if (duplicateIdx === -1) {
      unique.push(candidate);
    } else if (
      candidate.source === 'Overpass' &&
      unique[duplicateIdx].source !== 'Overpass' &&
      candidate.name !== 'Nearby Masjid'
    ) {
      unique[duplicateIdx] = candidate;
    }
  }
  return unique.sort((a, b) => a.distanceKm - b.distanceKm);
}

/**
 * Fetches nearby Masjids or Halal dining locations via OpenStreetMap Overpass API mirrors,
 * merged with Nominatim and Photon geocoders for complete local coverage, plus AsyncStorage caching.
 */
export async function fetchNearbyPlaces(
  latitude: number,
  longitude: number,
  radiusMeters: number = 5000,
  category: PlaceCategory = 'masjid'
): Promise<NearbyMasjid[]> {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return [];
  }
  const safeRadius = Math.min(15000, Math.max(1000, radiusMeters));
  const cacheKey = `${CACHE_KEY_PREFIX}v2_${category}_${latitude.toFixed(2)}_${longitude.toFixed(2)}_${safeRadius}`;

  try {
    const cachedRaw = await AsyncStorage.getItem(cacheKey);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as { fetchedAt: number; items: NearbyMasjid[] };
      if (
        Date.now() - parsed.fetchedAt < 6 * 60 * 60 * 1000 &&
        Array.isArray(parsed.items) &&
        parsed.items.length > 0
      ) {
        return parsed.items;
      }
    }
  } catch {
    // proceed to network
  }

  const query =
    category === 'halal'
      ? `[out:json][timeout:25];(nwr["diet:halal"="yes"](around:${safeRadius},${latitude},${longitude});nwr["halal"="yes"](around:${safeRadius},${latitude},${longitude});nwr["cuisine"~"halal",i](around:${safeRadius},${latitude},${longitude});nwr["amenity"~"restaurant|fast_food|cafe"]["name"~"halal|bismillah|muslim",i](around:${safeRadius},${latitude},${longitude}););out center 250;`
      : `[out:json][timeout:25];(nwr["amenity"="place_of_worship"]["religion"="muslim"](around:${safeRadius},${latitude},${longitude});nwr["building"="mosque"](around:${safeRadius},${latitude},${longitude});nwr["amenity"="musalla"](around:${safeRadius},${latitude},${longitude});nwr["building"="musalla"](around:${safeRadius},${latitude},${longitude});nwr["amenity"="place_of_worship"]["name"~"masjid|mosque|jamia|jama|jami|eidgah|idgah|markaz|dargah|madrasa|madrassa|musalla|imambargah|مسجد|جامع",i](around:${safeRadius},${latitude},${longitude});nwr["building"]["name"~"masjid|mosque|jama masjid|jamia masjid|eidgah|idgah|مسجد",i](around:${safeRadius},${latitude},${longitude}););out center 250;`;

  let overpassItems: NearbyMasjid[] = [];
  let anyOverpassOk = false;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: `data=${encodeURIComponent(query)}`,
        },
        15000
      );
      if (res.ok) {
        anyOverpassOk = true;
        const json = await res.json();
        const items = parseOverpassElements(json?.elements || [], latitude, longitude, category);
        if (items.length > 0) {
          overpassItems = items;
          break;
        }
        // Empty 200 response from this mirror: continue trying remaining mirrors
      }
    } catch {
      // try next mirror
    }
  }

  // Enrich with Nominatim + Photon when Overpass returns < 30 items or failed, for maximum coverage
  let nomCombined: NearbyMasjid[] = [];
  let anyFallbackOk = false;

  if (overpassItems.length < 30) {
    const deltaDeg = safeRadius / 111000;
    const viewbox = `${(longitude - deltaDeg).toFixed(5)},${(latitude + deltaDeg).toFixed(5)},${(
      longitude + deltaDeg
    ).toFixed(5)},${(latitude - deltaDeg).toFixed(5)}`;
    const searchTerms = category === 'halal' ? ['halal'] : ['mosque', 'masjid', 'jama masjid', 'مسجد'];

    const nomPromises = searchTerms.map(async (searchTerm) => {
      const nominatimUrl = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(searchTerm)}&bounded=1&limit=50&viewbox=${viewbox}`;
      const nomRes = await fetchWithTimeout(
        nominatimUrl,
        { headers: { 'User-Agent': 'SUFFAH-Islamic-App/1.0' } },
        10000
      );
      if (!nomRes.ok) return { ok: false, items: [] as NearbyMasjid[] };
      const nomData = await nomRes.json();
      const parsed: NearbyMasjid[] = [];
      for (const [index, item] of (Array.isArray(nomData) ? nomData : []).entries()) {
        const lat = Number(item?.lat);
        const lon = Number(item?.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const dist = calculateDistanceKm(latitude, longitude, lat, lon);
        if (dist * 1000 > safeRadius * 1.35) continue;
        const name = String(
          item?.name ||
            String(item?.display_name || (category === 'halal' ? 'Halal Spot' : 'Masjid')).split(',')[0]
        ).trim();
        const bearingDeg = calculateBearingDeg(latitude, longitude, lat, lon);
        parsed.push({
          id: `nom_${category}_${item?.place_id || `${searchTerm}_${index}`}`,
          name,
          category,
          latitude: lat,
          longitude: lon,
          distanceKm: dist,
          bearingDeg,
          directionLabel: formatCompassDirection(bearingDeg),
          address: String(item?.display_name || '').split(',').slice(1, 4).join(',').trim() || undefined,
          source: 'Nominatim',
        });
      }
      return { ok: true, items: parsed };
    });

    const photonTerms = category === 'halal' ? ['halal'] : ['mosque', 'masjid'];
    const photonPromises = photonTerms.map(async (q) => {
      const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${latitude}&lon=${longitude}&limit=35`;
      const photonRes = await fetchWithTimeout(photonUrl, {}, 10000);
      if (!photonRes.ok) return { ok: false, items: [] as NearbyMasjid[] };
      const pJson = await photonRes.json();
      const parsed: NearbyMasjid[] = [];
      for (const [idx, feat] of (Array.isArray(pJson?.features) ? pJson.features : []).entries()) {
        const coords = feat?.geometry?.coordinates;
        const lon = Number(coords?.[0]);
        const lat = Number(coords?.[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const dist = calculateDistanceKm(latitude, longitude, lat, lon);
        if (dist * 1000 > safeRadius * 1.45) continue;
        const props = feat?.properties || {};
        const name = String(props.name || (category === 'halal' ? 'Halal Spot' : 'Masjid')).trim();
        const bearingDeg = calculateBearingDeg(latitude, longitude, lat, lon);
        parsed.push({
          id: `photon_${category}_${props.osm_id || `${q}_${idx}`}`,
          name,
          category,
          latitude: lat,
          longitude: lon,
          distanceKm: dist,
          bearingDeg,
          directionLabel: formatCompassDirection(bearingDeg),
          address: [props.street, props.city || props.county, props.country].filter(Boolean).join(', ') || undefined,
          source: 'Nominatim',
        });
      }
      return { ok: true, items: parsed };
    });

    const settled = await Promise.allSettled([...nomPromises, ...photonPromises]);
    for (const r of settled) {
      if (r.status === 'fulfilled' && r.value.ok) {
        anyFallbackOk = true;
        nomCombined.push(...r.value.items);
      }
    }
  }

  const merged = deduplicateNearbyPlaces([...overpassItems, ...nomCombined]);

  if (!anyOverpassOk && !anyFallbackOk && merged.length === 0) {
    throw new Error('Overpass and Nominatim map services are temporarily busy. Please retry.');
  }

  if (merged.length > 0) {
    AsyncStorage.setItem(
      cacheKey,
      JSON.stringify({ fetchedAt: Date.now(), items: merged })
    ).catch(() => {});
  }
  return merged;
}

export async function fetchNearbyMasjids(
  latitude: number,
  longitude: number,
  radiusMeters: number = 5000
): Promise<NearbyMasjid[]> {
  return fetchNearbyPlaces(latitude, longitude, radiusMeters, 'masjid');
}
