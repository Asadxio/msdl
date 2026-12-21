import fs from 'fs';
import path from 'path';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
}));

import {
  DEFAULT_PRAYER_SETTINGS,
  POPULAR_PRAYER_CITIES,
  PRAYER_HERO_THEMES,
  buildPresetCitySettings,
  filterPresetPrayerCities,
  type PrayerHeroThemeId,
} from '@/lib/prayerStorage';

const FRONTEND_ROOT = path.resolve(__dirname, '../..');

function readFrontend(relPath: string): string {
  return fs.readFileSync(path.join(FRONTEND_ROOT, relPath), 'utf8');
}

describe('Official Prayer Themes, Instant City Picker & Background Polish', () => {
  it('defines 10 official themes with complete light/dark metadata and preserves original 4 ids', () => {
    const ids = Object.keys(PRAYER_HERO_THEMES) as PrayerHeroThemeId[];
    expect(ids).toHaveLength(10);
    expect(ids.slice(0, 4)).toEqual(['emerald', 'ivory', 'sapphire', 'olive']);

    for (const id of ids) {
      const cfg = PRAYER_HERO_THEMES[id];
      expect(cfg.id).toBe(id);
      expect(cfg.label.length).toBeGreaterThan(2);
      expect(cfg.shortLabel.length).toBeGreaterThan(2);
      expect(typeof cfg.isLight).toBe('boolean');
      expect(cfg.pageBg).toMatch(/^#/);
      expect(cfg.cardBg).toMatch(/^#/);
      expect(cfg.accent).toMatch(/^#/);
      expect(cfg.scrimColor.length).toBeGreaterThan(5);
    }

    const lightThemes = ids.filter((id) => PRAYER_HERO_THEMES[id].isLight);
    const darkThemes = ids.filter((id) => !PRAYER_HERO_THEMES[id].isLight);
    expect(lightThemes).toEqual(['ivory', 'sand', 'pearl']);
    expect(darkThemes).toHaveLength(7);
  });

  it('filters offline Indian and global preset cities and builds accurate prayer settings', () => {
    expect(POPULAR_PRAYER_CITIES.length).toBeGreaterThanOrEqual(25);
    expect(filterPresetPrayerCities('kalyan')).toHaveLength(1);
    expect(filterPresetPrayerCities('maharashtra', 'india').length).toBeGreaterThanOrEqual(5);
    expect(filterPresetPrayerCities('dubai', 'india')).toHaveLength(0);
    expect(filterPresetPrayerCities('dubai', 'global')).toHaveLength(1);

    const kalyan = filterPresetPrayerCities('kalyan')[0];
    const updated = buildPresetCitySettings(
      { ...DEFAULT_PRAYER_SETTINGS, asrFactor: 1, heroTheme: 'sapphire' },
      kalyan,
    );
    expect(updated.city).toBe('Kalyan');
    expect(updated.state).toBe('Maharashtra');
    expect(updated.country).toBe('India');
    expect(updated.locationMode).toBe('search');
    expect(updated.latitude).toBeCloseTo(19.2403, 3);
    expect(updated.asrFactor).toBe(1);
    expect(updated.heroTheme).toBe('sapphire');
  });

  it('wires instant CityPickerModal and text-free official backgrounds with zero baked-in stickers', () => {
    const heroSrc = readFrontend('components/dashboard/PrayerTimesHeroCard.tsx');
    const scheduleSrc = readFrontend('app/prayer-times.tsx');
    const wisdomSrc = readFrontend('components/dashboard/DailyWisdomCard.tsx');
    const pickerSrc = readFrontend('components/prayer/CityPickerModal.tsx');

    // Hero card uses official text-free backgrounds + instant CityPickerModal
    expect(heroSrc).toContain('islamic_header_bg.jpg');
    expect(heroSrc).toContain('official_ivory_arabesque_bg.jpg');
    expect(heroSrc).not.toContain('prayer_mosque_art');
    expect(heroSrc).toContain('CityPickerModal');
    expect(heroSrc).toContain('hero-select-city-btn');
    expect(heroSrc).not.toContain('allowFontScaling={false}');

    // DailyWisdomCard removes baked-in text lantern JPG
    expect(wisdomSrc).toContain('official_ivory_arabesque_bg.jpg');
    expect(wisdomSrc).not.toContain('islamic_lantern_art');
    expect(wisdomSrc).not.toContain('allowFontScaling={false}');

    // Prayer Schedule removes giant emoji sun, stray mixed Urdu alarm pill, and adds top city bar + collapsible astronomy
    expect(scheduleSrc).toContain('prayer-top-city-btn');
    expect(scheduleSrc).toContain('CityPickerModal');
    expect(scheduleSrc).toContain('astroExpanded');
    expect(scheduleSrc).toContain('Alerts On');
    expect(scheduleSrc).toContain('nextPrayer');
    expect(scheduleSrc).not.toContain('☀️');
    expect(scheduleSrc).not.toContain('الارم چالو');
    expect(scheduleSrc).not.toContain('allowFontScaling={false}');

    // Shared picker supports GPS, offline search, and worldwide fallback
    expect(pickerSrc).toContain('city-picker-gps-btn');
    expect(pickerSrc).toContain('filterPresetPrayerCities');
    expect(pickerSrc).toContain('geocodeAsync');
    expect(pickerSrc).not.toContain('allowFontScaling={false}');
  });
});
