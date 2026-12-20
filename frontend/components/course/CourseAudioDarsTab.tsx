import React from 'react';
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '@/constants/theme';
import { EmptyState } from '@/components/ui';
import type { AudioLesson } from '@/lib/audioLessons';

export interface CourseAudioDarsTabProps {
  courseId: string;
  isLockedForStudent: boolean;
  canManageClass: boolean;
  audioSearch: string;
  onChangeAudioSearch: (value: string) => void;
  audioLessons: AudioLesson[];
  loadingAudioLessons: boolean;
  audioHasMore: boolean;
  activeAudioLesson: AudioLesson | null;
  audioPlaying: boolean;
  audioPosition: number;
  audioDuration: number;
  audioSpeed: number;
  formatAudioDuration: (sec: number) => string;
  formatAudioUploadDate: (raw: any) => string;
  formatFileSize: (bytes: number) => string;
  getAudioLessonTeacherName: (teacherId: string) => string;
  onPayAndEnroll: (courseId: string) => void;
  onContactAdmin: () => void;
  onOpenUploadModal: () => void;
  onPlayLesson: (lesson: AudioLesson) => void;
  onPauseLesson: () => void;
  onSeekLesson: (deltaSec: number) => void;
  onCycleSpeed: () => void;
  onDownloadLesson: (lesson: AudioLesson) => void;
  onEditLesson: (lesson: AudioLesson) => void;
  onDeleteLesson: (lesson: AudioLesson) => void;
  onLoadMore: () => void;
  styles: any;
}

export const CourseAudioDarsTab = React.memo(function CourseAudioDarsTab({
  courseId,
  isLockedForStudent,
  canManageClass,
  audioSearch,
  onChangeAudioSearch,
  audioLessons,
  loadingAudioLessons,
  audioHasMore,
  activeAudioLesson,
  audioPlaying,
  audioPosition,
  audioDuration,
  audioSpeed,
  formatAudioDuration,
  formatAudioUploadDate,
  formatFileSize,
  getAudioLessonTeacherName,
  onPayAndEnroll,
  onContactAdmin,
  onOpenUploadModal,
  onPlayLesson,
  onPauseLesson,
  onSeekLesson,
  onCycleSpeed,
  onDownloadLesson,
  onEditLesson,
  onDeleteLesson,
  onLoadMore,
  styles,
}: CourseAudioDarsTabProps) {
  if (isLockedForStudent) {
    return (
      <View style={styles.lockedGateCard}>
        <View style={styles.lockedGateIconCircle}>
          <Ionicons name="lock-closed" size={32} color="#D97706" />
        </View>
        <Text style={styles.lockedGateTitle}>Audio Dars Lectures Locked</Text>
        <Text style={styles.lockedGateArabic}>Official Enrollment Required</Text>
        <Text style={styles.lockedGateDesc}>
          Audio recordings and summary dars lectures uploaded by ustaadhas are restricted to enrolled students.
        </Text>
        <View style={styles.lockedGateActionRow}>
          <TouchableOpacity
            style={styles.lockedGatePrimaryBtn}
            onPress={() => onPayAndEnroll(courseId)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Pay fee and unlock course"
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
    <View style={styles.infoCard} testID="course-audio-lessons">
      <View style={styles.infoCardHeader}>
        <View style={styles.iconCircle}>
          <Ionicons name="headset-outline" size={20} color={COLORS.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.infoCardTitle}>Audio Lessons &amp; Lectures</Text>
          <Text style={styles.infoCardSubValue}>Teacher-uploaded Dars summaries for revision</Text>
        </View>
        {canManageClass ? (
          <View style={styles.audioHeaderActions}>
            <TouchableOpacity
              style={styles.audioUploadBtn}
              onPress={onOpenUploadModal}
              accessibilityRole="button"
              accessibilityLabel="Add audio lesson link"
            >
              <Ionicons name="link-outline" size={16} color={COLORS.goldText} />
              <Text style={styles.audioUploadBtnText}>Add Link</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
      <TextInput
        value={audioSearch}
        onChangeText={onChangeAudioSearch}
        placeholder="Search audio lessons by title..."
        placeholderTextColor={COLORS.textMuted}
        style={styles.audioSearchInput}
        accessibilityLabel="Search audio lessons by title"
      />
      {activeAudioLesson ? (
        <View style={styles.audioPlayerCard}>
          <Text style={styles.audioPlayerTitle} numberOfLines={1}>
            {activeAudioLesson.title}
          </Text>
          <Text style={styles.audioPlayerMeta}>
            {formatAudioDuration(audioPosition)} /{' '}
            {formatAudioDuration(audioDuration || activeAudioLesson.duration)}
          </Text>
          <View style={styles.audioProgressTrack}>
            <View
              style={[
                styles.audioProgressFill,
                {
                  width: `${Math.min(
                    100,
                    Math.max(
                      0,
                      (audioPosition /
                        Math.max(1, audioDuration || activeAudioLesson.duration)) *
                        100,
                    ),
                  )}%`,
                },
              ]}
            />
          </View>
          <View style={styles.audioControlRow}>
            <TouchableOpacity
              style={styles.audioControlBtn}
              onPress={() => onSeekLesson(-15)}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Rewind 15 seconds"
            >
              <Ionicons name="play-back" size={18} color={COLORS.primary} />
              <Text style={styles.audioControlText}>15s</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.audioMainControlBtn}
              onPress={audioPlaying ? onPauseLesson : () => onPlayLesson(activeAudioLesson)}
              accessibilityRole="button"
              accessibilityLabel={audioPlaying ? 'Pause audio lesson' : 'Play audio lesson'}
            >
              <Ionicons name={audioPlaying ? 'pause' : 'play'} size={20} color="#fff" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.audioControlBtn}
              onPress={() => onSeekLesson(15)}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Forward 15 seconds"
            >
              <Text style={styles.audioControlText}>15s</Text>
              <Ionicons name="play-forward" size={18} color={COLORS.primary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.audioSpeedBtn}
              onPress={onCycleSpeed}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={`Playback speed ${audioSpeed}x. Tap to change`}
            >
              <Text style={styles.audioSpeedBtnText}>{audioSpeed}x</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.audioControlBtn}
              onPress={() => onDownloadLesson(activeAudioLesson)}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`Download ${activeAudioLesson.title}`}
            >
              <Ionicons name="download-outline" size={18} color={COLORS.primary} />
            </TouchableOpacity>
          </View>
        </View>
      ) : null}
      {loadingAudioLessons && audioLessons.length === 0 ? (
        <ActivityIndicator size="small" color={COLORS.primary} />
      ) : audioLessons.length === 0 ? (
        <EmptyState
          icon="headset-outline"
          title="No Audio Lectures"
          message="Revision podcasts and audio summaries will be shared here by your instructor."
        />
      ) : (
        audioLessons.map((lesson) => (
          <View key={lesson.id} style={styles.audioLessonRow}>
            <TouchableOpacity
              style={styles.audioLessonPlayArea}
              onPress={() => onPlayLesson(lesson)}
              accessibilityRole="button"
              accessibilityLabel={`${activeAudioLesson?.id === lesson.id && audioPlaying ? 'Pause' : 'Play'} ${lesson.title}`}
            >
              <Ionicons
                name={
                  activeAudioLesson?.id === lesson.id && audioPlaying
                    ? 'pause-circle'
                    : 'play-circle-outline'
                }
                size={28}
                color={COLORS.primary}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.recordingTitle}>{lesson.title}</Text>
                <Text style={styles.recordingDesc}>
                  By {getAudioLessonTeacherName(lesson.teacher_id || '')} •{' '}
                  {formatAudioUploadDate(lesson.upload_date)}
                </Text>
                <Text style={styles.recordingDesc}>
                  {formatAudioDuration(lesson.duration)} • {formatFileSize(lesson.file_size)}
                </Text>
                {lesson.description ? (
                  <Text style={styles.recordingDesc} numberOfLines={2}>
                    {lesson.description}
                  </Text>
                ) : null}
              </View>
            </TouchableOpacity>
            <View style={styles.audioLessonActions}>
              <TouchableOpacity
                style={styles.audioIconBtn}
                onPress={() => onDownloadLesson(lesson)}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel={`Download ${lesson.title}`}
              >
                <Ionicons name="download-outline" size={18} color={COLORS.primary} />
              </TouchableOpacity>
              {canManageClass ? (
                <>
                  <TouchableOpacity
                    style={styles.audioIconBtn}
                    onPress={() => onEditLesson(lesson)}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${lesson.title}`}
                  >
                    <Ionicons name="create-outline" size={18} color={COLORS.primary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.audioIconBtn}
                    onPress={() => onDeleteLesson(lesson)}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${lesson.title}`}
                  >
                    <Ionicons name="trash-outline" size={18} color={COLORS.error} />
                  </TouchableOpacity>
                </>
              ) : null}
            </View>
          </View>
        ))
      )}
      {audioHasMore ? (
        <TouchableOpacity
          style={styles.loadMoreBtn}
          disabled={loadingAudioLessons}
          onPress={onLoadMore}
          accessibilityRole="button"
          accessibilityLabel="Load more audio lessons"
        >
          {loadingAudioLessons ? (
            <ActivityIndicator size="small" color={COLORS.primary} />
          ) : (
            <Text style={styles.loadMoreText}>Load more audio lessons</Text>
          )}
        </TouchableOpacity>
      ) : null}
    </View>
  );
});
