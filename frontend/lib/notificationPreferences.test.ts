jest.mock('@/lib/firebase', () => ({
  auth: { currentUser: { uid: 'u1' } },
  db: {},
}));

jest.mock('@/lib/logger', () => ({
  logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn() },
}));

jest.mock('@/lib/tenantContext', () => ({
  DEFAULT_ORGANIZATION_ID: 'mslb-main',
  getActiveOrganizationIdSync: () => 'mslb-main',
}));

const mockGetDoc = jest.fn();
const mockSetDoc = jest.fn();

jest.mock('firebase/firestore', () => ({
  addDoc: jest.fn(),
  collection: jest.fn(),
  doc: (...args: unknown[]) => ({ path: args.slice(1).join('/') }),
  getDoc: (...args: unknown[]) => mockGetDoc(...args),
  serverTimestamp: () => 'SERVER_TIMESTAMP',
  setDoc: (...args: unknown[]) => mockSetDoc(...args),
}));

import {
  formatMinuteOfDay,
  getNotificationPreferences,
  isValidMinuteOfDay,
  isValidTimeZone,
  normalizeQuietHours,
  updateNotificationPreferences,
} from './notificationCenter';

describe('Notification Preferences (users/{uid}/preferences/notifications)', () => {
  beforeEach(() => {
    mockGetDoc.mockReset();
    mockSetDoc.mockReset();
    mockSetDoc.mockResolvedValue(undefined);
  });

  it('reads canonical users/{uid}/preferences/notifications before legacy fallback', async () => {
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        channels: { assignments: false, live_class: true },
        quiet_hours: { enabled: true, start_minute: 1320, end_minute: 360, timezone: 'Asia/Kolkata' },
        sound_enabled: false,
      }),
    });

    const prefs = await getNotificationPreferences('u1');
    expect(mockGetDoc).toHaveBeenCalledWith({ path: 'users/u1/preferences/notifications' });
    expect(prefs.channels.assignments).toBe(false);
    expect(prefs.channels.chat).toBe(true);
    expect(prefs.sound_enabled).toBe(false);
    expect(prefs.quiet_hours).toEqual({
      enabled: true,
      start_minute: 1320,
      end_minute: 360,
      timezone: 'Asia/Kolkata',
    });
  });

  it('falls back to legacy user_notification_settings/{uid} when canonical doc is absent', async () => {
    mockGetDoc
      .mockResolvedValueOnce({ exists: () => false })
      .mockResolvedValueOnce({
        exists: () => true,
        data: () => ({
          channels: { announcements: false },
          vibration_enabled: false,
        }),
      });

    const prefs = await getNotificationPreferences('u1');
    expect(mockGetDoc).toHaveBeenNthCalledWith(1, { path: 'users/u1/preferences/notifications' });
    expect(mockGetDoc).toHaveBeenNthCalledWith(2, { path: 'user_notification_settings/u1' });
    expect(prefs.channels.announcements).toBe(false);
    expect(prefs.vibration_enabled).toBe(false);
  });

  it('validates quiet-hours minutes and timezone before writing', async () => {
    expect(isValidMinuteOfDay(0)).toBe(true);
    expect(isValidMinuteOfDay(1440)).toBe(false);
    expect(isValidTimeZone('Asia/Kolkata')).toBe(true);
    expect(isValidTimeZone('Not/A_Timezone')).toBe(false);
    expect(formatMinuteOfDay(1320)).toBe('10:00 PM');
    expect(formatMinuteOfDay(360)).toBe('6:00 AM');
    expect(normalizeQuietHours({ start_minute: 9999, timezone: 'bad' }).start_minute).toBe(1320);

    await expect(
      updateNotificationPreferences('u1', {
        quiet_hours: { enabled: true, start_minute: 1500, end_minute: 360, timezone: 'Asia/Kolkata' },
      }),
    ).rejects.toThrow();

    await expect(
      updateNotificationPreferences('u1', {
        quiet_hours: { enabled: true, start_minute: 1320, end_minute: 360, timezone: 'Bad/TZ' },
      }),
    ).rejects.toThrow();

    expect(mockSetDoc).not.toHaveBeenCalled();
  });

  it('persists valid preferences to canonical path and mirrors to legacy path', async () => {
    await updateNotificationPreferences('u1', {
      quiet_hours: { enabled: true, start_minute: 1380, end_minute: 330, timezone: 'Asia/Kolkata' },
    });

    expect(mockSetDoc).toHaveBeenNthCalledWith(
      1,
      { path: 'users/u1/preferences/notifications' },
      expect.objectContaining({
        quiet_hours: { enabled: true, start_minute: 1380, end_minute: 330, timezone: 'Asia/Kolkata' },
      }),
      { merge: true },
    );
    expect(mockSetDoc).toHaveBeenNthCalledWith(
      2,
      { path: 'user_notification_settings/u1' },
      expect.anything(),
      { merge: true },
    );
  });
});
