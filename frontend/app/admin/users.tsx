import { ScreenRefreshControl } from "@/components/ui";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  StatusBar, ActivityIndicator, Alert, ScrollView, TextInput, Modal,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
/* eslint-disable react-hooks/exhaustive-deps */
import { useRouter } from 'expo-router';
import { goBackOrReplace } from '@/lib/navigation';
import { collection, doc, getDoc, updateDoc, deleteDoc, where, setDoc, getDocs, limit, serverTimestamp, query } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '@/lib/firebase';
import { COLORS, SPACING, RADIUS, SHADOWS } from '@/constants/theme';
import { UserProfile, useAuth } from '@/context/AuthContext';
import { createAdminLog } from '@/lib/adminLogs';
import { hasPermission } from '@/lib/rbac';
import { isFounderEmail } from '@/lib/founderPolicy';
import { bulkUpdateUserStatus, updateUserRoleSecure } from '@/lib/adminOps';
import { APP_ROLES, canAssignRole, normalizeRole, type AppRole } from '@/lib/roles';
import { ADMIN_DEFAULT_PAGE_SIZE, fetchCursorPage } from '@/lib/adminPagination';
import { logFirestoreFailure } from '@/lib/firestoreDebug';
import { getEnrollmentDocId } from '@/lib/enrollments';
import { withTimeout } from '@/lib/errors';
import { useActiveOrganization, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import { useToast } from '@/components/ui/ToastProvider';
import { AdminTeacherProfileModal } from '@/components/admin/AdminTeacherProfileModal';
import { AdminCourseEnrollmentModal } from '@/components/admin/AdminCourseEnrollmentModal';
import { OFFICIAL_COURSES_CATALOG, mergeWithOfficialCourses } from '@/lib/officialCourses';
import {
  saveTeacherProfileAsAdmin,
  type TeacherProfile,
} from '@/lib/teacherIdentity';
import { allocateNextTeacherId } from '@/lib/teacherIdCounter';


type UserWithId = UserProfile & { id: string };

export default function AdminUsersScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast } = useToast();
  const { user, profile } = useAuth();
  const isFounder = isFounderEmail(profile?.email || user?.email);
  const isAdmin = isFounder || hasPermission(profile, 'admin.users.manage') || profile?.role === 'super_admin' || profile?.role === 'admin';
  const canBulk = isFounder || hasPermission(profile, 'admin.users.bulk') || profile?.role === 'super_admin' || profile?.role === 'admin';
  const { activeOrgId, isDefaultOrg } = useActiveOrganization();
  const [users, setUsers] = useState<UserWithId[]>([]);
  const [searchPool, setSearchPool] = useState<UserWithId[] | null>(null);
  const [availableCourses, setAvailableCourses] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [cursor, setCursor] = useState<any>(null);
  const cursorRef = useRef<any>(null);
  const [roleFilter, setRoleFilter] = useState<'all' | AppRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | UserWithId['status']>('all');
  const [fetching, setFetching] = useState(false);
  const fetchingRef = useRef(false);
  const [loadingTeacherProfileId, setLoadingTeacherProfileId] = useState<string | null>(null);
  const [selectedTeacherForEdit, setSelectedTeacherForEdit] = useState<Partial<TeacherProfile> | null>(null);
  const [showTeacherProfileModal, setShowTeacherProfileModal] = useState(false);
  const [studentForCourseEnrollment, setStudentForCourseEnrollment] = useState<UserWithId | null>(null);
  const [showCourseEnrollmentModal, setShowCourseEnrollmentModal] = useState(false);
  const [showBulkEnrollModal, setShowBulkEnrollModal] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim().toLowerCase()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  // Expand search scope across up to 250 org members when admin actively searches
  useEffect(() => {
    if (!isAdmin || debouncedSearch.length < 2) {
      setSearchPool(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const targetOrg = (activeOrgId || DEFAULT_ORGANIZATION_ID).trim();
        const constraints: any[] = [];
        if (!isDefaultOrg && targetOrg) {
          constraints.push(where('organization_id', '==', targetOrg));
        } else if (isDefaultOrg && profile?.role !== 'super_admin' && !isFounderEmail(profile?.email)) {
          constraints.push(where('organization_id', '==', DEFAULT_ORGANIZATION_ID));
        }
        if (roleFilter !== 'all') constraints.push(where('role', '==', roleFilter));
        if (statusFilter !== 'all') constraints.push(where('status', '==', statusFilter));
        constraints.push(limit(250));
        const snap = await getDocs(query(collection(db, 'users'), ...constraints));
        if (cancelled) return;
        const matched = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as any) }))
          .filter((u) => (u.organization_id || DEFAULT_ORGANIZATION_ID) === targetOrg)
          .map((u) => ({ ...u, role: normalizeRole(u.role, 'admin.users.search') })) as UserWithId[];
        setSearchPool(matched);
      } catch {
        if (!cancelled) setSearchPool(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, debouncedSearch, activeOrgId, isDefaultOrg, roleFilter, statusFilter, profile?.role, profile?.email]);

  const fetchUsers = useCallback(async (direction: 'next' | 'prev' | 'reset' = 'reset') => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    setFetching(true);
    if (direction === 'reset') {
      cursorRef.current = null;
      setCursor(null);
      setLoading(true);
    }
    try {
      const targetOrg = (activeOrgId || DEFAULT_ORGANIZATION_ID).trim();
      const extra: any[] = [];
      if (!isDefaultOrg && targetOrg) {
        extra.push(where('organization_id', '==', targetOrg));
      } else if (isDefaultOrg && profile?.role !== 'super_admin' && !isFounderEmail(profile?.email)) {
        extra.push(where('organization_id', '==', DEFAULT_ORGANIZATION_ID));
      }
      if (roleFilter !== 'all') extra.push(where('role', '==', roleFilter));
      if (statusFilter !== 'all') extra.push(where('status', '==', statusFilter));
      const activeCursor = direction === 'reset' ? null : cursorRef.current;
      const page = await fetchCursorPage<UserWithId>({
        ref: collection(db, 'users'),
        orderField: 'created_at',
        orderDirection: 'desc',
        pageSize: ADMIN_DEFAULT_PAGE_SIZE,
        cursor: activeCursor,
        direction: direction === 'reset' ? 'next' : direction,
        extra,
      });
      const scopedItems = page.items
        .filter((u) => {
          const docOrg = (u as any).organization_id || DEFAULT_ORGANIZATION_ID;
          return docOrg === targetOrg;
        })
        .map((u) => ({ ...u, role: normalizeRole((u as any).role, 'admin.users.list') })) as UserWithId[];

      if (direction === 'next') {
        setUsers((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...scopedItems.filter((x) => !seen.has(x.id))];
        });
      } else {
        setUsers(scopedItems);
      }
      const nextCur = direction === 'prev' ? page.prevCursor : page.nextCursor;
      cursorRef.current = nextCur || null;
      setCursor(nextCur || null);
    } catch (error: unknown) {
      logFirestoreFailure({ collection: 'users', operation: 'get', query: `role == ${roleFilter}; status == ${statusFilter}; orderBy created_at desc limit ${ADMIN_DEFAULT_PAGE_SIZE}`, role: profile?.role, status: profile?.status }, error);
      if (direction === 'reset') setUsers([]);
    } finally {
      setLoading(false);
      setFetching(false);
      fetchingRef.current = false;
    }
  }, [roleFilter, statusFilter, profile?.role, profile?.status, activeOrgId, isDefaultOrg]);

  const { refreshing, onRefresh } = usePullToRefresh(async () => {
    await fetchUsers('reset');
  });

  useEffect(() => {
    if (profile && !isAdmin) {
      router.replace('/unauthorized?required=admin');
      return;
    }
    if (isAdmin) {
      fetchUsers('reset');
      // Scope courses to active org — non-default orgs ONLY see their own courses (never inject MSLB official catalog)
      void (async () => {
        const targetOrg = (activeOrgId || DEFAULT_ORGANIZATION_ID).trim();
        try {
          const coursesRef = collection(db, 'courses');
          const snap = !isDefaultOrg
            ? await getDocs(query(coursesRef, where('organization_id', '==', targetOrg), limit(300)))
            : (profile?.role === 'super_admin' || isFounderEmail(profile?.email))
              ? await getDocs(query(coursesRef, limit(300)))
              : await getDocs(query(coursesRef, where('organization_id', '==', DEFAULT_ORGANIZATION_ID), limit(300)));
          const cList: Array<{ id: string; name: string }> = [];
          snap.forEach((d) => {
            const data = d.data();
            const docOrg = data.organization_id || DEFAULT_ORGANIZATION_ID;
            if (docOrg !== targetOrg) return;
            cList.push({ id: d.id, name: data.name || 'Course' });
          });
          setAvailableCourses(isDefaultOrg ? mergeWithOfficialCourses(cList) : cList);
        } catch {
          setAvailableCourses(isDefaultOrg ? OFFICIAL_COURSES_CATALOG : []);
        }
      })();
    }
  }, [isAdmin, roleFilter, statusFilter, activeOrgId, isDefaultOrg]);



  const handleGrantCourseAccess = (u: UserWithId) => {
    setStudentForCourseEnrollment(u);
    setShowCourseEnrollmentModal(true);
  };

  const updateUser = async (uid: string, updates: Partial<UserProfile> & { updated_at?: any; organization_id?: string }) => {
    try {
      const payload: Record<string, unknown> = {
        targetUid: uid,
        source: 'admin.users',
      };
      if (updates.status !== undefined) payload.status = updates.status;
      if (updates.role !== undefined) payload.role = updates.role;
      if (updates.name !== undefined) payload.name = updates.name;
      if ((updates as any).photo_url !== undefined) payload.photo_url = (updates as any).photo_url;
      if ((updates as any).teacher_id !== undefined) payload.teacher_id = (updates as any).teacher_id;

      if (updates.organization_id !== undefined) {
        payload.organizationId = updates.organization_id;
      } else if (updates.status === 'approved') {
        const targetUser = users.find((x) => x.id === uid) as (UserWithId & { organization_id?: string }) | undefined;
        if (!targetUser?.organization_id) {
          payload.organizationId = activeOrgId || DEFAULT_ORGANIZATION_ID;
        }
      }

      const callable = httpsCallable(functions, 'adminManageUser');
      await withTimeout(
        callable(payload),
        12000,
        'Updating user timed out'
      );
      await fetchUsers();
    } catch (err: any) {
      logFirestoreFailure({ collection: 'users', operation: 'update', path: `users/${uid}`, query: 'adminManageUser', role: profile?.role, status: profile?.status }, err);
      Alert.alert('Error', err?.message || 'Failed to update');
    }
  };

  const toggleSelected = (uid: string) => setSelectedIds((prev) => (prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]));
  const [bulkEnrolling, setBulkEnrolling] = useState(false);
  const [bulkEnrollProgress, setBulkEnrollProgress] = useState('');

  // Ghalati 7 Fix: 1-Tap Bulk Approve All Pending Students
  const pendingUsers = useMemo(() => users.filter((u) => u.status === 'pending'), [users]);

  const handleApproveAllPending = async () => {
    if (pendingUsers.length === 0) {
      Alert.alert('No Pending Users', 'There are no pending accounts waiting for approval.');
      return;
    }
    Alert.alert(
      'Approve All Pending',
      `Approve all ${pendingUsers.length} pending student(s) immediately?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: `Approve All (${pendingUsers.length})`,
          onPress: async () => {
            const pendingIds = pendingUsers.map((u) => u.id);
            const result = await bulkUpdateUserStatus({
              profile,
              performedBy: profile?.email || profile?.name || 'admin',
              userIds: pendingIds,
              status: 'approved',
            }).catch(() => ({ updated: 0 }));
            showToast({ type: 'success', message: `Successfully approved ${result.updated} pending user(s).` });
            await fetchUsers();
          },
        },
      ]
    );
  };

  const runBulkStatus = async (status: 'approved' | 'rejected' | 'deactivated' | 'pending') => {
    if (!canBulk || selectedIds.length === 0) return;
    const result = await bulkUpdateUserStatus({
      profile,
      performedBy: profile?.email || profile?.name || 'admin',
      userIds: selectedIds,
      status,
    }).catch(() => ({ updated: 0 }));
    setSelectedIds([]);
    showToast({ type: 'success', message: `Updated ${result.updated} user(s) to ${status}.` });
    await fetchUsers();
  };

  // 12.1 — Bulk student enrollment into a selected course (supports ALL 12 courses without Android alert limits)
  const runBulkEnroll = () => {
    if (!canBulk || selectedIds.length < 2 || !availableCourses.length) {
      Alert.alert('Bulk Enroll', availableCourses.length === 0 ? 'No courses available.' : 'Select at least 2 students first.');
      return;
    }
    setShowBulkEnrollModal(true);
  };

  const executeBulkEnrollInCourse = async (c: { id: string; name: string }) => {
    setShowBulkEnrollModal(false);
    setBulkEnrolling(true);
    let enrolled = 0;
    let failed = 0;
    const adminIdentity = profile?.email || profile?.name || 'admin';

    try {
      // Ensure course doc exists in Firestore
      await setDoc(doc(db, 'courses', c.id), {
        name: c.name,
        organization_id: activeOrgId || DEFAULT_ORGANIZATION_ID,
        status: 'active',
        updated_at: serverTimestamp(),
      }, { merge: true }).catch(() => {});

      for (let i = 0; i < selectedIds.length; i++) {
        const uid = selectedIds[i];
        setBulkEnrollProgress(`Enrolling ${i + 1}/${selectedIds.length}...`);
        try {
          const enrollmentDocId = getEnrollmentDocId(uid, c.id);
          await withTimeout(
            setDoc(doc(db, 'enrollments', enrollmentDocId), {
              user_id: uid,
              course_id: c.id,
              course_name: c.name,
              organization_id: activeOrgId || DEFAULT_ORGANIZATION_ID,
              status: 'active',
              enrolled_at: serverTimestamp(),
              created_at: serverTimestamp(),
              granted_by_admin: adminIdentity,
              granted_free: true,
              bulk_enrolled: true,
            }, { merge: true }),
            10000,
            'Enrolling student timed out'
          );
          await createAdminLog(profile, {
            action: 'bulk_enroll',
            performed_by: adminIdentity,
            target_id: uid,
            details: `Bulk enrolled in course: ${c.name} (${c.id}) without fees`,
          }).catch(() => {});
          enrolled++;
        } catch {
          failed++;
        }
      }
    } finally {
      setBulkEnrolling(false);
      setBulkEnrollProgress('');
      setSelectedIds([]);
    }
    Alert.alert(
      'Bulk Enrollment Done ✅',
      `${enrolled} students enrolled in "${c.name}" for free!` + (failed > 0 ? `\n${failed} failed` : ''),
      [{ text: 'OK' }]
    );
  };

  const handleApprove = (u: UserWithId) => {
    Alert.alert('Approve User', `Approve ${u.name}?`, [
      { text: 'Cancel' },
      { text: 'Approve', onPress: () => updateUser(u.id, { status: 'approved' }) },
    ]);
  };

  const handleReject = (u: UserWithId) => {
    Alert.alert('Reject User', `Reject ${u.name}?`, [
      { text: 'Cancel' },
      { text: 'Reject', style: 'destructive', onPress: () => updateUser(u.id, { status: 'rejected' as any }) },
    ]);
  };

  const handleDeactivate = (u: UserWithId) => {
    Alert.alert('Deactivate User', `Deactivate ${u.name}? They will lose access.`, [
      { text: 'Cancel' },
      { text: 'Deactivate', style: 'destructive', onPress: () => updateUser(u.id, { status: 'deactivated' as any }) },
    ]);
  };

  const handleReactivate = (u: UserWithId) => {
    Alert.alert('Reactivate User', `Reactivate ${u.name}?`, [
      { text: 'Cancel' },
      { text: 'Reactivate', onPress: () => updateUser(u.id, { status: 'pending' }) },
    ]);
  };

  const handleDelete = (u: UserWithId) => {
    Alert.alert('User Safety Action', `Choose how to remove ${u.name}.`, [
      { text: 'Cancel' },
      {
        text: 'Soft Delete',
        onPress: () => updateUser(u.id, { status: 'deactivated' as any }),
      },
      {
        text: 'Permanent Delete',
        style: 'destructive',
        onPress: () => Alert.alert(
          'Confirm Permanent Delete',
          `This will permanently remove ${u.name}'s Firestore profile. This cannot be undone.`,
          [
            { text: 'Cancel' },
            {
              text: 'Delete Forever',
              style: 'destructive',
              onPress: async () => {
                try {
                  await withTimeout(
                    deleteDoc(doc(db, 'users', u.id)),
                    10000,
                    'Deleting user timed out'
                  );
                  await setDoc(doc(db, 'public_profiles', u.id), {
                    uid: u.id,
                    status: 'deactivated',
                    searchable: false,
                    is_active: false,
                    organization_id: (u as any).organization_id || activeOrgId || DEFAULT_ORGANIZATION_ID,
                    updated_at: serverTimestamp(),
                  }, { merge: true }).catch(() => {});
                  await fetchUsers();
                } catch (err: any) {
                  logFirestoreFailure({ collection: 'users', operation: 'delete', path: `users/${u.id}`, query: 'permanently delete user', role: profile?.role, status: profile?.status }, err);
                  Alert.alert('Error', err?.message || 'Failed to delete user');
                }
              },
            },
          ],
        ),
      },
    ]);
  };

  const openFacultyProfileModal = async (u: UserWithId) => {
    setLoadingTeacherProfileId(u.id);
    try {
      const targetOrg = (u as any).organization_id || activeOrgId || DEFAULT_ORGANIZATION_ID;
      let existingData: Partial<TeacherProfile> | null = null;
      const directSnap = await withTimeout(getDoc(doc(db, 'teachers', u.id)), 6000).catch(() => null);
      if (directSnap?.exists()) {
        existingData = { id: directSnap.id, ...(directSnap.data() as any) };
      } else {
        const byUidSnap = await withTimeout(
          getDocs(query(collection(db, 'teachers'), where('user_uid', '==', u.id))),
          6000
        ).catch(() => null);
        const matchDoc = byUidSnap?.docs.find(
          (d) => (d.data().organization_id || DEFAULT_ORGANIZATION_ID) === targetOrg
        );
        if (matchDoc) {
          existingData = { id: matchDoc.id, ...(matchDoc.data() as any) };
        }
      }

      setSelectedTeacherForEdit({
        ...(existingData || {}),
        id: existingData?.id || u.id,
        user_uid: existingData?.user_uid || u.id,
        name: existingData?.name || u.name,
        email: existingData?.email || u.email,
        phone: existingData?.phone || u.phone,
        status: ((existingData?.status || u.status) as any) || 'approved',
        photo_url: existingData?.photo_url || u.photo_url,
      });
      setShowTeacherProfileModal(true);
    } finally {
      setLoadingTeacherProfileId(null);
    }
  };

  const handleToggleRole = (u: UserWithId) => {
    const actorRole = normalizeRole(profile?.role, 'admin.users.actor');
    const currentRole = normalizeRole(u.role, 'admin.users.current');
    const candidateRoles: AppRole[] = APP_ROLES.filter((role) => role !== currentRole && canAssignRole(actorRole, role));
    if (!candidateRoles.length) {
      Alert.alert('Not Allowed', "You cannot change this user's role.");
      return;
    }
    const nextRole = candidateRoles.includes('teacher') ? 'teacher' : candidateRoles[0];
    Alert.alert('Change Role', `Change ${u.name} from ${currentRole} to ${nextRole}?`, [
      { text: 'Cancel' },
      {
        text: 'Update',
        onPress: async () => {
          try {
            await updateUserRoleSecure({
              actorProfile: profile,
              actorId: profile?.email || profile?.name || 'admin',
              targetUserId: u.id,
              previousRole: u.role,
              nextRole,
              organizationId: (u as any).organization_id || activeOrgId || DEFAULT_ORGANIZATION_ID,
            });
            if (nextRole === 'teacher') {
              try {
                const targetOrg = (u as any).organization_id || activeOrgId || DEFAULT_ORGANIZATION_ID;
                const nextTeacherId = await allocateNextTeacherId(targetOrg);
                await saveTeacherProfileAsAdmin({
                  id: u.id,
                  user_uid: u.id,
                  name: u.name || 'Teacher',
                  email: u.email || '',
                  phone: u.phone || '',
                  teacher_id: nextTeacherId,
                  title: 'Teacher',
                  organization_id: targetOrg,
                  status: 'approved',
                  verification_status: 'pending',
                  assigned_courses: [],
                  courses: [],
                }, profile);
              } catch (autoErr) {
                console.warn('[admin/users] auto teacher profile creation warning:', autoErr);
              }
            }
            await createAdminLog(profile, { action: 'user_role_update', performed_by: profile?.email || profile?.name || 'admin', target_id: u.id, details: `${currentRole}->${nextRole}` }).catch(() => {});
            await fetchUsers();
          } catch (err: any) {
            Alert.alert('Error', err?.message || 'Failed to update role');
          }
        },
      },
    ]);
  };

  const ROLE_COLORS: Record<string, { bg: string; text: string }> = {
    admin: { bg: '#FEF3C7', text: '#92400E' },
    teacher: { bg: '#E3F2FD', text: '#1565C0' },
    student: { bg: '#E8F5E9', text: '#2E7D32' },
  };

  const renderUser = ({ item }: { item: UserWithId }) => {
    const rc = ROLE_COLORS[item.role] || ROLE_COLORS.student;
    return (
      <View style={styles.userCard} testID={`user-card-${item.id}`}>
      {canBulk ? (
          <TouchableOpacity style={{ position: 'absolute', right: 8, top: 8 }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} onPress={() => toggleSelected(item.id)} accessibilityRole="checkbox" accessibilityLabel={`Select user ${item.name || item.email || item.id}`} accessibilityState={{ checked: selectedIds.includes(item.id) }}>
            <Ionicons name={selectedIds.includes(item.id) ? 'checkbox' : 'square-outline'} size={20} color={COLORS.primary} />
          </TouchableOpacity>
        ) : null}
        <View style={styles.userTop}>
          {item.photo_url ? (
            <Image source={{ uri: item.photo_url }} style={styles.avatar} contentFit="cover" cachePolicy="memory-disk" accessibilityLabel={`${item.name || 'User'} avatar`} />
          ) : (
            <View style={styles.avatarFallback}>
              <Ionicons name={(item.avatar as any) || 'person'} size={18} color={COLORS.primary} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.userName}>{item.name}</Text>
            <Text style={styles.userEmail}>{item.email}</Text>
          </View>
          <View style={[styles.roleBadge, { backgroundColor: rc.bg }]}>
            <Text style={[styles.roleBadgeText, { color: rc.text }]}>{item.role}</Text>
          </View>
          {item.status === 'pending' && (
            <TouchableOpacity
              style={styles.quickCardApproveBadge}
              onPress={() => updateUser(item.id, { status: 'approved' })}
              testID={`quick-card-approve-${item.id}`}
              accessibilityLabel="1-Tap Approve"
            >
              <Ionicons name="checkmark" size={13} color="#FFFFFF" />
              <Text style={styles.quickCardApproveText}>Approve</Text>
            </TouchableOpacity>
          )}
        </View>
        <View style={styles.userBottom}>
          <View style={[
            styles.statusBadge,
            item.status === 'approved'
              ? styles.approvedBadge
              : item.status === 'deactivated' || item.status === 'rejected'
                ? styles.deactivatedBadge
                : styles.pendingBadge,
          ]}>
            <Text style={[
              styles.statusText,
              item.status === 'approved'
                ? styles.approvedText
                : item.status === 'deactivated' || item.status === 'rejected'
                  ? styles.deactivatedText
                  : styles.pendingText,
            ]}>
              {item.status}
            </Text>
          </View>
          {item.role !== 'admin' && (
            <View style={styles.actionRow}>
              {item.status === 'pending' && (
                <>
                  <TouchableOpacity
                    style={styles.approveBtn}
                    onPress={() => handleApprove(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`Approve ${item.name}`}
                    testID={`approve-btn-${item.id}`}
                  >
                    <Ionicons name="checkmark-circle" size={16} color="#FFF" />
                    <Text style={styles.approveBtnText}>Approve</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.rejectBtn}
                    onPress={() => handleReject(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`Reject ${item.name}`}
                    testID={`reject-btn-${item.id}`}
                  >
                    <Text style={styles.rejectBtnText}>Reject</Text>
                  </TouchableOpacity>
                </>
              )}
              {item.status === 'approved' && (
                <TouchableOpacity
                  style={styles.deactivateBtn}
                  onPress={() => handleDeactivate(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`Deactivate ${item.name}`}
                  testID={`deactivate-btn-${item.id}`}
                >
                  <Text style={styles.deactivateBtnText}>Deactivate</Text>
                </TouchableOpacity>
              )}
              {(item.status === 'deactivated' || item.status === 'rejected') && (
                <TouchableOpacity
                  style={styles.reactivateBtn}
                  onPress={() => handleReactivate(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`Set ${item.name} back to pending`}
                  testID={`reactivate-btn-${item.id}`}
                >
                  <Text style={styles.reactivateBtnText}>Set Pending</Text>
                </TouchableOpacity>
              )}
              {item.role === 'student' && (
                <TouchableOpacity
                  style={styles.courseAccessBtn}
                  onPress={() => handleGrantCourseAccess(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`Grant free course access to ${item.name}`}
                  testID={`grant-course-btn-${item.id}`}
                >
                  <Ionicons name="school" size={14} color="#059669" />
                  <Text style={styles.courseAccessBtnText}>Grant Course Free</Text>
                </TouchableOpacity>
              )}
              {item.role === 'teacher' && (
                <TouchableOpacity
                  style={styles.courseAccessBtn}
                  onPress={() => void openFacultyProfileModal(item)}
                  disabled={loadingTeacherProfileId === item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit faculty profile for ${item.name}`}
                  accessibilityState={{ disabled: loadingTeacherProfileId === item.id, busy: loadingTeacherProfileId === item.id }}
                  testID={`edit-teacher-profile-btn-${item.id}`}
                >
                  {loadingTeacherProfileId === item.id ? (
                    <ActivityIndicator size="small" color="#059669" />
                  ) : (
                    <>
                      <Ionicons name="ribbon-outline" size={14} color="#059669" />
                      <Text style={styles.courseAccessBtnText}>Faculty Profile</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.roleBtn}
                onPress={() => handleToggleRole(item)}
                accessibilityRole="button"
                accessibilityLabel={`${item.role === 'student' ? 'Make teacher' : 'Make student'}: ${item.name}`}
                testID={`toggle-role-btn-${item.id}`}
              >
                <Text style={styles.roleBtnText}>
                  {item.role === 'student' ? 'Make Teacher' : 'Make Student'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={() => handleDelete(item)}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${item.name}`}
                testID={`delete-user-btn-${item.id}`}
              >
                <Text style={styles.deleteBtnText}>Delete</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    );
  };

  if (profile && !isAdmin) return null;
  const activeList = debouncedSearch.length >= 2 && searchPool ? searchPool : users;
  const filteredUsers = activeList.filter((item) => (
    !debouncedSearch
      || (item.name || '').toLowerCase().includes(debouncedSearch)
      || (item.email || '').toLowerCase().includes(debouncedSearch)
  ));

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => goBackOrReplace(router, '/more')}
          accessibilityRole="button"
          accessibilityLabel="Close manage users"
          testID="admin-users-back-btn"
        >
          <Ionicons name="close" size={22} color={COLORS.textMain} />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Manage Users</Text>
        <TouchableOpacity
          onPress={() => { void fetchUsers(); }}
          accessibilityRole="button"
          accessibilityLabel="Refresh users list"
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          testID="refresh-users-btn"
        >
          <Ionicons name="refresh" size={22} color={COLORS.primary} />
        </TouchableOpacity>
      </View>
      {canBulk ? (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: SPACING.md, gap: 8, paddingBottom: 6 }}>
            {pendingUsers.length > 0 && (
              <TouchableOpacity
                style={[styles.approveBtn, { backgroundColor: '#059669' }]}
                onPress={handleApproveAllPending}
                accessibilityRole="button"
                accessibilityLabel={`Approve all ${pendingUsers.length} pending users`}
                testID="approve-all-pending-btn"
              >
                <Ionicons name="checkmark-done" size={15} color="#FFF" />
                <Text style={styles.approveBtnText}>Approve All Pending ({pendingUsers.length})</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.approveBtn}
              accessibilityRole="button"
              accessibilityLabel={`Bulk approve ${selectedIds.length} selected users`}
              onPress={() => runBulkStatus('approved')}
            ><Text style={styles.approveBtnText}>Bulk Approve ({selectedIds.length})</Text></TouchableOpacity>
            <TouchableOpacity
              style={styles.deactivateBtn}
              accessibilityRole="button"
              accessibilityLabel={`Bulk deactivate ${selectedIds.length} selected users`}
              onPress={() => runBulkStatus('deactivated')}
            ><Text style={styles.deactivateBtnText}>Bulk Deactivate</Text></TouchableOpacity>
            <TouchableOpacity
              style={styles.rejectBtn}
              accessibilityRole="button"
              accessibilityLabel={`Bulk reject ${selectedIds.length} selected users`}
              onPress={() => runBulkStatus('rejected')}
            ><Text style={styles.rejectBtnText}>Bulk Reject</Text></TouchableOpacity>
            {/* 12.1 — Bulk Enroll button (only when 2+ selected) */}
            {selectedIds.length >= 2 && (
              <TouchableOpacity
                style={styles.bulkEnrollBtn}
                onPress={runBulkEnroll}
                disabled={bulkEnrolling}
                accessibilityRole="button"
                accessibilityLabel={`Enroll ${selectedIds.length} selected students in a course`}
                accessibilityState={{ disabled: bulkEnrolling, busy: bulkEnrolling }}
              >
                {bulkEnrolling
                  ? <ActivityIndicator size="small" color="#FFF" />
                  : <Ionicons name="school" size={14} color="#FFF" />}
                <Text style={styles.bulkEnrollBtnText}>
                  {bulkEnrolling ? bulkEnrollProgress : `Enroll in Course (${selectedIds.length})`}
                </Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        </View>
      ) : null}
      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={COLORS.primary} /></View>
      ) : (
        <FlatList removeClippedSubviews initialNumToRender={10} maxToRenderPerBatch={10} windowSize={5}
          ListHeaderComponent={(
            <View style={{ gap: 8, marginBottom: 10 }}>
              {pendingUsers.length > 0 && (
                <View style={styles.pendingAlertBanner}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pendingAlertTitle}>
                      {pendingUsers.length} Pending Registration{pendingUsers.length > 1 ? 's' : ''}
                    </Text>
                    <Text style={styles.pendingAlertSub}>
                      Pending registrations awaiting email verification or admin review
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.approveAllBtn}
                    onPress={handleApproveAllPending}
                    accessibilityRole="button"
                    accessibilityLabel={`Approve all ${pendingUsers.length} pending registrations`}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="checkmark-done" size={15} color="#FFFFFF" />
                    <Text style={styles.approveAllBtnText}>Approve All ({pendingUsers.length})</Text>
                  </TouchableOpacity>
                </View>
              )}
              <TextInput
                style={styles.searchInput}
                placeholder="Search users by name or email"
                placeholderTextColor={COLORS.textMuted}
                value={search}
                onChangeText={setSearch}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChipsRow}>
                {([
                  { key: 'all', label: 'All Roles' },
                  { key: 'student', label: 'Students' },
                  { key: 'teacher', label: 'Teachers' },
                  { key: 'admin', label: 'Admins' },
                ] as const).map((rf) => {
                  const active = roleFilter === rf.key;
                  return (
                    <TouchableOpacity
                      key={rf.key}
                      style={[styles.filterChip, active && styles.filterChipActive]}
                      onPress={() => setRoleFilter(rf.key as any)}
                      accessibilityRole="tab"
                      accessibilityLabel={`Filter by role: ${rf.label}`}
                      accessibilityState={{ selected: active }}
                      testID={rf.key === 'all' ? 'role-filter-btn' : `role-chip-${rf.key}`}
                    >
                      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{rf.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChipsRow}>
                {([
                  { key: 'all', label: 'All Status' },
                  { key: 'pending', label: 'Pending' },
                  { key: 'approved', label: 'Approved' },
                  { key: 'deactivated', label: 'Deactivated' },
                  { key: 'rejected', label: 'Rejected' },
                ] as const).map((sf) => {
                  const active = statusFilter === sf.key;
                  return (
                    <TouchableOpacity
                      key={sf.key}
                      style={[styles.filterChip, active && styles.filterChipActive]}
                      onPress={() => setStatusFilter(sf.key as any)}
                      accessibilityRole="tab"
                      accessibilityLabel={`Filter by status: ${sf.label}`}
                      accessibilityState={{ selected: active }}
                      testID={sf.key === 'all' ? 'status-filter-btn' : `status-chip-${sf.key}`}
                    >
                      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{sf.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}
          data={filteredUsers}
          refreshControl={<ScreenRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          keyExtractor={(item) => item.id}
          renderItem={renderUser}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          testID="users-list"
          ListEmptyComponent={
            <View style={styles.center}><Text style={styles.emptyText}>No users found</Text></View>
          }
          ListFooterComponent={
            cursor ? (
              <TouchableOpacity
                style={styles.loadMoreBtn}
                accessibilityRole="button"
                accessibilityLabel="Load more users"
                accessibilityState={{ disabled: fetching, busy: fetching }}
                onPress={() => void fetchUsers('next')}
                disabled={fetching}
              >
                {fetching ? (
                  <ActivityIndicator size="small" color={COLORS.primary} />
                ) : (
                  <Text style={styles.loadMoreBtnText}>Load More Users</Text>
                )}
              </TouchableOpacity>
            ) : null
          }
        />
      )}
      <AdminTeacherProfileModal
        visible={showTeacherProfileModal}
        onClose={() => setShowTeacherProfileModal(false)}
        initialTeacher={selectedTeacherForEdit}
        onTeacherSaved={fetchUsers}
      />

      {/* Individual Student Free Course Enrollment Modal (ALL 12 courses with multi-select) */}
      <AdminCourseEnrollmentModal
        visible={showCourseEnrollmentModal}
        onClose={() => {
          setShowCourseEnrollmentModal(false);
          setStudentForCourseEnrollment(null);
        }}
        student={studentForCourseEnrollment}
        availableCourses={availableCourses}
        activeOrgId={activeOrgId}
        onEnrollmentUpdated={fetchUsers}
      />

      {/* Bulk Course Enrollment Modal */}
      <Modal
        visible={showBulkEnrollModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowBulkEnrollModal(false)}
      >
        <View style={styles.bulkModalOverlay}>
          <View style={styles.bulkModalContainer}>
            <View style={styles.bulkModalHeader}>
              <View>
                <Text style={styles.bulkModalTitle}>Bulk Enroll {selectedIds.length} Students</Text>
                <Text style={styles.bulkModalSubtitle}>Select any course to grant free access to all selected students</Text>
              </View>
              <TouchableOpacity
                onPress={() => setShowBulkEnrollModal(false)}
                style={{ padding: 4 }}
                accessibilityRole="button"
                accessibilityLabel="Close bulk enrollment modal"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={22} color={COLORS.textMuted} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 380, padding: 12 }}>
              {availableCourses.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  style={styles.bulkCourseOption}
                  accessibilityRole="button"
                  accessibilityLabel={`Enroll ${selectedIds.length} students in ${c.name}`}
                  onPress={() => executeBulkEnrollInCourse(c)}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bulkCourseName}>{c.name}</Text>
                    <Text style={styles.bulkCourseSub}>Official Madrasa Course • Free Grant</Text>
                  </View>
                  <Ionicons name="arrow-forward-circle" size={22} color={COLORS.primary} />
                </TouchableOpacity>
              ))}
            </ScrollView>
            <View style={styles.bulkModalFooter}>
              <TouchableOpacity
                style={styles.bulkCancelBtn}
                accessibilityRole="button"
                accessibilityLabel="Cancel bulk enrollment"
                onPress={() => setShowBulkEnrollModal(false)}
              >
                <Text style={styles.bulkCancelText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  topBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: SPACING.md, paddingBottom: SPACING.sm,
    backgroundColor: COLORS.surface, borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  backBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: COLORS.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  topBarTitle: { fontSize: 20, fontWeight: '800', color: COLORS.textMain },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.lg },
  emptyText: {
    fontSize: 16,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: SPACING.md,
  },
  list: { padding: SPACING.md, gap: SPACING.sm, paddingBottom: 30 },
  userCard: { backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, padding: SPACING.md, ...SHADOWS.card, borderWidth: 1, borderColor: COLORS.border, marginBottom: 8 },
  userTop: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 10, gap: 10 },
  searchInput: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    color: COLORS.textMain,
    fontSize: 15,
    ...SHADOWS.card,
  },
  avatar: { width: 38, height: 38, borderRadius: 19 },
  avatarFallback: {
    width: 38, height: 38, borderRadius: 19, backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center', justifyContent: 'center',
  },
  userName: { fontSize: 16, fontWeight: '700', color: COLORS.textMain },
  userEmail: { fontSize: 13, color: COLORS.textMuted, marginTop: 2 },
  roleBadge: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleBadgeText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  userBottom: { gap: SPACING.sm },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4 },
  filterChipsRow: { gap: 6, paddingVertical: 2 },
  filterChip: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: RADIUS.full,
    backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border,
  },
  filterChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  filterChipText: { fontSize: 12, fontWeight: '600', color: COLORS.textMuted },
  filterChipTextActive: { color: '#FFFFFF', fontWeight: '700' },
  loadMoreBtn: {
    marginTop: 8, marginBottom: 16, paddingVertical: 11, borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  loadMoreBtnText: { color: COLORS.primary, fontWeight: '700', fontSize: 13 },
  statusBadge: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingBadge: { backgroundColor: '#FEF3C7' },
  approvedBadge: { backgroundColor: '#D1FAE5' },
  deactivatedBadge: { backgroundColor: '#FEF2F2' },
  statusText: { fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
  pendingText: { color: '#92400E' },
  approvedText: { color: '#065F46' },
  deactivatedText: { color: COLORS.error },
  approveBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.success, paddingHorizontal: 14, paddingVertical: 8, borderRadius: RADIUS.xxl },
  approveBtnText: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  rejectBtn: { borderWidth: 1, borderColor: COLORS.error, paddingHorizontal: 14, paddingVertical: 7, borderRadius: RADIUS.xxl },
  rejectBtnText: { color: COLORS.error, fontSize: 13, fontWeight: '600' },
  deactivateBtn: { borderWidth: 1, borderColor: COLORS.error, paddingHorizontal: SPACING.md, paddingVertical: 7, borderRadius: RADIUS.xxl },
  deactivateBtnText: { color: COLORS.error, fontSize: 12, fontWeight: '600' },
  reactivateBtn: { backgroundColor: '#E3F2FD', paddingHorizontal: 14, paddingVertical: 8, borderRadius: RADIUS.xxl },
  reactivateBtnText: { color: '#1565C0', fontSize: 13, fontWeight: '700' },
  roleBtn: { backgroundColor: '#EEF2FF', paddingHorizontal: 14, paddingVertical: 8, borderRadius: RADIUS.xxl },
  roleBtnText: { color: '#3730A3', fontSize: 13, fontWeight: '700' },
  courseAccessBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#ECFDF5', paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADIUS.xxl, borderWidth: 1, borderColor: '#A7F3D0' },
  courseAccessBtnText: { color: '#047857', fontSize: 12, fontWeight: '700' },
  deleteBtn: { backgroundColor: '#FEF2F2', paddingHorizontal: 14, paddingVertical: 8, borderRadius: RADIUS.xxl, borderWidth: 1, borderColor: COLORS.error },
  deleteBtnText: { color: COLORS.error, fontSize: 13, fontWeight: '700' },
  // 12.1 — Bulk Enroll
  bulkEnrollBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#0EA5E9', paddingHorizontal: 14, paddingVertical: 8, borderRadius: RADIUS.xxl },
  bulkEnrollBtnText: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  bulkModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: SPACING.md },
  bulkModalContainer: { width: '100%', maxWidth: 480, backgroundColor: '#FFFFFF', borderRadius: RADIUS.lg, overflow: 'hidden' },
  bulkModalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  bulkModalTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  bulkModalSubtitle: { fontSize: 12, color: '#64748B', marginTop: 2 },
  bulkCourseOption: { flexDirection: 'row', alignItems: 'center', padding: SPACING.sm, borderRadius: RADIUS.md, borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 8, backgroundColor: '#F8FAFC' },
  bulkCourseName: { fontSize: 14, fontWeight: '700', color: '#1E293B' },
  bulkCourseSub: { fontSize: 11, color: '#059669', marginTop: 2, fontWeight: '600' },
  bulkModalFooter: { padding: SPACING.sm, borderTopWidth: 1, borderTopColor: '#F1F5F9', alignItems: 'flex-end', backgroundColor: '#F8FAFC' },
  bulkCancelBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: RADIUS.md, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1' },
  bulkCancelText: { fontSize: 13, fontWeight: '600', color: '#475569' },
  pendingAlertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: SPACING.xs,
    gap: 12,
  },
  pendingAlertTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#92400E',
  },
  pendingAlertSub: {
    fontSize: 11,
    color: '#B45309',
    marginTop: 2,
  },
  approveAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#059669',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    gap: 6,
  },
  approveAllBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  quickCardApproveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#059669',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    gap: 4,
  },
  quickCardApproveText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
