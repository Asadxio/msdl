import { httpsCallable } from 'firebase/functions';

export type ProtectedMediaType = 'chat_media' | 'submission' | 'credential' | 'payment_proof';

export interface ProtectedMediaRequest {
  mediaType: ProtectedMediaType;
  resourceId: string;
  storagePath: string;
  viewerUid?: string;
}

export interface ResolveProtectedMediaOptions extends ProtectedMediaRequest {
  functionsInstance?: any;
  fallbackUrl?: string;
  forceRefresh?: boolean;
  nowMs?: number;
  timeoutMs?: number;
}

export type ProtectedMediaSource =
  | 'cache'
  | 'callable'
  | 'legacy_fallback'
  | 'denied'
  | 'unavailable';

export interface ResolveProtectedMediaResult {
  url: string;
  source: ProtectedMediaSource;
  expiresAtMs?: number;
  errorCode?: string;
}

interface CacheEntry {
  url: string;
  expiresAtMs: number;
  cachedAtMs: number;
}

export const DEFAULT_SIGNED_URL_TTL_MS = 15 * 60 * 1000;
export const SIGNED_URL_REFRESH_BUFFER_MS = 2 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;

const urlCache = new Map<string, CacheEntry>();
const inflightRequests = new Map<string, Promise<ResolveProtectedMediaResult>>();
let cacheEpoch = 0;
const keyEpochs = new Map<string, number>();

function getKeyEpoch(cacheKey: string): number {
  return keyEpochs.get(cacheKey) ?? 0;
}

function bumpKeyEpoch(cacheKey: string): void {
  if (keyEpochs.size > 500) {
    keyEpochs.clear();
    cacheEpoch += 1;
    return;
  }
  keyEpochs.set(cacheKey, getKeyEpoch(cacheKey) + 1);
}

export function normalizeStoragePath(rawPath?: string | null): string {
  if (typeof rawPath !== 'string') return '';
  const cleaned = rawPath.trim().replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('..')) return '';
  return cleaned;
}

export function buildProtectedMediaCacheKey(req: ProtectedMediaRequest): string {
  const cleanPath = normalizeStoragePath(req.storagePath);
  const viewer = (req.viewerUid || 'anon').trim() || 'anon';
  const resource = (req.resourceId || '').trim();
  return `${viewer}:${req.mediaType}:${resource}:${cleanPath}`;
}

function isAuthorizationError(err: unknown): string | null {
  const code = String((err as any)?.code || '').toLowerCase();
  if (
    code === 'functions/permission-denied' ||
    code === 'permission-denied' ||
    code === 'functions/unauthenticated' ||
    code === 'unauthenticated'
  ) {
    return code.replace(/^functions\//, '');
  }
  return null;
}

function isUsableEntry(entry: CacheEntry | undefined, nowMs: number): entry is CacheEntry {
  if (!entry || !entry.url) return false;
  return entry.expiresAtMs - SIGNED_URL_REFRESH_BUFFER_MS > nowMs;
}

function setBoundedCacheEntry(cacheKey: string, entry: CacheEntry): void {
  if (urlCache.has(cacheKey)) {
    urlCache.delete(cacheKey);
  }
  urlCache.set(cacheKey, entry);
  while (urlCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = urlCache.keys().next().value;
    if (oldestKey === undefined) break;
    urlCache.delete(oldestKey);
  }
}

function withCallableTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  if (timeoutMs <= 0) return promise;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Protected media authorization timed out.'));
    }, timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/**
 * Resolves a short-lived signed URL for protected Firebase Storage media
 * using an in-memory TTL cache keyed by viewer + mediaType + resourceId + media_path.
 *
 * Security invariants:
 * - Never falls back to legacy media_url on permission-denied / unauthenticated.
 * - Evicts cached entries immediately on authorization failure.
 * - Falls back to legacy media_url ONLY when media_path is absent or a transient
 *   network/unavailability error occurs for backward compatibility with old clients.
 */
export async function resolveProtectedMediaUrl(
  options: ResolveProtectedMediaOptions
): Promise<ResolveProtectedMediaResult> {
  const {
    mediaType,
    resourceId,
    storagePath,
    viewerUid,
    functionsInstance,
    fallbackUrl = '',
    forceRefresh = false,
    nowMs = Date.now(),
    timeoutMs = 10000,
  } = options;

  const rawTrimmedPath = typeof storagePath === 'string' ? storagePath.trim() : '';
  const cleanPath = normalizeStoragePath(storagePath);
  if (!cleanPath && rawTrimmedPath) {
    return { url: '', source: 'denied', errorCode: 'invalid-path' };
  }
  if (!cleanPath || !resourceId.trim()) {
    return fallbackUrl
      ? { url: fallbackUrl, source: 'legacy_fallback' }
      : { url: '', source: 'unavailable' };
  }

  const cacheKey = buildProtectedMediaCacheKey({
    mediaType,
    resourceId,
    storagePath: cleanPath,
    viewerUid,
  });

  if (!forceRefresh) {
    const cached = urlCache.get(cacheKey);
    if (isUsableEntry(cached, nowMs)) {
      return {
        url: cached.url,
        source: 'cache',
        expiresAtMs: cached.expiresAtMs,
      };
    }
    if (cached) {
      urlCache.delete(cacheKey);
    }
  } else {
    urlCache.delete(cacheKey);
    inflightRequests.delete(cacheKey);
    bumpKeyEpoch(cacheKey);
  }

  if (!functionsInstance) {
    return fallbackUrl
      ? { url: fallbackUrl, source: 'legacy_fallback' }
      : { url: '', source: 'unavailable' };
  }

  const existingInflight = inflightRequests.get(cacheKey);
  if (existingInflight && !forceRefresh) {
    return existingInflight;
  }

  const startCacheEpoch = cacheEpoch;
  const startKeyEpoch = getKeyEpoch(cacheKey);

  let requestPromise: Promise<ResolveProtectedMediaResult> | undefined;
  requestPromise = (async (): Promise<ResolveProtectedMediaResult> => {
    try {
      const resolveFn = httpsCallable<
        { mediaType: ProtectedMediaType; resourceId: string; storagePath: string },
        { url?: string; expiresAtMs?: number }
      >(functionsInstance, 'getProtectedMediaUrl');

      const response = await withCallableTimeout(
        resolveFn({
          mediaType,
          resourceId: resourceId.trim(),
          storagePath: cleanPath,
        }),
        timeoutMs
      );

      const signedUrl = typeof response?.data?.url === 'string' ? response.data.url.trim() : '';
      if (!signedUrl) {
        return fallbackUrl
          ? { url: fallbackUrl, source: 'legacy_fallback' }
          : { url: '', source: 'unavailable' };
      }

      const rawExpiry = response?.data?.expiresAtMs;
      const expiresAtMs =
        typeof rawExpiry === 'number' && Number.isFinite(rawExpiry) && rawExpiry > nowMs
          ? rawExpiry
          : nowMs + DEFAULT_SIGNED_URL_TTL_MS;

      // Only populate cache if neither logout/global clear nor key invalidation occurred while in flight.
      if (cacheEpoch === startCacheEpoch && getKeyEpoch(cacheKey) === startKeyEpoch) {
        setBoundedCacheEntry(cacheKey, {
          url: signedUrl,
          expiresAtMs,
          cachedAtMs: nowMs,
        });
      }

      return {
        url: signedUrl,
        source: 'callable',
        expiresAtMs,
      };
    } catch (err: unknown) {
      const authErrorCode = isAuthorizationError(err);
      if (authErrorCode) {
        urlCache.delete(cacheKey);
        if (cacheEpoch === startCacheEpoch) {
          bumpKeyEpoch(cacheKey);
        }
        return {
          url: '',
          source: 'denied',
          errorCode: authErrorCode,
        };
      }
      return fallbackUrl
        ? { url: fallbackUrl, source: 'legacy_fallback', errorCode: String((err as any)?.code || 'transient_error') }
        : { url: '', source: 'unavailable', errorCode: String((err as any)?.code || 'transient_error') };
    } finally {
      if (requestPromise && inflightRequests.get(cacheKey) === requestPromise) {
        inflightRequests.delete(cacheKey);
      }
    }
  })();

  inflightRequests.set(cacheKey, requestPromise);
  return requestPromise;
}

export function getCachedProtectedMediaUrl(
  req: ProtectedMediaRequest,
  nowMs = Date.now()
): string | null {
  const cleanPath = normalizeStoragePath(req.storagePath);
  if (!cleanPath || !req.resourceId.trim()) return null;
  const cacheKey = buildProtectedMediaCacheKey({ ...req, storagePath: cleanPath });
  const cached = urlCache.get(cacheKey);
  if (isUsableEntry(cached, nowMs)) {
    return cached.url;
  }
  if (cached) {
    urlCache.delete(cacheKey);
  }
  return null;
}

export function invalidateProtectedMediaUrl(req: ProtectedMediaRequest): void {
  const cleanPath = normalizeStoragePath(req.storagePath);
  const resource = (req.resourceId || '').trim();
  if (!cleanPath || !resource) return;

  if (req.viewerUid && req.viewerUid.trim()) {
    const cacheKey = buildProtectedMediaCacheKey({ ...req, resourceId: resource, storagePath: cleanPath });
    urlCache.delete(cacheKey);
    inflightRequests.delete(cacheKey);
    bumpKeyEpoch(cacheKey);
    return;
  }

  // Wildcard invalidation across all viewers on this device (e.g. deleted_for_everyone).
  const suffix = `:${req.mediaType}:${resource}:${cleanPath}`;
  const matchingKeys = new Set<string>();
  for (const key of urlCache.keys()) {
    if (key.endsWith(suffix)) matchingKeys.add(key);
  }
  for (const key of inflightRequests.keys()) {
    if (key.endsWith(suffix)) matchingKeys.add(key);
  }
  for (const key of matchingKeys) {
    urlCache.delete(key);
    inflightRequests.delete(key);
    bumpKeyEpoch(key);
  }
}

export function clearProtectedMediaCache(): void {
  cacheEpoch += 1;
  keyEpochs.clear();
  urlCache.clear();
  inflightRequests.clear();
}

export function getProtectedMediaCacheSize(): number {
  return urlCache.size;
}
