export interface SuffahWidgetSnapshot {
  city: string;
  hijriDate: string;
  nextPrayerName: string;
  nextPrayerTime: string;
  fajr: string;
  dhuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
  updatedAt: string;
}

interface SuffahWidgetsNativeModule {
  updatePrayerWidgetAsync(snapshotJson: string): Promise<boolean>;
}

let cachedNativeModule: SuffahWidgetsNativeModule | null | undefined;

function getNativeModule(): SuffahWidgetsNativeModule | null {
  if (cachedNativeModule !== undefined) {
    return cachedNativeModule;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const core = require('expo-modules-core') as {
      requireOptionalNativeModule?: <T>(name: string) => T | null;
    };
    if (typeof core?.requireOptionalNativeModule === 'function') {
      cachedNativeModule =
        core.requireOptionalNativeModule<SuffahWidgetsNativeModule>('SuffahWidgets') ?? null;
      return cachedNativeModule;
    }
  } catch {
    // Unavailable on web, iOS, or Jest
  }
  cachedNativeModule = null;
  return null;
}

export function isNativeWidgetsAvailable(): boolean {
  const mod = getNativeModule();
  return !!mod && typeof mod.updatePrayerWidgetAsync === 'function';
}

export async function pushPrayerWidgetSnapshot(snapshot: SuffahWidgetSnapshot): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod || typeof mod.updatePrayerWidgetAsync !== 'function') {
    return false;
  }
  try {
    return await mod.updatePrayerWidgetAsync(JSON.stringify(snapshot));
  } catch {
    return false;
  }
}
