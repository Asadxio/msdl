const mockHttpsCallable = jest.fn();

jest.mock('firebase/functions', () => ({
  httpsCallable: (...args: any[]) => mockHttpsCallable(...args),
}));

import {
  DEFAULT_SIGNED_URL_TTL_MS,
  SIGNED_URL_REFRESH_BUFFER_MS,
  buildProtectedMediaCacheKey,
  clearProtectedMediaCache,
  getCachedProtectedMediaUrl,
  getProtectedMediaCacheSize,
  invalidateProtectedMediaUrl,
  normalizeStoragePath,
  resolveProtectedMediaUrl,
} from './protectedMediaCache';

describe('P0-04 Phase B: protectedMediaCache', () => {
  const fakeFunctions = { name: 'mock-functions' };

  beforeEach(() => {
    clearProtectedMediaCache();
    mockHttpsCallable.mockReset();
  });

  it('normalizes storage paths and builds stable viewer-scoped cache keys from media_path', () => {
    expect(normalizeStoragePath('/chat_media/c1/u1/pic.jpg')).toBe('chat_media/c1/u1/pic.jpg');
    expect(normalizeStoragePath('  chat_media/c1/u1/doc.pdf  ')).toBe('chat_media/c1/u1/doc.pdf');
    expect(normalizeStoragePath('../secret/file.pdf')).toBe('');
    expect(normalizeStoragePath('')).toBe('');

    const keyA = buildProtectedMediaCacheKey({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: '/chat_media/chat_1/u1/file.jpg',
      viewerUid: 'viewer_1',
    });
    const keyB = buildProtectedMediaCacheKey({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/file.jpg',
      viewerUid: 'viewer_1',
    });
    const keyOtherViewer = buildProtectedMediaCacheKey({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/file.jpg',
      viewerUid: 'viewer_2',
    });

    expect(keyA).toBe(keyB);
    expect(keyA).not.toBe(keyOtherViewer);
  });

  it('caches signed URLs in memory across image, audio, and document calls until expiry buffer', async () => {
    const now = 1_700_000_000_000;
    const expiresAtMs = now + DEFAULT_SIGNED_URL_TTL_MS;
    const callableImpl = jest.fn().mockResolvedValue({
      data: { url: 'https://signed.example/chat-img-1', expiresAtMs },
    });
    mockHttpsCallable.mockReturnValue(callableImpl);

    const first = await resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/photo.jpg',
      viewerUid: 'u2',
      functionsInstance: fakeFunctions,
      fallbackUrl: 'https://legacy.example/photo.jpg',
      nowMs: now,
    });
    expect(first).toEqual({
      url: 'https://signed.example/chat-img-1',
      source: 'callable',
      expiresAtMs,
    });
    expect(callableImpl).toHaveBeenCalledTimes(1);
    expect(callableImpl).toHaveBeenCalledWith({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/photo.jpg',
    });

    // Hit inside cache window (1 minute before refresh buffer)
    const cachedHit = await resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/photo.jpg',
      viewerUid: 'u2',
      functionsInstance: fakeFunctions,
      fallbackUrl: 'https://legacy.example/photo.jpg',
      nowMs: expiresAtMs - SIGNED_URL_REFRESH_BUFFER_MS - 60_000,
    });
    expect(cachedHit).toEqual({
      url: 'https://signed.example/chat-img-1',
      source: 'cache',
      expiresAtMs,
    });
    expect(callableImpl).toHaveBeenCalledTimes(1);
  });

  it('refreshes signed URL automatically inside the expiry buffer and when forceRefresh=true', async () => {
    const now = 1_700_000_000_000;
    const callableImpl = jest
      .fn()
      .mockResolvedValueOnce({
        data: { url: 'https://signed.example/v1', expiresAtMs: now + DEFAULT_SIGNED_URL_TTL_MS },
      })
      .mockResolvedValueOnce({
        data: { url: 'https://signed.example/v2', expiresAtMs: now + 2 * DEFAULT_SIGNED_URL_TTL_MS },
      })
      .mockResolvedValueOnce({
        data: { url: 'https://signed.example/v3', expiresAtMs: now + 3 * DEFAULT_SIGNED_URL_TTL_MS },
      });
    mockHttpsCallable.mockReturnValue(callableImpl);

    const r1 = await resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/voice.m4a',
      viewerUid: 'u2',
      functionsInstance: fakeFunctions,
      nowMs: now,
    });
    expect(r1.url).toBe('https://signed.example/v1');

    // Inside refresh buffer -> auto-refresh
    const r2 = await resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/voice.m4a',
      viewerUid: 'u2',
      functionsInstance: fakeFunctions,
      nowMs: now + DEFAULT_SIGNED_URL_TTL_MS - SIGNED_URL_REFRESH_BUFFER_MS + 1_000,
    });
    expect(r2.source).toBe('callable');
    expect(r2.url).toBe('https://signed.example/v2');

    // Explicit forceRefresh (e.g. image/audio playback error retry)
    const r3 = await resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/voice.m4a',
      viewerUid: 'u2',
      functionsInstance: fakeFunctions,
      forceRefresh: true,
      nowMs: now + DEFAULT_SIGNED_URL_TTL_MS,
    });
    expect(r3.source).toBe('callable');
    expect(r3.url).toBe('https://signed.example/v3');
    expect(callableImpl).toHaveBeenCalledTimes(3);
  });

  it('deduplicates concurrent in-flight requests for the same media_path', async () => {
    let resolveDeferred!: (v: any) => void;
    const deferred = new Promise((res) => {
      resolveDeferred = res;
    });
    const callableImpl = jest.fn().mockReturnValue(deferred);
    mockHttpsCallable.mockReturnValue(callableImpl);

    const p1 = resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/notes.pdf',
      viewerUid: 'u2',
      functionsInstance: fakeFunctions,
    });
    const p2 = resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/notes.pdf',
      viewerUid: 'u2',
      functionsInstance: fakeFunctions,
    });

    resolveDeferred({ data: { url: 'https://signed.example/notes.pdf', expiresAtMs: Date.now() + 600_000 } });
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(callableImpl).toHaveBeenCalledTimes(1);
    expect(r1.url).toBe('https://signed.example/notes.pdf');
    expect(r2.url).toBe('https://signed.example/notes.pdf');
  });

  it('fails closed on permission-denied / unauthenticated, evicts cached entry, and never falls back to media_url', async () => {
    const now = 1_700_000_000_000;
    const callableImpl = jest
      .fn()
      .mockResolvedValueOnce({
        data: { url: 'https://signed.example/allowed', expiresAtMs: now + DEFAULT_SIGNED_URL_TTL_MS },
      })
      .mockRejectedValueOnce({ code: 'functions/permission-denied', message: 'Not a participant' })
      .mockRejectedValueOnce({ code: 'functions/unauthenticated', message: 'Sign in required' });
    mockHttpsCallable.mockReturnValue(callableImpl);

    // Seed valid cache first
    await resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/private.jpg',
      viewerUid: 'u2',
      functionsInstance: fakeFunctions,
      fallbackUrl: 'https://legacy.example/private.jpg',
      nowMs: now,
    });
    expect(getCachedProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/private.jpg',
      viewerUid: 'u2',
    }, now)).toBe('https://signed.example/allowed');

    // Force refresh hits permission-denied -> evicts cache & returns denied with empty URL
    const deniedRes = await resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/private.jpg',
      viewerUid: 'u2',
      functionsInstance: fakeFunctions,
      fallbackUrl: 'https://legacy.example/private.jpg',
      forceRefresh: true,
      nowMs: now + 1000,
    });
    expect(deniedRes).toEqual({
      url: '',
      source: 'denied',
      errorCode: 'permission-denied',
    });
    expect(getCachedProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/private.jpg',
      viewerUid: 'u2',
    }, now + 1000)).toBeNull();

    // Unauthenticated also fails closed
    const unauthRes = await resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/private.jpg',
      viewerUid: 'u2',
      functionsInstance: fakeFunctions,
      fallbackUrl: 'https://legacy.example/private.jpg',
      nowMs: now + 2000,
    });
    expect(unauthRes).toEqual({
      url: '',
      source: 'denied',
      errorCode: 'unauthenticated',
    });
  });

  it('preserves legacy fallbackUrl when media_path is missing or on transient network error', async () => {
    const legacy = await resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: '',
      viewerUid: 'u2',
      functionsInstance: fakeFunctions,
      fallbackUrl: 'https://legacy.example/old-doc.pdf',
    });
    expect(legacy).toEqual({ url: 'https://legacy.example/old-doc.pdf', source: 'legacy_fallback' });
    expect(mockHttpsCallable).not.toHaveBeenCalled();

    const callableImpl = jest.fn().mockRejectedValue({ code: 'functions/unavailable', message: 'Offline' });
    mockHttpsCallable.mockReturnValue(callableImpl);

    const transient = await resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/old-doc.pdf',
      viewerUid: 'u2',
      functionsInstance: fakeFunctions,
      fallbackUrl: 'https://legacy.example/old-doc.pdf',
    });
    expect(transient).toEqual({
      url: 'https://legacy.example/old-doc.pdf',
      source: 'legacy_fallback',
      errorCode: 'functions/unavailable',
    });
  });

  it('invalidates single entries cleanly and keeps different viewers isolated', async () => {
    const now = 1_700_000_000_000;
    const callableImpl = jest
      .fn()
      .mockResolvedValueOnce({ data: { url: 'https://signed.example/u1', expiresAtMs: now + 900_000 } })
      .mockResolvedValueOnce({ data: { url: 'https://signed.example/u2', expiresAtMs: now + 900_000 } });
    mockHttpsCallable.mockReturnValue(callableImpl);

    await resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/shared.jpg',
      viewerUid: 'u1',
      functionsInstance: fakeFunctions,
      nowMs: now,
    });
    await resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/shared.jpg',
      viewerUid: 'u2',
      functionsInstance: fakeFunctions,
      nowMs: now,
    });
    expect(getProtectedMediaCacheSize()).toBe(2);

    invalidateProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/shared.jpg',
      viewerUid: 'u1',
    });
    expect(getProtectedMediaCacheSize()).toBe(1);
    expect(
      getCachedProtectedMediaUrl(
        { mediaType: 'chat_media', resourceId: 'chat_1', storagePath: 'chat_media/chat_1/u1/shared.jpg', viewerUid: 'u2' },
        now
      )
    ).toBe('https://signed.example/u2');
  });

  it('prevents stale in-flight requests from re-populating cache after invalidation or logout clear', async () => {
    const now = 1_700_000_000_000;
    let resolveInflightA!: (v: any) => void;
    let resolveInflightB!: (v: any) => void;
    const callableImpl = jest
      .fn()
      .mockReturnValueOnce(new Promise((res) => { resolveInflightA = res; }))
      .mockReturnValueOnce(new Promise((res) => { resolveInflightB = res; }));
    mockHttpsCallable.mockReturnValue(callableImpl);

    const pendingA = resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/deleted.jpg',
      viewerUid: 'u2',
      functionsInstance: fakeFunctions,
      nowMs: now,
    });
    invalidateProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/deleted.jpg',
      viewerUid: 'u2',
    });
    resolveInflightA({
      data: { url: 'https://signed.example/resurrected-a', expiresAtMs: now + 900_000 },
    });
    await pendingA;
    expect(getCachedProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/deleted.jpg',
      viewerUid: 'u2',
    }, now)).toBeNull();

    const pendingB = resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/logout.jpg',
      viewerUid: 'u2',
      functionsInstance: fakeFunctions,
      nowMs: now,
    });
    clearProtectedMediaCache();
    resolveInflightB({
      data: { url: 'https://signed.example/resurrected-b', expiresAtMs: now + 900_000 },
    });
    await pendingB;
    expect(getProtectedMediaCacheSize()).toBe(0);
  });

  it('prevents an older concurrent request from resurrecting a URL denied by forceRefresh', async () => {
    const now = 1_700_000_000_000;
    let resolveSlow!: (v: any) => void;
    const callableImpl = jest
      .fn()
      .mockReturnValueOnce(new Promise((res) => { resolveSlow = res; }))
      .mockRejectedValueOnce({ code: 'functions/permission-denied', message: 'Removed' });
    mockHttpsCallable.mockReturnValue(callableImpl);

    const slowReq = resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/revoked.jpg',
      viewerUid: 'u2',
      functionsInstance: fakeFunctions,
      nowMs: now,
    });
    const forcedReq = await resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/revoked.jpg',
      viewerUid: 'u2',
      functionsInstance: fakeFunctions,
      forceRefresh: true,
      nowMs: now + 500,
    });
    expect(forcedReq.source).toBe('denied');

    resolveSlow({ data: { url: 'https://signed.example/stale-allowed', expiresAtMs: now + 900_000 } });
    await slowReq;
    expect(getCachedProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/revoked.jpg',
      viewerUid: 'u2',
    }, now + 1000)).toBeNull();
  });

  it('supports wildcard invalidation across viewers and rejects path-traversal media_path without legacy fallback', async () => {
    const now = 1_700_000_000_000;
    const callableImpl = jest
      .fn()
      .mockResolvedValueOnce({ data: { url: 'https://signed.example/u1', expiresAtMs: now + 900_000 } })
      .mockResolvedValueOnce({ data: { url: 'https://signed.example/u2', expiresAtMs: now + 900_000 } })
      .mockResolvedValueOnce({ data: { url: 'https://signed.example/other', expiresAtMs: now + 900_000 } });
    mockHttpsCallable.mockReturnValue(callableImpl);

    await resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/unsent.jpg',
      viewerUid: 'u1',
      functionsInstance: fakeFunctions,
      nowMs: now,
    });
    await resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/unsent.jpg',
      viewerUid: 'u2',
      functionsInstance: fakeFunctions,
      nowMs: now,
    });
    await resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/keep.jpg',
      viewerUid: 'u1',
      functionsInstance: fakeFunctions,
      nowMs: now,
    });
    expect(getProtectedMediaCacheSize()).toBe(3);

    invalidateProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/unsent.jpg',
    });
    expect(getProtectedMediaCacheSize()).toBe(1);
    expect(getCachedProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: 'chat_media/chat_1/u1/keep.jpg',
      viewerUid: 'u1',
    }, now)).toBe('https://signed.example/other');

    const traversal = await resolveProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: 'chat_1',
      storagePath: '../secret/file.pdf',
      viewerUid: 'u1',
      functionsInstance: fakeFunctions,
      fallbackUrl: 'https://legacy.example/must-not-use.pdf',
    });
    expect(traversal).toEqual({ url: '', source: 'denied', errorCode: 'invalid-path' });
  });
});
