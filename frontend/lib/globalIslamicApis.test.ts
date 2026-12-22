import {
  MULTILINGUAL_QURAN_EDITIONS,
  fetchMultilingualAyatTranslation,
  fetchWordByWordAyat,
} from './quranEncService';
import {
  HADEETHENC_LANGUAGES,
  fetchHadeethEncCategories,
  fetchHadeethEncDetail,
  searchHadeethEnc,
} from './hadeethEncService';
import {
  fetchIslamHouseItemDetail,
  fetchIslamHouseList,
} from './islamHouseService';
import {
  fetchAudioTafsirCatalog,
  fetchHaramainLiveChannels,
} from './quranExtrasService';
import {
  evaluateProductIngredients,
  lookupBarcodeOpenFoodFacts,
  lookupENumber,
  searchENumbers,
} from './halalCheckerService';
import {
  classifyHilalVisibility,
  computeOfflineMoonEstimate,
  fetchLiveMoonStatus,
} from './moonSightingService';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

describe('Global Free Islamic APIs Integration Suite', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('QuranEnc + Fawaz CDN: fetches Hindi, Kannada, and Roman Urdu ayat translations', async () => {
    expect(MULTILINGUAL_QURAN_EDITIONS.some((e) => e.key === 'hindi_omari')).toBe(true);
    expect(MULTILINGUAL_QURAN_EDITIONS.some((e) => e.key === 'kannada_hamza')).toBe(true);
    expect(MULTILINGUAL_QURAN_EDITIONS.some((e) => e.key === 'urd_muhammadjunagar_la')).toBe(true);

    global.fetch = jest.fn().mockImplementation((url: string) => {
      if (url.includes('quranenc.com/api/v1/translation/aya/hindi_omari/1/1')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ result: { translation: 'अल्लाह के नाम से', footnotes: 'बिसमिल्लाह' } }),
        });
      }
      if (url.includes('urd-muhammadjunagar-la/1/2.json')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ text: 'Sab tareef Allah Taalaa kay liye hai' }),
        });
      }
      return Promise.resolve({ ok: false, status: 404 });
    }) as any;

    const hi = await fetchMultilingualAyatTranslation(1, 1, 'hindi_omari');
    expect(hi.source).toBe('quranenc');
    expect(hi.translation).toBe('अल्लाह के नाम से');
    expect(hi.footnotes).toBe('बिसमिल्लाह');

    const ru = await fetchMultilingualAyatTranslation(1, 2, 'urd_muhammadjunagar_la');
    expect(ru.source).toBe('fawaz_cdn');
    expect(ru.translation).toContain('Sab tareef Allah');
  });

  it('Quran.com v4: parses word-by-word tokens with audio URLs', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        verse: {
          words: [
            {
              id: 1,
              position: 1,
              char_type_name: 'word',
              text_uthmani: 'بِسْمِ',
              audio_url: 'wbw/001_001_001.mp3',
              transliteration: { text: "bis'mi" },
              translation: { text: 'In (the) name' },
            },
            { id: 2, position: 2, char_type_name: 'end', text_uthmani: '١' },
          ],
        },
      }),
    }) as any;

    const words = await fetchWordByWordAyat(1, 1);
    expect(words).toHaveLength(1);
    expect(words[0].arabic).toBe('بِسْمِ');
    expect(words[0].meaning).toBe('In (the) name');
    expect(words[0].audioUrl).toBe('https://audio.qurancdn.com/wbw/001_001_001.mp3');
  });

  it('HadeethEnc v1: supports ur/en/hi/kn/ar categories, search, and Sharh detail', async () => {
    expect(HADEETHENC_LANGUAGES.map((l) => l.code)).toEqual(['ur', 'en', 'hi', 'kn', 'ar']);

    global.fetch = jest.fn().mockImplementation((url: string) => {
      if (url.includes('/categories/roots/')) {
        return Promise.resolve({
          ok: true,
          json: async () => [{ id: '1', title: 'Quran', hadeeths_count: '74' }],
        });
      }
      if (url.includes('/hadeeths/search/')) {
        return Promise.resolve({
          ok: true,
          json: async () => [{ id: '2962', title: 'First matter judged', hadith_text: '<b>Blood</b>' }],
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          id: '2962',
          title: 'First matter judged',
          hadeeth: 'Sample hadith',
          hadeeth_ar: 'أَوَّلُ مَا يُقْضَى',
          attribution: 'Agreed upon',
          grade: 'Sahih',
          explanation: 'Scholarly explanation text',
          hints: ['Preserve human life'],
        }),
      });
    }) as any;

    const cats = await fetchHadeethEncCategories('ur');
    expect(cats[0].id).toBe('1');

    const hits = await searchHadeethEnc('en', 'blood');
    expect(hits[0].snippet).toBe('Blood');

    const detail = await fetchHadeethEncDetail('en', '2962');
    expect(detail.grade).toBe('Sahih');
    expect(detail.explanation).toBe('Scholarly explanation text');
    expect(detail.hints).toEqual(['Preserve human life']);
  });

  it('IslamHouse v3: parses book list and PDF/MP3 attachment details', async () => {
    global.fetch = jest.fn().mockImplementation((url: string) => {
      if (url.includes('/get-item/')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            id: 2847036,
            title: 'Aqeedah Book',
            full_description: '<p>Verified guide</p>',
            type: 'books',
            attachments: [
              { url: 'https://d1.islamhouse.com/book.pdf', extension_type: 'pdf', size: '8 MB', description: 'PDF' },
            ],
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          data: [{ id: 2847036, title: 'Aqeedah Book', description: 'Short', type: 'books', prepared_by: [{ title: 'Author' }] }],
          links: { pages_number: 5 },
        }),
      });
    }) as any;

    const list = await fetchIslamHouseList('ur', 'books');
    expect(list.items).toHaveLength(1);
    expect(list.totalPages).toBe(5);

    const detail = await fetchIslamHouseItemDetail(2847036, 'ur');
    expect(detail.fullDescription).toBe('Verified guide');
    expect(detail.attachments[0].extensionType).toBe('PDF');
  });

  it('MP3Quran v4: parses Haramain live TV and audio tafsir catalog', async () => {
    global.fetch = jest.fn().mockImplementation((url: string) => {
      if (url.includes('/v4/tv')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            data: [
              { id: 1, name: 'قناة القرآن الكريم', stream_url: 'https://win.holol.com/live/quran/playlist.m3u8' },
              { id: 2, name: 'قناة السنة النبوية', stream_url: 'https://win.holol.com/live/sunnah/playlist.m3u8' },
            ],
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          data: [{ id: 1, name: 'Tabari', language: 'ar', item_count: 307 }],
        }),
      });
    }) as any;

    const tv = await fetchHaramainLiveChannels();
    expect(tv).toHaveLength(2);
    expect(tv[0].city).toBe('Makkah');
    expect(tv[1].city).toBe('Madinah');

    const tafsirs = await fetchAudioTafsirCatalog();
    expect(tafsirs[0].itemCount).toBe(307);
  });

  it('Halal Checker: classifies E-numbers, ingredients, and Open Food Facts barcode', async () => {
    expect(lookupENumber('en:e120')?.status).toBe('haram');
    expect(lookupENumber('E471')?.status).toBe('mushbooh');
    expect(lookupENumber('330')?.status).toBe('halal');
    expect(searchENumbers('gelatin')[0].code).toBe('E441');

    const evalRes = evaluateProductIngredients('Sugar, E471, water', ['en:e150d'], []);
    expect(evalRes.overall).toBe('mushbooh');
    expect(evalRes.matchedAdditives.map((a) => a.code).sort()).toEqual(['E150d', 'E471']);

    const haramEval = evaluateProductIngredients('Gelatin, pork lard', [], []);
    expect(haramEval.overall).toBe('haram');

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 1,
        product: {
          product_name: 'Cola Test',
          brands: 'Test',
          ingredients_text: 'Carbonated water, sugar',
          additives_tags: ['en:e150d'],
          labels_tags: [],
        },
      }),
    }) as any;

    const lookup = await lookupBarcodeOpenFoodFacts('5449000000996');
    expect(lookup.found).toBe(true);
    expect(lookup.overall).toBe('halal');
    expect(lookup.matchedAdditives[0].code).toBe('E150d');
  });

  it('Hilal Moon Service: computes offline estimate and parses CycleCalcs v2 live payload', async () => {
    expect(classifyHilalVisibility(0.3, 0.2, true)).toContain('Not yet visible');
    expect(classifyHilalVisibility(1.5, 2.5, true)).toContain('likely visible');
    const offline = computeOfflineMoonEstimate(new Date('2026-12-22T08:45:00Z'));
    expect(offline.source).toBe('offline_estimate');
    expect(offline.illuminationPercent).toBeGreaterThan(0);

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          phase: {
            name: 'Waxing Gibbous',
            emoji: '🌔',
            waxing: true,
            illumination_percent: 95.5,
            age_days: 13.33,
            day_of_cycle: 14,
            cycle_length_days: 29.53,
          },
        },
      }),
    }) as any;

    const live = await fetchLiveMoonStatus(19.076, 72.8777);
    expect(live.source).toBe('cyclecalcs');
    expect(live.illuminationPercent).toBe(95.5);
    expect(live.phaseName).toBe('Waxing Gibbous');
  });
});
