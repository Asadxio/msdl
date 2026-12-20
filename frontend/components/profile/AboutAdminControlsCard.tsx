import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SHADOWS } from '@/constants/theme';

export type ExportableCollectionName = 'users' | 'courses' | 'payments' | 'feedback';

export interface AboutAdminControlsSharedStyles {
  bodyText: StyleProp<TextStyle>;
  subTitle: StyleProp<TextStyle>;
  secondaryBtn: StyleProp<ViewStyle>;
  secondaryBtnText: StyleProp<TextStyle>;
}

export interface AboutAdminControlsCardProps {
  isSuperAdmin: boolean;
  exportingCollection: string | null;
  onNavigate: (path: string) => void;
  onExportCollection: (collectionName: ExportableCollectionName) => void;
  sharedStyles: AboutAdminControlsSharedStyles;
}

const EXPORT_COLLECTIONS: readonly ExportableCollectionName[] = [
  'users',
  'courses',
  'payments',
  'feedback',
];

export function AboutAdminControlsCard({
  isSuperAdmin,
  exportingCollection,
  onNavigate,
  onExportCollection,
  sharedStyles,
}: AboutAdminControlsCardProps) {
  return (
    <View style={styles.adminCard} testID="admin-controls">
      <View style={styles.adminTitleRow}>
        <Ionicons name="shield-checkmark" size={18} color={COLORS.primary} />
        <Text style={styles.adminTitle}>Administrative Tools</Text>
      </View>

      <TouchableOpacity
        style={styles.adminItem}
        accessibilityRole="button"
        accessibilityLabel="Manage users roster"
        onPress={() => onNavigate('/admin/users')}
        testID="manage-users-btn"
      >
        <Ionicons name="people-outline" size={20} color={COLORS.primary} />
        <Text style={styles.adminItemText}>Manage Users Roster</Text>
        <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.adminItem}
        accessibilityRole="button"
        accessibilityLabel="Add library book"
        onPress={() => onNavigate('/admin/add-book')}
        testID="admin-add-book-link"
      >
        <Ionicons name="book-outline" size={20} color={COLORS.primary} />
        <Text style={styles.adminItemText}>Add Library Book</Text>
        <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.adminItem}
        accessibilityRole="button"
        accessibilityLabel="Manage teachers and courses"
        onPress={() => onNavigate('/admin/manage-academics')}
        testID="manage-academics-btn"
      >
        <Ionicons name="school-outline" size={20} color={COLORS.primary} />
        <Text style={styles.adminItemText}>Manage Teachers & Courses</Text>
        <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.adminItem}
        accessibilityRole="button"
        accessibilityLabel="Manage payments and audits"
        onPress={() => onNavigate('/admin/payments')}
        testID="manage-payments-btn"
      >
        <Ionicons name="card-outline" size={20} color={COLORS.primary} />
        <Text style={styles.adminItemText}>Manage Payments & Audits</Text>
        <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
      </TouchableOpacity>

      {isSuperAdmin && (
        <>
          <TouchableOpacity
            style={styles.adminItem}
            accessibilityRole="button"
            accessibilityLabel="Privacy and deletion requests"
            onPress={() => onNavigate('/admin/privacy-requests')}
            testID="privacy-requests-btn"
          >
            <Ionicons name="shield-checkmark-outline" size={20} color={COLORS.primary} />
            <Text style={styles.adminItemText}>Privacy & Deletion Requests</Text>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.adminItem}
            accessibilityRole="button"
            accessibilityLabel="Analytics and health dashboard"
            onPress={() => onNavigate('/admin/analytics')}
          >
            <Ionicons name="stats-chart-outline" size={20} color={COLORS.primary} />
            <Text style={styles.adminItemText}>Analytics & Health Dashboard</Text>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
          </TouchableOpacity>
        </>
      )}

      <TouchableOpacity
        style={styles.adminItem}
        accessibilityRole="button"
        accessibilityLabel="Send push notifications"
        onPress={() => onNavigate('/admin/send-push')}
        testID="send-push-btn"
      >
        <Ionicons name="notifications-outline" size={20} color={COLORS.primary} />
        <Text style={styles.adminItemText}>Send Push Notifications</Text>
        <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
      </TouchableOpacity>

      {isSuperAdmin && (
        <>
          <TouchableOpacity
            style={styles.adminItem}
            accessibilityRole="button"
            accessibilityLabel="Community moderation queue"
            onPress={() => onNavigate('/admin/moderation')}
            testID="moderation-btn"
          >
            <Ionicons name="flag-outline" size={20} color={COLORS.primary} />
            <Text style={styles.adminItemText}>Community Moderation Queue</Text>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.adminItem}
            accessibilityRole="button"
            accessibilityLabel="Security diagnostics"
            onPress={() => onNavigate('/admin/security')}
            testID="security-btn"
          >
            <Ionicons name="shield-outline" size={20} color={COLORS.primary} />
            <Text style={styles.adminItemText}>Security Diagnostics</Text>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
          </TouchableOpacity>

          <View style={styles.exportBlock}>
            <Text style={sharedStyles.subTitle}>Database Data Export</Text>
            <Text style={sharedStyles.bodyText}>
              Export clean JSON backups of Firestore collections directly:
            </Text>
            <View style={styles.exportRow}>
              {EXPORT_COLLECTIONS.map((name) => (
                <TouchableOpacity
                  key={name}
                  style={[sharedStyles.secondaryBtn, styles.exportBtn]}
                  onPress={() => onExportCollection(name)}
                  disabled={!!exportingCollection}
                  accessibilityRole="button"
                  accessibilityLabel={`Export ${name} collection`}
                  accessibilityState={{
                    disabled: !!exportingCollection,
                    busy: exportingCollection === name,
                  }}
                >
                  {exportingCollection === name ? (
                    <ActivityIndicator size="small" color={COLORS.primary} />
                  ) : (
                    <Text style={sharedStyles.secondaryBtnText}>Export {name}</Text>
                  )}
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  adminCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    ...SHADOWS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 2,
  },
  adminTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    marginBottom: 4,
  },
  adminTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.primary,
  },
  adminItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    minHeight: 48,
  },
  adminItemText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textMain,
  },
  exportBlock: {
    marginTop: 12,
    paddingTop: 8,
    gap: 6,
  },
  exportRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  exportBtn: {
    flex: 1,
    minWidth: 120,
    marginTop: 0,
  },
});
