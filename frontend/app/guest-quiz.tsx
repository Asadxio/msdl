import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { ProgressIndicator } from '@/components/ui';
import { goBackOrReplace } from '@/lib/navigation';
import { ROUTES } from '@/lib/routes';
import {
  GUEST_QUIZ_CATEGORIES,
  filterGuestPracticeQuestions,
} from '@/lib/guestPracticeQuiz';

const BEST_SCORE_STORAGE_KEY = '@suffah_guest_quiz_best_v1';

export default function GuestPracticeQuizScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);
  const [bestPct, setBestPct] = useState<number>(0);

  useEffect(() => {
    AsyncStorage.getItem(BEST_SCORE_STORAGE_KEY)
      .then((val) => {
        const parsed = Number(val || 0);
        if (Number.isFinite(parsed) && parsed > 0) setBestPct(parsed);
      })
      .catch(() => {});
  }, []);

  const questions = useMemo(
    () => filterGuestPracticeQuestions(selectedCategory),
    [selectedCategory]
  );

  const currentQuestion = questions[currentIdx];

  const handleSelectCategory = (cat: string) => {
    setSelectedCategory(cat);
    setCurrentIdx(0);
    setSelectedOption(null);
    setScore(0);
    setFinished(false);
  };

  const handleChooseOption = (option: string) => {
    if (selectedOption !== null || !currentQuestion) return;
    setSelectedOption(option);
    if (option === currentQuestion.correctAnswer) {
      setScore((prev) => prev + 1);
    }
  };

  const handleNext = () => {
    if (currentIdx + 1 < questions.length) {
      setCurrentIdx((prev) => prev + 1);
      setSelectedOption(null);
    } else {
      setFinished(true);
      const pct = questions.length > 0 ? Math.round((score / questions.length) * 100) : 0;
      if (pct > bestPct) {
        setBestPct(pct);
        void AsyncStorage.setItem(BEST_SCORE_STORAGE_KEY, String(pct)).catch(() => {});
      }
    }
  };

  const handleRestart = () => {
    setCurrentIdx(0);
    setSelectedOption(null);
    setScore(0);
    setFinished(false);
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => goBackOrReplace(router, ROUTES.guestTools)}
          accessibilityRole="button"
          accessibilityLabel="Go back to Islamic tools"
        >
          <Ionicons name="arrow-back" size={22} color={COLORS.textMain} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Islamic Practice Quiz</Text>
          <Text style={styles.headerSub}>100% Offline • Best Score: {bestPct}%</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {/* Category Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catRow}
        >
          {GUEST_QUIZ_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <TouchableOpacity
                key={cat}
                style={[styles.catChip, active && styles.catChipActive]}
                onPress={() => handleSelectCategory(cat)}
                accessibilityRole="button"
                accessibilityLabel={`Select quiz category ${cat}`}
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.catChipText, active && styles.catChipTextActive]}>{cat}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {finished ? (
          <View style={styles.resultCard}>
            <Ionicons name="trophy" size={48} color="#D97706" />
            <Text style={styles.resultTitle}>Practice Complete! ماشاءاللہ</Text>
            <Text style={styles.resultScore}>
              {score} / {questions.length} Correct (
              {questions.length > 0 ? Math.round((score / questions.length) * 100) : 0}%)
            </Text>
            <Text style={styles.resultSub}>
              Personal Best Saved on Device: {bestPct}%. Want teacher-guided Islamic exams &amp; official Certificates? Join a Madrasa anytime!
            </Text>

            <TouchableOpacity style={styles.primaryBtn} onPress={handleRestart} accessibilityRole="button" accessibilityLabel="Practice quiz again">
              <Ionicons name="refresh" size={18} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Practice Again</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={() => router.push('/select-madrasa')}
              accessibilityRole="button"
              accessibilityLabel="Explore live madrasas and certificates"
            >
              <Text style={styles.secondaryBtnText}>Explore Live Madrasas &amp; Certificates</Text>
            </TouchableOpacity>
          </View>
        ) : currentQuestion ? (
          <View style={styles.questionCard}>
            <View style={styles.progressRow}>
              <Text style={styles.progressLabel}>
                Question {currentIdx + 1} of {questions.length}
              </Text>
              <Text style={styles.categoryBadge}>{currentQuestion.category}</Text>
            </View>

            <ProgressIndicator
              value={currentIdx + 1}
              max={Math.max(1, questions.length)}
              height={7}
              color={COLORS.primary}
              style={{ marginBottom: 14 }}
              accessibilityLabel={`Quiz progress: question ${currentIdx + 1} of ${questions.length}`}
            />

            <Text style={styles.questionText}>{currentQuestion.question}</Text>

            <View style={styles.optionsList}>
              {currentQuestion.options.map((opt) => {
                const answered = selectedOption !== null;
                const isSelected = selectedOption === opt;
                const isCorrect = opt === currentQuestion.correctAnswer;

                let borderColor = '#E7E4DA';
                let bgColor = '#F7F5EF';
                let textColor = COLORS.textMain;
                if (answered) {
                  if (isCorrect) {
                    borderColor = '#10B981';
                    bgColor = '#ECFDF5';
                    textColor = '#075B49';
                  } else if (isSelected) {
                    borderColor = '#EF4444';
                    bgColor = '#FEF2F2';
                    textColor = '#991B1B';
                  }
                }

                return (
                  <TouchableOpacity
                    key={opt}
                    style={[styles.optionBtn, { borderColor, backgroundColor: bgColor }]}
                    disabled={answered}
                    onPress={() => handleChooseOption(opt)}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={`Answer option ${opt}`}
                    accessibilityState={{ disabled: answered, selected: isSelected }}
                  >
                    <Text style={[styles.optionText, { color: textColor }]}>{opt}</Text>
                    {answered && isCorrect ? (
                      <Ionicons name="checkmark-circle" size={20} color="#10B981" />
                    ) : answered && isSelected ? (
                      <Ionicons name="close-circle" size={20} color="#EF4444" />
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>

            {selectedOption !== null ? (
              <View style={styles.explanationBox}>
                <Text style={styles.explanationTitle}>Explanation / Daleel</Text>
                <Text style={styles.explanationText}>{currentQuestion.explanation}</Text>
                <TouchableOpacity style={styles.nextBtn} onPress={handleNext} accessibilityRole="button" accessibilityLabel={currentIdx + 1 < questions.length ? 'Go to next question' : 'View final quiz score'}>
                  <Text style={styles.nextBtnText}>
                    {currentIdx + 1 < questions.length ? 'Next Question' : 'View Score'}
                  </Text>
                  <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        ) : null}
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
  headerTitle: { fontSize: 17, fontWeight: '800', color: '#043927' },
  headerSub: { fontSize: 12, color: COLORS.textMuted },
  body: { padding: SPACING.md, paddingBottom: 40 },
  catRow: { gap: 8, paddingBottom: 14 },
  catChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E7E4DA',
  },
  catChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  catChipText: { fontSize: 12.5, fontWeight: '700', color: '#71817B' },
  catChipTextActive: { color: '#FFFFFF' },
  questionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: '#E7E4DA',
    ...SHADOWS.card,
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  progressLabel: { fontSize: 12.5, fontWeight: '700', color: COLORS.textMuted },
  categoryBadge: {
    fontSize: 11,
    fontWeight: '800',
    color: '#075B49',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  progressTrack: {
    height: 6,
    backgroundColor: '#E7E4DA',
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 16,
  },
  progressFill: { height: '100%', backgroundColor: COLORS.primary },
  questionText: {
    fontSize: 16.5,
    fontWeight: '800',
    color: COLORS.textMain,
    lineHeight: 24,
    marginBottom: 16,
  },
  optionsList: { gap: 10 },
  optionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
  },
  optionText: { flex: 1, fontSize: 14.5, fontWeight: '600', paddingRight: 8 },
  explanationBox: {
    marginTop: 16,
    padding: 14,
    backgroundColor: '#ECFDF5',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  explanationTitle: { fontSize: 12.5, fontWeight: '800', color: '#075B49', marginBottom: 4 },
  explanationText: { fontSize: 13, color: '#075B49', lineHeight: 19, marginBottom: 12 },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
  },
  nextBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14.5 },
  resultCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E7E4DA',
    ...SHADOWS.card,
  },
  resultTitle: { fontSize: 20, fontWeight: '800', color: COLORS.textMain, marginTop: 12 },
  resultScore: { fontSize: 24, fontWeight: '900', color: COLORS.primary, marginTop: 8 },
  resultSub: {
    fontSize: 13.5,
    color: COLORS.textMuted,
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 8,
    marginBottom: 18,
  },
  primaryBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingVertical: 13,
    borderRadius: RADIUS.md,
    marginBottom: 10,
  },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  secondaryBtn: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  secondaryBtnText: { color: COLORS.primary, fontWeight: '800', fontSize: 13.5 },
});
