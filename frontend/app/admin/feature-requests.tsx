import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Alert,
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
  FeatureRequestPriority,
  FeatureRequestHistoryItem,
  STATUS_LABELS,
  FEATURE_CATEGORIES,
  FEATURE_PRIORITIES,
  fetchAllFeatureRequests,
  updateFeatureRequestStatus,
  fetchFeatureRequestHistory,
} from '@/lib/featureRequests';
import { useToast } from '@/components/ui/ToastProvider';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function AdminFeatureRequestsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast } = useToast();
  const { user, profile } = useAuth();
  const { activeOrgId, activeOrg } = useActiveOrganization();
  const targetOrgId = activeOrgId || activeOrg?.id || DEFAULT_ORGANIZATION_ID;
  const targetOrgName = activeOrg?.name || 'Suffah Digital Madrasa';

  const isAdmin =
    profile?.role === 'admin' ||
    profile?.role === 'super_admin' ||
    profile?.role === 'teacher';

  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState<FeatureRequest[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<FeatureRequestStatus | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<FeatureRequestCategory | 'all'>('all');
  const [priorityFilter, setPriorityFilter] = useState<FeatureRequestPriority | 'all'>('all');

  // Selected Request Detail Modal
  const [selectedRequest, setSelectedRequest] = useState<FeatureRequest | null>(null);
  const [historyItems, setHistoryItems] = useState<FeatureRequestHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Admin Action State
  const [actionStatus, setActionStatus] = useState<FeatureRequestStatus>('under_review');
  const [adminResponseInput, setAdminResponseInput] = useState('');
  const [adminNotesInput, setAdminNotesInput] = useState('');
  const [actionPriority, setActionPriority] = useState<FeatureRequestPriority>('normal');
  const [updating, setUpdating] = useState(false);

  // Full-screen image preview
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const loadRequests = useCallback(
    async (isInitial = true) => {
      if (isInitial) setLoading(true);
      try {
        const data = await fetchAllFeatureRequests(targetOrgId);
        setRequests(data);
      } catch (err) {
        console.warn('[AdminFeatureRequests] Error loading requests:', err);
      } finally {
        if (isInitial) setLoading(false);
      }
    },
    [targetOrgId]
  );

  useEffect(() => {
    loadRequests(true);
  }, [loadRequests]);

  const { refreshing, onRefresh } = usePullToRefresh(async () => {
    await loadRequests(false);
  });

  const handleOpenDetail = async (req: FeatureRequest) => {
    setSelectedRequest(req);
    setActionStatus(req.status);
    setActionPriority(req.priority || 'normal');
    setAdminResponseInput(req.adminResponse || '');
    setAdminNotesInput(req.adminNotes || '');
    setLoadingHistory(true);
    try {
      const history = await fetchFeatureRequestHistory(req.id);
      setHistoryItems(history);
    } catch (err) {
      console.warn('[AdminFeatureRequests] History error:', err);
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleApplyUpdate = async () => {
    if (!selectedRequest || !user?.uid) return;

    Alert.alert(
      'Confirm Status Update',
      `Are you sure you want to change this request to "${STATUS_LABELS[actionStatus]?.en || actionStatus}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Apply & Notify',
          style: 'default',
          onPress: async () => {
            setUpdating(true);
            try {
              await updateFeatureRequestStatus(
                selectedRequest.id,
                actionStatus,
                user.uid,
                profile?.name || 'Administrator',
                profile?.role || 'admin',
                selectedRequest.status,
                adminResponseInput.trim() || undefined,
                adminResponseInput.trim() || undefined,
                adminNotesInput.trim() || undefined,
                actionPriority
              );

              // Update local state
              setRequests((prev) =>
                prev.map((r) =>
                  r.id === selectedRequest.id
                    ? {
                        ...r,
                        status: actionStatus,
                        priority: actionPriority,
                        adminResponse: adminResponseInput.trim() || r.adminResponse,
                        adminNotes: adminNotesInput.trim() || r.adminNotes,
                      }
                    : r
                )
              );

              setSelectedRequest(null);
              showToast({ type: 'success', message: 'Feature request status updated and user notified.' });
            } catch (err: any) {
              Alert.alert('Update Failed', err?.message || 'Could not update status.');
            } finally {
              setUpdating(false);
            }
          },
        },
      ]
    );
  };

  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
      const q = searchQuery.toLowerCase().trim();
      const matchSearch =
        q === '' ||
        req.title.toLowerCase().includes(q) ||
        req.description.toLowerCase().includes(q) ||
        (req.userName && req.userName.toLowerCase().includes(q)) ||
        (req.problem && req.problem.toLowerCase().includes(q)) ||
        req.userId.toLowerCase().includes(q);

      const matchStatus = statusFilter === 'all' || req.status === statusFilter;
      const matchCategory = categoryFilter === 'all' || req.category === categoryFilter;
      const matchPriority = priorityFilter === 'all' || req.priority === priorityFilter;

      return matchSearch && matchStatus && matchCategory && matchPriority;
    });
  }, [requests, searchQuery, statusFilter, categoryFilter, priorityFilter]);

  const stats = useMemo(() => {
    const total = requests.length;
    const pending = requests.filter((r) => r.status === 'pending' || (r.status as any) === 'new').length;
    const underReview = requests.filter((r) => r.status === 'under_review').length;
    const approved = requests.filter((r) => r.status === 'approved').length;
    const inDev = requests.filter((r) => r.status === 'in_development').length;
    const completed = requests.filter((r) => r.status === 'completed').length;
    const rejected = requests.filter((r) => r.status === 'rejected').length;
    return { total, pending, underReview, approved, inDev, completed, rejected };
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

  if (!isAdmin) {
    return (
      <View style={[styles.container, { paddingTop: insets.top, justifyContent: 'center', alignItems: 'center', padding: 24 }]}>
        <Ionicons name="lock-closed" size={48} color="#DC2626" />
        <Text style={[styles.cardTitle, { marginTop: 16, fontSize: 18 }]}>Administrator Access Required</Text>
        <Text style={[styles.descriptionText, { textAlign: 'center', marginTop: 8 }]}>
          Only authorized madrasa administrators and teachers can review feature suggestions and change development statuses.
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Return to settings"
          style={[styles.filterChipActive, { marginTop: 20, paddingHorizontal: 20, paddingVertical: 10 }]}
          onPress={() => goBackOrReplace(router, '/settings' as any)}
        >
          <Text style={styles.filterChipTextActive}>Return to Settings</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Top Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => goBackOrReplace(router, '/settings' as any)}
          style={styles.backBtn}
          accessibilityLabel="Back"
          accessibilityRole="button"
        >
          <Ionicons name="arrow-back" size={22} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>Feature Requests Portal</Text>
          <Text style={styles.headerSubtitle}>انتظامی جائزہ اور تجاویز کا انتظام • {targetOrgName}</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<ScreenRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* KPI Counter Cards */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.kpiRow}>
          <View style={[styles.kpiCard, { borderTopColor: '#075B49' }]}>
            <Text style={styles.kpiNumber}>{stats.total}</Text>
            <Text style={styles.kpiLabel}>Total</Text>
          </View>
          <View style={[styles.kpiCard, { borderTopColor: '#F59E0B' }]}>
            <Text style={[styles.kpiNumber, { color: '#D97706' }]}>{stats.pending}</Text>
            <Text style={styles.kpiLabel}>Pending</Text>
          </View>
          <View style={[styles.kpiCard, { borderTopColor: '#3B82F6' }]}>
            <Text style={[styles.kpiNumber, { color: '#2563EB' }]}>{stats.underReview}</Text>
            <Text style={styles.kpiLabel}>Under Review</Text>
          </View>
          <View style={[styles.kpiCard, { borderTopColor: '#10B981' }]}>
            <Text style={[styles.kpiNumber, { color: '#059669' }]}>{stats.approved}</Text>
            <Text style={styles.kpiLabel}>Approved</Text>
          </View>
          <View style={[styles.kpiCard, { borderTopColor: '#8B5CF6' }]}>
            <Text style={[styles.kpiNumber, { color: '#7C3AED' }]}>{stats.inDev}</Text>
            <Text style={styles.kpiLabel}>In Dev</Text>
          </View>
          <View style={[styles.kpiCard, { borderTopColor: '#16A34A' }]}>
            <Text style={[styles.kpiNumber, { color: '#16A34A' }]}>{stats.completed}</Text>
            <Text style={styles.kpiLabel}>Completed</Text>
          </View>
          <View style={[styles.kpiCard, { borderTopColor: '#EF4444' }]}>
            <Text style={[styles.kpiNumber, { color: '#DC2626' }]}>{stats.rejected}</Text>
            <Text style={styles.kpiLabel}>Rejected</Text>
          </View>
        </ScrollView>

        {/* Search Bar */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={COLORS.textSecondary} style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by title, student name, description..."
            placeholderTextColor={COLORS.textTertiary}
            value={searchQuery}
            onChangeText={setSearchQuery}
            clearButtonMode="while-editing"
          />
          {searchQuery.trim().length > 0 && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              onPress={() => setSearchQuery('')}
            >
              <Ionicons name="close-circle" size={18} color={COLORS.textTertiary} />
            </TouchableOpacity>
          )}
        </View>

        {/* Status Filters */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
          <TouchableOpacity
            accessibilityRole="tab"
            accessibilityLabel={`All statuses, ${requests.length} requests`}
            accessibilityState={{ selected: statusFilter === 'all' }}
            style={[styles.filterChip, statusFilter === 'all' && styles.filterChipActive]}
            onPress={() => setStatusFilter('all')}
          >
            <Text style={[styles.filterChipText, statusFilter === 'all' && styles.filterChipTextActive]}>
              All Statuses ({requests.length})
            </Text>
          </TouchableOpacity>
          {(Object.keys(STATUS_LABELS) as FeatureRequestStatus[]).map((st) => {
            const meta = STATUS_LABELS[st];
            const active = statusFilter === st;
            const count = requests.filter((r) => r.status === st || (st === 'pending' && (r.status as any) === 'new')).length;
            return (
              <TouchableOpacity
                key={st}
                accessibilityRole="tab"
                accessibilityLabel={`Filter status ${meta.en}, ${count}`}
                accessibilityState={{ selected: active }}
                style={[
                  styles.filterChip,
                  active && { backgroundColor: meta.bg, borderColor: meta.color },
                ]}
                onPress={() => setStatusFilter(active ? 'all' : st)}
              >
                <View style={[styles.statusDot, { backgroundColor: meta.color }]} />
                <Text style={[styles.filterChipText, active && { color: meta.color, fontWeight: '700' }]}>
                  {meta.en} ({count})
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Category Filters */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
          <TouchableOpacity
            accessibilityRole="tab"
            accessibilityLabel="All categories"
            accessibilityState={{ selected: categoryFilter === 'all' }}
            style={[styles.catChip, categoryFilter === 'all' && styles.catChipActive]}
            onPress={() => setCategoryFilter('all')}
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
                accessibilityRole="tab"
                accessibilityLabel={`Filter category ${cat}`}
                accessibilityState={{ selected: active }}
                style={[styles.catChip, active && styles.catChipActive]}
                onPress={() => setCategoryFilter(active ? 'all' : cat)}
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
            <ActivityIndicator size="large" color="#075B49" />
            <Text style={styles.loaderText}>Loading feature requests...</Text>
          </View>
        ) : filteredRequests.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Ionicons name="documents-outline" size={44} color="#94A3B8" />
            <Text style={styles.emptyTitle}>No Requests Match Filters</Text>
            <Text style={styles.emptySubtitle}>
              Try clearing search terms or selecting another category/status.
            </Text>
          </View>
        ) : (
          <View style={styles.listWrap}>
            {filteredRequests.map((req) => {
              const statusMeta = STATUS_LABELS[req.status] || STATUS_LABELS.pending;

              return (
                <TouchableOpacity
                  key={req.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Review feature request: ${req.title}, status ${statusMeta.en}`}
                  style={styles.card}
                  onPress={() => handleOpenDetail(req)}
                  activeOpacity={0.75}
                >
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
                        <Text style={styles.submitterText}>
                          By: <Text style={{ fontWeight: '700' }}>{req.userName || 'Student'}</Text>
                        </Text>
                        <Text style={styles.dateText}>{formatDate(req.createdAt)}</Text>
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

                  <Text style={styles.descriptionPreview} numberOfLines={2}>
                    {req.problem ? `Problem: ${req.problem} • ` : ''}
                    {req.description}
                  </Text>

                  {/* Screenshots preview indicator */}
                  {req.screenshots && req.screenshots.length > 0 && (
                    <View style={styles.attachmentBar}>
                      <Ionicons name="image" size={14} color="#075B49" />
                      <Text style={styles.attachmentText}>{req.screenshots.length} screenshot(s) attached</Text>
                    </View>
                  )}

                  {/* Admin notes preview indicator */}
                  {req.adminNotes ? (
                    <View style={styles.internalNoteBar}>
                      <Ionicons name="lock-closed" size={12} color="#92400E" />
                      <Text style={styles.internalNoteText} numberOfLines={1}>
                        Internal: {req.adminNotes}
                      </Text>
                    </View>
                  ) : null}

                  <View style={styles.cardFooterAction}>
                    <Text style={styles.cardFooterActionText}>Review & Change Status</Text>
                    <Ionicons name="chevron-forward" size={14} color="#075B49" />
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Selected Request Detail & Review Modal */}
      <Modal
        visible={selectedRequest !== null}
        animationType="slide"
        transparent={false}
        onRequestClose={() => setSelectedRequest(null)}
      >
        {selectedRequest && (
          <View style={[styles.modalContainer, { paddingTop: insets.top }]}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Close feature request review"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                onPress={() => setSelectedRequest(null)}
                style={styles.backBtn}
              >
                <Ionicons name="close" size={22} color={COLORS.textPrimary} />
              </TouchableOpacity>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalHeaderTitle}>Review Feature Request</Text>
                <Text style={styles.modalHeaderSub}>ID: {selectedRequest.id}</Text>
              </View>
            </View>

            <ScrollView contentContainerStyle={styles.modalScroll} showsVerticalScrollIndicator={false}>
              {/* Request Overview Card */}
              <View style={styles.modalCard}>
                <Text style={styles.modalTitle}>{selectedRequest.title}</Text>
                <View style={[styles.metaRow, { marginTop: 6 }]}>
                  <View style={styles.catBadge}>
                    <Text style={styles.catBadgeText}>{selectedRequest.category}</Text>
                  </View>
                  <Text style={styles.submitterText}>
                    From: <Text style={{ fontWeight: '700' }}>{selectedRequest.userName || 'Student'}</Text> ({selectedRequest.userEmail || 'No email'})
                  </Text>
                  <Text style={styles.dateText}>{formatDate(selectedRequest.createdAt)}</Text>
                </View>

                {selectedRequest.problem ? (
                  <View style={styles.problemBox}>
                    <Text style={styles.problemLabel}>Problem Statement:</Text>
                    <Text style={styles.problemText}>{selectedRequest.problem}</Text>
                  </View>
                ) : null}

                <View style={{ marginTop: 10 }}>
                  <Text style={styles.problemLabel}>Detailed Description:</Text>
                  <Text style={styles.descriptionText}>{selectedRequest.description}</Text>
                </View>

                {selectedRequest.expectedSolution ? (
                  <View style={styles.solutionBox}>
                    <Text style={styles.solutionLabel}>Student Proposed Solution:</Text>
                    <Text style={styles.solutionText}>{selectedRequest.expectedSolution}</Text>
                  </View>
                ) : null}

                {/* Screenshots */}
                {selectedRequest.screenshots && selectedRequest.screenshots.length > 0 && (
                  <View style={{ marginTop: 12 }}>
                    <Text style={styles.problemLabel}>
                      Attached Screenshots ({selectedRequest.screenshots.length}):
                    </Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
                      {selectedRequest.screenshots.map((url, i) => (
                        <TouchableOpacity
                          key={i}
                          accessibilityRole="button"
                          accessibilityLabel={`Preview attached screenshot ${i + 1}`}
                          style={styles.screenshotItem}
                          onPress={() => setPreviewImage(url)}
                        >
                          <Image source={{ uri: url }} style={styles.screenshotImg} contentFit="cover" cachePolicy="memory-disk" accessibilityLabel="Submitted screenshot" />
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                )}
              </View>

              {/* Administrative Actions Form */}
              <View style={[styles.modalCard, { borderTopWidth: 4, borderTopColor: '#075B49' }]}>
                <Text style={[styles.modalTitle, { fontSize: 16, marginBottom: 12 }]}>
                  Administrative Controls & Status Transition
                </Text>

                {/* Status Dropdown / Pills */}
                <Text style={styles.label}>Set Lifecycle Status:</Text>
                <View style={styles.statusPillsWrap}>
                  {(Object.keys(STATUS_LABELS) as FeatureRequestStatus[]).map((st) => {
                    const active = actionStatus === st;
                    const meta = STATUS_LABELS[st];
                    return (
                      <TouchableOpacity
                        key={st}
                        accessibilityRole="radio"
                        accessibilityLabel={`Set status ${meta.en}`}
                        accessibilityState={{ selected: active }}
                        style={[
                          styles.statusActionPill,
                          active && { backgroundColor: meta.bg, borderColor: meta.color, borderWidth: 2 },
                        ]}
                        onPress={() => setActionStatus(st)}
                      >
                        <View style={[styles.statusDot, { backgroundColor: meta.color }]} />
                        <Text style={[styles.statusActionPillText, active && { color: meta.color, fontWeight: '800' }]}>
                          {meta.en}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Priority Assignment */}
                <Text style={[styles.label, { marginTop: 14 }]}>Assigned Priority:</Text>
                <View style={styles.priorityRow}>
                  {FEATURE_PRIORITIES.map((p) => {
                    const active = actionPriority === p;
                    return (
                      <TouchableOpacity
                        key={p}
                        accessibilityRole="radio"
                        accessibilityLabel={`Set priority ${p}`}
                        accessibilityState={{ selected: active }}
                        style={[
                          styles.priorityBtn,
                          active && { backgroundColor: '#075B49', borderColor: '#075B49' },
                        ]}
                        onPress={() => setActionPriority(p)}
                      >
                        <Text style={[styles.priorityBtnText, active && { color: '#FFFFFF', fontWeight: '800' }]}>
                          {p.toUpperCase()}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* User-Visible Administrative Response */}
                <Text style={[styles.label, { marginTop: 14 }]}>
                  Official Response to Student (Visible to User):
                </Text>
                <Text style={styles.hintText}>
                  This message will appear in the student&apos;s portal and trigger a push notification.
                </Text>
                <TextInput
                  style={[styles.input, styles.textArea, { minHeight: 80 }]}
                  placeholder="e.g. JazakAllah Khair! We have scheduled this for next week's update..."
                  placeholderTextColor={COLORS.textTertiary}
                  value={adminResponseInput}
                  onChangeText={setAdminResponseInput}
                  multiline
                  textAlignVertical="top"
                />

                {/* Internal Admin Notes (Private) */}
                <Text style={[styles.label, { marginTop: 14 }]}>
                  Internal Notes (Private to Madrasa Admin):
                </Text>
                <Text style={styles.hintText}>
                  These notes are NEVER visible to the student or exposed in user queries.
                </Text>
                <TextInput
                  style={[styles.input, styles.textArea, { minHeight: 60, backgroundColor: '#FFFBEB' }]}
                  placeholder="e.g. Checked with dev team, requires backend audio cache enhancement..."
                  placeholderTextColor={COLORS.textTertiary}
                  value={adminNotesInput}
                  onChangeText={setAdminNotesInput}
                  multiline
                  textAlignVertical="top"
                />

                {/* Save Changes Button */}
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Update status and notify submitter"
                  accessibilityState={{ disabled: updating, busy: updating }}
                  style={[styles.submitButton, updating && styles.submitButtonDisabled]}
                  onPress={handleApplyUpdate}
                  disabled={updating}
                >
                  {updating ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                      <Text style={styles.submitButtonText}>Update Status & Notify Submitter</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>

              {/* Status History Timeline */}
              <View style={styles.modalCard}>
                <Text style={[styles.modalTitle, { fontSize: 15, marginBottom: 8 }]}>
                  Lifecycle Audit Trail ({historyItems.length})
                </Text>
                {loadingHistory ? (
                  <ActivityIndicator size="small" color="#075B49" />
                ) : historyItems.length === 0 ? (
                  <Text style={styles.dateText}>No history records yet.</Text>
                ) : (
                  historyItems.map((h, i) => (
                    <View key={h.id || i} style={styles.historyRow}>
                      <View style={styles.historyDot} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.historyText}>
                          Changed to <Text style={{ fontWeight: '700' }}>{h.newStatus}</Text> by {h.changedByName} ({h.changedByRole})
                        </Text>
                        {h.userVisibleMessage ? (
                          <Text style={styles.historyMsg}>{h.userVisibleMessage}</Text>
                        ) : null}
                        <Text style={styles.historyTime}>{formatDate(h.timestamp)}</Text>
                      </View>
                    </View>
                  ))
                )}
              </View>

              <View style={{ height: 40 }} />
            </ScrollView>
          </View>
        )}
      </Modal>

      {/* Full-Screen Image Preview Modal */}
      <Modal visible={previewImage !== null} transparent onRequestClose={() => setPreviewImage(null)}>
        <View style={styles.imgModalBackdrop}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Close full-screen screenshot preview"
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={styles.imgCloseBtn}
            onPress={() => setPreviewImage(null)}
          >
            <Ionicons name="close" size={28} color="#FFFFFF" />
          </TouchableOpacity>
          {previewImage && (
            <Image source={{ uri: previewImage }} style={styles.fullImgPreview} contentFit="contain" cachePolicy="memory-disk" accessibilityLabel="Screenshot preview" />
          )}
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
  scrollContent: {
    padding: 16,
  },
  kpiRow: {
    gap: 8,
    paddingBottom: 12,
  },
  kpiCard: {
    width: 90,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 10,
    alignItems: 'center',
    borderTopWidth: 3,
    ...SHADOWS.sm,
  },
  kpiNumber: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  kpiLabel: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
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
    marginBottom: 10,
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
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 10,
  },
  emptySubtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 6,
  },
  listWrap: {
    marginTop: 8,
    gap: 10,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E7E4DA',
    ...SHADOWS.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 6,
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
  submitterText: {
    fontSize: 11,
    color: COLORS.textSecondary,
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
  descriptionPreview: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 18,
    marginTop: 4,
  },
  attachmentBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
  },
  attachmentText: {
    fontSize: 11,
    color: '#075B49',
    fontWeight: '600',
  },
  internalNoteBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginTop: 6,
  },
  internalNoteText: {
    fontSize: 11,
    color: '#92400E',
    fontWeight: '600',
  },
  cardFooterAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F0ECE1',
    gap: 4,
  },
  cardFooterActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#075B49',
  },
  modalContainer: {
    flex: 1,
    backgroundColor: '#F7F5EF',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E7E4DA',
  },
  modalHeaderTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  modalHeaderSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  modalScroll: {
    padding: 16,
    gap: 14,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E7E4DA',
    ...SHADOWS.sm,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  problemBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: 8,
    padding: 10,
    marginTop: 10,
    borderLeftWidth: 3,
    borderLeftColor: '#F59E0B',
  },
  problemLabel: {
    fontSize: 12,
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
    color: COLORS.textPrimary,
    lineHeight: 18,
    marginTop: 4,
  },
  solutionBox: {
    backgroundColor: '#F0FDF4',
    borderRadius: 8,
    padding: 10,
    marginTop: 10,
    borderLeftWidth: 3,
    borderLeftColor: '#10B981',
  },
  solutionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#075B49',
    marginBottom: 2,
  },
  solutionText: {
    fontSize: 12,
    color: '#064E3B',
    lineHeight: 16,
  },
  screenshotItem: {
    width: 90,
    height: 90,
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
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  hintText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginBottom: 6,
  },
  statusPillsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  statusActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E7E4DA',
  },
  statusActionPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  priorityRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  priorityBtn: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E7E4DA',
  },
  priorityBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E7E4DA',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  textArea: {
    lineHeight: 20,
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#075B49',
    borderRadius: 12,
    paddingVertical: 14,
    marginTop: 16,
    ...SHADOWS.md,
  },
  submitButtonDisabled: {
    opacity: 0.65,
  },
  submitButtonText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F0ECE1',
    gap: 10,
  },
  historyDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#075B49',
    marginTop: 5,
  },
  historyText: {
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  historyMsg: {
    fontSize: 11,
    color: '#075B49',
    marginTop: 2,
    fontStyle: 'italic',
  },
  historyTime: {
    fontSize: 10,
    color: COLORS.textTertiary,
    marginTop: 2,
  },
  imgModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  imgCloseBtn: {
    position: 'absolute',
    top: 50,
    right: 20,
    zIndex: 10,
    padding: 8,
  },
  fullImgPreview: {
    width: '95%',
    height: '80%',
  },
});
