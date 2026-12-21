import { formatDaysSummary, isTeacherCurrentlyAvailable } from './teacherAvailability';

describe('v1.0.31 settings features helpers', () => {
  it('formats teacher availability days cleanly', () => {
    expect(formatDaysSummary([1, 2, 3, 4, 5, 6, 0])).toBe('Every day');
    expect(formatDaysSummary([1, 3, 5])).toBe('Mon, Wed, Fri');
    expect(formatDaysSummary([])).toBe('No days selected');
  });

  it('evaluates teacher office hours accurately in configured timezone', () => {
    // Disabled means always available
    expect(
      isTeacherCurrentlyAvailable({
        enabled: false,
        start_minute: 9 * 60,
        end_minute: 17 * 60,
        timezone: 'Asia/Kolkata',
        days: [1],
        auto_reply_message: '',
      })
    ).toBe(true);

    // 2026-12-21T06:00:00Z === Monday 11:30 AM IST (minute 690)
    const mondayMorningIst = new Date('2026-12-21T06:00:00Z');
    expect(
      isTeacherCurrentlyAvailable(
        {
          enabled: true,
          start_minute: 9 * 60,
          end_minute: 17 * 60,
          timezone: 'Asia/Kolkata',
          days: [1, 2, 3, 4, 5],
          auto_reply_message: 'Away',
        },
        mondayMorningIst
      )
    ).toBe(true);

    // 2026-12-21T16:00:00Z === Monday 9:30 PM IST (minute 1290)
    const mondayNightIst = new Date('2026-12-21T16:00:00Z');
    expect(
      isTeacherCurrentlyAvailable(
        {
          enabled: true,
          start_minute: 9 * 60,
          end_minute: 17 * 60,
          timezone: 'Asia/Kolkata',
          days: [1, 2, 3, 4, 5],
          auto_reply_message: 'Away',
        },
        mondayNightIst
      )
    ).toBe(false);
  });
});
