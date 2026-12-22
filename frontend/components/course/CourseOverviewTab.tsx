import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SPACING, getTeacherAvatar } from '@/constants/theme';
import { isAuthoritativelyFreeCourse } from '@/lib/officialCourses';
import { CourseMilestoneCard } from '@/components/course/CourseMilestoneCard';
import { ProgressIndicator } from '@/components/ui';

export interface CourseOverviewTabProps {
  course: any;
  teacher: any;
  safeProgress: Record<string, any> | null;
  safeModules: any[];
  getLessonsForModule: (moduleId: string) => any[];
  classTimeLabel: string;
  formatScheduleDay: (str?: string) => string;
  activeLiveClass: any;
  meetLink: string;
  isLockedForStudent: boolean;
  enrollingFree: boolean;
  onPressTeacher: (teacherId: string) => void;
  onOpenLiveClass: (liveClassId: string) => void;
  onOpenExternalLink: (url: string) => void;
  onOpenSubjectChat: (teacherId?: string) => void;
  onFreeEnroll: () => void;
  onPayAndEnroll: (courseId: string) => void;
  onShowAlert: (title: string, message: string, buttons?: any[]) => void;
  styles: any;
}

export const CourseOverviewTab = React.memo(function CourseOverviewTab({
  course,
  teacher,
  safeProgress,
  safeModules,
  getLessonsForModule,
  classTimeLabel,
  formatScheduleDay,
  activeLiveClass,
  meetLink,
  isLockedForStudent,
  enrollingFree,
  onPressTeacher,
  onOpenLiveClass,
  onOpenExternalLink,
  onOpenSubjectChat,
  onFreeEnroll,
  onPayAndEnroll,
  onShowAlert,
  styles,
}: CourseOverviewTabProps) {
  const courseLessonIds = new Set<string>();
  safeModules.forEach((m) => {
    const modLessons = getLessonsForModule(m.id);
    if (Array.isArray(modLessons)) {
      modLessons.forEach((l: any) => {
        if (l?.id) courseLessonIds.add(String(l.id));
      });
    }
  });
  const totalCourseLessons = courseLessonIds.size || safeModules.reduce(
    (acc, m) =>
      acc + (Array.isArray(getLessonsForModule(m.id)) ? getLessonsForModule(m.id).length : 0),
    0,
  );
  const completedCourseLessons = Object.entries(safeProgress || {}).filter(
    ([lessonId, p]) => courseLessonIds.has(lessonId) && p?.completed,
  ).length;

  return (
    <>
      {/* Progress Summary Card */}
      {safeProgress && (
        <View style={styles.progressSummaryCard}>
          <View style={styles.progressSummaryHeader}>
            <Text style={styles.progressSummaryTitle}>Your Learning Progress</Text>
            {(() => {
              const total = totalCourseLessons;
              const completed = completedCourseLessons;
              const pct = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;
              return (
                <View style={{ width: '100%' }}>
                  {pct === 100 && (
                    <View style={styles.completedBadgeLarge}>
                      <Ionicons name="trophy" size={14} color="#FFFFFF" />
                      <Text style={styles.completedBadgeLargeText}>Completed</Text>
                    </View>
                  )}
                  <View style={{ width: '100%', marginTop: SPACING.sm }}>
                    <ProgressIndicator
                      value={pct}
                      height={10}
                      color={pct >= 100 ? '#059669' : COLORS.primary}
                      trackColor={COLORS.border}
                      accessibilityLabel={`${course?.name || 'Course'} overall completion progress: ${completed} of ${total} lessons completed`}
                    />
                    <View style={styles.progressSummaryStats}>
                      <Text style={styles.progressSummaryStatText}>{completed} completed</Text>
                      <Text style={styles.progressSummaryStatText}>{pct}%</Text>
                      <Text style={styles.progressSummaryStatText}>
                        {Math.max(0, total - completed)} remaining
                      </Text>
                    </View>
                  </View>
                </View>
              );
            })()}
          </View>
        </View>
      )}

      {/* Course Completion Pathway & Sanad Milestones */}
      <CourseMilestoneCard
        isEnrolled={!isLockedForStudent}
        totalLessons={totalCourseLessons}
        progressMap={safeProgress}
        courseLessonIds={courseLessonIds}
      />

      {/* Teacher Card */}
      <TouchableOpacity
        style={styles.teacherCard}
        testID="course-detail-teacher-link"
        activeOpacity={0.8}
        onPress={() => {
          if (teacher?.id) onPressTeacher(teacher.id);
        }}
        accessibilityRole="button"
        accessibilityLabel={`View instructor profile for ${course.teacher_name}`}
      >
        {teacher && (
          <Image
            source={getTeacherAvatar(teacher.id)}
            style={styles.teacherAvatar}
            contentFit="cover"
          />
        )}
        <View style={styles.teacherInfo}>
          <Text style={styles.teacherLabel}>Instructor / Ustaadha</Text>
          <Text style={styles.teacherNameText}>{course.teacher_name}</Text>
        </View>
        {teacher && (
          <Ionicons name="chevron-forward" size={20} color={COLORS.textMuted} />
        )}
      </TouchableOpacity>

      {/* Schedule Card */}
      <View style={styles.infoCard} testID="course-detail-schedule">
        <View style={styles.infoCardHeader}>
          <View style={styles.iconCircle}>
            <Ionicons name="calendar-outline" size={20} color={COLORS.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.infoCardTitle}>Class Schedule &amp; Timings</Text>
            <Text style={styles.infoCardSubValue}>Weekly regular recitation sessions</Text>
          </View>
        </View>
        <View style={styles.scheduleDetailRow}>
          <View style={styles.scheduleBadge}>
            <Ionicons name="time-outline" size={14} color="#075B49" />
            <Text style={styles.scheduleBadgeText}>
              {classTimeLabel || 'Schedule to be announced'}
            </Text>
          </View>
          {course.schedule ? (
            <View style={[styles.scheduleBadge, { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' }]}>
              <Ionicons name="calendar" size={14} color="#92400E" />
              <Text style={[styles.scheduleBadgeText, { color: '#92400E' }]}>
                {formatScheduleDay(course.schedule)}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Live Classroom & Conference Card */}
      <View style={styles.infoCard} testID="course-detail-meet-link">
        <View style={styles.infoCardHeader}>
          <View
            style={[
              styles.iconCircle,
              { backgroundColor: activeLiveClass ? '#DCFCE7' : '#FEF2F2' },
            ]}
          >
            <Ionicons
              name={activeLiveClass ? 'radio' : 'videocam'}
              size={20}
              color={activeLiveClass ? '#16A34A' : '#EF4444'}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.infoCardTitle}>
              {activeLiveClass
                ? 'Interactive Classroom (Live Now)'
                : 'Live Classroom & Conferencing'}
            </Text>
            <Text style={styles.infoCardSubValue}>
              {activeLiveClass
                ? 'Ustaadha is currently teaching inside the app'
                : 'Purdah audio recitation board with Meet backup'}
            </Text>
          </View>
        </View>
        <TouchableOpacity
          style={[
            styles.launchMeetBtn,
            activeLiveClass ? { backgroundColor: '#16A34A' } : { backgroundColor: COLORS.primary },
          ]}
          onPress={() => {
            if (isLockedForStudent) {
              onShowAlert(
                'Class Enrollment Required',
                'Please enroll in this class to attend live conferencing sessions.',
              );
              return;
            }
            if (activeLiveClass?.id) {
              onOpenLiveClass(activeLiveClass.id);
            } else if (meetLink) {
              onShowAlert(
                'Live Classroom Offline',
                'Interactive app classroom is currently offline. Would you like to open the external Google Meet backup link?',
                [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Open Meet', onPress: () => onOpenExternalLink(meetLink) },
                ],
              );
            } else {
              onShowAlert(
                'Classroom Offline',
                'Interactive class will be activated when your teacher starts the session.',
              );
            }
          }}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={activeLiveClass ? 'Enter in-app live classroom' : 'Check live classroom status'}
        >
          <Ionicons
            name={activeLiveClass ? 'radio' : 'school-outline'}
            size={18}
            color="#FFF"
          />
          <Text style={styles.launchMeetBtnText}>
            {activeLiveClass ? 'Enter In-App Live Classroom' : 'Check Live Classroom'}
          </Text>
        </TouchableOpacity>

        {meetLink ? (
          <TouchableOpacity
            style={styles.meetBackupLinkBtn}
            onPress={() => {
              if (isLockedForStudent) {
                onShowAlert(
                  'Class Enrollment Required',
                  'Please enroll in this class to attend live conferencing sessions.',
                );
                return;
              }
              onOpenExternalLink(meetLink);
            }}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Open external Google Meet link"
          >
            <Ionicons name="logo-google" size={13} color={COLORS.primary} />
            <Text style={styles.meetBackupLinkText}>Open External Google Meet Link</Text>
            <Ionicons name="open-outline" size={12} color={COLORS.primary} />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Academic Subjects & Faculty Assigned Card */}
      {Array.isArray(course.subjects) && course.subjects.length > 0 ? (
        <View style={styles.infoCard}>
          <View style={styles.infoCardHeader}>
            <View style={[styles.iconCircle, { backgroundColor: '#ECFDF5' }]}>
              <Ionicons name="library" size={20} color="#059669" />
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={styles.infoCardTitle}>Academic Topics &amp; Faculty</Text>
                <View
                  style={{
                    backgroundColor: 'rgba(5, 150, 105, 0.1)',
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    borderRadius: 4,
                  }}
                >
                  <Text style={{ fontSize: 10, fontWeight: '600', color: '#059669' }}>
                    Provisional
                  </Text>
                </View>
              </View>
              <Text style={styles.infoCardSubValue}>
                Academic curriculum &amp; assigned faculty (Official syllabus pending board approval)
              </Text>
            </View>
          </View>
          <View style={{ gap: 8, marginTop: 4 }}>
            {course.subjects.map((sub: any, idx: number) => (
              <View key={sub.id || idx} style={styles.subjectRow}>
                <View style={styles.subjectIconBox}>
                  <Ionicons name="book-outline" size={16} color="#059669" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.subjectTitle}>{sub.name}</Text>
                  {sub.schedule ? <Text style={styles.subjectSchedule}>{sub.schedule}</Text> : null}
                </View>
                <TouchableOpacity
                  style={styles.subjectTeacherBadge}
                  onPress={() => onOpenSubjectChat(sub.teacher_id)}
                  activeOpacity={0.8}
                  accessibilityLabel={`Chat with ${sub.teacher_name || 'Ustaadha'}`}
                >
                  <Ionicons name="chatbubbles-outline" size={12} color={COLORS.primary} />
                  <Text style={styles.subjectTeacherText}>
                    {sub.teacher_name || 'Assigned Ustaadha'}
                  </Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {/* About this Course Card */}
      <View style={styles.infoCard} testID="course-detail-description">
        <View style={styles.infoCardHeader}>
          <View style={styles.iconCircle}>
            <Ionicons name="document-text-outline" size={20} color={COLORS.primary} />
          </View>
          <Text style={styles.infoCardTitle}>About this Course</Text>
        </View>
        <Text style={styles.descriptionText}>
          {course.description || 'Course syllabus and educational details are being structured.'}
        </Text>
      </View>

      {/* Enrollment Required Notice for Unenrolled Students */}
      {isLockedForStudent ? (
        course.status === 'inactive' ? (
          <View
            style={[
              styles.enrollPromptCard,
              { backgroundColor: '#F7F5EF', borderColor: '#E7E4DA' },
            ]}
          >
            <View style={[styles.enrollPromptIconCircle, { backgroundColor: '#E7E4DA' }]}>
              <Ionicons name="pause-circle" size={24} color="#71817B" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.enrollPromptTitle, { color: '#334155' }]}>
                Admissions Currently Paused
              </Text>
              <Text style={[styles.enrollPromptSub, { color: '#71817B' }]}>
                This course is currently marked inactive by administration. New student enrollments are temporarily closed.
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.enrollPromptCard}>
            <View style={styles.enrollPromptIconCircle}>
              <Ionicons name="lock-closed" size={22} color="#D97706" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.enrollPromptTitle}>Enrollment Required for Full Access</Text>
              <Text style={styles.enrollPromptSub}>
                Admission Fee: ₹{course.admission_fee ?? 100} • Course Fee:{' '}
                {isAuthoritativelyFreeCourse(course)
                  ? 'FREE (بلامعاوضہ)'
                  : `₹${course.course_fee ?? course.fee ?? 500}`}
              </Text>
              <Text style={[styles.enrollPromptSub, { marginTop: 4 }]}>
                To attend live purdah classrooms, listen to audio dars lectures, and submit assignments, please enroll in this class.
              </Text>
            </View>
            {isAuthoritativelyFreeCourse(course) ? (
              <TouchableOpacity
                style={[styles.enrollPromptBtn, { backgroundColor: '#059669' }]}
                onPress={onFreeEnroll}
                disabled={enrollingFree}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Enroll in this course for free"
                accessibilityState={{ disabled: enrollingFree, busy: enrollingFree }}
              >
                {enrollingFree ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <>
                    <Text style={styles.enrollPromptBtnText}>Enroll Free</Text>
                    <Ionicons name="checkmark-circle-outline" size={14} color="#FFF" />
                  </>
                )}
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.enrollPromptBtn}
                onPress={() => onPayAndEnroll(course.id)}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Pay fee and unlock course"
              >
                <Text style={styles.enrollPromptBtnText}>Pay Fee &amp; Unlock Course</Text>
                <Ionicons name="arrow-forward" size={14} color="#FFF" />
              </TouchableOpacity>
            )}
          </View>
        )
      ) : null}
    </>
  );
});
