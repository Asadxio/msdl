import CryptoJS from 'crypto-js';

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
  setItemAsync: (key: string, value: string) => mockSecureSetItemAsync(key, value),
  deleteItemAsync: (key: string) => mockSecureDeleteItemAsync(key),
}));

jest.mock('expo-crypto', () => ({
  getRandomBytesAsync: jest.fn(async (byteCount: number) => crypto.getRandomValues(new Uint8Array(byteCount))),
}));

jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: jest.fn().mockResolvedValue(false),
  isEnrolledAsync: jest.fn().mockResolvedValue(false),
  supportedAuthenticationTypesAsync: jest.fn().mockResolvedValue([]),
  authenticateAsync: jest.fn().mockResolvedValue({ success: false }),
  AuthenticationType: { FINGERPRINT: 1, FACIAL_RECOGNITION: 2 },
}));

import {
  TAHARAT_PIN_CONFIGURED_KEY,
  TAHARAT_PIN_STORAGE_KEY,
  TAHARAT_SECURE_LOCKOUT_KEY,
  TAHARAT_SECURE_PIN_KEY,
  getTaharatRemainingLockoutSeconds,
  isTaharatLockedOut,
  loadTaharatData,
  resetTaharatFailedAttempts,
  setTaharatPin,
  verifyTaharatPin,
  __simulateTaharatRestartForTests,
} from './taharatStorage';
import {
  APP_LOCK_SECURE_PIN_KEY,
  disableAppLock,
  isAppLockEnabled,
  saveAppLockConfig,
  verifyAppPin,
  __simulateAppRestartForTests,
} from './appLock';

describe('taharatStorage PIN Hardening & Independence', () => {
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
    __simulateTaharatRestartForTests();
    __simulateAppRestartForTests();
    resetTaharatFailedAttempts();
    jest.clearAllMocks();
  });

  it('allows existing users without a Taharat PIN to open tracker without prompts', async () => {
    const data = await loadTaharatData();
    expect(data.hasPin).toBe(false);
    expect(await verifyTaharatPin('')).toBe(true);
  });

  it('stores new Taharat PIN as salted PBKDF2-SHA256 in SecureStore and removes legacy key', async () => {
    await setTaharatPin('5678');

    expect(mockAsyncStore[TAHARAT_PIN_STORAGE_KEY]).toBeUndefined();
    expect(mockAsyncStore[TAHARAT_PIN_CONFIGURED_KEY]).toBe('true');

    const stored = JSON.parse(mockSecureStore[TAHARAT_SECURE_PIN_KEY]);
    expect(stored.v).toBe(2);
    expect(stored.alg).toBe('pbkdf2-sha256');
    expect(stored.purpose).toBe('taharat_pin');
    expect(stored.salt).toMatch(/^[0-9a-f]{32}$/);
    expect(stored.hash).toMatch(/^[0-9a-f]{64}$/);

    const data = await loadTaharatData();
    expect(data.hasPin).toBe(true);
    expect(await verifyTaharatPin('5678')).toBe(true);
    expect(await verifyTaharatPin('0000')).toBe(false);
  });

  it('throws and refuses to save plaintext or hash in AsyncStorage if SecureStore fails', async () => {
    mockSecureIsAvailableAsync.mockResolvedValue(false);

    await expect(setTaharatPin('5678')).rejects.toThrow(/secure storage/i);
    expect(mockAsyncStore[TAHARAT_PIN_STORAGE_KEY]).toBeUndefined();
    expect(mockAsyncStore[TAHARAT_PIN_CONFIGURED_KEY]).toBeUndefined();
  });

  it('fails closed when SecureStore read throws on a configured Taharat PIN', async () => {
    await setTaharatPin('4321');
    mockSecureGetItemAsync.mockRejectedValue(new Error('Keystore read error'));

    const data = await loadTaharatData();
    expect(data.hasPin).toBe(true);
    expect(await verifyTaharatPin('4321')).toBe(false);
  });

  it('migrates legacy static-salted SHA-256 Taharat PIN safely on verified entry', async () => {
    const legacyHash = `sha256:${CryptoJS.SHA256('suffah_taharat_pin_v2:3141').toString()}`;
    mockAsyncStore[TAHARAT_PIN_STORAGE_KEY] = legacyHash;

    expect((await loadTaharatData()).hasPin).toBe(true);
    expect(await verifyTaharatPin('0000')).toBe(false);
    expect(mockAsyncStore[TAHARAT_PIN_STORAGE_KEY]).toBe(legacyHash);

    expect(await verifyTaharatPin('3141')).toBe(true);
    expect(mockAsyncStore[TAHARAT_PIN_STORAGE_KEY]).toBeUndefined();
    expect(JSON.parse(mockSecureStore[TAHARAT_SECURE_PIN_KEY]).v).toBe(2);
  });

  it('enforces persistent 5-attempt lockout on Taharat PIN across restarts', async () => {
    await setTaharatPin('8899');

    for (let i = 0; i < 5; i++) {
      expect(await verifyTaharatPin(`100${i}`)).toBe(false);
    }

    expect(isTaharatLockedOut()).toBe(true);
    expect(getTaharatRemainingLockoutSeconds()).toBeGreaterThan(0);

    __simulateTaharatRestartForTests();
    await loadTaharatData();

    expect(isTaharatLockedOut()).toBe(true);
    expect(await verifyTaharatPin('8899')).toBe(false);
    expect(mockSecureStore[TAHARAT_SECURE_LOCKOUT_KEY]).toBeDefined();
  });

  it('clears Taharat PIN cleanly on disable without impacting AppLock PIN or lock state', async () => {
    await saveAppLockConfig('4321', false);
    await setTaharatPin('4321');

    const appRec = JSON.parse(mockSecureStore[APP_LOCK_SECURE_PIN_KEY]);
    const taharatRec = JSON.parse(mockSecureStore[TAHARAT_SECURE_PIN_KEY]);
    expect(appRec.hash).not.toBe(taharatRec.hash);
    expect(appRec.salt).not.toBe(taharatRec.salt);

    await setTaharatPin(null);
    expect((await loadTaharatData()).hasPin).toBe(false);
    expect(await isAppLockEnabled()).toBe(true);
    expect(await verifyAppPin('4321')).toBe(true);

    await disableAppLock();
    expect(await isAppLockEnabled()).toBe(false);
  });
});
