import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Dimensions,
  Platform,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING, SHADOWS, TYPOGRAPHY } from '@/constants/theme';
import { ScreenRefreshControl } from '@/components/ui';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { useAuth } from '@/context/AuthContext';
import { useActiveOrganization, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import { goBackOrReplace } from '@/lib/navigation';
import {
  FeatureRequest,
  FeatureRequestStatus,
  FeatureRequestCategory,
  STATUS_LABELS,
  FEATURE_CATEGORIES,
  fetchUserFeatureRequests,
} from '@/lib/featureRequests';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function FeatureRequestsPortalScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, profile } = useAuth();
  const { activeOrgId, activeOrg } = useActiveOrganization();
  const targetOrgId = activeOrgId || activeOrg?.id || DEFAULT_ORGANIZATION_ID;

  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState<FeatureRequest[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<FeatureRequestStatus | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<FeatureRequestCategory | 'all'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadRequests = useCallback(
    async (isInitial = true) => {
      if (!user?.uid) {
        setLoading(false);
        return;
      }
      if (isInitial) setLoading(true);
      try {
        const data = await fetchUserFeatureRequests(user.uid, targetOrgId);
        setRequests(data);
      } catch (err) {
        console.warn('[FeatureRequests] Error loading user requests:', err);
      } finally {
        if (isInitial) setLoading(false);
      }
    },
    [user?.uid, targetOrgId]
  );

  useEffect(() => {
    loadRequests(true);
  }, [loadRequests]);

  const { refreshing, onRefresh } = usePullToRefresh(async () => {
    await loadRequests(false);
  });

  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
      const matchSearch =
        searchQuery.trim() === '' ||
        req.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        req.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (req.problem && req.problem.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchStatus = statusFilter === 'all' || req.status === statusFilter;
      const matchCategory = categoryFilter === 'all' || req.category === categoryFilter;

      return matchSearch && matchStatus && matchCategory;
    });
  }, [requests, searchQuery, statusFilter, categoryFilter]);

  const stats = useMemo(() => {
    const total = requests.length;
    const pending = requests.filter((r) => r.status === 'pending' || (r.status as any) === 'new').length;
    const inProgress = requests.filter((r) => r.status === 'in_development' || r.status === 'approved' || r.status === 'under_review').length;
    const completed = requests.filter((r) => r.status === 'completed').length;
    return { total, pending, inProgress, completed };
  }, [requests]);

  const formatDate = (val: any) => {
    if (!val) return '';
    try {
      const date = val?.toDate ? val.toDate() : new Date(val);
      return date.toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return '';
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Top Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => goBackOrReplace(router, '/settings' as any)}
          style={styles.backBtn}
          accessibilityLabel="Back to Settings"
          accessibilityRole="button"
        >
          <Ionicons name="arrow-back" size={22} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>My Feature Requests</Text>
          <Text style={styles.headerSubtitle}>میری تجاویز اور بہتری کی درخواستیں</Text>
        </View>
        <TouchableOpacity
          onPress={() => router.push('/feature-requests/new' as any)}
          style={styles.headerAddBtn}
          accessibilityLabel="Request New Feature"
          accessibilityRole="button"
        >
          <Ionicons name="add" size={22} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<ScreenRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Metric Cards Row */}
        <View style={styles.statsRow}>
          <View style={[styles.statCard, { borderLeftColor: COLORS.primary }]}>
            <Text style={styles.statNumber}>{stats.total}</Text>
            <Text style={styles.statLabel}>Total Ideas</Text>
          </View>
          <View style={[styles.statCard, { borderLeftColor: '#F59E0B' }]}>
            <Text style={[styles.statNumber, { color: '#D97706' }]}>{stats.pending}</Text>
            <Text style={styles.statLabel}>Pending</Text>
          </View>
          <View style={[styles.statCard, { borderLeftColor: '#7C3AED' }]}>
            <Text style={[styles.statNumber, { color: '#7C3AED' }]}>{stats.inProgress}</Text>
            <Text style={styles.statLabel}>Active</Text>
          </View>
          <View style={[styles.statCard, { borderLeftColor: '#10B981' }]}>
            <Text style={[styles.statNumber, { color: '#059669' }]}>{stats.completed}</Text>
            <Text style={styles.statLabel}>Completed</Text>
          </View>
        </View>

        {/* Hero Banner CTA */}
        <View style={styles.ctaBanner}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.ctaBannerTitle}>Have an Idea or Found a Problem?</Text>
            <Text style={styles.ctaBannerSubtitle}>
              Help us craft a better Suffah learning experience for your Madrasa.
            </Text>
          </View>
          <TouchableOpacity
            style={styles.ctaButton}
            onPress={() => router.push('/feature-requests/new' as any)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Submit a new feature idea"
          >
            <Ionicons name="bulb-outline" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
            <Text style={styles.ctaButtonText}>Submit Idea</Text>
          </TouchableOpacity>
        </View>

        {/* Search Bar */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={COLORS.textSecondary} style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by title or description..."
            placeholderTextColor={COLORS.textTertiary}
            value={searchQuery}
            onChangeText={setSearchQuery}
            clearButtonMode="while-editing"
            accessibilityLabel="Search feature requests"
          />
          {searchQuery.trim().length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')} accessibilityRole="button" accessibilityLabel="Clear feature request search">
              <Ionicons name="close-circle" size={18} color={COLORS.textTertiary} />
            </TouchableOpacity>
          )}
        </View>

        {/* Status Filters */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterScroll}
        >
          <TouchableOpacity
            style={[styles.filterChip, statusFilter === 'all' && styles.filterChipActive]}
            onPress={() => setStatusFilter('all')}
            accessibilityRole="button"
            accessibilityLabel="Filter by all statuses"
            accessibilityState={{ selected: statusFilter === 'all' }}
          >
            <Text style={[styles.filterChipText, statusFilter === 'all' && styles.filterChipTextActive]}>
              All Statuses
            </Text>
          </TouchableOpacity>
          {(Object.keys(STATUS_LABELS) as FeatureRequestStatus[]).map((st) => {
            const meta = STATUS_LABELS[st];
            const active = statusFilter === st;
            return (
              <TouchableOpacity
                key={st}
                style={[
                  styles.filterChip,
                  active && { backgroundColor: meta.bg, borderColor: meta.color },
                ]}
                onPress={() => setStatusFilter(active ? 'all' : st)}
                accessibilityRole="button"
                accessibilityLabel={`Filter by status ${meta.en}`}
                accessibilityState={{ selected: active }}
              >
                <View style={[styles.statusDot, { backgroundColor: meta.color }]} />
                <Text style={[styles.filterChipText, active && { color: meta.color, fontWeight: '700' }]}>
                  {meta.en}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Category Filters */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterScroll}
        >
          <TouchableOpacity
            style={[styles.catChip, categoryFilter === 'all' && styles.catChipActive]}
            onPress={() => setCategoryFilter('all')}
            accessibilityRole="button"
            accessibilityLabel="Filter by all categories"
            accessibilityState={{ selected: categoryFilter === 'all' }}
          >
            <Text style={[styles.catChipText, categoryFilter === 'all' && styles.catChipTextActive]}>
              All Categories
            </Text>
          </TouchableOpacity>
          {FEATURE_CATEGORIES.map((cat) => {
            const active = categoryFilter === cat;
            return (
              <TouchableOpacity
                key={cat}
                style={[styles.catChip, active && styles.catChipActive]}
                onPress={() => setCategoryFilter(active ? 'all' : cat)}
                accessibilityRole="button"
                accessibilityLabel={`Filter by category ${cat}`}
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.catChipText, active && styles.catChipTextActive]}>
                  {cat}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Requests List */}
        {loading ? (
          <View style={styles.loaderWrap}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.loaderText}>Loading your suggestions...</Text>
          </View>
        ) : filteredRequests.length === 0 ? (
          <View style={styles.emptyWrap}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="bulb-outline" size={44} color="#F59E0B" />
            </View>
            <Text style={styles.emptyTitle}>No Feature Requests Found</Text>
            <Text style={styles.emptySubtitle}>
              {searchQuery || statusFilter !== 'all' || categoryFilter !== 'all'
                ? 'Try adjusting your filters or search terms.'
                : 'You have not submitted any feature requests or suggestions yet. Share your ideas with us!'}
            </Text>
            <TouchableOpacity
              style={styles.emptyCta}
              onPress={() => router.push('/feature-requests/new' as any)}
              accessibilityRole="button"
              accessibilityLabel="Create new feature request"
            >
              <Ionicons name="add-circle" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
              <Text style={styles.emptyCtaText}>Create New Request</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.listWrap}>
            {filteredRequests.map((req) => {
              const statusMeta = STATUS_LABELS[req.status] || STATUS_LABELS.pending;
              const isExpanded = expandedId === req.id;

              return (
                <View key={req.id} style={styles.card}>
                  {/* Card Header */}
                  <View style={styles.cardHeader}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={styles.cardTitle}>{req.title}</Text>
                      <View style={styles.metaRow}>
                        <View style={styles.catBadge}>
                          <Text style={styles.catBadgeText}>{req.category}</Text>
                        </View>
                        {req.priority && req.priority !== 'normal' && (
                          <View
                            style={[
                              styles.priorityBadge,
                              {
                                backgroundColor:
                                  req.priority === 'critical' ? '#FEE2E2' : '#FEF3C7',
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.priorityBadgeText,
                                {
                                  color: req.priority === 'critical' ? '#DC2626' : '#D97706',
                                },
                              ]}
                            >
                              {req.priority.toUpperCase()}
                            </Text>
                          </View>
                        )}
                        <Text style={styles.dateText}>
                          {formatDate(req.createdAt)}
                        </Text>
                      </View>
                    </View>
                    <View
                      style={[
                        styles.statusBadge,
                        { backgroundColor: statusMeta.bg, borderColor: statusMeta.color },
                      ]}
                    >
                      <View style={[styles.statusDot, { backgroundColor: statusMeta.color }]} />
                      <Text style={[styles.statusBadgeText, { color: statusMeta.color }]}>
                        {statusMeta.en}
                      </Text>
                    </View>
                  </View>

                  {/* Problem & Description Preview / Details */}
                  {req.problem ? (
                    <View style={styles.problemBox}>
                      <Text style={styles.problemLabel}>Problem Statement:</Text>
                      <Text style={styles.problemText}>{req.problem}</Text>
                    </View>
                  ) : null}

                  <Text
                    style={styles.descriptionText}
                    numberOfLines={isExpanded ? undefined : 3}
                  >
                    {req.description}
                  </Text>

                  {/* Expected Solution (when expanded) */}
                  {isExpanded && req.expectedSolution ? (
                    <View style={styles.solutionBox}>
                      <Text style={styles.solutionLabel}>Proposed Solution:</Text>
                      <Text style={styles.solutionText}>{req.expectedSolution}</Text>
                    </View>
                  ) : null}

                  {/* Screenshots gallery */}
                  {req.screenshots && req.screenshots.length > 0 && (
                    <View style={styles.screenshotsWrap}>
                      <Text style={styles.screenshotSectionTitle}>
                        Attached Screenshots ({req.screenshots.length})
                      </Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        {req.screenshots.map((url, idx) => (
                          <View key={idx} style={styles.screenshotItem}>
                            <Image
                              source={{ uri: url }}
                              style={styles.screenshotImg}
                              contentFit="cover"
                              cachePolicy="memory-disk"
                              accessibilityLabel="Feature request screenshot"
                            />
                          </View>
                        ))}
                      </ScrollView>
                    </View>
                  )}

                  {/* Admin Response Card (if present) */}
                  {req.adminResponse ? (
                    <View style={styles.adminResponseCard}>
                      <View style={styles.adminResponseHeader}>
                        <Ionicons name="chatbubble-ellipses" size={16} color={COLORS.primary} />
                        <Text style={styles.adminResponseTitle}>Madrasa Administration Response</Text>
                        <Text style={styles.adminResponseUrdu}>جواب موصول ہوا</Text>
                      </View>
                      <Text style={styles.adminResponseText}>{req.adminResponse}</Text>
                    </View>
                  ) : null}

                  {/* Toggle expand footer */}
                  <TouchableOpacity
                    style={styles.expandToggle}
                    onPress={() => setExpandedId(isExpanded ? null : req.id)}
                    accessibilityRole="button"
                    accessibilityLabel={isExpanded ? `Collapse details for ${req.title}` : `View full details for ${req.title}`}
                    accessibilityState={{ expanded: isExpanded }}
                  >
                    <Text style={styles.expandToggleText}>
                      {isExpanded ? 'Show Less' : 'View Full Details'}
                    </Text>
                    <Ionicons
                      name={isExpanded ? 'chevron-up' : 'chevron-down'}
                      size={16}
                      color={COLORS.primary}
                    />
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F5EF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E7E4DA',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F0ECE1',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  headerTitleWrap: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  headerSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontFamily: Platform.OS === 'ios' ? 'System' : 'sans-serif',
  },
  headerAddBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    ...SHADOWS.sm,
  },
  scrollContent: {
    padding: 16,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 10,
    borderLeftWidth: 4,
    ...SHADOWS.sm,
  },
  statNumber: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  statLabel: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  ctaBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#075B49',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    ...SHADOWS.sm,
  },
  ctaBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  ctaBannerSubtitle: {
    fontSize: 11,
    color: '#D1FAE5',
    marginTop: 2,
  },
  ctaButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#C6A15B',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  ctaButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#E7E4DA',
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  filterScroll: {
    gap: 8,
    paddingBottom: 8,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E7E4DA',
  },
  filterChipActive: {
    backgroundColor: '#075B49',
    borderColor: '#075B49',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  catChip: {
    backgroundColor: '#F0ECE1',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E7E4DA',
  },
  catChipActive: {
    backgroundColor: '#E0F2FE',
    borderColor: '#38BDF8',
  },
  catChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  catChipTextActive: {
    color: '#0369A1',
  },
  loaderWrap: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  loaderText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 10,
  },
  emptyWrap: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 30,
    alignItems: 'center',
    marginTop: 20,
    ...SHADOWS.sm,
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#FEF3C7',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  emptySubtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
    paddingHorizontal: 16,
  },
  emptyCta: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#075B49',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    marginTop: 18,
  },
  emptyCtaText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  listWrap: {
    marginTop: 12,
    gap: 12,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E7E4DA',
    ...SHADOWS.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    flexWrap: 'wrap',
  },
  catBadge: {
    backgroundColor: '#F0ECE1',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  catBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  priorityBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  priorityBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  dateText: {
    fontSize: 11,
    color: COLORS.textTertiary,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  problemBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: 8,
    padding: 10,
    marginVertical: 6,
    borderLeftWidth: 3,
    borderLeftColor: '#F59E0B',
  },
  problemLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#B45309',
    marginBottom: 2,
  },
  problemText: {
    fontSize: 12,
    color: '#78350F',
    lineHeight: 16,
  },
  descriptionText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 18,
    marginTop: 4,
  },
  solutionBox: {
    backgroundColor: '#F0FDF4',
    borderRadius: 8,
    padding: 10,
    marginTop: 8,
    borderLeftWidth: 3,
    borderLeftColor: '#10B981',
  },
  solutionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#075B49',
    marginBottom: 2,
  },
  solutionText: {
    fontSize: 12,
    color: '#064E3B',
    lineHeight: 16,
  },
  screenshotsWrap: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F0ECE1',
  },
  screenshotSectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 6,
  },
  screenshotItem: {
    width: 80,
    height: 80,
    borderRadius: 8,
    overflow: 'hidden',
    marginRight: 8,
    backgroundColor: '#F0ECE1',
    borderWidth: 1,
    borderColor: '#E7E4DA',
  },
  screenshotImg: {
    width: '100%',
    height: '100%',
  },
  adminResponseCard: {
    backgroundColor: '#F0FDF4',
    borderRadius: 10,
    padding: 12,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderLeftWidth: 4,
    borderLeftColor: '#075B49',
  },
  adminResponseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  adminResponseTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#075B49',
    flex: 1,
  },
  adminResponseUrdu: {
    fontSize: 11,
    color: '#C6A15B',
    fontWeight: '600',
  },
  adminResponseText: {
    fontSize: 13,
    color: '#064E3B',
    lineHeight: 18,
  },
  expandToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 10,
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F7F5EF',
    gap: 4,
  },
  expandToggleText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
});
