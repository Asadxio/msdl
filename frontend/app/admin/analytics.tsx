import { AccessibleBarChart, ScreenRefreshControl, SegmentedControl } from "@/components/ui";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, StatusBar, ActivityIndicator, ScrollView, Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { goBackOrReplace } from '@/lib/navigation';
import { Ionicons } from '@expo/vector-icons';
import {
  collection, getCountFromServer, getDocs, query, where, orderBy, limit, Timestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { hasPermission } from '@/lib/rbac';
import { hasSuperAdminAuthority } from '@/lib/founderPolicy';
import { logFirestoreFailure } from '@/lib/firestoreDebug';
import { exportAdminCsvAndShare, ExportType } from '@/lib/adminExportService';
import { useActiveOrganization, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import { isDonationPayment, normalizePaymentAmountInr } from '@/lib/paymentAmount';
import { buildScopedAttendanceConstraints } from '@/lib/attendanceQueries';

type AnalyticsMetrics = {
  // Users
  totalStudents: number;
  totalTeachers: number;
  totalAdmins: number;
  totalUsers: number;
  activeUsers30d: number;
  // Academics
  totalCourses: number;
  activeCourses: number;
  quizAttempts: number;
  attendancePct: number;
  presentCount: number;
  absentCount: number;
  // Live Classes
  classesHosted: number;
  
  
  // Payments
  totalRevenue: number;
  totalDonations: number;
  totalFees: number;
  failedPayments: number;
  monthlyRevenue: number;
  pendingPayments: number;
};

const EMPTY_METRICS: AnalyticsMetrics = {
  totalStudents: 0, totalTeachers: 0, totalAdmins: 0, totalUsers: 0, activeUsers30d: 0,
  totalCourses: 0, activeCourses: 0, quizAttempts: 0, attendancePct: 0, presentCount: 0, absentCount: 0,
  classesHosted: 0,  
  totalRevenue: 0, totalDonations: 0, totalFees: 0, failedPayments: 0, monthlyRevenue: 0, pendingPayments: 0,
};

function MetricCard({ icon, label, value, sub, color }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string | number; sub?: string; color?: string }) {
  return (
    <View style={styles.metricCard}>
      <View style={[styles.metricIcon, { backgroundColor: color ? `${color}20` : COLORS.surfaceAlt }]}>
        <Ionicons name={icon} size={20} color={color || COLORS.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.metricLabel}>{label}</Text>
        <Text style={[styles.metricValue, color ? { color } : {}]}>{value}</Text>
        {sub ? <Text style={styles.metricSub}>{sub}</Text> : null}
      </View>
    </View>
  );
}

function SectionHeader({ title, icon }: { title: string; icon: keyof typeof Ionicons.glyphMap }) {
  return (
    <View style={styles.sectionHeader}>
      <Ionicons name={icon} size={16} color={COLORS.primary} />
      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
  );
}

export default function AdminAnalyticsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, profile, customClaims } = useAuth();
  const { activeOrgId, isDefaultOrg } = useActiveOrganization();
  const isFounder = hasSuperAdminAuthority({
    emailVerified: user?.emailVerified,
    customClaims,
    profileRole: profile?.role,
    profileStatus: profile?.status,
  });
  const isAdmin = isFounder || hasPermission(profile, 'admin.analytics.read') || profile?.role === 'super_admin' || profile?.role === 'admin';
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [metrics, setMetrics] = useState<AnalyticsMetrics>(EMPTY_METRICS);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const [exportingType, setExportingType] = useState<ExportType | null>(null);
  // 12.4 — Date range filter preset
  const [dateFilter, setDateFilter] = useState<'7d' | '30d' | '90d' | '1y'>('30d');
  // 12.5 — Courses list for course-wise quiz export
  const [courseList, setCourseList] = useState<Array<{ id: string; name: string }>>([]);
  const [exportingCourseId, setExportingCourseId] = useState<string | null>(null);

  const handleExport = async (type: ExportType, courseId?: string, courseName?: string) => {
    try {
      if (courseId) setExportingCourseId(courseId);
      else setExportingType(type);
      await exportAdminCsvAndShare(type, courseId, courseName);
    } catch (err: any) {
      Alert.alert(
        'Export Failed',
        err?.message || 'ایکسل شیٹ برآمد کرنے میں ناکامی ہوئی۔ براہ کرم دوبارہ کوشش کریں۔'
      );
    } finally {
      setExportingType(null);
      setExportingCourseId(null);
    }
  };

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const now = new Date();
      const daysLookup: Record<string, number> = { '7d': 7, '30d': 30, '90d': 90, '1y': 365 };
      const days = daysLookup[dateFilter] || 30;
      const cutoffDate = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const cutoffDateTs = Timestamp.fromDate(cutoffDate);
      const tenantId = activeOrgId || DEFAULT_ORGANIZATION_ID;

      // Parallel fetches — users by role (Tenant scoped)
      const [
        studentsCount, teachersCount, adminsCount, activeUsersSnap,
        allCoursesCount, activeCoursesCount,
        quizResultsCount,
        attendanceSnap,
        liveClassesSnap,
        allPaymentsSnap,
      ] = await Promise.all([
        getCountFromServer(
          isDefaultOrg
            ? query(collection(db, 'users'), where('role', '==', 'student'))
            : query(collection(db, 'users'), where('role', '==', 'student'), where('organization_id', '==', tenantId))
        ).catch(() => ({ data: () => ({ count: 0 }) })),

        getCountFromServer(
          isDefaultOrg
            ? query(collection(db, 'users'), where('role', '==', 'teacher'))
            : query(collection(db, 'users'), where('role', '==', 'teacher'), where('organization_id', '==', tenantId))
        ).catch(() => ({ data: () => ({ count: 0 }) })),

        getCountFromServer(
          isDefaultOrg
            ? query(collection(db, 'users'), where('role', '==', 'admin'))
            : query(collection(db, 'users'), where('role', '==', 'admin'), where('organization_id', '==', tenantId))
        ).catch(() => ({ data: () => ({ count: 0 }) })),

        getDocs(
          isDefaultOrg
            ? query(collection(db, 'users'), where('last_login_at', '>=', cutoffDateTs))
            : query(collection(db, 'users'), where('organization_id', '==', tenantId))
        ).catch(() => ({ size: 0, docs: [] as any[] })),

        getCountFromServer(
          isDefaultOrg
            ? collection(db, 'courses')
            : query(collection(db, 'courses'), where('organization_id', '==', tenantId))
        ).catch(() => ({ data: () => ({ count: 0 }) })),

        (isDefaultOrg
          ? getCountFromServer(query(collection(db, 'courses'), where('status', '==', 'active')))
          : getDocs(query(collection(db, 'courses'), where('organization_id', '==', tenantId))).then((snap) => ({
              data: () => ({ count: snap.docs.filter((d) => d.data()?.status === 'active').length }),
            }))
        ).catch(() => ({ data: () => ({ count: 0 }) })),

        getCountFromServer(
          isDefaultOrg
            ? collection(db, 'quiz_results')
            : query(collection(db, 'quiz_results'), where('organization_id', '==', tenantId))
        ).catch(() => ({ data: () => ({ count: 0 }) })),
        getDocs(
          query(
            collection(db, 'attendance'),
            ...buildScopedAttendanceConstraints({
              role: 'admin',
              organizationId: tenantId,
              maxLimit: 2000,
            })
          )
        ).catch(() => ({ forEach: () => {} })),
        getDocs(
          isDefaultOrg
            ? query(collection(db, 'live_classes'), orderBy('started_at', 'desc'), limit(200))
            : query(collection(db, 'live_classes'), where('organization_id', '==', tenantId), orderBy('created_at', 'desc'), limit(200))
        ).catch(() => ({ size: 0 })),
        getDocs(
          isDefaultOrg
            ? query(collection(db, 'payments'), limit(2000))
            : query(collection(db, 'payments'), where('organization_id', '==', tenantId), limit(2000))
        ).catch(() => ({ forEach: () => {} })),
      ]);

      // Attendance calculations
      let presentCount = 0;
      let absentCount = 0;
      attendanceSnap.forEach((docSnap) => {
        const d = docSnap.data() as { status?: string };
        if (d.status === 'present') presentCount++;
        else if (d.status === 'absent') absentCount++;
      });
      const totalAtt = presentCount + absentCount;
      const attendancePct = totalAtt > 0 ? Math.round((presentCount / totalAtt) * 100) : 0;

      // Live class sessions
      const classesHosted = liveClassesSnap.size;

      // Financials
      let totalRevenue = 0;
      let totalDonations = 0;
      let totalFees = 0;
      let failedPayments = 0;
      let monthlyRevenue = 0;
      let pendingPayments = 0;

      allPaymentsSnap.forEach((docSnap) => {
        const d = docSnap.data() as {
          amount?: number;
          amount_rupees?: number;
          amount_unit?: string;
          source?: string;
          payment_domain?: 'academic_fee' | 'donation';
          status?: string;
          state?: string;
          type?: string;
          payment_type?: string;
          created_at?: { toDate: () => Date };
        };
        const amt = normalizePaymentAmountInr(d);
        const status = d.status || d.state || 'pending';
        const isDonation = isDonationPayment(d);
        const created = d.created_at?.toDate ? d.created_at.toDate() : null;

        if (status === 'succeeded' || status === 'completed' || status === 'verified' || status === 'approved') {
          totalRevenue += amt;
          if (isDonation) totalDonations += amt;
          else totalFees += amt;
          if (created && created >= startOfMonth) monthlyRevenue += amt;
        } else if (status === 'failed' || status === 'rejected' || status === 'cancelled' || status === 'expired') {
          failedPayments++;
        } else if (status === 'pending' || status === 'submitted' || status === 'processing') {
          pendingPayments++;
        }
      });

      let activeUsers30d = 0;
      if (isDefaultOrg) {
        activeUsers30d = activeUsersSnap.size;
      } else {
        const cutoffMs = cutoffDateTs.toMillis();
        activeUsersSnap.docs?.forEach((d: any) => {
          const ll = d.data()?.last_login_at;
          const ms = ll?.toMillis ? ll.toMillis() : (ll?.seconds ? ll.seconds * 1000 : 0);
          if (ms >= cutoffMs) activeUsers30d++;
        });
      }

      setMetrics({
        totalStudents: studentsCount.data().count,
        totalTeachers: teachersCount.data().count,
        totalAdmins: adminsCount.data().count,
        totalUsers: studentsCount.data().count + teachersCount.data().count + adminsCount.data().count,
        activeUsers30d,
        totalCourses: allCoursesCount.data().count,
        activeCourses: activeCoursesCount.data().count,
        quizAttempts: quizResultsCount.data().count,
        attendancePct,
        presentCount,
        absentCount,
        classesHosted,
        totalRevenue,
        totalDonations,
        totalFees,
        failedPayments,
        monthlyRevenue,
        pendingPayments,
      });
      setLastRefreshed(new Date());
    } catch (error: unknown) {
      logFirestoreFailure({
        collection: 'users/courses/attendance/live_class_sessions/payments/quiz_results',
        operation: 'count',
        query: 'admin analytics full load',
        role: profile?.role,
        status: profile?.status,
      }, error);
      setError('Some analytics failed to load. Showing partial data.');
    } finally {
      setLoading(false);
    }
  }, [dateFilter, profile?.role, profile?.status, activeOrgId, isDefaultOrg]);

  const { refreshing, onRefresh } = usePullToRefresh(async () => {
    await loadAnalytics();
  });

  useEffect(() => {
    if (profile && !isAdmin) {
      router.replace('/unauthorized?required=admin');
      return;
    }
    if (isAdmin) {
      loadAnalytics().catch(() => setLoading(false));
      // 12.5 — Fetch courses scoped to active madrasa for course-specific quiz export
      const coursesQ = isDefaultOrg
        ? collection(db, 'courses')
        : query(collection(db, 'courses'), where('organization_id', '==', activeOrgId));
      getDocs(coursesQ).then((snap) => {
        const list: Array<{ id: string; name: string }> = [];
        snap.forEach((d) => {
          const data = d.data();
          if (isDefaultOrg && data.organization_id && data.organization_id !== activeOrgId) return;
          list.push({ id: d.id, name: data.name || d.id });
        });
        setCourseList(list);
      }).catch(() => {});
    }
  }, [isAdmin, dateFilter, activeOrgId, isDefaultOrg]);

  if (profile && !isAdmin) return null;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Close analytics dashboard"
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          style={styles.backBtn}
          onPress={() => goBackOrReplace(router, '/more')}
          testID="analytics-back-btn"
        >
          <Ionicons name="close" size={22} color={COLORS.textMain} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.topBarTitle}>Analytics Dashboard</Text>
          {lastRefreshed ? (
            <Text style={styles.lastRefreshed}>
              Updated {lastRefreshed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </Text>
          ) : null}
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Refresh analytics"
          accessibilityState={{ disabled: loading, busy: loading }}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          onPress={() => { void loadAnalytics(); }}
          style={styles.refreshBtn}
          testID="analytics-refresh-btn"
          disabled={loading}
        >
          {loading
            ? <ActivityIndicator size="small" color={COLORS.primary} />
            : <Ionicons name="refresh" size={20} color={COLORS.primary} />}
        </TouchableOpacity>
      </View>

      {error ? (
        <View style={styles.errorBanner}>
          <Ionicons name="warning-outline" size={14} color="#B45309" />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {loading && !lastRefreshed ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Loading analytics...</Text>
        </View>
      ) : (
        <ScrollView 
        contentContainerStyle={styles.body} 
        showsVerticalScrollIndicator={false}
        refreshControl={<ScreenRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
          {/* 12.4 — Date Range Filter Segmented Control */}
          <View style={styles.filterPillsContainer}>
            <Text style={styles.filterSectionLabel}>Date Range (وقت کا دورانیہ):</Text>
            <SegmentedControl
              testID="analytics-date-range-segmented"
              accessibilityLabel="Analytics date range"
              scrollable
              compact
              value={dateFilter}
              onChange={(val) => setDateFilter(val)}
              options={[
                { value: '7d', label: '7 Days', accessibilityLabel: 'Date range 7 Days' },
                { value: '30d', label: '30 Days', accessibilityLabel: 'Date range 30 Days' },
                { value: '90d', label: '3 Months', accessibilityLabel: 'Date range 3 Months' },
                { value: '1y', label: '1 Year', accessibilityLabel: 'Date range 1 Year' },
              ]}
            />
          </View>

          {/* 1-CLICK EXCEL / CSV EXPORT */}
          <SectionHeader title="1-Click Reports & Excel Export (ایکسل شیٹس)" icon="download-outline" />
          <View style={styles.exportRow}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Export attendance register as CSV"
              accessibilityState={{ disabled: exportingType !== null || exportingCourseId !== null, busy: exportingType === 'attendance' }}
              style={[styles.exportCard, { borderColor: '#10B981', backgroundColor: '#ECFDF5' }]}
              onPress={() => handleExport('attendance')}
              disabled={exportingType !== null || exportingCourseId !== null}
              activeOpacity={0.8}
            >
              <View style={[styles.exportIconBox, { backgroundColor: '#10B981' }]}>
                {exportingType === 'attendance' ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="document-text" size={20} color="#FFFFFF" />
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.exportTitle}>حاضری رجسٹر (Attendance)</Text>
                <Text style={styles.exportSub}>1-Click Excel/CSV download for all students</Text>
              </View>
              <Ionicons name="share-outline" size={18} color="#059669" />
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Export all quiz marks as CSV"
              accessibilityState={{ disabled: exportingType !== null || exportingCourseId !== null, busy: exportingType === 'quiz_marks' }}
              style={[styles.exportCard, { borderColor: '#8B5CF6', backgroundColor: '#F5F3FF' }]}
              onPress={() => handleExport('quiz_marks')}
              disabled={exportingType !== null || exportingCourseId !== null}
              activeOpacity={0.8}
            >
              <View style={[styles.exportIconBox, { backgroundColor: '#8B5CF6' }]}>
                {exportingType === 'quiz_marks' ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="ribbon" size={20} color="#FFFFFF" />
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.exportTitle}>امتحانی نتائج (All Quiz Marks)</Text>
                <Text style={styles.exportSub}>1-Click Excel/CSV of all scores & grades</Text>
              </View>
              <Ionicons name="share-outline" size={18} color="#7C3AED" />
            </TouchableOpacity>
          </View>

          {/* 12.5 — Course-Wise Quiz Marks Export */}
          {courseList.length > 0 ? (
            <View style={styles.courseExportSection}>
              <Text style={styles.courseExportSectionTitle}>
                Export Quiz Marks by Course (کورس کے لحاظ سے برآمد):
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.coursePillsRow}>
                {courseList.map((c) => {
                  const isExportingThis = exportingCourseId === c.id;
                  return (
                    <TouchableOpacity
                      key={c.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Export quiz marks for ${c.name}`}
                      accessibilityState={{ disabled: exportingCourseId !== null || exportingType !== null, busy: isExportingThis }}
                      style={[styles.courseExportPill, isExportingThis && styles.courseExportPillActive]}
                      onPress={() => handleExport('quiz_marks', c.id, c.name)}
                      disabled={exportingCourseId !== null || exportingType !== null}
                    >
                      {isExportingThis ? (
                        <ActivityIndicator size="small" color="#7C3AED" />
                      ) : (
                        <Ionicons name="download-outline" size={14} color="#7C3AED" />
                      )}
                      <Text style={styles.courseExportPillText}>{c.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {/* USERS */}
          <SectionHeader title="Users" icon="people-outline" />
          <View style={styles.row}>
            <View style={[styles.metricCard, styles.halfCard]}>
              <Ionicons name="school-outline" size={18} color="#1565C0" />
              <Text style={styles.metricLabel}>Students</Text>
              <Text style={[styles.metricValue, { color: '#1565C0' }]}>{metrics.totalStudents}</Text>
            </View>
            <View style={[styles.metricCard, styles.halfCard]}>
              <Ionicons name="person-circle-outline" size={18} color="#7B1FA2" />
              <Text style={styles.metricLabel}>Teachers</Text>
              <Text style={[styles.metricValue, { color: '#7B1FA2' }]}>{metrics.totalTeachers}</Text>
            </View>
          </View>
          <View style={styles.row}>
            <View style={[styles.metricCard, styles.halfCard]}>
              <Ionicons name="shield-outline" size={18} color="#E65100" />
              <Text style={styles.metricLabel}>Admins</Text>
              <Text style={[styles.metricValue, { color: '#E65100' }]}>{metrics.totalAdmins}</Text>
            </View>
            <View style={[styles.metricCard, styles.halfCard]}>
              <Ionicons name="pulse-outline" size={18} color={COLORS.primary} />
              <Text style={styles.metricLabel}>Active (30d)</Text>
              <Text style={[styles.metricValue, { color: COLORS.primary }]}>{metrics.activeUsers30d}</Text>
            </View>
          </View>

          {/* ACADEMICS */}
          <SectionHeader title="Academics" icon="book-outline" />
          <MetricCard
            icon="layers-outline"
            label="Total Courses"
            value={metrics.totalCourses}
            sub={`${metrics.activeCourses} active`}
            color="#2E7D32"
          />
          <MetricCard
            icon="help-circle-outline"
            label="Quiz Attempts"
            value={metrics.quizAttempts}
            color="#AD1457"
          />
          <MetricCard
            icon="checkmark-circle-outline"
            label="Attendance Rate"
            value={`${metrics.attendancePct}%`}
            sub={`${metrics.presentCount} present · ${metrics.absentCount} absent`}
            color={metrics.attendancePct >= 75 ? '#2E7D32' : metrics.attendancePct >= 50 ? '#E65100' : COLORS.error}
          />

          {/* LIVE CLASSES */}
          <SectionHeader title="Live Classes" icon="videocam-outline" />
          <View style={styles.row}>
            <View style={[styles.metricCard, styles.halfCard, { width: '100%' }]}>
              <Ionicons name="radio-outline" size={18} color="#1565C0" />
              <Text style={styles.metricLabel}>Classes Hosted</Text>
              <Text style={[styles.metricValue, { color: '#1565C0' }]}>{metrics.classesHosted}</Text>
            </View>
          </View>

          {/* PAYMENTS */}
          <SectionHeader title="Payments" icon="card-outline" />
          <MetricCard
            icon="cash-outline"
            label="Total Revenue"
            value={`₹${metrics.totalRevenue.toLocaleString('en-IN', { minimumFractionDigits: 0 })}`}
            sub={`₹${metrics.monthlyRevenue.toLocaleString('en-IN', { minimumFractionDigits: 0 })} this month`}
            color="#2E7D32"
          />
          <View style={styles.row}>
            <View style={[styles.metricCard, styles.halfCard]}>
              <Ionicons name="school-outline" size={18} color="#1565C0" />
              <Text style={styles.metricLabel}>Fees Collected</Text>
              <Text style={[styles.metricValue, { color: '#1565C0', fontSize: 16 }]}>
                ₹{metrics.totalFees.toLocaleString('en-IN', { minimumFractionDigits: 0 })}
              </Text>
            </View>
            <View style={[styles.metricCard, styles.halfCard]}>
              <Ionicons name="heart-outline" size={18} color="#AD1457" />
              <Text style={styles.metricLabel}>Donations</Text>
              <Text style={[styles.metricValue, { color: '#AD1457', fontSize: 16 }]}>
                ₹{metrics.totalDonations.toLocaleString('en-IN', { minimumFractionDigits: 0 })}
              </Text>
            </View>
          </View>
          <View style={styles.row}>
            <View style={[styles.metricCard, styles.halfCard]}>
              <Ionicons name="time-outline" size={18} color="#E65100" />
              <Text style={styles.metricLabel}>Pending</Text>
              <Text style={[styles.metricValue, { color: '#E65100' }]}>{metrics.pendingPayments}</Text>
            </View>
            <View style={[styles.metricCard, styles.halfCard]}>
              <Ionicons name="close-circle-outline" size={18} color={COLORS.error} />
              <Text style={styles.metricLabel}>Failed</Text>
              <Text style={[styles.metricValue, { color: COLORS.error }]}>{metrics.failedPayments}</Text>
            </View>
          </View>

          <View style={{ gap: 10, marginTop: 4 }}>
            <AccessibleBarChart
              testID="analytics-users-chart"
              title="Member & Role Distribution"
              subtitle={`Verified counts (${dateFilter} active window)`}
              data={[
                { key: 'students', label: 'Students', value: metrics.totalStudents, color: '#1565C0' },
                { key: 'teachers', label: 'Teachers', value: metrics.totalTeachers, color: '#7B1FA2' },
                { key: 'admins', label: 'Admins', value: metrics.totalAdmins, color: '#E65100' },
                { key: 'active', label: `Active (${dateFilter})`, value: metrics.activeUsers30d, color: COLORS.primary },
              ]}
              emptyMessage="No user records found for this organization."
            />
            <AccessibleBarChart
              testID="analytics-attendance-chart"
              title="Student Attendance Breakdown"
              subtitle={`${metrics.attendancePct}% overall attendance rate`}
              variant="stacked"
              data={[
                { key: 'present', label: 'Present', value: metrics.presentCount, color: '#059669' },
                { key: 'absent', label: 'Absent', value: metrics.absentCount, color: '#DC2626' },
              ]}
              emptyMessage="No attendance records logged yet."
            />
            <AccessibleBarChart
              testID="analytics-revenue-chart"
              title="Fee Collection & Donations"
              subtitle={`₹${metrics.monthlyRevenue.toLocaleString('en-IN', { minimumFractionDigits: 0 })} verified this month`}
              variant="stacked"
              data={[
                {
                  key: 'fees',
                  label: 'Academic Fees',
                  value: metrics.totalFees,
                  formattedValue: `₹${metrics.totalFees.toLocaleString('en-IN', { minimumFractionDigits: 0 })}`,
                  color: COLORS.primary,
                },
                {
                  key: 'donations',
                  label: 'Donations',
                  value: metrics.totalDonations,
                  formattedValue: `₹${metrics.totalDonations.toLocaleString('en-IN', { minimumFractionDigits: 0 })}`,
                  color: '#C6A15B',
                },
              ]}
              emptyMessage="No verified payment transactions yet."
              footerNote="Monthly admissions time-series and exam score histograms are omitted until backed by server-side rollups."
            />
          </View>

          <View style={{ height: 24 }} />
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  topBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: SPACING.md, paddingBottom: SPACING.sm,
    backgroundColor: COLORS.surface, borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  backBtn: {
    width: 48, height: 48, borderRadius: 24,
    alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.surfaceAlt,
  },
  topBarTitle: { fontSize: 20, fontWeight: '800', color: COLORS.textMain },
  lastRefreshed: { fontSize: 11, color: COLORS.textMuted, marginTop: 1 },
  refreshBtn: { padding: SPACING.sm },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  loadingText: { color: COLORS.textMuted, fontSize: 14 },
  errorBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: '#FEF3C7', paddingHorizontal: SPACING.md, paddingVertical: 8,
    borderBottomWidth: 1, borderBottomColor: '#FDE68A',
  },
  errorText: { color: '#92400E', fontSize: 12, flex: 1 },
  body: { padding: SPACING.md, gap: 10 },
  sectionHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 4, paddingHorizontal: 2, marginTop: 8,
  },
  sectionTitle: { fontSize: 13, fontWeight: '800', color: COLORS.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 },
  row: { flexDirection: 'row', gap: 10 },
  halfCard: { flex: 1, gap: 4 },
  metricCard: {
    backgroundColor: COLORS.surface, borderRadius: RADIUS.xxl,
    padding: SPACING.md, ...SHADOWS.card, gap: 6,
  },
  metricIcon: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center', marginBottom: 2,
  },
  metricLabel: { color: COLORS.textMuted, fontSize: 12, fontWeight: '600' },
  metricValue: { color: COLORS.primary, fontSize: 22, fontWeight: '800' },
  metricSub: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  exportRow: { gap: 10, marginBottom: 4 },
  exportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: SPACING.md,
    borderRadius: RADIUS.xl,
    borderWidth: 1.5,
    ...SHADOWS.card,
  },
  exportIconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textMain,
    marginBottom: 2,
  },
  exportSub: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  // 12.4 Date Filter Pills
  filterPillsContainer: {
    marginBottom: 4,
  },
  filterSectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
    marginBottom: 6,
    paddingHorizontal: 2,
  },
  pillsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingBottom: 4,
  },
  pillBtn: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pillBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  pillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  // 12.5 Course Export Section
  courseExportSection: {
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#E9D5FF',
    borderRadius: RADIUS.xl,
    padding: 12,
    marginBottom: 4,
  },
  courseExportSectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6B21A8',
    marginBottom: 8,
  },
  coursePillsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  courseExportPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#C084FC',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  courseExportPillActive: {
    backgroundColor: '#F3E8FF',
  },
  courseExportPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#7C3AED',
  },
});
