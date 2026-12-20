const mockMemoryStore = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (k: string) => mockMemoryStore.get(k) ?? null),
  setItem: jest.fn(async (k: string, v: string) => {
    mockMemoryStore.set(k, v);
  }),
  removeItem: jest.fn(async (k: string) => {
    mockMemoryStore.delete(k);
  }),
}));

import fs from 'fs';
import path from 'path';
import {
  completeItem,
  enqueue,
  getQueue,
  lockReadyItems,
  patchItem,
  type QueueItem,
} from './chatReliability';
import { dedupeMessages, mergeServerAndLocal } from './chatReconciliation';

describe('P0-04 Phase A: chat media_path outbox, retry & reconciliation', () => {
  beforeEach(() => {
    mockMemoryStore.clear();
  });

  it('persists media_path and media_url in offline outbox queue across lock and retry patches', async () => {
    const item: QueueItem = {
      id: 'chat1_c1',
      chat_id: 'chat1',
      organization_id: 'mslb-main',
      created_at_ms: 1_700_000_000_000,
      status: 'pending',
      retry_count: 0,
      next_retry_at_ms: 1_700_000_000_000,
      message_type: 'image',
      media_url: 'https://firebasestorage.example/o/photo.jpg?token=legacy',
      media_path: 'chat_media/chat1/u1/1700000000_photo.jpg',
      media_name: 'photo.jpg',
      media_size: 102400,
      mime_type: 'image/jpeg',
      text: '',
      sender_id: 'u1',
      sender_name: 'Aisha',
      read_by: ['u1'],
      push_dedupe_id: 'chat:chat1:c1',
    };

    await enqueue('chat1', item);
    const locked = await lockReadyItems('chat1', 1_700_000_000_500);
    expect(locked).toHaveLength(1);
    expect(locked[0].media_path).toBe('chat_media/chat1/u1/1700000000_photo.jpg');
    expect(locked[0].media_url).toBe('https://firebasestorage.example/o/photo.jpg?token=legacy');

    // Simulate transient Firestore failure and retry backoff
    await patchItem('chat1', item.id, {
      retry_count: 1,
      status: 'retrying',
      next_retry_at_ms: 1_700_000_003_000,
      locked_until_ms: 0,
    });

    // Not ready before backoff expires
    expect(await lockReadyItems('chat1', 1_700_000_002_000)).toHaveLength(0);

    // Ready after backoff expires with media_path & media_url intact
    const retried = await lockReadyItems('chat1', 1_700_000_003_500);
    expect(retried).toHaveLength(1);
    expect(retried[0].media_path).toBe('chat_media/chat1/u1/1700000000_photo.jpg');
    expect(retried[0].media_url).toBe('https://firebasestorage.example/o/photo.jpg?token=legacy');
    expect(retried[0].mime_type).toBe('image/jpeg');

    await completeItem('chat1', item.id);
    const after = await getQueue('chat1');
    expect(after[0].status).toBe('completed');
    expect(after[0].media_path).toBe('chat_media/chat1/u1/1700000000_photo.jpg');
  });

  it('preserves media_path during RTDB/Firestore merge and clears it on deleted_for_everyone', () => {
    const withPath = {
      id: 'm1',
      client_id: 'c1',
      status: 'sent',
      media_url: 'https://legacy.example/audio.m4a',
      media_path: 'chat_media/chat1/u1/voice.m4a',
      created_at_ms: 1_700_000_000_000,
    };
    const withoutPath = {
      id: 'm1',
      client_id: 'c1',
      status: 'seen',
      read_by: ['u1', 'u2'],
      media_url: 'https://legacy.example/audio.m4a',
      created_at_ms: 1_700_000_000_000,
    };
    const merged = dedupeMessages(mergeServerAndLocal([withoutPath], [withPath]));
    expect(merged).toHaveLength(1);
    expect(merged[0].status).toBe('seen');
    expect(merged[0].media_path).toBe('chat_media/chat1/u1/voice.m4a');

    const deletedCopy = {
      id: 'm2',
      deleted_for_everyone: true,
      is_deleted: true,
      text: '🚫 This message was deleted',
      created_at_ms: 1_700_000_001_000,
    };
    const staleWithPath = {
      id: 'm2',
      deleted_for_everyone: false,
      is_deleted: false,
      media_url: 'https://legacy.example/file.pdf',
      media_path: 'chat_media/chat1/u1/file.pdf',
      created_at_ms: 1_700_000_001_000,
    };
    const deletedMerged = mergeServerAndLocal([staleWithPath], [deletedCopy]);
    expect(deletedMerged[0].deleted_for_everyone).toBe(true);
    expect(deletedMerged[0].media_url).toBeUndefined();
    expect(deletedMerged[0].media_path).toBeUndefined();
  });

  it('wires media_path through outbox, flush, unsend, and protected cache across chat media types', () => {
    const chatSrc = fs.readFileSync(path.resolve(__dirname, '../app/chat/[id].tsx'), 'utf8');
    const rtdbSrc = fs.readFileSync(path.resolve(__dirname, './realtimeChatService.ts'), 'utf8');

    expect(chatSrc).toContain('media_path: storagePath');
    expect(chatSrc).toContain('...(item.media_path ? { media_path: item.media_path } : {})');
    expect(chatSrc).toContain('useProtectedChatMediaUrl');
    expect(chatSrc).toContain('resolveProtectedMediaUrl');
    expect(chatSrc).toContain('invalidateProtectedMediaUrl');
    expect(chatSrc).toContain('cacheKey: item.media_path || item.media_url');
    expect(rtdbSrc).toContain('media_path: payload.media_path || null');
    expect(rtdbSrc).toContain('media_path: null');
  });
});
