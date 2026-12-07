jest.mock('@react-native-async-storage/async-storage', () => {
  const store: Record<string, string> = {};
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (k: string) => (k in store ? store[k] : null)),
      setItem: jest.fn(async (k: string, v: string) => {
        store[k] = v;
      }),
      removeItem: jest.fn(async (k: string) => {
        delete store[k];
      }),
    },
  };
});

jest.mock('react-native', () => ({
  Platform: { OS: 'web' },
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  selectionAsync: jest.fn(),
  notificationAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'Light', Medium: 'Medium' },
  NotificationFeedbackType: { Success: 'Success', Error: 'Error' },
}));

import { angleToDigitIndex, normalizeMicMetering } from './motion';
import { extractUtrFromClipboardText } from './paymentAmount';
import {
  computeRemainingMs,
  formatCountdownHms,
  loadLivePrayerTimerState,
  pauseLivePrayerTimer,
  resumeLivePrayerTimer,
  startLivePrayerTimer,
  stopLivePrayerTimer,
} from './livePrayerTimerService';

describe('Native Animation Pure Logic & Live Timer Service', () => {
  beforeEach(async () => {
    await stopLivePrayerTimer();
  });

  test('normalizeMicMetering bounds silence and loud voice cleanly', () => {
    expect(normalizeMicMetering(undefined)).toBe(0);
    expect(normalizeMicMetering(-80)).toBe(0);
    expect(normalizeMicMetering(-55)).toBe(0);
    expect(normalizeMicMetering(-30)).toBe(0.5);
    expect(normalizeMicMetering(-5)).toBe(1);
    expect(normalizeMicMetering(0)).toBe(1);
  });

  test('angleToDigitIndex maps circular dial angles clockwise from top to 0..9', () => {
    expect(angleToDigitIndex(0)).toBe(0);
    expect(angleToDigitIndex(36)).toBe(1);
    expect(angleToDigitIndex(180)).toBe(5);
    expect(angleToDigitIndex(324)).toBe(9);
    expect(angleToDigitIndex(-36)).toBe(9);
    expect(angleToDigitIndex(359)).toBe(0);
  });

  test('formatCountdownHms formats HH:MM:SS reliably', () => {
    expect(formatCountdownHms(0)).toBe('00:00:00');
    expect(formatCountdownHms(65000)).toBe('00:01:05');
    expect(formatCountdownHms(3661000)).toBe('01:01:01');
  });

  test('live prayer timer persists endTimestamp, pauses, resumes, and clears on expiration', async () => {
    const t0 = 1_700_000_000_000;
    const end = t0 + 120_000;

    const invalid = await startLivePrayerTimer('Fajr', t0 - 1000, t0);
    expect(invalid.ok).toBe(false);

    const started = await startLivePrayerTimer('Fajr', end, t0);
    expect(started.ok).toBe(true);
    expect(computeRemainingMs(started.state, t0 + 20_000)).toBe(100_000);

    const paused = await pauseLivePrayerTimer(t0 + 20_000);
    expect(paused.status).toBe('paused');
    expect(computeRemainingMs(paused, t0 + 99_000)).toBe(100_000);

    const resumed = await resumeLivePrayerTimer(t0 + 50_000);
    expect(resumed.status).toBe('running');
    expect(resumed.endTimestampMs).toBe(t0 + 150_000);

    // Simulate relaunch after expiration
    const expiredLoad = await loadLivePrayerTimerState(t0 + 200_000);
    expect(expiredLoad.status).toBe('idle');
    expect(computeRemainingMs(expiredLoad)).toBe(0);
  });

  test('extractUtrFromClipboardText extracts 12-digit UTR or clean ref from copied SMS/UPI receipt', () => {
    expect(extractUtrFromClipboardText('')).toBe('');
    expect(extractUtrFromClipboardText('Paid Rs 500 via GPay UPI Ref No 412345678901 successfully')).toBe('412345678901');
    expect(extractUtrFromClipboardText('  TXN8899001122  ')).toBe('TXN8899001122');
  });
});
