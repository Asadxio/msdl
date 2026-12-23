import AsyncStorage from "@react-native-async-storage/async-storage";
import type { HighLatitudeRule, JamaatConfig, PrayerAdjustments } from "./prayerTimes";

export type LocationMode = "auto" | "search" | "manual";
export type PrayerHeroThemeId =
  | "emerald"
  | "ivory"
  | "sapphire"
  | "olive"
  | "obsidian"
  | "teal"
  | "sand"
  | "burgundy"
  | "slate"
  | "pearl";

export interface PrayerHeroThemeConfig {
  id: PrayerHeroThemeId;
  label: string;
  shortLabel: string;
  isLight: boolean;
  pageBg: string;
  cardBg: string;
  surfaceBg: string;
  accent: string;
  accentSoft: string;
  textPrimary: string;
  textMuted: string;
  borderColor: string;
  pillBg: string;
  activeBg: string;
  btnText: string;
  scrimColor: string;
}

export const PRAYER_HERO_THEMES: Record<PrayerHeroThemeId, PrayerHeroThemeConfig> = {
  emerald: {
    id: "emerald",
    label: "Royal Emerald",
    shortLabel: "Emerald",
    isLight: false,
    pageBg: "#041A15",
    cardBg: "#053328",
    surfaceBg: "rgba(255,255,255,0.06)",
    accent: "#C8A84E",
    accentSoft: "#EAD48F",
    textPrimary: "#FFFFFF",
    textMuted: "rgba(255,255,255,0.76)",
    borderColor: "rgba(200, 168, 78, 0.28)",
    pillBg: "rgba(200, 168, 78, 0.14)",
    activeBg: "rgba(200, 168, 78, 0.22)",
    btnText: "#052B22",
    scrimColor: "rgba(4, 34, 27, 0.72)",
  },
  ivory: {
    id: "ivory",
    label: "Warm Ivory",
    shortLabel: "Ivory",
    isLight: true,
    pageBg: "#F4EFE4",
    cardBg: "#FBF7EE",
    surfaceBg: "rgba(13, 92, 70, 0.04)",
    accent: "#0B5D47",
    accentSoft: "#8A631A",
    textPrimary: "#132A22",
    textMuted: "#51645B",
    borderColor: "rgba(180, 140, 62, 0.34)",
    pillBg: "rgba(11, 93, 71, 0.08)",
    activeBg: "rgba(11, 93, 71, 0.14)",
    btnText: "#FFFFFF",
    scrimColor: "rgba(251, 247, 238, 0.62)",
  },
  sapphire: {
    id: "sapphire",
    label: "Night Sapphire",
    shortLabel: "Sapphire",
    isLight: false,
    pageBg: "#071020",
    cardBg: "#0D1E3A",
    surfaceBg: "rgba(255,255,255,0.06)",
    accent: "#DFBA6E",
    accentSoft: "#F1D9A2",
    textPrimary: "#F8FAFC",
    textMuted: "rgba(226,232,240,0.76)",
    borderColor: "rgba(223, 186, 110, 0.28)",
    pillBg: "rgba(223, 186, 110, 0.14)",
    activeBg: "rgba(223, 186, 110, 0.22)",
    btnText: "#0C1A32",
    scrimColor: "rgba(10, 22, 44, 0.78)",
  },
  olive: {
    id: "olive",
    label: "Madina Olive",
    shortLabel: "Olive",
    isLight: false,
    pageBg: "#111A13",
    cardBg: "#1D2C21",
    surfaceBg: "rgba(255,255,255,0.06)",
    accent: "#D2AE5C",
    accentSoft: "#E9D196",
    textPrimary: "#F8FAF7",
    textMuted: "rgba(235,240,232,0.76)",
    borderColor: "rgba(210, 174, 92, 0.28)",
    pillBg: "rgba(210, 174, 92, 0.14)",
    activeBg: "rgba(210, 174, 92, 0.22)",
    btnText: "#18261C",
    scrimColor: "rgba(22, 34, 25, 0.78)",
  },
  obsidian: {
    id: "obsidian",
    label: "Kaaba Kiswah",
    shortLabel: "Kiswah",
    isLight: false,
    pageBg: "#0A0A0B",
    cardBg: "#161618",
    surfaceBg: "rgba(255,255,255,0.05)",
    accent: "#D4AF37",
    accentSoft: "#ECD37D",
    textPrimary: "#F9FAFB",
    textMuted: "rgba(229,231,235,0.72)",
    borderColor: "rgba(212, 175, 55, 0.30)",
    pillBg: "rgba(212, 175, 55, 0.14)",
    activeBg: "rgba(212, 175, 55, 0.22)",
    btnText: "#141414",
    scrimColor: "rgba(12, 12, 14, 0.84)",
  },
  teal: {
    id: "teal",
    label: "Andalusian Teal",
    shortLabel: "Teal",
    isLight: false,
    pageBg: "#051B1F",
    cardBg: "#0A3138",
    surfaceBg: "rgba(255,255,255,0.06)",
    accent: "#D9B66D",
    accentSoft: "#EED7A1",
    textPrimary: "#F4FAFA",
    textMuted: "rgba(220,238,240,0.76)",
    borderColor: "rgba(217, 182, 109, 0.28)",
    pillBg: "rgba(217, 182, 109, 0.14)",
    activeBg: "rgba(217, 182, 109, 0.22)",
    btnText: "#08292F",
    scrimColor: "rgba(6, 36, 42, 0.78)",
  },
  sand: {
    id: "sand",
    label: "Makkah Sand",
    shortLabel: "Sand",
    isLight: true,
    pageBg: "#EDE3D2",
    cardBg: "#F7F0E3",
    surfaceBg: "rgba(92, 65, 34, 0.05)",
    accent: "#6B4A23",
    accentSoft: "#1B4D3E",
    textPrimary: "#261B10",
    textMuted: "#615141",
    borderColor: "rgba(139, 102, 54, 0.30)",
    pillBg: "rgba(107, 74, 35, 0.09)",
    activeBg: "rgba(107, 74, 35, 0.16)",
    btnText: "#FFFFFF",
    scrimColor: "rgba(247, 240, 227, 0.66)",
  },
  burgundy: {
    id: "burgundy",
    label: "Ottoman Royal",
    shortLabel: "Royal",
    isLight: false,
    pageBg: "#1A0B10",
    cardBg: "#2E141C",
    surfaceBg: "rgba(255,255,255,0.06)",
    accent: "#DFBA6E",
    accentSoft: "#F2DAA4",
    textPrimary: "#FCF8F6",
    textMuted: "rgba(240,226,222,0.76)",
    borderColor: "rgba(223, 186, 110, 0.28)",
    pillBg: "rgba(223, 186, 110, 0.14)",
    activeBg: "rgba(223, 186, 110, 0.22)",
    btnText: "#2A1118",
    scrimColor: "rgba(38, 16, 22, 0.82)",
  },
  slate: {
    id: "slate",
    label: "Fajr Mist",
    shortLabel: "Fajr",
    isLight: false,
    pageBg: "#0D151E",
    cardBg: "#172432",
    surfaceBg: "rgba(255,255,255,0.06)",
    accent: "#D5C18A",
    accentSoft: "#EDE0BA",
    textPrimary: "#F5F7FA",
    textMuted: "rgba(218,226,236,0.76)",
    borderColor: "rgba(213, 193, 138, 0.28)",
    pillBg: "rgba(213, 193, 138, 0.14)",
    activeBg: "rgba(213, 193, 138, 0.22)",
    btnText: "#14202D",
    scrimColor: "rgba(18, 29, 41, 0.80)",
  },
  pearl: {
    id: "pearl",
    label: "Pearl Sage",
    shortLabel: "Sage",
    isLight: true,
    pageBg: "#E6EFEA",
    cardBg: "#F3F8F5",
    surfaceBg: "rgba(8, 77, 61, 0.05)",
    accent: "#084D3D",
    accentSoft: "#7A5919",
    textPrimary: "#112922",
    textMuted: "#4A625A",
    borderColor: "rgba(8, 77, 61, 0.22)",
    pillBg: "rgba(8, 77, 61, 0.08)",
    activeBg: "rgba(8, 77, 61, 0.14)",
    btnText: "#FFFFFF",
    scrimColor: "rgba(243, 248, 245, 0.68)",
  },
};

export interface PresetPrayerCity {
  id: string;
  city: string;
  state: string;
  country: string;
  region: "india" | "global";
  latitude: number;
  longitude: number;
  altitude?: number;
  timeZone: string;
}

/**
 * Curated offline-ready cities for instant 1-tap selection (zero GPS/network wait).
 */
export const POPULAR_PRAYER_CITIES: readonly PresetPrayerCity[] = [
  { id: "kalyan", city: "Kalyan", state: "Maharashtra", country: "India", region: "india", latitude: 19.2403, longitude: 73.1305, timeZone: "Asia/Kolkata" },
  { id: "mumbai", city: "Mumbai", state: "Maharashtra", country: "India", region: "india", latitude: 19.076, longitude: 72.8777, timeZone: "Asia/Kolkata" },
  { id: "thane", city: "Thane", state: "Maharashtra", country: "India", region: "india", latitude: 19.2183, longitude: 72.9781, timeZone: "Asia/Kolkata" },
  { id: "navi-mumbai", city: "Navi Mumbai", state: "Maharashtra", country: "India", region: "india", latitude: 19.033, longitude: 73.0297, timeZone: "Asia/Kolkata" },
  { id: "bhiwandi", city: "Bhiwandi", state: "Maharashtra", country: "India", region: "india", latitude: 19.2967, longitude: 73.0631, timeZone: "Asia/Kolkata" },
  { id: "pune", city: "Pune", state: "Maharashtra", country: "India", region: "india", latitude: 18.5204, longitude: 73.8567, timeZone: "Asia/Kolkata" },
  { id: "aurangabad", city: "Chhatrapati Sambhajinagar", state: "Maharashtra", country: "India", region: "india", latitude: 19.8762, longitude: 75.3433, timeZone: "Asia/Kolkata" },
  { id: "delhi", city: "New Delhi", state: "Delhi", country: "India", region: "india", latitude: 28.6139, longitude: 77.209, timeZone: "Asia/Kolkata" },
  { id: "hyderabad", city: "Hyderabad", state: "Telangana", country: "India", region: "india", latitude: 17.385, longitude: 78.4867, timeZone: "Asia/Kolkata" },
  { id: "bengaluru", city: "Bengaluru", state: "Karnataka", country: "India", region: "india", latitude: 12.9716, longitude: 77.5946, timeZone: "Asia/Kolkata" },
  { id: "lucknow", city: "Lucknow", state: "Uttar Pradesh", country: "India", region: "india", latitude: 26.8467, longitude: 80.9462, timeZone: "Asia/Kolkata" },
  { id: "deoband", city: "Deoband", state: "Uttar Pradesh", country: "India", region: "india", latitude: 29.6946, longitude: 77.678, timeZone: "Asia/Kolkata" },
  { id: "kolkata", city: "Kolkata", state: "West Bengal", country: "India", region: "india", latitude: 22.5726, longitude: 88.3639, timeZone: "Asia/Kolkata" },
  { id: "chennai", city: "Chennai", state: "Tamil Nadu", country: "India", region: "india", latitude: 13.0827, longitude: 80.2707, timeZone: "Asia/Kolkata" },
  { id: "ahmedabad", city: "Ahmedabad", state: "Gujarat", country: "India", region: "india", latitude: 23.0225, longitude: 72.5714, timeZone: "Asia/Kolkata" },
  { id: "surat", city: "Surat", state: "Gujarat", country: "India", region: "india", latitude: 21.1702, longitude: 72.8311, timeZone: "Asia/Kolkata" },
  { id: "jaipur", city: "Jaipur", state: "Rajasthan", country: "India", region: "india", latitude: 26.9124, longitude: 75.7873, timeZone: "Asia/Kolkata" },
  { id: "bhopal", city: "Bhopal", state: "Madhya Pradesh", country: "India", region: "india", latitude: 23.2599, longitude: 77.4126, timeZone: "Asia/Kolkata" },
  { id: "patna", city: "Patna", state: "Bihar", country: "India", region: "india", latitude: 25.5941, longitude: 85.1376, timeZone: "Asia/Kolkata" },
  { id: "srinagar", city: "Srinagar", state: "Jammu & Kashmir", country: "India", region: "india", latitude: 34.0837, longitude: 74.7973, timeZone: "Asia/Kolkata" },
  { id: "kozhikode", city: "Kozhikode", state: "Kerala", country: "India", region: "india", latitude: 11.2588, longitude: 75.7804, timeZone: "Asia/Kolkata" },
  { id: "makkah", city: "Makkah", state: "Makkah Region", country: "Saudi Arabia", region: "global", latitude: 21.4225, longitude: 39.8262, timeZone: "Asia/Riyadh" },
  { id: "madinah", city: "Madinah", state: "Madinah Region", country: "Saudi Arabia", region: "global", latitude: 24.4672, longitude: 39.6111, timeZone: "Asia/Riyadh" },
  { id: "dubai", city: "Dubai", state: "Dubai", country: "UAE", region: "global", latitude: 25.2048, longitude: 55.2708, timeZone: "Asia/Dubai" },
  { id: "riyadh", city: "Riyadh", state: "Riyadh", country: "Saudi Arabia", region: "global", latitude: 24.7136, longitude: 46.6753, timeZone: "Asia/Riyadh" },
  { id: "karachi", city: "Karachi", state: "Sindh", country: "Pakistan", region: "global", latitude: 24.8607, longitude: 67.0011, timeZone: "Asia/Karachi" },
  { id: "dhaka", city: "Dhaka", state: "Dhaka", country: "Bangladesh", region: "global", latitude: 23.8103, longitude: 90.4125, timeZone: "Asia/Dhaka" },
  { id: "kuala-lumpur", city: "Kuala Lumpur", state: "Federal Territory", country: "Malaysia", region: "global", latitude: 3.139, longitude: 101.6869, timeZone: "Asia/Kuala_Lumpur" },
  { id: "istanbul", city: "Istanbul", state: "Istanbul", country: "Turkey", region: "global", latitude: 41.0082, longitude: 28.9784, timeZone: "Europe/Istanbul" },
  { id: "cairo", city: "Cairo", state: "Cairo", country: "Egypt", region: "global", latitude: 30.0444, longitude: 31.2357, timeZone: "Africa/Cairo" },
  { id: "london", city: "London", state: "England", country: "United Kingdom", region: "global", latitude: 51.5072, longitude: -0.1276, timeZone: "Europe/London" },
  { id: "toronto", city: "Toronto", state: "Ontario", country: "Canada", region: "global", latitude: 43.6532, longitude: -79.3832, timeZone: "America/Toronto" },
];

export interface SavedPrayerLocation {
  id: string;
  label: string;
  city: string;
  state: string;
  country: string;
  latitude: number;
  longitude: number;
  altitude?: number;
  timeZone?: string;
  savedAt: number;
}

export const DEFAULT_JAMAAT_CONFIG: JamaatConfig = {
  enabled: false,
  fajr: { mode: "offset", offsetMinutes: 20 },
  zuhr: { mode: "offset", offsetMinutes: 15 },
  asr: { mode: "offset", offsetMinutes: 15 },
  maghrib: { mode: "offset", offsetMinutes: 5 },
  isha: { mode: "offset", offsetMinutes: 15 },
  jumuahFixedTime: "13:30",
};

export const DEFAULT_PRAYER_ADJUSTMENTS: PrayerAdjustments = {
  fajr: 0,
  sunrise: 0,
  zuhr: 0,
  asr: 0,
  maghrib: 0,
  isha: 0,
};

export interface PrayerSettings {
  locationMode: LocationMode;
  latitude: number;
  longitude: number;
  altitude?: number;
  city: string;
  state: string;
  country: string;
  timeZone?: string;
  method: "auto" | "muslimWorldLeague" | "egyptian" | "karachi" | "ummAlQura" | "northAmerica";
  shafaqType?: "ahmar" | "abyad";
  asrFactor?: 1 | 2;
  highLatitudeRule?: HighLatitudeRule;
  adjustments?: PrayerAdjustments;
  jamaatConfig?: JamaatConfig;
  heroTheme?: PrayerHeroThemeId;
}

/**
 * Filters offline preset cities by search text and optional region tab.
 */
export function filterPresetPrayerCities(
  query: string,
  region: "all" | "india" | "global" = "all",
): PresetPrayerCity[] {
  const q = query.trim().toLowerCase();
  return POPULAR_PRAYER_CITIES.filter((c) => {
    if (region !== "all" && c.region !== region) return false;
    if (!q) return true;
    return (
      c.city.toLowerCase().includes(q) ||
      c.state.toLowerCase().includes(q) ||
      c.country.toLowerCase().includes(q)
    );
  });
}

/**
 * Builds updated PrayerSettings for an offline preset city selection,
 * preserving user calculation preferences and theme.
 */
export function buildPresetCitySettings(
  current: PrayerSettings,
  preset: PresetPrayerCity,
): PrayerSettings {
  return {
    ...current,
    locationMode: "search",
    latitude: preset.latitude,
    longitude: preset.longitude,
    altitude: preset.altitude ?? 0,
    city: preset.city,
    state: preset.state,
    country: preset.country,
    timeZone: preset.timeZone,
  };
}

export interface QazaRecord {
  fajr: number;
  zuhr: number;
  asr: number;
  maghrib: number;
  isha: number;
}

const PRAYER_SETTINGS_KEY = "prayer_settings_v4";
export const SAVED_LOCATIONS_STORAGE_KEY = "@msdl_saved_prayer_locations_v1";
export const MAX_SAVED_LOCATIONS = 10;
export const QAZA_STORAGE_KEY = "@msdl_qaza_namaz_record";

export const DEFAULT_PRAYER_SETTINGS: PrayerSettings = {
  locationMode: "auto",
  latitude: 21.4225,
  longitude: 39.8262,
  altitude: 0,
  city: "Location unavailable",
  state: "Permission needed",
  country: "Saudi Arabia",
  timeZone: "Asia/Riyadh",
  method: "auto",
  shafaqType: "abyad",
  asrFactor: 2,
  highLatitudeRule: "middleOfNight",
  adjustments: DEFAULT_PRAYER_ADJUSTMENTS,
  jamaatConfig: DEFAULT_JAMAAT_CONFIG,
  heroTheme: "emerald",
};

type SettingsListener = (settings: PrayerSettings) => void;
const listeners = new Set<SettingsListener>();

export function subscribeToPrayerSettings(listener: SettingsListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyPrayerSettingsChanged(settings: PrayerSettings) {
  listeners.forEach((l) => {
    try {
      l(settings);
    } catch (e) {
      console.error("Error in prayer settings listener:", e);
    }
  });
}

export async function loadPrayerSettings(): Promise<PrayerSettings> {
  try {
    const data = await AsyncStorage.getItem(PRAYER_SETTINGS_KEY);
    if (data) {
      const parsed = JSON.parse(data);
      return { ...DEFAULT_PRAYER_SETTINGS, ...parsed };
    }
  } catch (error) {
    console.error("Failed to load prayer settings:", error);
  }
  return DEFAULT_PRAYER_SETTINGS;
}

export async function savePrayerSettings(settings: PrayerSettings): Promise<void> {
  try {
    await AsyncStorage.setItem(PRAYER_SETTINGS_KEY, JSON.stringify(settings));
    notifyPrayerSettingsChanged(settings);
  } catch (error) {
    console.error("Failed to save prayer settings:", error);
  }
}

export async function savePrayerHeroTheme(heroTheme: PrayerHeroThemeId): Promise<PrayerSettings> {
  const current = await loadPrayerSettings();
  const next: PrayerSettings = { ...current, heroTheme };
  await savePrayerSettings(next);
  return next;
}

export async function loadSavedLocations(): Promise<SavedPrayerLocation[]> {
  try {
    const raw = await AsyncStorage.getItem(SAVED_LOCATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.warn("Failed to load saved locations:", e);
    return [];
  }
}

export async function saveLocationEntry(
  input: Omit<SavedPrayerLocation, "id" | "savedAt"> & { id?: string },
): Promise<SavedPrayerLocation[]> {
  const existing = await loadSavedLocations();
  const latKey = Number(input.latitude).toFixed(2);
  const lngKey = Number(input.longitude).toFixed(2);
  const id = input.id || `loc_${latKey}_${lngKey}`;
  const deduped = existing.filter(
    (item) => item.id !== id && item.city.toLowerCase() !== input.city.toLowerCase(),
  );
  const entry: SavedPrayerLocation = {
    id,
    label: input.label || input.city,
    city: input.city,
    state: input.state,
    country: input.country,
    latitude: input.latitude,
    longitude: input.longitude,
    altitude: input.altitude ?? 0,
    timeZone: input.timeZone,
    savedAt: Date.now(),
  };
  const next = [entry, ...deduped].slice(0, MAX_SAVED_LOCATIONS);
  try {
    await AsyncStorage.setItem(SAVED_LOCATIONS_STORAGE_KEY, JSON.stringify(next));
  } catch (e) {
    console.warn("Failed to save location entry:", e);
  }
  return next;
}

export async function removeSavedLocation(id: string): Promise<SavedPrayerLocation[]> {
  const existing = await loadSavedLocations();
  const next = existing.filter((item) => item.id !== id);
  try {
    await AsyncStorage.setItem(SAVED_LOCATIONS_STORAGE_KEY, JSON.stringify(next));
  } catch (e) {
    console.warn("Failed to remove saved location:", e);
  }
  return next;
}

export function buildSavedLocationSettings(
  current: PrayerSettings,
  saved: SavedPrayerLocation,
): PrayerSettings {
  return {
    ...current,
    locationMode: "search",
    latitude: saved.latitude,
    longitude: saved.longitude,
    altitude: saved.altitude ?? 0,
    city: saved.city,
    state: saved.state,
    country: saved.country,
    timeZone: saved.timeZone,
  };
}

export const DEFAULT_QAZA_RECORD: QazaRecord = { fajr: 0, zuhr: 0, asr: 0, maghrib: 0, isha: 0 };

export async function loadQazaRecord(): Promise<QazaRecord> {
  try {
    const raw = await AsyncStorage.getItem(QAZA_STORAGE_KEY);
    if (raw) return { ...DEFAULT_QAZA_RECORD, ...JSON.parse(raw) };
  } catch (e) {
    console.warn("Failed to load Qaza record:", e);
  }
  return { ...DEFAULT_QAZA_RECORD };
}

export async function saveQazaRecord(record: QazaRecord): Promise<void> {
  try {
    await AsyncStorage.setItem(QAZA_STORAGE_KEY, JSON.stringify(record));
  } catch (e) {
    console.warn("Failed to save Qaza record:", e);
  }
}

export const QAZA_LOGS_STORAGE_KEY = "@msdl_qaza_history_logs";
export const QAZA_TARGET_STORAGE_KEY = "@msdl_qaza_daily_target";

export function formatLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function computeQazaChange(
  current: QazaRecord,
  key: keyof QazaRecord,
  delta: number,
): { next: QazaRecord; appliedDelta: number } {
  const prevVal = Math.max(0, Number(current[key] || 0));
  const nextVal = Math.max(0, prevVal + delta);
  const appliedDelta = nextVal - prevVal;
  return {
    next: { ...current, [key]: nextVal },
    appliedDelta,
  };
}

export async function loadQazaTarget(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(QAZA_TARGET_STORAGE_KEY);
    const parsed = raw ? parseInt(raw, 10) : NaN;
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 20) return parsed;
  } catch (e) {
    console.warn("Failed to load Qaza target:", e);
  }
  return 2;
}

export async function saveQazaTarget(target: number): Promise<number> {
  const clamped = Math.max(1, Math.min(20, Math.round(target) || 2));
  try {
    await AsyncStorage.setItem(QAZA_TARGET_STORAGE_KEY, String(clamped));
  } catch (e) {
    console.warn("Failed to save Qaza target:", e);
  }
  return clamped;
}

export interface QazaLogEntry {
  id: string;
  prayer: keyof QazaRecord;
  change: number; // -1 for completed (ada ki), +1 for missed added
  dateStr: string; // YYYY-MM-DD (device-local)
  timestamp: number;
}

export async function loadQazaLogs(): Promise<QazaLogEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(QAZA_LOGS_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn("Failed to load Qaza logs:", e);
  }
  return [];
}

export async function addQazaLog(prayer: keyof QazaRecord, change: number): Promise<QazaLogEntry[]> {
  const logs = await loadQazaLogs();
  if (!change) return logs;
  const now = new Date();
  const dateStr = formatLocalDateKey(now);
  const entry: QazaLogEntry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    prayer,
    change,
    dateStr,
    timestamp: now.getTime(),
  };
  const next = [entry, ...logs].slice(0, 60);
  try {
    await AsyncStorage.setItem(QAZA_LOGS_STORAGE_KEY, JSON.stringify(next));
  } catch (e) {
    console.warn("Failed to save Qaza log:", e);
  }
  return next;
}
