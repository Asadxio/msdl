/**
 * Offline bundled font registry (P1-01).
 *
 * All fonts are sourced directly from official @expo-google-fonts/* packages
 * (MIT wrapper + SIL OFL-1.1 licensed font binaries). Zero runtime remote CDN fetches.
 */
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { CormorantGaramond_600SemiBold } from '@expo-google-fonts/cormorant-garamond/600SemiBold';
import { CormorantGaramond_700Bold } from '@expo-google-fonts/cormorant-garamond/700Bold';
import { AmiriQuran_400Regular } from '@expo-google-fonts/amiri-quran/400Regular';
import { NotoNastaliqUrdu_400Regular } from '@expo-google-fonts/noto-nastaliq-urdu/400Regular';
import { NotoNastaliqUrdu_600SemiBold } from '@expo-google-fonts/noto-nastaliq-urdu/600SemiBold';

export const SUFFAH_FONT_FAMILIES = {
  sansRegular: 'PlusJakartaSans_400Regular',
  sansMedium: 'PlusJakartaSans_500Medium',
  sansSemiBold: 'PlusJakartaSans_600SemiBold',
  sansBold: 'PlusJakartaSans_700Bold',
  serifSemiBold: 'CormorantGaramond_600SemiBold',
  serifBold: 'CormorantGaramond_700Bold',
  quranArabic: 'AmiriQuran_400Regular',
  urduRegular: 'NotoNastaliqUrdu_400Regular',
  urduSemiBold: 'NotoNastaliqUrdu_600SemiBold',
} as const;

export const SUFFAH_FONT_ASSETS = {
  [SUFFAH_FONT_FAMILIES.sansRegular]: PlusJakartaSans_400Regular,
  [SUFFAH_FONT_FAMILIES.sansMedium]: PlusJakartaSans_500Medium,
  [SUFFAH_FONT_FAMILIES.sansSemiBold]: PlusJakartaSans_600SemiBold,
  [SUFFAH_FONT_FAMILIES.sansBold]: PlusJakartaSans_700Bold,
  [SUFFAH_FONT_FAMILIES.serifSemiBold]: CormorantGaramond_600SemiBold,
  [SUFFAH_FONT_FAMILIES.serifBold]: CormorantGaramond_700Bold,
  [SUFFAH_FONT_FAMILIES.quranArabic]: AmiriQuran_400Regular,
  [SUFFAH_FONT_FAMILIES.urduRegular]: NotoNastaliqUrdu_400Regular,
  [SUFFAH_FONT_FAMILIES.urduSemiBold]: NotoNastaliqUrdu_600SemiBold,
};
