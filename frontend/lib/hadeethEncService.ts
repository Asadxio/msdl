/**
 * HadeethEnc API v1 Service — Authentic Hadiths, Grades & Scholarly Explanations (Sharh)
 *
 * Free, keyless public API supporting English (en), Urdu (ur), Hindi (hi),
 * Kannada (kn), and Arabic (ar). Attribution to HadeethEnc.com is required in UI.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export type HadeethEncLanguage = 'ur' | 'en' | 'hi' | 'kn' | 'ar';

export const HADEETHENC_LANGUAGES: Array<{ code: HadeethEncLanguage; label: string; isRtl: boolean }> = [
  { code: 'ur', label: 'اردو', isRtl: true },
  { code: 'en', label: 'English', isRtl: false },
  { code: 'hi', label: 'हिन्दी', isRtl: false },
  { code: 'kn', label: 'ಕನ್ನಡ', isRtl: false },
  { code: 'ar', label: 'العربية', isRtl: true },
];

export interface HadeethEncCategory {
  id: string;
  title: string;
  hadeethsCount: string;
}

export interface HadeethEncListItem {
  id: string;
  title: string;
  snippet?: string;
}

export interface HadeethEncDetail {
  id: string;
  title: string;
  hadeeth: string;
  attribution: string;
  grade: string;
  explanation: string;
  hints: string[];
  hadeethArabic: string;
  explanationArabic?: string;
  wordsMeaningsArabic?: Array<{ word: string; meaning: string }>;
}

const HADEETHENC_BASE = 'https://hadeethenc.com/api/v1';
const CATS_CACHE_PREFIX = '@suffah_henc_cats_v1_';
const DETAIL_CACHE_PREFIX = '@suffah_henc_detail_v1_';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

async function fetchWithTimeout(url: string, timeoutMs = 10000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchHadeethEncCategories(
  language: HadeethEncLanguage
): Promise<HadeethEncCategory[]> {
  const cacheKey = `${CATS_CACHE_PREFIX}${language}`;
  try {
    const raw = await AsyncStorage.getItem(cacheKey);
    if (raw) {
      const parsed = JSON.parse(raw) as { fetchedAt: number; items: HadeethEncCategory[] };
      if (Date.now() - parsed.fetchedAt < CACHE_TTL_MS && Array.isArray(parsed.items)) {
        return parsed.items;
      }
    }
  } catch {
    // ignore cache error
  }

  const res = await fetchWithTimeout(
    `${HADEETHENC_BASE}/categories/roots/?language=${encodeURIComponent(language)}`
  );
  if (!res.ok) throw new Error(`HadeethEnc categories failed (HTTP ${res.status})`);
  const json = await res.json();
  const items: HadeethEncCategory[] = Array.isArray(json)
    ? json.map((c: any) => ({
        id: String(c?.id || ''),
        title: String(c?.title || '').trim(),
        hadeethsCount: String(c?.hadeeths_count || '0'),
      })).filter((c) => c.id && c.title)
    : [];

  AsyncStorage.setItem(cacheKey, JSON.stringify({ fetchedAt: Date.now(), items })).catch(() => {});
  return items;
}

export async function fetchHadeethEncByCategory(
  language: HadeethEncLanguage,
  categoryId: string,
  page = 1,
  perPage = 20
): Promise<{ items: HadeethEncListItem[]; lastPage: number }> {
  const url = `${HADEETHENC_BASE}/hadeeths/list/?language=${encodeURIComponent(language)}&category_id=${encodeURIComponent(categoryId)}&page=${page}&per_page=${perPage}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`HadeethEnc list failed (HTTP ${res.status})`);
  const json = await res.json();
  const rawList = Array.isArray(json?.data) ? json.data : [];
  const items: HadeethEncListItem[] = rawList
    .map((h: any) => ({
      id: String(h?.id || ''),
      title: String(h?.title || '').trim(),
    }))
    .filter((h: HadeethEncListItem) => h.id && h.title);
  const lastPage = Number(json?.meta?.last_page || page);
  return { items, lastPage };
}

export async function searchHadeethEnc(
  language: HadeethEncLanguage,
  phrase: string,
  page = 1,
  perPage = 20
): Promise<HadeethEncListItem[]> {
  const clean = phrase.trim();
  if (!clean) return [];
  const url = `${HADEETHENC_BASE}/hadeeths/search/?language=${encodeURIComponent(language)}&phrase=${encodeURIComponent(clean)}&page=${page}&per_page=${perPage}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`HadeethEnc search failed (HTTP ${res.status})`);
  const json = await res.json();
  const rawList = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : [];
  return rawList
    .map((h: any) => ({
      id: String(h?.id || ''),
      title: String(h?.title || '').trim(),
      snippet: String(h?.hadith_text || '').replace(/<[^>]+>/g, '').trim(),
    }))
    .filter((h: HadeethEncListItem) => h.id && h.title);
}

export async function fetchHadeethEncDetail(
  language: HadeethEncLanguage,
  id: string
): Promise<HadeethEncDetail> {
  const cacheKey = `${DETAIL_CACHE_PREFIX}${language}_${id}`;
  try {
    const raw = await AsyncStorage.getItem(cacheKey);
    if (raw) {
      const parsed = JSON.parse(raw) as HadeethEncDetail;
      if (parsed?.id && parsed?.hadeeth) return parsed;
    }
  } catch {
    // ignore
  }

  const url = `${HADEETHENC_BASE}/hadeeths/one/?language=${encodeURIComponent(language)}&id=${encodeURIComponent(id)}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`HadeethEnc detail failed (HTTP ${res.status})`);
  const j = await res.json();

  const detail: HadeethEncDetail = {
    id: String(j?.id || id),
    title: String(j?.title || '').trim(),
    hadeeth: String(j?.hadeeth || '').trim(),
    attribution: String(j?.attribution || j?.attribution_ar || '').trim(),
    grade: String(j?.grade || j?.grade_ar || '').trim(),
    explanation: String(j?.explanation || '').trim(),
    hints: Array.isArray(j?.hints) ? j.hints.map((h: any) => String(h || '').trim()).filter(Boolean) : [],
    hadeethArabic: String(j?.hadeeth_ar || '').trim(),
    explanationArabic: j?.explanation_ar ? String(j.explanation_ar).trim() : undefined,
    wordsMeaningsArabic: Array.isArray(j?.words_meanings_ar)
      ? j.words_meanings_ar
          .map((w: any) => ({ word: String(w?.word || '').trim(), meaning: String(w?.meaning || '').trim() }))
          .filter((w: { word: string; meaning: string }) => w.word && w.meaning)
      : undefined,
  };

  AsyncStorage.setItem(cacheKey, JSON.stringify(detail)).catch(() => {});
  return detail;
}
