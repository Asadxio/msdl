import { useCallback, useEffect, useRef, useState } from 'react';
import { functions } from '@/lib/firebase';
import {
  getCachedProtectedMediaUrl,
  resolveProtectedMediaUrl,
} from '@/lib/protectedMediaCache';

export interface UseProtectedChatMediaUrlParams {
  chatId?: string;
  mediaPath?: string;
  fallbackUrl?: string;
  viewerUid?: string;
  enabled?: boolean;
}

export interface UseProtectedChatMediaUrlState {
  url: string;
  loading: boolean;
  denied: boolean;
  refresh: () => Promise<string>;
}

/**
 * Resolves a protected signed URL for chat attachments (images, voice notes, documents)
 * keyed by media_path, with in-memory TTL caching and safe expiry refresh.
 * Legacy messages without media_path continue to render fallbackUrl directly.
 */
export function useProtectedChatMediaUrl({
  chatId,
  mediaPath,
  fallbackUrl = '',
  viewerUid,
  enabled = true,
}: UseProtectedChatMediaUrlParams): UseProtectedChatMediaUrlState {
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const canResolveProtected = Boolean(enabled && chatId && mediaPath && functions);

  const initialUrl = canResolveProtected
    ? getCachedProtectedMediaUrl({
        mediaType: 'chat_media',
        resourceId: chatId!,
        storagePath: mediaPath!,
        viewerUid,
      }) || ''
    : fallbackUrl;

  const [url, setUrl] = useState<string>(initialUrl);
  const [loading, setLoading] = useState<boolean>(Boolean(canResolveProtected && !initialUrl));
  const [denied, setDenied] = useState<boolean>(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
    };
  }, []);

  const resolve = useCallback(
    async (forceRefresh = false): Promise<string> => {
      const reqId = ++requestIdRef.current;
      if (!enabled) return '';
      if (!chatId || !mediaPath) {
        if (mountedRef.current && reqId === requestIdRef.current) {
          setUrl(fallbackUrl);
          setDenied(false);
          setLoading(false);
        }
        return fallbackUrl;
      }

      if (mountedRef.current && reqId === requestIdRef.current) {
        if (!forceRefresh) {
          setUrl('');
        }
        setDenied(false);
        setLoading(true);
      }

      const result = await resolveProtectedMediaUrl({
        mediaType: 'chat_media',
        resourceId: chatId,
        storagePath: mediaPath,
        viewerUid,
        functionsInstance: functions,
        fallbackUrl,
        forceRefresh,
      });

      if (mountedRef.current && reqId === requestIdRef.current) {
        setUrl(result.url);
        setDenied(result.source === 'denied');
        setLoading(false);
      }
      return result.url;
    },
    [chatId, enabled, fallbackUrl, mediaPath, viewerUid]
  );

  useEffect(() => {
    if (!enabled) {
      requestIdRef.current += 1;
      setUrl('');
      setDenied(false);
      setLoading(false);
      return;
    }

    if (!chatId || !mediaPath) {
      requestIdRef.current += 1;
      setUrl(fallbackUrl);
      setDenied(false);
      setLoading(false);
      return;
    }

    const cached = getCachedProtectedMediaUrl({
      mediaType: 'chat_media',
      resourceId: chatId,
      storagePath: mediaPath,
      viewerUid,
    });
    if (cached) {
      requestIdRef.current += 1;
      setUrl(cached);
      setDenied(false);
      setLoading(false);
      return;
    }

    // Clear recycled FlatList row URL immediately before resolving a different uncached path.
    setUrl('');
    setDenied(false);
    setLoading(true);
    void resolve(false);
  }, [chatId, enabled, fallbackUrl, mediaPath, resolve, viewerUid]);

  const refresh = useCallback(() => resolve(true), [resolve]);

  return { url, loading, denied, refresh };
}
