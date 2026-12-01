import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';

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
  const homeShortcuts = HOME_SHORTCUT_NAMES.map((name) =>
    ALL_QUICK_ACCESS_SERVICES.find((service) => service.name === name)
  ).filter((service): service is QuickAccessService => Boolean(service));

  return (
    <View style={styles.container}>
      <View style={styles.sectionHeader}>
        <View style={styles.headerLeft}>
          <View style={styles.iconTag}>
            <Ionicons name="apps" size={14} color="#075B49" />
          </View>
          <Text style={styles.sectionTitle}>Quick Access</Text>
        </View>

        <TouchableOpacity
          onPress={() => router.push('/more')}
          style={styles.viewAllBtn}
          accessibilityRole="button"
          accessibilityLabel="View all services"
          activeOpacity={0.7}
        >
          <Text style={styles.viewAllText}>View all services</Text>
          <Ionicons name="arrow-forward" size={12} color="#075B49" />
        </TouchableOpacity>
      </View>

      <View style={styles.grid}>
        {homeShortcuts.map((item) => (
          <TouchableOpacity
            key={item.name}
            style={styles.card}
            onPress={() => router.push(item.route as any)}
            accessibilityRole="button"
            accessibilityLabel={`${item.name}: ${item.subtitle}`}
            activeOpacity={0.75}
          >
            <View style={styles.iconBox}>
              <Ionicons name={item.icon as any} size={20} color="#075B49" />
            </View>

            <View style={styles.textCol}>
              <Text style={styles.cardTitle} numberOfLines={2}>
                {item.name}
              </Text>
              <Text style={styles.cardSubtitle} numberOfLines={1}>
                {item.subtitle}
              </Text>
            </View>
          </TouchableOpacity>
        ))}
      </View>

      <TouchableOpacity
        onPress={() => router.push('/more')}
        style={styles.viewAllFooterBtn}
        accessibilityRole="button"
        accessibilityLabel="View all services"
        activeOpacity={0.75}
      >
        <Ionicons name="grid-outline" size={16} color="#075B49" />
        <Text style={styles.viewAllFooterText}>View all services</Text>
        <Ionicons name="arrow-forward" size={14} color="#075B49" />
      </TouchableOpacity>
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
    marginBottom: 12,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconTag: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(7, 91, 73, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#17332C',
    letterSpacing: -0.3,
  },
  viewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: 4,
    gap: 4,
  },
  viewAllText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#075B49',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  card: {
    width: '48.5%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderWidth: 1,
    borderColor: '#E7E4DA',
    ...SHADOWS.card,
    minHeight: 68,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FCFBF7',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#EFECE2',
  },
  textCol: {
    flex: 1,
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: '700',
    color: '#17332C',
  },
  cardSubtitle: {
    fontSize: 12,
    color: '#71817B',
    marginTop: 2,
  },
  viewAllFooterBtn: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D5DFD9',
  },
  viewAllFooterText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#075B49',
  },
});
