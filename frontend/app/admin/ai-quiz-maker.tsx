import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { COLORS, RADIUS, SPACING, SHADOWS } from '@/constants/theme';
import { QUIZ_CATEGORIES } from '@/constants/quizCategories';
import {
  GeneratedQuestion,
  generateAiQuiz,
  publishGeneratedQuiz,
  formatQuizAsPrintableExam,
} from '@/lib/aiQuizGenerator';
import { useAuth } from '@/context/AuthContext';
import { hasPermission } from '@/lib/rbac';
import { goBackOrReplace } from '@/lib/navigation';
import { clearQuizCounts } from '@/lib/lmsHardening';
import { useActiveOrganization, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import { useToast } from '@/components/ui/ToastProvider';

export default function AiQuizMakerScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast } = useToast();
  const { profile } = useAuth();
  const { activeOrgId } = useActiveOrganization();
  const targetOrgId = (activeOrgId || profile?.organization_id || DEFAULT_ORGANIZATION_ID).trim();
  const allowed = hasPermission(profile, 'admin.academics.manage') || profile?.role === 'super_admin' || profile?.role === 'admin';

  const [category, setCategory] = useState('Wudu');
  const [questionCount, setQuestionCount] = useState<number>(5);
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('easy');
  const [language, setLanguage] = useState<'both' | 'english' | 'urdu'>('both');
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [questions, setQuestions] = useState<GeneratedQuestion[]>([]);

  const handleGenerate = async () => {
    setLoading(true);
    try {
      const results = await generateAiQuiz({
        category,
        count: questionCount,
        difficulty,
        language,
      });
      setQuestions(results);
    } catch {
      Alert.alert('Error', 'Could not generate quiz. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateQuestionText = (index: number, newText: string) => {
    setQuestions((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], question: newText };
      return updated;
    });
  };

  const handleUpdateOption = (qIdx: number, oIdx: number, newOptionText: string) => {
    setQuestions((prev) => {
      const updated = [...prev];
      const oldOpt = updated[qIdx].options[oIdx];
      const nextOpts = [...updated[qIdx].options];
      nextOpts[oIdx] = newOptionText;

      let nextCorrect = updated[qIdx].correct_answer;
      if (nextCorrect === oldOpt) {
        nextCorrect = newOptionText;
      }

      updated[qIdx] = {
        ...updated[qIdx],
        options: nextOpts,
        correct_answer: nextCorrect,
      };
      return updated;
    });
  };

  const handleSelectCorrectAnswer = (qIdx: number, selectedOpt: string) => {
    setQuestions((prev) => {
      const updated = [...prev];
      updated[qIdx] = { ...updated[qIdx], correct_answer: selectedOpt };
      return updated;
    });
  };

  const handleDeleteQuestion = (index: number) => {
    setQuestions((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handlePublish = async () => {
    if (questions.length === 0) return;

    setPublishing(true);
    try {
      const result = await publishGeneratedQuiz(questions, targetOrgId);
      await clearQuizCounts(targetOrgId).catch(() => {});
      Alert.alert(
        'Published to Firestore! ✨',
        `MashaAllah! ${result.count} questions have been saved to Firestore under "${category}" and are now live for all students in the Quiz section.`,
        [
          {
            text: 'Go to Quiz Tab',
            onPress: () => goBackOrReplace(router, '/(tabs)/quiz'),
          },
        ]
      );
    } catch (err: any) {
      Alert.alert('Publish Error', err?.message || 'Failed to publish quiz to Firestore.');
    } finally {
      setPublishing(false);
    }
  };

  const handleCopyExamPaper = async () => {
    if (questions.length === 0) return;
    const text = formatQuizAsPrintableExam(questions, category);
    await Clipboard.setStringAsync(text);
    showToast({
      type: 'success',
      message: 'Exam paper with answer key copied to clipboard.',
    });
  };

  if (!allowed && profile) {
    return (
      <View style={[styles.container, { paddingTop: insets.top, justifyContent: 'center', alignItems: 'center', paddingHorizontal: SPACING.xl }]}>
        <Ionicons name="lock-closed-outline" size={48} color={COLORS.error} />
        <Text style={{ fontSize: 18, fontWeight: '700', color: COLORS.text, marginTop: SPACING.md }}>Unauthorized Access</Text>
        <Text style={{ fontSize: 14, color: COLORS.textSecondary, textAlign: 'center', marginTop: SPACING.xs }}>
          You do not have permission to access the AI Quiz Maker.
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back to quizzes"
          style={{ marginTop: SPACING.lg, paddingVertical: 10, paddingHorizontal: 20, backgroundColor: COLORS.primary, borderRadius: RADIUS.md }}
          onPress={() => goBackOrReplace(router, '/(tabs)/quiz')}
        >
          <Text style={{ color: '#FFF', fontWeight: '600' }}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Top Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.headerBtn}
          onPress={() => goBackOrReplace(router, '/(tabs)/quiz')}
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitleMain}>AI Auto-Quiz & Exam Maker</Text>
          <Text style={styles.headerSubtitle}>AI Assessment & Exam Generator</Text>
        </View>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Step 1: Configuration Card */}
        <View style={styles.configCard}>
          <View style={styles.stepHeaderRow}>
            <View style={styles.stepNumCircle}>
              <Text style={styles.stepNumText}>1</Text>
            </View>
            <Text style={styles.sectionHeading}>Configure Quiz Topic & Preferences</Text>
          </View>

          {/* Language Selection */}
          <Text style={styles.fieldLabel}>Question Language:</Text>
          <View style={styles.countRow}>
            {[
              { id: 'both', label: 'Bilingual (Eng + Urdu)' },
              { id: 'english', label: 'English Only' },
              { id: 'urdu', label: 'Urdu Only' },
            ].map((lang) => {
              const isSelected = language === lang.id;
              return (
                <TouchableOpacity
                  key={lang.id}
                  accessibilityRole="radio"
                  accessibilityLabel={`Question language ${lang.label}`}
                  accessibilityState={{ selected: isSelected }}
                  style={[styles.countChip, isSelected && styles.countChipSelected]}
                  onPress={() => setLanguage(lang.id as any)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.countChipText, isSelected && styles.countChipTextSelected]}>
                    {lang.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Category Dropdown/Chips */}
          <Text style={styles.fieldLabel}>Select Islamic Subject / Fiqh Topic:</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryChipsRow}>
            {QUIZ_CATEGORIES.map((cat) => {
              const isSelected = category === cat;
              return (
                <TouchableOpacity
                  key={cat}
                  accessibilityRole="radio"
                  accessibilityLabel={`Quiz topic ${cat}`}
                  accessibilityState={{ selected: isSelected }}
                  style={[styles.chip, isSelected && styles.chipSelected]}
                  onPress={() => setCategory(cat)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.chipText, isSelected && styles.chipTextSelected]}>{cat}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Question Count */}
          <Text style={styles.fieldLabel}>Number of Questions:</Text>
          <View style={styles.countRow}>
            {[5, 10, 15, 20].map((num) => {
              const isSelected = questionCount === num;
              return (
                <TouchableOpacity
                  key={num}
                  accessibilityRole="radio"
                  accessibilityLabel={`${num} questions`}
                  accessibilityState={{ selected: isSelected }}
                  style={[styles.countChip, isSelected && styles.countChipSelected]}
                  onPress={() => setQuestionCount(num)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.countChipText, isSelected && styles.countChipTextSelected]}>
                    {num} Questions
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Difficulty */}
          <Text style={styles.fieldLabel}>Difficulty Level:</Text>
          <View style={styles.countRow}>
            {[
              { id: 'easy', label: 'Basic' },
              { id: 'medium', label: 'Medium' },
              { id: 'hard', label: 'Advanced' },
            ].map((diff) => {
              const isSelected = difficulty === diff.id;
              return (
                <TouchableOpacity
                  key={diff.id}
                  accessibilityRole="radio"
                  accessibilityLabel={`Difficulty ${diff.label}`}
                  accessibilityState={{ selected: isSelected }}
                  style={[styles.countChip, isSelected && styles.countChipSelected]}
                  onPress={() => setDifficulty(diff.id as any)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.countChipText, isSelected && styles.countChipTextSelected]}>
                    {diff.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Generate Button */}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Generate questions with AI"
            accessibilityState={{ disabled: loading, busy: loading }}
            style={[styles.generateBtn, loading && { opacity: 0.7 }]}
            onPress={handleGenerate}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator size="small" color="#032F28" />
            ) : (
              <>
                <Ionicons name="sparkles" size={18} color="#032F28" />
                <Text style={styles.generateBtnText}>Generate Questions with AI</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* Step 2: Generated Questions Review */}
        {questions.length > 0 && (
          <View style={styles.reviewSection}>
            <View style={styles.reviewHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.reviewTitle}>2. Review & Edit Questions ({questions.length}):</Text>
                <Text style={styles.reviewSubtitle}>Tap the correct option circle to set answer key</Text>
              </View>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Copy exam paper to clipboard"
                style={styles.copyPaperBtn}
                onPress={handleCopyExamPaper}
                activeOpacity={0.8}
              >
                <Ionicons name="copy-outline" size={14} color="#075B49" />
                <Text style={styles.copyPaperBtnText}>Copy Exam Paper</Text>
              </TouchableOpacity>
            </View>

            {questions.map((q, qIdx) => (
              <View key={q.id} style={styles.questionCard}>
                <View style={styles.questionCardHeader}>
                  <Text style={styles.questionIndexBadge}>Question {qIdx + 1}</Text>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Delete question ${qIdx + 1}`}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    onPress={() => handleDeleteQuestion(qIdx)}
                    style={styles.deleteBtn}
                  >
                    <Ionicons name="trash-outline" size={16} color="#DC2626" />
                  </TouchableOpacity>
                </View>

                {/* Question Input */}
                <TextInput
                  style={styles.questionInput}
                  value={q.question}
                  onChangeText={(txt) => handleUpdateQuestionText(qIdx, txt)}
                  multiline
                  placeholder="Enter Question..."
                />

                {/* Options List */}
                <Text style={styles.optionsLabel}>Answer Options (Select the correct option):</Text>
                {q.options.map((opt, oIdx) => {
                  const isCorrect = q.correct_answer === opt;
                  return (
                    <View key={oIdx} style={[styles.optionRow, isCorrect && styles.optionRowCorrect]}>
                      <TouchableOpacity
                        accessibilityRole="radio"
                        accessibilityLabel={`Mark option ${oIdx + 1} as correct answer for question ${qIdx + 1}`}
                        accessibilityState={{ selected: isCorrect }}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        style={[styles.radioDot, isCorrect && styles.radioDotCorrect]}
                        onPress={() => handleSelectCorrectAnswer(qIdx, opt)}
                      >
                        {isCorrect && <Ionicons name="checkmark" size={12} color="#FFFFFF" />}
                      </TouchableOpacity>
                      <TextInput
                        style={[styles.optionInput, isCorrect && styles.optionInputCorrect]}
                        value={opt}
                        onChangeText={(txt) => handleUpdateOption(qIdx, oIdx, txt)}
                      />
                    </View>
                  );
                })}

                {/* Explanation */}
                {q.explanation ? (
                  <View style={styles.explanationBox}>
                    <Ionicons name="bulb-outline" size={14} color="#92400E" />
                    <Text style={styles.explanationText}>{q.explanation}</Text>
                  </View>
                ) : null}
              </View>
            ))}

            {/* Step 3: Publish CTA */}
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Save generated quiz to Firestore and publish live"
              accessibilityState={{ disabled: publishing, busy: publishing }}
              style={[styles.publishBtn, publishing && { opacity: 0.7 }]}
              onPress={handlePublish}
              disabled={publishing}
              activeOpacity={0.88}
            >
              {publishing ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="cloud-upload" size={20} color="#FFFFFF" />
                  <Text style={styles.publishBtnText}>Save to Firestore & Publish Live</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#032F28',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  headerBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleWrap: {
    alignItems: 'center',
  },
  headerTitleMain: {
    fontSize: 15,
    color: '#FFFFFF',
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  headerSubtitle: {
    fontSize: 11,
    color: '#C6A15B',
    fontWeight: '600',
    marginTop: 1,
  },
  scrollContent: {
    padding: SPACING.md,
    gap: 14,
    paddingBottom: 40,
  },
  configCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    gap: 10,
    ...SHADOWS.card,
  },
  stepHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 4,
  },
  stepNumCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#032F28',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  sectionHeading: {
    fontSize: 14,
    fontWeight: '800',
    color: '#17332C',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginTop: 4,
  },
  categoryChipsRow: {
    gap: 8,
    paddingVertical: 4,
  },
  chip: {
    backgroundColor: '#F0ECE1',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: '#E7E4DA',
  },
  chipSelected: {
    backgroundColor: '#075B49',
    borderColor: '#075B49',
  },
  chipText: {
    fontSize: 11,
    color: '#334155',
    fontWeight: '600',
  },
  chipTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  countRow: {
    flexDirection: 'row',
    gap: 8,
  },
  countChip: {
    flex: 1,
    backgroundColor: '#F7F5EF',
    borderWidth: 1.5,
    borderColor: '#E7E4DA',
    borderRadius: RADIUS.md,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countChipSelected: {
    backgroundColor: '#ECFDF5',
    borderColor: '#059669',
  },
  countChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#71817B',
  },
  countChipTextSelected: {
    color: '#075B49',
    fontWeight: '800',
  },
  generateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#C6A15B',
    paddingVertical: 12,
    borderRadius: RADIUS.lg,
    marginTop: 8,
    ...SHADOWS.card,
  },
  generateBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#032F28',
  },
  reviewSection: {
    gap: 12,
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  reviewTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  reviewSubtitle: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.7)',
    marginTop: 2,
  },
  copyPaperBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  copyPaperBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#075B49',
  },
  questionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: 8,
    ...SHADOWS.card,
  },
  questionCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  questionIndexBadge: {
    fontSize: 12,
    fontWeight: '800',
    color: '#075B49',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
  },
  deleteBtn: {
    padding: 4,
  },
  questionInput: {
    fontSize: 14,
    fontWeight: '600',
    color: '#17332C',
    borderWidth: 1,
    borderColor: '#E7E4DA',
    borderRadius: RADIUS.md,
    padding: 8,
    minHeight: 48,
    backgroundColor: '#F7F5EF',
  },
  optionsLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#71817B',
    marginTop: 4,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F7F5EF',
    borderRadius: RADIUS.md,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: '#E7E4DA',
  },
  optionRowCorrect: {
    backgroundColor: '#F0FDF4',
    borderColor: '#86EFAC',
  },
  radioDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDotCorrect: {
    backgroundColor: '#059669',
    borderColor: '#059669',
  },
  optionInput: {
    flex: 1,
    fontSize: 13,
    color: '#334155',
    paddingVertical: 4,
  },
  optionInputCorrect: {
    fontWeight: '700',
    color: '#075B49',
  },
  explanationBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: '#FEF3C7',
    padding: 8,
    borderRadius: RADIUS.md,
    marginTop: 4,
  },
  explanationText: {
    flex: 1,
    fontSize: 11,
    color: '#92400E',
    lineHeight: 15,
  },
  publishBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#059669',
    paddingVertical: 14,
    borderRadius: RADIUS.lg,
    marginTop: 8,
    ...SHADOWS.card,
  },
  publishBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
