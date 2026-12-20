import { ENV } from '@/config/environments';
import { redactSensitiveText, sanitizeLogMeta } from '@/lib/logSanitizer';

type StartupMeta = Record<string, unknown>;

const STARTUP_LOG_PREFIX = '[startup]';
const startupStartedAt = Date.now();

export function startupLog(event: string, meta: StartupMeta = {}) {
  const isProd = ENV === 'production';
  if (isProd) return;
  const payload = {
    event: redactSensitiveText(event),
    elapsedMs: Date.now() - startupStartedAt,
    ...(sanitizeLogMeta(meta, { isProduction: false }) as Record<string, unknown>),
  };
  try {
    console.log(`${STARTUP_LOG_PREFIX} ${JSON.stringify(payload)}`);
  } catch {
    console.log(`${STARTUP_LOG_PREFIX} ${redactSensitiveText(event)}`);
  }
}

startupLog('App start');
