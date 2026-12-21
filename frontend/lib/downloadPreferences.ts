import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Network from 'expo-network';

export const PREF_WIFI_ONLY_DOWNLOADS_KEY = 'settings_wifi_only_downloads';

export async function getWifiOnlyDownloads(): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(PREF_WIFI_ONLY_DOWNLOADS_KEY);
    return v === 'true';
  } catch {
    return false;
  }
}

export async function setWifiOnlyDownloads(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(PREF_WIFI_ONLY_DOWNLOADS_KEY, enabled ? 'true' : 'false').catch(() => {});
}

export async function canDownloadOnCurrentNetwork(): Promise<{ allowed: boolean; reason?: string }> {
  const wifiOnly = await getWifiOnlyDownloads();
  if (!wifiOnly) return { allowed: true };

  try {
    const state = await Network.getNetworkStateAsync();
    if (state.isConnected === false) {
      return { allowed: false, reason: 'No internet connection detected. Please connect to Wi-Fi and try again.' };
    }
    if (
      state.type === Network.NetworkStateType.CELLULAR ||
      state.type === Network.NetworkStateType.OTHER
    ) {
      return {
        allowed: false,
        reason: 'Wi-Fi-Only Downloads is turned on. Connect to Wi-Fi or turn it off in Settings → Storage & Offline Data.',
      };
    }
    return { allowed: true };
  } catch {
    // Do not block downloads if network inspection is unsupported on a runtime (e.g. web/emulator edge cases).
    return { allowed: true };
  }
}
