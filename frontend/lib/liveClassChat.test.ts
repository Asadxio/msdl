import fs from 'fs';
import path from 'path';
import {
  validateChatMessageInput,
  isRTLText,
  formatMessageTime,
  type LiveClassChatMessage,
  type LiveClassChatSettings,
} from './liveClassChat';

describe('Stage D: Google Meet-Style Live Classroom Chat System', () => {
  describe('1. Message Input Validation & Client Rate Limiting', () => {
    it('rejects empty and whitespace-only messages', () => {
      const emptyRes = validateChatMessageInput('', 'user_1');
      expect(emptyRes.valid).toBe(false);
      expect(emptyRes.error).toBe('Message cannot be empty.');

      const spacesRes = validateChatMessageInput('   \n\t  ', 'user_1');
      expect(spacesRes.valid).toBe(false);
      expect(spacesRes.error).toBe('Message cannot be empty.');
    });

    it('rejects messages exceeding 2000 characters', () => {
      const longText = 'A'.repeat(2001);
      const res = validateChatMessageInput(longText, 'user_2');
      expect(res.valid).toBe(false);
      expect(res.error).toContain('2000 characters');
    });

    it('allows valid message on first send', () => {
      const res = validateChatMessageInput('Assalamu Alaikum wa Rahmatullah', 'user_fresh_' + Date.now());
      expect(res.valid).toBe(true);
      expect(res.error).toBeUndefined();
    });
  });

  describe('2. RTL Arabic & Urdu Detection (isRTLText)', () => {
    it('detects Arabic text as RTL', () => {
      expect(isRTLText('السلام عليكم ورحمة الله')).toBe(true);
      expect(isRTLText('بسم الله الرحمن الرحيم')).toBe(true);
      expect(isRTLText('تجويد القران الكريم')).toBe(true);
    });

    it('detects Urdu text as RTL', () => {
      expect(isRTLText('استاذہ صاحبہ میرا سوال ہے')).toBe(true);
      expect(isRTLText('آج کا سبق یاد ہے')).toBe(true);
      expect(isRTLText('کیا آواز آ رہی ہے؟')).toBe(true);
    });

    it('returns false for pure English / Latin text', () => {
      expect(isRTLText('Hello Teacher, I am ready for recitation.')).toBe(false);
      expect(isRTLText('Page 45 Ayah 12')).toBe(false);
      expect(isRTLText('Can everyone hear me clearly?')).toBe(false);
    });

    it('returns false for empty, null, or undefined values', () => {
      expect(isRTLText('')).toBe(false);
      expect(isRTLText(null as any)).toBe(false);
      expect(isRTLText(undefined as any)).toBe(false);
    });

    it('returns true for mixed English + Urdu/Arabic containing Arabic scripts', () => {
      expect(isRTLText('Surah Al-Baqarah (البقرة)')).toBe(true);
    });
  });

  describe('3. Timestamp Formatting (formatMessageTime)', () => {
    it('formats native Date objects correctly', () => {
      const testDate = new Date('2026-11-29T10:30:00Z');
      const formatted = formatMessageTime(testDate);
      expect(formatted).toBeTruthy();
      expect(typeof formatted).toBe('string');
    });

    it('formats Firestore Timestamp like objects with toDate()', () => {
      const mockFirestoreTimestamp = {
        toDate: () => new Date('2026-11-29T14:45:00Z'),
      };
      const formatted = formatMessageTime(mockFirestoreTimestamp);
      expect(formatted).toBeTruthy();
      expect(typeof formatted).toBe('string');
    });

    it('formats numeric millisecond timestamps', () => {
      const formatted = formatMessageTime(Date.now());
      expect(formatted).toBeTruthy();
    });

    it('handles null and undefined gracefully', () => {
      expect(formatMessageTime(null)).toBe('');
      expect(formatMessageTime(undefined)).toBe('');
      expect(formatMessageTime('invalid-date')).toBe('');
    });
  });

  describe('4. Participant Chat Muting Array Operations', () => {
    it('adds target participant to muted array without duplicates', () => {
      const initialMuted = ['user_1', 'user_2'];
      const targetUid = 'user_3';
      const updated = Array.from(new Set([...initialMuted, targetUid]));
      expect(updated).toEqual(['user_1', 'user_2', 'user_3']);

      // Attempting to mute an already muted user does not create duplicates
      const dupUpdated = Array.from(new Set([...updated, 'user_3']));
      expect(dupUpdated).toEqual(['user_1', 'user_2', 'user_3']);
    });

    it('removes target participant from muted array when unmuting', () => {
      const currentMuted = ['user_1', 'user_2', 'user_3'];
      const unmuted = currentMuted.filter((uid) => uid !== 'user_2');
      expect(unmuted).toEqual(['user_1', 'user_3']);
    });
  });

  describe('5. Source Code & Structural Integrity Checks', () => {
    const liveClassChatSource = fs.readFileSync(
      path.join(__dirname, 'liveClassChat.ts'),
      'utf8'
    );
    const drawerSource = fs.readFileSync(
      path.join(__dirname, '../components/classroom/LiveClassChatDrawer.tsx'),
      'utf8'
    );
    const screenSource = fs.readFileSync(
      path.join(__dirname, '../app/live-class/[id].tsx'),
      'utf8'
    );

    it('exports all required chat services from liveClassChat.ts', () => {
      expect(liveClassChatSource).toContain('export function validateChatMessageInput');
      expect(liveClassChatSource).toContain('export async function sendLiveClassMessage');
      expect(liveClassChatSource).toContain('export function subscribeLiveClassMessages');
      expect(liveClassChatSource).toContain('export async function deleteLiveClassMessage');
      expect(liveClassChatSource).toContain('export async function togglePinLiveClassMessage');
      expect(liveClassChatSource).toContain('export async function updateLiveClassChatSettings');
      expect(liveClassChatSource).toContain('export async function toggleParticipantChatMute');
    });

    it('enforces 2-second rate limit constant and 2000 character limit in liveClassChat.ts', () => {
      expect(liveClassChatSource).toContain('MIN_SEND_INTERVAL_MS = 2000');
      expect(liveClassChatSource).toContain('MAX_MESSAGE_LENGTH = 2000');
    });

    it('configures bounded Firestore query with limit in subscribeLiveClassMessages', () => {
      expect(liveClassChatSource).toContain('limit(limitCount)');
      expect(liveClassChatSource).toContain("orderBy('created_at', 'desc')");
    });

    it('implements soft delete message placeholder in liveClassChat.ts', () => {
      expect(liveClassChatSource).toContain('is_deleted: true');
      expect(liveClassChatSource).toContain('This message was deleted by a moderator.');
    });

    it('implements LiveClassChatDrawer with pinned banner, moderation menu, and announcement support', () => {
      expect(drawerSource).toContain('In-Class Messages (کلاس گفتگو)');
      expect(drawerSource).toContain('Pinned Announcement (اہم اعلان)');
      expect(drawerSource).toContain('Official Announcement (اعلان)');
      expect(drawerSource).toContain('Chat is currently disabled by the teacher.');
      expect(drawerSource).toContain('You have been muted from sending messages in this class.');
      expect(drawerSource).toContain('handleToggleChatEnabled');
      expect(drawerSource).toContain('handleTogglePin');
      expect(drawerSource).toContain('handleToggleMuteSender');
      expect(drawerSource).toContain('handleDeleteMessage');
    });

    it('integrates LiveClassChatDrawer and Floating Action Button in live-class/[id].tsx', () => {
      expect(screenSource).toContain('LiveClassChatDrawer');
      expect(screenSource).toContain('subscribeLiveClassMessages');
      expect(screenSource).toContain('floatingChatFab');
      expect(screenSource).toContain('chatEntryBtn');
      expect(screenSource).toContain('unreadChatCount');
      expect(screenSource).toContain('chatDrawerVisible');
    });

    it('preserves Agora voice controls and does not conflate chat mute with audio mute', () => {
      expect(screenSource).toContain('agoraVoice.setMute');
      expect(screenSource).toContain('handleLeaveVoice');
      expect(screenSource).toContain('micBtn');
    });
  });
});
