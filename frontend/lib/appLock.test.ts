import SHA256 from 'crypto-js/sha256';

const mockAsyncStore: Record<string, string> = {};
const mockSecureStore: Record<string, string> = {};

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn((key: string) => Promise.resolve(mockAsyncStore[key] ?? null)),
  setItem: jest.fn((key: string, val: string) => {
    mockAsyncStore[key] = val;
    return Promise.resolve();
  }),
  removeItem: jest.fn((key: string) => {
    delete mockAsyncStore[key];
    return Promise.resolve();
  }),
  multiSet: jest.fn((pairs: [string, string][]) => {
    pairs.forEach(([k, v]) => {
      mockAsyncStore[k] = v;
    });
    return Promise.resolve();
  }),
  multiRemove: jest.fn((keys: string[]) => {
    keys.forEach((k) => {
      delete mockAsyncStore[k];
    });
    return Promise.resolve();
  }),
  clear: jest.fn(() => {
    Object.keys(mockAsyncStore).forEach((k) => delete mockAsyncStore[k]);
    return Promise.resolve();
  }),
}));

const mockSecureIsAvailableAsync = jest.fn(async () => true);
const mockSecureGetItemAsync = jest.fn(async (key: string) => mockSecureStore[key] ?? null);
const mockSecureSetItemAsync = jest.fn(async (key: string, value: string) => {
  mockSecureStore[key] = value;
});
const mockSecureDeleteItemAsync = jest.fn(async (key: string) => {
  delete mockSecureStore[key];
});

jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 6,
  isAvailableAsync: () => mockSecureIsAvailableAsync(),
  getItemAsync: (key: string) => mockSecureGetItemAsync(key),
  setItemAsync: (key: string, value: string, _opts?: unknown) => mockSecureSetItemAsync(key, value),
  deleteItemAsync: (key: string) => mockSecureDeleteItemAsync(key),
}));

const mockGetRandomBytesAsync = jest.fn(async (byteCount: number) => {
  return crypto.getRandomValues(new Uint8Array(byteCount));
});

jest.mock('expo-crypto', () => ({
  getRandomBytesAsync: (byteCount: number) => mockGetRandomBytesAsync(byteCount),
}));

jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: jest.fn().mockResolvedValue(true),
  isEnrolledAsync: jest.fn().mockResolvedValue(true),
  supportedAuthenticationTypesAsync: jest.fn().mockResolvedValue([1]), // Fingerprint
  authenticateAsync: jest.fn().mockResolvedValue({ success: true }),
  AuthenticationType: {
    FINGERPRINT: 1,
    FACIAL_RECOGNITION: 2,
  },
}));

import {
  APP_LOCK_ENABLED_KEY,
  APP_LOCK_PIN_KEY,
  APP_LOCK_SECURE_LOCKOUT_KEY,
  APP_LOCK_SECURE_PIN_KEY,
  saveAppLockConfig,
  verifyAppPin,
  isAppLockEnabled,
  isBiometricEnabled,
  getLockTimeoutMs,
  disableAppLock,
  isSessionUnlocked,
  unlockSession,
  lockSession,
  isLockedOut,
  getRemainingLockoutSeconds,
  resetFailedAttempts,
  checkBiometricCapabilities,
  authenticateWithBiometrics,
  hydrateAppLockSecurityState,
  __simulateAppRestartForTests,
} from './appLock';
import {
  DEFAULT_PBKDF2_ITERATIONS,
  derivePinDigestHex,
  derivePinDigestHexAsync,
} from './pinSecurity';

describe('appLock Module (Hardened SecureStore + PBKDF2)', () => {
  beforeEach(() => {
    Object.keys(mockAsyncStore).forEach((k) => delete mockAsyncStore[k]);
    Object.keys(mockSecureStore).forEach((k) => delete mockSecureStore[k]);
    mockSecureIsAvailableAsync.mockReset().mockResolvedValue(true);
    mockSecureGetItemAsync.mockReset().mockImplementation(async (key: string) => mockSecureStore[key] ?? null);
    mockSecureSetItemAsync.mockReset().mockImplementation(async (key: string, value: string) => {
      mockSecureStore[key] = value;
    });
    mockSecureDeleteItemAsync.mockReset().mockImplementation(async (key: string) => {
      delete mockSecureStore[key];
    });
    mockGetRandomBytesAsync.mockReset().mockImplementation(async (n: number) => crypto.getRandomValues(new Uint8Array(n)));
    __simulateAppRestartForTests();
    resetFailedAttempts();
    lockSession();
    jest.clearAllMocks();
  });

  describe('saveAppLockConfig & Secure Storage Validation', () => {
    it('rejects invalid PINs (not 4 digits)', async () => {
      const res1 = await saveAppLockConfig('12', true);
      expect(res1.success).toBe(false);

      const res2 = await saveAppLockConfig('12345', true);
      expect(res2.success).toBe(false);

      const res3 = await saveAppLockConfig('abcd', true);
      expect(res3.success).toBe(false);
    });

    it('stores salted PBKDF2-SHA256 verification material in SecureStore and never in AsyncStorage', async () => {
      const res = await saveAppLockConfig('4321', true, 60000);
      expect(res.success).toBe(true);

      expect(await isAppLockEnabled()).toBe(true);
      expect(await isBiometricEnabled()).toBe(true);
      expect(await getLockTimeoutMs()).toBe(60000);

      // Legacy AsyncStorage PIN key must not hold any PIN or hash
      expect(mockAsyncStore[APP_LOCK_PIN_KEY]).toBeUndefined();

      // SecureStore holds structured v2 PBKDF2 record with random salt
      const rawRecord = mockSecureStore[APP_LOCK_SECURE_PIN_KEY];
      expect(rawRecord).toBeDefined();
      expect(rawRecord).not.toContain('4321');
      const parsed = JSON.parse(rawRecord);
      expect(parsed.v).toBe(2);
      expect(parsed.alg).toBe('pbkdf2-sha256');
      expect(parsed.purpose).toBe('app_lock');
      expect(parsed.iter).toBe(10000);
      expect(parsed.salt).toMatch(/^[0-9a-f]{32}$/);
      expect(parsed.hash).toMatch(/^[0-9a-f]{64}$/);
    });

    it('generates distinct cryptographic random salts across identical PIN saves', async () => {
      await saveAppLockConfig('4321', true);
      const first = JSON.parse(mockSecureStore[APP_LOCK_SECURE_PIN_KEY]);

      await saveAppLockConfig('4321', true);
      const second = JSON.parse(mockSecureStore[APP_LOCK_SECURE_PIN_KEY]);

      expect(mockGetRandomBytesAsync).toHaveBeenCalledWith(16);
      expect(first.salt).not.toBe(second.salt);
      expect(first.hash).not.toBe(second.hash);
    });

    it('fails safely without downgrading secret to AsyncStorage when SecureStore is unavailable', async () => {
      mockSecureIsAvailableAsync.mockResolvedValue(false);

      const res = await saveAppLockConfig('4321', true);
      expect(res.success).toBe(false);
      expect(mockAsyncStore[APP_LOCK_ENABLED_KEY]).toBeUndefined();
      expect(mockAsyncStore[APP_LOCK_PIN_KEY]).toBeUndefined();
      expect(mockSecureStore[APP_LOCK_SECURE_PIN_KEY]).toBeUndefined();
    });

    it('fails safely when SecureStore read-back verification fails', async () => {
      mockSecureSetItemAsync.mockImplementation(async () => {
        // Simulates silent write drop
      });

      const res = await saveAppLockConfig('4321', false);
      expect(res.success).toBe(false);
      expect(mockAsyncStore[APP_LOCK_ENABLED_KEY]).toBeUndefined();
    });
  });

  describe('verifyAppPin & Persistent Lockout', () => {
    beforeEach(async () => {
      await saveAppLockConfig('7860', true);
    });

    it('returns true when correct PIN is entered and unlocks session', async () => {
      lockSession();
      const isValid = await verifyAppPin('7860');
      expect(isValid).toBe(true);
      expect(isSessionUnlocked()).toBe(true);
    });

    it('returns false when incorrect PIN is entered', async () => {
      const isValid = await verifyAppPin('1111');
      expect(isValid).toBe(false);
    });

    it('persists failed-attempt counts and enforces lockout across simulated app restarts', async () => {
      expect(isLockedOut()).toBe(false);

      await verifyAppPin('0001');
      await verifyAppPin('0002');
      await verifyAppPin('0003');

      // App force-closed and restarted in RAM after 3 failed attempts
      __simulateAppRestartForTests();
      await isAppLockEnabled();
      expect(isLockedOut()).toBe(false);

      // Next 2 failures (4 and 5) trigger persistent lockout
      await verifyAppPin('0004');
      const res5 = await verifyAppPin('0005');
      expect(res5).toBe(false);
      expect(isLockedOut()).toBe(true);
      expect(mockSecureStore[APP_LOCK_SECURE_LOCKOUT_KEY]).toBeDefined();

      // App force-closed and restarted while locked out
      __simulateAppRestartForTests();
      expect(isLockedOut()).toBe(false); // pre-hydration RAM starts zeroed
      await hydrateAppLockSecurityState();
      expect(isLockedOut()).toBe(true);
      expect(getRemainingLockoutSeconds()).toBeGreaterThan(0);

      // Even correct PIN fails while locked out after restart
      const lockedAttempt = await verifyAppPin('7860');
      expect(lockedAttempt).toBe(false);

      // After reset, correct PIN works and clears persisted lockout
      resetFailedAttempts();
      expect(isLockedOut()).toBe(false);
      const unlockedAttempt = await verifyAppPin('7860');
      expect(unlockedAttempt).toBe(true);
      expect(mockSecureStore[APP_LOCK_SECURE_LOCKOUT_KEY]).toBeUndefined();
    });

    it('recovers cleanly from corrupted lockout storage without permanent lockout', async () => {
      mockSecureStore[APP_LOCK_SECURE_LOCKOUT_KEY] = '{corrupted-json';
      await hydrateAppLockSecurityState();
      expect(isLockedOut()).toBe(false);
      expect(await verifyAppPin('7860')).toBe(true);
    });

    it('clamps future lockout timestamps defensively when device clock moves backward', async () => {
      const oneYearFuture = Date.now() + 365 * 24 * 60 * 60 * 1000;
      mockSecureStore[APP_LOCK_SECURE_LOCKOUT_KEY] = JSON.stringify({
        failedAttempts: 5,
        lockoutUntil: oneYearFuture,
        lastAttemptAt: oneYearFuture,
      });

      await hydrateAppLockSecurityState();
      expect(isLockedOut()).toBe(true);
      expect(getRemainingLockoutSeconds()).toBeLessThanOrEqual(30);
    });

    it('resets failed attempts upon successful verification before lockout', async () => {
      await verifyAppPin('0001');
      await verifyAppPin('0002');
      await verifyAppPin('0003');
      await verifyAppPin('0004');
      expect(await verifyAppPin('7860')).toBe(true);

      // Counter should be reset so 4 new wrong attempts still do not lock out immediately
      await verifyAppPin('0001');
      await verifyAppPin('0002');
      await verifyAppPin('0003');
      await verifyAppPin('0004');
      expect(isLockedOut()).toBe(false);
    });
  });

  describe('Legacy AsyncStorage Migration', () => {
    it('migrates legacy sha256 AsyncStorage PIN cleanly only after verified unlock and SecureStore read-back', async () => {
      const legacySha = `sha256:${SHA256('suffah_app_lock_v1:2580').toString()}`;
      mockAsyncStore[APP_LOCK_ENABLED_KEY] = 'true';
      mockAsyncStore[APP_LOCK_PIN_KEY] = legacySha;

      // Wrong PIN does NOT migrate or delete legacy record
      expect(await verifyAppPin('9999')).toBe(false);
      expect(mockAsyncStore[APP_LOCK_PIN_KEY]).toBe(legacySha);
      expect(mockSecureStore[APP_LOCK_SECURE_PIN_KEY]).toBeUndefined();

      // Correct PIN verifies, migrates to SecureStore v2, verifies read-back, then removes legacy key
      expect(await verifyAppPin('2580')).toBe(true);
      expect(mockAsyncStore[APP_LOCK_PIN_KEY]).toBeUndefined();
      const migrated = JSON.parse(mockSecureStore[APP_LOCK_SECURE_PIN_KEY]);
      expect(migrated.v).toBe(2);
      expect(migrated.alg).toBe('pbkdf2-sha256');

      // Subsequent verification works purely from SecureStore
      expect(await verifyAppPin('2580')).toBe(true);
    });

    it('preserves legacy PIN if SecureStore write fails during migration (never locks out user)', async () => {
      const legacySha = `sha256:${SHA256('suffah_app_lock_v1:1357').toString()}`;
      mockAsyncStore[APP_LOCK_ENABLED_KEY] = 'true';
      mockAsyncStore[APP_LOCK_PIN_KEY] = legacySha;
      mockSecureSetItemAsync.mockRejectedValue(new Error('Keystore locked'));

      const ok = await verifyAppPin('1357');
      expect(ok).toBe(true);
      // Legacy record MUST remain untouched when SecureStore write fails
      expect(mockAsyncStore[APP_LOCK_PIN_KEY]).toBe(legacySha);
      expect(mockSecureStore[APP_LOCK_SECURE_PIN_KEY]).toBeUndefined();
    });

    it('heals an interrupted migration where SecureStore v2 was saved before legacy cleanup completed', async () => {
      await saveAppLockConfig('6420', false);
      mockAsyncStore[APP_LOCK_PIN_KEY] = '6420'; // Leftover interrupted cleanup

      expect(await verifyAppPin('6420')).toBe(true);
      expect(mockAsyncStore[APP_LOCK_PIN_KEY]).toBeUndefined();
    });

    it('does not enable AppLock or require a PIN for existing users with no PIN configured', async () => {
      expect(await isAppLockEnabled()).toBe(false);
      expect(await verifyAppPin('1234')).toBe(false);
    });

    it('recovers via legacy fallback when SecureStore v2 entry is corrupted while legacy key still exists', async () => {
      const legacySha = `sha256:${SHA256('suffah_app_lock_v1:2468').toString()}`;
      mockAsyncStore[APP_LOCK_ENABLED_KEY] = 'true';
      mockAsyncStore[APP_LOCK_PIN_KEY] = legacySha;
      mockSecureStore[APP_LOCK_SECURE_PIN_KEY] = '{corrupted';

      expect(await verifyAppPin('2468')).toBe(true);
      expect(mockAsyncStore[APP_LOCK_PIN_KEY]).toBeUndefined();
      expect(JSON.parse(mockSecureStore[APP_LOCK_SECURE_PIN_KEY]).v).toBe(2);
    });

    it('fails closed cleanly without throwing when SecureStore record is corrupted and no legacy exists', async () => {
      mockAsyncStore[APP_LOCK_ENABLED_KEY] = 'true';
      mockSecureStore[APP_LOCK_SECURE_PIN_KEY] = 'not-json-at-all';

      expect(await verifyAppPin('1234')).toBe(false);
    });
  });

  describe('Session State & disableAppLock', () => {
    it('toggles session lock and unlock in memory', () => {
      lockSession();
      expect(isSessionUnlocked()).toBe(false);

      unlockSession();
      expect(isSessionUnlocked()).toBe(true);
    });

    it('clears both AsyncStorage and SecureStore config on disableAppLock', async () => {
      await saveAppLockConfig('9999', true);
      expect(await isAppLockEnabled()).toBe(true);
      expect(mockSecureStore[APP_LOCK_SECURE_PIN_KEY]).toBeDefined();

      await disableAppLock();
      expect(await isAppLockEnabled()).toBe(false);
      expect(await isBiometricEnabled()).toBe(false);
      expect(mockSecureStore[APP_LOCK_SECURE_PIN_KEY]).toBeUndefined();
      expect(mockSecureStore[APP_LOCK_SECURE_LOCKOUT_KEY]).toBeUndefined();
    });
  });

  describe('Biometric Capabilities', () => {
    it('detects fingerprint hardware and enrollment from mocked LocalAuthentication', async () => {
      const caps = await checkBiometricCapabilities();
      expect(caps.hasHardware).toBe(true);
      expect(caps.isEnrolled).toBe(true);
      expect(caps.biometricType).toBe('FINGERPRINT');
    });

    it('authenticates via biometrics successfully and resets persistent failures', async () => {
      await saveAppLockConfig('7860', true);
      await verifyAppPin('0000');
      await verifyAppPin('0001');

      const res = await authenticateWithBiometrics();
      expect(res.success).toBe(true);
      expect(isSessionUnlocked()).toBe(true);
      expect(mockSecureStore[APP_LOCK_SECURE_LOCKOUT_KEY]).toBeUndefined();
    });
  });

  describe('Async PBKDF2 Native Parity & Backward Compatibility', () => {
    it('derivePinDigestHexAsync produces byte-for-byte parity with legacy sync CryptoJS v2 hash', async () => {
      const salt = '00112233445566778899aabbccddeeff';
      const syncDigest = derivePinDigestHex('7860', 'app_lock', salt, DEFAULT_PBKDF2_ITERATIONS).toLowerCase();
      const asyncDigest = await derivePinDigestHexAsync('7860', 'app_lock', salt, DEFAULT_PBKDF2_ITERATIONS);

      expect(asyncDigest).toBe(syncDigest);
      expect(asyncDigest).toMatch(/^[0-9a-f]{64}$/);
    });

    it('authenticates existing v2 SecureStore records derived by sync CryptoJS without re-migration', async () => {
      const salt = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
      const existingSyncHash = derivePinDigestHex('4321', 'app_lock', salt, DEFAULT_PBKDF2_ITERATIONS).toLowerCase();
      mockAsyncStore[APP_LOCK_ENABLED_KEY] = 'true';
      mockSecureStore[APP_LOCK_SECURE_PIN_KEY] = JSON.stringify({
        v: 2,
        alg: 'pbkdf2-sha256',
        purpose: 'app_lock',
        iter: DEFAULT_PBKDF2_ITERATIONS,
        salt,
        hash: existingSyncHash,
        createdAt: 1700000000000,
      });

      expect(await verifyAppPin('4321')).toBe(true);
      expect(await verifyAppPin('0000')).toBe(false);
    });
  });
});
