import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SPACING } from '@/constants/theme';
import { goBackOrReplace } from '@/lib/navigation';
import { useAuth } from '@/context/AuthContext';

const FREE_TOOLS = [
  {
    id: 'quran',
    title: 'Quran Karim (القرآن الكريم)',
    sub: 'Arabic, Roman Urdu & Urdu translation with offline Surahs',
    icon: 'book-outline' as const,
    color: '#065F46',
    route: '/quran-reader',
  },
  {
    id: 'prayer',
    title: 'Prayer Times (اوقاتِ نماز)',
    sub: 'Accurate local Salah schedule, Sehri/Iftar & Makruh times',
    icon: 'time-outline' as const,
    color: '#0284C7',
    route: '/prayer-times',
  },
  {
    id: 'qibla',
    title: 'Qibla Compass (سمتِ قبلہ)',
    sub: 'Live Kaaba direction & distance finder',
    icon: 'compass-outline' as const,
    color: '#B45309',
    route: '/qibla',
  },
  {
    id: 'hadith',
    title: 'Hadith Library (احادیثِ مبارکہ)',
    sub: 'Sahih Bukhari, Muslim, Abu Dawud, Tirmidhi & more',
    icon: 'library-outline' as const,
    color: '#7C3AED',
    route: '/hadith',
  },
  {
    id: 'duas',
    title: 'Hisn al-Muslim Duas (مسنون دعائیں)',
    sub: 'Authentic daily Masnoon supplications with translation',
    icon: 'heart-outline' as const,
    color: '#DB2777',
    route: '/duas',
  },
  {
    id: 'tasbeeh',
    title: 'Digital Tasbeeh (تسبیح کاؤنٹر)',
    sub: 'SubhanAllah, Alhamdulillah, Allahu Akbar & custom Dhikr',
    icon: 'finger-print-outline' as const,
    color: '#059669',
    route: '/tasbeeh',
  },
  {
    id: 'kalmas',
    title: 'Six Kalmas (چھ کلمے)',
    sub: 'Arabic text with Urdu & English meanings',
    icon: 'star-outline' as const,
    color: '#D97706',
    route: '/six-kalmas',
  },
  {
    id: 'asma',
    title: 'Asma ul-Husna (اسماء الحسنیٰ)',
    sub: '99 Names of Allah with meanings and reflection',
    icon: 'sparkles-outline' as const,
    color: '#0D9488',
    route: '/asma-ul-husna',
  },
];

export default function GuestToolsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => goBackOrReplace(router, user ? '/auth/pending' : '/select-madrasa')}
        >
          <Ionicons name="arrow-back" size={22} color={COLORS.textMain} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Free Islamic Tools</Text>
          <Text style={styles.headerSub}>Open anytime without login or waiting for approval</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.heroCard}>
          <Text style={styles.heroArabic}>خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ</Text>
          <Text style={styles.heroText}>
            Use Suffah{'\''}s daily Ibadat essentials freely anytime. When you are ready for live classes & Hifz Sabaq tracking, join or start a Madrasa below.
          </Text>
        </View>

        {FREE_TOOLS.map((tool) => (
          <TouchableOpacity
            key={tool.id}
            style={styles.toolCard}
            activeOpacity={0.82}
            onPress={() => router.push(tool.route as any)}
          >
            <View style={[styles.iconBox, { backgroundColor: tool.color + '18' }]}>
              <Ionicons name={tool.icon} size={22} color={tool.color} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.toolTitle}>{tool.title}</Text>
              <Text style={styles.toolSub}>{tool.sub}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
          </TouchableOpacity>
        ))}

        <View style={styles.ctaBox}>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => router.push(user ? '/auth/pending' : '/select-madrasa')}
          >
            <Ionicons name={user ? 'time-outline' : 'school-outline'} size={18} color="#FFFFFF" />
            <Text style={styles.primaryText}>
              {user ? 'Check Account Approval Status' : 'Select or Start a Madrasa'}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FAF9F5' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#043927' },
  headerSub: { fontSize: 12, color: COLORS.textMuted },
  body: { padding: SPACING.md, paddingBottom: 40, gap: 10 },
  heroCard: {
    backgroundColor: '#043927',
    borderRadius: RADIUS.lg,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#C8A84E',
    marginBottom: 4,
  },
  heroArabic: { color: '#FDE68A', fontSize: 17, fontWeight: '700', textAlign: 'center', marginBottom: 6 },
  heroText: { color: '#E2E8F0', fontSize: 13, textAlign: 'center', lineHeight: 19 },
  toolCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.md,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  iconBox: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  toolTitle: { fontSize: 14.5, fontWeight: '800', color: '#0F172A' },
  toolSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  ctaBox: { marginTop: 10 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    borderRadius: RADIUS.md,
  },
  primaryText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
});
