import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RADIUS, SPACING } from '@/constants/theme';
import { useDesignTokens } from '@/theme/designSystem';
import { goBackOrReplace } from '@/lib/navigation';
import {
  HADEETHENC_LANGUAGES,
  HadeethEncCategory,
  HadeethEncDetail,
  HadeethEncLanguage,
  HadeethEncListItem,
  fetchHadeethEncByCategory,
  fetchHadeethEncCategories,
  fetchHadeethEncDetail,
  searchHadeethEnc,
} from '@/lib/hadeethEncService';

export default function HadeethEncScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useDesignTokens();

  const [language, setLanguage] = useState<HadeethEncLanguage>('ur');
  const [categories, setCategories] = useState<HadeethEncCategory[]>([]);
  const [selectedCatId, setSelectedCatId] = useState<string>('');
  const [items, setItems] = useState<HadeethEncListItem[]>([]);
  const [searchText, setSearchText] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [loadingCats, setLoadingCats] = useState(true);
  const [loadingItems, setLoadingItems] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [detailVisible, setDetailVisible] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<HadeethEncDetail | null>(null);

  const langMeta = HADEETHENC_LANGUAGES.find((l) => l.code === language) || HADEETHENC_LANGUAGES[0];

  const loadCategoriesAndFirst = useCallback(async (lang: HadeethEncLanguage) => {
    setLoadingCats(true);
    setError(null);
    setItems([]);
    try {
      const cats = await fetchHadeethEncCategories(lang);
      setCategories(cats);
      if (cats.length > 0) {
        const firstId = cats[0].id;
        setSelectedCatId(firstId);
        setLoadingItems(true);
        const listRes = await fetchHadeethEncByCategory(lang, firstId, 1, 20);
        setItems(listRes.items);
      }
    } catch (e: any) {
      setError(e?.message || 'Unable to load HadeethEnc right now.');
    } finally {
      setLoadingCats(false);
      setLoadingItems(false);
    }
  }, []);

  useEffect(() => {
    void loadCategoriesAndFirst(language);
  }, [language, loadCategoriesAndFirst]);

  const handleSelectCategory = async (catId: string) => {
    setSearchText('');
    setIsSearching(false);
    setSelectedCatId(catId);
    setLoadingItems(true);
    setError(null);
    try {
      const res = await fetchHadeethEncByCategory(language, catId, 1, 25);
      setItems(res.items);
    } catch (e: any) {
      setError(e?.message || 'Could not load Hadiths for this category.');
    } finally {
      setLoadingItems(false);
    }
  };

  const handleSearchSubmit = async () => {
    const q = searchText.trim();
    if (!q) {
      if (selectedCatId) void handleSelectCategory(selectedCatId);
      return;
    }
    setIsSearching(true);
    setLoadingItems(true);
    setError(null);
    try {
      const res = await searchHadeethEnc(language, q, 1, 25);
      setItems(res);
    } catch (e: any) {
      setError(e?.message || 'Search failed. Please try again.');
    } finally {
      setLoadingItems(false);
    }
  };

  const handleOpenDetail = async (itemId: string) => {
    setDetailVisible(true);
    setDetailLoading(true);
    setDetail(null);
    try {
      const d = await fetchHadeethEncDetail(language, itemId);
      setDetail(d);
    } catch {
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <View style={[styles.header, { backgroundColor: colors.primaryDeep }]}>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => goBackOrReplace(router, '/hadith')}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.headerAr}>موسوعة الحديث النبوي</Text>
          <Text style={styles.headerTitle}>HadeethEnc • Sharh &amp; Grade</Text>
        </View>
        <View style={{ width: 42 }} />
      </View>

      {/* Language selector */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.langRow}>
        {HADEETHENC_LANGUAGES.map((l) => {
          const active = l.code === language;
          return (
            <TouchableOpacity
              key={l.code}
              style={[
                styles.langChip,
                {
                  backgroundColor: active ? colors.primary : colors.surface,
                  borderColor: active ? colors.gold : colors.border,
                },
              ]}
              onPress={() => setLanguage(l.code)}
              accessibilityRole="button"
              accessibilityLabel={`Switch HadeethEnc language to ${l.label}`}
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.langText, { color: active ? '#FFFFFF' : colors.text }]}>{l.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Search & Grade Verification Input */}
      <View style={styles.searchWrap}>
        <View style={[styles.searchBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="shield-checkmark-outline" size={18} color={colors.gold} />
          <TextInput
            style={[styles.searchInput, { color: colors.text }]}
            placeholder="Search or verify Hadith keyword..."
            placeholderTextColor={colors.textMuted}
            value={searchText}
            onChangeText={setSearchText}
            onSubmitEditing={() => void handleSearchSubmit()}
            returnKeyType="search"
            accessibilityLabel="Search or verify Hadith"
          />
          <TouchableOpacity
            onPress={() => void handleSearchSubmit()}
            accessibilityRole="button"
            accessibilityLabel="Run Hadith verification search"
            style={[styles.searchGoBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={styles.searchGoText}>Search</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Categories */}
      {!loadingCats && categories.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
          {categories.map((cat) => {
            const active = !isSearching && selectedCatId === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                style={[
                  styles.catChip,
                  {
                    backgroundColor: active ? colors.goldBg : colors.surface,
                    borderColor: active ? colors.gold : colors.border,
                  },
                ]}
                onPress={() => void handleSelectCategory(cat.id)}
                accessibilityRole="button"
                accessibilityLabel={`Filter category ${cat.title}`}
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.catText, { color: active ? colors.goldText : colors.text }]} numberOfLines={1}>
                  {cat.title} ({cat.hadeethsCount})
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {error ? (
        <View style={styles.centerBox}>
          <Ionicons name="cloud-offline-outline" size={40} color={colors.error} />
          <Text style={[styles.stateText, { color: colors.error }]}>{error}</Text>
          <TouchableOpacity
            style={[styles.retryBtn, { backgroundColor: colors.primary }]}
            onPress={() => void loadCategoriesAndFirst(language)}
            accessibilityRole="button"
            accessibilityLabel="Retry loading HadeethEnc"
          >
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : loadingCats || loadingItems ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.gold} />
          <Text style={[styles.stateText, { color: colors.textSecondary }]}>Loading verified Hadiths...</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => `${language}_${item.id}`}
          contentContainerStyle={[styles.listContent, { paddingBottom: Math.max(insets.bottom, 20) + 16 }]}
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <Text style={[styles.stateText, { color: colors.textSecondary }]}>No Hadiths found for this query.</Text>
            </View>
          }
          ListFooterComponent={
            <Text style={[styles.attribution, { color: colors.textMuted }]}>
              Source: HadeethEnc.com (Free Authentic Hadith Encyclopedia — Attribution preserved)
            </Text>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={() => void handleOpenDetail(item.id)}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Read Hadith and Sharh: ${item.title}`}
            >
              <Text
                style={[
                  styles.cardTitle,
                  {
                    color: colors.text,
                    textAlign: langMeta.isRtl ? 'right' : 'left',
                    writingDirection: langMeta.isRtl ? 'rtl' : 'ltr',
                  },
                ]}
              >
                {item.title}
              </Text>
              {!!item.snippet && (
                <Text
                  style={[
                    styles.cardSnippet,
                    { color: colors.textSecondary, textAlign: langMeta.isRtl ? 'right' : 'left' },
                  ]}
                  numberOfLines={3}
                >
                  {item.snippet}
                </Text>
              )}
              <View style={styles.cardFooter}>
                <View style={[styles.pill, { backgroundColor: colors.goldBg }]}>
                  <Ionicons name="book-outline" size={12} color={colors.goldText} />
                  <Text style={[styles.pillText, { color: colors.goldText }]}>View Sharh &amp; Grade</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
              </View>
            </TouchableOpacity>
          )}
        />
      )}

      {/* Detail Modal */}
      <Modal visible={detailVisible} animationType="slide" transparent onRequestClose={() => setDetailVisible(false)}>
        <View style={styles.modalOverlay}>
          <TouchableOpacity style={styles.backdrop} onPress={() => setDetailVisible(false)} accessibilityLabel="Close Hadith detail" />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: isDark ? '#0B231D' : colors.surface,
                borderColor: colors.border,
                paddingBottom: Math.max(insets.bottom, 16) + 8,
              },
            ]}
          >
            <View style={[styles.handle, { backgroundColor: colors.border }]} />
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: colors.text }]} numberOfLines={2}>
                {detail?.title || 'Hadith Details'}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {detail && (
                  <TouchableOpacity
                    style={[styles.iconBtnDark, { backgroundColor: colors.surfaceAlt }]}
                    onPress={() =>
                      void Share.share({
                        message: `${detail.title}\n\n${detail.hadeethArabic}\n\n${detail.hadeeth}\n\n[${detail.attribution} | ${detail.grade}]\n\nExplanation: ${detail.explanation}\n\nSource: HadeethEnc.com (via SUFFAH)`,
                      })
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Share Hadith and explanation"
                  >
                    <Ionicons name="share-social-outline" size={18} color={colors.primary} />
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={[styles.iconBtnDark, { backgroundColor: colors.surfaceAlt }]}
                  onPress={() => setDetailVisible(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Close detail modal"
                >
                  <Ionicons name="close" size={20} color={colors.text} />
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
              {detailLoading ? (
                <ActivityIndicator size="large" color={colors.gold} style={{ marginVertical: 40 }} />
              ) : !detail ? (
                <Text style={[styles.stateText, { color: colors.error }]}>Could not load Hadith details.</Text>
              ) : (
                <>
                  <View style={styles.badgesRow}>
                    {!!detail.grade && (
                      <View style={[styles.gradeBadge, { backgroundColor: colors.successBg, borderColor: colors.primary }]}>
                        <Ionicons name="shield-checkmark" size={13} color={colors.success} />
                        <Text style={[styles.gradeText, { color: colors.success }]}>{detail.grade}</Text>
                      </View>
                    )}
                    {!!detail.attribution && (
                      <View style={[styles.gradeBadge, { backgroundColor: colors.goldBg, borderColor: colors.goldBorder }]}>
                        <Text style={[styles.gradeText, { color: colors.goldText }]}>{detail.attribution}</Text>
                      </View>
                    )}
                  </View>

                  {!!detail.hadeethArabic && (
                    <View style={[styles.quoteBox, { backgroundColor: isDark ? '#12332A' : colors.goldBg, borderColor: colors.goldBorder }]}>
                      <Text style={[styles.arabicText, { color: colors.text }]}>{detail.hadeethArabic}</Text>
                    </View>
                  )}

                  <Text
                    style={[
                      styles.bodyText,
                      {
                        color: colors.text,
                        textAlign: langMeta.isRtl ? 'right' : 'left',
                        writingDirection: langMeta.isRtl ? 'rtl' : 'ltr',
                      },
                    ]}
                  >
                    {detail.hadeeth}
                  </Text>

                  {!!detail.explanation && (
                    <View style={[styles.sectionBox, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                      <Text style={[styles.sectionHeading, { color: colors.goldText }]}>Scholarly Explanation (Sharh)</Text>
                      <Text
                        style={[
                          styles.bodyText,
                          {
                            color: colors.text,
                            textAlign: langMeta.isRtl ? 'right' : 'left',
                            writingDirection: langMeta.isRtl ? 'rtl' : 'ltr',
                          },
                        ]}
                      >
                        {detail.explanation}
                      </Text>
                    </View>
                  )}

                  {detail.hints.length > 0 && (
                    <View style={[styles.sectionBox, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                      <Text style={[styles.sectionHeading, { color: colors.primary }]}>Key Benefits &amp; Lessons</Text>
                      {detail.hints.map((hint, idx) => (
                        <Text
                          key={idx}
                          style={[
                            styles.hintText,
                            { color: colors.textSecondary, textAlign: langMeta.isRtl ? 'right' : 'left' },
                          ]}
                        >
                          • {hint}
                        </Text>
                      ))}
                    </View>
                  )}

                  <Text style={[styles.attribution, { color: colors.textMuted }]}>
                    Source: HadeethEnc.com • Attribution required; free for non-paywalled Islamic benefit.
                  </Text>
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
  },
  iconBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  iconBtnDark: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  headerAr: { color: '#E5C378', fontSize: 13, fontWeight: '700' },
  headerTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  langRow: { paddingHorizontal: SPACING.md, paddingTop: 12, gap: 8 },
  langChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: RADIUS.full, borderWidth: 1, minHeight: 38, justifyContent: 'center' },
  langText: { fontSize: 13, fontWeight: '700' },
  searchWrap: { paddingHorizontal: SPACING.md, paddingTop: 10 },
  searchBox: { flexDirection: 'row', alignItems: 'center', borderRadius: RADIUS.md, borderWidth: 1, paddingLeft: 12, paddingRight: 6, height: 46, gap: 8 },
  searchInput: { flex: 1, fontSize: 14 },
  searchGoBtn: { paddingHorizontal: 14, height: 34, borderRadius: RADIUS.sm, justifyContent: 'center' },
  searchGoText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  catRow: { paddingHorizontal: SPACING.md, paddingVertical: 10, gap: 8 },
  catChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADIUS.full, borderWidth: 1, maxWidth: 240 },
  catText: { fontSize: 12, fontWeight: '700' },
  listContent: { paddingHorizontal: SPACING.md, gap: 10 },
  card: { borderRadius: RADIUS.lg, borderWidth: 1, padding: 14, gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', lineHeight: 22 },
  cardSnippet: { fontSize: 13, lineHeight: 20 },
  cardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADIUS.full },
  pillText: { fontSize: 11, fontWeight: '700' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  stateText: { fontSize: 13, fontWeight: '600', textAlign: 'center' },
  retryBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: RADIUS.md },
  retryText: { color: '#FFFFFF', fontWeight: '700' },
  attribution: { fontSize: 11, textAlign: 'center', marginTop: 12, paddingHorizontal: 12 },
  modalOverlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { maxHeight: '88%', borderTopLeftRadius: 26, borderTopRightRadius: 26, borderTopWidth: 1, paddingHorizontal: SPACING.md, paddingTop: 10 },
  handle: { width: 42, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 10 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 },
  sheetTitle: { flex: 1, fontSize: 15, fontWeight: '800' },
  badgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  gradeBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: RADIUS.full, borderWidth: 1 },
  gradeText: { fontSize: 12, fontWeight: '700' },
  quoteBox: { borderRadius: RADIUS.md, borderWidth: 1, padding: 12 },
  arabicText: { fontSize: 18, lineHeight: 34, textAlign: 'right', writingDirection: 'rtl', fontWeight: '600' },
  bodyText: { fontSize: 14, lineHeight: 24, fontWeight: '500' },
  sectionBox: { borderRadius: RADIUS.md, borderWidth: 1, padding: 12, gap: 6 },
  sectionHeading: { fontSize: 12, fontWeight: '800', letterSpacing: 0.3 },
  hintText: { fontSize: 13, lineHeight: 20 },
});
