const assert = require('assert');
const {
  DEFAULT_NOTIFICATION_PREFERENCES,
  isValidMinuteOfDay,
  isValidTimeZone,
  normalizeNotificationPreferences,
  getLocalMinuteOfDay,
  isWithinQuietHours,
  resolvePreferenceChannel,
  shouldDeliverNotificationToUser,
  filterEligibleRecipients,
} = require('../lib/notifications/notificationPreferences');

let passed = 0;
let failed = 0;

async function runTest(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name} -> ${err.message}`);
  }
}

(async () => {
  await runTest('returns safe defaults when document is missing', () => {
    const prefs = normalizeNotificationPreferences(null);
    assert.strictEqual(prefs.channels.assignments, true);
    assert.strictEqual(prefs.channels.live_class, true);
    assert.strictEqual(prefs.quiet_hours.enabled, false);
    assert.strictEqual(prefs.quiet_hours.timezone, 'Asia/Kolkata');
    assert.strictEqual(prefs.sound_enabled, true);
    assert.strictEqual(prefs.vibration_enabled, true);
  });

  await runTest('validates minutes of day and IANA timezones', () => {
    assert.strictEqual(isValidMinuteOfDay(0), true);
    assert.strictEqual(isValidMinuteOfDay(1439), true);
    assert.strictEqual(isValidMinuteOfDay(1440), false);
    assert.strictEqual(isValidMinuteOfDay(-5), false);
    assert.strictEqual(isValidMinuteOfDay(90.5), false);

    assert.strictEqual(isValidTimeZone('Asia/Kolkata'), true);
    assert.strictEqual(isValidTimeZone('Asia/Riyadh'), true);
    assert.strictEqual(isValidTimeZone('Invalid/Zone_XYZ'), false);
    assert.strictEqual(isValidTimeZone(''), false);
  });

  await runTest('falls back cleanly when stored timezone or quiet hours are invalid', () => {
    const prefs = normalizeNotificationPreferences({
      quiet_hours: {
        enabled: true,
        start_minute: 9999,
        end_minute: -10,
        timezone: 'Bad/Timezone',
      },
      channels: { assignments: false },
    });
    assert.strictEqual(prefs.quiet_hours.start_minute, DEFAULT_NOTIFICATION_PREFERENCES.quiet_hours.start_minute);
    assert.strictEqual(prefs.quiet_hours.end_minute, DEFAULT_NOTIFICATION_PREFERENCES.quiet_hours.end_minute);
    assert.strictEqual(prefs.quiet_hours.timezone, 'Asia/Kolkata');
    assert.strictEqual(prefs.channels.assignments, false);
    assert.strictEqual(prefs.channels.chat, true);
  });

  await runTest('evaluates overnight quiet hours accurately across timezones', () => {
    // 2026-12-18T17:30:00Z = 23:00 IST (Asia/Kolkata = UTC+05:30) and 17:30 UTC
    const date = new Date('2026-12-18T17:30:00.000Z');
    assert.strictEqual(getLocalMinuteOfDay(date, 'Asia/Kolkata'), 23 * 60);
    assert.strictEqual(getLocalMinuteOfDay(date, 'UTC'), 17 * 60 + 30);

    const istQuiet = { enabled: true, start_minute: 22 * 60, end_minute: 6 * 60, timezone: 'Asia/Kolkata' };
    const utcQuiet = { enabled: true, start_minute: 22 * 60, end_minute: 6 * 60, timezone: 'UTC' };
    assert.strictEqual(isWithinQuietHours(istQuiet, date), true);
    assert.strictEqual(isWithinQuietHours(utcQuiet, date), false);
  });

  await runTest('evaluates daytime quiet hours and ignores equal start/end window', () => {
    // 2026-12-18T08:30:00Z = 14:00 IST
    const date = new Date('2026-12-18T08:30:00.000Z');
    const daytime = { enabled: true, start_minute: 13 * 60, end_minute: 15 * 60, timezone: 'Asia/Kolkata' };
    assert.strictEqual(isWithinQuietHours(daytime, date), true);

    const equalBounds = { enabled: true, start_minute: 14 * 60, end_minute: 14 * 60, timezone: 'Asia/Kolkata' };
    assert.strictEqual(isWithinQuietHours(equalBounds, date), false);
  });

  await runTest('respects channel opt-outs, muted chat IDs, and call/critical bypasses', () => {
    const date = new Date('2026-12-18T17:30:00.000Z'); // 23:00 IST
    const prefs = normalizeNotificationPreferences({
      channels: { assignments: false, live_class: true, calls: true, announcements: true },
      muted_chat_ids: ['chat_muted'],
      quiet_hours: { enabled: true, start_minute: 22 * 60, end_minute: 6 * 60, timezone: 'Asia/Kolkata' },
    });

    assert.strictEqual(resolvePreferenceChannel('academic'), 'assignments');
    assert.strictEqual(resolvePreferenceChannel('live_classes'), 'live_class');
    assert.strictEqual(shouldDeliverNotificationToUser(prefs, 'academic', { now: date }), false);
    assert.strictEqual(shouldDeliverNotificationToUser(prefs, 'live_class', { now: date }), false);
    assert.strictEqual(shouldDeliverNotificationToUser(prefs, 'announcements', { now: date, bypassQuietHours: true }), true);
    assert.strictEqual(shouldDeliverNotificationToUser(prefs, 'calls', { now: date }), true);
    assert.strictEqual(shouldDeliverNotificationToUser(prefs, 'chat', { chatId: 'chat_muted', now: date, bypassQuietHours: true }), false);
  });

  await runTest('filterEligibleRecipients prefers canonical path and falls back to legacy user_notification_settings', async () => {
    const docs = {
      'users/u1/preferences/notifications': { channels: { assignments: false } },
      'user_notification_settings/u2': {
        quiet_hours: { enabled: true, start_minute: 22 * 60, end_minute: 6 * 60, timezone: 'Asia/Kolkata' },
      },
      'users/u3/preferences/notifications': { channels: { assignments: true } },
    };

    const mockDb = {
      collection(name) {
        return {
          doc(id) {
            return {
              collection(sub) {
                return {
                  doc(subId) {
                    const key = `${name}/${id}/${sub}/${subId}`;
                    return {
                      async get() {
                        return { exists: key in docs, data: () => docs[key] };
                      },
                    };
                  },
                };
              },
              async get() {
                const key = `${name}/${id}`;
                return { exists: key in docs, data: () => docs[key] };
              },
            };
          },
        };
      },
    };

    const duringQuiet = new Date('2026-12-18T17:30:00.000Z'); // 23:00 IST
    const eligible = await filterEligibleRecipients(
      ['u1', 'u2', 'u3', 'u4_missing'],
      'assignments',
      { now: duringQuiet },
      mockDb,
    );
    assert.deepStrictEqual(eligible, ['u3', 'u4_missing']);
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
})();
