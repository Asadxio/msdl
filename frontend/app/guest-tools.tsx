import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SPACING } from '@/constants/theme';
import { goBackOrReplace } from '@/lib/navigation';
import { useAuth } from '@/context/AuthContext';
import { formatHijri } from '@/lib/hijriFormat';
import { LivePrayerSection } from '@/components/dashboard/LivePrayerSection';
import { DailyWisdomCard } from '@/components/dashboard/DailyWisdomCard';
import { DAILY_WISDOM } from '@/constants/wisdomData';

type HubTool = {
  id: string;
  title: string;
  sub: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  route: string;
};

type HubSection = {
  heading: string;
  items: HubTool[];
};

const HUB_SECTIONS: HubSection[] = [
  {
    heading: 'Quran & Seekhein (قرآن و علم)',
    items: [
      {
        id: 'quran-reader',
        title: 'Quran Karim (القرآن الكريم)',
        sub: 'Arabic, Roman Urdu & Urdu translation with offline Surahs',
        icon: 'book-outline',
        color: '#065F46',
        route: '/quran-reader',
      },
      {
        id: 'quran-tracker',
        title: 'Quran Khatam & Roman Urdu Hub',
        sub: 'Track daily Para/Surah reading & Khatam progress',
        icon: 'bookmark-outline',
        color: '#047857',
        route: '/quran',
      },
      {
        id: 'hadith',
        title: 'Hadith Library (احادیثِ مبارکہ)',
        sub: 'Sahih Bukhari, Muslim, Abu Dawud, Tirmidhi & more',
        icon: 'library-outline',
        color: '#7C3AED',
        route: '/hadith',
      },
      {
        id: 'duas',
        title: 'Hisn al-Muslim Duas (مسنون دعائیں)',
        sub: 'Authentic daily Masnoon supplications with repeat counter',
        icon: 'heart-outline',
        color: '#DB2777',
        route: '/duas',
      },
      {
        id: 'guest-quiz',
        title: 'Islamic Practice Quiz (کوئز)',
        sub: 'Self-test Wudu, Salah, Zakat & Seerah offline anytime',
        icon: 'help-circle-outline',
        color: '#D97706',
        route: '/guest-quiz',
      },
      {
        id: 'flashcards',
        title: 'Islamic Flashcards',
        sub: 'Memorize Duas, Hadiths & Fiqh essentials at your own pace',
        icon: 'layers-outline',
        color: '#0D9488',
        route: '/flashcards',
      },
      {
        id: 'kalmas',
        title: 'Six Kalmas (چھ کلمے)',
        sub: 'Arabic text, transliteration, Urdu & English meanings',
        icon: 'star-outline',
        color: '#B45309',
        route: '/six-kalmas',
      },
      {
        id: 'asma',
        title: 'Asma-ul-Husna (اسماء الحسنیٰ)',
        sub: '99 Beautiful Names of Allah with meanings & audio',
        icon: 'sparkles-outline',
        color: '#059669',
        route: '/asma-ul-husna',
      },
      {
        id: 'asma-nabi',
        title: 'Asma-un-Nabi (ﷺ) & Seerah Timeline',
        sub: '99 Blessed Names & Makki / Madani life milestones',
        icon: 'ribbon-outline',
        color: '#B45309',
        route: '/asma-un-nabi',
      },
    ],
  },
  {
    heading: 'Daily Ibadat & Salah (نماز و عبادت)',
    items: [
      {
        id: 'prayer',
        title: 'Prayer Times & Alarms (اوقاتِ نماز)',
        sub: 'Accurate local Salah schedule, Sehri/Iftar & Makruh times',
        icon: 'time-outline',
        color: '#0284C7',
        route: '/prayer-times',
      },
      {
        id: 'qibla',
        title: 'Qibla Compass (سمتِ قبلہ)',
        sub: 'Live Kaaba direction & distance finder',
        icon: 'compass-outline',
        color: '#B45309',
        route: '/qibla',
      },
      {
        id: 'salah-guide',
        title: 'Salah Step Guide (طریقۂ نماز)',
        sub: "Step-by-step visual & audio prayer guide (Hanafi & Shafi'i)",
        icon: 'body-outline',
        color: '#4F46E5',
        route: '/salah-guide',
      },
      {
        id: 'azaan',
        title: 'Azaan Audio Collection',
        sub: 'Makkah, Madinah, Al-Aqsa & Alafasy Azaans',
        icon: 'mic-outline',
        color: '#EA580C',
        route: '/azaan-audio',
      },
      {
        id: 'tasbeeh',
        title: 'Digital Tasbeeh (تسبیح کاؤنٹر)',
        sub: 'SubhanAllah, Alhamdulillah, Allahu Akbar & custom Dhikr',
        icon: 'finger-print-outline',
        color: '#059669',
        route: '/tasbeeh',
      },
      {
        id: 'radio',
        title: 'Live Islamic Radio (24/7)',
        sub: 'Stream Haramain, Urdu Quran translation & reciters',
        icon: 'radio-outline',
        color: '#059669',
        route: '/islamic-radio',
      },
      {
        id: 'masjids',
        title: 'Nearby Masjids & Halal Compass',
        sub: 'Find nearby mosques & halal places around you',
        icon: 'location-outline',
        color: '#0F766E',
        route: '/nearby-masjids',
      },
    ],
  },
  {
    heading: 'Trackers & Islamic Calculators',
    items: [
      {
        id: 'islamic-dash',
        title: 'Daily Ibadat Dashboard',
        sub: 'All daily Sunnah & reflection habits in one place',
        icon: 'apps-outline',
        color: '#065F46',
        route: '/islamic-dashboard',
      },
      {
        id: 'calendar',
        title: 'Hijri Calendar & Islamic Dates',
        sub: 'Moon phases, fasting reminders & blessed Islamic dates',
        icon: 'calendar-number-outline',
        color: '#7C3AED',
        route: '/islamic-calendar',
      },
      {
        id: 'zakat',
        title: 'Zakat & Nisab Calculator',
        sub: 'Calculate Zakat at 2.5% with live Gold/Silver Nisab',
        icon: 'calculator-outline',
        color: '#D97706',
        route: '/zakat',
      },
      {
        id: 'wirasat',
        title: 'Wirasat (Mirath) Calculator',
        sub: "Qur'anic Islamic inheritance share guide",
        icon: 'pie-chart-outline',
        color: '#4F46E5',
        route: '/wirasat',
      },
      {
        id: 'umrah',
        title: 'Umrah & Hajj Guide + Tawaf Counter',
        sub: 'Step-by-step Makkah/Madinah rituals & 7-round counter',
        icon: 'cube-outline',
        color: '#059669',
        route: '/umrah-hajj',
      },
      {
        id: 'muhasabah',
        title: 'Muhasabah & Sadaqah Journal',
        sub: 'Private daily self-accountability & charity log',
        icon: 'heart-circle-outline',
        color: '#047857',
        route: '/muhasabah',
      },
      {
        id: 'taharat',
        title: 'Taharat Tracker (100% Private)',
        sub: 'On-device private Islamic purity & Fiqh cycle tracker',
        icon: 'water-outline',
        color: '#DB2777',
        route: '/taharat-tracker',
      },
    ],
  },
];

export default function GuestToolsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const hijriToday = formatHijri(new Date());
  const now = new Date();
  const startOfYear = new Date(now.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((now.getTime() - startOfYear.getTime()) / 86_400_000);
  const todayWisdom = DAILY_WISDOM[dayOfYear % DAILY_WISDOM.length];

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        {router.canGoBack() || user ? (
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => goBackOrReplace(router, user ? '/auth/pending' : '/select-madrasa')}
          >
            <Ionicons name="arrow-back" size={22} color={COLORS.textMain} />
          </TouchableOpacity>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Suffah Daily Deen Hub • صُـفَّـة</Text>
          <Text style={styles.headerSub}>{hijriToday} • Free without login</Text>
        </View>
        {!user ? (
          <TouchableOpacity
            style={styles.loginPill}
            onPress={() => router.push('/auth/login')}
          >
            <Ionicons name="log-in-outline" size={16} color={COLORS.primary} />
            <Text style={styles.loginPillText}>Login</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <LivePrayerSection noHorizontalMargin />

        <DailyWisdomCard
          arabic={todayWisdom.arabic}
          translation={todayWisdom.translation}
          reference={todayWisdom.reference}
          noHorizontalMargin
        />

        <View style={[styles.heroCard, { marginTop: SPACING.md }]}>
          <Text style={styles.heroArabic}>خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ</Text>
          <Text style={styles.heroText}>
            Use all 23 daily Quran, Namaz, Qibla, Hadith, Zakat &amp; self-learning tools completely free — no account or madrasa admission required. Join live Ustad courses anytime!
          </Text>

          {user ? (
            <TouchableOpacity
              style={styles.heroActionPrimary}
              onPress={() => router.push('/auth/pending')}
            >
              <Ionicons name="time-outline" size={17} color="#043927" />
              <Text style={styles.heroActionPrimaryText}>Check Account Verification Status</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.heroActionRow}>
              <TouchableOpacity
                style={styles.heroActionPrimary}
                onPress={() => router.push('/select-madrasa')}
              >
                <Ionicons name="school-outline" size={16} color="#043927" />
                <Text style={styles.heroActionPrimaryText}>Join Courses / Madrasa</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.heroActionSecondary}
                onPress={() => router.push('/register-madrasa')}
              >
                <Ionicons name="add-circle-outline" size={16} color="#FDE68A" />
                <Text style={styles.heroActionSecondaryText}>Start Madrasa</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {HUB_SECTIONS.map((section) => (
          <View key={section.heading} style={styles.sectionBlock}>
            <Text style={styles.sectionTitle}>{section.heading}</Text>
            {section.items.map((tool) => (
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
          </View>
        ))}

        <View style={styles.ctaBox}>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => router.push(user ? '/auth/pending' : '/select-madrasa')}
          >
            <Ionicons name={user ? 'time-outline' : 'school-outline'} size={18} color="#FFFFFF" />
            <Text style={styles.primaryText}>
              {user ? 'Check Account Approval Status' : 'Browse Madrasas & Enroll in Courses'}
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
    gap: 10,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 16.5, fontWeight: '800', color: '#043927' },
  headerSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 1 },
  loginPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  loginPillText: { fontSize: 12.5, fontWeight: '800', color: COLORS.primary },
  body: { padding: SPACING.md, paddingBottom: 42 },
  heroCard: {
    backgroundColor: '#043927',
    borderRadius: RADIUS.lg,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#C8A84E',
    marginBottom: 14,
  },
  heroArabic: { color: '#FDE68A', fontSize: 17, fontWeight: '700', textAlign: 'center', marginBottom: 6 },
  heroText: { color: '#E2E8F0', fontSize: 12.8, textAlign: 'center', lineHeight: 19, marginBottom: 12 },
  heroActionRow: { flexDirection: 'row', gap: 8 },
  heroActionPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FDE68A',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: RADIUS.md,
  },
  heroActionPrimaryText: { color: '#043927', fontWeight: '800', fontSize: 12.5 },
  heroActionSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: RADIUS.md,
  },
  heroActionSecondaryText: { color: '#FDE68A', fontWeight: '800', fontSize: 12.5 },
  sectionBlock: { marginBottom: 14, gap: 8 },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: '#043927', marginBottom: 2 },
  toolCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.md,
    padding: 13,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  iconBox: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  toolTitle: { fontSize: 14.5, fontWeight: '800', color: '#0F172A' },
  toolSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  ctaBox: { marginTop: 6 },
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
