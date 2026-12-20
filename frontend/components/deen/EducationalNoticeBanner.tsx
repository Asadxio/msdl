import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useDesignTokens } from '@/theme/designSystem';

export interface EducationalNoticeBannerProps {
  topic: string;
  compact?: boolean;
}

export function EducationalNoticeBanner({ topic, compact = false }: EducationalNoticeBannerProps) {
  const router = useRouter();
  const { colors, radius } = useDesignTokens();

  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: colors.goldBg,
          borderColor: colors.goldBorder,
          borderRadius: radius.md,
          paddingVertical: compact ? 8 : 11,
        },
      ]}
      accessible={true}
      accessibilityRole="text"
    >
      <View style={styles.topRow}>
        <Ionicons name="school-outline" size={16} color={colors.goldText} />
        <Text style={[styles.title, { color: colors.goldText }]}>
          Educational Reference · Pending Mufti / Alima Review
        </Text>
      </View>
      <Text style={[styles.body, { color: colors.textMain }]}>
        This {topic} helper follows standard classical rules for study and estimation. For personal or complex rulings, please consult a qualified Mufti or Alima.
      </Text>
      <Pressable
        onPress={() => router.push('/fatawa')}
        accessibilityRole="button"
        accessibilityLabel="Ask Dar-ul-Iftaa"
        style={styles.linkRow}
      >
        <Text style={[styles.linkText, { color: colors.primary }]}>Ask Dar-ul-Iftaa</Text>
        <Ionicons name="arrow-forward" size={13} color={colors.primary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderWidth: 1,
    paddingHorizontal: 12,
    gap: 4,
    marginBottom: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.2,
    flex: 1,
  },
  body: {
    fontSize: 12,
    lineHeight: 17,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
    alignSelf: 'flex-start',
  },
  linkText: {
    fontSize: 12,
    fontWeight: '800',
  },
});
