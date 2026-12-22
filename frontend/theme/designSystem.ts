import { Platform, type TextStyle } from 'react-native';
import {
  COLORS,
  DARK_COLORS,
  SPACING,
  RADIUS,
  SHADOWS,
  TYPOGRAPHY,
} from '@/constants/theme';
import { UX_MOTION, UX_RADIUS, UX_SPACING } from '@/theme/tokens';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage, type Language } from '@/context/LanguageContext';

export type DesignSemanticColors = typeof COLORS & {
  emeraldDeep: string;
  emeraldTint: string;
  goldBright: string;
  warning: string;
  warningBg: string;
  info: string;
  infoBg: string;
  onPrimary: string;
  onGold: string;
};

export const LIGHT_SEMANTIC_COLORS: DesignSemanticColors = {
  ...COLORS,
  // Accessible dark gold on ivory/white surfaces (>= 4.9:1 WCAG AA contrast)
  goldText: '#8A631A',
  goldBg: '#FCF9F0',
  goldBorder: '#E5CE95',
  emeraldDeep: '#043C32',
  emeraldTint: 'rgba(7, 91, 73, 0.08)',
  goldBright: '#D8C28A',
  warning: '#B45309',
  warningBg: '#FEF3C7',
  info: '#1D4ED8',
  infoBg: '#EFF6FF',
  onPrimary: '#FFFFFF',
  onGold: '#17332C',
};

export const DARK_SEMANTIC_COLORS: DesignSemanticColors = {
  ...DARK_COLORS,
  goldText: '#FCD34D',
  goldBg: '#272010',
  goldBorder: '#57441A',
  emeraldDeep: '#03120F',
  emeraldTint: 'rgba(16, 185, 129, 0.14)',
  goldBright: '#FDE68A',
  warning: '#FBBF24',
  warningBg: '#2A1F0B',
  info: '#60A5FA',
  infoBg: '#0F2544',
  onPrimary: '#FFFFFF',
  onGold: '#071714',
};

export function getSemanticColors(isDark: boolean): DesignSemanticColors {
  return isDark ? DARK_SEMANTIC_COLORS : LIGHT_SEMANTIC_COLORS;
}

import { SUFFAH_FONT_FAMILIES } from '@/theme/fonts';

export function getScriptFontFamily(script: 'latin' | 'arabic' | 'urdu' | 'kannada'): string | undefined {
  switch (script) {
    case 'arabic':
      return SUFFAH_FONT_FAMILIES.quranArabic;
    case 'urdu':
      return SUFFAH_FONT_FAMILIES.urduRegular;
    case 'kannada':
      return Platform.select({ ios: 'Kohinoor Kannada', android: 'sans-serif', default: 'System' });
    case 'latin':
    default:
      return SUFFAH_FONT_FAMILIES.sansRegular;
  }
}

export interface ScaledTypography {
  display: TextStyle;
  h1: TextStyle;
  h2: TextStyle;
  h3: TextStyle;
  body: TextStyle;
  bodyMedium: TextStyle;
  caption: TextStyle;
  overline: TextStyle;
  quranArabic: TextStyle;
  urduBody: TextStyle;
  kannadaBody: TextStyle;
}

export function buildScaledTypography(fontScale = 1, language: Language = 'en'): ScaledTypography {
  const s = (n: number) => Math.round(n * fontScale);
  const isRtlLang = language === 'ar' || language === 'ur';
  const defaultDirection: TextStyle['writingDirection'] = isRtlLang ? 'rtl' : 'ltr';
  const isLatinScript = language !== 'ar' && language !== 'ur' && language !== 'kn';
  const activeScriptFont =
    language === 'ar'
      ? getScriptFontFamily('arabic')
      : language === 'ur'
        ? getScriptFontFamily('urdu')
        : language === 'kn'
          ? getScriptFontFamily('kannada')
          : SUFFAH_FONT_FAMILIES.sansRegular;
  const activeMediumFont = isLatinScript ? SUFFAH_FONT_FAMILIES.sansMedium : activeScriptFont;
  const activeSemiBoldFont = isLatinScript ? SUFFAH_FONT_FAMILIES.sansSemiBold : activeScriptFont;
  const activeBoldFont = isLatinScript ? SUFFAH_FONT_FAMILIES.sansBold : activeScriptFont;
  const activeDisplayFont = isLatinScript ? SUFFAH_FONT_FAMILIES.serifBold : activeScriptFont;

  return {
    display: {
      fontSize: s(TYPOGRAPHY.title.fontSize),
      lineHeight: s(34),
      fontWeight: isLatinScript ? '700' : '800',
      letterSpacing: -0.3,
      writingDirection: defaultDirection,
      fontFamily: activeDisplayFont,
    },
    h1: {
      fontSize: s(TYPOGRAPHY.heading.fontSize),
      lineHeight: s(30),
      fontWeight: isLatinScript ? '700' : '800',
      letterSpacing: -0.25,
      writingDirection: defaultDirection,
      fontFamily: activeDisplayFont,
    },
    h2: {
      fontSize: s(TYPOGRAPHY.section.fontSize),
      lineHeight: s(26),
      fontWeight: '700',
      letterSpacing: -0.2,
      writingDirection: defaultDirection,
      fontFamily: activeBoldFont,
    },
    h3: {
      fontSize: s(16),
      lineHeight: s(22),
      fontWeight: isLatinScript ? '600' : '700',
      writingDirection: defaultDirection,
      fontFamily: activeSemiBoldFont,
    },
    body: {
      fontSize: s(TYPOGRAPHY.body.fontSize),
      lineHeight: s(language === 'ur' ? 26 : 22),
      fontWeight: '400',
      writingDirection: defaultDirection,
      fontFamily: activeScriptFont,
    },
    bodyMedium: {
      fontSize: s(TYPOGRAPHY.body.fontSize),
      lineHeight: s(language === 'ur' ? 26 : 22),
      fontWeight: '600',
      writingDirection: defaultDirection,
      fontFamily: activeMediumFont,
    },
    caption: {
      fontSize: s(TYPOGRAPHY.caption.fontSize),
      lineHeight: s(18),
      fontWeight: '500',
      writingDirection: defaultDirection,
      fontFamily: activeMediumFont,
    },
    overline: {
      fontSize: s(11),
      lineHeight: s(16),
      fontWeight: '700',
      letterSpacing: 0.9,
      textTransform: 'uppercase',
      writingDirection: 'ltr',
      fontFamily: SUFFAH_FONT_FAMILIES.sansBold,
    },
    quranArabic: {
      fontSize: s(24),
      lineHeight: s(44),
      fontFamily: getScriptFontFamily('arabic'),
      textAlign: 'right',
      writingDirection: 'rtl',
    },
    urduBody: {
      fontSize: s(16),
      lineHeight: s(30),
      fontFamily: getScriptFontFamily('urdu'),
      textAlign: 'right',
      writingDirection: 'rtl',
    },
    kannadaBody: {
      fontSize: s(15),
      lineHeight: s(24),
      fontFamily: getScriptFontFamily('kannada'),
      writingDirection: 'ltr',
    },
  };
}

export function useDesignTokens() {
  const { isDark, fontScale, reduceMotion } = useTheme();
  const { language, isRTL } = useLanguage();

  const colors = getSemanticColors(isDark);
  const typography = buildScaledTypography(fontScale, language);

  return {
    isDark,
    isRtl: isRTL,
    language,
    fontScale,
    reduceMotion,
    colors,
    spacing: { ...SPACING, ...UX_SPACING },
    radius: { ...RADIUS, ...UX_RADIUS },
    motion: UX_MOTION,
    shadows: { ...SHADOWS, floating: SHADOWS.premiumCard },
    typography,
  };
}

function parseHexChannel(pair: string): number {
  const v = parseInt(pair, 16) / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

/** Compute relative luminance (0..1) per WCAG 2.1 for #RRGGBB colors. */
export function getRelativeLuminance(hex: string): number {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6);
  const r = parseHexChannel(full.slice(0, 2));
  const g = parseHexChannel(full.slice(2, 4));
  const b = parseHexChannel(full.slice(4, 6));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Compute WCAG 2.1 contrast ratio between two #RRGGBB colors. */
export function getContrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = getRelativeLuminance(foregroundHex);
  const l2 = getRelativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}
