import React from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '@/constants/theme';

export interface AcademicsRosterTabProps {
  courses: Array<{ id: string; name: string }>;
  selectedRosterCourseId: string;
  rosterList: Array<{ id: string; user_id: string; student_name?: string; student_email?: string }>;
  rosterLoading: boolean;
  availableStudents: Array<{ uid: string; name: string }>;
  selectedStudentToEnroll: string;
  actionLoading: boolean;
  onSelectCourse: (courseId: string) => void;
  onUnenrollStudent: (item: any) => void;
  onSelectStudentToEnroll: (uid: string) => void;
  onEnrollStudent: () => void;
  styles: any;
}

export const AcademicsRosterTab = React.memo(function AcademicsRosterTab({
  courses,
  selectedRosterCourseId,
  rosterList,
  rosterLoading,
  availableStudents,
  selectedStudentToEnroll,
  actionLoading,
  onSelectCourse,
  onUnenrollStudent,
  onSelectStudentToEnroll,
  onEnrollStudent,
  styles,
}: AcademicsRosterTabProps) {
  return (
    <View style={styles.section}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <Ionicons name="people" size={22} color={COLORS.primary} />
        <Text style={styles.sectionTitle}>Student Class Enrollment & Roster</Text>
      </View>
      <Text style={styles.helper}>
        Select a class below to view its enrolled student roster or enroll registered students.
      </Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginVertical: 10 }}>
        {courses.map((course) => {
          const isSelected = selectedRosterCourseId === course.id;
          return (
            <TouchableOpacity
              key={course.id}
              style={[styles.courseChip, isSelected && styles.courseChipSelected]}
              onPress={() => onSelectCourse(course.id)}
              accessibilityRole="button"
              accessibilityLabel={`Select course ${course.name}`}
              accessibilityState={{ selected: isSelected }}
            >
              <Ionicons
                name={isSelected ? 'school' : 'school-outline'}
                size={16}
                color={isSelected ? COLORS.surface : COLORS.primary}
              />
              <Text style={[styles.courseChipText, isSelected && styles.courseChipTextSelected]}>
                {course.name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {selectedRosterCourseId ? (
        <View style={styles.rosterCard}>
          <View style={styles.rosterHeader}>
            <Text style={styles.rosterTitle}>Enrolled Students ({rosterList.length})</Text>
            {rosterLoading ? <ActivityIndicator size="small" color={COLORS.primary} /> : null}
          </View>

          {rosterList.length === 0 ? (
            <Text style={[styles.helper, { fontStyle: 'italic', marginVertical: 8 }]}>
              No students are currently enrolled in this class.
            </Text>
          ) : (
            rosterList.map((rosterItem) => (
              <View key={rosterItem.id} style={styles.rosterRow}>
                <Ionicons name="person-circle-outline" size={24} color={COLORS.secondary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rosterStudentName}>{rosterItem.student_name}</Text>
                  {rosterItem.student_email ? (
                    <Text style={styles.rosterStudentEmail}>{rosterItem.student_email}</Text>
                  ) : null}
                </View>
                <TouchableOpacity
                  style={styles.unenrollBtn}
                  onPress={() => onUnenrollStudent(rosterItem)}
                  accessibilityRole="button"
                  accessibilityLabel={`Unenroll student ${rosterItem.student_name || rosterItem.student_email || ''}`.trim()}
                >
                  <Ionicons name="remove-circle-outline" size={14} color={COLORS.error} />
                  <Text style={styles.unenrollBtnText}>Remove</Text>
                </TouchableOpacity>
              </View>
            ))
          )}

          <View style={styles.enrollBox}>
            <Text style={styles.enrollBoxTitle}>Enroll a Student into this Class:</Text>
            {availableStudents.length === 0 ? (
              <Text style={styles.helper}>No registered student accounts found.</Text>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, marginVertical: 8 }}
              >
                {availableStudents.map((st) => {
                  const isEnrolledAlready = rosterList.some((r) => r.user_id === st.uid);
                  const isSelected = selectedStudentToEnroll === st.uid;
                  if (isEnrolledAlready) return null;
                  return (
                    <TouchableOpacity
                      key={st.uid}
                      style={[styles.studentChip, isSelected && styles.studentChipSelected]}
                      onPress={() => onSelectStudentToEnroll(st.uid)}
                      accessibilityRole="button"
                      accessibilityLabel={`Select student ${st.name} to enroll`}
                      accessibilityState={{ selected: isSelected }}
                    >
                      <Ionicons
                        name={isSelected ? 'checkmark' : 'add'}
                        size={14}
                        color={isSelected ? '#FFF' : COLORS.primary}
                      />
                      <Text style={[styles.studentChipText, isSelected && styles.studentChipTextSelected]}>
                        {st.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

            <TouchableOpacity
              style={[styles.primaryBtn, (!selectedStudentToEnroll || actionLoading) && styles.disabledBtn]}
              onPress={onEnrollStudent}
              disabled={!selectedStudentToEnroll || actionLoading}
              accessibilityRole="button"
              accessibilityLabel="Confirm student enrollment"
              accessibilityState={{ disabled: !selectedStudentToEnroll || actionLoading, busy: actionLoading }}
            >
              {actionLoading ? (
                <ActivityIndicator size="small" color={COLORS.primary} />
              ) : (
                <Text style={styles.primaryBtnText}>✓ Confirm Student Enrollment</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <Text style={[styles.helper, { fontStyle: 'italic', marginVertical: 6 }]}>
          Please select a course above to view or manage its student roster.
        </Text>
      )}
    </View>
  );
});
