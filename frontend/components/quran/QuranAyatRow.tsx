import React from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { QuranAyat } from '@/lib/quranApi';
import { SHADOWS } from '@/constants/theme';
import { SUFFAH_FONT_FAMILIES } from '@/theme/fonts';

export type QuranReadingThemeId = 'paper' | 'white' | 'sepia' | 'night';

export interface QuranReadingPalette {
  id: QuranReadingThemeId;
  label: string;
  screenBg: string;
  cardBg: string;
  playingBg: string;
  border: string;
  arabicColor: string;
  romanBg: string;
  romanColor: string;
  urduBg: string;
  urduColor: string;
  mutedColor: string;
  accentColor: string;
}

export const QURAN_READING_THEMES: Record<QuranReadingThemeId, QuranReadingPalette> = {
  paper: {
    id: 'paper',
    label: 'Warm Paper',
    screenBg: '#F7F5EF',
    cardBg: '#FFFFFF',
    playingBg: '#FFFDF5',
    border: '#E7E4DA',
    arabicColor: '#17332C',
    romanBg: '#F7F5EF',
    romanColor: '#334155',
    urduBg: '#F0FDF4',
    urduColor: '#064E3B',
    mutedColor: '#71817B',
    accentColor: '#075B49',
  },
  white: {
    id: 'white',
    label: 'Crisp White',
    screenBg: '#FFFFFF',
    cardBg: '#FFFFFF',
    playingBg: '#F0FDF4',
    border: '#E7E4DA',
    arabicColor: '#17332C',
    romanBg: '#F7F5EF',
    romanColor: '#334155',
    urduBg: '#ECFDF5',
    urduColor: '#064E3B',
    mutedColor: '#71817B',
    accentColor: '#075B49',
  },
  sepia: {
    id: 'sepia',
    label: 'Sepia',
    screenBg: '#F3E9D2',
    cardBg: '#FBF5E6',
    playingBg: '#FFF9E8',
    border: '#DFCFAE',
    arabicColor: '#2B2113',
    romanBg: '#F4EAD1',
    romanColor: '#4A3B26',
    urduBg: '#EFE5CA',
    urduColor: '#2B3A23',
    mutedColor: '#6E5B41',
    accentColor: '#8A631A',
  },
  night: {
    id: 'night',
    label: 'Night Emerald',
    screenBg: '#041C16',
    cardBg: '#082921',
    playingBg: '#0D382D',
    border: '#13473A',
    arabicColor: '#F3F7F5',
    romanBg: '#0A3027',
    romanColor: '#E7E4DA',
    urduBg: '#092D24',
    urduColor: '#D1FAE5',
    mutedColor: '#94A3B8',
    accentColor: '#C6A15B',
  },
};

export interface QuranAyatRowProps {
  ayat: QuranAyat;
  fontSize: number;
  showRoman: boolean;
  isBookmarked: boolean;
  hasNote?: boolean;
  notePreview?: string;
  isPlaying: boolean;
  hifzSelfTestMode: boolean;
  isTranslationRevealed: boolean;
  palette: QuranReadingPalette;
  onOpenTafsir: (ayat: QuranAyat) => void;
  onOpenNote?: (ayat: QuranAyat) => void;
  onPlayAyat: (ayatNum: number) => void;
  onToggleBookmark: (ayat: QuranAyat) => void;
  onShareAyat: (ayat: QuranAyat) => void;
  onRevealTranslation: (ayatNum: number) => void;
}

export const QuranAyatRow = React.memo(function QuranAyatRow({
  ayat,
  fontSize,
  showRoman,
  isBookmarked,
  hasNote,
  notePreview,
  isPlaying,
  hifzSelfTestMode,
  isTranslationRevealed,
  palette,
  onOpenTafsir,
  onOpenNote,
  onPlayAyat,
  onToggleBookmark,
  onShareAyat,
  onRevealTranslation,
}: QuranAyatRowProps) {
  return (
    <View
      style={[
        styles.ayatCard,
        {
          backgroundColor: isPlaying ? palette.playingBg : palette.cardBg,
          borderColor: isPlaying ? '#C6A15B' : palette.border,
          borderWidth: isPlaying ? 1.5 : 1,
        },
      ]}
    >
      <View style={[styles.ayatHeader, { borderBottomColor: palette.border }]}>
        <View style={[styles.ayatNumBadge, { backgroundColor: palette.urduBg }]}>
          <Text style={[styles.ayatNumText, { color: palette.accentColor }]}>{ayat.number}</Text>
        </View>

        <View style={styles.ayatActions}>
          <TouchableOpacity
            onPress={() => onOpenTafsir(ayat)}
            style={[styles.tafsirPillBtn, { backgroundColor: palette.urduBg, borderColor: palette.border }]}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel={`Read Tafsir for verse ${ayat.number}`}
          >
            <Ionicons name="book-outline" size={13} color={palette.accentColor} />
            <Text style={[styles.tafsirPillText, { color: palette.accentColor }]}>Tafsir</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => onPlayAyat(ayat.number)}
            style={[
              styles.actionBtn,
              { backgroundColor: isPlaying ? '#C6A15B' : palette.romanBg },
            ]}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel={isPlaying ? `Pause Ayat ${ayat.number}` : `Play Ayat ${ayat.number}`}
            accessibilityState={{ selected: isPlaying }}
          >
            <Ionicons
              name={isPlaying ? 'volume-high' : 'play-outline'}
              size={16}
              color={isPlaying ? '#041C16' : palette.mutedColor}
            />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => onToggleBookmark(ayat)}
            style={[styles.actionBtn, { backgroundColor: palette.romanBg }]}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel={isBookmarked ? `Remove bookmark for Ayat ${ayat.number}` : `Bookmark Ayat ${ayat.number}`}
            accessibilityState={{ selected: isBookmarked }}
          >
            <Ionicons
              name={isBookmarked ? 'bookmark' : 'bookmark-outline'}
              size={16}
              color={isBookmarked ? '#C6A15B' : palette.mutedColor}
            />
          </TouchableOpacity>

          {onOpenNote ? (
            <TouchableOpacity
              onPress={() => onOpenNote(ayat)}
              style={[
                styles.actionBtn,
                { backgroundColor: hasNote ? 'rgba(198,161,91,0.22)' : palette.romanBg },
              ]}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={hasNote ? `Edit note for Ayat ${ayat.number}` : `Add note for Ayat ${ayat.number}`}
              accessibilityState={{ selected: Boolean(hasNote) }}
            >
              <Ionicons
                name={hasNote ? 'document-text' : 'document-text-outline'}
                size={16}
                color={hasNote ? '#B4882E' : palette.mutedColor}
              />
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            onPress={() => onShareAyat(ayat)}
            style={[styles.actionBtn, { backgroundColor: palette.romanBg }]}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel={`Share Ayat ${ayat.number}`}
          >
            <Ionicons name="share-outline" size={16} color={palette.mutedColor} />
          </TouchableOpacity>
        </View>
      </View>

      <Text
        style={[
          styles.arabicText,
          {
            fontSize,
            lineHeight: fontSize * 2,
            color: palette.arabicColor,
            writingDirection: 'rtl',
          },
        ]}
      >
        {ayat.arabic}
      </Text>

      {hifzSelfTestMode && !isTranslationRevealed ? (
        <TouchableOpacity
          style={[
            styles.romanContainer,
            {
              backgroundColor: palette.romanBg,
              alignItems: 'center',
              borderLeftColor: '#C6A15B',
            },
          ]}
          onPress={() => onRevealTranslation(ayat.number)}
          accessibilityRole="button"
          accessibilityLabel={`Peek translation for Ayat ${ayat.number}`}
        >
          <Text style={[styles.romanText, { fontWeight: '700', color: palette.accentColor }]}>
            Hifz Self-Test Mode • Tap to Peek Translation
          </Text>
        </TouchableOpacity>
      ) : (
        <>
          {showRoman && ayat.roman ? (
            <View style={[styles.romanContainer, { backgroundColor: palette.romanBg }]}>
              <View style={styles.sectionHeaderBadge}>
                <Ionicons name="text-outline" size={12} color="#4F46E5" />
                <Text style={styles.sectionBadgeLabel}>Roman</Text>
              </View>
              <Text style={[styles.romanText, { color: palette.romanColor }]}>{ayat.roman}</Text>
            </View>
          ) : null}

          {ayat.urduMeaning ? (
            <View
              style={[
                styles.urduContainer,
                { backgroundColor: palette.urduBg, borderRightColor: palette.accentColor },
              ]}
            >
              <View style={styles.sectionHeaderBadge}>
                <Ionicons name="book-outline" size={12} color={palette.accentColor} />
                <Text style={[styles.sectionBadgeLabel, { color: palette.accentColor }]}>اردو ترجمہ</Text>
              </View>
              <Text style={[styles.urduText, { color: palette.urduColor }]}>{ayat.urduMeaning}</Text>
            </View>
          ) : null}

          {hasNote && notePreview ? (
            <TouchableOpacity
              onPress={() => onOpenNote?.(ayat)}
              accessibilityRole="button"
              accessibilityLabel={`View or edit saved note for Ayat ${ayat.number}`}
              style={[
                styles.romanContainer,
                {
                  backgroundColor: 'rgba(198,161,91,0.12)',
                  borderLeftColor: '#C6A15B',
                  marginTop: 8,
                },
              ]}
            >
              <View style={styles.sectionHeaderBadge}>
                <Ionicons name="document-text" size={12} color="#B4882E" />
                <Text style={[styles.sectionBadgeLabel, { color: '#9A7328' }]}>Personal Note</Text>
              </View>
              <Text style={[styles.romanText, { color: palette.romanColor }]} numberOfLines={3}>
                {notePreview}
              </Text>
            </TouchableOpacity>
          ) : null}
        </>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  ayatCard: {
    borderRadius: 20,
    padding: 18,
    gap: 14,
    marginBottom: 12,
    ...SHADOWS.card,
    shadowOpacity: 0.05,
  },
  ayatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    paddingBottom: 10,
  },
  ayatNumBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ayatNumText: { fontSize: 13, fontWeight: '900' },
  ayatActions: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  tafsirPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  tafsirPillText: { fontSize: 11, fontWeight: '800' },
  actionBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
  },
  arabicText: {
    fontFamily: SUFFAH_FONT_FAMILIES.quranArabic,
    textAlign: 'right',
    writingDirection: 'rtl',
    fontWeight: '400',
    paddingVertical: 6,
  },
  romanContainer: {
    borderRadius: 12,
    padding: 12,
    borderLeftWidth: 3,
    borderLeftColor: '#4F46E5',
    gap: 6,
  },
  urduContainer: {
    borderRadius: 12,
    padding: 12,
    borderRightWidth: 3,
    gap: 6,
  },
  sectionHeaderBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sectionBadgeLabel: { fontSize: 11, fontWeight: '800', color: '#4F46E5', textTransform: 'uppercase' },
  romanText: {
    fontFamily: SUFFAH_FONT_FAMILIES.sansMedium,
    fontSize: 14,
    lineHeight: 22,
    fontWeight: '400',
    writingDirection: 'ltr',
  },
  urduText: {
    fontFamily: SUFFAH_FONT_FAMILIES.urduRegular,
    fontSize: 15,
    textAlign: 'right',
    writingDirection: 'rtl',
    lineHeight: 34,
    fontWeight: '400',
  },
});
