/**
 * IslamHouse API v3 Service — Verified Multilingual Global Islamic Library
 *
 * Uses IslamHouse's documented public API key to browse verified books (PDF),
 * articles, fatwas, and audio lectures across Urdu, English, Hindi, Kannada, and Arabic.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export type IslamHouseLang = 'ur' | 'en' | 'hi' | 'kn' | 'ar';
export type IslamHouseType = 'books' | 'articles' | 'audios' | 'fatwa';

export const ISLAMHOUSE_LANGUAGES: Array<{ code: IslamHouseLang; label: string }> = [
  { code: 'ur', label: 'اردو' },
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'kn', label: 'ಕನ್ನಡ' },
  { code: 'ar', label: 'العربية' },
];

export const ISLAMHOUSE_TYPES: Array<{ code: IslamHouseType; label: string; icon: 'book-outline' | 'document-text-outline' | 'headset-outline' | 'help-buoy-outline' }> = [
  { code: 'books', label: 'Books', icon: 'book-outline' },
  { code: 'articles', label: 'Articles', icon: 'document-text-outline' },
  { code: 'audios', label: 'Audio', icon: 'headset-outline' },
  { code: 'fatwa', label: 'Fatwa', icon: 'help-buoy-outline' },
];

export interface IslamHouseItemSummary {
  id: number;
  title: string;
  description: string;
  type: string;
  authors: string[];
  updatedAt?: string;
}

export interface IslamHouseAttachment {
  url: string;
  extensionType: string;
  size: string;
  description: string;
}

export interface IslamHouseItemDetail extends IslamHouseItemSummary {
  fullDescription: string;
  attachments: IslamHouseAttachment[];
}

const ISLAMHOUSE_PUBLIC_KEY = 'paV29H2gm56kvLP';
const ISLAMHOUSE_BASE = `https://api3.islamhouse.com/v3/${ISLAMHOUSE_PUBLIC_KEY}/main`;
const CACHE_PREFIX = '@suffah_ih_list_v1_';
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;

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

export async function fetchIslamHouseList(
  language: IslamHouseLang,
  type: IslamHouseType,
  page = 1,
  limit = 20
): Promise<{ items: IslamHouseItemSummary[]; totalPages: number }> {
  const cacheKey = `${CACHE_PREFIX}${language}_${type}_${page}`;
  if (page === 1) {
    try {
      const raw = await AsyncStorage.getItem(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { fetchedAt: number; items: IslamHouseItemSummary[]; totalPages: number };
        if (Date.now() - parsed.fetchedAt < CACHE_TTL_MS && Array.isArray(parsed.items)) {
          return { items: parsed.items, totalPages: parsed.totalPages || 1 };
        }
      }
    } catch {
      // ignore cache errors
    }
  }

  const url = `${ISLAMHOUSE_BASE}/${encodeURIComponent(type)}/${encodeURIComponent(language)}/${encodeURIComponent(language)}/${page}/${limit}/json`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`IslamHouse list failed (HTTP ${res.status})`);
  const json = await res.json();
  const rawData = Array.isArray(json?.data) ? json.data : [];

  const items: IslamHouseItemSummary[] = rawData
    .map((entry: any) => ({
      id: Number(entry?.id || 0),
      title: String(entry?.title || '').trim(),
      description: String(entry?.description || '').trim(),
      type: String(entry?.type || type).trim(),
      authors: Array.isArray(entry?.prepared_by)
        ? entry.prepared_by.map((p: any) => String(p?.title || '').trim()).filter(Boolean)
        : [],
      updatedAt: entry?.add_date ? String(entry.add_date) : undefined,
    }))
    .filter((i: IslamHouseItemSummary) => i.id > 0 && i.title.length > 0);

  const totalPages = Number(json?.links?.pages_number || page);
  if (page === 1 && items.length > 0) {
    AsyncStorage.setItem(cacheKey, JSON.stringify({ fetchedAt: Date.now(), items, totalPages })).catch(() => {});
  }
  return { items, totalPages };
}

export async function fetchIslamHouseItemDetail(
  id: number,
  language: IslamHouseLang
): Promise<IslamHouseItemDetail> {
  const url = `${ISLAMHOUSE_BASE}/get-item/${id}/${encodeURIComponent(language)}/json`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`IslamHouse item failed (HTTP ${res.status})`);
  const entry = await res.json();

  const attachments: IslamHouseAttachment[] = Array.isArray(entry?.attachments)
    ? entry.attachments
        .map((a: any) => ({
          url: String(a?.url || '').trim(),
          extensionType: String(a?.extension_type || '').trim().toUpperCase(),
          size: String(a?.size || '').trim(),
          description: String(a?.description || '').trim(),
        }))
        .filter((a: IslamHouseAttachment) => /^https?:\/\//i.test(a.url))
    : [];

  return {
    id: Number(entry?.id || id),
    title: String(entry?.title || '').trim(),
    description: String(entry?.description || '').trim(),
    fullDescription: String(entry?.full_description || entry?.description || '').replace(/<[^>]+>/g, '').trim(),
    type: String(entry?.type || '').trim(),
    authors: Array.isArray(entry?.prepared_by)
      ? entry.prepared_by.map((p: any) => String(p?.title || '').trim()).filter(Boolean)
      : [],
    attachments,
  };
}
