import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '@/constants/theme';
import { EmptyState } from '@/components/ui';

export interface CourseLiveRecTabProps {
  courseId: string;
  isLockedForStudent: boolean;
  activeLiveClass: any;
  canManageClass: boolean;
  startingLiveClass: boolean;
  meetLink: string;
  generalRecordings: {
    id: string;
    title?: string;
    description?: string;
    file_url: string;
  }[];
  onPayAndEnroll: (courseId: string) => void;
  onContactAdmin: () => void;
  onStartLiveClass: () => void;
  onEnterLiveClass: (liveClassId: string) => void;
  onJoinClass: () => void;
  onOpenExternalLink: (url: string) => void;
  onOpenRecording: (url: string, recId: string, title?: string) => void;
  styles: any;
}

export const CourseLiveRecTab = React.memo(function CourseLiveRecTab({
  courseId,
  isLockedForStudent,
  activeLiveClass,
  canManageClass,
  startingLiveClass,
  meetLink,
  generalRecordings,
  onPayAndEnroll,
  onContactAdmin,
  onStartLiveClass,
  onEnterLiveClass,
  onJoinClass,
  onOpenExternalLink,
  onOpenRecording,
  styles,
}: CourseLiveRecTabProps) {
  if (isLockedForStudent) {
    return (
      <View style={styles.lockedGateCard}>
        <View style={styles.lockedGateIconCircle}>
          <Ionicons name="lock-closed" size={32} color="#D97706" />
        </View>
        <Text style={styles.lockedGateTitle}>Live Classroom Locked</Text>
        <Text style={styles.lockedGateArabic}>Official Enrollment Required</Text>
        <Text style={styles.lockedGateDesc}>
          Live interactive purdah classrooms and recordings archive are restricted to officially enrolled students of this class.
        </Text>
        <View style={styles.lockedGateActionRow}>
          <TouchableOpacity
            style={styles.lockedGatePrimaryBtn}
            onPress={() => onPayAndEnroll(courseId)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Pay course fee and unlock live classroom"
          >
            <Ionicons name="card-outline" size={16} color="#FFF" />
            <Text style={styles.lockedGatePrimaryBtnText}>
              Pay Fee &amp; Unlock Course (Instant Access)
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.lockedGateSecondaryBtn}
            onPress={onContactAdmin}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Contact administration"
          >
            <Ionicons name="chatbubbles-outline" size={16} color={COLORS.primary} />
            <Text style={styles.lockedGateSecondaryBtnText}>Contact Administration</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <>
      <View style={styles.liveClassBanner}>
        <View style={styles.liveClassBannerHeader}>
          <View style={[styles.pulseDot, !activeLiveClass && { backgroundColor: '#F59E0B' }]} />
          <View style={{ flex: 1 }}>
            <Text style={styles.liveClassBannerTitle}>
              {activeLiveClass ? 'Live Session in Progress' : 'Interactive Purdah Classroom'}
            </Text>
            <View style={styles.classroomBadgeRow}>
              <View style={styles.purdahSafeBadge}>
                <Ionicons name="shield-checkmark" size={11} color="#065F46" />
                <Text style={styles.purdahSafeBadgeText}>Purdah Protected (Audio-Only)</Text>
              </View>
              {activeLiveClass ? (
                <View style={styles.liveNowPill}>
                  <Text style={styles.liveNowPillText}>TEACHER ONLINE</Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>
        <Text style={styles.liveClassBannerSub}>
          {activeLiveClass
            ? 'Your Ustaadha is currently teaching inside the app classroom. Tap below to join interactive recitation and Tajweed whiteboard.'
            : 'Interactive classroom is currently offline. When your Ustaadha starts class, enrolled students will receive an instant notification.'}
        </Text>
        <View style={styles.liveClassActions}>
          {canManageClass ? (
            <TouchableOpacity
              style={[styles.startLiveBtn, startingLiveClass && styles.disabledBtn]}
              activeOpacity={0.8}
              disabled={startingLiveClass}
              onPress={activeLiveClass ? () => onEnterLiveClass(activeLiveClass.id) : onStartLiveClass}
              accessibilityRole="button"
              accessibilityLabel={activeLiveClass ? 'Enter live classroom' : 'Start live class'}
              accessibilityState={{ disabled: startingLiveClass, busy: startingLiveClass }}
            >
              {startingLiveClass ? (
                <ActivityIndicator size="small" color={COLORS.primary} />
              ) : (
                <Ionicons
                  name={activeLiveClass ? 'radio' : 'videocam'}
                  size={20}
                  color="#FFFFFF"
                />
              )}
              <Text style={styles.joinBtnText}>
                {activeLiveClass ? 'Enter Live Classroom' : 'Start Live Class'}
              </Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={[
              styles.joinBtn,
              activeLiveClass ? styles.liveNowBtn : styles.offlineClassBtn,
            ]}
            testID="banner-join-class-btn"
            activeOpacity={0.8}
            onPress={onJoinClass}
            accessibilityRole="button"
            accessibilityLabel={activeLiveClass ? 'Join live classroom now' : 'Check classroom status, currently offline'}
          >
            <Ionicons
              name={activeLiveClass ? 'radio' : 'school-outline'}
              size={20}
              color="#FFFFFF"
            />
            <Text style={styles.joinBtnText}>
              {activeLiveClass ? 'Join Live Classroom Now' : 'Class Status: Offline'}
            </Text>
          </TouchableOpacity>

          {meetLink ? (
            <TouchableOpacity
              style={styles.meetBackupLinkBtn}
              onPress={() => onOpenExternalLink(meetLink)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Open external Google Meet backup link"
            >
              <Ionicons name="logo-google" size={14} color={COLORS.primary} />
              <Text style={styles.meetBackupLinkText}>
                Open External Google Meet (Alternative / Backup)
              </Text>
              <Ionicons name="open-outline" size={12} color={COLORS.primary} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      <View style={styles.infoCard}>
        <View style={styles.infoCardHeader}>
          <View style={styles.iconCircle}>
            <Ionicons name="mic-outline" size={20} color={COLORS.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.infoCardTitle}>Class Recordings Archive</Text>
            <Text style={styles.infoCardSubValue}>Recorded live sessions for revision</Text>
          </View>
        </View>
        {generalRecordings.length === 0 ? (
          <EmptyState
            icon="videocam-outline"
            title="No Recordings Available"
            message="Past live session recordings and lecture archives will be published here once available."
          />
        ) : (
          generalRecordings.map((rec) => (
            <TouchableOpacity
              key={rec.id}
              style={styles.recordingRow}
              onPress={() => onOpenRecording(rec.file_url, rec.id, rec.title)}
              accessibilityRole="button"
              accessibilityLabel={`Play recording ${rec.title || 'Recording'}`}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.recordingTitle}>{rec.title || 'Recording'}</Text>
                <Text style={styles.recordingDesc}>
                  {rec.description || 'Tap to play recording'}
                </Text>
              </View>
              <Ionicons name="play-circle-outline" size={24} color={COLORS.primary} />
            </TouchableOpacity>
          ))
        )}
      </View>
    </>
  );
});
