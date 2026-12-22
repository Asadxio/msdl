import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RADIUS, SPACING } from '@/constants/theme';
import { useDesignTokens } from '@/theme/designSystem';
import { useGlobalAudio } from '@/context/GlobalAudioContext';
import { goBackOrReplace } from '@/lib/navigation';
import {
  ISLAMHOUSE_LANGUAGES,
  ISLAMHOUSE_TYPES,
  IslamHouseAttachment,
  IslamHouseItemDetail,
  IslamHouseItemSummary,
  IslamHouseLang,
  IslamHouseType,
  fetchIslamHouseItemDetail,
  fetchIslamHouseList,
} from '@/lib/islamHouseService';

export default function IslamHouseLibraryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useDesignTokens();
  const { playTrack } = useGlobalAudio();

  const [language, setLanguage] = useState<IslamHouseLang>('ur');
  const [contentType, setContentType] = useState<IslamHouseType>('books');
  const [items, setItems] = useState<IslamHouseItemSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedDetail, setSelectedDetail] = useState<IslamHouseItemDetail | null>(null);
  const [detailModalVisible, setDetailModalVisible] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);

  const isRtl = language === 'ur' || language === 'ar';

  const loadList = useCallback(async (lang: IslamHouseLang, type: IslamHouseType) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchIslamHouseList(lang, type, 1, 25);
      setItems(res.items);
    } catch (e: any) {
      setError(e?.message || 'Unable to load IslamHouse library.');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadList(language, contentType);
  }, [language, contentType, loadList]);

  const handleOpenItem = async (item: IslamHouseItemSummary) => {
    setDetailModalVisible(true);
    setDetailLoading(true);
    setSelectedDetail(null);
    try {
      const detail = await fetchIslamHouseItemDetail(item.id, language);
      setSelectedDetail(detail);
    } catch {
      setSelectedDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleOpenAttachment = async (att: IslamHouseAttachment, title: string) => {
    if (att.extensionType === 'MP3' || att.url.toLowerCase().endsWith('.mp3')) {
      setDetailModalVisible(false);
      await playTrack({
        id: `ih_${att.url}`,
        titleEn: title,
        subtitle: att.description || 'IslamHouse Audio',
        artistOrSource: 'IslamHouse.com',
        category: 'dars',
        audioUrl: att.url,
      });
      return;
    }
    await Linking.openURL(att.url).catch(() => {});
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <View style={[styles.header, { backgroundColor: colors.primaryDeep }]}>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => goBackOrReplace(router, '/(tabs)/library')}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.headerSub}>دار الإسلام العالمية</Text>
          <Text style={styles.headerTitle}>IslamHouse Global Library</Text>
        </View>
        <View style={{ width: 42 }} />
      </View>

      {/* Language chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {ISLAMHOUSE_LANGUAGES.map((l) => {
          const active = language === l.code;
          return (
            <TouchableOpacity
              key={l.code}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? colors.primary : colors.surface,
                  borderColor: active ? colors.gold : colors.border,
                },
              ]}
              onPress={() => setLanguage(l.code)}
              accessibilityRole="button"
              accessibilityLabel={`Filter IslamHouse language ${l.label}`}
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.chipText, { color: active ? '#FFFFFF' : colors.text }]}>{l.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Content type tabs */}
      <View style={styles.typeRow}>
        {ISLAMHOUSE_TYPES.map((tItem) => {
          const active = contentType === tItem.code;
          return (
            <TouchableOpacity
              key={tItem.code}
              style={[
                styles.typeBtn,
                {
                  backgroundColor: active ? colors.goldBg : colors.surface,
                  borderColor: active ? colors.gold : colors.border,
                },
              ]}
              onPress={() => setContentType(tItem.code)}
              accessibilityRole="tab"
              accessibilityLabel={`Show ${tItem.label}`}
              accessibilityState={{ selected: active }}
            >
              <Ionicons name={tItem.icon} size={15} color={active ? colors.goldText : colors.textMuted} />
              <Text style={[styles.typeText, { color: active ? colors.goldText : colors.text }]}>{tItem.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {error ? (
        <View style={styles.centerBox}>
          <Ionicons name="cloud-offline-outline" size={40} color={colors.error} />
          <Text style={[styles.stateText, { color: colors.error }]}>{error}</Text>
          <TouchableOpacity
            style={[styles.retryBtn, { backgroundColor: colors.primary }]}
            onPress={() => void loadList(language, contentType)}
            accessibilityRole="button"
            accessibilityLabel="Retry loading IslamHouse library"
          >
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.gold} />
          <Text style={[styles.stateText, { color: colors.textSecondary }]}>Fetching verified Islamic resources...</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => `${language}_${contentType}_${item.id}`}
          contentContainerStyle={[styles.listContent, { paddingBottom: Math.max(insets.bottom, 20) + 16 }]}
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <Text style={[styles.stateText, { color: colors.textSecondary }]}>No resources available in this filter yet.</Text>
            </View>
          }
          ListFooterComponent={
            <Text style={[styles.attribution, { color: colors.textMuted }]}>
              Source: IslamHouse.com API v3 (Free Multilingual Islamic Content)
            </Text>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={() => void handleOpenItem(item)}
              accessibilityRole="button"
              accessibilityLabel={`Open ${item.title}`}
            >
              <Text
                style={[
                  styles.cardTitle,
                  { color: colors.text, textAlign: isRtl ? 'right' : 'left', writingDirection: isRtl ? 'rtl' : 'ltr' },
                ]}
              >
                {item.title}
              </Text>
              {!!item.description && (
                <Text
                  style={[styles.cardDesc, { color: colors.textSecondary, textAlign: isRtl ? 'right' : 'left' }]}
                  numberOfLines={2}
                >
                  {item.description}
                </Text>
              )}
              <View style={styles.metaRow}>
                {item.authors.length > 0 && (
                  <Text style={[styles.authorText, { color: colors.goldText }]} numberOfLines={1}>
                    {item.authors[0]}
                  </Text>
                )}
                <View style={[styles.openPill, { backgroundColor: colors.surfaceAlt }]}>
                  <Text style={[styles.openPillText, { color: colors.primary }]}>Open Files</Text>
                </View>
              </View>
            </TouchableOpacity>
          )}
        />
      )}

      {/* Item detail & attachments modal */}
      <Modal visible={detailModalVisible} animationType="slide" transparent onRequestClose={() => setDetailModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <TouchableOpacity style={styles.backdrop} onPress={() => setDetailModalVisible(false)} accessibilityLabel="Close resource details" />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: isDark ? '#0B231D' : colors.surface,
                borderColor: colors.border,
                paddingBottom: Math.max(insets.bottom, 16) + 12,
              },
            ]}
          >
            <View style={[styles.handle, { backgroundColor: colors.border }]} />
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: colors.text }]} numberOfLines={2}>
                {selectedDetail?.title || 'Resource Details'}
              </Text>
              <TouchableOpacity
                style={[styles.closeBtn, { backgroundColor: colors.surfaceAlt }]}
                onPress={() => setDetailModalVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Close modal"
              >
                <Ionicons name="close" size={20} color={colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 16 }}>
              {detailLoading ? (
                <ActivityIndicator size="large" color={colors.gold} style={{ marginVertical: 32 }} />
              ) : !selectedDetail ? (
                <Text style={[styles.stateText, { color: colors.error }]}>Could not load resource files.</Text>
              ) : (
                <>
                  {!!selectedDetail.fullDescription && (
                    <Text
                      style={[
                        styles.descFull,
                        { color: colors.textSecondary, textAlign: isRtl ? 'right' : 'left' },
                      ]}
                    >
                      {selectedDetail.fullDescription}
                    </Text>
                  )}

                  <Text style={[styles.filesHeading, { color: colors.goldText }]}>
                    Available Files ({selectedDetail.attachments.length})
                  </Text>

                  {selectedDetail.attachments.length === 0 ? (
                    <Text style={[styles.stateText, { color: colors.textMuted }]}>No direct downloadable attachments listed.</Text>
                  ) : (
                    selectedDetail.attachments.map((att, idx) => (
                      <TouchableOpacity
                        key={`${att.url}_${idx}`}
                        style={[styles.attCard, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
                        onPress={() => void handleOpenAttachment(att, selectedDetail.title)}
                        accessibilityRole="button"
                        accessibilityLabel={`Open ${att.extensionType} ${att.description || selectedDetail.title}`}
                      >
                        <View style={[styles.attBadge, { backgroundColor: colors.primary }]}>
                          <Text style={styles.attBadgeText}>{att.extensionType || 'FILE'}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.attTitle, { color: colors.text }]} numberOfLines={2}>
                            {att.description || selectedDetail.title}
                          </Text>
                          {!!att.size && (
                            <Text style={[styles.attSize, { color: colors.textMuted }]}>{att.size}</Text>
                          )}
                        </View>
                        <Ionicons
                          name={att.extensionType === 'MP3' ? 'play-circle' : 'open-outline'}
                          size={22}
                          color={colors.primary}
                        />
                      </TouchableOpacity>
                    ))
                  )}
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
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.md, paddingVertical: 12 },
  iconBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  headerSub: { color: '#E5C378', fontSize: 13, fontWeight: '700' },
  headerTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  chipRow: { paddingHorizontal: SPACING.md, paddingTop: 12, gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: RADIUS.full, borderWidth: 1, minHeight: 38, justifyContent: 'center' },
  chipText: { fontSize: 13, fontWeight: '700' },
  typeRow: { flexDirection: 'row', paddingHorizontal: SPACING.md, paddingVertical: 10, gap: 8 },
  typeBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 9, borderRadius: RADIUS.md, borderWidth: 1 },
  typeText: { fontSize: 12, fontWeight: '700' },
  listContent: { paddingHorizontal: SPACING.md, gap: 10 },
  card: { borderRadius: RADIUS.lg, borderWidth: 1, padding: 14, gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', lineHeight: 22 },
  cardDesc: { fontSize: 13, lineHeight: 19 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  authorText: { flex: 1, fontSize: 12, fontWeight: '700' },
  openPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: RADIUS.full },
  openPillText: { fontSize: 11, fontWeight: '700' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  stateText: { fontSize: 13, fontWeight: '600', textAlign: 'center' },
  retryBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: RADIUS.md },
  retryText: { color: '#FFFFFF', fontWeight: '700' },
  attribution: { fontSize: 11, textAlign: 'center', marginTop: 12 },
  modalOverlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { maxHeight: '84%', borderTopLeftRadius: 26, borderTopRightRadius: 26, borderTopWidth: 1, paddingHorizontal: SPACING.md, paddingTop: 10 },
  handle: { width: 42, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 10 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 },
  sheetTitle: { flex: 1, fontSize: 15, fontWeight: '800' },
  closeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  descFull: { fontSize: 13, lineHeight: 21 },
  filesHeading: { fontSize: 12, fontWeight: '800', marginTop: 4 },
  attCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: RADIUS.md, borderWidth: 1 },
  attBadge: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: RADIUS.sm },
  attBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  attTitle: { fontSize: 13, fontWeight: '700' },
  attSize: { fontSize: 11, marginTop: 2 },
});
