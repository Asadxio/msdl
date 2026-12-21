import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '@/lib/firebase';

export interface PlatformConfig {
  maintenance_enabled: boolean;
  maintenance_message: string;
  signups_enabled: boolean;
  ai_enabled: boolean;
  updated_at_ms?: number;
}

export const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
  maintenance_enabled: false,
  maintenance_message: 'SUFFAH is undergoing brief scheduled maintenance. Please check back shortly.',
  signups_enabled: true,
  ai_enabled: true,
};

function normalizePlatformConfig(raw: Record<string, any> | undefined | null): PlatformConfig {
  if (!raw) return DEFAULT_PLATFORM_CONFIG;
  return {
    maintenance_enabled: Boolean(raw.maintenance_enabled),
    maintenance_message:
      typeof raw.maintenance_message === 'string' && raw.maintenance_message.trim()
        ? raw.maintenance_message.trim()
        : DEFAULT_PLATFORM_CONFIG.maintenance_message,
    signups_enabled: raw.signups_enabled !== false,
    ai_enabled: raw.ai_enabled !== false,
    updated_at_ms: typeof raw.updated_at_ms === 'number' ? raw.updated_at_ms : undefined,
  };
}

export function usePlatformConfig(): PlatformConfig {
  const [config, setConfig] = useState<PlatformConfig>(DEFAULT_PLATFORM_CONFIG);

  useEffect(() => {
    if (typeof doc !== 'function' || typeof onSnapshot !== 'function' || !db) {
      return;
    }
    try {
      const ref = doc(db, 'platform_config', 'global');
      const unsub = onSnapshot(
        ref,
        (snap) => {
          setConfig(normalizePlatformConfig(snap.exists() ? (snap.data() as Record<string, any>) : null));
        },
        () => {
          // Keep permissive defaults if offline or rules not yet published
          setConfig(DEFAULT_PLATFORM_CONFIG);
        }
      );
      return () => unsub();
    } catch {
      return;
    }
  }, []);

  return config;
}

export async function savePlatformConfig(patch: Partial<PlatformConfig>): Promise<PlatformConfig> {
  const fn = httpsCallable<Partial<PlatformConfig>, { success: boolean; config: Record<string, any> }>(
    functions,
    'updatePlatformConfig'
  );
  const res = await fn(patch);
  return normalizePlatformConfig(res.data?.config);
}
