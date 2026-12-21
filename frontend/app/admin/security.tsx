import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet, ActivityIndicator, StatusBar, Alert } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { goBackOrReplace } from '@/lib/navigation';
/* eslint-disable react-hooks/exhaustive-deps */
import { fetchSecurityEvents, detectAnomalies, buildIncidentTimeline, toCsvIncidentReport, type SecuritySeverity } from '@/lib/securityMonitoring';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useActiveOrganization, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import { ScreenRefreshControl } from '@/components/ui';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { hasPermission } from '@/lib/rbac';
import { COLORS, RADIUS, SPACING, SHADOWS } from '@/constants/theme';
import { normalizeFirebaseError } from '@/lib/errors';

export default function SecurityDashboard() {
  const { profile } = useAuth();
  const { colors, isDark } = useTheme();
  const { activeOrgId } = useActiveOrganization();
  const effectiveOrgId = (activeOrgId || profile?.organization_id || DEFAULT_ORGANIZATION_ID).trim();
  const allowed = hasPermission(profile, 'admin.analytics.read');
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [severity, setSeverity] = useState<SecuritySeverity | 'all'>('all');
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const load = async () => {
    if (!allowed) return;
    setLoading(true);
    setError(null);
    try {
      const items = await fetchSecurityEvents({ q, severity, pageSize: 100, organizationId: effectiveOrgId });
      setEvents(items);
    } catch (err) {
      setError(normalizeFirebaseError(err, 'Failed to load security logs. Please check connection and retry.'));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void load(); }, [allowed, severity, effectiveOrgId]);

  const { refreshing, onRefresh } = usePullToRefresh(async () => {
    await load();
  });

  const anomalies = useMemo(() => detectAnomalies(events), [events]);
  const timeline = useMemo(() => buildIncidentTimeline(events), [events]);

  const exportReport = async () => {
    try {
      const csv = toCsvIncidentReport(timeline);
      const path = `${FileSystem.cacheDirectory}security_incident_report.csv`;
      await FileSystem.writeAsStringAsync(path, csv);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(path);
      } else {
        Alert.alert('Export Complete', 'Report saved to local cache.');
      }
    } catch (e: any) {
      Alert.alert('Export Failed', e?.message || 'Could not export report.');
    }
  };

  if (!allowed && profile) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Ionicons name="lock-closed-outline" size={48} color={COLORS.error} />
        <Text style={[styles.errorTitle, { color: colors.text }]}>Unauthorized Access</Text>
        <Text style={[styles.errorSub, { color: colors.textMuted }]}>You do not have permission to view the security dashboard.</Text>
      </View>
    );
  }

  const getSeverityBadgeStyle = (sev: string) => {
    if (sev === 'high' || sev === 'critical') return { bg: isDark ? '#3B151A' : '#FEE2E2', text: isDark ? '#FCA5A5' : COLORS.error, icon: 'alert-circle' };
    if (sev === 'medium') return { bg: isDark ? '#3B2808' : '#FEF3C7', text: isDark ? '#FCD34D' : '#D97706', icon: 'warning' };
    return { bg: isDark ? '#0C2D42' : '#E0F2FE', text: isDark ? '#7DD3FC' : '#0284C7', icon: 'information-circle' };
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <View style={[styles.header, { paddingTop: insets.top + 12, backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          style={[styles.backBtn, { backgroundColor: isDark ? '#1E293B' : COLORS.surfaceAlt }]}
          onPress={() => goBackOrReplace(router, '/more')}
        >
          <Ionicons name="chevron-back" size={22} color={isDark ? '#34D399' : COLORS.primary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: isDark ? '#34D399' : COLORS.primary }]}>Security Dashboard</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>System threat monitoring & anomaly detection</Text>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Refresh security logs"
          accessibilityState={{ disabled: loading, busy: loading }}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          style={[styles.refreshBtn, { backgroundColor: isDark ? '#1E293B' : COLORS.surfaceAlt }]}
          onPress={() => { void load(); }}
          disabled={loading}
        >
          {loading ? <ActivityIndicator size="small" color={isDark ? '#34D399' : COLORS.primary} /> : <Ionicons name="refresh" size={18} color={isDark ? '#34D399' : COLORS.primary} />}
        </TouchableOpacity>
      </View>

      <View style={[styles.topSection, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View style={[styles.searchBox, { backgroundColor: isDark ? '#132C23' : COLORS.surfaceAlt, borderColor: colors.border }]}>
          <Ionicons name="search" size={18} color={colors.textMuted} style={styles.searchIcon} />
          <TextInput
            style={[styles.input, { color: colors.text }]}
            placeholder="Search security logs or events..."
            placeholderTextColor={colors.textMuted}
            value={q}
            onChangeText={setQ}
            onSubmitEditing={load}
          />
          {q.length > 0 && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Clear security log search"
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              onPress={() => { setQ(''); void load(); }}
            >
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.filterRow}>
          <View style={styles.severityTabs}>
            {(['all', 'low', 'medium', 'high'] as const).map((s) => (
              <TouchableOpacity
                key={s}
                accessibilityRole="tab"
                accessibilityLabel={`Filter severity ${s}`}
                accessibilityState={{ selected: severity === s }}
                style={[styles.tabChip, { backgroundColor: isDark ? '#1E293B' : COLORS.surfaceAlt, borderColor: colors.border }, severity === s && styles.tabChipActive]}
                onPress={() => setSeverity(s)}
              >
                <Text style={[styles.tabChipText, { color: colors.textMuted }, severity === s && styles.tabChipTextActive]}>
                  {s.toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Export security report as CSV"
            style={styles.exportBtn}
            onPress={exportReport}
          >
            <Ionicons name="download-outline" size={16} color="#FFFFFF" />
            <Text style={styles.exportBtnText}>CSV</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.metricsRow}>
          <View style={[styles.metricBox, { backgroundColor: isDark ? '#132C23' : COLORS.surfaceAlt, borderColor: colors.border }]}>
            <Text style={[styles.metricVal, { color: colors.text }]}>{events.length}</Text>
            <Text style={[styles.metricLabel, { color: colors.textMuted }]}>Total Events</Text>
          </View>
          <View style={[styles.metricBox, { backgroundColor: isDark ? '#132C23' : COLORS.surfaceAlt, borderColor: colors.border }, anomalies.length > 0 && (isDark ? { backgroundColor: '#3B151A', borderColor: '#7F1D1D' } : styles.metricBoxAlert)]}>
            <Text style={[styles.metricVal, { color: colors.text }, anomalies.length > 0 && { color: isDark ? '#FCA5A5' : COLORS.error }]}>{anomalies.length}</Text>
            <Text style={[styles.metricLabel, { color: colors.textMuted }]}>Anomalies</Text>
          </View>
          <View style={[styles.metricBox, { backgroundColor: isDark ? '#132C23' : COLORS.surfaceAlt, borderColor: colors.border }]}>
            <View style={styles.statusBadge}>
              <View style={[styles.statusDot, { backgroundColor: anomalies.length > 0 ? COLORS.error : '#10B981' }]} />
              <Text style={[styles.statusText, { color: colors.text }]}>{anomalies.length > 0 ? 'ALERT' : 'SECURE'}</Text>
            </View>
            <Text style={[styles.metricLabel, { color: colors.textMuted }]}>System Status</Text>
          </View>
        </View>
      </View>

      <FlatList removeClippedSubviews initialNumToRender={10} maxToRenderPerBatch={10} windowSize={5}
        contentContainerStyle={styles.listContent}
        refreshControl={<ScreenRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        data={events}
        keyExtractor={(i, idx) => i.id || String(idx)}
        ListEmptyComponent={
          loading ? null : error ? (
            <View style={styles.emptyBox}>
              <Ionicons name="alert-circle-outline" size={48} color={COLORS.error} />
              <Text style={styles.emptyTitle}>Could Not Load Security Logs</Text>
              <Text style={styles.emptyDesc}>{error}</Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Retry loading security logs"
                style={[styles.exportBtn, { marginTop: SPACING.md, paddingHorizontal: 18, paddingVertical: 10 }]}
                onPress={() => { void load(); }}
              >
                <Ionicons name="refresh" size={16} color="#FFFFFF" />
                <Text style={styles.exportBtnText}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.emptyBox}>
              <Ionicons name="shield-checkmark-outline" size={48} color={COLORS.textMuted} />
              <Text style={styles.emptyTitle}>No Security Incidents</Text>
              <Text style={styles.emptyDesc}>No suspicious activities or logs match the selected filter criteria.</Text>
            </View>
          )
        }
        renderItem={({ item }) => {
          const badge = getSeverityBadgeStyle(item.severity);
          return (
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.cardHeader}>
                <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                  <Ionicons name={badge.icon as any} size={14} color={badge.text} />
                  <Text style={[styles.badgeText, { color: badge.text }]}>
                    {(item.severity || 'info').toUpperCase()}
                  </Text>
                </View>
                <Text style={[styles.timeText, { color: colors.textMuted }]}>
                  {item.created_at_ms ? new Date(item.created_at_ms).toLocaleString() : 'Recent'}
                </Text>
              </View>
              <Text style={[styles.eventText, { color: colors.text }]}>{item.event || 'Security log recorded'}</Text>
              {!!item.details && (
                <Text style={[styles.detailsText, { color: colors.textMuted }]} numberOfLines={2}>
                  {typeof item.details === 'object' ? JSON.stringify(item.details) : String(item.details)}
                </Text>
              )}
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: SPACING.xl },
  errorTitle: { fontSize: 20, fontWeight: '800', color: COLORS.textMain, marginTop: SPACING.md },
  errorSub: { fontSize: 14, color: COLORS.textMuted, textAlign: 'center', marginTop: 4 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: SPACING.lg, paddingBottom: SPACING.md, backgroundColor: COLORS.surface, borderBottomWidth: 1, borderBottomColor: COLORS.border, ...SHADOWS.header },
  backBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.surfaceAlt },
  refreshBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.surfaceAlt },
  title: { fontSize: 24, fontWeight: '800', color: COLORS.primary },
  subtitle: { fontSize: 13, color: COLORS.textMuted, marginTop: 2 },
  topSection: { padding: SPACING.md, backgroundColor: COLORS.surface, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surfaceAlt, borderRadius: RADIUS.lg, paddingHorizontal: SPACING.md, borderWidth: 1, borderColor: COLORS.border },
  searchIcon: { marginRight: 8 },
  input: { flex: 1, paddingVertical: 10, fontSize: 14, color: COLORS.textMain },
  filterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: SPACING.md, gap: 10 },
  severityTabs: { flexDirection: 'row', gap: 6, flex: 1 },
  tabChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: RADIUS.full, backgroundColor: COLORS.surfaceAlt, borderWidth: 1, borderColor: COLORS.border },
  tabChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  tabChipText: { fontSize: 11, fontWeight: '700', color: COLORS.textMuted },
  tabChipTextActive: { color: '#FFFFFF' },
  exportBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.primary, paddingHorizontal: 14, paddingVertical: 6, borderRadius: RADIUS.full },
  exportBtnText: { fontSize: 12, fontWeight: '800', color: '#FFFFFF' },
  metricsRow: { flexDirection: 'row', gap: 10, marginTop: SPACING.md },
  metricBox: { flex: 1, backgroundColor: COLORS.surfaceAlt, padding: 10, borderRadius: RADIUS.md, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  metricBoxAlert: { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5' },
  metricVal: { fontSize: 18, fontWeight: '800', color: COLORS.textMain },
  metricLabel: { fontSize: 11, color: COLORS.textMuted, marginTop: 2, fontWeight: '600' },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontSize: 13, fontWeight: '800', color: COLORS.textMain },
  listContent: { padding: SPACING.md, paddingBottom: 60 },
  emptyBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: COLORS.textMain, marginTop: SPACING.md },
  emptyDesc: { fontSize: 14, color: COLORS.textMuted, textAlign: 'center', marginTop: 4, maxWidth: 280 },
  card: { backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, padding: SPACING.md, marginBottom: SPACING.md, borderWidth: 1, borderColor: COLORS.border, ...SHADOWS.card },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: RADIUS.full },
  badgeText: { fontSize: 11, fontWeight: '800' },
  timeText: { fontSize: 12, color: COLORS.textMuted, fontWeight: '500' },
  eventText: { fontSize: 15, fontWeight: '700', color: COLORS.textMain, marginBottom: 4 },
  detailsText: { fontSize: 13, color: COLORS.textMuted, lineHeight: 18 },
});
