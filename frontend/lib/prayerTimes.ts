// ─────────────────────────────────────────────────────────────────────────────
// MSDL — Advanced Islamic Prayer Times Engine (Tauqeet-Level)
// Based on: Astronomical Algorithms (Jean Meeus) + Hanafi Fiqh
// Supports: Shafaq Ahmar/Abyad, Monthly Grid, Moon Phase, Sun Arc, Makruh Windows
// ─────────────────────────────────────────────────────────────────────────────

export type PrayerName =
  | 'Fajr'
  | 'Sunrise'
  | 'Ishraq'
  | 'Chasht'
  | 'Dahwa-e-Kubra'
  | 'Zawal'
  | 'Zuhr'
  | 'Asr'
  | 'Maghrib'
  | 'Isha'
  | 'Tahajjud';

export type PrayerKind = 'fard' | 'sun' | 'nafl' | 'marker' | 'makruh';

export interface PrayerTime {
  name: PrayerName;
  time: Date;
  label: string;
  urduName: string;
  kind: PrayerKind;
  isMakruh?: boolean;
  makruhNote?: string;
}

export interface MakruhWindow {
  label: string;
  urduLabel: string;
  start: Date;
  end: Date;
  reason: string;
}

export interface MoonPhaseInfo {
  phase: number;
  phaseName: string;
  urduPhaseName: string;
  emoji: string;
  illumination: number;
  daysToFullMoon: number;
  daysToNewMoon: number;
}

export type HighLatitudeRule = 'none' | 'middleOfNight' | 'oneSeventh' | 'angleBased';

export interface PrayerAdjustments {
  fajr?: number;
  sunrise?: number;
  zuhr?: number;
  asr?: number;
  maghrib?: number;
  isha?: number;
}

export interface JamaatEntryConfig {
  mode: 'offset' | 'fixed';
  offsetMinutes: number; // e.g. +15 min after Azan (clamped 0..180)
  fixedTime?: string; // 24h "HH:MM" in city timezone
}

export interface JamaatConfig {
  enabled: boolean;
  fajr: JamaatEntryConfig;
  zuhr: JamaatEntryConfig;
  asr: JamaatEntryConfig;
  maghrib: JamaatEntryConfig;
  isha: JamaatEntryConfig;
  jumuahFixedTime?: string; // optional Friday Jumu'ah time "HH:MM"
}

export interface PrayerCalculationSettings {
  method: string;
  fajrAngle: number;
  ishaAngle: number;
  asrFactor: 1 | 2;
  shafaqType?: 'ahmar' | 'abyad';
  timeZone?: string;
  highLatitudeRule?: HighLatitudeRule;
  adjustments?: PrayerAdjustments;
}

export interface DailyPrayerRow {
  date: Date;
  dateStr: string;
  dayName?: string;
  hijriDay: number;
  fajr: string;
  sunrise: string;
  zuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
  sunsetStr: string;
  dayLengthMin: number;
}

export const PRAYER_METHODS: Record<string, PrayerCalculationSettings> = {
  muslimWorldLeague: {
    method: 'Muslim World League',
    fajrAngle: 18,
    ishaAngle: 17,
    asrFactor: 1,
    shafaqType: 'abyad',
  },
  egyptian: {
    method: 'Egyptian General Authority',
    fajrAngle: 19.5,
    ishaAngle: 17.5,
    asrFactor: 1,
    shafaqType: 'ahmar',
  },
  karachi: {
    method: 'University of Islamic Sciences, Karachi (Hanafi)',
    fajrAngle: 18,
    ishaAngle: 18,
    asrFactor: 2,
    shafaqType: 'abyad',
  },
  ummAlQura: {
    method: 'Umm al-Qura, Makkah',
    fajrAngle: 18.5,
    ishaAngle: 90 / 60,
    asrFactor: 1,
    shafaqType: 'ahmar',
  },
  northAmerica: {
    method: 'ISNA / North America',
    fajrAngle: 15,
    ishaAngle: 15,
    asrFactor: 1,
    shafaqType: 'abyad',
  },
};

export function toRadians(value: number) { return (value * Math.PI) / 180; }
export function toDegrees(value: number) { return (value * 180) / Math.PI; }
export function normalizeHour(value: number) { return ((value % 24) + 24) % 24; }
export function normalizeDeg(value: number) { return ((value % 360) + 360) % 360; }

const METHOD_KEY_ALIASES: Record<string, keyof typeof PRAYER_METHODS> = {
  muslimworldleague: 'muslimWorldLeague',
  mwl: 'muslimWorldLeague',
  egyptian: 'egyptian',
  karachi: 'karachi',
  ummalqura: 'ummAlQura',
  northamerica: 'northAmerica',
  isna: 'northAmerica',
};

const SINGLE_TIMEZONE_COUNTRIES: Array<{ pattern: RegExp; timeZone: string }> = [
  { pattern: /\bindia\b/i, timeZone: 'Asia/Kolkata' },
  { pattern: /\b(saudi|arabia|makkah|mecca|madinah|riyadh)\b/i, timeZone: 'Asia/Riyadh' },
  { pattern: /\b(uae|united arab emirates|dubai|abu dhabi)\b/i, timeZone: 'Asia/Dubai' },
  { pattern: /\bpakistan\b/i, timeZone: 'Asia/Karachi' },
  { pattern: /\bbangladesh\b/i, timeZone: 'Asia/Dhaka' },
  { pattern: /\bmalaysia\b/i, timeZone: 'Asia/Kuala_Lumpur' },
  { pattern: /\bturkey|türkiye\b/i, timeZone: 'Europe/Istanbul' },
  { pattern: /\begypt\b/i, timeZone: 'Africa/Cairo' },
  { pattern: /\b(united kingdom|england|uk|great britain)\b/i, timeZone: 'Europe/London' },
];

export function isValidIanaTimeZone(timeZone?: string): timeZone is string {
  if (!timeZone || typeof timeZone !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function resolveCityTimeZone(settings?: { timeZone?: string; country?: string; city?: string }): string | undefined {
  if (settings?.timeZone && isValidIanaTimeZone(settings.timeZone)) {
    return settings.timeZone;
  }
  const country = (settings?.country || '').trim();
  if (country) {
    for (const entry of SINGLE_TIMEZONE_COUNTRIES) {
      if (entry.pattern.test(country)) return entry.timeZone;
    }
  }
  return undefined;
}

export function getDatePartsInTimeZone(
  date: Date,
  timeZone?: string,
): { year: number; month: number; day: number; hour: number; minute: number; second: number } {
  if (timeZone && isValidIanaTimeZone(timeZone)) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      }).formatToParts(date);
      const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || '0');
      const hour = get('hour');
      return {
        year: get('year'),
        month: get('month'),
        day: get('day'),
        hour: hour === 24 ? 0 : hour,
        minute: get('minute'),
        second: get('second'),
      };
    } catch {
      // fall through to local device parts
    }
  }
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hour: date.getHours(),
    minute: date.getMinutes(),
    second: date.getSeconds(),
  };
}

export function getLocalDateKey(date: Date = new Date(), timeZone?: string): string {
  const { year, month, day } = getDatePartsInTimeZone(date, timeZone);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getTimeZoneOffsetHours(date: Date, timeZone?: string): number {
  if (timeZone && isValidIanaTimeZone(timeZone)) {
    try {
      const parts = getDatePartsInTimeZone(date, timeZone);
      const asUtcMs = Date.UTC(
        parts.year,
        parts.month - 1,
        parts.day,
        parts.hour,
        parts.minute,
        parts.second,
      );
      const baseMs = Math.floor(date.getTime() / 1000) * 1000;
      return (asUtcMs - baseMs) / 3600000;
    } catch {
      // fall through to device timezone offset
    }
  }
  return -date.getTimezoneOffset() / 60;
}

export function dayOfYear(date: Date, timeZone?: string) {
  const { year, month, day } = getDatePartsInTimeZone(date, timeZone);
  const start = Date.UTC(year, 0, 0);
  const current = Date.UTC(year, month - 1, day);
  return Math.floor((current - start) / 86400000);
}

export function decimalToDate(base: Date, decimalHour: number, timeZone?: string): Date {
  if (timeZone && isValidIanaTimeZone(timeZone)) {
    const { year, month, day } = getDatePartsInTimeZone(base, timeZone);
    const midDayProbe = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
    const tzOffHours = getTimeZoneOffsetHours(midDayProbe, timeZone);
    const normalizedLocalHour = normalizeHour(decimalHour);
    const roundedLocalMinutes = Math.round(normalizedLocalHour * 60);
    const utcMs = Date.UTC(year, month - 1, day, 0, 0, 0) + roundedLocalMinutes * 60000 - Math.round(tzOffHours * 3600000);
    return new Date(utcMs);
  }
  const date = new Date(base);
  date.setHours(0, 0, 0, 0);
  date.setMinutes(Math.round(normalizeHour(decimalHour) * 60));
  return date;
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60000);
}

export function formatClock(date: Date, timeZone?: string): string {
  const opts: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit', hour12: true };
  if (timeZone && isValidIanaTimeZone(timeZone)) opts.timeZone = timeZone;
  return date.toLocaleTimeString([], opts);
}

export function formatClockShort(date: Date, timeZone?: string): string {
  const opts: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hour12: false };
  if (timeZone && isValidIanaTimeZone(timeZone)) opts.timeZone = timeZone;
  return date.toLocaleTimeString([], opts);
}

export function formatIshaMethodMeta(settings: PrayerCalculationSettings): string {
  if (settings.method === PRAYER_METHODS.ummAlQura.method) {
    return `${Math.round(settings.ishaAngle * 60)}m`;
  }
  const effectiveAngle =
    settings.shafaqType === 'ahmar' && settings.method !== PRAYER_METHODS.egyptian.method
      ? 15
      : settings.ishaAngle;
  return `${effectiveAngle}°`;
}

export function getPrayerCalculationSettings(countryOrMethod?: string): PrayerCalculationSettings {
  const raw = (countryOrMethod || '').trim();
  if (raw && Object.prototype.hasOwnProperty.call(PRAYER_METHODS, raw)) {
    return PRAYER_METHODS[raw];
  }
  const aliasKey = METHOD_KEY_ALIASES[raw.toLowerCase()];
  if (aliasKey) return PRAYER_METHODS[aliasKey];

  const c = raw.toLowerCase();
  if (/(pakistan|india|bangladesh|afghanistan)/.test(c)) return PRAYER_METHODS.karachi;
  if (/(saudi|arabia|makkah|mecca)/.test(c)) return PRAYER_METHODS.ummAlQura;
  if (/(egypt|sudan)/.test(c)) return PRAYER_METHODS.egyptian;
  if (/(united states|usa|canada|america)/.test(c)) return PRAYER_METHODS.northAmerica;
  return PRAYER_METHODS.muslimWorldLeague;
}

export function resolvePrayerCalculationSettings(settings: {
  method?: string;
  country?: string;
  city?: string;
  asrFactor?: 1 | 2;
  shafaqType?: 'ahmar' | 'abyad';
  timeZone?: string;
  highLatitudeRule?: HighLatitudeRule;
  adjustments?: PrayerAdjustments;
}): PrayerCalculationSettings {
  const base =
    !settings.method || settings.method === 'auto'
      ? getPrayerCalculationSettings(settings.country)
      : getPrayerCalculationSettings(settings.method);
  const resolvedTimeZone = resolveCityTimeZone(settings);
  return {
    ...base,
    ...(settings.asrFactor ? { asrFactor: settings.asrFactor } : {}),
    ...(settings.shafaqType ? { shafaqType: settings.shafaqType } : {}),
    ...(resolvedTimeZone ? { timeZone: resolvedTimeZone } : {}),
    highLatitudeRule: settings.highLatitudeRule || 'middleOfNight',
    ...(settings.adjustments ? { adjustments: clampPrayerAdjustments(settings.adjustments) } : {}),
  };
}

export function clampPrayerAdjustments(adj?: PrayerAdjustments): PrayerAdjustments {
  const clamp = (v?: number) => {
    const n = Number(v || 0);
    if (!Number.isFinite(n)) return 0;
    return Math.max(-30, Math.min(30, Math.round(n)));
  };
  return {
    fajr: clamp(adj?.fajr),
    sunrise: clamp(adj?.sunrise),
    zuhr: clamp(adj?.zuhr),
    asr: clamp(adj?.asr),
    maghrib: clamp(adj?.maghrib),
    isha: clamp(adj?.isha),
  };
}

export function resolveHighLatitudeDecimal(
  kind: 'fajr' | 'isha',
  angle: number,
  sunriseDecimal: number,
  sunsetDecimal: number,
  rule: HighLatitudeRule,
): number {
  const nightHours = normalizeHour(sunriseDecimal - sunsetDecimal);
  if (nightHours <= 0 || rule === 'none') {
    return kind === 'fajr' ? normalizeHour(sunriseDecimal - 1.5) : normalizeHour(sunsetDecimal + 1.5);
  }
  let portion = 0.5;
  if (rule === 'oneSeventh') portion = 1 / 7;
  else if (rule === 'angleBased') portion = Math.max(0.05, Math.min(0.5, angle / 60));
  const offsetHours = nightHours * portion;
  return kind === 'fajr'
    ? normalizeHour(sunriseDecimal - offsetHours)
    : normalizeHour(sunsetDecimal + offsetHours);
}

export function canComputeSolarAngle(date: Date, latitude: number, zenith: number, timeZone?: string): boolean {
  const n = dayOfYear(date, timeZone);
  const t = n + 0.5;
  const m = 0.9856 * t - 3.289;
  const l = normalizeDeg(m + 1.916 * Math.sin(toRadians(m)) + 0.02 * Math.sin(toRadians(2 * m)) + 282.634);
  const sinDec = 0.39782 * Math.sin(toRadians(l));
  const cosDec = Math.cos(Math.asin(sinDec));
  const denom = cosDec * Math.cos(toRadians(latitude));
  if (Math.abs(denom) < 1e-6) return false;
  const cosH = (Math.cos(toRadians(zenith)) - sinDec * Math.sin(toRadians(latitude))) / denom;
  return cosH >= -1 && cosH <= 1;
}

export function resolveJamaatTime(
  prayerName: PrayerName,
  azanTime: Date,
  jamaatConfig?: JamaatConfig,
  timeZone?: string,
  dayDate?: Date,
): { time: Date; label: string; isFixed: boolean; isJumuah?: boolean } | null {
  if (!jamaatConfig?.enabled) return null;
  const keyMap: Partial<Record<PrayerName, keyof Pick<JamaatConfig, 'fajr' | 'zuhr' | 'asr' | 'maghrib' | 'isha'>>> = {
    Fajr: 'fajr',
    Zuhr: 'zuhr',
    Asr: 'asr',
    Maghrib: 'maghrib',
    Isha: 'isha',
  };
  const key = keyMap[prayerName];
  if (!key) return null;

  const targetDate = dayDate || azanTime;
  const tz = timeZone && isValidIanaTimeZone(timeZone) ? timeZone : undefined;
  let isFriday = false;
  try {
    const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', ...(tz ? { timeZone: tz } : {}) }).format(targetDate);
    isFriday = weekday === 'Fri';
  } catch {
    isFriday = targetDate.getDay() === 5;
  }

  const parseFixed = (hhmm?: string): Date | null => {
    if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm.trim())) return null;
    const [hStr, mStr] = hhmm.trim().split(':');
    const h = Number(hStr);
    const m = Number(mStr);
    if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
    return decimalToDate(targetDate, h + m / 60, tz);
  };

  if (key === 'zuhr' && isFriday && jamaatConfig.jumuahFixedTime) {
    const jumuahDate = parseFixed(jamaatConfig.jumuahFixedTime);
    if (jumuahDate) {
      return { time: jumuahDate, label: formatClock(jumuahDate, tz), isFixed: true, isJumuah: true };
    }
  }

  const entry = jamaatConfig[key];
  if (!entry) return null;
  if (entry.mode === 'fixed') {
    const fixed = parseFixed(entry.fixedTime);
    if (fixed) return { time: fixed, label: formatClock(fixed, tz), isFixed: true };
  }
  const offset = Math.max(0, Math.min(180, Math.round(Number(entry.offsetMinutes || 0))));
  const dt = addMinutes(azanTime, offset);
  return { time: dt, label: formatClock(dt, tz), isFixed: false };
}

export function solarDeclination(date: Date, timeZone?: string): number {
  return 23.45 * Math.sin(toRadians((360 / 365) * (284 + dayOfYear(date, timeZone))));
}

export function solarTime(
  date: Date,
  latitude: number,
  longitude: number,
  zenith: number,
  afterNoon: boolean,
  timeZone?: string,
): number {
  const n = dayOfYear(date, timeZone);
  const lngHour = longitude / 15;
  const t = n + ((afterNoon ? 18 : 6) - lngHour) / 24;
  const m = 0.9856 * t - 3.289;
  let l = m + 1.916 * Math.sin(toRadians(m)) + 0.02 * Math.sin(toRadians(2 * m)) + 282.634;
  l = normalizeDeg(l);
  let ra = toDegrees(Math.atan(0.91764 * Math.tan(toRadians(l))));
  ra = normalizeDeg(ra);
  const lQuadrant = Math.floor(l / 90) * 90;
  const raQuadrant = Math.floor(ra / 90) * 90;
  ra = (ra + (lQuadrant - raQuadrant)) / 15;
  const sinDec = 0.39782 * Math.sin(toRadians(l));
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosH =
    (Math.cos(toRadians(zenith)) - sinDec * Math.sin(toRadians(latitude))) /
    (cosDec * Math.cos(toRadians(latitude)));
  if (cosH > 1 || cosH < -1) return afterNoon ? 18 : 6;
  const h =
    (afterNoon ? toDegrees(Math.acos(cosH)) : 360 - toDegrees(Math.acos(cosH))) / 15;
  const localMean = h + ra - 0.06571 * t - 6.622;
  const utc = localMean - lngHour;
  let tzOffHours = -date.getTimezoneOffset() / 60;
  if (timeZone && isValidIanaTimeZone(timeZone)) {
    const { year, month, day } = getDatePartsInTimeZone(date, timeZone);
    const probe = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
    tzOffHours = getTimeZoneOffsetHours(probe, timeZone);
  }
  return normalizeHour(utc + tzOffHours);
}

export function asrZenith(date: Date, latitude: number, asrFactor: 1 | 2, timeZone?: string): number {
  const declination = solarDeclination(date, timeZone);
  const angle = toDegrees(
    Math.atan(1 / (asrFactor + Math.tan(toRadians(Math.abs(latitude - declination)))))
  );
  return 90 - angle;
}

export function getSunProgressPercent(now: Date, fajr: Date, isha: Date): number {
  const totalMs = Math.max(1, isha.getTime() - fajr.getTime());
  const elapsed = now.getTime() - fajr.getTime();
  return Math.min(100, Math.max(0, (elapsed / totalMs) * 100));
}

export function getMakruhWindows(sunrise: Date, sunset: Date, zawal: Date): MakruhWindow[] {
  return [
    {
      label: 'Sunrise (Prohibited)',
      urduLabel: 'Sunrise (Prohibited)',
      start: addMinutes(sunrise, -5),
      end: addMinutes(sunrise, 20),
      reason: 'Salah is prohibited: from 5 minutes before sunrise until 20 minutes after sunrise.',
    },
    {
      label: 'Solar Noon / Zawal (Prohibited)',
      urduLabel: 'Solar Noon / Zawal (Prohibited)',
      start: addMinutes(zawal, -5),
      end: addMinutes(zawal, 5),
      reason: 'Salah is prohibited: during exact solar noon (midday zenith).',
    },
    {
      label: 'Sunset (Prohibited)',
      urduLabel: 'Sunset (Prohibited)',
      start: addMinutes(sunset, -20),
      end: addMinutes(sunset, 5),
      reason: 'Salah is prohibited: from 20 minutes before sunset until Maghrib begins.',
    },
  ];
}

export function calculateMoonPhase(date: Date): MoonPhaseInfo {
  const knownNewMoon = new Date('2024-01-11T11:57:00Z').getTime();
  const synodicMonth = 29.53058867;
  const diffDays = (date.getTime() - knownNewMoon) / (1000 * 60 * 60 * 24);
  const cycleProgress = ((diffDays % synodicMonth) + synodicMonth) % synodicMonth;
  const phase = Math.floor(cycleProgress);
  const illumination = (1 - Math.cos(toRadians((cycleProgress / synodicMonth) * 360))) / 2;
  const daysToFullMoon = phase < 15 ? 15 - phase : Math.round(synodicMonth) + 15 - phase;
  const daysToNewMoon = Math.round(synodicMonth) - phase;

  let phaseName = '';
  let urduPhaseName = '';
  let emoji = '';

  if (phase === 0) { phaseName = 'New Moon'; urduPhaseName = 'نیا چاند'; emoji = '🌑'; }
  else if (phase < 7) { phaseName = 'Waxing Crescent'; urduPhaseName = 'ہلال (بڑھتا چاند)'; emoji = '🌒'; }
  else if (phase === 7) { phaseName = 'First Quarter'; urduPhaseName = 'پہلا ربع'; emoji = '🌓'; }
  else if (phase < 15) { phaseName = 'Waxing Gibbous'; urduPhaseName = 'بدر کے قریب'; emoji = '🌔'; }
  else if (phase === 15) { phaseName = 'Full Moon'; urduPhaseName = 'چودھویں کا چاند (بدر)'; emoji = '🌕'; }
  else if (phase < 22) { phaseName = 'Waning Gibbous'; urduPhaseName = 'گھٹتا چاند'; emoji = '🌖'; }
  else if (phase === 22) { phaseName = 'Last Quarter'; urduPhaseName = 'آخری ربع'; emoji = '🌗'; }
  else { phaseName = 'Waning Crescent'; urduPhaseName = 'باریک ہلال'; emoji = '🌘'; }

  return { phase, phaseName, urduPhaseName, emoji, illumination, daysToFullMoon, daysToNewMoon };
}

export function getHijriDate(date: Date, maghribTime?: Date): string {
  let targetDate = new Date(date);
  if (maghribTime && date.getTime() > maghribTime.getTime()) {
    targetDate = new Date(date.getTime() + 24 * 60 * 60 * 1000);
  }
  try {
    return targetDate.toLocaleDateString('en-u-ca-islamic-umalqura', {
      day: 'numeric', month: 'long', year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function getHijriDayNumber(date: Date, maghribTime?: Date): number {
  let targetDate = new Date(date);
  if (maghribTime && date.getTime() > maghribTime.getTime()) {
    targetDate = new Date(date.getTime() + 24 * 60 * 60 * 1000);
  }
  try {
    const str = targetDate.toLocaleDateString('en-u-ca-islamic-umalqura', { day: 'numeric' });
    return parseInt(str) || 0;
  } catch {
    return 0;
  }
}

function getNextDayAnchor(date: Date, timeZone?: string): Date {
  if (timeZone && isValidIanaTimeZone(timeZone)) {
    const { year, month, day } = getDatePartsInTimeZone(date, timeZone);
    return new Date(Date.UTC(year, month - 1, day + 1, 12, 0, 0));
  }
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 12, 0, 0);
}

export function calculateSunsetTime(
  date: Date,
  latitude: number,
  longitude: number,
  altitude?: number,
  timeZone?: string,
): Date {
  const dip = altitude && altitude > 0 ? 0.0347 * Math.sqrt(altitude) : 0;
  const sunsetDecimal = solarTime(date, latitude, longitude, 90.833 + dip, true, timeZone);
  return decimalToDate(date, sunsetDecimal, timeZone);
}

export function calculatePrayerTimes(
  date: Date,
  latitude: number,
  longitude: number,
  settings: PrayerCalculationSettings = PRAYER_METHODS.muslimWorldLeague,
  altitude?: number,
): PrayerTime[] {
  const dip = altitude && altitude > 0 ? 0.0347 * Math.sqrt(altitude) : 0;
  const tz = settings.timeZone && isValidIanaTimeZone(settings.timeZone) ? settings.timeZone : undefined;
  const highLatRule: HighLatitudeRule = settings.highLatitudeRule || 'none';
  const adj = clampPrayerAdjustments(settings.adjustments);

  const sunriseDecimal = solarTime(date, latitude, longitude, 90.833 + dip, false, tz);
  const sunsetDecimal = solarTime(date, latitude, longitude, 90.833 + dip, true, tz);
  const fajrZenith = 90 + settings.fajrAngle + dip;
  const rawFajrDecimal = solarTime(date, latitude, longitude, fajrZenith, false, tz);
  const fajrDecimal =
    highLatRule !== 'none' && !canComputeSolarAngle(date, latitude, fajrZenith, tz)
      ? resolveHighLatitudeDecimal('fajr', settings.fajrAngle, sunriseDecimal, sunsetDecimal, highLatRule)
      : rawFajrDecimal;
  const solarNoonDecimal = (sunriseDecimal + sunsetDecimal) / 2;
  const zuhrDecimal = normalizeHour(solarNoonDecimal + 0.05);

  // Egyptian method uses explicit 17.5° Isha angle; generic Shafaq Ahmar option uses 15° (not 12°).
  const ishaAngle =
    settings.shafaqType === 'ahmar' &&
    settings.method !== PRAYER_METHODS.egyptian.method &&
    settings.method !== PRAYER_METHODS.ummAlQura.method
      ? 15
      : settings.ishaAngle;
  let ishaDecimal: number;
  if (settings.method === PRAYER_METHODS.ummAlQura.method) {
    ishaDecimal = normalizeHour(sunsetDecimal + settings.ishaAngle);
  } else {
    const ishaZenith = 90 + ishaAngle + dip;
    const rawIshaDecimal = solarTime(date, latitude, longitude, ishaZenith, true, tz);
    ishaDecimal =
      highLatRule !== 'none' && !canComputeSolarAngle(date, latitude, ishaZenith, tz)
        ? resolveHighLatitudeDecimal('isha', ishaAngle, sunriseDecimal, sunsetDecimal, highLatRule)
        : rawIshaDecimal;
  }

  const fajr = addMinutes(decimalToDate(date, fajrDecimal, tz), adj.fajr || 0);
  const sunrise = addMinutes(decimalToDate(date, sunriseDecimal, tz), adj.sunrise || 0);
  const zawal = decimalToDate(date, solarNoonDecimal, tz);
  const zuhr = addMinutes(decimalToDate(date, zuhrDecimal, tz), adj.zuhr || 0);
  const sunset = decimalToDate(date, sunsetDecimal, tz);
  const isha = addMinutes(decimalToDate(date, ishaDecimal, tz), adj.isha || 0);

  const asr = addMinutes(
    decimalToDate(
      date,
      solarTime(date, latitude, longitude, asrZenith(date, latitude, settings.asrFactor, tz), true, tz),
      tz,
    ),
    adj.asr || 0,
  );

  const ishraq = addMinutes(sunrise, 20);
  const chasht = addMinutes(sunrise, 120);
  const dahwa = new Date(fajr.getTime() + (sunset.getTime() - fajr.getTime()) / 2);
  const maghrib = addMinutes(addMinutes(sunset, 3), adj.maghrib || 0);

  const tomorrowAnchor = getNextDayAnchor(date, tz);
  const tmrSunriseDec = solarTime(tomorrowAnchor, latitude, longitude, 90.833 + dip, false, tz);
  const tmrSunsetDec = solarTime(tomorrowAnchor, latitude, longitude, 90.833 + dip, true, tz);
  const tmrFajrDec =
    highLatRule !== 'none' && !canComputeSolarAngle(tomorrowAnchor, latitude, fajrZenith, tz)
      ? resolveHighLatitudeDecimal('fajr', settings.fajrAngle, tmrSunriseDec, tmrSunsetDec, highLatRule)
      : solarTime(tomorrowAnchor, latitude, longitude, fajrZenith, false, tz);
  const tomorrowFajr = addMinutes(decimalToDate(tomorrowAnchor, tmrFajrDec, tz), adj.fajr || 0);
  const nightMs = Math.max(1, tomorrowFajr.getTime() - isha.getTime());
  const tahajjud = new Date(isha.getTime() + (nightMs * 2) / 3);

  const times: PrayerTime[] = [
    { name: 'Fajr', time: fajr, label: '', urduName: 'Fajr', kind: 'fard' },
    { name: 'Sunrise', time: sunrise, label: '', urduName: 'Sunrise', kind: 'sun', isMakruh: true, makruhNote: 'Prohibited: until 20m after sunrise' },
    { name: 'Ishraq', time: ishraq, label: '', urduName: 'Ishraq', kind: 'nafl' },
    { name: 'Chasht', time: chasht, label: '', urduName: 'Chasht (Duha)', kind: 'nafl' },
    { name: 'Dahwa-e-Kubra', time: dahwa, label: '', urduName: 'Dahwa-e-Kubra', kind: 'marker' },
    { name: 'Zawal', time: zawal, label: '', urduName: 'Solar Noon (Zawal)', kind: 'makruh', isMakruh: true, makruhNote: 'Prohibited: exact midday zenith' },
    { name: 'Zuhr', time: zuhr, label: '', urduName: 'Zuhr', kind: 'fard' },
    { name: 'Asr', time: asr, label: '', urduName: 'Asr', kind: 'fard' },
    { name: 'Maghrib', time: maghrib, label: '', urduName: 'Maghrib (Iftar)', kind: 'fard' },
    { name: 'Isha', time: isha, label: '', urduName: 'Isha', kind: 'fard' },
    { name: 'Tahajjud', time: tahajjud, label: '', urduName: 'Tahajjud', kind: 'nafl' },
  ];

  return times
    .sort((a, b) => a.time.getTime() - b.time.getTime())
    .map((item) => ({ ...item, label: formatClock(item.time, tz) }));
}

export function getWeeklyPrayerTimes(
  startDate: Date,
  latitude: number,
  longitude: number,
  settings: PrayerCalculationSettings,
  altitude?: number,
): DailyPrayerRow[] {
  const tz = settings.timeZone && isValidIanaTimeZone(settings.timeZone) ? settings.timeZone : undefined;
  const { year, month, day } = getDatePartsInTimeZone(startDate, tz);
  const rows: DailyPrayerRow[] = [];
  for (let offset = 0; offset < 7; offset++) {
    const date = tz
      ? new Date(Date.UTC(year, month - 1, day + offset, 12, 0, 0))
      : new Date(year, month - 1, day + offset, 12, 0, 0);
    const times = calculatePrayerTimes(date, latitude, longitude, settings, altitude);
    const get = (name: string) => {
      const t = times.find((p) => p.name === name);
      return t ? formatClockShort(t.time, tz) : '--:--';
    };
    const maghribTime = times.find((p) => p.name === 'Maghrib')?.time;
    const sunriseT = times.find((p) => p.name === 'Sunrise')?.time;
    const rawSunsetT = calculateSunsetTime(date, latitude, longitude, altitude, tz);
    const dayLenMin = sunriseT ? Math.round((rawSunsetT.getTime() - sunriseT.getTime()) / 60000) : 0;
    const dateOpts: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short' };
    const dayOpts: Intl.DateTimeFormatOptions = { weekday: 'short' };
    if (tz) {
      dateOpts.timeZone = tz;
      dayOpts.timeZone = tz;
    }
    rows.push({
      date,
      dateStr: date.toLocaleDateString('en-GB', dateOpts),
      dayName: date.toLocaleDateString('en-US', dayOpts),
      hijriDay: getHijriDayNumber(date, maghribTime),
      fajr: get('Fajr'),
      sunrise: get('Sunrise'),
      zuhr: get('Zuhr'),
      asr: get('Asr'),
      maghrib: get('Maghrib'),
      isha: get('Isha'),
      sunsetStr: formatClockShort(rawSunsetT, tz),
      dayLengthMin: dayLenMin,
    });
  }
  return rows;
}

export function getMonthlyPrayerTimes(
  year: number,
  month: number,
  latitude: number,
  longitude: number,
  settings: PrayerCalculationSettings,
  altitude?: number,
): DailyPrayerRow[] {
  const tz = settings.timeZone && isValidIanaTimeZone(settings.timeZone) ? settings.timeZone : undefined;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const rows: DailyPrayerRow[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const date = tz ? new Date(Date.UTC(year, month, day, 12, 0, 0)) : new Date(year, month, day);
    const times = calculatePrayerTimes(date, latitude, longitude, settings, altitude);
    const get = (name: string) => {
      const t = times.find((p) => p.name === name);
      return t ? formatClockShort(t.time, tz) : '--:--';
    };
    const maghribTime = times.find((p) => p.name === 'Maghrib')?.time;
    const sunriseT = times.find((p) => p.name === 'Sunrise')?.time;
    const rawSunsetT = calculateSunsetTime(date, latitude, longitude, altitude, tz);
    const dayLenMin = sunriseT
      ? Math.round((rawSunsetT.getTime() - sunriseT.getTime()) / 60000)
      : 0;
    const dateOpts: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short' };
    if (tz) dateOpts.timeZone = tz;
    rows.push({
      date,
      dateStr: date.toLocaleDateString('en-GB', dateOpts),
      hijriDay: getHijriDayNumber(date, maghribTime),
      fajr: get('Fajr'),
      sunrise: get('Sunrise'),
      zuhr: get('Zuhr'),
      asr: get('Asr'),
      maghrib: get('Maghrib'),
      isha: get('Isha'),
      sunsetStr: formatClockShort(rawSunsetT, tz),
      dayLengthMin: dayLenMin,
    });
  }
  return rows;
}

export function getPrayerWindow(
  prayers: PrayerTime[],
  now: Date,
  latitude: number,
  longitude: number,
  settings: PrayerCalculationSettings,
  altitude?: number,
) {
  const tz = settings.timeZone && isValidIanaTimeZone(settings.timeZone) ? settings.timeZone : undefined;
  const fardPrayers = prayers.filter((p) => p.kind === 'fard');
  const tomorrowAnchor = getNextDayAnchor(now, tz);
  const tomorrow = calculatePrayerTimes(
    tomorrowAnchor,
    latitude,
    longitude,
    settings,
    altitude,
  ).filter((p) => p.kind === 'fard');

  const rawPrevious = [...fardPrayers].reverse().find((item) => item.time.getTime() <= now.getTime());
  const isPreFajr = !rawPrevious;
  const previous = rawPrevious || fardPrayers[fardPrayers.length - 1];
  const rawNext = fardPrayers.find((item) => item.time.getTime() > now.getTime());
  const isNextTomorrow = !rawNext;
  const next = rawNext || tomorrow[0];

  const prevTime = isPreFajr
    ? new Date(previous.time.getTime() - 24 * 60 * 60 * 1000)
    : previous.time;

  const duration = Math.max(1, next.time.getTime() - prevTime.getTime());
  const elapsed = Math.max(0, now.getTime() - prevTime.getTime());
  return {
    current: previous,
    next,
    progress: Math.min(1, elapsed / duration),
    isNextTomorrow,
    isPreFajr,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// ADVANCED ASTRONOMY CALCULATIONS
// ─────────────────────────────────────────────────────────────────────────────

/** Format minutes into "Xh Ym" string */
export function formatDuration(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

/** Day length in minutes (from sunrise to sunset) */
export function getDayLengthMinutes(sunrise: Date, sunset: Date): number {
  return Math.round((sunset.getTime() - sunrise.getTime()) / 60000);
}

/**
 * Solar altitude (elevation) in degrees above the horizon at a given moment.
 * Positive = above horizon, negative = below.
 */
export function getSolarAltitude(date: Date, latitude: number, longitude: number): number {
  const n = dayOfYear(date);
  const lngHour = longitude / 15;
  const t = n + (12 - lngHour) / 24;
  const m = 0.9856 * t - 3.289;
  let l = m + 1.916 * Math.sin(toRadians(m)) + 0.02 * Math.sin(toRadians(2 * m)) + 282.634;
  l = normalizeDeg(l);
  const sinDec = 0.39782 * Math.sin(toRadians(l));
  const cosDec = Math.cos(Math.asin(sinDec));
  // Hour angle from current local time
  const localHour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  // Compute local solar noon from verified solarTime sunrise/sunset (handles timezone offset & wrap-around)
  const sunriseDec = solarTime(date, latitude, longitude, 90.833, false);
  const sunsetDec = solarTime(date, latitude, longitude, 90.833, true);
  const span = sunsetDec >= sunriseDec ? sunsetDec - sunriseDec : sunsetDec + 24 - sunriseDec;
  const solarNoonLocal = normalizeHour(sunriseDec + span / 2);
  let hourDiff = localHour - solarNoonLocal;
  if (hourDiff > 12) hourDiff -= 24;
  if (hourDiff < -12) hourDiff += 24;
  const hourAngle = hourDiff * 15;
  const cosZenith =
    sinDec * Math.sin(toRadians(latitude)) +
    cosDec * Math.cos(toRadians(latitude)) * Math.cos(toRadians(hourAngle));
  const zenith = toDegrees(Math.acos(Math.max(-1, Math.min(1, cosZenith))));
  return 90 - zenith;
}

/**
 * Sun azimuth (compass bearing, 0=N, 90=E, 180=S, 270=W) at a given moment.
 */
export function getSunAzimuth(date: Date, latitude: number, longitude: number): number {
  const n = dayOfYear(date);
  const lngHour = longitude / 15;
  const t = n + (12 - lngHour) / 24;
  const m = 0.9856 * t - 3.289;
  let l = m + 1.916 * Math.sin(toRadians(m)) + 0.02 * Math.sin(toRadians(2 * m)) + 282.634;
  l = normalizeDeg(l);
  const sinDec = 0.39782 * Math.sin(toRadians(l));
  const cosDec = Math.cos(Math.asin(sinDec));
  const localHour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  const sunriseDec = solarTime(date, latitude, longitude, 90.833, false);
  const sunsetDec = solarTime(date, latitude, longitude, 90.833, true);
  const span = sunsetDec >= sunriseDec ? sunsetDec - sunriseDec : sunsetDec + 24 - sunriseDec;
  const solarNoonLocal = normalizeHour(sunriseDec + span / 2);
  let hourDiff = localHour - solarNoonLocal;
  if (hourDiff > 12) hourDiff -= 24;
  if (hourDiff < -12) hourDiff += 24;
  const hourAngle = hourDiff * 15;
  const cosZ =
    sinDec * Math.sin(toRadians(latitude)) +
    cosDec * Math.cos(toRadians(latitude)) * Math.cos(toRadians(hourAngle));
  const zenith = toDegrees(Math.acos(Math.max(-1, Math.min(1, cosZ))));
  const denom = Math.sin(toRadians(zenith)) * Math.cos(toRadians(latitude));
  if (Math.abs(denom) < 1e-6) {
    return hourAngle > 0 ? 270 : 90;
  }
  const cosAz = (sinDec - Math.cos(toRadians(zenith)) * Math.sin(toRadians(latitude))) / denom;
  let az = toDegrees(Math.acos(Math.max(-1, Math.min(1, cosAz))));
  if (hourAngle > 0) az = 360 - az;
  return normalizeDeg(az);
}

/**
 * Civil twilight = sun at -6° below horizon.
 * Returns { start: morning civil twilight, end: evening civil twilight }
 */
export function getCivilTwilightTimes(
  date: Date, latitude: number, longitude: number
): { start: Date; end: Date } {
  const CIVIL_ZENITH = 96; // 90 + 6
  const start = decimalToDate(date, solarTime(date, latitude, longitude, CIVIL_ZENITH, false));
  const end = decimalToDate(date, solarTime(date, latitude, longitude, CIVIL_ZENITH, true));
  return { start, end };
}

/**
 * Qibla direction (great circle bearing to Makkah al-Mukarramah).
 * Makkah: 21.4225° N, 39.8262° E
 * Returns compass bearing in degrees (0=N, clockwise).
 */
export function getQiblaDirection(latitude: number, longitude: number): number {
  const MAKKAH_LAT = 21.4225;
  const MAKKAH_LNG = 39.8262;
  const dLng = toRadians(MAKKAH_LNG - longitude);
  const lat1 = toRadians(latitude);
  const lat2 = toRadians(MAKKAH_LAT);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return normalizeDeg(toDegrees(Math.atan2(y, x)));
}

/**
 * Golden hour start/end (sun at +/- 6° above horizon — soft warm light).
 * Returns morning and evening golden hour windows.
 */
export function getGoldenHourTimes(date: Date, latitude: number, longitude: number): {
  morningEnd: Date; eveningStart: Date;
} {
  const GOLDEN_ZENITH = 84; // 90 - 6
  const morningEnd = decimalToDate(date, solarTime(date, latitude, longitude, GOLDEN_ZENITH, false));
  const eveningStart = decimalToDate(date, solarTime(date, latitude, longitude, GOLDEN_ZENITH, true));
  return { morningEnd, eveningStart };
}

/** Get prayer window end time (when next fard starts) for a given fard prayer */
export function getPrayerWindowProgress(
  prayer: { name: string; time: Date; kind: string },
  allPrayers: { name: string; time: Date; kind: string }[],
  now: Date,
): number {
  if (prayer.kind !== 'fard') return 0;
  const fardList = allPrayers.filter(p => p.kind === 'fard').sort((a, b) => a.time.getTime() - b.time.getTime());
  const idx = fardList.findIndex(p => p.name === prayer.name);
  if (idx < 0 || idx >= fardList.length - 1) return 0;
  const windowStart = prayer.time;
  const windowEnd = fardList[idx + 1].time;
  const windowMs = Math.max(1, windowEnd.getTime() - windowStart.getTime());
  const elapsed = now.getTime() - windowStart.getTime();
  return Math.min(1, Math.max(0, elapsed / windowMs));
}

export interface AlAdhanVerificationResult {
  fajr: string;
  sunrise: string;
  dhuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
  hijriDateLabel: string;
  methodName: string;
}

const ALADHAN_METHOD_MAP: Record<string, number> = {
  karachi: 1,
  northAmerica: 2,
  muslimWorldLeague: 3,
  ummAlQura: 4,
  egyptian: 5,
};

/**
 * Verifies daily prayer times & Hijri date against AlAdhan public REST API v1.
 * Maps Asr school (1 = Hanafi, 0 = Shafi'i) and calculation method cleanly.
 */
export async function fetchAlAdhanPrayerTimes(params: {
  latitude: number;
  longitude: number;
  method?: string;
  asrFactor?: 1 | 2;
}): Promise<AlAdhanVerificationResult> {
  const methodId = params.method && ALADHAN_METHOD_MAP[params.method] ? ALADHAN_METHOD_MAP[params.method] : 1;
  const school = params.asrFactor === 1 ? 0 : 1;
  const url = `https://api.aladhan.com/v1/timings?latitude=${params.latitude}&longitude=${params.longitude}&method=${methodId}&school=${school}`;

  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`AlAdhan HTTP ${res.status}`);
    const json = await res.json();
    const timings = json?.data?.timings;
    const hijri = json?.data?.date?.hijri;
    if (!timings?.Fajr || !timings?.Maghrib) {
      throw new Error('AlAdhan timings payload incomplete');
    }
    const cleanTime = (val: string) => String(val).replace(/\s*\([^)]*\)\s*/g, '').trim();
    const hijriLabel = hijri
      ? `${hijri.day} ${hijri.month?.en || ''} ${hijri.year} AH`.trim()
      : '';
    return {
      fajr: cleanTime(timings.Fajr),
      sunrise: cleanTime(timings.Sunrise),
      dhuhr: cleanTime(timings.Dhuhr),
      asr: cleanTime(timings.Asr),
      maghrib: cleanTime(timings.Maghrib),
      isha: cleanTime(timings.Isha),
      hijriDateLabel: hijriLabel,
      methodName: String(json?.data?.meta?.method?.name || 'AlAdhan Verified'),
    };
  } finally {
    clearTimeout(id);
  }
}

