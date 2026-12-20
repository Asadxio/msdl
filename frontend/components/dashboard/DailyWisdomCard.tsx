import React, { useEffect, useRef, useState } from 'react';
import { I18nManager, View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useDesignTokens } from '@/theme/designSystem';
import { SUFFAH_FONT_FAMILIES } from '@/theme/fonts';
import { useLanguage } from '@/context/LanguageContext';
import { SHADOWS, SPACING } from '@/constants/theme';
import { UniversalShareStudioModal } from '@/components/share/UniversalShareStudioModal';
import type { ShareStudioPayload } from '@/lib/shareStudioRenderer';

export type DailyWisdomKind = 'quran_ayah' | 'hadith_or_quote';

export interface ParsedDailyWisdom {
  kind: DailyWisdomKind;
  surahNumber?: number;
  ayahNumber?: number;
  actionRoute: string;
}

/**
 * Classifies a Daily Wisdom reference so Quran Ayahs link to their exact Surah/Ayah
 * in `/quran-reader`, while Hadiths/sayings link to `/hadith`.
 */
export function parseDailyWisdomContent(reference: string): ParsedDailyWisdom {
  const ref = (reference || '').trim();
  const quranMatch = ref.match(/^Surah\s+.+\s+(\d+):(\d+)/i);
  if (quranMatch) {
    const surahNumber = parseInt(quranMatch[1], 10);
    const ayahNumber = parseInt(quranMatch[2], 10);
    if (Number.isFinite(surahNumber) && surahNumber >= 1 && surahNumber <= 114) {
      return {
        kind: 'quran_ayah',
        surahNumber,
        ayahNumber: Number.isFinite(ayahNumber) && ayahNumber >= 1 ? ayahNumber : 1,
        actionRoute: `/quran-reader?surah=${surahNumber}&ayat=${Number.isFinite(ayahNumber) && ayahNumber >= 1 ? ayahNumber : 1}`,
      };
    }
  }
  return {
    kind: 'hadith_or_quote',
    actionRoute: '/hadith',
  };
}

interface DailyWisdomCardProps {
  arabic: string;
  translation: string;
  reference: string;
  noHorizontalMargin?: boolean;
  compact?: boolean;
}

export function DailyWisdomCard({
  arabic,
  translation,
  reference,
  noHorizontalMargin,
  compact = false,
}: DailyWisdomCardProps) {
  const router = useRouter();
  const { colors, radius, isDark } = useDesignTokens();
  const { t, isRTL, isNastaliq } = useLanguage();
  const [sharePayload, setSharePayload] = useState<ShareStudioPayload | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const parsed = parseDailyWisdomContent(reference);
  const isQuranAyah = parsed.kind === 'quran_ayah';
  const rtlActive = isRTL || Boolean(I18nManager?.isRTL);
  const forwardIcon = rtlActive ? 'arrow-back' : 'arrow-forward';

  const cardBg = isDark ? colors.surface : '#FCFBF7';
  const cardBorder = isDark ? colors.border : '#EFECE2';
  const badgeText = isQuranAyah
    ? `DAILY WISDOM • ${t('home.dailyAyah', 'Daily Ayah')}`
    : `DAILY WISDOM • ${t('home.hadithTitle', 'Hadith')}`;
  const primaryActionLabel = isQuranAyah
    ? t('home.readSurah', 'Read Surah')
    : t('home.hadithLibrary', 'Hadith Library');

  const formattedShareText = `${isQuranAyah ? 'Daily Ayah' : 'Daily Wisdom'} — Suffah\n\n${arabic}\n\n"${translation}"\n— ${reference}\n\nSuffah • Digital Madrasa Portal`;

  const handleCopy = async () => {
    try {
      await Clipboard.setStringAsync(formattedShareText);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in constrained runtime
    }
  };

  const handleShareWhatsApp = () => {
    setSharePayload({
      contentType: isQuranAyah ? 'quran' : 'educational',
      badgeText: isQuranAyah ? 'Daily Ayah • آیتِ روزانہ' : 'Daily Wisdom • حکمتِ روزانہ',
      title: isQuranAyah ? 'آیتِ روزانہ • Daily Ayah' : 'حکمتِ روزانہ • Daily Wisdom',
      arabicText: arabic,
      urduText: translation,
      attribution: reference,
      shareTitle: `${isQuranAyah ? 'Daily Ayah' : 'Daily Wisdom'} — Suffah`,
      plainTextFallback: formattedShareText,
    });
  };

  return (
    <View
      style={[
        styles.cardContainer,
        noHorizontalMargin && { marginHorizontal: 0 },
        {
          backgroundColor: cardBg,
          borderColor: cardBorder,
          borderRadius: radius.lg,
        },
      ]}
    >
      {/* Subtle Lantern Graphic Accent */}
      <View style={[styles.artworkContainer, compact && styles.artworkContainerCompact]}>
        <Image
          source={require('@/assets/images/islamic_lantern_art.jpg')}
          style={styles.lanternImage}
          contentFit="cover"
        />
        <View style={[styles.artworkOverlay, { backgroundColor: cardBg }]} />
      </View>

      {/* Content Layer */}
      <View style={[styles.contentWrap, compact && styles.contentWrapCompact]}>
        <View style={styles.headerRow}>
          <View style={styles.sparkleRow}>
            <Text style={[styles.goldStar, { color: colors.goldText }]}>✦</Text>
            <Text style={[styles.eyebrow, { color: colors.goldText }]} numberOfLines={1}>
              {badgeText}
            </Text>
          </View>
        </View>

        <Text
          style={[
            styles.arabicText,
            compact && styles.arabicTextCompact,
            { color: colors.textMain },
          ]}
        >
          {arabic}
        </Text>

        <Text
          style={[
            styles.translationText,
            compact && styles.translationTextCompact,
            {
              color: colors.textSecondary,
              fontFamily: isNastaliq
                ? SUFFAH_FONT_FAMILIES.urduRegular
                : SUFFAH_FONT_FAMILIES.sansRegular,
              lineHeight: isNastaliq ? (compact ? 30 : 34) : compact ? 20 : 22,
            },
          ]}
        >
          &ldquo;{translation}&rdquo;
        </Text>

        <Text style={[styles.referenceText, { color: colors.goldText }]}>— {reference}</Text>

        <View style={[styles.footerRow, { borderTopColor: cardBorder }]}>
          <TouchableOpacity
            style={[
              styles.readActionBtn,
              {
                backgroundColor: isDark ? colors.emeraldTint : colors.successBg,
                borderColor: isDark ? colors.border : colors.goldBorder,
              },
            ]}
            onPress={() => router.push(parsed.actionRoute as any)}
            accessibilityRole="button"
            accessibilityLabel={
              isQuranAyah
                ? `${primaryActionLabel} ${reference}`
                : 'Open Hadith Library'
            }
            activeOpacity={0.8}
          >
            <Ionicons
              name={isQuranAyah ? 'book-outline' : 'library-outline'}
              size={15}
              color={isDark ? colors.goldBright : colors.primary}
            />
            <Text
              style={[
                styles.actionBtnText,
                { color: isDark ? colors.goldBright : colors.primary },
              ]}
              numberOfLines={1}
            >
              {primaryActionLabel}
            </Text>
            <Ionicons
              name={forwardIcon}
              size={13}
              color={isDark ? colors.goldBright : colors.primary}
            />
          </TouchableOpacity>

          <View style={styles.secondaryActions}>
            <TouchableOpacity
              style={[
                styles.iconActionBtn,
                {
                  backgroundColor: colors.surfaceAlt,
                  borderColor: cardBorder,
                },
              ]}
              onPress={handleCopy}
              accessibilityRole="button"
              accessibilityLabel={copied ? t('home.copied', 'Copied') : t('home.copy', 'Copy')}
              activeOpacity={0.8}
            >
              <Ionicons
                name={copied ? 'checkmark' : 'copy-outline'}
                size={15}
                color={isDark ? colors.goldBright : colors.primary}
              />
              <Text
                style={[
                  styles.actionBtnText,
                  { color: isDark ? colors.goldBright : colors.primary },
                ]}
              >
                {copied ? t('home.copied', 'Copied') : t('home.copy', 'Copy')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.iconActionBtn,
                {
                  backgroundColor: isDark ? colors.emeraldTint : 'rgba(7, 91, 73, 0.08)',
                  borderColor: isDark ? colors.border : 'rgba(7, 91, 73, 0.16)',
                },
              ]}
              onPress={handleShareWhatsApp}
              accessibilityRole="button"
              accessibilityLabel="Share Daily Wisdom on WhatsApp"
              activeOpacity={0.8}
            >
              <Ionicons
                name="logo-whatsapp"
                size={15}
                color={isDark ? colors.goldBright : colors.primary}
              />
              <Text
                style={[
                  styles.actionBtnText,
                  { color: isDark ? colors.goldBright : colors.primary },
                ]}
              >
                {t('home.share', 'Share')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <UniversalShareStudioModal
        visible={!!sharePayload}
        payload={sharePayload}
        onClose={() => setSharePayload(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    overflow: 'hidden',
    borderWidth: 1,
    ...SHADOWS.premiumCard,
  },
  artworkContainer: {
    position: 'absolute',
    top: 0,
    end: 0,
    width: 112,
    height: 112,
    opacity: 0.14,
  },
  artworkContainerCompact: {
    width: 88,
    height: 88,
    opacity: 0.11,
  },
  lanternImage: {
    width: '100%',
    height: '100%',
  },
  artworkOverlay: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.12,
  },
  contentWrap: {
    padding: SPACING.lg,
  },
  contentWrapCompact: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sparkleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  goldStar: {
    fontSize: 12,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    flexShrink: 1,
  },
  arabicText: {
    fontSize: 24,
    textAlign: 'center',
    lineHeight: 46,
    marginVertical: 6,
    writingDirection: 'rtl',
    fontFamily: SUFFAH_FONT_FAMILIES.quranArabic,
  },
  arabicTextCompact: {
    fontSize: 21,
    lineHeight: 40,
    marginVertical: 4,
  },
  translationText: {
    fontSize: 14,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 6,
  },
  translationTextCompact: {
    fontSize: 13.5,
    marginBottom: 4,
  },
  referenceText: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: 0.3,
    marginBottom: 12,
  },
  footerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  readActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
  },
  secondaryActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 8,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
