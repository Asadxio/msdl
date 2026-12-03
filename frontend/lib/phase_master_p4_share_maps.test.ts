jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Linking: {
    canOpenURL: jest.fn().mockResolvedValue(true),
    openURL: jest.fn().mockResolvedValue(undefined),
  },
  Share: {
    share: jest.fn().mockResolvedValue({ action: 'sharedAction' }),
  },
}));

import fs from 'fs';
import path from 'path';
import { Linking, Share } from 'react-native';

const mockStore: Record<string, string> = {};

jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache' },
  File: jest.fn(() => ({ uri: 'file:///cache/share.png', write: jest.fn() })),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(true),
  shareAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn((key: string) => Promise.resolve(mockStore[key] ?? null)),
  setItem: jest.fn((key: string, val: string) => {
    mockStore[key] = val;
    return Promise.resolve();
  }),
  removeItem: jest.fn((key: string) => {
    delete mockStore[key];
    return Promise.resolve();
  }),
}));

import {
  buildShareStudioSvg,
  DEFAULT_SHARE_CUSTOMIZATION,
  formatSharePlainText,
  SHARE_TEMPLATES,
  shareStudioTextToDestination,
  wrapTextLines,
} from './shareStudioRenderer';
import {
  buildDirectionsUrl,
  buildOsmMapUrl,
  calculateDistanceKm,
  fetchNearbyPlaces,
  geocodeCityOsm,
  parseOverpassElements,
} from './masjidFinderService';
import { MSLB_LOGO_BASE64 } from './mslbLogoBase64';

const readFrontend = (rel: string) =>
  fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

describe('Phase 4 Verification: WS02 Universal Share Studio & WS07 Nearby Masjids', () => {
  beforeEach(() => {
    Object.keys(mockStore).forEach((k) => delete mockStore[k]);
    jest.clearAllMocks();
  });

  describe('WS02: Universal Share Studio Renderer & Multi-Screen Integration', () => {
    it('generates 1080x1350 pure SVG with official MSLB logo, RTL support, and zero foreignObject', () => {
      const svg = buildShareStudioSvg(
        {
          contentType: 'quran',
          badgeText: 'Al-Quran • Surah 1',
          title: 'سورة الفاتحة (Al-Fatiha)',
          subtitle: 'Ayat 5',
          arabicText: 'إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ',
          urduText: 'ہم تیری ہی عبادت کرتے ہیں اور تجھ ہی سے مدد مانگتے ہیں۔',
          englishText: 'You alone we worship and You alone we ask for help.',
          attribution: 'Surah Al-Fatiha, Ayat 5',
        },
        {
          ...DEFAULT_SHARE_CUSTOMIZATION,
          templateId: 'emerald_sanad',
          backgroundColor: SHARE_TEMPLATES.emerald_sanad.paperColor,
          textColor: SHARE_TEMPLATES.emerald_sanad.textColor,
          patternStyle: 'geometric_star',
          layoutStyle: 'banner_header',
          logoPosition: 'bottom_center',
          textAlignment: 'right',
        }
      );

      expect(svg).toContain('width="1080" height="1350"');
      expect(svg).toContain(MSLB_LOGO_BASE64);
      expect(svg).toContain('direction="rtl"');
      expect(svg).toContain('suffah-geo');
      expect(svg).toContain('Surah Al-Fatiha, Ayat 5');
      expect(svg).not.toContain('<foreignObject');
    });

    it('hides attribution and borders when disabled in studio controls', () => {
      const svg = buildShareStudioSvg(
        {
          contentType: 'hadith',
          title: 'Seeking Knowledge',
          arabicText: 'طَلَبُ الْعِلْمِ فَرِيضَةٌ',
          attribution: 'Ibn Majah 224',
        },
        {
          ...DEFAULT_SHARE_CUSTOMIZATION,
          showAttribution: false,
          showBorderAndOrnaments: false,
          patternStyle: 'minimal',
        }
      );

      expect(svg).not.toContain('Ibn Majah 224');
      expect(svg).not.toContain('suffah-arabesque');
      expect(svg).not.toContain('rx="28"');
    });

    it('formats clean multilingual plain text & handles long line wrapping cleanly', () => {
      const text = formatSharePlainText(
        {
          contentType: 'dua',
          title: 'Morning Dua',
          arabicText: 'أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ',
          urduText: 'ہم نے صبح کی اور تمام بادشاہی اللہ کے لیے ہے۔',
          attribution: 'Hisn al-Muslim',
        },
        true
      );
      expect(text).toContain('Morning Dua');
      expect(text).toContain('أَصْبَحْنَا');
      expect(text).toContain('Hisn al-Muslim');
      expect(text).toContain('SUFFAH');

      const lines = wrapTextLines(
        'This is a long educational paragraph explaining Fiqh and Islamic ethics across multiple wrapped lines.',
        28,
        5
      );
      expect(lines.length).toBeGreaterThan(1);
      expect(lines.length).toBeLessThanOrEqual(5);
    });

    it('routes social shares cleanly to WhatsApp, Telegram, or OS Share Sheet', async () => {
      const payload = { contentType: 'educational' as const, title: 'Noor', englishText: 'Beneficial knowledge' };
      await shareStudioTextToDestination(payload, DEFAULT_SHARE_CUSTOMIZATION, 'whatsapp');
      expect(Linking.openURL).toHaveBeenCalledWith(expect.stringContaining('whatsapp://send?text='));

      await shareStudioTextToDestination(payload, DEFAULT_SHARE_CUSTOMIZATION, 'telegram');
      expect(Linking.openURL).toHaveBeenCalledWith(expect.stringContaining('tg://msg?text='));

      await shareStudioTextToDestination(payload, DEFAULT_SHARE_CUSTOMIZATION, 'system');
      expect(Share.share).toHaveBeenCalled();
    });

    it('integrates UniversalShareStudioModal across Quran, Hadith, Duas, Wisdom, Fatawa, Quiz, Results, Courses & Sanad', () => {
      const screens = [
        'app/quran-reader.tsx',
        'app/hadith/[book].tsx',
        'app/duas/index.tsx',
        'app/duas/[category].tsx',
        'components/dashboard/DailyWisdomCard.tsx',
        'components/dashboard/SpiritualMomentsRow.tsx',
        'app/fatawa/[id].tsx',
        'app/six-kalmas.tsx',
        'app/(tabs)/quiz.tsx',
        'components/AnnualResultSheetModal.tsx',
        'app/verify-sanad.tsx',
        'app/course/[id].tsx',
      ];
      screens.forEach((rel) => {
        expect(readFrontend(rel)).toContain('UniversalShareStudioModal');
      });
    });
  });

  describe('WS07: Zero-Cost Nearby Masjids, Empty-200 Fallback & Maps UI', () => {
    it('supports relation and building=mosque OSM elements as well as (0, 0) coordinates', () => {
      const items = parseOverpassElements(
        [
          {
            type: 'relation',
            id: 901,
            center: { lat: 0.001, lon: 0.0 },
            tags: { name: 'Masjid Al-Noor', amenity: 'place_of_worship', religion: 'muslim' },
          },
        ],
        0,
        0,
        'masjid'
      );
      expect(items).toHaveLength(1);
      expect(items[0].name).toBe('Masjid Al-Noor');
      expect(calculateDistanceKm(0, 0, 0.001, 0)).toBeGreaterThan(0);
      expect(buildDirectionsUrl(24.86, 67.01, 'Masjid')).toContain('24.86,67.01');
      expect(buildOsmMapUrl(24.86, 67.01)).toContain('openstreetmap.org');
    });

    it('continues to backup Overpass mirrors and Nominatim when primary returns HTTP 200 empty array', async () => {
      const origFetch = global.fetch;
      const calls: string[] = [];
      global.fetch = jest.fn(async (url: any) => {
        const u = String(url);
        calls.push(u);
        if (u.includes('overpass-api.de')) {
          return { ok: true, json: async () => ({ elements: [] }) } as any;
        }
        if (u.includes('kumi.systems')) {
          return { ok: true, json: async () => ({ elements: [] }) } as any;
        }
        if (u.includes('maps.mail.ru')) {
          return { ok: true, json: async () => ({ elements: [] }) } as any;
        }
        if (u.includes('nominatim.openstreetmap.org')) {
          return {
            ok: true,
            json: async () => [
              {
                place_id: 55,
                lat: '24.8615',
                lon: '67.0099',
                display_name: 'Jamia Masjid Rehmania, Saddar, Karachi, Pakistan',
              },
            ],
          } as any;
        }
        return { ok: false } as any;
      }) as any;

      try {
        const results = await fetchNearbyPlaces(24.86, 67.01, 5000, 'masjid');
        expect(calls.some((c) => c.includes('overpass-api.de'))).toBe(true);
        expect(calls.some((c) => c.includes('kumi.systems'))).toBe(true);
        expect(calls.some((c) => c.includes('nominatim.openstreetmap.org'))).toBe(true);
        expect(results).toHaveLength(1);
        expect(results[0].name).toBe('Jamia Masjid Rehmania');
      } finally {
        global.fetch = origFetch;
      }
    });

    it('provides zero-cost Nominatim city search & interactive Map/GPS-denied controls without silent Makkah fallback', async () => {
      const origFetch = global.fetch;
      global.fetch = jest.fn(async () => ({
        ok: true,
        json: async () => [{ lat: '28.6139', lon: '77.2090', display_name: 'New Delhi, India' }],
      })) as any;

      try {
        const city = await geocodeCityOsm('New Delhi');
        expect(city).toEqual({ latitude: 28.6139, longitude: 77.209, label: 'New Delhi, India' });
      } finally {
        global.fetch = origFetch;
      }

      const nearbySrc = readFrontend('app/nearby-masjids.tsx');
      expect(nearbySrc).toContain('react-native-webview');
      expect(nearbySrc).not.toContain('react-native-maps');
      expect(nearbySrc).toContain('locationUnavailable');
      expect(nearbySrc).toContain('Linking.openSettings()');
      expect(nearbySrc).toContain('Number.isFinite(pos?.coords?.latitude)');
    });
  });
});
