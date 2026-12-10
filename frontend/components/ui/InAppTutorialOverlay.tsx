import React, { useMemo } from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TUTORIAL_STEP_ORDER, type TutorialScreen, useTutorial } from '@/context/TutorialContext';
import { useTheme } from '@/context/ThemeContext';
import { RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { triggerSelectionHaptic, triggerSuccessHaptic } from '@/lib/motion';

interface TutorialSlide {
  key: TutorialScreen;
  icon: keyof typeof Ionicons.glyphMap;
  eyebrow: string;
  title: string;
  titleUrdu: string;
  description: string;
  highlights: string[];
}

const TUTORIAL_SLIDES: TutorialSlide[] = [
  {
    key: 'dashboard',
    icon: 'home',
    eyebrow: 'STEP 1 OF 5 • HOME HUB',
    title: 'Welcome to Suffah: Digital Madrasa',
    titleUrdu: 'صفہ ڈیجیٹل مدرسہ میں خوش آمدید',
    description:
      'Your daily Islamic companion and learning center — designed for Madrasas, Teachers, Students & Parents with privacy and authentic knowledge.',
    highlights: [
      'Tauqeet Prayer Times + Lock-Screen Live Countdown',
      'Holy Quran (Roman Urdu & Audio) & Qibla Compass',
      '24/7 AI Sabaq Tutor with Voice Orb assistance',
    ],
  },
  {
    key: 'courses',
    icon: 'book',
    eyebrow: 'STEP 2 OF 5 • MADRASA CURRICULUM',
    title: 'Structured Courses & Entry Pass',
    titleUrdu: 'منظم نصاب اور کلاس انٹری پاس',
    description:
      'Browse the course catalog, join enrolled subjects, track your lesson progress, and tear your Sabaq Entry Pass.',
    highlights: [
      'Enrolled classes & full madrasa syllabus catalog',
      'Audio Dars recordings & downloadable Islamic books',
      'Interactive perforated Entry Pass on enrolled courses',
    ],
  },
  {
    key: 'live_classes',
    icon: 'mic',
    eyebrow: 'STEP 3 OF 5 • STRICT PURDAH CLASSROOMS',
    title: 'Camera-Free Live Audio Dars',
    titleUrdu: 'پردے کے اہتمام کے ساتھ لائیو درس',
    description:
      'Attend live interactive audio lessons with Ustaadha, real-time Mushaf sync, Tajweed board, and moderated class chat.',
    highlights: [
      '100% camera-free Purdah-compliant live audio',
      'Real-time voice waveform & class announcements',
      'Missed a session? Listen later in Recordings',
    ],
  },
  {
    key: 'notifications',
    icon: 'ribbon',
    eyebrow: 'STEP 4 OF 5 • QUIZZES & OFFICIAL SANAD',
    title: 'Quizzes, Sanad & Smart Alerts',
    titleUrdu: 'امتحانات، سند اور بروقت اطلاعات',
    description:
      'Test your understanding with auto-graded quizzes, unlock sticker-peel goals, and download QR-verified certificates.',
    highlights: [
      'Instant quiz scoring (60%+ qualification)',
      'Official Sanad PDF & Annual Result Sheet sharing',
      'Timely Azaan, Daily Hadith & live class reminders',
    ],
  },
  {
    key: 'applications',
    icon: 'shield-checkmark',
    eyebrow: 'STEP 5 OF 5 • DIRECT UPI & PRIVACY',
    title: 'Simple Fees, Receipts & Privacy Lock',
    titleUrdu: 'آسان فیس، رسید اور پرائیویسی لاک',
    description:
      'Pay academic fees directly via GPay/PhonePe with 1-tap Paste UTR, view printed receipts, and protect the app with PIN lock.',
    highlights: [
      '1-tap Direct UPI + Paste UTR & Screenshot proof',
      'Official Electronic Receipt & WhatsApp sharing',
      'Pull-cord Light/Dark theme & Safe Dial App Lock',
    ],
  },
];

/**
 * Safe, modal-isolated interactive app tour.
 * Returns null completely whenever `showTutorial` is false so it can never
 * intercept touches or freeze underlying screens.
 */
export function InAppTutorialOverlay() {
  const {
    showTutorial,
    currentStep,
    setCurrentStep,
    markStepComplete,
    dismissTutorial,
  } = useTutorial();
  const { colors, reduceMotion } = useTheme();

  const currentIndex = useMemo(() => {
    const idx = currentStep ? TUTORIAL_STEP_ORDER.indexOf(currentStep) : 0;
    return idx >= 0 ? idx : 0;
  }, [currentStep]);

  if (!showTutorial) {
    return null;
  }

  const slide = TUTORIAL_SLIDES[currentIndex] || TUTORIAL_SLIDES[0];
  const isFirst = currentIndex === 0;
  const isLast = currentIndex === TUTORIAL_SLIDES.length - 1;

  const handleNext = () => {
    markStepComplete(slide.key);
    if (isLast) {
      triggerSuccessHaptic();
      dismissTutorial();
      return;
    }
    triggerSelectionHaptic();
    const nextKey = TUTORIAL_STEP_ORDER[currentIndex + 1];
    setCurrentStep(nextKey);
  };

  const handleBack = () => {
    if (isFirst) return;
    triggerSelectionHaptic();
    const prevKey = TUTORIAL_STEP_ORDER[currentIndex - 1];
    setCurrentStep(prevKey);
  };

  return (
    <Modal
      visible={showTutorial}
      transparent
      animationType={reduceMotion ? 'none' : 'fade'}
      statusBarTranslucent
      onRequestClose={dismissTutorial}
    >
      <View style={styles.overlay}>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.gold },
          ]}
        >
          {/* Header Row with Skip */}
          <View style={styles.topRow}>
            <Text style={[styles.eyebrow, { color: colors.goldText }]}>
              {slide.eyebrow}
            </Text>
            <TouchableOpacity
              onPress={dismissTutorial}
              style={[styles.skipBtn, { backgroundColor: colors.surfaceAlt }]}
              accessibilityRole="button"
              accessibilityLabel="Skip app tutorial"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={[styles.skipText, { color: colors.textSecondary }]}>Skip</Text>
            </TouchableOpacity>
          </View>

          {/* Hero Icon Badge */}
          <View style={styles.heroCenter}>
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: colors.primaryDeep, borderColor: colors.gold },
              ]}
            >
              <Ionicons name={slide.icon} size={30} color={colors.gold} />
            </View>
            <Text style={[styles.titleUrdu, { color: colors.primary }]}>
              {slide.titleUrdu}
            </Text>
            <Text style={[styles.title, { color: colors.text }]}>{slide.title}</Text>
            <Text style={[styles.description, { color: colors.textSecondary }]}>
              {slide.description}
            </Text>
          </View>

          {/* Feature Highlights */}
          <View
            style={[
              styles.highlightsBox,
              { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
            ]}
          >
            {slide.highlights.map((item, idx) => (
              <View key={idx} style={styles.highlightRow}>
                <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
                <Text style={[styles.highlightText, { color: colors.text }]}>
                  {item}
                </Text>
              </View>
            ))}
          </View>

          {/* Step Dots */}
          <View style={styles.dotsRow}>
            {TUTORIAL_SLIDES.map((s, idx) => (
              <TouchableOpacity
                key={s.key}
                onPress={() => {
                  triggerSelectionHaptic();
                  setCurrentStep(s.key);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Go to tutorial step ${idx + 1}`}
                style={[
                  styles.dot,
                  {
                    backgroundColor: idx === currentIndex ? colors.primary : colors.border,
                    width: idx === currentIndex ? 22 : 8,
                  },
                ]}
              />
            ))}
          </View>

          {/* Footer Navigation */}
          <View style={styles.footerRow}>
            <TouchableOpacity
              onPress={handleBack}
              disabled={isFirst}
              accessibilityRole="button"
              accessibilityLabel="Previous tutorial step"
              style={[
                styles.backBtn,
                {
                  borderColor: colors.border,
                  opacity: isFirst ? 0.35 : 1,
                },
              ]}
            >
              <Ionicons name="chevron-back" size={16} color={colors.text} />
              <Text style={[styles.backBtnText, { color: colors.text }]}>Back</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleNext}
              accessibilityRole="button"
              accessibilityLabel={isLast ? 'Finish app tutorial' : 'Next tutorial step'}
              style={[styles.nextBtn, { backgroundColor: colors.primary }]}
              activeOpacity={0.85}
            >
              <Text style={[styles.nextBtnText, { color: colors.white }]}>
                {isLast ? 'Start Learning' : 'Next'}
              </Text>
              <Ionicons
                name={isLast ? 'checkmark-done' : 'chevron-forward'}
                size={16}
                color={colors.white}
              />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(2, 20, 14, 0.72)',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  card: {
    borderRadius: 24,
    borderWidth: 1.5,
    padding: SPACING.lg,
    ...SHADOWS.premiumCard,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  skipBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
  },
  skipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  heroCenter: {
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  iconBadge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  titleUrdu: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 4,
    textAlign: 'center',
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 6,
  },
  description: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  highlightsBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 8,
    marginBottom: SPACING.md,
  },
  highlightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  highlightText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
    lineHeight: 17,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginBottom: SPACING.md,
  },
  dot: {
    height: 8,
    borderRadius: 4,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  backBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  nextBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: RADIUS.full,
  },
  nextBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
});
