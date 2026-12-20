import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '@/constants/theme';
import { EmptyState, ProgressIndicator, ScalePressable } from '@/components/ui';

export interface CourseCurriculumTabProps {
  courseId: string;
  courseName: string;
  isLockedForStudent: boolean;
  safeModules: any[];
  safeProgress: Record<string, any>;
  recordings: {
    id: string;
    title?: string;
    description?: string;
    file_url: string;
    lesson_id?: string;
  }[];
  expandedLessonId: string | null;
  isReviewer: boolean;
  getLessonsForModule: (moduleId: string) => any[];
  getAssignmentsForLesson: (lessonId: string) => any[];
  getSubmissionForAssignment: (assignmentId: string) => any;
  getSubmissionsForAssignment: (assignmentId: string) => any[];
  onPayAndEnroll: (courseId: string) => void;
  onContactAdmin: () => void;
  onToggleLesson: (lesson: any) => void;
  onCompleteLesson: (lesson: any) => void;
  onAskAiTutor: (courseTitle: string, lessonTitle: string) => void;
  onOpenRecording: (url: string, recId: string, title?: string) => void;
  onOpenExternalLink: (url: string) => void;
  onOpenSubmissionModal: (assignmentId: string) => void;
  onOpenReviewModal: (submissionId: string, feedback?: string, grade?: string) => void;
  styles: any;
}

export const CourseCurriculumTab = React.memo(function CourseCurriculumTab({
  courseId,
  courseName,
  isLockedForStudent,
  safeModules,
  safeProgress,
  recordings,
  expandedLessonId,
  isReviewer,
  getLessonsForModule,
  getAssignmentsForLesson,
  getSubmissionForAssignment,
  getSubmissionsForAssignment,
  onPayAndEnroll,
  onContactAdmin,
  onToggleLesson,
  onCompleteLesson,
  onAskAiTutor,
  onOpenRecording,
  onOpenExternalLink,
  onOpenSubmissionModal,
  onOpenReviewModal,
  styles,
}: CourseCurriculumTabProps) {
  if (isLockedForStudent) {
    return (
      <View style={styles.lockedGateCard}>
        <View style={styles.lockedGateIconCircle}>
          <Ionicons name="lock-closed" size={32} color="#D97706" />
        </View>
        <Text style={styles.lockedGateTitle}>Sabaq Curriculum Locked</Text>
        <Text style={styles.lockedGateArabic}>Official Enrollment Required</Text>
        <Text style={styles.lockedGateDesc}>
          Structured sabaq lessons, recitation notes, and assignment submissions are reserved for enrolled students.
        </Text>
        <View style={styles.lockedGateActionRow}>
          <TouchableOpacity
            style={styles.lockedGatePrimaryBtn}
            accessibilityRole="button"
            accessibilityLabel="Pay fee and unlock course"
            onPress={() => onPayAndEnroll(courseId)}
            activeOpacity={0.85}
          >
            <Ionicons name="card-outline" size={16} color="#FFF" />
            <Text style={styles.lockedGatePrimaryBtnText}>
              Pay Fee &amp; Unlock Course (Instant Access)
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.lockedGateSecondaryBtn}
            accessibilityRole="button"
            accessibilityLabel="Contact administration"
            onPress={onContactAdmin}
            activeOpacity={0.85}
          >
            <Ionicons name="chatbubbles-outline" size={16} color={COLORS.primary} />
            <Text style={styles.lockedGateSecondaryBtnText}>Contact Administration</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.infoCard} testID="course-learning-structure">
      <View style={styles.infoCardHeader}>
        <View style={styles.iconCircle}>
          <Ionicons name="layers-outline" size={20} color={COLORS.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.infoCardTitle}>Syllabus &amp; Sabaq Lessons</Text>
          <Text style={styles.infoCardSubValue}>Structured course modules and assignments</Text>
        </View>
      </View>
      {safeModules.length === 0 ? (
        <EmptyState
          icon="layers-outline"
          title="Curriculum Under Development"
          message="The course modules, lessons, and assignments are currently being structured by the instructor."
        />
      ) : (
        safeModules.map((module) => {
          const moduleLessonsRaw = getLessonsForModule(module.id);
          const moduleLessons = Array.isArray(moduleLessonsRaw) ? moduleLessonsRaw : [];
          const completedCount = moduleLessons.filter(
            (lesson) => safeProgress[lesson.id]?.completed,
          ).length;

          return (
            <View key={module.id} style={styles.moduleBlock}>
              <Text style={styles.moduleTitle}>{module.title}</Text>
              <Text style={styles.moduleMeta}>
                {completedCount}/{moduleLessons.length} completed
              </Text>
              {moduleLessons.length > 0 ? (
                <ProgressIndicator
                  value={completedCount}
                  max={moduleLessons.length}
                  height={6}
                  style={{ marginBottom: 8 }}
                  accessibilityLabel={`${module.title} lesson completion progress: ${completedCount} of ${moduleLessons.length} lessons completed`}
                />
              ) : null}
              {moduleLessons.map((lesson) => {
                const done = !!safeProgress[lesson.id]?.completed;
                const lessonAssignmentsRaw = getAssignmentsForLesson(lesson.id);
                const lessonAssignments = Array.isArray(lessonAssignmentsRaw)
                  ? lessonAssignmentsRaw
                  : [];
                const isExpanded = expandedLessonId === lesson.id;
                const lessonRecordings = (Array.isArray(recordings) ? recordings : []).filter(
                  (rec) => rec.lesson_id === lesson.id,
                );

                return (
                  <View key={lesson.id}>
                    <ScalePressable
                      style={[styles.lessonRow, done && styles.lessonRowDone]}
                      onPress={() => onToggleLesson(lesson)}
                      testID={`lesson-${lesson.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${lesson.title}${done ? ', completed' : ''}`}
                      accessibilityState={{ checked: done }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.lessonTitle}>{lesson.title}</Text>
                        <Text style={styles.lessonMeta}>
                          {lesson.duration_minutes
                            ? `${lesson.duration_minutes} min`
                            : 'Tap to open lesson'}
                        </Text>
                      </View>
                      <Ionicons
                        name={isExpanded ? 'chevron-up' : 'chevron-down'}
                        size={18}
                        color={COLORS.textMuted}
                      />
                      <Ionicons
                        name={done ? 'checkmark-circle' : 'ellipse-outline'}
                        size={20}
                        color={done ? COLORS.primary : COLORS.textMuted}
                      />
                    </ScalePressable>

                    {isExpanded ? (
                      <View style={styles.lessonDetailCard}>
                        <TouchableOpacity
                          style={styles.completeBtn}
                          accessibilityRole="button"
                          accessibilityLabel={done ? `${lesson.title} completed` : `Mark ${lesson.title} complete`}
                          accessibilityState={{ checked: done }}
                          onPress={() => onCompleteLesson(lesson)}
                        >
                          <Ionicons name="checkmark-done" size={16} color="#fff" />
                          <Text style={styles.completeBtnText}>
                            {done ? 'Completed' : 'Mark lesson complete'}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.askTutorLessonBtn}
                          accessibilityRole="button"
                          accessibilityLabel={`Ask AI Sabaq Tutor about ${lesson.title}`}
                          onPress={() => onAskAiTutor(courseName || 'Course', lesson.title)}
                          activeOpacity={0.85}
                        >
                          <Ionicons name="sparkles" size={15} color="#C8A84E" />
                          <Text style={styles.askTutorLessonBtnText}>Ask AI Sabaq Tutor</Text>
                        </TouchableOpacity>

                        <View style={styles.lessonRecordingBlock}>
                          <Text style={styles.lessonRecordingTitle}>Class Recordings</Text>
                          {lessonRecordings.length === 0 ? (
                            <Text style={styles.infoCardSubValue}>
                              No recording attached to this lesson yet.
                            </Text>
                          ) : (
                            lessonRecordings.map((rec) => (
                              <TouchableOpacity
                                key={rec.id}
                                style={styles.recordingRow}
                                accessibilityRole="button"
                                accessibilityLabel={`Play recording ${rec.title || 'class recording'}`}
                                onPress={() => onOpenRecording(rec.file_url, rec.id, rec.title)}
                              >
                                <View style={{ flex: 1 }}>
                                  <Text style={styles.recordingTitle}>
                                    {rec.title || 'Recording'}
                                  </Text>
                                  <Text style={styles.recordingDesc}>
                                    {rec.description || 'Tap to play'}
                                  </Text>
                                </View>
                                <Ionicons
                                  name="play-circle-outline"
                                  size={22}
                                  color={COLORS.primary}
                                />
                              </TouchableOpacity>
                            ))
                          )}
                        </View>

                        {lessonAssignments.length === 0 ? (
                          <Text style={styles.infoCardSubValue}>
                            No assignments in this lesson yet.
                          </Text>
                        ) : (
                          lessonAssignments.map((assignment) => {
                            const mySubmission = getSubmissionForAssignment(assignment.id);
                            const assignmentSubmissionsRaw = isReviewer
                              ? getSubmissionsForAssignment(assignment.id)
                              : [];
                            const assignmentSubmissions = Array.isArray(assignmentSubmissionsRaw)
                              ? assignmentSubmissionsRaw
                              : [];

                            return (
                              <View key={assignment.id} style={styles.assignmentCard}>
                                <Text style={styles.assignmentTitle}>{assignment.title}</Text>
                                <Text style={styles.assignmentDesc}>
                                  {assignment.description || 'No description provided.'}
                                </Text>
                                {assignment.due_date ? (
                                  <Text style={styles.assignmentDue}>
                                    Due: {assignment.due_date}
                                  </Text>
                                ) : null}
                                {assignment.file_url ? (
                                  <TouchableOpacity
                                    accessibilityRole="link"
                                    accessibilityLabel={`Open assignment file for ${assignment.title}`}
                                    onPress={() => onOpenExternalLink(assignment.file_url || '')}
                                  >
                                    <Text style={styles.assignmentLink}>Open assignment file</Text>
                                  </TouchableOpacity>
                                ) : null}

                                {!isReviewer ? (
                                  <View style={styles.studentSubmissionBlock}>
                                    <Text style={styles.assignmentStatus}>
                                      Status: {mySubmission?.status || 'not_submitted'}
                                    </Text>
                                    {mySubmission?.feedback ? (
                                      <Text style={styles.assignmentFeedback}>
                                        Feedback: {mySubmission.feedback}
                                      </Text>
                                    ) : null}
                                    {mySubmission?.grade ? (
                                      <Text style={styles.assignmentGrade}>
                                        Marks: {mySubmission.grade}
                                      </Text>
                                    ) : null}
                                    <TouchableOpacity
                                      style={styles.assignmentActionBtn}
                                      accessibilityRole="button"
                                      accessibilityLabel={`${mySubmission ? 'Update submission for' : 'Submit assignment'} ${assignment.title}`}
                                      onPress={() => onOpenSubmissionModal(assignment.id)}
                                    >
                                      <Text style={styles.assignmentActionText}>
                                        {mySubmission ? 'Update submission' : 'Submit assignment'}
                                      </Text>
                                    </TouchableOpacity>
                                  </View>
                                ) : (
                                  <View style={styles.reviewerBlock}>
                                    <Text style={styles.assignmentStatus}>
                                      Submissions: {assignmentSubmissions.length}
                                    </Text>
                                    {assignmentSubmissions.length === 0 ? (
                                      <Text style={styles.infoCardSubValue}>
                                        No student submissions yet.
                                      </Text>
                                    ) : null}
                                    {assignmentSubmissions.slice(0, 6).map((submission) => (
                                      <View key={submission.id} style={styles.reviewerSubmissionRow}>
                                        <View style={{ flex: 1 }}>
                                          <Text style={styles.reviewerSubmissionMeta}>
                                            Student: {submission.user_id}
                                          </Text>
                                          <Text style={styles.reviewerSubmissionMeta}>
                                            Status: {submission.status}
                                          </Text>
                                          {submission.text_answer ? (
                                            <Text
                                              style={styles.reviewerSubmissionText}
                                              numberOfLines={2}
                                            >
                                              {submission.text_answer}
                                            </Text>
                                          ) : null}
                                          {submission.file_url ? (
                                            <TouchableOpacity
                                              accessibilityRole="link"
                                              accessibilityLabel={`Open submitted file from student ${submission.user_id}`}
                                              onPress={() =>
                                                onOpenExternalLink(submission.file_url || '')
                                              }
                                            >
                                              <Text style={styles.assignmentLink}>
                                                Open submitted file
                                              </Text>
                                            </TouchableOpacity>
                                          ) : null}
                                          {submission.feedback ? (
                                            <Text style={styles.assignmentFeedback}>
                                              Feedback: {submission.feedback}
                                            </Text>
                                          ) : null}
                                          {submission.grade ? (
                                            <Text style={styles.assignmentGrade}>
                                              Marks: {submission.grade}
                                            </Text>
                                          ) : null}
                                        </View>
                                        <TouchableOpacity
                                          style={styles.reviewBtn}
                                          accessibilityRole="button"
                                          accessibilityLabel={`${submission.status === 'reviewed' ? 'Edit review for' : 'Review'} submission from student ${submission.user_id}`}
                                          onPress={() =>
                                            onOpenReviewModal(
                                              submission.id,
                                              submission.feedback,
                                              submission.grade,
                                            )
                                          }
                                        >
                                          <Text style={styles.reviewBtnText}>
                                            {submission.status === 'reviewed'
                                              ? 'Edit Review'
                                              : 'Review'}
                                          </Text>
                                        </TouchableOpacity>
                                      </View>
                                    ))}
                                  </View>
                                )}
                              </View>
                            );
                          })
                        )}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          );
        })
      )}
    </View>
  );
});
