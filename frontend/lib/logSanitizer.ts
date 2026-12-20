/**
 * SUFFAH Production Logging Sanitizer & PII/Secret Redaction Engine (Section 8)
 *
 * Ensures secrets, bearer tokens, emails, phone numbers, payment refs, PINs,
 * and raw private message payloads do not leak into device logs or telemetry.
 */

const SENSITIVE_KEY_RE =
  /^(password|passcode|pin|pinhash|pinsalt|secret|token|idtoken|accesstoken|refreshtoken|apikey|authorization|bearer|signature|hmac|razorpay_signature|rzp_signature|email|user_email|phone|guardian_phone|guardian_name|transaction_ref|utr|file_url|media_url|downloadurl|signedurl|recording_url|audio_url|text|message_text)$/i;

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const PHONE_RE = /(?:\+?\d[\d\s\-()]{8,16}\d)/g;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,}\b/g;
const GOOGLE_API_KEY_RE = /\bAIzaSy[A-Za-z0-9_-]{20,}\b/g;
const URL_TOKEN_QUERY_RE = /([?&](?:token|X-Goog-Signature|X-Goog-Credential|Signature|sig|apiKey|key)=)([^&\s]+)/gi;
const BEARER_RE = /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi;

export function maskUid(uid: string): string {
  const clean = String(uid || '').trim();
  if (!clean) return '';
  if (clean.length <= 6) return '***';
  return `${clean.slice(0, 4)}***${clean.slice(-2)}`;
}

export function redactSensitiveText(input: unknown, maxLen = 600): string {
  if (input === null || input === undefined) return '';
  let str = String(input);

  str = str
    .replace(JWT_RE, '[REDACTED_JWT]')
    .replace(GOOGLE_API_KEY_RE, '[REDACTED_API_KEY]')
    .replace(URL_TOKEN_QUERY_RE, '$1[REDACTED_TOKEN]')
    .replace(BEARER_RE, '$1[REDACTED_TOKEN]')
    .replace(EMAIL_RE, '[REDACTED_EMAIL]')
    .replace(PHONE_RE, (match) => {
      const digits = match.replace(/\D/g, '');
      // Avoid masking timestamps or short numeric IDs < 10 digits unless phone-like
      if (digits.length < 10 || digits.length > 15) return match;
      return '[REDACTED_PHONE]';
    });

  if (/(password|secret|authorization|x-razorpay-signature|appcertificate)/i.test(str)) {
    str = str.replace(/((?:password|secret|authorization|x-razorpay-signature|appcertificate)\s*[:=]\s*)([^\s,;]+)/gi, '$1[REDACTED]');
  }

  return str.length > maxLen ? `${str.slice(0, maxLen)}...` : str;
}

export function sanitizeLogMeta(
  value: unknown,
  options?: { isProduction?: boolean; depth?: number }
): unknown {
  const depth = options?.depth ?? 0;
  const isProduction = options?.isProduction ?? (typeof __DEV__ !== 'undefined' ? !__DEV__ : false);

  if (value === null || value === undefined) return value;
  if (depth > 4) return '[TRUNCATED]';

  if (typeof value === 'string') {
    return redactSensitiveText(value);
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      code: (value as any).code || undefined,
      message: redactSensitiveText(value.message),
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeLogMeta(item, { isProduction, depth: depth + 1 }));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    const entries = Object.entries(value as Record<string, unknown>).slice(0, 30);
    for (const [key, val] of entries) {
      if (SENSITIVE_KEY_RE.test(key)) {
        out[key] = '[REDACTED]';
      } else if (isProduction && /^(uid|user_id|target_uid|callerUid|studentUid|teacher_id)$/i.test(key) && typeof val === 'string') {
        out[key] = maskUid(val);
      } else {
        out[key] = sanitizeLogMeta(val, { isProduction, depth: depth + 1 });
      }
    }
    return out;
  }
  return redactSensitiveText(String(value));
}

let consoleGuardInstalled = false;

/**
 * Installs a production-only console filter so release APKs redact PII/secrets
 * even from screen-level console.warn/error calls and silence noisy debug logs.
 */
export function installProductionLogGuard(isProduction: boolean): void {
  if (!isProduction || consoleGuardInstalled) return;
  consoleGuardInstalled = true;

  const origWarn = console.warn.bind(console);
  const origError = console.error.bind(console);

  console.log = () => {};
  console.info = () => {};
  console.debug = () => {};
  console.warn = (...args: unknown[]) => {
    origWarn(...args.map((a) => sanitizeLogMeta(a, { isProduction: true })));
  };
  console.error = (...args: unknown[]) => {
    origError(...args.map((a) => sanitizeLogMeta(a, { isProduction: true })));
  };
}
