import AsyncStorage from '@react-native-async-storage/async-storage';

// ─────────────────────────────────────────────────────────────────────────────
// SUFFAH — Travel & Qasr Helper Service
// Computes Haversine distance from Home city, time-zone difference, and
// provides general educational Qasr prayer reference (non-fatwa).
// ─────────────────────────────────────────────────────────────────────────────

export const TRAVEL_MODE_STORAGE_KEY = '@msdl_travel_mode_v1';

/**
 * Commonly referenced Safar (travel) threshold in South Asian Hanafi fiqh (~48 shar'i miles / ~78 km).
 * Other schools cite ~80–89 km; always remind users to verify with a qualified scholar.
 */
export const SAFAR_THRESHOLD_KM_HANAFI = 78;
export const SAFAR_THRESHOLD_KM_MAJORITY = 85;

export interface SavedHomeCity {
  city: string;
  state: string;
  country: string;
  latitude: number;
  longitude: number;
  altitude?: number;
  timeZone?: string;
}

export interface TravelModeState {
  enabled: boolean;
  homeCity: SavedHomeCity | null;
  startedAt: number | null;
}

export const DEFAULT_TRAVEL_MODE_STATE: TravelModeState = {
  enabled: false,
  homeCity: null,
  startedAt: null,
};

export interface QasrPrayerGuidanceRow {
  prayer: 'Fajr' | 'Dhuhr' | 'Asr' | 'Maghrib' | 'Isha';
  normalFard: number;
  travelFard: number;
  note: string;
}

export const QASR_PRAYER_GUIDANCE: ReadonlyArray<QasrPrayerGuidanceRow> = [
  { prayer: 'Fajr', normalFard: 2, travelFard: 2, note: 'Offered as 2 rak‘at (unchanged).' },
  { prayer: 'Dhuhr', normalFard: 4, travelFard: 2, note: 'Shortened from 4 to 2 rak‘at (Qasr).' },
  { prayer: 'Asr', normalFard: 4, travelFard: 2, note: 'Shortened from 4 to 2 rak‘at (Qasr).' },
  { prayer: 'Maghrib', normalFard: 3, travelFard: 3, note: 'Offered as 3 rak‘at (unchanged).' },
  { prayer: 'Isha', normalFard: 4, travelFard: 2, note: 'Shortened from 4 to 2 rak‘at (Qasr).' },
];

export function calculateHaversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function isEligibleForQasrDistance(
  distanceKm: number,
  thresholdKm: number = SAFAR_THRESHOLD_KM_HANAFI,
): boolean {
  return Number.isFinite(distanceKm) && distanceKm >= thresholdKm;
}

export async function loadTravelModeState(): Promise<TravelModeState> {
  try {
    const raw = await AsyncStorage.getItem(TRAVEL_MODE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_TRAVEL_MODE_STATE };
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed?.enabled),
      homeCity: parsed?.homeCity || null,
      startedAt: typeof parsed?.startedAt === 'number' ? parsed.startedAt : null,
    };
  } catch {
    return { ...DEFAULT_TRAVEL_MODE_STATE };
  }
}

export async function saveTravelModeState(state: TravelModeState): Promise<void> {
  try {
    await AsyncStorage.setItem(TRAVEL_MODE_STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('saveTravelModeState error:', e);
  }
}
