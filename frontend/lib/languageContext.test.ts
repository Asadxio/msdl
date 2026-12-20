import {
  translations,
  LANGUAGE_OPTIONS,
  LANGUAGE_STORAGE_KEY,
  getUrduFontFamily,
} from '../context/LanguageContext';

describe('1-Tap Language & Nastaliq Switcher Module', () => {
  it('supports all 6 language modes including Kannada and Hindi', () => {
    expect(LANGUAGE_OPTIONS.map((o) => o.code)).toEqual(['ur', 'roman_ur', 'en', 'ar', 'kn', 'hi']);
  });

  it('contains valid translations for all 6 language dictionaries', () => {
    const enTabs = translations.en.tabs as Record<string, string>;
    const urTabs = translations.ur.tabs as Record<string, string>;
    const romanUrTabs = translations.roman_ur.tabs as Record<string, string>;
    const arTabs = translations.ar.tabs as Record<string, string>;
    const knTabs = translations.kn.tabs as Record<string, string>;
    const hiTabs = translations.hi.tabs as Record<string, string>;

    expect(enTabs.home).toBe('Home');
    expect(urTabs.home).toBe('صفحہ اول');
    expect(romanUrTabs.home).toBe('Home');
    expect(arTabs.home).toBe('الرئيسية');
    expect(knTabs.home).toBe('ಮುಖಪುಟ');
    expect(hiTabs.home).toBe('होम');

    expect(urTabs.fatawa).toBe('دار الافتاء');
    expect(romanUrTabs.fatawa).toBe('Dar-ul-Iftaa');
    expect(arTabs.fatawa).toBe('دار الإفتاء');
    expect(knTabs.fatawa).toBe('ದಾರುಲ್ ಇಫ್ತಾ');
    expect(hiTabs.fatawa).toBe('दारुल इफ़्ता');
  });

  it('provides appropriate font family for Urdu and Arabic script', () => {
    const font = getUrduFontFamily();
    expect(typeof font).toBe('string');
    expect(font.length).toBeGreaterThan(0);
  });

  it('uses consistent AsyncStorage persistence key', () => {
    expect(LANGUAGE_STORAGE_KEY).toBe('@msdl_app_language');
  });

  it('maintains 100% recursive translation key parity across en, ur, roman_ur, ar, kn, and hi', () => {
    const collectKeys = (obj: Record<string, any>, prefix = ''): string[] => {
      const keys: string[] = [];
      for (const [k, v] of Object.entries(obj)) {
        const next = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          keys.push(...collectKeys(v, next));
        } else {
          keys.push(next);
        }
      }
      return keys.sort();
    };

    const enKeys = collectKeys(translations.en as Record<string, any>);
    for (const lang of ['ur', 'roman_ur', 'ar', 'kn', 'hi'] as const) {
      const langKeys = collectKeys(translations[lang] as Record<string, any>);
      expect({ lang, keys: langKeys }).toEqual({ lang, keys: enKeys });
    }
  });
});
