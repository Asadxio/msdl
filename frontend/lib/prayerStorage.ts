import AsyncStorage from "@react-native-async-storage/async-storage";

export type LocationMode = "auto" | "search" | "manual";
export type PrayerHeroThemeId = "emerald" | "ivory" | "sapphire" | "olive";

export interface PrayerHeroThemeConfig {
  id: PrayerHeroThemeId;
  label: string;
  cardBg: string;
  surfaceBg: string;
  accent: string;
  textPrimary: string;
  textMuted: string;
  borderColor: string;
  pillBg: string;
  activeBg: string;
  btnText: string;
}

export const PRAYER_HERO_THEMES: Record<PrayerHeroThemeId, PrayerHeroThemeConfig> = {
  emerald: {
    id: "emerald",
    label: "Royal Emerald",
    cardBg: "#043C32",
    surfaceBg: "rgba(255,255,255,0.06)",
    accent: "#C6A15B",
    textPrimary: "#FFFFFF",
    textMuted: "rgba(255,255,255,0.78)",
    borderColor: "rgba(198, 161, 91, 0.35)",
    pillBg: "rgba(198, 161, 91, 0.16)",
    activeBg: "rgba(198, 161, 91, 0.25)",
    btnText: "#043C32",
  },
  ivory: {
    id: "ivory",
    label: "Warm Ivory",
    cardBg: "#FBF7EE",
    surfaceBg: "#F3ECDC",
    accent: "#0D5C46",
    textPrimary: "#132A22",
    textMuted: "#55685F",
    borderColor: "rgba(180, 140, 62, 0.45)",
    pillBg: "rgba(13, 92, 70, 0.08)",
    activeBg: "rgba(13, 92, 70, 0.14)",
    btnText: "#FFFFFF",
  },
  sapphire: {
    id: "sapphire",
    label: "Night Sapphire",
    cardBg: "#0F1B33",
    surfaceBg: "rgba(255,255,255,0.07)",
    accent: "#E0B96B",
    textPrimary: "#F8FAFC",
    textMuted: "rgba(226,232,240,0.78)",
    borderColor: "rgba(224, 185, 107, 0.35)",
    pillBg: "rgba(224, 185, 107, 0.16)",
    activeBg: "rgba(224, 185, 107, 0.24)",
    btnText: "#0F1B33",
  },
  olive: {
    id: "olive",
    label: "Classic Olive",
    cardBg: "#1F2E23",
    surfaceBg: "rgba(255,255,255,0.06)",
    accent: "#D4AF37",
    textPrimary: "#FFFFFF",
    textMuted: "rgba(255,255,255,0.78)",
    borderColor: "rgba(212, 175, 55, 0.35)",
    pillBg: "rgba(212, 175, 55, 0.16)",
    activeBg: "rgba(212, 175, 55, 0.24)",
    btnText: "#1F2E23",
  },
};

export interface PrayerSettings {
  locationMode: LocationMode;
  latitude: number;
  longitude: number;
  altitude?: number;
  city: string;
  state: string;
  country: string;
  method: "auto" | "muslimWorldLeague" | "egyptian" | "karachi" | "ummAlQura" | "northAmerica";
  shafaqType?: "ahmar" | "abyad";
  asrFactor?: 1 | 2;
  heroTheme?: PrayerHeroThemeId;
}

export interface QazaRecord {
  fajr: number;
  zuhr: number;
  asr: number;
  maghrib: number;
  isha: number;
}

const PRAYER_SETTINGS_KEY = "prayer_settings_v4";
export const QAZA_STORAGE_KEY = "@msdl_qaza_namaz_record";

export const DEFAULT_PRAYER_SETTINGS: PrayerSettings = {
  locationMode: "auto",
  latitude: 21.4225,
  longitude: 39.8262,
  altitude: 0,
  city: "Location unavailable",
  state: "Permission needed",
  country: "Saudi Arabia",
  method: "auto",
  shafaqType: "abyad",
  asrFactor: 2,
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

export interface QazaLogEntry {
  id: string;
  prayer: keyof QazaRecord;
  change: number; // -1 for completed (ada ki), +1 for missed added
  dateStr: string; // YYYY-MM-DD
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
  try {
    const existing = await loadQazaLogs();
    const now = new Date();
    const dateStr = now.toISOString().split("T")[0];
    const newEntry: QazaLogEntry = {
      id: `qaza_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      prayer,
      change,
      dateStr,
      timestamp: Date.now(),
    };
    // Keep last 100 entries
    const updated = [newEntry, ...existing].slice(0, 100);
    await AsyncStorage.setItem(QAZA_LOGS_STORAGE_KEY, JSON.stringify(updated));
    return updated;
  } catch (e) {
    console.warn("Failed to save Qaza log entry:", e);
    return [];
  }
}
