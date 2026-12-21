import { Platform } from 'react-native';

/**
 * Default Web OAuth 2.0 client ID (`client_type: 3`) from Firebase project `madrasa-app-50d6c`.
 * Override via `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` if switching Firebase projects.
 */
export const DEFAULT_GOOGLE_WEB_CLIENT_ID =
  '675123731963-45c3g6lhqa3d37jl8l9b24i81lbo1gi2.apps.googleusercontent.com';

export type GoogleNativeSignInResult =
  | { idToken: string; email?: string; name?: string; cancelled?: false; error?: undefined }
  | { cancelled: true; idToken?: undefined; error?: undefined }
  | { error: string; code?: string; cancelled?: false; idToken?: undefined };

type GoogleSigninModule = {
  GoogleSignin: {
    configure: (options: { webClientId?: string; offlineAccess?: boolean; forceCodeForRefreshToken?: boolean }) => void;
    hasPlayServices: (options?: { showPlayServicesUpdateDialog?: boolean }) => Promise<boolean>;
    signIn: () => Promise<any>;
    signOut: () => Promise<any>;
  };
  statusCodes?: {
    SIGN_IN_CANCELLED?: string;
    IN_PROGRESS?: string;
    PLAY_SERVICES_NOT_AVAILABLE?: string;
  };
  isErrorWithCode?: (error: unknown) => boolean;
  isSuccessResponse?: (response: any) => boolean;
};

let configuredForClientId: string | null = null;

function loadGoogleSigninModule(): GoogleSigninModule | null {
  if (Platform.OS === 'web') return null;
  try {
    // Lazy require keeps Jest, Expo Go, and Web safe when native binary is absent.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@react-native-google-signin/google-signin') as GoogleSigninModule;
    if (!mod?.GoogleSignin) return null;
    return mod;
  } catch {
    return null;
  }
}

export function getGoogleWebClientId(): string {
  const fromEnv = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '').trim();
  return fromEnv || DEFAULT_GOOGLE_WEB_CLIENT_ID;
}

export function isGoogleSignInAvailable(): boolean {
  return Boolean(loadGoogleSigninModule());
}

export function configureGoogleSignIn(webClientId?: string): boolean {
  const mod = loadGoogleSigninModule();
  if (!mod) return false;
  const resolvedClientId = (webClientId || getGoogleWebClientId()).trim();
  if (!resolvedClientId) return false;
  if (configuredForClientId === resolvedClientId) return true;
  mod.GoogleSignin.configure({
    webClientId: resolvedClientId,
    offlineAccess: false,
  });
  configuredForClientId = resolvedClientId;
  return true;
}

export async function signInWithGoogleNative(): Promise<GoogleNativeSignInResult> {
  const mod = loadGoogleSigninModule();
  if (!mod) {
    return {
      error: 'Google Sign-In is not available in this build. Please sign in with Email & Password.',
      code: 'google/module-unavailable',
    };
  }

  try {
    configureGoogleSignIn();
    await mod.GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await mod.GoogleSignin.signIn();

    // v16 returns { type: 'cancelled' | 'success', data }
    if (response?.type === 'cancelled') {
      return { cancelled: true };
    }
    if (mod.isSuccessResponse && !mod.isSuccessResponse(response)) {
      return { cancelled: true };
    }

    const idToken: string | undefined = response?.data?.idToken || response?.idToken;
    if (!idToken) {
      return {
        error: 'Google did not return a sign-in token. Please try again or use Email & Password.',
        code: 'google/missing-id-token',
      };
    }

    const googleUser = response?.data?.user || response?.user;
    return {
      idToken,
      email: typeof googleUser?.email === 'string' ? googleUser.email : undefined,
      name: typeof googleUser?.name === 'string' ? googleUser.name : undefined,
    };
  } catch (err: any) {
    const code = String(err?.code || '');
    const message = String(err?.message || '');
    const statusCodes = mod.statusCodes || {};

    if (code && code === String(statusCodes.SIGN_IN_CANCELLED || 'SIGN_IN_CANCELLED')) {
      return { cancelled: true };
    }
    if (code && code === String(statusCodes.IN_PROGRESS || 'IN_PROGRESS')) {
      return { cancelled: true };
    }
    if (code && code === String(statusCodes.PLAY_SERVICES_NOT_AVAILABLE || 'PLAY_SERVICES_NOT_AVAILABLE')) {
      return {
        error: 'Google Play Services is unavailable or outdated on this device. Please update Play Services or use Email & Password.',
        code,
      };
    }
    if (code === '10' || message.includes('DEVELOPER_ERROR')) {
      return {
        error: 'Google Sign-In configuration is updating. Please try Email & Password for now.',
        code: '10',
      };
    }
    if (code === '7' || message.toLowerCase().includes('network')) {
      return {
        error: 'Connection is slow or unavailable. Please check your internet and try again.',
        code: code || 'network',
      };
    }
    if (code === '12501') {
      return { cancelled: true };
    }
    return {
      error: 'Google Sign-In failed. Please try again or use Email & Password.',
      code: code || 'google/unknown',
    };
  }
}

/**
 * Signs out of cached native Google account selection so shared family phones
 * always show the account picker on the next sign-in.
 */
export async function signOutGoogleNative(): Promise<void> {
  const mod = loadGoogleSigninModule();
  if (!mod) return;
  try {
    configureGoogleSignIn();
    await mod.GoogleSignin.signOut();
  } catch {
    // Non-fatal if user signed in via Email/Password or no Google session exists.
  }
}
