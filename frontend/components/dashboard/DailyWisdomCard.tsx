import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { UniversalShareStudioModal } from '@/components/share/UniversalShareStudioModal';
import type { ShareStudioPayload } from '@/lib/shareStudioRenderer';

interface DailyWisdomCardProps {
  arabic: string;
  translation: string;
  reference: string;
  noHorizontalMargin?: boolean;
}

export function DailyWisdomCard({ arabic, translation, reference, noHorizontalMargin }: DailyWisdomCardProps) {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const [sharePayload, setSharePayload] = useState<ShareStudioPayload | null>(null);

  const handleShareWhatsApp = () => {
    const plainFallback = `✨ Daily Wisdom — Suffah ✨\n\n${arabic}\n\n"${translation}"\n— ${reference}\n\n🕌 Suffah • Digital Madrasa Portal`;
    setSharePayload({
      contentType: 'educational',
      badgeText: 'Daily Wisdom • حکمتِ روزانہ',
      title: 'حکمتِ روزانہ • Daily Wisdom',
      arabicText: arabic,
      urduText: translation,
      attribution: reference,
      shareTitle: 'Daily Wisdom — Suffah',
      plainTextFallback: plainFallback,
    });
  };

  return (
    <View
      style={[
        styles.cardContainer,
        noHorizontalMargin && { marginHorizontal: 0 },
        {
          backgroundColor: isDark ? '#0D2721' : '#FCFBF7',
          borderColor: isDark ? '#1C4A3E' : '#EFECE2',
        },
      ]}
    >
      {/* Subtle Lantern Graphic Accent */}
      <View style={styles.artworkContainer}>
        <Image
          source={require('@/assets/images/islamic_lantern_art.jpg')}
          style={styles.lanternImage}
          contentFit="cover"
        />
        <View
          style={[
            styles.artworkOverlay,
            { backgroundColor: isDark ? '#0D2721' : '#FCFBF7' },
          ]}
        />
      </View>

      {/* Content Layer */}
      <View style={styles.contentWrap}>
        <View style={styles.headerRow}>
          <View style={styles.sparkleRow}>
            <Text style={[styles.goldStar, { color: colors.gold }]}>✦</Text>
            <Text style={[styles.eyebrow, { color: colors.gold }]}>DAILY WISDOM • حکمتِ روزانہ</Text>
          </View>
          <TouchableOpacity
            style={styles.hadithLibBtn}
            onPress={() => router.push('/hadith' as any)}
            accessibilityRole="button"
            accessibilityLabel="Open Hadith Library"
          >
            <Text style={[styles.hadithLibText, { color: colors.primary }]}>احادیث کتب</Text>
            <Ionicons name="arrow-forward" size={12} color={colors.primary} />
          </TouchableOpacity>
        </View>

        <Text style={[styles.arabicText, { color: colors.text }]}>{arabic}</Text>

        <Text style={[styles.translationText, { color: colors.textSecondary }]}>
          &ldquo;{translation}&rdquo;
        </Text>

        <View style={[styles.footerRow, { borderTopColor: isDark ? '#1C4A3E' : '#EFECE2' }]}>
          <Text style={[styles.referenceText, { color: colors.gold }]}>— {reference}</Text>

          <TouchableOpacity
            style={[
              styles.shareBtn,
              {
                backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : 'rgba(7, 91, 73, 0.08)',
                borderColor: isDark ? 'rgba(16, 185, 129, 0.25)' : 'rgba(7, 91, 73, 0.16)',
              },
            ]}
            onPress={handleShareWhatsApp}
            accessibilityRole="button"
            accessibilityLabel="Share Daily Wisdom on WhatsApp"
            activeOpacity={0.8}
          >
            <Ionicons name="logo-whatsapp" size={15} color={colors.primary} />
            <Text style={[styles.shareBtnText, { color: colors.primary }]}>Share</Text>
          </TouchableOpacity>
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
    borderRadius: 20,
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    overflow: 'hidden',
    borderWidth: 1,
    ...SHADOWS.premiumCard,
  },
  artworkContainer: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 120,
    height: 120,
    opacity: 0.16,
  },
  lanternImage: {
    width: '100%',
    height: '100%',
  },
  artworkOverlay: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.1,
  },
  contentWrap: {
    padding: SPACING.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sparkleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  goldStar: {
    fontSize: 12,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.0,
  },
  hadithLibBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 8,
    minHeight: 48,
  },
  hadithLibText: {
    fontSize: 12,
    fontWeight: '700',
  },
  arabicText: {
    fontSize: 22,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 38,
    marginVertical: 6,
    writingDirection: 'rtl',
    fontFamily: Platform.OS === 'ios' ? 'System' : 'sans-serif',
  },
  translationText: {
    fontSize: 14,
    textAlign: 'center',
    fontStyle: 'italic',
    lineHeight: 22,
    marginTop: 4,
    marginBottom: 12,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
  },
  referenceText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
  },
  shareBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
