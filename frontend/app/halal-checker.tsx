import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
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
  HalalVerdict,
  ProductLookupResult,
  lookupBarcodeOpenFoodFacts,
  searchENumbers,
} from '@/lib/halalCheckerService';

function getVerdictStyle(verdict: HalalVerdict, colors: ReturnType<typeof useDesignTokens>['colors']) {
  if (verdict === 'halal') {
    return { bg: colors.successBg, border: colors.primary, text: colors.success, label: 'HALAL', icon: 'checkmark-circle' as const };
  }
  if (verdict === 'haram') {
    return { bg: colors.errorBg, border: colors.error, text: colors.error, label: 'HARAM / AVOID', icon: 'close-circle' as const };
  }
  return { bg: colors.warningBg, border: colors.warning, text: colors.warning, label: 'MUSHBOOH (CHECK)', icon: 'alert-circle' as const };
}

export default function HalalCheckerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useDesignTokens();

  const [mode, setMode] = useState<'enumber' | 'barcode'>('enumber');
  const [query, setQuery] = useState('');
  const [barcode, setBarcode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [productResult, setProductResult] = useState<ProductLookupResult | null>(null);

  const eResults = useMemo(() => searchENumbers(query), [query]);

  const handleBarcodeLookup = async () => {
    setError(null);
    setProductResult(null);
    setLoading(true);
    try {
      const res = await lookupBarcodeOpenFoodFacts(barcode);
      setProductResult(res);
    } catch (e: any) {
      setError(e?.message || 'Could not look up product barcode.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <View style={[styles.header, { backgroundColor: colors.primaryDeep }]}>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => goBackOrReplace(router, '/more')}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.headerSub}>حلال اور مشتبہ اجزاء</Text>
          <Text style={styles.headerTitle}>Halal E-Number &amp; Barcode</Text>
        </View>
        <View style={{ width: 42 }} />
      </View>

      {/* Mode Switcher */}
      <View style={styles.modeRow}>
        <TouchableOpacity
          style={[
            styles.modeBtn,
            {
              backgroundColor: mode === 'enumber' ? colors.primary : colors.surface,
              borderColor: mode === 'enumber' ? colors.gold : colors.border,
            },
          ]}
          onPress={() => setMode('enumber')}
          accessibilityRole="tab"
          accessibilityLabel="Check E-numbers offline"
          accessibilityState={{ selected: mode === 'enumber' }}
        >
          <Text style={[styles.modeText, { color: mode === 'enumber' ? '#FFFFFF' : colors.text }]}>E-Number Guide</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.modeBtn,
            {
              backgroundColor: mode === 'barcode' ? colors.primary : colors.surface,
              borderColor: mode === 'barcode' ? colors.gold : colors.border,
            },
          ]}
          onPress={() => setMode('barcode')}
          accessibilityRole="tab"
          accessibilityLabel="Lookup product barcode"
          accessibilityState={{ selected: mode === 'barcode' }}
        >
          <Text style={[styles.modeText, { color: mode === 'barcode' ? '#FFFFFF' : colors.text }]}>Barcode Lookup</Text>
        </TouchableOpacity>
      </View>

      {mode === 'enumber' ? (
        <>
          <View style={styles.inputWrap}>
            <View style={[styles.inputBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Ionicons name="search" size={18} color={colors.gold} />
              <TextInput
                style={[styles.input, { color: colors.text }]}
                placeholder="Search E-number or name (e.g. E471, E120, Gelatin)..."
                placeholderTextColor={colors.textMuted}
                value={query}
                onChangeText={setQuery}
                accessibilityLabel="Search E-number or ingredient"
              />
            </View>
          </View>

          <FlatList
            data={eResults}
            keyExtractor={(item) => item.code}
            contentContainerStyle={[styles.listContent, { paddingBottom: Math.max(insets.bottom, 20) + 16 }]}
            ListEmptyComponent={
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                No matching E-number in local guide. Always check the packaging source.
              </Text>
            }
            ListFooterComponent={
              <Text style={[styles.disclaimer, { color: colors.textMuted }]}>
                Advisory reference only — manufacturers change ingredient sources. Look for certified Halal symbols or consult local scholars.
              </Text>
            }
            renderItem={({ item }) => {
              const v = getVerdictStyle(item.status, colors);
              return (
                <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <View style={styles.cardTop}>
                    <Text style={[styles.codeText, { color: colors.text }]}>
                      {item.code} • {item.name}
                    </Text>
                    <View style={[styles.badge, { backgroundColor: v.bg, borderColor: v.border }]}>
                      <Ionicons name={v.icon} size={12} color={v.text} />
                      <Text style={[styles.badgeText, { color: v.text }]}>{v.label}</Text>
                    </View>
                  </View>
                  <Text style={[styles.reasonText, { color: colors.textSecondary }]}>{item.reason}</Text>
                </View>
              );
            }}
          />
        </>
      ) : (
        <View style={[styles.barcodeWrap, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          <View style={[styles.inputBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="barcode-outline" size={20} color={colors.gold} />
            <TextInput
              style={[styles.input, { color: colors.text }]}
              placeholder="Enter barcode digits (e.g. 5449000000996)"
              placeholderTextColor={colors.textMuted}
              value={barcode}
              onChangeText={(t) => setBarcode(t.replace(/\D/g, ''))}
              keyboardType="number-pad"
              onSubmitEditing={() => void handleBarcodeLookup()}
              accessibilityLabel="Enter product barcode number"
            />
            <TouchableOpacity
              style={[styles.checkBtn, { backgroundColor: colors.primary }]}
              onPress={() => void handleBarcodeLookup()}
              accessibilityRole="button"
              accessibilityLabel="Check product barcode"
            >
              <Text style={styles.checkBtnText}>Check</Text>
            </TouchableOpacity>
          </View>

          <Text style={[styles.privacyNote, { color: colors.textMuted }]}>
            No camera permission required — enter the digits under the barcode (Purdah &amp; privacy friendly).
          </Text>

          {loading && <ActivityIndicator size="large" color={colors.gold} style={{ marginTop: 28 }} />}
          {!!error && <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text>}

          {productResult && !productResult.found && (
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, marginTop: 14 }]}>
              <Text style={[styles.codeText, { color: colors.text }]}>Product Not Found</Text>
              <Text style={[styles.reasonText, { color: colors.textSecondary }]}>
                Barcode {productResult.barcode} is not yet in Open Food Facts. You can still search E-numbers in the E-Number Guide tab.
              </Text>
            </View>
          )}

          {productResult && productResult.found && (() => {
            const v = getVerdictStyle(productResult.overall, colors);
            return (
              <View style={[styles.card, { backgroundColor: colors.surface, borderColor: v.border, marginTop: 14, gap: 10 }]}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.codeText, { color: colors.text }]}>{productResult.productName}</Text>
                    {!!productResult.brands && (
                      <Text style={[styles.brandText, { color: colors.textMuted }]}>{productResult.brands}</Text>
                    )}
                  </View>
                  <View style={[styles.badge, { backgroundColor: v.bg, borderColor: v.border }]}>
                    <Ionicons name={v.icon} size={13} color={v.text} />
                    <Text style={[styles.badgeText, { color: v.text }]}>{v.label}</Text>
                  </View>
                </View>

                {productResult.isHalalLabeled && (
                  <Text style={[styles.halalTag, { color: colors.success }]}>
                    ✓ Halal label tag detected on Open Food Facts
                  </Text>
                )}

                {productResult.matchedAdditives.length > 0 && (
                  <View style={{ gap: 4 }}>
                    <Text style={[styles.subHead, { color: colors.goldText }]}>Detected Additives:</Text>
                    {productResult.matchedAdditives.map((a) => (
                      <Text key={a.code} style={[styles.reasonText, { color: colors.text }]}>
                        • {a.code} ({a.name}) — {a.status.toUpperCase()}: {a.reason}
                      </Text>
                    ))}
                  </View>
                )}

                {productResult.flaggedTerms.length > 0 && (
                  <View style={{ gap: 4 }}>
                    <Text style={[styles.subHead, { color: colors.warning }]}>Flagged Ingredient Terms:</Text>
                    <Text style={[styles.reasonText, { color: colors.text }]}>
                      {productResult.flaggedTerms.map((t) => `${t.term} (${t.status})`).join(', ')}
                    </Text>
                  </View>
                )}

                {!!productResult.ingredientsText && (
                  <View style={{ gap: 4 }}>
                    <Text style={[styles.subHead, { color: colors.textSecondary }]}>Ingredients:</Text>
                    <Text style={[styles.reasonText, { color: colors.textSecondary }]} numberOfLines={6}>
                      {productResult.ingredientsText}
                    </Text>
                  </View>
                )}

                <Text style={[styles.disclaimer, { color: colors.textMuted, marginTop: 4 }]}>
                  Data: Open Food Facts (crowd-sourced). Always verify the physical label &amp; Halal certification.
                </Text>
              </View>
            );
          })()}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.md, paddingVertical: 12 },
  iconBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  headerSub: { color: '#E5C378', fontSize: 13, fontWeight: '700' },
  headerTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  modeRow: { flexDirection: 'row', paddingHorizontal: SPACING.md, paddingTop: 12, gap: 8 },
  modeBtn: { flex: 1, height: 44, borderRadius: RADIUS.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  modeText: { fontSize: 13, fontWeight: '700' },
  inputWrap: { paddingHorizontal: SPACING.md, paddingVertical: 10 },
  barcodeWrap: { paddingHorizontal: SPACING.md, paddingTop: 12 },
  inputBox: { flexDirection: 'row', alignItems: 'center', borderRadius: RADIUS.md, borderWidth: 1, paddingHorizontal: 12, height: 48, gap: 8 },
  input: { flex: 1, fontSize: 14 },
  checkBtn: { paddingHorizontal: 16, height: 34, borderRadius: RADIUS.sm, justifyContent: 'center' },
  checkBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  privacyNote: { fontSize: 11, marginTop: 6, lineHeight: 16 },
  errorText: { fontSize: 13, fontWeight: '600', marginTop: 12 },
  listContent: { paddingHorizontal: SPACING.md, gap: 8 },
  card: { borderRadius: RADIUS.lg, borderWidth: 1, padding: 14, gap: 6 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  codeText: { fontSize: 14, fontWeight: '800', flexShrink: 1 },
  brandText: { fontSize: 12, marginTop: 2 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: RADIUS.full, borderWidth: 1 },
  badgeText: { fontSize: 10, fontWeight: '800' },
  reasonText: { fontSize: 13, lineHeight: 19 },
  subHead: { fontSize: 12, fontWeight: '800' },
  halalTag: { fontSize: 12, fontWeight: '700' },
  emptyText: { fontSize: 13, textAlign: 'center', marginTop: 24 },
  disclaimer: { fontSize: 11, textAlign: 'center', lineHeight: 16, marginTop: 12 },
});
