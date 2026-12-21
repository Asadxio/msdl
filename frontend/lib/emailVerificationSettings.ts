import {
  sendEmailVerification,
  sendPasswordResetEmail,
  type ActionCodeSettings,
  type User,
} from 'firebase/auth';
import type { Auth } from 'firebase/auth';

/**
 * ActionCodeSettings for Madrasa Tus Salikat Lil Banat Email Verification.
 * 
 * Directs users back to the official application portal upon clicking the link
 * in the verification email, with native Android app redirection and fallback.
 */
export const VERIFICATION_ACTION_CODE_SETTINGS: ActionCodeSettings = {
  url: 'https://suffah.nooreharam.com/auth/verify-redirect',
  handleCodeInApp: true,
  android: {
    packageName: 'com.madrasatussalikat.lilbanat',
    installApp: true,
    minimumVersion: '1',
  },
};

/**
 * ActionCodeSettings for Madrasa Tus Salikat Lil Banat Password Reset.
 * 
 * Directs users back to the official application portal upon completing password reset.
 */
export const PASSWORD_RESET_ACTION_CODE_SETTINGS: ActionCodeSettings = {
  url: 'https://suffah.nooreharam.com/auth/verify-redirect',
  handleCodeInApp: true,
  android: {
    packageName: 'com.madrasatussalikat.lilbanat',
    installApp: true,
    minimumVersion: '1',
  },
};

/**
 * Sends a Firebase email verification message using configured ActionCodeSettings,
 * automatically falling back to default sendEmailVerification(user) if the dynamic
 * link / continue URL configuration is rejected on the current environment.
 */
export async function sendVerificationEmailWithFallback(user: User, timeoutMs = 10000): Promise<void> {
  const runWithTimeout = async (promise: Promise<void>) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        promise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Verification email request timed out')), timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  try {
    await runWithTimeout(sendEmailVerification(user, VERIFICATION_ACTION_CODE_SETTINGS));
  } catch (err: any) {
    const code = String(err?.code || '');
    // Do not retry on rate-limit or network errors where fallback would immediately fail too
    if (code === 'auth/too-many-requests' || code === 'auth/network-request-failed') {
      throw err;
    }
    await runWithTimeout(sendEmailVerification(user));
  }
}

/**
 * Sends a Firebase password reset email using configured ActionCodeSettings,
 * automatically falling back to default sendPasswordResetEmail(auth, email) if
 * the continue URL / dynamic link config is rejected on the current environment.
 */
export async function sendPasswordResetEmailWithFallback(
  auth: Auth,
  email: string,
  timeoutMs = 20000
): Promise<void> {
  const runWithTimeout = async (promise: Promise<void>) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        promise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Password reset request timed out')), timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  try {
    await runWithTimeout(sendPasswordResetEmail(auth, email, PASSWORD_RESET_ACTION_CODE_SETTINGS));
  } catch (err: any) {
    const code = String(err?.code || '');
    if (
      code === 'auth/too-many-requests'
      || code === 'auth/network-request-failed'
      || code === 'auth/user-not-found'
      || code === 'auth/invalid-email'
      || code === 'auth/user-disabled'
    ) {
      throw err;
    }
    await runWithTimeout(sendPasswordResetEmail(auth, email));
  }
}
