/**
 * pinSecurity.ts
 * Shared hardware-backed PIN security primitives for AppLock and Taharat Tracker:
 * - Native CSPRNG salt generation via expo-crypto (no Math.random fallback)
 * - Domain-separated PBKDF2-HMAC-SHA256 key derivation (10,000 iterations)
 * - Hardware Keystore / Keychain persistence via expo-secure-store
 * - Staged legacy PIN migration (verify old -> store v2 -> verify v2 -> delete old)
 * - Persistent lockout with defensive clock-tampering & corruption recovery
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import CryptoJS from 'crypto-js';
import * as ExpoCrypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { deriveNativePbkdf2Sha256Async } from '../modules/suffah-pin-kdf';

export type PinPurpose = 'app_lock' | 'taharat_pin';

export const DEFAULT_PBKDF2_ITERATIONS = 10_000;
export const MIN_PBKDF2_ITERATIONS = 1_000;
export const MAX_PBKDF2_ITERATIONS = 50_000;
export const PIN_SALT_BYTE_LENGTH = 16;
export const PIN_DERIVED_KEY_BYTES = 32;

export const DEFAULT_MAX_FAILED_ATTEMPTS = 5;
export const DEFAULT_LOCKOUT_DURATION_MS = 30 * 1000;

export interface SecurePinRecordV2 {
  v: 2;
  alg: 'pbkdf2-sha256';
  purpose: PinPurpose;
  iter: number;
  salt: string;
  hash: string;
  createdAt: number;
}

export interface PersistentLockoutState {
  failedAttempts: number;
  lockoutUntil: number;
  lastAttemptAt: number;
}

export interface SecureReadResult {
  ok: boolean;
  value: string | null;
}

export interface SecurePinVerificationResult {
  matched: boolean;
  lockedOut: boolean;
  remainingSeconds: number;
  migrated: boolean;
  corrupted: boolean;
  storageError: boolean;
}

function getSecureStoreWriteOptions(): SecureStore.SecureStoreOptions | undefined {
  if (typeof SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY === 'number') {
    return { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
  }
  return undefined;
}

/**
 * Checks whether native SecureStore appears usable in this runtime.
 */
export async function isSecureStorageAvailable(): Promise<boolean> {
  try {
    if (typeof SecureStore.isAvailableAsync === 'function') {
      return await SecureStore.isAvailableAsync();
    }
    return (
      typeof SecureStore.getItemAsync === 'function' &&
      typeof SecureStore.setItemAsync === 'function'
    );
  } catch {
    return false;
  }
}

export async function safeGetSecureItem(key: string): Promise<SecureReadResult> {
  try {
    const available = await isSecureStorageAvailable();
    if (!available) {
      return { ok: false, value: null };
    }
    const value = await SecureStore.getItemAsync(key);
    return { ok: true, value: value ?? null };
  } catch {
    return { ok: false, value: null };
  }
}

export async function safeSetSecureItem(key: string, value: string): Promise<boolean> {
  try {
    const available = await isSecureStorageAvailable();
    if (!available) {
      return false;
    }
    const opts = getSecureStoreWriteOptions();
    await SecureStore.setItemAsync(key, value, opts);
    return true;
  } catch {
    return false;
  }
}

export async function safeDeleteSecureItem(key: string): Promise<boolean> {
  try {
    const available = await isSecureStorageAvailable();
    if (!available) {
      return false;
    }
    await SecureStore.deleteItemAsync(key);
    return true;
  } catch {
    return false;
  }
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * Generates a 128-bit cryptographic random salt using expo-crypto native CSPRNG.
 * Falls back only to WebCrypto getRandomValues when expo-crypto is unavailable.
 */
export async function generateRandomSaltHex(byteLength = PIN_SALT_BYTE_LENGTH): Promise<string> {
  if (typeof ExpoCrypto.getRandomBytesAsync === 'function') {
    const bytes = await ExpoCrypto.getRandomBytesAsync(byteLength);
    if (bytes && bytes.length === byteLength) {
      return bytesToHex(bytes);
    }
  }

  const webCrypto = typeof globalThis !== 'undefined' ? (globalThis as { crypto?: Crypto }).crypto : undefined;
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(byteLength);
    webCrypto.getRandomValues(bytes);
    return bytesToHex(bytes);
  }

  throw new Error('Cryptographically secure random salt generator unavailable');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/**
 * Derives a 256-bit PBKDF2-HMAC-SHA256 digest bound to PIN purpose and per-record salt.
 * Synchronous fallback retained for unit-test compatibility and environments without native/WebCrypto KDF.
 */
export function derivePinDigestHex(
  pin: string,
  purpose: PinPurpose,
  saltHex: string,
  iterations = DEFAULT_PBKDF2_ITERATIONS
): string {
  const safeIterations = Math.min(
    MAX_PBKDF2_ITERATIONS,
    Math.max(MIN_PBKDF2_ITERATIONS, Math.floor(iterations))
  );
  const saltWords = CryptoJS.enc.Hex.parse(saltHex);
  const derived = CryptoJS.PBKDF2(`suffah_pin_v2:${purpose}:${pin}`, saltWords, {
    keySize: 256 / 32,
    iterations: safeIterations,
    hasher: CryptoJS.algo.SHA256,
  });
  return derived.toString(CryptoJS.enc.Hex);
}

/**
 * Non-blocking asynchronous PBKDF2-HMAC-SHA256 derivation:
 * 1. Native SuffahPinKdf Expo module (Android JCE / iOS CommonCrypto on background worker thread)
 * 2. Native WebCrypto SubtleCrypto PBKDF2 (Web / Node runtimes)
 * 3. Synchronous CryptoJS fallback ONLY when native/WebCrypto implementations are absent
 */
export async function derivePinDigestHexAsync(
  pin: string,
  purpose: PinPurpose,
  saltHex: string,
  iterations = DEFAULT_PBKDF2_ITERATIONS
): Promise<string> {
  const safeIterations = Math.min(
    MAX_PBKDF2_ITERATIONS,
    Math.max(MIN_PBKDF2_ITERATIONS, Math.floor(iterations))
  );
  const domainInput = `suffah_pin_v2:${purpose}:${pin}`;

  const t0 = Date.now();
  try {
    const nativeHex = await deriveNativePbkdf2Sha256Async(
      domainInput,
      saltHex,
      safeIterations,
      PIN_DERIVED_KEY_BYTES
    );
    if (nativeHex && /^[0-9a-f]{64}$/i.test(nativeHex)) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.info(`[PinKDF] backend=native iterations=${safeIterations} durationMs=${Date.now() - t0}`);
      }
      return nativeHex.toLowerCase();
    }
  } catch (err) {
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.warn('[PinKDF] native backend failed, falling back:', err instanceof Error ? err.message : 'unknown');
    }
    // Fall through to WebCrypto / JS compatibility fallback
  }

  const subtle =
    typeof globalThis !== 'undefined'
      ? (globalThis as { crypto?: { subtle?: SubtleCrypto } }).crypto?.subtle
      : undefined;
  if (
    subtle &&
    typeof TextEncoder !== 'undefined' &&
    typeof subtle.importKey === 'function' &&
    typeof subtle.deriveBits === 'function'
  ) {
    try {
      const baseKey = await subtle.importKey(
        'raw',
        new TextEncoder().encode(domainInput) as BufferSource,
        { name: 'PBKDF2' },
        false,
        ['deriveBits']
      );
      const bits = await subtle.deriveBits(
        {
          name: 'PBKDF2',
          hash: 'SHA-256',
          salt: hexToBytes(saltHex) as BufferSource,
          iterations: safeIterations,
        },
        baseKey,
        PIN_DERIVED_KEY_BYTES * 8
      );
      return bytesToHex(new Uint8Array(bits));
    } catch {
      // Fall through to synchronous JS fallback
    }
  }

  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.info(`[PinKDF] backend=cryptojs_fallback iterations=${safeIterations} durationMs=${Date.now() - t0}`);
  }
  return derivePinDigestHex(pin, purpose, saltHex, safeIterations).toLowerCase();
}

/**
 * Constant-time hex string equality check to prevent byte-by-byte short-circuit timing.
 */
export function timingSafeEqualHex(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

export function parseSecurePinRecord(
  raw: string | null | undefined,
  expectedPurpose: PinPurpose
): SecurePinRecordV2 | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SecurePinRecordV2> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.v !== 2 || parsed.alg !== 'pbkdf2-sha256') return null;
    if (parsed.purpose !== expectedPurpose) return null;
    if (
      typeof parsed.iter !== 'number' ||
      !Number.isInteger(parsed.iter) ||
      parsed.iter < MIN_PBKDF2_ITERATIONS ||
      parsed.iter > MAX_PBKDF2_ITERATIONS
    ) {
      return null;
    }
    if (typeof parsed.salt !== 'string' || !/^[0-9a-f]{32,128}$/i.test(parsed.salt)) {
      return null;
    }
    if (typeof parsed.hash !== 'string' || !/^[0-9a-f]{64}$/i.test(parsed.hash)) {
      return null;
    }
    return {
      v: 2,
      alg: 'pbkdf2-sha256',
      purpose: parsed.purpose,
      iter: parsed.iter,
      salt: parsed.salt.toLowerCase(),
      hash: parsed.hash.toLowerCase(),
      createdAt: typeof parsed.createdAt === 'number' && Number.isFinite(parsed.createdAt) ? parsed.createdAt : 0,
    };
  } catch {
    return null;
  }
}

export function verifyV2Record(record: SecurePinRecordV2, enteredPin: string): boolean {
  const candidate = derivePinDigestHex(enteredPin, record.purpose, record.salt, record.iter).toLowerCase();
  return timingSafeEqualHex(candidate, record.hash);
}

export async function verifyV2RecordAsync(
  record: SecurePinRecordV2,
  enteredPin: string
): Promise<boolean> {
  const candidate = (
    await derivePinDigestHexAsync(enteredPin, record.purpose, record.salt, record.iter)
  ).toLowerCase();
  return timingSafeEqualHex(candidate, record.hash);
}

/**
 * Generates a fresh random-salted PBKDF2 record, persists it to SecureStore,
 * and reads it back to verify integrity before returning success.
 */
export async function storeSecurePinRecord(
  secureKey: string,
  purpose: PinPurpose,
  pin: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const salt = await generateRandomSaltHex(PIN_SALT_BYTE_LENGTH);
    const hash = (
      await derivePinDigestHexAsync(pin, purpose, salt, DEFAULT_PBKDF2_ITERATIONS)
    ).toLowerCase();
    const record: SecurePinRecordV2 = {
      v: 2,
      alg: 'pbkdf2-sha256',
      purpose,
      iter: DEFAULT_PBKDF2_ITERATIONS,
      salt,
      hash,
      createdAt: Date.now(),
    };

    const wrote = await safeSetSecureItem(secureKey, JSON.stringify(record));
    if (!wrote) {
      return { success: false, error: 'Secure storage is unavailable on this device' };
    }

    const readBack = await safeGetSecureItem(secureKey);
    if (!readBack.ok || !readBack.value) {
      return { success: false, error: 'Failed to verify stored PIN in secure storage' };
    }

    const verifiedRecord = parseSecurePinRecord(readBack.value, purpose);
    if (!verifiedRecord || !(await verifyV2RecordAsync(verifiedRecord, pin))) {
      return { success: false, error: 'Stored PIN integrity verification failed' };
    }

    return { success: true };
  } catch {
    return { success: false, error: 'Unable to store PIN in secure storage' };
  }
}

function emptyLockoutState(): PersistentLockoutState {
  return { failedAttempts: 0, lockoutUntil: 0, lastAttemptAt: 0 };
}

export function sanitizeLockoutState(
  raw: string | null | undefined,
  now: number,
  durationMs: number,
  maxAttempts: number
): { state: PersistentLockoutState; needsRewrite: boolean } {
  if (!raw) {
    return { state: emptyLockoutState(), needsRewrite: false };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<PersistentLockoutState> | null;
    if (!parsed || typeof parsed !== 'object') {
      return { state: emptyLockoutState(), needsRewrite: true };
    }

    const rawAttempts = parsed.failedAttempts;
    const rawUntil = parsed.lockoutUntil;
    const rawLast = parsed.lastAttemptAt;

    if (
      typeof rawAttempts !== 'number' ||
      !Number.isFinite(rawAttempts) ||
      rawAttempts < 0 ||
      typeof rawUntil !== 'number' ||
      !Number.isFinite(rawUntil) ||
      rawUntil < 0
    ) {
      return { state: emptyLockoutState(), needsRewrite: true };
    }

    let failedAttempts = Math.min(Math.floor(rawAttempts), maxAttempts);
    let lockoutUntil = Math.floor(rawUntil);
    let lastAttemptAt =
      typeof rawLast === 'number' && Number.isFinite(rawLast) && rawLast >= 0 ? Math.floor(rawLast) : 0;
    let needsRewrite = false;

    // Protect against expired lockout remaining stuck
    if (lockoutUntil > 0 && now >= lockoutUntil) {
      return { state: emptyLockoutState(), needsRewrite: true };
    }

    // Protect against backward device clock jumps extending lockout indefinitely
    if (lockoutUntil > 0 && lockoutUntil - now > durationMs) {
      lockoutUntil = now + durationMs;
      needsRewrite = true;
    }

    // Protect against future-dated attempt timestamps when clock moves backward
    if (lastAttemptAt > now + 5_000) {
      lastAttemptAt = now;
      needsRewrite = true;
    }

    // Normalize inconsistent state where max attempts reached without an active lockout timestamp
    if (failedAttempts >= maxAttempts && lockoutUntil === 0) {
      failedAttempts = 0;
      needsRewrite = true;
    }

    return { state: { failedAttempts, lockoutUntil, lastAttemptAt }, needsRewrite };
  } catch {
    // Corrupted JSON must reset cleanly rather than creating a permanent lockout
    return { state: emptyLockoutState(), needsRewrite: true };
  }
}

export interface PersistentLockoutController {
  hydrate: () => Promise<PersistentLockoutState>;
  isLockedOut: () => boolean;
  getRemainingSeconds: () => number;
  getFailedAttempts: () => number;
  recordFailure: () => Promise<{ isLockedOut: boolean; remainingSeconds: number }>;
  recordFailureSyncMirror: () => { isLockedOut: boolean; remainingSeconds: number };
  reset: () => Promise<void>;
  resetSyncMirror: () => void;
  resetInMemoryOnlyForTests: () => void;
}

export function createPersistentLockoutManager(
  secureKey: string,
  maxAttempts = DEFAULT_MAX_FAILED_ATTEMPTS,
  durationMs = DEFAULT_LOCKOUT_DURATION_MS
): PersistentLockoutController {
  let state: PersistentLockoutState = emptyLockoutState();
  let hydrated = false;
  let pendingWrite: Promise<unknown> = Promise.resolve();

  function enqueueWrite(op: () => Promise<unknown>): Promise<void> {
    const next = pendingWrite.then(op, op).catch(() => {});
    pendingWrite = next;
    return next as Promise<void>;
  }

  function normalizeMemoryLockout(now = Date.now()): void {
    if (state.lockoutUntil > 0 && state.lockoutUntil - now > durationMs) {
      state = { ...state, lockoutUntil: now + durationMs };
    }
    if (state.lockoutUntil > 0 && now >= state.lockoutUntil) {
      state = emptyLockoutState();
    }
  }

  async function persistCurrentState(snapshot: PersistentLockoutState): Promise<void> {
    if (snapshot.failedAttempts === 0 && snapshot.lockoutUntil === 0) {
      await safeDeleteSecureItem(secureKey);
    } else {
      await safeSetSecureItem(secureKey, JSON.stringify(snapshot));
    }
  }

  return {
    async hydrate(): Promise<PersistentLockoutState> {
      await pendingWrite.catch(() => {});
      const now = Date.now();
      const readRes = await safeGetSecureItem(secureKey);

      if (readRes.ok) {
        if (readRes.value === null) {
          if (!hydrated) {
            state = emptyLockoutState();
          } else {
            normalizeMemoryLockout(now);
          }
        } else {
          const { state: parsed, needsRewrite } = sanitizeLockoutState(
            readRes.value,
            now,
            durationMs,
            maxAttempts
          );
          state = parsed;
          if (needsRewrite) {
            void enqueueWrite(() => persistCurrentState(parsed));
          }
        }
      } else {
        normalizeMemoryLockout(now);
      }

      hydrated = true;
      return { ...state };
    },

    isLockedOut(): boolean {
      normalizeMemoryLockout(Date.now());
      return state.lockoutUntil > Date.now();
    },

    getRemainingSeconds(): number {
      const now = Date.now();
      normalizeMemoryLockout(now);
      if (state.lockoutUntil <= now) return 0;
      return Math.ceil((state.lockoutUntil - now) / 1000);
    },

    getFailedAttempts(): number {
      normalizeMemoryLockout(Date.now());
      return state.failedAttempts;
    },

    recordFailureSyncMirror(): { isLockedOut: boolean; remainingSeconds: number } {
      const now = Date.now();
      normalizeMemoryLockout(now);
      const nextAttempts = state.failedAttempts + 1;
      if (nextAttempts >= maxAttempts) {
        state = {
          failedAttempts: nextAttempts,
          lockoutUntil: now + durationMs,
          lastAttemptAt: now,
        };
        hydrated = true;
        const snapshot = { ...state };
        void enqueueWrite(() => persistCurrentState(snapshot));
        return { isLockedOut: true, remainingSeconds: Math.ceil(durationMs / 1000) };
      }

      state = {
        failedAttempts: nextAttempts,
        lockoutUntil: 0,
        lastAttemptAt: now,
      };
      hydrated = true;
      const snapshot = { ...state };
      void enqueueWrite(() => persistCurrentState(snapshot));
      return { isLockedOut: false, remainingSeconds: 0 };
    },

    async recordFailure(): Promise<{ isLockedOut: boolean; remainingSeconds: number }> {
      await this.hydrate();
      const result = this.recordFailureSyncMirror();
      await pendingWrite.catch(() => {});
      return result;
    },

    resetSyncMirror(): void {
      state = emptyLockoutState();
      hydrated = true;
      void enqueueWrite(() => safeDeleteSecureItem(secureKey));
    },

    async reset(): Promise<void> {
      state = emptyLockoutState();
      hydrated = true;
      await enqueueWrite(() => safeDeleteSecureItem(secureKey));
    },

    resetInMemoryOnlyForTests(): void {
      state = emptyLockoutState();
      hydrated = false;
    },
  };
}

export interface StagedVerifyParams {
  purpose: PinPurpose;
  enteredPin: string;
  secureKey: string;
  legacyAsyncKey: string;
  configuredFlagKey?: string;
  verifyLegacy: (legacyValue: string, enteredPin: string) => boolean;
  allowWhenUnset: boolean;
  lockout: PersistentLockoutController;
}

/**
 * Verifies a PIN with staged migration from legacy AsyncStorage to SecureStore:
 * 1. Enforce persistent lockout first.
 * 2. Prefer verified v2 PBKDF2 record in SecureStore (and self-heal any leftover legacy key).
 * 3. Fall back to legacy AsyncStorage verification if SecureStore has no valid v2 record yet.
 * 4. On successful legacy verification: store v2 in SecureStore, read-back verify, ONLY THEN remove legacy key.
 * 5. Never fail open on storage read error or corrupted SecureStore record.
 */
export async function verifyPinWithSecureMigration(
  params: StagedVerifyParams
): Promise<SecurePinVerificationResult> {
  const {
    purpose,
    enteredPin,
    secureKey,
    legacyAsyncKey,
    configuredFlagKey,
    verifyLegacy,
    allowWhenUnset,
    lockout,
  } = params;

  await lockout.hydrate();
  if (lockout.isLockedOut()) {
    return {
      matched: false,
      lockedOut: true,
      remainingSeconds: lockout.getRemainingSeconds(),
      migrated: false,
      corrupted: false,
      storageError: false,
    };
  }

  const secRes = await safeGetSecureItem(secureKey);
  let legacyVal: string | null = null;
  let legacyReadOk = true;
  try {
    legacyVal = await AsyncStorage.getItem(legacyAsyncKey);
  } catch {
    legacyReadOk = false;
  }

  if (secRes.ok && secRes.value !== null) {
    const v2 = parseSecurePinRecord(secRes.value, purpose);
    if (v2) {
      if (await verifyV2RecordAsync(v2, enteredPin)) {
        await lockout.reset();
        if (legacyVal !== null) {
          await AsyncStorage.removeItem(legacyAsyncKey).catch(() => {});
        }
        if (configuredFlagKey) {
          await AsyncStorage.setItem(configuredFlagKey, 'true').catch(() => {});
        }
        return {
          matched: true,
          lockedOut: false,
          remainingSeconds: 0,
          migrated: false,
          corrupted: false,
          storageError: false,
        };
      }

      const fail = await lockout.recordFailure();
      return {
        matched: false,
        lockedOut: fail.isLockedOut,
        remainingSeconds: fail.remainingSeconds,
        migrated: false,
        corrupted: false,
        storageError: false,
      };
    }

    // Corrupted SecureStore record: try valid legacy record if still present before failing closed
    if (legacyVal && verifyLegacy(legacyVal, enteredPin)) {
      await lockout.reset();
      const remigrated = await storeSecurePinRecord(secureKey, purpose, enteredPin);
      if (remigrated.success) {
        await AsyncStorage.removeItem(legacyAsyncKey).catch(() => {});
        if (configuredFlagKey) {
          await AsyncStorage.setItem(configuredFlagKey, 'true').catch(() => {});
        }
      }
      return {
        matched: true,
        lockedOut: false,
        remainingSeconds: 0,
        migrated: remigrated.success,
        corrupted: true,
        storageError: false,
      };
    }

    if (legacyVal) {
      const fail = await lockout.recordFailure();
      return {
        matched: false,
        lockedOut: fail.isLockedOut,
        remainingSeconds: fail.remainingSeconds,
        migrated: false,
        corrupted: true,
        storageError: false,
      };
    }

    return {
      matched: false,
      lockedOut: false,
      remainingSeconds: 0,
      migrated: false,
      corrupted: true,
      storageError: false,
    };
  }

  // Either SecureStore has no v2 record yet (secRes.ok && value === null) or SecureStore read failed
  if (legacyVal !== null) {
    if (verifyLegacy(legacyVal, enteredPin)) {
      await lockout.reset();
      const migrated = await storeSecurePinRecord(secureKey, purpose, enteredPin);
      if (migrated.success) {
        // Legacy record is deleted ONLY after SecureStore write + read-back verification succeed
        await AsyncStorage.removeItem(legacyAsyncKey).catch(() => {});
        if (configuredFlagKey) {
          await AsyncStorage.setItem(configuredFlagKey, 'true').catch(() => {});
        }
      }
      return {
        matched: true,
        lockedOut: false,
        remainingSeconds: 0,
        migrated: migrated.success,
        corrupted: false,
        storageError: !secRes.ok,
      };
    }

    const fail = await lockout.recordFailure();
    return {
      matched: false,
      lockedOut: fail.isLockedOut,
      remainingSeconds: fail.remainingSeconds,
      migrated: false,
      corrupted: false,
      storageError: !secRes.ok,
    };
  }

  // Neither SecureStore nor legacy AsyncStorage has a PIN record
  if (!secRes.ok || !legacyReadOk) {
    // Storage failure must never silently unlock a protected vault
    return {
      matched: false,
      lockedOut: false,
      remainingSeconds: 0,
      migrated: false,
      corrupted: false,
      storageError: true,
    };
  }

  if (allowWhenUnset) {
    if (configuredFlagKey) {
      await AsyncStorage.removeItem(configuredFlagKey).catch(() => {});
    }
    return {
      matched: true,
      lockedOut: false,
      remainingSeconds: 0,
      migrated: false,
      corrupted: false,
      storageError: false,
    };
  }

  return {
    matched: false,
    lockedOut: false,
    remainingSeconds: 0,
    migrated: false,
    corrupted: false,
    storageError: false,
  };
}

/**
 * Checks whether a PIN is currently configured in SecureStore, legacy AsyncStorage,
 * or persisted metadata (fail-closed when SecureStore read fails while flagged).
 */
export async function hasStoredPinRecord(params: {
  secureKey: string;
  legacyAsyncKey: string;
  configuredFlagKey?: string;
}): Promise<boolean> {
  const { secureKey, legacyAsyncKey, configuredFlagKey } = params;
  const secRes = await safeGetSecureItem(secureKey);
  if (secRes.ok && secRes.value !== null) {
    return true;
  }

  try {
    const legacyVal = await AsyncStorage.getItem(legacyAsyncKey);
    if (legacyVal !== null) {
      return true;
    }
  } catch {
    return true;
  }

  if (!secRes.ok && configuredFlagKey) {
    try {
      const flagged = await AsyncStorage.getItem(configuredFlagKey);
      if (flagged === 'true') {
        return true;
      }
    } catch {
      return true;
    }
  }

  return false;
}

