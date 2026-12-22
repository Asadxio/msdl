import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RADIUS, SPACING } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import {
  AyatTafsirResult,
  TAFSIR_EDITIONS,
  fetchAyatTafsir,
  savePreferredTafsirEdition,
} from '@/lib/quranExtrasService';
import {
  AyatTranslationResult,
  MULTILINGUAL_QURAN_EDITIONS,
  QuranWordItem,
  fetchMultilingualAyatTranslation,
  fetchWordByWordAyat,
} from '@/lib/quranEncService';

interface TafsirBottomSheetProps {
  visible: boolean;
  onClose: () => void;
  surahNumber: number;
  surahName: string;
  ayatNumber: number;
  arabicText: string;
  editionSlug: string;
  onChangeEdition: (slug: string) => void;
}

export function TafsirBottomSheet({
  visible,
  onClose,
  surahNumber,
  surahName,
  ayatNumber,
  arabicText,
  editionSlug,
  onChangeEdition,
}: TafsirBottomSheetProps) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tafsir, setTafsir] = useState<AyatTafsirResult | null>(null);
  const [activeMode, setActiveMode] = useState<'tafsir' | 'wbw' | 'translations'>('tafsir');
  const [wbwWords, setWbwWords] = useState<QuranWordItem[]>([]);
  const [wbwLoading, setWbwLoading] = useState(false);
  const [wbwError, setWbwError] = useState<string | null>(null);
  const [trEditionKey, setTrEditionKey] = useState<string>('hindi_omari');
  const [trResult, setTrResult] = useState<AyatTranslationResult | null>(null);
  const [trLoading, setTrLoading] = useState(false);
  const [trError, setTrError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !surahNumber || !ayatNumber || activeMode !== 'tafsir') return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchAyatTafsir(surahNumber, ayatNumber, editionSlug)
      .then((res) => {
        if (!cancelled) {
          setTafsir(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err?.message || 'Could not load Tafsir.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [visible, surahNumber, ayatNumber, editionSlug, activeMode]);

  useEffect(() => {
    if (!visible || !surahNumber || !ayatNumber || activeMode !== 'wbw') return;
    let cancelled = false;
    setWbwLoading(true);
    setWbwError(null);
    fetchWordByWordAyat(surahNumber, ayatNumber)
      .then((list) => {
        if (!cancelled) {
          setWbwWords(list);
          setWbwLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setWbwError(err?.message || 'Could not load word-by-word meanings.');
          setWbwLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [visible, surahNumber, ayatNumber, activeMode]);

  useEffect(() => {
    if (!visible || !surahNumber || !ayatNumber || activeMode !== 'translations') return;
    let cancelled = false;
    setTrLoading(true);
    setTrError(null);
    fetchMultilingualAyatTranslation(surahNumber, ayatNumber, trEditionKey)
      .then((res) => {
        if (!cancelled) {
          setTrResult(res);
          setTrLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setTrError(err?.message || 'Could not load translation.');
          setTrLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [visible, surahNumber, ayatNumber, activeMode, trEditionKey]);

  const isRtl = tafsir?.language === 'ur' || tafsir?.language === 'ar';

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close tafsir sheet" />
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

          {/* Header */}
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>
                Tafsir • {surahName} ({surahNumber}:{ayatNumber})
              </Text>
              <Text style={[styles.subtitle, { color: colors.gold }]}>
                {tafsir ? `${tafsir.editionName} — ${tafsir.author}` : 'Select Commentary Edition'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: isDark ? '#14382F' : '#F1F5F9' }]}
              accessibilityLabel="Close Tafsir"
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>

          {/* Mode Switcher: Tafsir / Word by Word / Multilingual Translations */}
          <View style={styles.modeTabsRow}>
            {([
              { key: 'tafsir', label: 'Tafsir' },
              { key: 'wbw', label: 'Word by Word' },
              { key: 'translations', label: 'Hi / Kn / Ur' },
            ] as const).map((tab) => {
              const active = activeMode === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  style={[
                    styles.modeTabBtn,
                    {
                      backgroundColor: active ? colors.primary : isDark ? '#14382F' : colors.surfaceAlt,
                      borderColor: active ? colors.gold : colors.border,
                    },
                  ]}
                  onPress={() => setActiveMode(tab.key)}
                  accessibilityRole="tab"
                  accessibilityLabel={`Switch to ${tab.label}`}
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.modeTabText, { color: active ? '#FFFFFF' : colors.text }]}>{tab.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Edition Selector */}
          {activeMode === 'tafsir' && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.editionRow}
          >
            {TAFSIR_EDITIONS.map((ed) => {
              const selected = ed.slug === editionSlug;
              return (
                <TouchableOpacity
                  key={ed.slug}
                  accessibilityRole="button"
                  accessibilityLabel={`Select tafsir edition ${ed.name || ed.slug}`}
                  accessibilityState={{ selected }}
                  style={[
                    styles.editionChip,
                    {
                      backgroundColor: selected
                        ? colors.primary
                        : isDark
                        ? '#14382F'
                        : colors.surfaceAlt,
                      borderColor: selected ? colors.gold : colors.border,
                    },
                  ]}
                  onPress={() => {
                    onChangeEdition(ed.slug);
                    void savePreferredTafsirEdition(ed.slug);
                  }}
                >
                  <Text
                    style={[
                      styles.editionLang,
                      { color: selected ? '#E5C378' : colors.gold },
                    ]}
                  >
                    {ed.languageLabel}
                  </Text>
                  <Text
                    style={[
                      styles.editionName,
                      { color: selected ? '#FFFFFF' : colors.text },
                    ]}
                    numberOfLines={1}
                  >
                    {ed.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          )}

          {activeMode === 'translations' && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.editionRow}
            >
              {MULTILINGUAL_QURAN_EDITIONS.map((ed) => {
                const selected = ed.key === trEditionKey;
                return (
                  <TouchableOpacity
                    key={ed.key}
                    accessibilityRole="button"
                    accessibilityLabel={`Select translation ${ed.title}`}
                    accessibilityState={{ selected }}
                    style={[
                      styles.editionChip,
                      {
                        backgroundColor: selected ? colors.primary : isDark ? '#14382F' : colors.surfaceAlt,
                        borderColor: selected ? colors.gold : colors.border,
                      },
                    ]}
                    onPress={() => setTrEditionKey(ed.key)}
                  >
                    <Text style={[styles.editionLang, { color: selected ? '#E5C378' : colors.gold }]}>
                      {ed.languageLabel}
                    </Text>
                    <Text style={[styles.editionName, { color: selected ? '#FFFFFF' : colors.text }]} numberOfLines={1}>
                      {ed.title}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {/* Body */}
          <ScrollView
            style={styles.bodyScroll}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
          >
            {!!arabicText && (
              <View
                style={[
                  styles.arabicQuote,
                  {
                    backgroundColor: isDark ? '#12332A' : colors.goldBg,
                    borderColor: colors.goldBorder,
                  },
                ]}
              >
                <Text style={[styles.arabicQuoteText, { color: colors.text }]}>{arabicText}</Text>
              </View>
            )}

            {activeMode === 'wbw' ? (
              wbwLoading ? (
                <View style={styles.stateBox}>
                  <ActivityIndicator size="large" color={colors.gold} />
                  <Text style={[styles.stateText, { color: colors.textSecondary }]}>Loading word-by-word breakdown...</Text>
                </View>
              ) : wbwError ? (
                <View style={styles.stateBox}>
                  <Ionicons name="cloud-offline-outline" size={38} color={colors.error} />
                  <Text style={[styles.stateText, { color: colors.error }]}>{wbwError}</Text>
                </View>
              ) : (
                <View style={styles.wbwGrid}>
                  {wbwWords.map((w) => (
                    <View
                      key={`${w.id}_${w.position}`}
                      style={[
                        styles.wbwCard,
                        {
                          backgroundColor: isDark ? '#14382F' : colors.surfaceAlt,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <Text style={[styles.wbwArabic, { color: colors.text }]}>{w.arabic}</Text>
                      {!!w.transliteration && (
                        <Text style={[styles.wbwTranslit, { color: colors.goldText }]}>{w.transliteration}</Text>
                      )}
                      <Text style={[styles.wbwMeaning, { color: colors.textSecondary }]}>{w.meaning}</Text>
                    </View>
                  ))}
                  <Text style={[styles.attributionNote, { color: colors.textMuted }]}>
                    Source: Quran.com API v4 (Word-by-Word Uthmani)
                  </Text>
                </View>
              )
            ) : activeMode === 'translations' ? (
              trLoading ? (
                <View style={styles.stateBox}>
                  <ActivityIndicator size="large" color={colors.gold} />
                  <Text style={[styles.stateText, { color: colors.textSecondary }]}>Loading translation...</Text>
                </View>
              ) : trError ? (
                <View style={styles.stateBox}>
                  <Ionicons name="cloud-offline-outline" size={38} color={colors.error} />
                  <Text style={[styles.stateText, { color: colors.error }]}>{trError}</Text>
                </View>
              ) : (
                <View style={{ gap: 10 }}>
                  <Text
                    style={[
                      styles.tafsirBody,
                      {
                        color: colors.text,
                        textAlign: trResult?.language === 'ur' ? 'right' : 'left',
                        writingDirection: trResult?.language === 'ur' ? 'rtl' : 'ltr',
                        lineHeight: trResult?.language === 'ur' ? 30 : 25,
                        fontSize: trResult?.language === 'ur' ? 16.5 : 15,
                      },
                    ]}
                  >
                    {trResult?.translation || 'No translation available.'}
                  </Text>
                  {!!trResult?.footnotes && (
                    <Text style={[styles.attributionNote, { color: colors.textSecondary, textAlign: trResult.language === 'ur' ? 'right' : 'left' }]}>
                      Note: {trResult.footnotes}
                    </Text>
                  )}
                  <Text style={[styles.attributionNote, { color: colors.textMuted }]}>
                    Source: {trResult?.source === 'fawaz_cdn' ? 'FawazAhmed0 Quran API (jsDelivr)' : 'QuranEnc.com API v1'}
                  </Text>
                </View>
              )
            ) : loading ? (
              <View style={styles.stateBox}>
                <ActivityIndicator size="large" color={colors.gold} />
                <Text style={[styles.stateText, { color: colors.textSecondary }]}>
                  Loading Tafsir...
                </Text>
              </View>
            ) : error ? (
              <View style={styles.stateBox}>
                <Ionicons name="cloud-offline-outline" size={38} color={colors.error} />
                <Text style={[styles.stateText, { color: colors.error }]}>{error}</Text>
                <TouchableOpacity
                  style={[styles.retryBtn, { backgroundColor: colors.primary }]}
                  accessibilityRole="button"
                  accessibilityLabel="Retry loading tafsir"
                  onPress={() => {
                    setError(null);
                    setLoading(true);
                    fetchAyatTafsir(surahNumber, ayatNumber, editionSlug)
                      .then((res) => {
                        setTafsir(res);
                        setLoading(false);
                      })
                      .catch((e) => {
                        setError(e?.message || 'Retry failed');
                        setLoading(false);
                      });
                  }}
                >
                  <Text style={styles.retryText}>Try Again</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <Text
                style={[
                  styles.tafsirBody,
                  {
                    color: colors.text,
                    textAlign: isRtl ? 'right' : 'left',
                    writingDirection: isRtl ? 'rtl' : 'ltr',
                    lineHeight: tafsir?.language === 'ur' ? 30 : 25,
                    fontSize: tafsir?.language === 'ur' ? 16 : 14.5,
                  },
                ]}
              >
                {tafsir?.text || 'No commentary available for this verse in the selected edition.'}
              </Text>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    maxHeight: '82%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingTop: 10,
  },
  handle: { width: 42, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  title: { fontSize: 16, fontWeight: '800' },
  subtitle: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editionRow: { gap: 8, paddingBottom: 10 },
  editionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  editionLang: { fontSize: 11, fontWeight: '800' },
  editionName: { fontSize: 12, fontWeight: '700', maxWidth: 180 },
  bodyScroll: { marginTop: 4 },
  bodyContent: { gap: 12, paddingBottom: 20 },
  arabicQuote: {
    borderRadius: RADIUS.md,
    padding: 12,
    borderWidth: 1,
  },
  arabicQuoteText: {
    fontSize: 20,
    lineHeight: 36,
    textAlign: 'right',
    writingDirection: 'rtl',
    fontWeight: '700',
  },
  stateBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: 32, gap: 10 },
  stateText: { fontSize: 13, fontWeight: '600', textAlign: 'center' },
  retryBtn: { paddingHorizontal: 18, paddingVertical: 9, borderRadius: RADIUS.md },
  retryText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  tafsirBody: { fontWeight: '500' },
  modeTabsRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  modeTabBtn: { flex: 1, paddingVertical: 8, borderRadius: RADIUS.full, borderWidth: 1, alignItems: 'center' },
  modeTabText: { fontSize: 12, fontWeight: '700' },
  wbwGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  wbwCard: { minWidth: '29%', flexGrow: 1, borderRadius: RADIUS.md, borderWidth: 1, padding: 8, alignItems: 'center', gap: 2 },
  wbwArabic: { fontSize: 20, fontWeight: '700', writingDirection: 'rtl' },
  wbwTranslit: { fontSize: 11, fontWeight: '700', textAlign: 'center' },
  wbwMeaning: { fontSize: 11, textAlign: 'center' },
  attributionNote: { width: '100%', fontSize: 11, textAlign: 'center', marginTop: 6 },
});
