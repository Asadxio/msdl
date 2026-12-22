import React, { useCallback, useEffect, useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  FlatList,
  StatusBar,
  Modal,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { androidStatusBarBg } from '@/lib/statusBar';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  addDoc,
  collection,
  getDocs,
  doc,
  updateDoc,
  deleteDoc,
  writeBatch,
  query,
  where,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { COLORS, RADIUS, SPACING, SHADOWS } from '@/constants/theme';
import { ScreenRefreshControl } from '@/components/ui';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { QUIZ_CATEGORIES } from '@/constants/quizCategories';
import { useAuth } from '@/context/AuthContext';
import { hasPermission } from '@/lib/rbac';
import { goBackOrReplace } from '@/lib/navigation';
import { useToast } from '@/components/ui/ToastProvider';
import { clearQuizCounts } from '@/lib/lmsHardening';
import { useActiveOrganization } from '@/lib/tenantContext';

interface QuizDoc {
  id: string;
  question: string;
  options: string[];
  correct_answer: string;
  category: string;
  explanation?: string;
  difficulty?: string;
  organization_id?: string;
}

export default function AdminManageQuizzesScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast } = useToast();
  const { profile } = useAuth();
  const { activeOrg, activeOrgId: ctxOrgId } = useActiveOrganization();
  const activeOrgId = (ctxOrgId || activeOrg?.id || profile?.organization_id || 'mslb-main').trim();
  const allowed = hasPermission(profile, 'admin.academics.manage') || profile?.role === 'super_admin' || profile?.role === 'admin';

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [questions, setQuestions] = useState<QuizDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  
  // Create / Edit Modal State
  const [editingQuestion, setEditingQuestion] = useState<QuizDoc | null>(null);
  const [isCreatingQuestion, setIsCreatingQuestion] = useState(false);
  const [editQText, setEditQText] = useState('');
  const [editOptions, setEditOptions] = useState<string[]>(['', '', '', '']);
  const [editCorrect, setEditCorrect] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editExplanation, setEditExplanation] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const fetchQuestions = useCallback(async (isInitial = true) => {
    if (isInitial) {
      setLoading(true);
    }
    try {
      const q = collection(db, 'quizzes');
      let snap;
      if (activeOrgId !== 'mslb-main') {
        const qRef = selectedCategory && selectedCategory !== 'all'
          ? query(q, where('organization_id', '==', activeOrgId), where('category', '==', selectedCategory))
          : query(q, where('organization_id', '==', activeOrgId));
        snap = await getDocs(qRef);
      } else {
        const qRef = selectedCategory && selectedCategory !== 'all'
          ? query(q, where('category', '==', selectedCategory))
          : q;
        snap = await getDocs(qRef);
      }

      const list: QuizDoc[] = [];
      snap.forEach((d) => {
        const data = d.data();
        const docOrg = data.organization_id;
        // For mslb-main, exclude docs explicitly owned by other tenants
        if (activeOrgId === 'mslb-main' && docOrg && docOrg !== 'mslb-main') {
          return;
        }
        list.push({
          id: d.id,
          question: data.question || '',
          options: Array.isArray(data.options) ? data.options : [],
          correct_answer: data.correct_answer || data.correctAnswer || '',
          category: data.category || 'General',
          explanation: data.explanation || '',
          difficulty: data.difficulty || 'easy',
          organization_id: data.organization_id || 'mslb-main',
        });
      });
      setQuestions(list);
    } catch (err) {
      console.warn('Failed to load questions:', err);
      if (isInitial) {
        Alert.alert('Error', 'Could not load questions from Firestore.');
      }
      throw err;
    } finally {
      if (isInitial) {
        setLoading(false);
      }
    }
  }, [selectedCategory, activeOrgId]);

  const { refreshing, onRefresh } = usePullToRefresh(useCallback(() => fetchQuestions(false), [fetchQuestions]));

  useEffect(() => {
    fetchQuestions();
  }, [fetchQuestions]);

  const filteredQuestions = useMemo(() => {
    if (!search.trim()) return questions;
    const s = search.toLowerCase();
    return questions.filter(
      (q) =>
        q.question.toLowerCase().includes(s) ||
        q.category.toLowerCase().includes(s) ||
        q.options.some((opt) => opt.toLowerCase().includes(s))
    );
  }, [questions, search]);

  const handleDelete = (item: QuizDoc) => {
    Alert.alert(
      'Delete Question',
      `Are you sure you want to permanently delete this question from "${item.category}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Forever',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteDoc(doc(db, 'quizzes', item.id));
              await clearQuizCounts(activeOrgId).catch(() => {});
              setQuestions((prev) => prev.filter((q) => q.id !== item.id));
              showToast({ type: 'success', message: 'Question deleted.' });
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Failed to delete question.');
            }
          },
        },
      ]
    );
  };

  const handleBulkDeleteCategory = () => {
    if (selectedCategory === 'all') {
      Alert.alert('Select Category', 'Please select a specific category from the filter chips above to bulk delete.');
      return;
    }

    Alert.alert(
      'Bulk Delete All Questions',
      `WARNING: This will permanently delete all ${questions.length} questions under "${selectedCategory}". This cannot be undone!`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete All Questions',
          style: 'destructive',
          onPress: async () => {
            try {
              setLoading(true);
              const CHUNK = 450;
              for (let i = 0; i < questions.length; i += CHUNK) {
                const batch = writeBatch(db);
                questions.slice(i, i + CHUNK).forEach((q) => {
                  batch.delete(doc(db, 'quizzes', q.id));
                });
                await batch.commit();
              }
              await clearQuizCounts(activeOrgId).catch(() => {});
              setQuestions([]);
              showToast({ type: 'success', message: `Deleted all questions under "${selectedCategory}".` });
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Failed to delete all questions.');
            } finally {
              setLoading(false);
            }
          },
        },
      ]
    );
  };

  const openCreateModal = () => {
    setEditingQuestion(null);
    setEditQText('');
    setEditOptions(['', '', '', '']);
    setEditCorrect('');
    setEditCategory(selectedCategory !== 'all' ? selectedCategory : (QUIZ_CATEGORIES[0] || 'Wudu'));
    setEditExplanation('');
    setIsCreatingQuestion(true);
  };

  const openEditModal = (item: QuizDoc) => {
    setIsCreatingQuestion(false);
    setEditingQuestion(item);
    setEditQText(item.question);
    setEditOptions(item.options.length === 4 ? [...item.options] : [...item.options, '', '', '', ''].slice(0, 4));
    setEditCorrect(item.correct_answer);
    setEditCategory(item.category);
    setEditExplanation(item.explanation || '');
  };

  const closeQuestionModal = () => {
    setEditingQuestion(null);
    setIsCreatingQuestion(false);
  };

  const saveEditModal = async () => {
    if (!editingQuestion && !isCreatingQuestion) return;
    if (!editQText.trim()) {
      Alert.alert('Validation Error', 'Question cannot be empty.');
      return;
    }
    const cleanOpts = editOptions.map((o) => o.trim()).filter((o) => o.length > 0);
    if (cleanOpts.length < 2) {
      Alert.alert('Validation Error', 'At least 2 options are required.');
      return;
    }
    if (!editCorrect.trim() || !cleanOpts.includes(editCorrect.trim())) {
      Alert.alert('Validation Error', 'Correct answer must exactly match one of the active options.');
      return;
    }

    const cleanCategory = editCategory.trim() || 'General';

    setSavingEdit(true);
    try {
      if (isCreatingQuestion) {
        const ref = await addDoc(collection(db, 'quizzes'), {
          question: editQText.trim(),
          options: cleanOpts,
          correct_answer: editCorrect.trim(),
          category: cleanCategory,
          organization_id: activeOrgId,
          explanation: editExplanation.trim(),
          difficulty: 'easy',
          source: 'manual_admin',
          created_by: profile?.email || profile?.name || 'admin',
          created_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        });
        await clearQuizCounts(activeOrgId).catch(() => {});
        setQuestions((prev) => [
          {
            id: ref.id,
            question: editQText.trim(),
            options: cleanOpts,
            correct_answer: editCorrect.trim(),
            category: cleanCategory,
            explanation: editExplanation.trim(),
            difficulty: 'easy',
            organization_id: activeOrgId,
          },
          ...prev,
        ]);
        closeQuestionModal();
        showToast({ type: 'success', message: 'New question published to quiz bank.' });
      } else if (editingQuestion) {
        await updateDoc(doc(db, 'quizzes', editingQuestion.id), {
          question: editQText.trim(),
          options: cleanOpts,
          correct_answer: editCorrect.trim(),
          category: cleanCategory,
          organization_id: activeOrgId,
          explanation: editExplanation.trim(),
          updated_at: serverTimestamp(),
        });
        await clearQuizCounts(activeOrgId).catch(() => {});
        setQuestions((prev) =>
          prev.map((q) =>
            q.id === editingQuestion.id
              ? {
                  ...q,
                  question: editQText.trim(),
                  options: cleanOpts,
                  correct_answer: editCorrect.trim(),
                  category: cleanCategory,
                  explanation: editExplanation.trim(),
                }
              : q
          )
        );
        closeQuestionModal();
        showToast({ type: 'success', message: 'Question updated.' });
      }
    } catch (err: any) {
      Alert.alert(isCreatingQuestion ? 'Add Error' : 'Update Error', err?.message || 'Failed to save question.');
    } finally {
      setSavingEdit(false);
    }
  };

  const renderQuestion = ({ item, index }: { item: QuizDoc; index: number }) => (
    <View style={styles.questionCard} testID={`admin-quiz-item-${item.id}`}>
      <View style={styles.qHeaderRow}>
        <View style={styles.badgeRow}>
          <Text style={styles.numBadge}>#{index + 1}</Text>
          <View style={styles.categoryBadge}>
            <Text style={styles.categoryBadgeText}>{item.category}</Text>
          </View>
        </View>
        <View style={styles.actionBtnsRow}>
          <TouchableOpacity
            style={styles.editBtn}
            onPress={() => openEditModal(item)}
            accessibilityLabel="Edit question"
          >
            <Ionicons name="pencil" size={15} color="#075B49" />
            <Text style={styles.editBtnText}>Edit</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.delBtn}
            onPress={() => handleDelete(item)}
            accessibilityLabel="Delete question"
          >
            <Ionicons name="trash" size={15} color="#DC2626" />
            <Text style={styles.delBtnText}>Delete</Text>
          </TouchableOpacity>
        </View>
      </View>

      <Text style={styles.questionText}>{item.question}</Text>

      {/* Options List */}
      <View style={styles.optionsContainer}>
        {item.options.map((opt, oIdx) => {
          const isCorrect = opt === item.correct_answer;
          return (
            <View key={oIdx} style={[styles.optRow, isCorrect && styles.optRowCorrect]}>
              <Ionicons
                name={isCorrect ? 'checkmark-circle' : 'ellipse-outline'}
                size={14}
                color={isCorrect ? '#059669' : '#94A3B8'}
              />
              <Text style={[styles.optText, isCorrect && styles.optTextCorrect]}>
                {opt} {isCorrect ? '(Correct Answer)' : ''}
              </Text>
            </View>
          );
        })}
      </View>

      {item.explanation ? (
        <View style={styles.explBox}>
          <Ionicons name="bulb-outline" size={13} color="#92400E" />
          <Text style={styles.explText}>{item.explanation}</Text>
        </View>
      ) : null}
    </View>
  );

  if (!allowed && profile) {
    return (
      <View style={[styles.container, { paddingTop: insets.top, justifyContent: 'center', alignItems: 'center', paddingHorizontal: SPACING.xl }]}>
        <Ionicons name="lock-closed-outline" size={48} color={COLORS.error} />
        <Text style={{ fontSize: 18, fontWeight: '700', color: COLORS.textMain, marginTop: SPACING.md }}>Unauthorized Access</Text>
        <Text style={{ fontSize: 14, color: COLORS.textMuted, textAlign: 'center', marginTop: SPACING.xs }}>
          You do not have permission to manage quizzes.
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
      <StatusBar barStyle="dark-content" backgroundColor={androidStatusBarBg('#FFFFFF')} />

      {/* Top Navigation Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => goBackOrReplace(router, '/(tabs)/quiz')}
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={22} color={COLORS.textMain} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.topBarTitle}>Manage Quiz Question Bank</Text>
          <Text style={styles.topBarSubtitle}>
            {filteredQuestions.length} Questions Loaded from Firestore
          </Text>
        </View>
        <TouchableOpacity
          style={styles.addManualBtn}
          onPress={openCreateModal}
          accessibilityLabel="Add question manually"
        >
          <Ionicons name="add" size={18} color="#FFFFFF" />
          <Text style={styles.addManualBtnText}>Add</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.aiMakerBtn}
          onPress={() => router.push('/admin/ai-quiz-maker' as any)}
          accessibilityLabel="AI Quiz Maker"
        >
          <Ionicons name="sparkles" size={16} color="#032F28" />
        </TouchableOpacity>
      </View>

      {/* Institution Context Banner */}
      <View style={styles.institutionBanner}>
        <View style={styles.institutionIconCircle}>
          <Ionicons name="school" size={18} color="#075B49" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.institutionName} numberOfLines={1}>
            {activeOrg?.name || (activeOrgId === 'mslb-main' ? 'Madrasatu-s-Salikat Lil Banat' : 'Suffah Madrasa')}
          </Text>
          <Text style={styles.institutionSub}>
            Quizzes & Assessments Scoped to this Madrasa
          </Text>
        </View>
        <View style={styles.institutionBadge}>
          <Text style={styles.institutionBadgeText}>Active Madrasa</Text>
        </View>
      </View>

      {/* Search Input */}
      <View style={styles.searchWrapper}>
        <Ionicons name="search" size={18} color="#71817B" />
        <TextInput
          style={styles.searchInput}
          placeholder="Search questions by text or options..."
          placeholderTextColor="#94A3B8"
          value={search}
          onChangeText={setSearch}
        />
        {search.length > 0 && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Clear question search"
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            onPress={() => setSearch('')}
          >
            <Ionicons name="close-circle" size={16} color="#94A3B8" />
          </TouchableOpacity>
        )}
      </View>

      {/* Category Filter Chips */}
      <View style={styles.chipsSection}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsScroll}>
          <TouchableOpacity
            accessibilityRole="tab"
            accessibilityLabel="Filter by all categories"
            accessibilityState={{ selected: selectedCategory === 'all' }}
            style={[styles.chip, selectedCategory === 'all' && styles.chipActive]}
            onPress={() => setSelectedCategory('all')}
          >
            <Text style={[styles.chipText, selectedCategory === 'all' && styles.chipTextActive]}>
              All Categories
            </Text>
          </TouchableOpacity>
          {(activeOrgId === 'mslb-main'
            ? Array.from(new Set([...QUIZ_CATEGORIES, ...questions.map((q) => q.category).filter(Boolean)]))
            : Array.from(new Set(questions.map((q) => q.category).filter(Boolean))).sort()
          ).map((cat) => (
            <TouchableOpacity
              key={cat}
              accessibilityRole="tab"
              accessibilityLabel={`Filter by category ${cat}`}
              accessibilityState={{ selected: selectedCategory === cat }}
              style={[styles.chip, selectedCategory === cat && styles.chipActive]}
              onPress={() => setSelectedCategory(cat)}
            >
              <Text style={[styles.chipText, selectedCategory === cat && styles.chipTextActive]}>
                {cat}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Bulk Delete Bar (When specific category is chosen) */}
      {selectedCategory !== 'all' && questions.length > 0 && (
        <View style={styles.bulkActionBar}>
          <Text style={styles.bulkActionText}>
            Category: <Text style={{ fontWeight: '800' }}>{selectedCategory}</Text> ({questions.length} Qs)
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Delete all questions in ${selectedCategory}`}
            style={styles.bulkDeleteBtn}
            onPress={handleBulkDeleteCategory}
          >
            <Ionicons name="trash-bin-outline" size={14} color="#DC2626" />
            <Text style={styles.bulkDeleteBtnText}>Delete All in {selectedCategory}</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Question List */}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#032F28" />
          <Text style={styles.loadingText}>Fetching Questions from Firestore...</Text>
        </View>
      ) : filteredQuestions.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="document-text-outline" size={56} color="#E7E4DA" />
          <Text style={styles.emptyTitle}>No Questions Found</Text>
          <Text style={styles.emptySubtitle}>
            {selectedCategory === 'all'
              ? 'No quiz questions exist in Firestore. Use AI Auto-Quiz Maker to generate them in seconds!'
              : `No questions found under "${selectedCategory}".`}
          </Text>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Add question manually"
              style={[styles.createNowBtn, { backgroundColor: '#075B49' }]}
              onPress={openCreateModal}
            >
              <Ionicons name="add-circle-outline" size={16} color="#FFFFFF" />
              <Text style={[styles.createNowBtnText, { color: '#FFFFFF' }]}>Add Question Manually</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Generate quiz questions with AI"
              style={styles.createNowBtn}
              onPress={() => router.push('/admin/ai-quiz-maker' as any)}
            >
              <Ionicons name="sparkles" size={16} color="#032F28" />
              <Text style={styles.createNowBtnText}>Generate with AI</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <FlatList
          data={filteredQuestions}
          keyExtractor={(item) => item.id}
          renderItem={renderQuestion}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={<ScreenRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        />
      )}

      {/* Create / Edit Question Modal */}
      <Modal visible={Boolean(editingQuestion) || isCreatingQuestion} animationType="slide" transparent={true} onRequestClose={closeQuestionModal}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: '90%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{isCreatingQuestion ? 'Add New Question' : 'Edit Question'}</Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Close question editor"
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                onPress={closeQuestionModal}
              >
                <Ionicons name="close" size={22} color="#17332C" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 20 }}>
              <Text style={styles.modalLabel}>Question Text:</Text>
              <TextInput
                style={styles.modalInputArea}
                value={editQText}
                onChangeText={setEditQText}
                placeholder="Write question in English / Urdu..."
                multiline
              />

              <Text style={styles.modalLabel}>Category / Masala:</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 4 }}>
                {QUIZ_CATEGORIES.map((cat) => {
                  const sel = editCategory.trim().toLowerCase() === cat.toLowerCase();
                  return (
                    <TouchableOpacity
                      key={cat}
                      accessibilityRole="radio"
                      accessibilityLabel={`Category ${cat}`}
                      accessibilityState={{ selected: sel }}
                      style={[styles.chip, sel && styles.chipActive]}
                      onPress={() => setEditCategory(cat)}
                    >
                      <Text style={[styles.chipText, sel && styles.chipTextActive]}>{cat}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              <TextInput
                style={styles.modalInput}
                value={editCategory}
                onChangeText={setEditCategory}
                placeholder="Category (e.g. Wudu, Namaz, Aqaid)"
              />

              <Text style={styles.modalLabel}>Answer Options (Tap radio to mark as Correct):</Text>
              {editOptions.map((opt, idx) => {
                const isSelected = editCorrect === opt && opt.length > 0;
                return (
                  <View key={idx} style={[styles.modalOptRow, isSelected && styles.modalOptRowSelected]}>
                    <TouchableOpacity
                      accessibilityRole="radio"
                      accessibilityLabel={`Mark option ${idx + 1} as correct answer`}
                      accessibilityState={{ selected: isSelected }}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      style={[styles.modalRadio, isSelected && styles.modalRadioSelected]}
                      onPress={() => setEditCorrect(opt)}
                    >
                      {isSelected && <Ionicons name="checkmark" size={12} color="#FFFFFF" />}
                    </TouchableOpacity>
                    <TextInput
                      style={styles.modalOptInput}
                      value={opt}
                      onChangeText={(txt) => {
                        const next = [...editOptions];
                        const old = next[idx];
                        next[idx] = txt;
                        setEditOptions(next);
                        if (editCorrect === old) setEditCorrect(txt);
                      }}
                      placeholder={`Option ${idx + 1}`}
                    />
                  </View>
                );
              })}

              <Text style={styles.modalLabel}>Explanation / Tafseeli Daleel:</Text>
              <TextInput
                style={styles.modalInputArea}
                value={editExplanation}
                onChangeText={setEditExplanation}
                multiline
                placeholder="Explanation reference from Quran/Hadith/Fiqh..."
              />

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={isCreatingQuestion ? 'Publish question' : 'Save question changes'}
                accessibilityState={{ disabled: savingEdit, busy: savingEdit }}
                style={[styles.saveModalBtn, savingEdit && { opacity: 0.7 }]}
                onPress={saveEditModal}
                disabled={savingEdit}
              >
                {savingEdit ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveModalBtnText}>
                    {isCreatingQuestion ? 'Publish Question' : 'Save Changes to Firestore'}
                  </Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F5EF',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E7E4DA',
    gap: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.full,
    backgroundColor: '#F0ECE1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#17332C',
  },
  topBarSubtitle: {
    fontSize: 11,
    color: '#71817B',
    marginTop: 1,
  },
  addManualBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#075B49',
  },
  addManualBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  aiMakerBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  searchWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    marginHorizontal: SPACING.md,
    marginTop: SPACING.sm,
    paddingHorizontal: 12,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: '#E7E4DA',
    height: 42,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#17332C',
    fontWeight: '500',
  },
  chipsSection: {
    paddingVertical: 8,
    backgroundColor: '#F7F5EF',
  },
  chipsScroll: {
    paddingHorizontal: SPACING.md,
    gap: 6,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E7E4DA',
  },
  chipActive: {
    backgroundColor: '#032F28',
    borderColor: '#032F28',
  },
  chipText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#71817B',
  },
  chipTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  bulkActionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    backgroundColor: '#FEF2F2',
    borderBottomWidth: 1,
    borderBottomColor: '#FEE2E2',
  },
  bulkActionText: {
    fontSize: 12,
    color: '#991B1B',
  },
  bulkDeleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  bulkDeleteBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#DC2626',
  },
  listContent: {
    padding: SPACING.md,
    gap: 12,
    paddingBottom: 40,
  },
  questionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: '#E7E4DA',
    gap: 8,
    ...SHADOWS.card,
  },
  qHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  numBadge: {
    fontSize: 11,
    fontWeight: '800',
    color: '#032F28',
    backgroundColor: '#F0ECE1',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
  },
  categoryBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  categoryBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#059669',
  },
  actionBtnsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.md,
  },
  editBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#075B49',
  },
  delBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.md,
  },
  delBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#DC2626',
  },
  questionText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#17332C',
    lineHeight: 20,
  },
  optionsContainer: {
    gap: 4,
    marginTop: 2,
  },
  optRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 3,
    paddingHorizontal: 6,
    borderRadius: RADIUS.sm,
  },
  optRowCorrect: {
    backgroundColor: '#F0FDF4',
  },
  optText: {
    fontSize: 12,
    color: '#71817B',
  },
  optTextCorrect: {
    fontWeight: '700',
    color: '#059669',
  },
  explBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
    backgroundColor: '#FEF3C7',
    padding: 6,
    borderRadius: RADIUS.sm,
    marginTop: 4,
  },
  explText: {
    flex: 1,
    fontSize: 11,
    color: '#92400E',
    lineHeight: 15,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  loadingText: {
    marginTop: 10,
    fontSize: 12,
    color: '#71817B',
    fontWeight: '500',
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
    marginTop: 40,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#17332C',
    marginTop: 12,
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 12.5,
    color: '#71817B',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  createNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#C6A15B',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADIUS.full,
  },
  createNowBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#032F28',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.lg,
    gap: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E7E4DA',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#17332C',
  },
  modalLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginTop: 6,
  },
  modalInput: {
    backgroundColor: '#F7F5EF',
    borderWidth: 1,
    borderColor: '#E7E4DA',
    borderRadius: RADIUS.md,
    padding: 8,
    fontSize: 13,
    color: '#17332C',
  },
  modalInputArea: {
    backgroundColor: '#F7F5EF',
    borderWidth: 1,
    borderColor: '#E7E4DA',
    borderRadius: RADIUS.md,
    padding: 8,
    fontSize: 13,
    color: '#17332C',
    minHeight: 56,
  },
  modalOptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F7F5EF',
    borderWidth: 1,
    borderColor: '#E7E4DA',
    borderRadius: RADIUS.md,
    paddingHorizontal: 8,
  },
  modalOptRowSelected: {
    backgroundColor: '#F0FDF4',
    borderColor: '#86EFAC',
  },
  modalRadio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalRadioSelected: {
    backgroundColor: '#059669',
    borderColor: '#059669',
  },
  modalOptInput: {
    flex: 1,
    fontSize: 13,
    color: '#17332C',
    paddingVertical: 6,
  },
  saveModalBtn: {
    backgroundColor: '#075B49',
    paddingVertical: 12,
    borderRadius: RADIUS.lg,
    alignItems: 'center',
    marginTop: 10,
  },
  saveModalBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  institutionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#DCFCE7',
    gap: 12,
  },
  institutionIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  institutionName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#075B49',
  },
  institutionSub: {
    fontSize: 11,
    color: '#075B49',
    marginTop: 1,
  },
  institutionBadge: {
    backgroundColor: '#075B49',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  institutionBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
    textTransform: 'uppercase',
  },
});
