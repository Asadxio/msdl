import React, { useState } from 'react';
import {
  Alert,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { deleteUser } from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getApp } from 'firebase/app';
import { UIButton, InlineError } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { createPrivacyRequest } from '@/lib/legal';
import { auth } from '@/lib/firebase';
import { COLORS, RADIUS, SHADOWS, SPACING, TYPOGRAPHY } from '@/constants/theme';
import { normalizeFirebaseError } from '@/lib/errors';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { goBackOrReplace } from '@/lib/navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function DataPrivacyScreen() {
  const { user, signOut } = useAuth();
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState<'deletion' | 'export' | 'direct_delete' | null>(null);
  const [error, setError] = useState('');
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [deleteConfirmationInput, setDeleteConfirmationInput] = useState('');
  const insets = useSafeAreaInsets();

  const submit = async (type: 'deletion' | 'export') => {
    if (!user?.uid || loading) return;
    const trimmed = reason.trim();
    if (trimmed.length < 8) {
      setError('Please provide at least 8 characters so support can process your request safely.');
      return;
    }
    setError('');
    setLoading(type);
    try {
      await createPrivacyRequest(user.uid, type, trimmed);
      Alert.alert('Request submitted', `Your ${type} request was recorded and queued for review.`);
      setReason('');
    } catch (err) {
      const msg = normalizeFirebaseError(err, 'Could not submit your privacy request. Please try again.');
      setError(msg);
      Alert.alert('Request Failed', msg);
    } finally {
      setLoading(null);
    }
  };

  const handlePermanentAccountDeletion = async () => {
    if (!auth.currentUser || !user?.uid) return;
    if (deleteConfirmationInput.trim().toUpperCase() !== 'DELETE') {
      Alert.alert('Confirmation Mismatch', 'Please type DELETE in capital letters to confirm account deletion.');
      return;
    }

    setLoading('direct_delete');
    try {
      const uid = user.uid;

      // 1. Process server-side personal data deletion & anonymization (Firestore, tokens, presence, storage, Auth)
      const functions = getFunctions(getApp(), 'us-central1');
      const processFn = httpsCallable<{ targetUid: string; reason?: string }, { success: boolean; message?: string }>(
        functions,
        'processAccountDeletion'
      );
      const res = await processFn({ targetUid: uid, reason: 'Immediate user self-service account deletion' });
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Server-side account deletion failed.');
      }

      // 2. Record immediate deletion request in compliance audit trail
      try {
        await createPrivacyRequest(uid, 'deletion', 'Immediate user self-service account deletion');
      } catch (auditErr) {
        console.warn('Could not create privacy deletion request audit:', auditErr);
      }

      // 3. Client-side Firebase Auth cleanup (handled gracefully as server has already deleted Auth record)
      if (auth.currentUser) {
        try {
          await deleteUser(auth.currentUser);
        } catch (authErr: any) {
          // auth/user-not-found is expected because backend processAccountDeletion already removed the user
          if (authErr?.code !== 'auth/user-not-found') {
            console.warn('Client-side deleteUser non-critical code:', authErr?.code);
          }
        }
      }

      // 3. Clear auth and redirect
      setDeleteModalVisible(false);
      try {
        await signOut();
      } catch (signOutErr) {
        console.warn('Sign out cleanup notice:', signOutErr);
      }
      Alert.alert('Account Deleted', 'Your account has been permanently deleted from Suffah.');
      router.replace('/auth/login');
    } catch (err: any) {
      if (err?.code === 'auth/requires-recent-login') {
        Alert.alert(
          'Re-authentication Required',
          'For security, please log out and log back in before deleting your account.'
        );
      } else {
        Alert.alert('Deletion Failed', err?.message || 'Could not delete account at this time.');
      }
    } finally {
      setLoading(null);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + SPACING.md, backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: isDark ? 1 : 0 }]}>
            <TouchableOpacity style={styles.backButton} onPress={() => goBackOrReplace(router, '/settings')} accessibilityRole="button" accessibilityLabel="Go back">
              <Ionicons name="chevron-back" size={18} color={isDark ? '#34D399' : COLORS.primary} />
              <Text style={[styles.backText, isDark && { color: '#34D399' }]}>Back</Text>
            </TouchableOpacity>
            <Text allowFontScaling accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Data & Privacy Controls</Text>
            <Text allowFontScaling style={[styles.body, { color: colors.textMuted }]}>
              Manage your personal data in compliance with Google Play Data Safety and Madrasa Institutional Privacy Policy.
            </Text>
            <InlineError message={error} />
            <TextInput
              style={[styles.input, { backgroundColor: isDark ? '#132C23' : COLORS.surface, borderColor: colors.border, color: colors.text }]}
              multiline
              value={reason}
              onChangeText={setReason}
              placeholder="Reason or legal request details (for data export or admin review)"
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="Privacy request reason"
              maxLength={600}
            />
            <UIButton label="Request Data Export" onPress={() => submit('export')} loading={loading === 'export'} />
            <UIButton label="Request Account Deletion" onPress={() => submit('deletion')} loading={loading === 'deletion'} variant="secondary" />

            {/* In-App Permanent Deletion (Google Play Store Required) */}
            <View style={[styles.dangerBox, isDark && { backgroundColor: '#2B1418', borderColor: '#7F1D1D' }]}>
              <View style={styles.dangerHeader}>
                <Ionicons name="warning" size={18} color={isDark ? '#F87171' : '#DC2626'} />
                <Text style={[styles.dangerTitle, isDark && { color: '#FCA5A5' }]}>Permanent Account Deletion</Text>
              </View>
              <Text style={[styles.dangerText, isDark && { color: '#FECACA' }]}>
                Permanently deletes your login account, personal profile, and authentication records. Academic records are preserved for institutional certification audit.
              </Text>
              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={() => setDeleteModalVisible(true)}
                accessibilityRole="button"
                accessibilityLabel="Delete Account Permanently"
              >
                <Ionicons name="trash-outline" size={16} color="#FFFFFF" />
                <Text style={styles.deleteBtnText}>Delete My Account Permanently</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Confirmation Modal */}
      <Modal visible={deleteModalVisible} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: isDark ? 1 : 0 }]}>
            <View style={[styles.modalIconCircle, isDark && { backgroundColor: '#3B151A' }]}>
              <Ionicons name="trash" size={28} color={isDark ? '#F87171' : '#DC2626'} />
            </View>
            <Text style={[styles.modalTitle, { color: colors.text }]}>Delete Account?</Text>
            <Text style={[styles.modalBody, { color: colors.textMuted }]}>
              This action is permanent and cannot be undone. To confirm, type <Text style={{ fontWeight: '800', color: isDark ? '#F87171' : '#DC2626' }}>DELETE</Text> below:
            </Text>
            <TextInput
              style={[styles.confirmInput, { backgroundColor: isDark ? '#132C23' : COLORS.surface, borderColor: colors.border, color: colors.text }]}
              value={deleteConfirmationInput}
              onChangeText={setDeleteConfirmationInput}
              placeholder="Type DELETE"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="characters"
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.cancelBtn, isDark && { backgroundColor: '#1E293B', borderColor: '#334155' }]}
                onPress={() => {
                  setDeleteModalVisible(false);
                  setDeleteConfirmationInput('');
                }}
                disabled={loading === 'direct_delete'}
                accessibilityRole="button"
                accessibilityLabel="Cancel account deletion"
                accessibilityState={{ disabled: loading === 'direct_delete' }}
              >
                <Text style={[styles.cancelBtnText, isDark && { color: '#E2E8F0' }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.confirmDeleteBtn,
                  deleteConfirmationInput.trim().toUpperCase() !== 'DELETE' && styles.disabledBtn,
                ]}
                onPress={handlePermanentAccountDeletion}
                disabled={deleteConfirmationInput.trim().toUpperCase() !== 'DELETE' || loading === 'direct_delete'}
                accessibilityRole="button"
                accessibilityLabel="Confirm permanent account deletion"
                accessibilityState={{ disabled: deleteConfirmationInput.trim().toUpperCase() !== 'DELETE' || loading === 'direct_delete', busy: loading === 'direct_delete' }}
              >
                {loading === 'direct_delete' ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.confirmDeleteBtnText}>Confirm Delete</Text>
                )}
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
  scrollContent: { padding: SPACING.md, paddingBottom: 40 },
  card: { backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, padding: SPACING.md, gap: 12, ...SHADOWS.card },
  backButton: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4 },
  backText: { color: COLORS.primary, fontWeight: '800', fontSize: 13 },
  title: { ...TYPOGRAPHY.heading, color: COLORS.textMain, fontWeight: '800' },
  body: { ...TYPOGRAPHY.body, color: COLORS.textMuted, lineHeight: 20 },
  input: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    color: COLORS.textMain,
    fontSize: 14,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  dangerBox: {
    marginTop: SPACING.md,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FEE2E2',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  dangerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dangerTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#DC2626',
  },
  dangerText: {
    fontSize: 12,
    color: '#7F1D1D',
    lineHeight: 18,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#DC2626',
    borderRadius: RADIUS.md,
    paddingVertical: 12,
    marginTop: 4,
  },
  deleteBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    alignItems: 'center',
    gap: SPACING.sm,
    ...SHADOWS.card,
  },
  modalIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#1F2937',
  },
  modalBody: {
    fontSize: 13,
    color: '#4B5563',
    textAlign: 'center',
    lineHeight: 18,
  },
  confirmInput: {
    width: '100%',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
    color: '#DC2626',
    marginVertical: 6,
  },
  modalActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    width: '100%',
    marginTop: SPACING.xs,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
  },
  confirmDeleteBtn: {
    flex: 1.2,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmDeleteBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  disabledBtn: {
    opacity: 0.5,
  },
});
