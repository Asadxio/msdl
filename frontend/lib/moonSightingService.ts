/**
 * Live Moon Phase & Hilal Crescent Visibility Service
 *
 * Uses keyless CycleCalcs Moon API v2 (`www.cyclecalcs.com/v2/moon`) with
 * safe local synodic-cycle fallback so the Islamic Calendar stays accurate offline.
 * Note: Local Hilal / Ru'yat-e-Hilal committee announcement always remains authoritative.
 */

export interface HilalMoonStatus {
  phaseName: string;
  emoji: string;
  illuminationPercent: number;
  ageDays: number;
  dayOfCycle: number;
  cycleLengthDays: number;
  waxing: boolean;
  hilalAssessment: string;
  source: 'cyclecalcs' | 'offline_estimate';
}

const SYNODIC_MONTH = 29.530588853;
// Known astronomical New Moon epoch: 2000-01-06 18:14 UTC
const KNOWN_NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14, 0);

export function classifyHilalVisibility(ageDays: number, illuminationPercent: number, waxing: boolean): string {
  if (!waxing) {
    return 'Waning moon — past mid-month';
  }
  if (ageDays < 0.7 || illuminationPercent < 0.6) {
    return 'Not yet visible (Wait for 30 days / next sunset)';
  }
  if (ageDays < 1.2 || illuminationPercent < 1.8) {
    return 'Optical aid likely required (borderline crescent)';
  }
  if (ageDays <= 3.5) {
    return 'Young crescent likely visible after Maghrib';
  }
  return 'Waxing moon — clearly visible in evening sky';
}

export function computeOfflineMoonEstimate(referenceDate = new Date()): HilalMoonStatus {
  const daysSince = (referenceDate.getTime() - KNOWN_NEW_MOON_MS) / 86_400_000;
  const ageDays = ((daysSince % SYNODIC_MONTH) + SYNODIC_MONTH) % SYNODIC_MONTH;
  const phaseFrac = ageDays / SYNODIC_MONTH;
  const illuminationPercent = Math.round(((1 - Math.cos(2 * Math.PI * phaseFrac)) / 2) * 1000) / 10;
  const waxing = phaseFrac <= 0.5;
  const dayOfCycle = Math.min(30, Math.floor(ageDays) + 1);

  let phaseName = 'New Moon';
  let emoji = '🌑';
  if (phaseFrac < 0.03 || phaseFrac >= 0.97) {
    phaseName = 'New Moon';
    emoji = '🌑';
  } else if (phaseFrac < 0.22) {
    phaseName = 'Waxing Crescent';
    emoji = '🌒';
  } else if (phaseFrac < 0.28) {
    phaseName = 'First Quarter';
    emoji = '🌓';
  } else if (phaseFrac < 0.47) {
    phaseName = 'Waxing Gibbous';
    emoji = '🌔';
  } else if (phaseFrac < 0.53) {
    phaseName = 'Full Moon';
    emoji = '🌕';
  } else if (phaseFrac < 0.72) {
    phaseName = 'Waning Gibbous';
    emoji = '🌖';
  } else if (phaseFrac < 0.78) {
    phaseName = 'Last Quarter';
    emoji = '🌗';
  } else {
    phaseName = 'Waning Crescent';
    emoji = '🌘';
  }

  return {
    phaseName,
    emoji,
    illuminationPercent,
    ageDays: Math.round(ageDays * 100) / 100,
    dayOfCycle,
    cycleLengthDays: 29.53,
    waxing,
    hilalAssessment: classifyHilalVisibility(ageDays, illuminationPercent, waxing),
    source: 'offline_estimate',
  };
}

export async function fetchLiveMoonStatus(lat = 19.076, lon = 72.8777): Promise<HilalMoonStatus> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = `https://www.cyclecalcs.com/v2/moon?lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const p = json?.data?.phase;
    if (!p || typeof p.illumination_percent !== 'number') {
      throw new Error('Malformed moon response');
    }
    const ageDays = Number(p.age_days || 0);
    const illuminationPercent = Math.round(Number(p.illumination_percent) * 10) / 10;
    const waxing = Boolean(p.waxing);
    return {
      phaseName: String(p.name || 'Moon Phase'),
      emoji: String(p.emoji || '🌙'),
      illuminationPercent,
      ageDays: Math.round(ageDays * 100) / 100,
      dayOfCycle: Number(p.day_of_cycle || Math.floor(ageDays) + 1),
      cycleLengthDays: Number(p.cycle_length_days || 29.53),
      waxing,
      hilalAssessment: classifyHilalVisibility(ageDays, illuminationPercent, waxing),
      source: 'cyclecalcs',
    };
  } catch {
    return computeOfflineMoonEstimate();
  } finally {
    clearTimeout(timer);
  }
}
