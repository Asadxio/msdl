jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(async () => {}),
  notificationAsync: jest.fn(async () => {}),
  NotificationFeedbackType: { Success: 'success', Error: 'error', Warning: 'warning' },
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
}));

import {
  buildScaledTypography,
  getContrastRatio,
  getScriptFontFamily,
  getSemanticColors,
  DARK_SEMANTIC_COLORS,
  LIGHT_SEMANTIC_COLORS,
} from './designSystem';
import { SUFFAH_FONT_FAMILIES } from './fonts';
import { COLORS } from '@/constants/theme';

describe('SUFFAH Design System & WCAG Contrast Verification', () => {
  it('preserves primary brand Emerald, Ivory, and Gold tokens', () => {
    expect(COLORS.primary).toBe('#075B49');
    expect(COLORS.background).toBe('#F7F5EF');
    expect(COLORS.secondary).toBe('#C6A15B');
  });

  it('meets WCAG AA 4.5:1 contrast for primary text, primary buttons, and dark gold labels in light theme', () => {
    expect(getContrastRatio(LIGHT_SEMANTIC_COLORS.textMain, LIGHT_SEMANTIC_COLORS.background)).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio(LIGHT_SEMANTIC_COLORS.textMain, LIGHT_SEMANTIC_COLORS.surface)).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio(LIGHT_SEMANTIC_COLORS.onPrimary, LIGHT_SEMANTIC_COLORS.primary)).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio(LIGHT_SEMANTIC_COLORS.goldText, LIGHT_SEMANTIC_COLORS.surface)).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio(LIGHT_SEMANTIC_COLORS.goldText, LIGHT_SEMANTIC_COLORS.goldBg)).toBeGreaterThanOrEqual(4.5);
  });

  it('meets WCAG AA 4.5:1 contrast for text and actions in dark theme', () => {
    expect(getContrastRatio(DARK_SEMANTIC_COLORS.textMain, DARK_SEMANTIC_COLORS.background)).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio(DARK_SEMANTIC_COLORS.textMain, DARK_SEMANTIC_COLORS.surface)).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio(DARK_SEMANTIC_COLORS.goldText, DARK_SEMANTIC_COLORS.surface)).toBeGreaterThanOrEqual(4.5);
    expect(getSemanticColors(true).background).toBe(DARK_SEMANTIC_COLORS.background);
  });

  it('builds scaled typography with explicit RTL writingDirection for Arabic and Urdu, and LTR for English/Kannada', () => {
    const ar = buildScaledTypography(1.2, 'ar');
    expect(ar.body.writingDirection).toBe('rtl');
    expect(ar.quranArabic.writingDirection).toBe('rtl');
    expect(ar.body.fontSize).toBe(Math.round(14 * 1.2));

    const ur = buildScaledTypography(1.0, 'ur');
    expect(ur.body.writingDirection).toBe('rtl');
    expect(ur.urduBody.writingDirection).toBe('rtl');

    const kn = buildScaledTypography(1.0, 'kn');
    expect(kn.body.writingDirection).toBe('ltr');
    expect(kn.kannadaBody.writingDirection).toBe('ltr');
  });

  it('maps Arabic, Urdu, and Latin typography to bundled OFL-1.1 offline font families', () => {
    expect(getScriptFontFamily('arabic')).toBe(SUFFAH_FONT_FAMILIES.quranArabic);
    expect(getScriptFontFamily('urdu')).toBe(SUFFAH_FONT_FAMILIES.urduRegular);
    expect(getScriptFontFamily('latin')).toBe(SUFFAH_FONT_FAMILIES.sansRegular);
    expect(SUFFAH_FONT_FAMILIES.serifBold).toBe('CormorantGaramond_700Bold');
    expect(SUFFAH_FONT_FAMILIES.quranArabic).toBe('AmiriQuran_400Regular');
    expect(SUFFAH_FONT_FAMILIES.urduRegular).toBe('NotoNastaliqUrdu_400Regular');
    expect(SUFFAH_FONT_FAMILIES.sansRegular).toBe('PlusJakartaSans_400Regular');
  });
});
