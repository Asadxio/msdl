import { Platform } from 'react-native';

/**
 * Android 15 (API 35+) deprecates window status bar background color setters under edge-to-edge.
 * Returning undefined on API 35+ prevents React Native's StatusBar component from calling
 * the deprecated setter while preserving pre-Android-15 visual tinting.
 */
export function androidStatusBarBg(color: string): string | undefined {
  return Platform.OS === 'android' && Number(Platform.Version) >= 35 ? undefined : color;
}
