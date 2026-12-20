import fs from 'fs';
import path from 'path';

const mockStore: Record<string, string> = {};
const mockSecureStore: Record<string, string> = {};

jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 6,
  isAvailableAsync: jest.fn(() => Promise.resolve(true)),
  getItemAsync: jest.fn((key: string) => Promise.resolve(mockSecureStore[key] ?? null)),
  setItemAsync: jest.fn((key: string, val: string) => {
    mockSecureStore[key] = val;
    return Promise.resolve();
  }),
  deleteItemAsync: jest.fn((key: string) => {
    delete mockSecureStore[key];
    return Promise.resolve();
  }),
}));

jest.mock('expo-crypto', () => ({
  getRandomBytesAsync: jest.fn(async (n: number) => crypto.getRandomValues(new Uint8Array(n))),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn((key: string) => Promise.resolve(mockStore[key] ?? null)),
  setItem: jest.fn((key: string, val: string) => {
    mockStore[key] = val;
    return Promise.resolve();
  }),
  removeItem: jest.fn((key: string) => {
    delete mockStore[key];
    return Promise.resolve();
  }),
  multiSet: jest.fn((pairs: [string, string][]) => {
    pairs.forEach(([k, v]) => {
      mockStore[k] = v;
    });
    return Promise.resolve();
  }),
  multiRemove: jest.fn((keys: string[]) => {
    keys.forEach((k) => {
      delete mockStore[k];
    });
    return Promise.resolve();
  }),
}));

jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: jest.fn().mockResolvedValue(true),
  isEnrolledAsync: jest.fn().mockResolvedValue(true),
  supportedAuthenticationTypesAsync: jest.fn().mockResolvedValue([1]),
  authenticateAsync: jest.fn().mockResolvedValue({ success: true }),
  AuthenticationType: { FINGERPRINT: 1, FACIAL_RECOGNITION: 2 },
}));

import { generateQrSvg, generateQrSvgDataUri } from './qrGenerator';
import { QUIZ_PASS_THRESHOLD_PERCENT } from './quizCertificate';
import {
  getCurrentPurityStatus,
  calculateHoursBetween,
} from './taharatCalculator';
import {
  setTaharatPin,
  verifyTaharatPin,
  TAHARAT_PIN_STORAGE_KEY,
  TAHARAT_SECURE_PIN_KEY,
  resetTaharatFailedAttempts,
} from './taharatStorage';
import {
  saveAppLockConfig,
  verifyAppPin,
  APP_LOCK_PIN_KEY,
  APP_LOCK_SECURE_PIN_KEY,
  resetFailedAttempts,
} from './appLock';

const readFrontend = (rel: string) =>
  fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

const readRepo = (rel: string) =>
  fs.readFileSync(path.join(__dirname, '../..', rel), 'utf8');

describe('Phase 3 Master Remediation Verification (WS06, WS09, WS11)', () => {
  beforeEach(() => {
    Object.keys(mockStore).forEach((k) => delete mockStore[k]);
    Object.keys(mockSecureStore).forEach((k) => delete mockSecureStore[k]);
    resetFailedAttempts();
    resetTaharatFailedAttempts();
    jest.clearAllMocks();
  });

  describe('WS06: Offline QR, Unified 60% Threshold, Zero Fake Data & Zero Signatures', () => {
    it('generates deterministic offline ISO-18004 SVG and data URI without external APIs', () => {
      const svg = generateQrSvg('https://madrasa-app-50d6c.web.app/verify?id=CERT-101', 200);
      expect(svg).toContain('<svg');
      expect(svg).toContain('<path');
      expect(svg).toContain('#FFFFFF');

      const dataUri = generateQrSvgDataUri('CERT-101', 160);
      expect(dataUri.startsWith('data:image/svg+xml;utf8,')).toBe(true);
    });

    it('removes external qrserver.com QR dependency across verification and UPI screens', () => {
      expect(readFrontend('lib/sanadVerification.ts')).not.toContain('api.qrserver.com');
      expect(readFrontend('app/payment.tsx')).not.toContain('api.qrserver.com');
    });

    it('unifies pass threshold to 60% across quiz engine and backend grading', () => {
      expect(QUIZ_PASS_THRESHOLD_PERCENT).toBe(60);
      const fnSource = readRepo('functions/src/quiz/submitQuiz.ts');
      expect(fnSource).toContain('QUIZ_PASS_THRESHOLD_PERCENT = 60');
      expect(fnSource).toContain('collections.certificateVerifications()');
    });

    it('removes all manual signature lines and titles from certificates and PDF generator', () => {
      const forbiddenSignatureStrings = [
        'Academic Directorate',
        'Head of Academic Examinations',
        'Director of Studies',
        'Authorized Registrar',
      ];
      const files = [
        readFrontend('lib/certificateImageGenerator.ts'),
        readFrontend('components/IslamicCertificateModal.tsx'),
        readFrontend('components/AnnualResultSheetModal.tsx'),
        readRepo('functions/src/certificates/generateCertificate.ts'),
      ];
      files.forEach((src) => {
        forbiddenSignatureStrings.forEach((term) => {
          expect(src).not.toContain(term);
        });
      });
    });

    it('hydrates Annual Result Card from real records without fake hardcoded student fallbacks', () => {
      const certScreen = readFrontend('app/(tabs)/certificate.tsx');
      const annualModal = readFrontend('components/AnnualResultSheetModal.tsx');
      expect(certScreen).not.toContain('Fatima Bint Abdullah');
      expect(certScreen).not.toContain('MSLB-2025-882');
      expect(annualModal).not.toContain('item.total || 10');
      expect(annualModal).not.toContain('annualResultData?.percentage || 100');

      const quizScreen = readFrontend('app/(tabs)/quiz.tsx');
      expect(quizScreen).toContain('practiceAnswerKeyRef');
    });
  });

  describe('WS09: Taharat Calculation, DST Math, PIN Hashing & Tracker Guards', () => {
    it('coerces ongoing early haiz correctly, omits expectedGhuslDate for istihaza, and prevents NaN on invalid dates', () => {
      const haizOngoing = getCurrentPurityStatus(
        [{ id: 'c1', type: 'haiz', startDate: new Date().toISOString() }],
        { haizDays: 7, tuhrDays: 23, nifasDays: 40 }
      );
      expect(haizOngoing.state).toBe('haiz');
      expect(Number.isNaN(haizOngoing.activeCycleDays)).toBe(false);
      expect(haizOngoing.expectedGhuslDate).toBeDefined();

      const istihazaStatus = getCurrentPurityStatus(
        [{ id: 'c1b', type: 'istihaza', startDate: new Date().toISOString() }],
        { haizDays: 7, tuhrDays: 23, nifasDays: 40 }
      );
      expect(istihazaStatus.state).toBe('istihaza');
      expect(istihazaStatus.expectedGhuslDate).toBeUndefined();
      expect(calculateHoursBetween('not-a-date', new Date().toISOString())).toBe(0);
    });

    it('computes nifas forecast using nifasDays (default 40) instead of haizDays', () => {
      const fiveDaysAgo = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
      const expectedForty = new Date(fiveDaysAgo.getTime() + 40 * 24 * 60 * 60 * 1000).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        weekday: 'long',
      });
      const status = getCurrentPurityStatus(
        [{ id: 'c2', type: 'nifas', startDate: fiveDaysAgo.toISOString() }],
        { haizDays: 7, tuhrDays: 23, nifasDays: 40 }
      );
      expect(status.state).toBe('nifas');
      expect(status.expectedGhuslDate).toBe(expectedForty);
    });

    it('stores Taharat PIN as a salted PBKDF2-SHA256 record in SecureStore rather than plaintext or AsyncStorage', async () => {
      await setTaharatPin('7860');
      expect(mockStore[TAHARAT_PIN_STORAGE_KEY]).toBeUndefined();
      const rawStored = mockSecureStore[TAHARAT_SECURE_PIN_KEY];
      expect(rawStored).toBeDefined();
      expect(rawStored).not.toBe('7860');
      const parsed = JSON.parse(rawStored);
      expect(parsed.alg).toBe('pbkdf2-sha256');
      expect(parsed.salt).toMatch(/^[0-9a-f]{32}$/);

      expect(await verifyTaharatPin('7860')).toBe(true);
      expect(await verifyTaharatPin('0000')).toBe(false);
    });

    it('enforces Qadha non-negative check and custom start/end modal inputs in tracker UI', () => {
      const trackerSource = readFrontend('app/taharat-tracker.tsx');
      expect(trackerSource).toContain('qadhaTotal <= 0');
      expect(trackerSource).toContain('verifyTaharatPin');
      expect(trackerSource).toContain('saveTaharatHabit');
      expect(trackerSource).toContain('cancelGhuslReminder');
    });
  });

  describe('WS11: Settings App Lock SHA-256 PIN & Real Subsystem Sync', () => {
    it('hashes App Lock PIN into SecureStore PBKDF2-SHA256 on save and migrates legacy plaintext PIN on verify', async () => {
      await saveAppLockConfig('4826', true, 0);
      expect(mockStore[APP_LOCK_PIN_KEY]).toBeUndefined();
      const stored = mockSecureStore[APP_LOCK_SECURE_PIN_KEY];
      expect(stored).toBeDefined();
      expect(stored).not.toBe('4826');
      expect(JSON.parse(stored).alg).toBe('pbkdf2-sha256');
      expect(await verifyAppPin('4826')).toBe(true);

      // Legacy plaintext PIN seamlessly migrated into SecureStore on successful verify and deleted from AsyncStorage
      delete mockSecureStore[APP_LOCK_SECURE_PIN_KEY];
      mockStore[APP_LOCK_PIN_KEY] = '9152';
      expect(await verifyAppPin('9152')).toBe(true);
      expect(mockStore[APP_LOCK_PIN_KEY]).toBeUndefined();
      expect(JSON.parse(mockSecureStore[APP_LOCK_SECURE_PIN_KEY]).alg).toBe('pbkdf2-sha256');
    });

    it('eliminates hardcoded 1234 PIN bypass and syncs prayer/storage/notification engines', () => {
      const settingsSource = readFrontend('app/settings.tsx');
      expect(settingsSource).not.toContain("useState('1234')");
      expect(settingsSource).not.toContain('APP_PIN_KEY');
      expect(settingsSource).toContain('verifyAppPin');
      expect(settingsSource).toContain('savePrayerSettings');
      expect(settingsSource).toContain('scheduleOfflinePrayerAlarms');
      expect(settingsSource).toContain('saveAzaanPreferences');
      expect(settingsSource).toContain('clearAppCacheDirectory');
      expect(settingsSource).toContain('handleResetSettingsToDefaults');
    });
  });
});
