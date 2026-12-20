import React from 'react';
import { I18nManager, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useLanguage } from '@/context/LanguageContext';
import { useDesignTokens } from '@/theme/designSystem';
import { SkeletonShimmer } from '@/components/ui/SkeletonShimmer';

export interface ChartDatum {
  key: string;
  label: string;
  value: number;
  formattedValue?: string;
  color?: string;
}

/**
 * Computes a clamped [0..1] ratio safe against zero totals, NaN, and negatives.
 */
export function computeChartBarRatio(value: number, maxValue: number): number {
  const safeVal = Number.isFinite(value) && value > 0 ? value : 0;
  const safeMax = Number.isFinite(maxValue) && maxValue > 0 ? maxValue : 0;
  if (safeMax === 0) return 0;
  return Math.max(0, Math.min(1, safeVal / safeMax));
}

/**
 * Generates a concise screen-reader summary of the rendered chart data.
 */
export function buildChartAccessibilitySummary(
  title: string,
  data: readonly ChartDatum[],
): string {
  const nonEmpty = data.filter((d) => Number.isFinite(d.value) && d.value >= 0);
  if (nonEmpty.length === 0) return `${title}: No data available.`;
  const total = nonEmpty.reduce((acc, d) => acc + Math.max(0, d.value), 0);
  if (total === 0) return `${title}: All values are zero.`;
  const parts = nonEmpty.map((d) => `${d.label} ${d.formattedValue ?? Math.round(d.value)}`);
  return `${title}. ${parts.join(', ')}.`;
}

export interface AccessibleBarChartProps {
  title: string;
  subtitle?: string;
  data: readonly ChartDatum[];
  variant?: 'horizontal' | 'stacked';
  loading?: boolean;
  emptyMessage?: string;
  footerNote?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Pure React Native View bar/stacked chart — zero react-native-svg dependency,
 * zero heavy animation overhead, Light/Dark themed, RTL-safe, with built-in
 * empty/loading states and TalkBack text summaries.
 */
export const AccessibleBarChart: React.FC<AccessibleBarChartProps> = ({
  title,
  subtitle,
  data,
  variant = 'horizontal',
  loading = false,
  emptyMessage = 'No verified data available yet.',
  footerNote,
  testID,
  style,
}) => {
  const { isRTL } = useLanguage();
  const { colors, isDark, radius } = useDesignTokens();
  const effectiveRtl = isRTL || Boolean(I18nManager?.isRTL);

  const safeData = data.map((d) => ({
    ...d,
    safeValue: Number.isFinite(d.value) && d.value > 0 ? d.value : 0,
  }));
  const total = safeData.reduce((acc, d) => acc + d.safeValue, 0);
  const maxVal = safeData.reduce((acc, d) => Math.max(acc, d.safeValue), 0);
  const summaryText = buildChartAccessibilitySummary(title, data);
  const defaultPalette = isDark
    ? [colors.goldBright, '#34D399', '#60A5FA', '#A78BFA', '#FBBF24']
    : [colors.primary, '#0B6B53', colors.goldText, '#1D4ED8', '#B45309'];

  return (
    <View
      testID={testID}
      accessible={!loading}
      accessibilityRole="summary"
      accessibilityLabel={loading ? `${title}: Loading chart data` : summaryText}
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radius.lg,
        },
        style,
      ]}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.textMain }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>{subtitle}</Text>
        ) : null}
      </View>

      {loading ? (
        <View style={styles.loadingWrap}>
          {[0, 1, 2].map((i) => (
            <View key={String(i)} style={styles.loadingRow}>
              <SkeletonShimmer width="30%" height={12} />
              <SkeletonShimmer width={i === 0 ? '92%' : i === 1 ? '68%' : '45%'} height={10} borderRadius={radius.full} />
            </View>
          ))}
        </View>
      ) : total === 0 ? (
        <View
          style={[
            styles.emptyBox,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border, borderRadius: radius.md },
          ]}
        >
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>{emptyMessage}</Text>
        </View>
      ) : variant === 'stacked' ? (
        <View style={styles.stackedWrap}>
          <View
            style={[
              styles.stackedTrack,
              {
                backgroundColor: colors.surfaceAlt,
                borderRadius: radius.full,
                flexDirection: effectiveRtl ? 'row-reverse' : 'row',
              },
            ]}
          >
            {safeData.map((item, idx) => {
              if (item.safeValue <= 0) return null;
              const flexWeight = item.safeValue / total;
              return (
                <View
                  key={item.key}
                  style={{
                    flex: flexWeight,
                    height: '100%',
                    backgroundColor: item.color ?? defaultPalette[idx % defaultPalette.length],
                  }}
                />
              );
            })}
          </View>
          <View style={styles.legendGrid}>
            {safeData.map((item, idx) => {
              const barColor = item.color ?? defaultPalette[idx % defaultPalette.length];
              const pct = total > 0 ? Math.round((item.safeValue / total) * 100) : 0;
              return (
                <View key={item.key} style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: barColor }]} />
                  <Text style={[styles.legendLabel, { color: colors.textMain }]} numberOfLines={1}>
                    {item.label}: {item.formattedValue ?? Math.round(item.safeValue)} ({pct}%)
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      ) : (
        <View style={styles.barsWrap}>
          {safeData.map((item, idx) => {
            const ratio = computeChartBarRatio(item.safeValue, maxVal);
            const pctWidth = Math.round(ratio * 100);
            const barColor = item.color ?? defaultPalette[idx % defaultPalette.length];
            return (
              <View key={item.key} style={styles.barItem}>
                <View
                  style={[
                    styles.barLabelRow,
                    { flexDirection: effectiveRtl ? 'row-reverse' : 'row' },
                  ]}
                >
                  <Text style={[styles.barLabel, { color: colors.textMain }]} numberOfLines={1}>
                    {item.label}
                  </Text>
                  <Text style={[styles.barValue, { color: colors.textMuted }]}>
                    {item.formattedValue ?? Math.round(item.safeValue)}
                  </Text>
                </View>
                <View
                  style={[
                    styles.barTrack,
                    {
                      backgroundColor: isDark ? 'rgba(148, 163, 184, 0.18)' : colors.surfaceAlt,
                      borderRadius: radius.full,
                      flexDirection: effectiveRtl ? 'row-reverse' : 'row',
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.barFill,
                      {
                        width: `${pctWidth}%`,
                        backgroundColor: barColor,
                        borderRadius: radius.full,
                      },
                    ]}
                  />
                </View>
              </View>
            );
          })}
        </View>
      )}

      {footerNote ? (
        <Text style={[styles.footerNote, { color: colors.textMuted }]}>{footerNote}</Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  header: {
    gap: 2,
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  loadingWrap: {
    gap: 10,
  },
  loadingRow: {
    gap: 6,
  },
  emptyBox: {
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 12.5,
    textAlign: 'center',
  },
  barsWrap: {
    gap: 10,
  },
  barItem: {
    gap: 4,
  },
  barLabelRow: {
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  barLabel: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
  },
  barValue: {
    fontSize: 12.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  barTrack: {
    width: '100%',
    height: 10,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
  },
  stackedWrap: {
    gap: 10,
  },
  stackedTrack: {
    width: '100%',
    height: 14,
    overflow: 'hidden',
  },
  legendGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: '44%',
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  legendLabel: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  footerNote: {
    fontSize: 11,
    lineHeight: 15,
  },
});
