/**
 * SUFFAH Firebase App Check Initialization
 *
 * Readiness layer for Android Play Integrity & iOS App Attest/DeviceCheck
 * without hardcoding debug tokens or breaking Jest/Expo dev runtimes.
 *
 * IMPORTANT: Client initialization alone does NOT enforce App Check on backend resources.
 * Firebase Console registration (Play Integrity SHA-256 / App Attest) and
 * post-monitoring enforcement must be completed separately by the owner.
 */
import type { FirebaseApp } from 'firebase/app';
import { Platform } from 'react-native';
import { startupLog } from '@/lib/startup';

export interface AppCheckInitStatus {
  initialized: boolean;
  provider:
    | 'rnfirebase_custom_bridge'
    | 'rnfirebase_native'
    | 'web_recaptcha'
    | 'disabled_missing_config'
    | 'error';
  enforcedInBackend: false;
  reason?: string;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const DEFAULT_APP_CHECK_TTL_MS = 55 * 60 * 1000;

function decodeBase64UrlToAscii(input: string): string | null {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLen);
    const chars: string[] = [];
    for (let i = 0; i < padded.length; i += 4) {
      const c1 = BASE64_CHARS.indexOf(padded[i]);
      const c2 = BASE64_CHARS.indexOf(padded[i + 1]);
      const c3 = padded[i + 2] === '=' ? -1 : BASE64_CHARS.indexOf(padded[i + 2]);
      const c4 = padded[i + 3] === '=' ? -1 : BASE64_CHARS.indexOf(padded[i + 3]);
      if (
        c1 < 0 ||
        c2 < 0 ||
        (padded[i + 2] !== '=' && c3 < 0) ||
        (padded[i + 3] !== '=' && c4 < 0)
      ) {
        return null;
      }
      chars.push(String.fromCharCode((c1 << 2) | (c2 >> 4)));
      if (c3 >= 0) chars.push(String.fromCharCode(((c2 & 0x0f) << 4) | (c3 >> 2)));
      if (c4 >= 0) chars.push(String.fromCharCode(((c3 & 0x03) << 6) | c4));
    }
    return chars.join('');
  } catch {
    return null;
  }
}

/**
 * Decodes the JWT `exp` claim from an App Check token into epoch milliseconds.
 * Falls back to a conservative 55-minute TTL if the token is opaque or lacks `exp`.
 */
export function decodeAppCheckJwtExpMs(token: string, nowMs = Date.now()): number {
  const fallbackExpMs = nowMs + DEFAULT_APP_CHECK_TTL_MS;
  if (typeof token !== 'string') return fallbackExpMs;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) {
    return fallbackExpMs;
  }
  const decoded = decodeBase64UrlToAscii(parts[1]);
  if (!decoded) return fallbackExpMs;
  try {
    const payload = JSON.parse(decoded) as { exp?: unknown };
    if (typeof payload.exp === 'number' && Number.isFinite(payload.exp) && payload.exp > 0) {
      return payload.exp * 1000;
    }
  } catch {
    // Ignore malformed JSON and use fallback TTL
  }
  return fallbackExpMs;
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let cachedStatus: AppCheckInitStatus | null = null;

export function getAppCheckInitStatus(): AppCheckInitStatus {
  return (
    cachedStatus ?? {
      initialized: false,
      provider: 'disabled_missing_config',
      enforcedInBackend: false,
      reason: 'not_initialized',
    }
  );
}

/**
 * Safely initializes Firebase App Check if native/web providers are installed and configured.
 * Debug tokens are NEVER hardcoded in source and only accepted via local env in dev builds.
 */
export async function initializeSuffahAppCheck(app: FirebaseApp): Promise<AppCheckInitStatus> {
  if (cachedStatus?.initialized) {
    return cachedStatus;
  }

  try {
    if (Platform.OS === 'web') {
      const siteKey = (process.env.EXPO_PUBLIC_FIREBASE_APPCHECK_SITE_KEY || '').trim();
      if (!siteKey) {
        cachedStatus = {
          initialized: false,
          provider: 'disabled_missing_config',
          enforcedInBackend: false,
          reason: 'Missing EXPO_PUBLIC_FIREBASE_APPCHECK_SITE_KEY',
        };
        return cachedStatus;
      }

      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        const devDebugToken = (process.env.EXPO_PUBLIC_APPCHECK_DEBUG_TOKEN || '').trim();
        if (devDebugToken && typeof globalThis !== 'undefined') {
          (globalThis as any).FIREBASE_APPCHECK_DEBUG_TOKEN = devDebugToken;
        }
      }

      const { initializeAppCheck, ReCaptchaV3Provider } = await import('firebase/app-check');
      initializeAppCheck(app, {
        provider: new ReCaptchaV3Provider(siteKey),
        isTokenAutoRefreshEnabled: true,
      });

      cachedStatus = {
        initialized: true,
        provider: 'web_recaptcha',
        enforcedInBackend: false,
      };
      startupLog('App Check initialized', { provider: 'web_recaptcha' });
      return cachedStatus;
    }

    // Native Android/iOS: initialize @react-native-firebase/app-check (Play Integrity / App Attest)
    // FIRST, then bridge tokens into Firebase JS SDK v12 via CustomProvider so JS Firestore,
    // Functions, Storage, and RTDB clients automatically receive native attestation tokens.
    let rnAppCheckModule: any = null;
    try {
      rnAppCheckModule = require('@react-native-firebase/app-check');
    } catch {
      rnAppCheckModule = null;
    }

    if (!rnAppCheckModule) {
      cachedStatus = {
        initialized: false,
        provider: 'disabled_missing_config',
        enforcedInBackend: false,
        reason: 'Native @react-native-firebase/app-check module not installed',
      };
      return cachedStatus;
    }

    let rnfbAppModule: any = null;
    try {
      rnfbAppModule = require('@react-native-firebase/app');
    } catch {
      rnfbAppModule = null;
    }

    // Reuse the native [DEFAULT] app initialized from google-services.json / GoogleService-Info.plist;
    // never initialize a duplicate FirebaseApp instance.
    let rnfbApp: any = undefined;
    if (rnfbAppModule) {
      if (typeof rnfbAppModule.getApps === 'function') {
        const apps = rnfbAppModule.getApps();
        if (!Array.isArray(apps) || apps.length === 0) {
          cachedStatus = {
            initialized: false,
            provider: 'disabled_missing_config',
            enforcedInBackend: false,
            reason: 'Native @react-native-firebase/app default instance is unavailable',
          };
          return cachedStatus;
        }
        rnfbApp = typeof rnfbAppModule.getApp === 'function' ? rnfbAppModule.getApp() : apps[0];
      } else if (typeof rnfbAppModule.default?.app === 'function') {
        rnfbApp = rnfbAppModule.default.app();
      }
    }

    const isDev = typeof __DEV__ !== 'undefined' && __DEV__;
    const devDebugToken = isDev ? (process.env.EXPO_PUBLIC_APPCHECK_DEBUG_TOKEN || '').trim() : '';
    const providerConfig = {
      android: {
        provider: isDev && devDebugToken ? 'debug' : 'playIntegrity',
        ...(isDev && devDebugToken ? { debugToken: devDebugToken } : {}),
      },
      apple: {
        provider: isDev && devDebugToken ? 'debug' : 'appAttestWithDeviceCheckFallback',
        ...(isDev && devDebugToken ? { debugToken: devDebugToken } : {}),
      },
    };

    let rnAppCheckInstance: any = null;
    const ProviderCtor = rnAppCheckModule.ReactNativeFirebaseAppCheckProvider;

    if (typeof ProviderCtor === 'function' && typeof rnAppCheckModule.initializeAppCheck === 'function') {
      const rnProvider = new ProviderCtor();
      rnProvider.configure(providerConfig);
      rnAppCheckInstance = rnAppCheckModule.initializeAppCheck(rnfbApp, {
        provider: rnProvider,
        isTokenAutoRefreshEnabled: true,
      });
    } else {
      const legacyAppCheck = rnAppCheckModule.default ? rnAppCheckModule.default() : rnAppCheckModule();
      const rnProvider = legacyAppCheck.newReactNativeFirebaseAppCheckProvider();
      rnProvider.configure(providerConfig);
      await legacyAppCheck.initializeAppCheck({
        provider: rnProvider,
        isTokenAutoRefreshEnabled: true,
      });
      rnAppCheckInstance = legacyAppCheck;
    }

    const fetchNativeToken = async (forceRefresh = false): Promise<string> => {
      const readTokenOnce = async () => {
        if (typeof rnAppCheckModule.getToken === 'function') {
          return rnAppCheckModule.getToken(rnAppCheckInstance, forceRefresh);
        }
        return rnAppCheckInstance.getToken(forceRefresh);
      };

      let result: any;
      try {
        result = await readTokenOnce();
      } catch (err: any) {
        const msg = String(err?.code || err?.message || '');
        if (msg.includes('provider-not-ready')) {
          await waitMs(150);
          result = await readTokenOnce();
        } else {
          throw err;
        }
      }

      const token = typeof result?.token === 'string' ? result.token.trim() : '';
      if (!token) {
        throw new Error('Native App Check provider returned an empty token.');
      }
      return token;
    };

    // Never set globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN on native: @firebase/app-check treats it
    // as a Web debug-token override that bypasses CustomProvider.
    const {
      initializeAppCheck: initializeJsAppCheck,
      CustomProvider,
    } = require('firebase/app-check') as typeof import('firebase/app-check');
    const customProvider = new CustomProvider({
      getToken: async () => {
        const token = await fetchNativeToken(false);
        return {
          token,
          expireTimeMillis: decodeAppCheckJwtExpMs(token),
        };
      },
    });

    try {
      initializeJsAppCheck(app, {
        provider: customProvider,
        isTokenAutoRefreshEnabled: true,
      });
    } catch (bridgeErr: any) {
      const msg = String(bridgeErr?.code || bridgeErr?.message || '');
      if (!msg.includes('already-initialized')) {
        throw bridgeErr;
      }
    }

    cachedStatus = {
      initialized: true,
      provider: 'rnfirebase_custom_bridge',
      enforcedInBackend: false,
      reason: devDebugToken
        ? 'Native debug provider bridged via Firebase JS SDK CustomProvider'
        : 'Native Play Integrity / App Attest bridged via Firebase JS SDK CustomProvider',
    };
    startupLog('App Check initialized', { provider: 'rnfirebase_custom_bridge' });
    return cachedStatus;
  } catch (err: any) {
    cachedStatus = {
      initialized: false,
      provider: 'error',
      enforcedInBackend: false,
      reason: String(err?.message || 'App Check initialization failed'),
    };
    return cachedStatus;
  }
}
