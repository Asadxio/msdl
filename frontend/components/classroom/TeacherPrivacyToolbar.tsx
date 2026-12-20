import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';

export interface TeacherPrivacyToolbarProps {
  audioMutedAll: boolean;
  cameraDisabledAll: boolean;
  privacyShieldActive: boolean;
  hasPinnedAnnouncement: boolean;
  participantsCount: number;
  mutingAll: boolean;
  togglingVideo: boolean;
  togglingShield: boolean;
  onToggleMuteAll: () => void;
  onToggleKillVideo: () => void;
  onToggleEmergencyShield: () => void;
  onOpenRosterModal: () => void;
  onOpenAnnouncementModal: () => void;
}

export function TeacherPrivacyToolbar({
  audioMutedAll,
  cameraDisabledAll,
  privacyShieldActive,
  hasPinnedAnnouncement,
  participantsCount,
  mutingAll,
  togglingVideo,
  togglingShield,
  onToggleMuteAll,
  onToggleKillVideo,
  onToggleEmergencyShield,
  onOpenRosterModal,
  onOpenAnnouncementModal,
}: TeacherPrivacyToolbarProps) {
  return (
    <View style={styles.privacyMasterCard}>
      <View style={styles.privacyMasterHeader}>
        <View style={styles.privacyMasterTitleRow}>
          <Ionicons name="shield-half" size={16} color={COLORS.primary} />
          <Text style={styles.privacyMasterTitle}>حجاب و صوتی کنٹرول • Privacy & Mic Master Switch</Text>
        </View>
        <Text style={styles.privacyMasterSubtitle}>
          Teacher 1-tap instant privacy enforcement for the entire classroom
        </Text>
      </View>

      <View style={styles.privacyActionsRow}>
        {/* Mute All Button */}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={audioMutedAll ? 'Allow students to unmute' : 'Mute all students'}
          accessibilityState={{ selected: audioMutedAll, disabled: mutingAll, busy: mutingAll }}
          style={[
            styles.privacyActionBtn,
            audioMutedAll ? styles.privacyActionBtnMuted : styles.privacyActionBtnNormal,
            mutingAll && { opacity: 0.6 },
          ]}
          onPress={onToggleMuteAll}
          disabled={mutingAll}
        >
          {mutingAll ? (
            <ActivityIndicator size="small" color={audioMutedAll ? '#991B1B' : COLORS.primary} />
          ) : (
            <>
              <Ionicons
                name={audioMutedAll ? 'mic-off' : 'mic'}
                size={18}
                color={audioMutedAll ? '#991B1B' : COLORS.primary}
              />
              <Text
                style={[
                  styles.privacyActionBtnText,
                  audioMutedAll && styles.privacyActionBtnTextMuted,
                ]}
              >
                {audioMutedAll ? 'Unmute Allowed' : 'Mute All (سب خاموش)'}
              </Text>
            </>
          )}
        </TouchableOpacity>

        {/* Kill Video Button */}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={cameraDisabledAll ? 'Allow video bridge' : 'Disable video for Purdah mode'}
          accessibilityState={{ selected: cameraDisabledAll, disabled: togglingVideo, busy: togglingVideo }}
          style={[
            styles.privacyActionBtn,
            cameraDisabledAll ? styles.privacyActionBtnVideoKilled : styles.privacyActionBtnNormal,
            togglingVideo && { opacity: 0.6 },
          ]}
          onPress={onToggleKillVideo}
          disabled={togglingVideo}
        >
          {togglingVideo ? (
            <ActivityIndicator size="small" color={cameraDisabledAll ? '#B45309' : COLORS.primary} />
          ) : (
            <>
              <Ionicons
                name={cameraDisabledAll ? 'videocam-off' : 'videocam'}
                size={18}
                color={cameraDisabledAll ? '#B45309' : COLORS.primary}
              />
              <Text
                style={[
                  styles.privacyActionBtnText,
                  cameraDisabledAll && styles.privacyActionBtnTextVideoKilled,
                ]}
              >
                {cameraDisabledAll ? 'Allow Video' : 'Kill Video (پردہ)'}
              </Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Emergency Shield 1-Tap Toggle */}
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={privacyShieldActive ? 'Release emergency privacy shield' : 'Activate emergency privacy shield'}
        accessibilityState={{ selected: privacyShieldActive, disabled: togglingShield, busy: togglingShield }}
        style={[
          styles.emergencyShieldBtn,
          privacyShieldActive && styles.emergencyShieldBtnActive,
          togglingShield && { opacity: 0.6 },
        ]}
        onPress={onToggleEmergencyShield}
        disabled={togglingShield}
      >
        {togglingShield ? (
          <ActivityIndicator size="small" color="#fff" />
        ) : (
          <>
            <Ionicons
              name={privacyShieldActive ? 'shield-checkmark' : 'warning'}
              size={16}
              color="#fff"
            />
            <Text style={styles.emergencyShieldBtnText}>
              {privacyShieldActive
                ? 'Release Emergency Privacy Shield'
                : 'Emergency Privacy Shield (ہنگامی پردہ)'}
            </Text>
          </>
        )}
      </TouchableOpacity>

      {/* Live Operations & Participant Control Quick Bar */}
      <View style={styles.rosterActionRow}>
        <TouchableOpacity
          style={styles.rosterOpenBtn}
          accessibilityRole="button"
          accessibilityLabel={`Open active participants moderation, ${participantsCount} participants`}
          onPress={onOpenRosterModal}
        >
          <Ionicons name="people" size={15} color={COLORS.primary} />
          <Text style={styles.rosterOpenBtnText}>
            Active Participants ({participantsCount}) • Moderation
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.announcementTriggerBtn}
          accessibilityRole="button"
          accessibilityLabel={hasPinnedAnnouncement ? 'Edit pinned classroom announcement' : 'Pin classroom announcement'}
          onPress={onOpenAnnouncementModal}
        >
          <Ionicons name="megaphone" size={15} color="#0D9488" />
          <Text style={styles.announcementTriggerBtnText}>
            {hasPinnedAnnouncement ? 'Edit Announcement' : 'Pin Announcement'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  privacyMasterCard: {
    backgroundColor: '#fff',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },
  privacyMasterHeader: {
    marginBottom: SPACING.sm,
  },
  privacyMasterTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  privacyMasterTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  privacyMasterSubtitle: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  privacyActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  privacyActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    gap: 6,
  },
  privacyActionBtnNormal: {
    backgroundColor: '#F3F4F6',
    borderColor: '#E5E7EB',
  },
  privacyActionBtnMuted: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  privacyActionBtnVideoKilled: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  privacyActionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  privacyActionBtnTextMuted: {
    color: '#991B1B',
  },
  privacyActionBtnTextVideoKilled: {
    color: '#B45309',
  },
  emergencyShieldBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DC2626',
    borderRadius: RADIUS.md,
    paddingVertical: 11,
    gap: 8,
  },
  emergencyShieldBtnActive: {
    backgroundColor: '#059669',
  },
  emergencyShieldBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#fff',
  },
  rosterActionRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  rosterOpenBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0FDF4',
    borderRadius: RADIUS.md,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#DCFCE7',
    gap: 5,
  },
  rosterOpenBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.primary,
  },
  announcementTriggerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0FDFA',
    borderRadius: RADIUS.md,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#CCFBF1',
    gap: 5,
  },
  announcementTriggerBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#0D9488',
  },
});
