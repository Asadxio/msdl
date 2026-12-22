import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  TextInput,
  RefreshControl,
  Modal,
  Linking,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { collection, getDocs, limit, query, orderBy, doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '@/lib/firebase';
import { COLORS, SPACING, RADIUS, SHADOWS } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { hasSuperAdminAuthority } from '@/lib/founderPolicy';
import { Organization, setActiveOrganizationId, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import { useToast } from '@/components/ui/ToastProvider';
import { goBackOrReplace } from '@/lib/navigation';

interface MadrasaLead {
  id: string;
  madrasa_name: string;
  contact_name: string;
  whatsapp_number: string;
  whatsapp_digits?: string;
  city_country: string;
  approx_students?: string;
  notes?: string;
  source_page?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  status?: 'new' | 'contacted' | 'converted';
  created_at_ms?: number;
}

export default function SuperAdminOrganizationsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast } = useToast();
  const { user, profile, customClaims } = useAuth();

  const isSuperAdmin = hasSuperAdminAuthority({
    emailVerified: user?.emailVerified,
    customClaims,
    profileRole: profile?.role,
    profileStatus: profile?.status,
  });

  const [activeTab, setActiveTab] = useState<'organizations' | 'leads'>('organizations');
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [leads, setLeads] = useState<MadrasaLead[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [search, setSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending_fee' | 'active' | 'suspended' | 'archived'>('all');

  // Status Action Modal State
  const [selectedOrg, setSelectedOrg] = useState<Organization | null>(null);
  const [actionModalVisible, setActionModalVisible] = useState<boolean>(false);
  const [actionReason, setActionReason] = useState<string>('');
  const [actionLoading, setActionLoading] = useState<boolean>(false);

  // Manual Payment & Quota Modal State
  const [paymentModalVisible, setPaymentModalVisible] = useState<boolean>(false);
  const [paymentReference, setPaymentReference] = useState<string>('');
  const [paymentStatusChoice, setPaymentStatusChoice] = useState<'received' | 'waived' | 'not_required' | 'pending'>('received');
  const [editStudentLimit, setEditStudentLimit] = useState<string>('10000');
  const [editTeacherLimit, setEditTeacherLimit] = useState<string>('500');
  const [editPlanId, setEditPlanId] = useState<string>('full');
  const [paymentActionLoading, setPaymentActionLoading] = useState<boolean>(false);

  const fetchOrganizations = useCallback(async () => {
    try {
      setLoading(true);
      const [orgsSnap, leadsSnap] = await Promise.all([
        getDocs(query(collection(db, 'organizations'), orderBy('created_at', 'desc'), limit(200))),
        getDocs(query(collection(db, 'madrasa_leads'), orderBy('created_at_ms', 'desc'), limit(100))).catch(() => null),
      ]);
      const list: Organization[] = [];
      orgsSnap.forEach((d) => {
        list.push({ id: d.id, ...d.data() } as Organization);
      });
      setOrganizations(list);
      if (leadsSnap) {
        const leadList: MadrasaLead[] = [];
        leadsSnap.forEach((d) => {
          leadList.push({ id: d.id, ...(d.data() as any) } as MadrasaLead);
        });
        setLeads(leadList);
      }
    } catch (err: any) {
      console.error('[OrganizationsScreen] Fetch failed:', err);
      Alert.alert('Load Failed', 'Could not load institutions list.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!isSuperAdmin) {
      Alert.alert('Access Denied', 'Only Platform Super Admins can manage institutions.');
      router.replace('/more');
      return;
    }
    fetchOrganizations();
  }, [isSuperAdmin, fetchOrganizations, router]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchOrganizations();
  };

  const handleUpdateStatus = async (newStatus: 'active' | 'suspended' | 'archived') => {
    if (!selectedOrg) return;

    try {
      setActionLoading(true);
      const updateCall = httpsCallable(functions, 'updateOrganizationStatus');
      await updateCall({
        organization_id: selectedOrg.id,
        status: newStatus,
        reason: actionReason.trim() || undefined,
      });

      showToast({ type: 'success', message: `Organization '${selectedOrg.name}' is now ${newStatus}.` });
      setActionModalVisible(false);
      setSelectedOrg(null);
      setActionReason('');
      await fetchOrganizations();
    } catch (err: any) {
      console.error('[OrganizationsScreen] Update status failed:', err);
      Alert.alert('Action Failed', err?.message || 'Could not update status.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleOpenPaymentModal = (org: Organization) => {
    setSelectedOrg(org);
    setPaymentReference(org.payment_reference || '');
    setPaymentStatusChoice((org.payment_status as any) || 'received');
    setEditStudentLimit(String(org.student_limit || 10000));
    setEditTeacherLimit(String(org.teacher_limit || 500));
    setEditPlanId(org.plan_id || 'full');
    setPaymentModalVisible(true);
  };

  const handleRecordPayment = async () => {
    if (!selectedOrg) return;
    const finalRef = paymentReference.trim() || `OWNER-${paymentStatusChoice.toUpperCase()}-${new Date().toISOString().slice(0, 10)}`;

    try {
      setPaymentActionLoading(true);
      const recordCall = httpsCallable(functions, 'recordManualPayment');
      await recordCall({
        organization_id: selectedOrg.id,
        payment_reference: finalRef,
        payment_status: paymentStatusChoice,
        plan_id: editPlanId.trim() || 'full',
        student_limit: parseInt(editStudentLimit, 10) || 10000,
        teacher_limit: parseInt(editTeacherLimit, 10) || 500,
        activate_now: paymentStatusChoice !== 'pending',
      });

      showToast({
        type: paymentStatusChoice === 'pending' ? 'info' : 'success',
        message:
          paymentStatusChoice === 'pending'
            ? `'${selectedOrg.name}' marked fee pending.`
            : `'${selectedOrg.name}' marked paid (${paymentStatusChoice}) and activated.`,
      });
      setPaymentModalVisible(false);
      setSelectedOrg(null);
      await fetchOrganizations();
    } catch (err: any) {
      console.error('[OrganizationsScreen] Record payment failed:', err);
      Alert.alert('Failed', err?.message || 'Could not record payment.');
    } finally {
      setPaymentActionLoading(false);
    }
  };

  const openWhatsAppMessage = async (rawPhone: string, msg: string) => {
    const clean = (rawPhone || '').replace(/\D/g, '');
    const digits = clean.length === 10 ? `91${clean}` : clean;
    if (digits.length < 10) return false;
    const webUrl = `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
    await Linking.openURL(webUrl).catch(() => Alert.alert('WhatsApp Unavailable', `Call/WhatsApp: +${digits}`));
    return true;
  };

  const handleContactOrgAdmin = async (org: Organization) => {
    const sent = await openWhatsAppMessage(
      org.whatsapp_contact || org.phone || '',
      `Assalamu Alaikum ${org.name} Admin,\n\nThis is the Suffah Platform Owner team following up on your Madrasa workspace (${org.id}) activation.`
    );
    if (sent) return;
    if (org.email) {
      await Linking.openURL(`mailto:${org.email}?subject=${encodeURIComponent(`Suffah Madrasa Activation - ${org.name}`)}`).catch(() => {});
      return;
    }
    Alert.alert('No Contact Info', `${org.name} has not provided a phone number or email.`);
  };

  const handleUpdateLeadStatus = async (lead: MadrasaLead, nextStatus: 'contacted' | 'converted') => {
    try {
      await updateDoc(doc(db, 'madrasa_leads', lead.id), {
        status: nextStatus,
        updated_at: serverTimestamp(),
      });
      setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, status: nextStatus } : l)));
    } catch (err: any) {
      Alert.alert('Update Failed', err?.message || 'Could not update lead status.');
    }
  };

  const handleSwitchTenant = async (org: Organization) => {
    await setActiveOrganizationId(org.id);
    Alert.alert(
      'Active Tenant Switched',
      `You are now viewing the workspace for '${org.name}' (${org.id}).`,
      [
        {
          text: 'Open Manage Academics',
          onPress: () => router.push('/admin/manage-academics'),
        },
      ]
    );
  };

  const isOrgPendingFee = (org: Organization) => {
    if (org.id === DEFAULT_ORGANIZATION_ID) return false;
    const pay = (org.payment_status || 'pending').toLowerCase();
    return pay !== 'received' && pay !== 'waived' && pay !== 'not_required';
  };

  const summaryCounts = useMemo(() => {
    const total = organizations.length;
    const pendingFee = organizations.filter(isOrgPendingFee).length;
    const paid = organizations.filter((o) => !isOrgPendingFee(o)).length;
    const suspended = organizations.filter((o) => o.status === 'suspended').length;
    return { total, pendingFee, paid, suspended };
  }, [organizations]);

  const filteredOrgs = organizations.filter((org) => {
    const matchesSearch =
      (org.name || '').toLowerCase().includes(search.toLowerCase()) ||
      (org.slug || '').toLowerCase().includes(search.toLowerCase()) ||
      (org.city || '').toLowerCase().includes(search.toLowerCase()) ||
      (org.phone || '').toLowerCase().includes(search.toLowerCase()) ||
      (org.email || '').toLowerCase().includes(search.toLowerCase());

    const matchesStatus =
      statusFilter === 'all'
        ? true
        : statusFilter === 'pending_fee'
        ? isOrgPendingFee(org)
        : org.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Top Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => goBackOrReplace(router, '/(tabs)/about')}
        >
          <Ionicons name="arrow-back" size={22} color={COLORS.textMain} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Owner Madrasa Control</Text>
        <TouchableOpacity
          style={styles.refreshBtn}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel="Refresh organizations"
          onPress={onRefresh}
        >
          <Ionicons name="refresh" size={20} color={COLORS.primary} />
        </TouchableOpacity>
      </View>

      {/* Owner Section Tabs: Madrasas vs Website Leads */}
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm }}>
        <TouchableOpacity
          accessibilityRole="tab"
          accessibilityLabel={`Madrasas, ${organizations.length}`}
          accessibilityState={{ selected: activeTab === 'organizations' }}
          onPress={() => setActiveTab('organizations')}
          style={{
            flex: 1,
            paddingVertical: 9,
            borderRadius: 10,
            alignItems: 'center',
            backgroundColor: activeTab === 'organizations' ? COLORS.primary : '#FFFFFF',
            borderWidth: 1,
            borderColor: activeTab === 'organizations' ? COLORS.primary : '#E5E7EB',
          }}
        >
          <Text style={{ fontSize: 12.5, fontWeight: '800', color: activeTab === 'organizations' ? '#FFFFFF' : '#334155' }}>
            Madrasas ({organizations.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="tab"
          accessibilityLabel={`Website Leads, ${leads.filter((l) => (l.status || 'new') === 'new').length} new`}
          accessibilityState={{ selected: activeTab === 'leads' }}
          onPress={() => setActiveTab('leads')}
          style={{
            flex: 1,
            paddingVertical: 9,
            borderRadius: 10,
            alignItems: 'center',
            backgroundColor: activeTab === 'leads' ? COLORS.primary : '#FFFFFF',
            borderWidth: 1,
            borderColor: activeTab === 'leads' ? COLORS.primary : '#E5E7EB',
          }}
        >
          <Text style={{ fontSize: 12.5, fontWeight: '800', color: activeTab === 'leads' ? '#FFFFFF' : '#334155' }}>
            Website Leads ({leads.filter((l) => (l.status || 'new') === 'new').length} new)
          </Text>
        </TouchableOpacity>
      </View>

      {/* Owner KPI Strip */}
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm }}>
        <View style={{ flex: 1, backgroundColor: '#FFFFFF', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#E5E7EB' }}>
          <Text style={{ fontSize: 16, fontWeight: '800', color: '#17332C' }}>{summaryCounts.total}</Text>
          <Text style={{ fontSize: 10.5, color: '#71817B', fontWeight: '600' }}>Total</Text>
        </View>
        <View style={{ flex: 1, backgroundColor: '#FEF3C7', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#FDE68A' }}>
          <Text style={{ fontSize: 16, fontWeight: '800', color: '#92400E' }}>{summaryCounts.pendingFee}</Text>
          <Text style={{ fontSize: 10.5, color: '#92400E', fontWeight: '700' }}>Fee Pending</Text>
        </View>
        <View style={{ flex: 1, backgroundColor: '#ECFDF5', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#A7F3D0' }}>
          <Text style={{ fontSize: 16, fontWeight: '800', color: '#075B49' }}>{summaryCounts.paid}</Text>
          <Text style={{ fontSize: 10.5, color: '#075B49', fontWeight: '700' }}>Activated</Text>
        </View>
        <View style={{ flex: 1, backgroundColor: '#FEE2E2', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#FECACA' }}>
          <Text style={{ fontSize: 16, fontWeight: '800', color: '#991B1B' }}>{summaryCounts.suspended}</Text>
          <Text style={{ fontSize: 10.5, color: '#991B1B', fontWeight: '600' }}>Suspended</Text>
        </View>
      </View>

      {/* Search & Filter Bar */}
      <View style={styles.filterSection}>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={COLORS.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by name, slug, city, phone, email..."
            placeholderTextColor="#9CA3AF"
            value={search}
            onChangeText={setSearch}
          />
          {search ? (
            <TouchableOpacity
              onPress={() => setSearch('')}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <Ionicons name="close-circle" size={16} color={COLORS.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Status Chips */}
        <View style={styles.chipsRow}>
          {(['all', 'pending_fee', 'active', 'suspended', 'archived'] as const).map((s) => (
            <TouchableOpacity
              key={s}
              accessibilityRole="tab"
              accessibilityLabel={`Filter organizations: ${s === 'pending_fee' ? 'Fee Pending' : s}`}
              accessibilityState={{ selected: statusFilter === s }}
              style={[styles.chip, statusFilter === s && styles.chipActive]}
              onPress={() => setStatusFilter(s)}
            >
              <Text style={[styles.chipText, statusFilter === s && styles.chipTextActive]}>
                {s === 'pending_fee' ? 'FEE PENDING' : s.toUpperCase()}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* List */}
      {loading && !refreshing ? (
        <View style={styles.centerLoading}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Loading Madrasas...</Text>
        </View>
      ) : activeTab === 'leads' ? (
        <FlatList
          data={leads.filter((l) => {
            if (!search.trim()) return true;
            const q = search.toLowerCase();
            return (
              (l.madrasa_name || '').toLowerCase().includes(q) ||
              (l.contact_name || '').toLowerCase().includes(q) ||
              (l.city_country || '').toLowerCase().includes(q) ||
              (l.utm_source || '').toLowerCase().includes(q)
            );
          })}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Ionicons name="megaphone-outline" size={48} color={COLORS.textMuted} />
              <Text style={styles.emptyTitle}>No Website Leads Yet</Text>
              <Text style={styles.emptySubtitle}>Inquiries submitted on suffah.nooreharam.com will appear here automatically.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const leadStatus = item.status || 'new';
            return (
              <View style={styles.orgCard}>
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.orgName}>{item.madrasa_name}</Text>
                    <Text style={styles.orgSlug}>
                      {item.contact_name} • {item.city_country}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusBadge,
                      leadStatus === 'converted'
                        ? styles.statusActive
                        : leadStatus === 'contacted'
                        ? { backgroundColor: '#EFF6FF' }
                        : styles.statusSuspended,
                    ]}
                  >
                    <Text style={styles.statusText}>{leadStatus.toUpperCase()}</Text>
                  </View>
                </View>

                <View style={{ gap: 4, marginVertical: 6 }}>
                  <Text style={styles.metricText}>WhatsApp: {item.whatsapp_number}</Text>
                  {item.approx_students ? <Text style={styles.metricText}>Students: {item.approx_students}</Text> : null}
                  {item.notes ? <Text style={styles.metricText}>Focus / Notes: {item.notes}</Text> : null}
                  {(item.utm_source || item.source_page) ? (
                    <Text style={[styles.metricText, { color: COLORS.primary, fontWeight: '700' }]}>
                      Source: {item.utm_source || 'direct'} {item.utm_medium ? `(${item.utm_medium})` : ''} • Page: {item.source_page || '/'}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.cardActions}>
                  <TouchableOpacity
                    style={styles.switchTenantBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Message lead ${item.madrasa_name} on WhatsApp`}
                    onPress={() =>
                      void openWhatsAppMessage(
                        item.whatsapp_digits || item.whatsapp_number,
                        `Assalamu Alaikum ${item.contact_name},\n\nJazakAllahu Khair for registering *${item.madrasa_name}* on Suffah. Download Suffah from Google Play and tap "Start Your Madrasa" — let us know if you need help setting up your courses & teacher codes!`
                      )
                    }
                  >
                    <Ionicons name="logo-whatsapp" size={16} color="#FFFFFF" />
                    <Text style={styles.switchTenantText}>WhatsApp</Text>
                  </TouchableOpacity>
                  {leadStatus !== 'contacted' && leadStatus !== 'converted' ? (
                    <TouchableOpacity
                      style={[styles.manageStatusBtn, { backgroundColor: '#EFF6FF', marginRight: 6 }]}
                      accessibilityRole="button"
                      accessibilityLabel={`Mark ${item.madrasa_name} lead as contacted`}
                      onPress={() => void handleUpdateLeadStatus(item, 'contacted')}
                    >
                      <Text style={[styles.manageStatusText, { color: '#1D4ED8' }]}>Contacted</Text>
                    </TouchableOpacity>
                  ) : null}
                  {leadStatus !== 'converted' ? (
                    <TouchableOpacity
                      style={[styles.manageStatusBtn, { backgroundColor: '#ECFDF5' }]}
                      accessibilityRole="button"
                      accessibilityLabel={`Mark ${item.madrasa_name} lead as converted`}
                      onPress={() => void handleUpdateLeadStatus(item, 'converted')}
                    >
                      <Text style={[styles.manageStatusText, { color: '#059669' }]}>Converted</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            );
          }}
        />
      ) : (
        <FlatList
          data={filteredOrgs}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Ionicons name="business-outline" size={48} color={COLORS.textMuted} />
              <Text style={styles.emptyTitle}>No Institutions Found</Text>
              <Text style={styles.emptySubtitle}>No organizations match the current filter criteria.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const isSuspended = item.status === 'suspended';
            const isArchived = item.status === 'archived';
            return (
              <View style={styles.orgCard}>
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.orgName}>{item.name}</Text>
                    <Text style={styles.orgSlug}>
                      ID: {item.id} • {item.city || 'India'}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusBadge,
                      isSuspended
                        ? styles.statusSuspended
                        : isArchived
                        ? styles.statusArchived
                        : styles.statusActive,
                    ]}
                  >
                    <Text style={styles.statusText}>{item.status?.toUpperCase() || 'ACTIVE'}</Text>
                  </View>
                </View>

                {/* Metrics */}
                <View style={styles.metricsRow}>
                  <View style={styles.metric}>
                    <Ionicons name="person-outline" size={14} color={COLORS.textMuted} />
                    <Text style={styles.metricText}>Limit: {item.student_limit || 200} Students</Text>
                  </View>
                  <View style={styles.metric}>
                    <Ionicons name="card-outline" size={14} color={COLORS.textMuted} />
                    <Text style={styles.metricText}>Plan: {item.plan_id || 'Starter'}</Text>
                  </View>
                  <View style={styles.metric}>
                    <Ionicons name="receipt-outline" size={14} color={item.payment_status === 'received' ? '#059669' : '#D97706'} />
                    <Text style={[styles.metricText, { color: item.payment_status === 'received' ? '#059669' : '#D97706', fontWeight: '700' }]}>
                      {(item.payment_status || (item.status === 'active' ? 'received' : 'pending')).toUpperCase()}
                    </Text>
                  </View>
                </View>

                {/* Actions */}
                <View style={styles.cardActions}>
                  <TouchableOpacity
                    style={styles.switchTenantBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Switch workspace to ${item.name}`}
                    onPress={() => handleSwitchTenant(item)}
                  >
                    <Ionicons name="enter-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.switchTenantText}>Switch</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.manageStatusBtn, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0', marginRight: 6 }]}
                    accessibilityRole="button"
                    accessibilityLabel={`${isOrgPendingFee(item) ? 'Activate or record payment for' : 'Manage payment for'} ${item.name}`}
                    onPress={() => handleOpenPaymentModal(item)}
                  >
                    <Ionicons name="card-outline" size={16} color="#059669" />
                    <Text style={[styles.manageStatusText, { color: '#059669' }]}>
                      {isOrgPendingFee(item) ? 'Activate' : 'Fee Paid'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.manageStatusBtn, { backgroundColor: '#F0FDF4', marginRight: 6 }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Contact ${item.name} admin on WhatsApp`}
                    onPress={() => void handleContactOrgAdmin(item)}
                  >
                    <Ionicons name="logo-whatsapp" size={16} color="#16A34A" />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.manageStatusBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Manage governance status for ${item.name}`}
                    onPress={() => {
                      setSelectedOrg(item);
                      setActionModalVisible(true);
                    }}
                  >
                    <Ionicons name="settings-outline" size={16} color={COLORS.textMain} />
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
        />
      )}

      {/* Action Modal */}
      <Modal visible={actionModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Organization Governance</Text>
            <Text style={styles.modalOrgName}>{selectedOrg?.name}</Text>
            <Text style={styles.modalSubtitle}>Change organization operational status:</Text>

            <TextInput
              style={styles.reasonInput}
              placeholder="Reason for status change (optional)..."
              placeholderTextColor="#9CA3AF"
              value={actionReason}
              onChangeText={setActionReason}
            />

            <View style={styles.modalActionButtons}>
              <TouchableOpacity
                style={[styles.modalActionBtn, { backgroundColor: '#10B981' }]}
                accessibilityRole="button"
                accessibilityLabel="Reactivate or set organization active"
                accessibilityState={{ disabled: actionLoading }}
                onPress={() => handleUpdateStatus('active')}
                disabled={actionLoading}
              >
                <Text style={styles.modalActionBtnText}>Reactivate / Set Active</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modalActionBtn, { backgroundColor: '#F59E0B' }]}
                accessibilityRole="button"
                accessibilityLabel="Suspend organization access"
                accessibilityState={{ disabled: actionLoading }}
                onPress={() => handleUpdateStatus('suspended')}
                disabled={actionLoading}
              >
                <Text style={styles.modalActionBtnText}>Suspend Access</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modalActionBtn, { backgroundColor: '#EF4444' }]}
                accessibilityRole="button"
                accessibilityLabel="Archive madrasa"
                accessibilityState={{ disabled: actionLoading }}
                onPress={() => handleUpdateStatus('archived')}
                disabled={actionLoading}
              >
                <Text style={styles.modalActionBtnText}>Archive Madrasa</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.modalCloseBtn}
              accessibilityRole="button"
              accessibilityLabel="Cancel governance status change"
              onPress={() => {
                setActionModalVisible(false);
                setSelectedOrg(null);
                setActionReason('');
              }}
            >
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Manual Payment & Quota Modal */}
      <Modal visible={paymentModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Owner Fee & Activation Control</Text>
            <Text style={styles.modalOrgName}>{selectedOrg?.name}</Text>
            <Text style={styles.modalSubtitle}>Mark fee received to clear reminders & activate madrasa</Text>

            <View style={{ flexDirection: 'row', gap: 6, marginTop: 10 }}>
              {(['received', 'waived', 'pending'] as const).map((choice) => (
                <TouchableOpacity
                  key={choice}
                  accessibilityRole="radio"
                  accessibilityLabel={choice === 'received' ? 'Fee Paid' : choice === 'waived' ? 'Waive Fee' : 'Set Pending'}
                  accessibilityState={{ selected: paymentStatusChoice === choice }}
                  onPress={() => setPaymentStatusChoice(choice)}
                  style={{
                    flex: 1,
                    paddingVertical: 8,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: paymentStatusChoice === choice ? COLORS.primary : '#D1D5DB',
                    backgroundColor: paymentStatusChoice === choice ? '#ECFDF5' : '#FFFFFF',
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: paymentStatusChoice === choice ? '#075B49' : '#71817B' }}>
                    {choice === 'received' ? 'Fee Paid' : choice === 'waived' ? 'Waive Fee' : 'Set Pending'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[styles.fieldLabel, { marginTop: 10 }]}>Payment Reference / Note (Optional)</Text>
            <TextInput
              style={styles.reasonInput}
              placeholder="e.g. UPI-8849201, Cash, or leave blank for 1-tap"
              placeholderTextColor="#9CA3AF"
              value={paymentReference}
              onChangeText={setPaymentReference}
            />

            <View style={{ flexDirection: 'row', gap: 8, marginVertical: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Student Limit</Text>
                <TextInput
                  style={styles.reasonInput}
                  keyboardType="numeric"
                  value={editStudentLimit}
                  onChangeText={setEditStudentLimit}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Plan ID</Text>
                <TextInput
                  style={styles.reasonInput}
                  value={editPlanId}
                  onChangeText={setEditPlanId}
                  placeholder="starter / growth"
                />
              </View>
            </View>

            <View style={styles.modalActionButtons}>
              <TouchableOpacity
                style={[styles.modalActionBtn, { backgroundColor: '#10B981' }]}
                accessibilityRole="button"
                accessibilityLabel="Confirm payment and activate organization"
                accessibilityState={{ disabled: paymentActionLoading, busy: paymentActionLoading }}
                onPress={handleRecordPayment}
                disabled={paymentActionLoading}
              >
                {paymentActionLoading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.modalActionBtnText}>Confirm Payment & Activate</Text>
                )}
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.modalCloseBtn}
              accessibilityRole="button"
              accessibilityLabel="Cancel payment and activation"
              onPress={() => {
                setPaymentModalVisible(false);
                setSelectedOrg(null);
              }}
            >
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
  },
  backBtn: {
    padding: 6,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  refreshBtn: {
    padding: 6,
  },
  filterSection: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    borderRadius: RADIUS.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textMain,
    marginLeft: 8,
  },
  chipsRow: {
    flexDirection: 'row',
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    backgroundColor: '#F3F4F6',
    marginRight: 6,
  },
  chipActive: {
    backgroundColor: COLORS.primary,
  },
  chipText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    padding: SPACING.lg,
  },
  centerLoading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 10,
    color: COLORS.textMuted,
    fontSize: 14,
  },
  orgCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
    ...SHADOWS.card,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  orgName: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  orgSlug: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
  },
  statusActive: {
    backgroundColor: '#ECFDF5',
  },
  statusSuspended: {
    backgroundColor: '#FEF3C7',
  },
  statusArchived: {
    backgroundColor: '#FEE2E2',
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  metricsRow: {
    flexDirection: 'row',
    marginVertical: 8,
  },
  metric: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 16,
  },
  metricText: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginLeft: 4,
  },
  cardActions: {
    flexDirection: 'row',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderColor: '#F3F4F6',
  },
  switchTenantBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    marginRight: 8,
  },
  switchTenantText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 4,
  },
  manageStatusBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
  },
  manageStatusText: {
    color: COLORS.textMain,
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 4,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textMain,
    marginTop: 10,
  },
  emptySubtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 4,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.xl,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  modalOrgName: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.primary,
    marginTop: 2,
    marginBottom: 8,
  },
  modalSubtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginBottom: 12,
  },
  reasonInput: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: RADIUS.md,
    padding: 10,
    fontSize: 14,
    marginBottom: 16,
  },
  modalActionButtons: {
    marginBottom: 10,
  },
  modalActionBtn: {
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    marginBottom: 8,
  },
  modalActionBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  modalCloseBtn: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  modalCloseText: {
    fontSize: 14,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMain,
    marginBottom: 4,
  },
});
