const HIJRI_MONTH_NORMALIZATION: Record<string, string> = {
  "Dhuʻl-Qiʻdah": 'Zul Qidah',
  'Dhu’l-Qi’dah': 'Zul Qidah',
  "Dhuʻl-Hijjah": 'Zul Hijjah',
  'Dhu’l-Hijjah': 'Zul Hijjah',
  'Dhu al-Hijjah': 'Zul Hijjah',
  'Rabiʻ I': 'Rabi al-Awwal',
  'Rabi’ I': 'Rabi al-Awwal',
  'Rabiʻ II': 'Rabi al-Thani',
  'Rabi’ II': 'Rabi al-Thani',
};

export function formatHijri(date: Date): string {
  const raw = new Intl.DateTimeFormat('en-TN-u-ca-islamic', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
  return Object.entries(HIJRI_MONTH_NORMALIZATION).reduce(
    (value, [from, to]) => value.replace(from, to),
    raw
  );
}

export function formatTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function formatNextPrayerCountdownUrdu(
  nextPrayerName: string | undefined,
  nextPrayerTime: Date | undefined,
  now: Date
): string {
  if (!nextPrayerName || !nextPrayerTime) return '';
  const msDiff = nextPrayerTime.getTime() - now.getTime();
  if (msDiff <= 0) return '';
  const totalMinutes = Math.max(1, Math.round(msDiff / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  const urduPrayerNames: Record<string, string> = {
    Fajr: 'فجر',
    Sunrise: 'طلوعِ آفتاب',
    Zuhr: 'ظہر',
    Asr: 'عصر',
    Maghrib: 'مغرب',
    Isha: 'عشاء',
  };
  const nameUrdu = urduPrayerNames[nextPrayerName] || nextPrayerName;

  if (hours > 0 && minutes > 0) {
    return `${nameUrdu} کا وقت ${hours} گھنٹے ${minutes} منٹ میں شروع ہوگا`;
  }
  if (hours > 0) {
    return `${nameUrdu} کا وقت ${hours} گھنٹے میں شروع ہوگا`;
  }
  return `${nameUrdu} کا وقت ${minutes} منٹ میں شروع ہوگا`;
}
