interface SuffahPinKdfNativeModule {
  derivePbkdf2Sha256Async(
    password: string,
    saltHex: string,
    iterations: number,
    keyBytes: number
  ): Promise<string>;
}

let cachedNativeModule: SuffahPinKdfNativeModule | null | undefined;

function getNativeModule(): SuffahPinKdfNativeModule | null {
  if (cachedNativeModule !== undefined) {
    return cachedNativeModule;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const core = require('expo-modules-core') as {
      requireOptionalNativeModule?: <T>(name: string) => T | null;
    };
    if (typeof core?.requireOptionalNativeModule === 'function') {
      cachedNativeModule = core.requireOptionalNativeModule<SuffahPinKdfNativeModule>('SuffahPinKdf') ?? null;
      return cachedNativeModule;
    }
  } catch {
    // Native module registry may be unavailable in Node/Jest unit test environments
  }
  cachedNativeModule = null;
  return null;
}

export function isNativePinKdfAvailable(): boolean {
  const mod = getNativeModule();
  return !!mod && typeof mod.derivePbkdf2Sha256Async === 'function';
}

export async function deriveNativePbkdf2Sha256Async(
  password: string,
  saltHex: string,
  iterations: number,
  keyBytes: number
): Promise<string | null> {
  const mod = getNativeModule();
  if (!mod || typeof mod.derivePbkdf2Sha256Async !== 'function') {
    return null;
  }
  return mod.derivePbkdf2Sha256Async(password, saltHex, iterations, keyBytes);
}
