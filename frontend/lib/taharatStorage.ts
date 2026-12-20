import AsyncStorage from '@react-native-async-storage/async-storage';
import CryptoJS from 'crypto-js';
import { CycleEntry, UserHabit } from './taharatCalculator';
import {
  createPersistentLockoutManager,
  DEFAULT_LOCKOUT_DURATION_MS,
  DEFAULT_MAX_FAILED_ATTEMPTS,
  hasStoredPinRecord,
  safeDeleteSecureItem,
  storeSecurePinRecord,
  verifyPinWithSecureMigration,
} from './pinSecurity';

const TAHARAT_LEGACY_PIN_SALT = 'suffah_taharat_pin_v2:';

function hashLegacyTaharatPin(pin: string): string {
  return `sha256:${CryptoJS.SHA256(TAHARAT_LEGACY_PIN_SALT + pin).toString()}`;
}

function verifyLegacyTaharatRecord(storedLegacy: string, enteredPin: string): boolean {
  if (!storedLegacy) return false;
  if (storedLegacy.startsWith('sha256:')) {
    return storedLegacy === hashLegacyTaharatPin(enteredPin);
  }
  return storedLegacy === enteredPin;
}

export const TAHARAT_DATA_STORAGE_KEY = '@msdl_taharat_secure_entries';
export const TAHARAT_HABIT_STORAGE_KEY = '@msdl_taharat_habit_settings';
export const TAHARAT_QADHA_STORAGE_KEY = '@msdl_taharat_qadha_fasts';
export const TAHARAT_PIN_STORAGE_KEY = '@msdl_taharat_security_pin'; // Legacy AsyncStorage key (migrated & deleted)
export const TAHARAT_PIN_CONFIGURED_KEY = '@msdl_taharat_pin_configured'; // Non-sensitive presence sentinel
export const TAHARAT_GHUSL_REMINDER_KEY = '@msdl_taharat_ghusl_reminder';
export const TAHARAT_NAMAZ_PREFIX = '@msdl_taharat_namaz_';

export const TAHARAT_SECURE_PIN_KEY = 'msdl_taharat_pin_v2';
export const TAHARAT_SECURE_LOCKOUT_KEY = 'msdl_taharat_lockout_v2';

const taharatLockout = createPersistentLockoutManager(
  TAHARAT_SECURE_LOCKOUT_KEY,
  DEFAULT_MAX_FAILED_ATTEMPTS,
  DEFAULT_LOCKOUT_DURATION_MS
);

export interface DailyNamazRecord {
  date: string; // YYYY-MM-DD
  fajr: boolean;
  dhuhr: boolean;
  asr: boolean;
  maghrib: boolean;
  isha: boolean;
}

export type NamazPrayerKey = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export interface TaharatStoragePayload {
  entries: CycleEntry[];
  habit: UserHabit;
  qadhaFastsTotal: number;
  qadhaFastsCompleted: number;
  hasPin: boolean;
  ghuslReminderEnabled: boolean;
}

export async function loadTaharatData(): Promise<TaharatStoragePayload> {
  let hasPin = false;
  try {
    hasPin = await hasStoredPinRecord({
      secureKey: TAHARAT_SECURE_PIN_KEY,
      legacyAsyncKey: TAHARAT_PIN_STORAGE_KEY,
      configuredFlagKey: TAHARAT_PIN_CONFIGURED_KEY,
    });
    await taharatLockout.hydrate();
  } catch {
    hasPin = false;
  }

  try {
    const [entriesRaw, habitRaw, qadhaRaw, ghuslRaw] = await Promise.all([
      AsyncStorage.getItem(TAHARAT_DATA_STORAGE_KEY),
      AsyncStorage.getItem(TAHARAT_HABIT_STORAGE_KEY),
      AsyncStorage.getItem(TAHARAT_QADHA_STORAGE_KEY),
      AsyncStorage.getItem(TAHARAT_GHUSL_REMINDER_KEY),
    ]);

    const entries: CycleEntry[] = entriesRaw ? JSON.parse(entriesRaw) : [];
    const habit: UserHabit = habitRaw ? JSON.parse(habitRaw) : { haizDays: 7, tuhrDays: 21, nifasDays: 40 };
    const qadha = qadhaRaw ? JSON.parse(qadhaRaw) : { total: 0, completed: 0 };
    const ghuslReminderEnabled = ghuslRaw !== null ? JSON.parse(ghuslRaw) : true; // default true

    return {
      entries: Array.isArray(entries) ? entries : [],
      habit,
      qadhaFastsTotal: qadha.total || 0,
      qadhaFastsCompleted: qadha.completed || 0,
      hasPin,
      ghuslReminderEnabled: !!ghuslReminderEnabled,
    };
  } catch {
    console.warn('[TaharatStorage] Failed to load secure data');
    return {
      entries: [],
      habit: { haizDays: 7, tuhrDays: 21, nifasDays: 40 },
      qadhaFastsTotal: 0,
      qadhaFastsCompleted: 0,
      hasPin,
      ghuslReminderEnabled: true,
    };
  }
}

export async function saveCycleEntry(entry: CycleEntry): Promise<CycleEntry[]> {
  const current = await loadTaharatData();
  const existingIdx = current.entries.findIndex((e) => e.id === entry.id);
  let updated: CycleEntry[];

  if (existingIdx >= 0) {
    updated = [...current.entries];
    updated[existingIdx] = entry;
  } else {
    updated = [entry, ...current.entries];
  }

  await AsyncStorage.setItem(TAHARAT_DATA_STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export async function endActiveCycle(cycleId: string, endDateIso: string): Promise<CycleEntry[]> {
  const current = await loadTaharatData();
  const updated = current.entries.map((e) => {
    if (e.id === cycleId) {
      return { ...e, endDate: endDateIso };
    }
    return e;
  });

  await AsyncStorage.setItem(TAHARAT_DATA_STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export async function deleteCycleEntry(id: string): Promise<CycleEntry[]> {
  const current = await loadTaharatData();
  const updated = current.entries.filter((e) => e.id !== id);
  await AsyncStorage.setItem(TAHARAT_DATA_STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export async function saveTaharatHabit(habit: UserHabit): Promise<void> {
  await AsyncStorage.setItem(TAHARAT_HABIT_STORAGE_KEY, JSON.stringify(habit));
}

export async function updateQadhaFasts(total: number, completed: number): Promise<void> {
  await AsyncStorage.setItem(
    TAHARAT_QADHA_STORAGE_KEY,
    JSON.stringify({ total: Math.max(0, total), completed: Math.max(0, completed) })
  );
}

export async function verifyTaharatPin(pin: string): Promise<boolean> {
  try {
    const res = await verifyPinWithSecureMigration({
      purpose: 'taharat_pin',
      enteredPin: pin,
      secureKey: TAHARAT_SECURE_PIN_KEY,
      legacyAsyncKey: TAHARAT_PIN_STORAGE_KEY,
      configuredFlagKey: TAHARAT_PIN_CONFIGURED_KEY,
      verifyLegacy: verifyLegacyTaharatRecord,
      allowWhenUnset: true,
      lockout: taharatLockout,
    });
    return res.matched;
  } catch {
    return false;
  }
}

export async function setTaharatPin(pin: string | null): Promise<void> {
  if (!pin) {
    const deleted = await safeDeleteSecureItem(TAHARAT_SECURE_PIN_KEY);
    const stillExists = deleted
      ? false
      : await hasStoredPinRecord({
          secureKey: TAHARAT_SECURE_PIN_KEY,
          legacyAsyncKey: TAHARAT_PIN_STORAGE_KEY,
        });
    if (!deleted && stillExists) {
      throw new Error('Unable to remove Taharat PIN from secure storage');
    }
    await AsyncStorage.removeItem(TAHARAT_PIN_STORAGE_KEY);
    await AsyncStorage.removeItem(TAHARAT_PIN_CONFIGURED_KEY);
    await taharatLockout.reset();
    return;
  }

  const stored = await storeSecurePinRecord(TAHARAT_SECURE_PIN_KEY, 'taharat_pin', pin);
  if (!stored.success) {
    throw new Error(stored.error || 'Unable to store Taharat PIN in secure storage');
  }

  await AsyncStorage.setItem(TAHARAT_PIN_CONFIGURED_KEY, 'true');
  await AsyncStorage.removeItem(TAHARAT_PIN_STORAGE_KEY).catch(() => {});
  await taharatLockout.reset();
}

export function isTaharatLockedOut(): boolean {
  return taharatLockout.isLockedOut();
}

export function getTaharatRemainingLockoutSeconds(): number {
  return taharatLockout.getRemainingSeconds();
}

export function resetTaharatFailedAttempts(): void {
  taharatLockout.resetSyncMirror();
}

export function __simulateTaharatRestartForTests(): void {
  taharatLockout.resetInMemoryOnlyForTests();
}

export async function setGhuslReminderEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(TAHARAT_GHUSL_REMINDER_KEY, JSON.stringify(enabled));
}

export function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export async function loadTodayNamazRecord(dateStr?: string): Promise<DailyNamazRecord> {
  const targetDate = dateStr || getTodayDateString();
  const key = `${TAHARAT_NAMAZ_PREFIX}${targetDate}`;
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw) {
      return JSON.parse(raw);
    }
  } catch (err) {
    console.warn('[TaharatStorage] Error loading namaz record:', err);
  }
  return {
    date: targetDate,
    fajr: false,
    dhuhr: false,
    asr: false,
    maghrib: false,
    isha: false,
  };
}

export async function toggleNamazPrayer(
  prayer: NamazPrayerKey,
  dateStr?: string
): Promise<DailyNamazRecord> {
  const current = await loadTodayNamazRecord(dateStr);
  const updated: DailyNamazRecord = {
    ...current,
    [prayer]: !current[prayer],
  };
  const key = `${TAHARAT_NAMAZ_PREFIX}${updated.date}`;
  await AsyncStorage.setItem(key, JSON.stringify(updated));
  return updated;
}
