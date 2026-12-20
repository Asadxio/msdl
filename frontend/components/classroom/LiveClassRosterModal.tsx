import React from 'react';
import { Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '@/constants/theme';
import type { LiveParticipant } from '@/lib/liveClassParticipants';

export interface LiveClassRosterModalProps {
  visible: boolean;
  classTitle: string;
  participants: LiveParticipant[];
  currentUserId?: string;
  isTeacher: boolean;
  isSpeaking: boolean;
  agoraActiveSpeakers: number[];
  moderatingUid: string | null;
  onClose: () => void;
  onToggleParticipantMute: (participant: LiveParticipant) => void;
  onRemoveParticipant: (participant: LiveParticipant) => void;
  styles: any;
}

export const LiveClassRosterModal = React.memo(function LiveClassRosterModal({
  visible,
  classTitle,
  participants,
  currentUserId,
  isTeacher,
  isSpeaking,
  agoraActiveSpeakers,
  moderatingUid,
  onClose,
  onToggleParticipantMute,
  onRemoveParticipant,
  styles,
}: LiveClassRosterModalProps) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <View style={styles.modalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.modalTitle}>
                حاضرینِ کلاس • Active Participants ({participants.length})
              </Text>
              <Text style={styles.modalSubtitle} numberOfLines={1}>
                {classTitle}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close participants roster"
            >
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.rosterList} showsVerticalScrollIndicator={false}>
            {participants.length === 0 ? (
              <View style={styles.rosterEmptyContainer}>
                <Ionicons name="people-outline" size={36} color={COLORS.textSecondary} />
                <Text style={styles.rosterEmptyText}>No active participants connected yet.</Text>
              </View>
            ) : (
              participants.map((p) => {
                const isCurrent = p.user_id === currentUserId;
                const isParticipantTeacher =
                  p.role === 'teacher' || p.role === 'admin' || p.role === 'super_admin';
                const isParticipantSpeaking =
                  p.is_speaking ||
                  (p.agora_uid && agoraActiveSpeakers.includes(p.agora_uid)) ||
                  (isParticipantTeacher && !p.force_muted && isSpeaking);

                return (
                  <View key={p.user_id} style={styles.rosterItem}>
                    <View style={styles.rosterAvatar}>
                      <Text style={styles.rosterAvatarText}>
                        {(p.name || 'T').charAt(0).toUpperCase()}
                      </Text>
                    </View>

                    <View style={styles.rosterInfo}>
                      <View style={styles.rosterNameRow}>
                        <Text style={styles.rosterName} numberOfLines={1}>
                          {p.name} {isCurrent ? '(You)' : ''}
                        </Text>
                        <View
                          style={[
                            styles.rosterRoleBadge,
                            isParticipantTeacher ? styles.rosterRoleTeacher : styles.rosterRoleStudent,
                          ]}
                        >
                          <Text
                            style={[
                              styles.rosterRoleText,
                              isParticipantTeacher
                                ? styles.rosterRoleTextTeacher
                                : styles.rosterRoleTextStudent,
                            ]}
                          >
                            {p.role === 'admin' || p.role === 'super_admin'
                              ? 'Admin'
                              : p.role === 'teacher'
                                ? 'Ustaadha'
                                : 'Taliba'}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.rosterAudioStatusRow}>
                        {isParticipantSpeaking ? (
                          <View style={styles.speakingIndicator}>
                            <Ionicons name="volume-high" size={13} color="#059669" />
                            <Text style={styles.speakingText}>Speaking...</Text>
                          </View>
                        ) : p.force_muted ? (
                          <View style={styles.forceMutedIndicator}>
                            <Ionicons name="lock-closed" size={12} color="#D97706" />
                            <Text style={styles.forceMutedText}>Force Muted</Text>
                          </View>
                        ) : p.audio_enabled ? (
                          <View style={styles.micOpenIndicator}>
                            <Ionicons name="mic" size={12} color="#059669" />
                            <Text style={styles.micOpenText}>Mic Available</Text>
                          </View>
                        ) : (
                          <View style={styles.micMutedIndicator}>
                            <Ionicons name="mic-off" size={12} color={COLORS.textSecondary} />
                            <Text style={styles.micMutedText}>Muted</Text>
                          </View>
                        )}
                      </View>
                    </View>

                    {isTeacher && !isCurrent && (
                      <View style={styles.rosterModerationActions}>
                        <TouchableOpacity
                          style={[
                            styles.rosterMuteBtn,
                            p.force_muted && styles.rosterUnmuteBtn,
                            moderatingUid === p.user_id && { opacity: 0.6 },
                          ]}
                          onPress={() => onToggleParticipantMute(p)}
                          disabled={moderatingUid === p.user_id}
                          accessibilityRole="button"
                          accessibilityLabel={`${p.force_muted ? 'Unmute' : 'Mute'} ${p.name || 'participant'}`}
                          accessibilityState={{ disabled: moderatingUid === p.user_id, selected: Boolean(p.force_muted) }}
                        >
                          <Ionicons
                            name={p.force_muted ? 'mic' : 'mic-off'}
                            size={13}
                            color={p.force_muted ? '#059669' : '#DC2626'}
                          />
                          <Text
                            style={[
                              styles.rosterMuteBtnText,
                              p.force_muted && styles.rosterUnmuteBtnText,
                            ]}
                          >
                            {p.force_muted ? 'Unmute' : 'Mute'}
                          </Text>
                        </TouchableOpacity>

                        {!isParticipantTeacher && (
                          <TouchableOpacity
                            style={[
                              styles.rosterKickBtn,
                              moderatingUid === p.user_id && { opacity: 0.6 },
                            ]}
                            onPress={() => onRemoveParticipant(p)}
                            disabled={moderatingUid === p.user_id}
                            accessibilityRole="button"
                            accessibilityLabel={`Remove ${p.name} from class`}
                          >
                            <Ionicons name="person-remove" size={13} color="#DC2626" />
                          </TouchableOpacity>
                        )}
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
});
