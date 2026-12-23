/**
 * appLock.ts
 * Enterprise Biometric (Fingerprint/Face ID) & 4-Digit PIN App Lock Engine
 * for Madrasatu-s-Salikat Lil Banat.
 *
 * Security design:
 * - Primary PIN verification material stored in platform SecureStore (Android Keystore / iOS Keychain)
 *   using per-record 128-bit random salt and PBKDF2-HMAC-SHA256 (10,000 iterations).
 * - Staged legacy migration from AsyncStorage (@mslb_app_lock_pin sha256 or plaintext) after verified unlock.
 * - Persistent lockout counter/timestamp stored in SecureStore across app restarts.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import SHA256 from 'crypto-js/sha256';
import {
  createPersistentLockoutManager,
  DEFAULT_LOCKOUT_DURATION_MS,
  DEFAULT_MAX_FAILED_ATTEMPTS,
  safeDeleteSecureItem,
  storeSecurePinRecord,
  verifyPinWithSecureMigration,
} from './pinSecurity';

const APP_LOCK_HASH_PREFIX = 'sha256:';

function hashLegacyAppPin(pin: string): string {
  return `${APP_LOCK_HASH_PREFIX}${SHA256(`suffah_app_lock_v1:${pin}`).toString()}`;
}

function verifyLegacyAppLockRecord(storedLegacy: string, enteredPin: string): boolean {
  if (!storedLegacy) return false;
  if (storedLegacy.startsWith(APP_LOCK_HASH_PREFIX)) {
    return storedLegacy === hashLegacyAppPin(enteredPin);
  }
  return enteredPin === storedLegacy;
}

// Safe dynamic access to expo-local-authentication with defensive fallback
let LocalAuth: typeof import('expo-local-authentication') | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  LocalAuth = require('expo-local-authentication');
} catch {
  LocalAuth = null;
}

export const APP_LOCK_ENABLED_KEY = '@mslb_app_lock_enabled';
export const APP_LOCK_PIN_KEY = '@mslb_app_lock_pin'; // Legacy AsyncStorage key (migrated & deleted)
export const APP_LOCK_BIOMETRIC_KEY = '@mslb_app_lock_biometric';
export const APP_LOCK_TIMEOUT_KEY = '@mslb_app_lock_timeout_ms';

export const APP_LOCK_SECURE_PIN_KEY = 'mslb_app_lock_pin_v2';
export const APP_LOCK_SECURE_LOCKOUT_KEY = 'mslb_app_lock_lockout_v2';

export const TIMEOUT_OPTIONS = [
  { label: 'Immediately on exit', value: 0 },
  { label: 'After 1 minute', value: 60 * 1000 },
  { label: 'After 5 minutes', value: 5 * 60 * 1000 },
] as const;

export interface BiometricCapabilities {
  hasHardware: boolean;
  isEnrolled: boolean;
  biometricType: 'FINGERPRINT' | 'FACIAL_RECOGNITION' | 'BIOMETRIC' | 'NONE';
}

// In-memory UI session lock state (persistent lockout is backed by SecureStore)
let _sessionUnlocked = false;
let _lastBackgroundTimestamp = 0;

const appLockLockout = createPersistentLockoutManager(
  APP_LOCK_SECURE_LOCKOUT_KEY,
  DEFAULT_MAX_FAILED_ATTEMPTS,
  DEFAULT_LOCKOUT_DURATION_MS
);

/**
 * Hydrates persisted lockout state from SecureStore into the synchronous UI cache.
 */
export async function hydrateAppLockSecurityState(): Promise<void> {
  await appLockLockout.hydrate();
}

/**
 * Checks if the device has biometric hardware and registered fingerprints/faces
 */
export async function checkBiometricCapabilities(): Promise<BiometricCapabilities> {
  if (!LocalAuth) {
    return { hasHardware: false, isEnrolled: false, biometricType: 'NONE' };
  }

  try {
    const hasHardware = await LocalAuth.hasHardwareAsync();
    const isEnrolled = hasHardware ? await LocalAuth.isEnrolledAsync() : false;
    let biometricType: BiometricCapabilities['biometricType'] = 'NONE';

    if (hasHardware) {
      const types = await LocalAuth.supportedAuthenticationTypesAsync();
      if (types.includes(LocalAuth.AuthenticationType.FACIAL_RECOGNITION)) {
        biometricType = 'FACIAL_RECOGNITION';
      } else if (types.includes(LocalAuth.AuthenticationType.FINGERPRINT)) {
        biometricType = 'FINGERPRINT';
      } else if (types.length > 0) {
        biometricType = 'BIOMETRIC';
      }
    }

    return { hasHardware, isEnrolled, biometricType };
  } catch {
    return { hasHardware: false, isEnrolled: false, biometricType: 'NONE' };
  }
}

/**
 * Triggers native system biometric prompt (Fingerprint / Face ID)
 */
export async function authenticateWithBiometrics(
  promptMessage = 'Verify your identity to unlock Madrasa Portal'
): Promise<{ success: boolean; error?: string }> {
  await appLockLockout.hydrate();
  if (appLockLockout.isLockedOut()) {
    return {
      success: false,
      error: `Too many failed attempts. Wait ${appLockLockout.getRemainingSeconds()}s.`,
    };
  }

  if (!LocalAuth) {
    return { success: false, error: 'Biometric hardware unavailable' };
  }

  try {
    const caps = await checkBiometricCapabilities();
    if (!caps.hasHardware || !caps.isEnrolled) {
      return { success: false, error: 'No biometrics registered on device' };
    }

    const result = await LocalAuth.authenticateAsync({
      promptMessage,
      cancelLabel: 'Use PIN',
      disableDeviceFallback: true, // We provide our own custom in-app 4-digit PIN fallback
    });

    if (result.success) {
      unlockSession();
      await appLockLockout.reset();
      return { success: true };
    }

    return { success: false, error: result.error || 'Authentication cancelled' };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Biometric authentication error';
    return { success: false, error: message };
  }
}

/**
 * Configuration & Persistence
 */
export async function isAppLockEnabled(): Promise<boolean> {
  try {
    const [val] = await Promise.all([
      AsyncStorage.getItem(APP_LOCK_ENABLED_KEY),
      appLockLockout.hydrate(),
    ]);
    return val === 'true';
  } catch {
    return false;
  }
}

export async function isBiometricEnabled(): Promise<boolean> {
  try {
    const val = await AsyncStorage.getItem(APP_LOCK_BIOMETRIC_KEY);
    return val === 'true';
  } catch {
    return false;
  }
}

export async function getLockTimeoutMs(): Promise<number> {
  try {
    const val = await AsyncStorage.getItem(APP_LOCK_TIMEOUT_KEY);
    return val !== null ? parseInt(val, 10) : 0;
  } catch {
    return 0;
  }
}

export async function saveAppLockConfig(
  pin: string,
  useBiometric: boolean,
  timeoutMs = 0
): Promise<{ success: boolean; error?: string }> {
  if (!pin || pin.length !== 4 || !/^\d{4}$/.test(pin)) {
    return { success: false, error: 'PIN must be exactly 4 digits' };
  }

  try {
    const stored = await storeSecurePinRecord(APP_LOCK_SECURE_PIN_KEY, 'app_lock', pin);
    if (!stored.success) {
      return { success: false, error: stored.error || 'Secure storage is unavailable on this device' };
    }

    await AsyncStorage.multiSet([
      [APP_LOCK_ENABLED_KEY, 'true'],
      [APP_LOCK_BIOMETRIC_KEY, useBiometric ? 'true' : 'false'],
      [APP_LOCK_TIMEOUT_KEY, timeoutMs.toString()],
    ]);
    await AsyncStorage.removeItem(APP_LOCK_PIN_KEY).catch(() => {});
    await appLockLockout.reset();
    _sessionUnlocked = true;
    return { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to save App Lock settings';
    return { success: false, error: message };
  }
}

export async function verifyAppPin(enteredPin: string): Promise<boolean> {
  if (!enteredPin || !/^\d{4}$/.test(enteredPin)) {
    // Preserve lockout enforcement even on malformed attempts when a lock exists
    await appLockLockout.hydrate();
    if (appLockLockout.isLockedOut()) return false;
  }

  try {
    const res = await verifyPinWithSecureMigration({
      purpose: 'app_lock',
      enteredPin,
      secureKey: APP_LOCK_SECURE_PIN_KEY,
      legacyAsyncKey: APP_LOCK_PIN_KEY,
      verifyLegacy: verifyLegacyAppLockRecord,
      allowWhenUnset: false,
      lockout: appLockLockout,
    });

    if (res.matched) {
      unlockSession();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function disableAppLock(): Promise<void> {
  try {
    await safeDeleteSecureItem(APP_LOCK_SECURE_PIN_KEY);
    await AsyncStorage.multiRemove([
      APP_LOCK_ENABLED_KEY,
      APP_LOCK_PIN_KEY,
      APP_LOCK_BIOMETRIC_KEY,
    ]);
    _sessionUnlocked = true;
    await appLockLockout.reset();
  } catch {
    // Ensure session isn't left locked if caller is resetting App Lock
  }
}

/**
 * Session State Management
 */
export function isSessionUnlocked(): boolean {
  return _sessionUnlocked;
}

export function unlockSession(): void {
  _sessionUnlocked = true;
}

export function lockSession(): void {
  _sessionUnlocked = false;
}

export function recordBackgroundTimestamp(): void {
  _lastBackgroundTimestamp = Date.now();
}

export async function shouldLockOnResume(): Promise<boolean> {
  const enabled = await isAppLockEnabled();
  if (!enabled) return false;

  if (_lastBackgroundTimestamp === 0) {
    return true;
  }

  const timeoutMs = await getLockTimeoutMs();
  const elapsed = Date.now() - _lastBackgroundTimestamp;
  return elapsed >= timeoutMs;
}

/**
 * Failed Attempts & Persistent Cooldown Lockout Protection
 */
export function isLockedOut(): boolean {
  return appLockLockout.isLockedOut();
}

export function getRemainingLockoutSeconds(): number {
  return appLockLockout.getRemainingSeconds();
}

export function recordFailedPinAttempt(): { isLockedOut: boolean; remainingSeconds: number } {
  return appLockLockout.recordFailureSyncMirror();
}

export function resetFailedAttempts(): void {
  appLockLockout.resetSyncMirror();
}

export async function clearAppLockSecretsOnSignOut(): Promise<void> {
  _sessionUnlocked = false;
  _lastBackgroundTimestamp = 0;
  try {
    await safeDeleteSecureItem(APP_LOCK_SECURE_PIN_KEY);
    await safeDeleteSecureItem('msdl_taharat_pin_v2');
    await safeDeleteSecureItem('msdl_taharat_lockout_v2');
    await appLockLockout.reset();
  } catch {
    // Non-fatal during sign-out cleanup
  }
}

/**
 * Simulates an app cold-restart in unit tests (clears only RAM state, preserves SecureStore).
 */
export function __simulateAppRestartForTests(): void {
  _sessionUnlocked = false;
  _lastBackgroundTimestamp = 0;
  appLockLockout.resetInMemoryOnlyForTests();
}
