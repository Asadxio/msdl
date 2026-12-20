import React from 'react';
import { I18nManager, View, Text, StyleSheet, TouchableOpacity, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SHADOWS, SPACING } from '@/constants/theme';
import { useDesignTokens } from '@/theme/designSystem';
import { useLanguage } from '@/context/LanguageContext';

import { ALL_QUICK_ACCESS_SERVICES, type QuickAccessService } from '@/lib/quickAccessData';
export { ALL_QUICK_ACCESS_SERVICES };
export type { QuickAccessService };

const HOME_SHORTCUT_NAMES = [
  'Quran Karim',
  'Quiz',
  'Library',
  'Dars Audio',
  'Qibla Finder',
  'Smart Tasbeeh',
  'Dar-ul-Iftaa',
  'Pay Fees',
] as const;

export function QuickAccessGrid() {
  const router = useRouter();
  const { colors, isDark } = useDesignTokens();
  const { t, isRTL } = useLanguage();
  const { width, fontScale } = useWindowDimensions();
  const rtlActive = isRTL || Boolean(I18nManager?.isRTL);
  const forwardArrow = rtlActive ? 'arrow-back' : 'arrow-forward';
  const primaryAccent = isDark ? colors.goldBright : colors.primary;
  const useSingleColumn = width < 330 || fontScale >= 1.35;

  const homeShortcuts = HOME_SHORTCUT_NAMES.map((name) =>
    ALL_QUICK_ACCESS_SERVICES.find((service) => service.name === name)
  ).filter((service): service is QuickAccessService => Boolean(service));

  return (
    <View style={styles.container}>
      <View style={styles.sectionHeader}>
        <View style={styles.headerLeft}>
          <View
            style={[
              styles.iconTag,
              { backgroundColor: isDark ? colors.emeraldTint : 'rgba(7, 91, 73, 0.08)' },
            ]}
          >
            <Ionicons name="apps" size={14} color={primaryAccent} />
          </View>
          <Text style={[styles.sectionTitle, { color: colors.textMain }]}>
            {t('home.quickAccess', 'Quick Access')}
          </Text>
        </View>

        <TouchableOpacity
          onPress={() => router.push('/more')}
          style={styles.viewAllBtn}
          accessibilityRole="button"
          accessibilityLabel="View all services"
          activeOpacity={0.7}
        >
          <Text style={[styles.viewAllText, { color: primaryAccent }]}>
            {t('deenHub.viewAll', 'View all')}
          </Text>
          <Ionicons name={forwardArrow} size={13} color={primaryAccent} />
        </TouchableOpacity>
      </View>

      <View style={styles.grid}>
        {homeShortcuts.map((item) => (
          <TouchableOpacity
            key={item.name}
            style={[
              styles.card,
              useSingleColumn && styles.cardFullWidth,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
            onPress={() => router.push(item.route as any)}
            accessibilityRole="button"
            accessibilityLabel={`${item.name}: ${item.subtitle}`}
            activeOpacity={0.75}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <Ionicons name={item.icon as any} size={20} color={primaryAccent} />
            </View>

            <View style={styles.textCol}>
              <Text style={[styles.cardTitle, { color: colors.textMain }]} numberOfLines={2}>
                {item.name}
              </Text>
              <Text style={[styles.cardSubtitle, { color: colors.textMuted }]} numberOfLines={1}>
                {item.subtitle}
              </Text>
            </View>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.lg,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconTag: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  viewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: 8,
    gap: 4,
  },
  viewAllText: {
    fontSize: 13,
    fontWeight: '700',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  card: {
    width: '48.5%',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderWidth: 1,
    ...SHADOWS.card,
    minHeight: 68,
  },
  cardFullWidth: {
    width: '100%',
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: '700',
  },
  cardSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
});
