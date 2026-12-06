import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

export const REDUCE_MOTION_PREF_KEY = 'settings_reduce_motion';

/**
 * Maps a clockwise angle in degrees [0..360) from 12 o'clock to dial digit 0..9.
 */
export function angleToDigitIndex(angleDeg: number): number {
  const normalized = ((angleDeg % 360) + 360) % 360;
  return Math.round(normalized / 36) % 10;
}

/**
 * Normalizes Expo AV metering dBFS (-60 .. 0) into a bounded 0..1 amplitude.
 */
export function normalizeMicMetering(meteringDb?: number | null): number {
  if (typeof meteringDb !== 'number' || !Number.isFinite(meteringDb)) {
    return 0;
  }
  const minDb = -55;
  const maxDb = -5;
  const clamped = Math.min(maxDb, Math.max(minDb, meteringDb));
  return Number(((clamped - minDb) / (maxDb - minDb)).toFixed(3));
}

async function runHaptic(fn: () => Promise<void>): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await fn();
  } catch {
    // Gracefully ignore devices or simulators without haptic hardware
  }
}

export function triggerLightHaptic(): void {
  void runHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}

export function triggerMediumHaptic(): void {
  void runHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
}

export function triggerSelectionHaptic(): void {
  void runHaptic(() => Haptics.selectionAsync());
}

export function triggerSuccessHaptic(): void {
  void runHaptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
}

export function triggerErrorHaptic(): void {
  void runHaptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
}
