/**
 * QuranEnc API v1 + Quran.com v4 Word-by-Word + FawazAhmed0 Quran API Service
 *
 * All endpoints are free, keyless, CORS-enabled public APIs:
 * - QuranEnc v1: verified peer-reviewed translations (Hindi, Kannada, Urdu, English) + footnotes
 * - Quran.com v4: word-by-word Uthmani text, transliteration, English meaning & WBW audio
 * - FawazAhmed0 Quran API (jsDelivr CDN): fast multilingual & Latin/Roman editions
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface QuranEncEdition {
  key: string;
  language: 'hi' | 'kn' | 'ur' | 'en' | 'roman_ur';
  languageLabel: string;
  title: string;
  source: 'quranenc' | 'fawaz_cdn';
  fawazSlug?: string;
}

export const MULTILINGUAL_QURAN_EDITIONS: QuranEncEdition[] = [
  {
    key: 'hindi_omari',
    language: 'hi',
    languageLabel: 'हिन्दी',
    title: 'Hindi (Omari — QuranEnc)',
    source: 'quranenc',
  },
  {
    key: 'kannada_hamza',
    language: 'kn',
    languageLabel: 'ಕನ್ನಡ',
    title: 'Kannada (Hamza — QuranEnc)',
    source: 'quranenc',
  },
  {
    key: 'urdu_junagarhi',
    language: 'ur',
    languageLabel: 'اردو',
    title: 'Urdu (Junagarhi — QuranEnc)',
    source: 'quranenc',
  },
  {
    key: 'english_saheeh',
    language: 'en',
    languageLabel: 'English',
    title: 'English (Saheeh — QuranEnc)',
    source: 'quranenc',
  },
  {
    key: 'urd_muhammadjunagar_la',
    language: 'roman_ur',
    languageLabel: 'Roman Urdu',
    title: 'Roman Urdu (Junagarhi — CDN)',
    source: 'fawaz_cdn',
    fawazSlug: 'urd-muhammadjunagar-la',
  },
  {
    key: 'urd_muhammadtaqiusm',
    language: 'ur',
    languageLabel: 'اردو',
    title: 'Urdu (Mufti Taqi Usmani — CDN)',
    source: 'fawaz_cdn',
    fawazSlug: 'urd-muhammadtaqiusm',
  },
];

export interface AyatTranslationResult {
  editionKey: string;
  language: QuranEncEdition['language'];
  title: string;
  translation: string;
  footnotes?: string;
  source: 'cache' | 'quranenc' | 'fawaz_cdn';
}

export interface QuranWordItem {
  id: number;
  position: number;
  arabic: string;
  transliteration: string;
  meaning: string;
  audioUrl?: string;
}

const QURANENC_BASE = 'https://quranenc.com/api/v1';
const FAWAZ_QURAN_BASE = 'https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions';
const QURANCOM_BASE = 'https://api.quran.com/api/v4';
const WBW_AUDIO_BASE = 'https://audio.qurancdn.com/';

const TR_CACHE_PREFIX = '@suffah_qenc_tr_v1_';
const WBW_CACHE_PREFIX = '@suffah_qcom_wbw_v1_';
const memTrCache = new Map<string, AyatTranslationResult>();
const memWbwCache = new Map<string, QuranWordItem[]>();

async function fetchWithTimeout(url: string, timeoutMs = 9000): Promise<Response> {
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

export async function fetchMultilingualAyatTranslation(
  surahNumber: number,
  ayatNumber: number,
  editionKey: string
): Promise<AyatTranslationResult> {
  const edition =
    MULTILINGUAL_QURAN_EDITIONS.find((e) => e.key === editionKey) ||
    MULTILINGUAL_QURAN_EDITIONS[0];
  const cacheKey = `${edition.key}_${surahNumber}_${ayatNumber}`;

  const memHit = memTrCache.get(cacheKey);
  if (memHit) return { ...memHit, source: 'cache' };

  try {
    const raw = await AsyncStorage.getItem(`${TR_CACHE_PREFIX}${cacheKey}`);
    if (raw) {
      const parsed = JSON.parse(raw) as AyatTranslationResult;
      if (parsed?.translation) {
        memTrCache.set(cacheKey, parsed);
        return { ...parsed, source: 'cache' };
      }
    }
  } catch {
    // non-fatal cache error
  }

  let result: AyatTranslationResult | null = null;

  if (edition.source === 'quranenc') {
    const url = `${QURANENC_BASE}/translation/aya/${encodeURIComponent(edition.key)}/${surahNumber}/${ayatNumber}`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) {
      throw new Error(`QuranEnc returned HTTP ${res.status}`);
    }
    const json = await res.json();
    const item = json?.result;
    const text = String(item?.translation || '').trim();
    if (!text) {
      throw new Error('Translation not available for this verse.');
    }
    result = {
      editionKey: edition.key,
      language: edition.language,
      title: edition.title,
      translation: text,
      footnotes: item?.footnotes ? String(item.footnotes).trim() : undefined,
      source: 'quranenc',
    };
  } else if (edition.fawazSlug) {
    const url = `${FAWAZ_QURAN_BASE}/${encodeURIComponent(edition.fawazSlug)}/${surahNumber}/${ayatNumber}.json`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) {
      throw new Error(`Quran CDN returned HTTP ${res.status}`);
    }
    const json = await res.json();
    const text = String(json?.text || '').trim();
    if (!text) {
      throw new Error('Translation not available for this verse.');
    }
    result = {
      editionKey: edition.key,
      language: edition.language,
      title: edition.title,
      translation: text,
      source: 'fawaz_cdn',
    };
  }

  if (!result) {
    throw new Error('Unsupported Quran translation edition.');
  }

  memTrCache.set(cacheKey, result);
  AsyncStorage.setItem(`${TR_CACHE_PREFIX}${cacheKey}`, JSON.stringify(result)).catch(() => {});
  return result;
}

export async function fetchWordByWordAyat(
  surahNumber: number,
  ayatNumber: number
): Promise<QuranWordItem[]> {
  const cacheKey = `${surahNumber}_${ayatNumber}`;
  const memHit = memWbwCache.get(cacheKey);
  if (memHit) return memHit;

  try {
    const raw = await AsyncStorage.getItem(`${WBW_CACHE_PREFIX}${cacheKey}`);
    if (raw) {
      const parsed = JSON.parse(raw) as QuranWordItem[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        memWbwCache.set(cacheKey, parsed);
        return parsed;
      }
    }
  } catch {
    // non-fatal
  }

  const url = `${QURANCOM_BASE}/verses/by_key/${surahNumber}:${ayatNumber}?words=true&word_fields=text_uthmani`;
  const res = await fetchWithTimeout(url, 10000);
  if (!res.ok) {
    throw new Error(`Quran.com word-by-word returned HTTP ${res.status}`);
  }
  const json = await res.json();
  const rawWords = Array.isArray(json?.verse?.words) ? json.verse.words : [];

  const words: QuranWordItem[] = rawWords
    .filter((w: any) => w?.char_type_name === 'word')
    .map((w: any) => ({
      id: Number(w.id || w.position || 0),
      position: Number(w.position || 0),
      arabic: String(w.text_uthmani || w.text || '').trim(),
      transliteration: String(w.transliteration?.text || '').trim(),
      meaning: String(w.translation?.text || '').trim(),
      audioUrl:
        typeof w.audio_url === 'string' && w.audio_url.trim()
          ? `${WBW_AUDIO_BASE}${w.audio_url.trim().replace(/^\/+/, '')}`
          : undefined,
    }));

  if (words.length > 0) {
    memWbwCache.set(cacheKey, words);
    AsyncStorage.setItem(`${WBW_CACHE_PREFIX}${cacheKey}`, JSON.stringify(words)).catch(() => {});
  }
  return words;
}
