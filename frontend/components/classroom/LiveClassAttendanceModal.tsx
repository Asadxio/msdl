import React from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '@/constants/theme';

export interface AttendanceStudentRow {
  id: string;
  name: string;
  email: string;
  status: 'present' | 'absent';
}

export interface LiveClassAttendanceModalProps {
  visible: boolean;
  classTitle: string;
  loadingStudents: boolean;
  attendanceStudents: AttendanceStudentRow[];
  savingAttendance: boolean;
  onClose: () => void;
  onMarkAllPresent: () => void;
  onToggleStudent: (studentId: string) => void;
  onSubmit: () => void;
  styles: any;
}

export const LiveClassAttendanceModal = React.memo(function LiveClassAttendanceModal({
  visible,
  classTitle,
  loadingStudents,
  attendanceStudents,
  savingAttendance,
  onClose,
  onMarkAllPresent,
  onToggleStudent,
  onSubmit,
  styles,
}: LiveClassAttendanceModalProps) {
  const presentCount = attendanceStudents.filter((s) => s.status === 'present').length;
  const absentCount = attendanceStudents.filter((s) => s.status === 'absent').length;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.attModalOverlay}>
        <View style={styles.attModalContent}>
          <View style={styles.attModalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.attModalTitle}>📋 Class Attendance Register</Text>
              <Text style={styles.attModalSub} numberOfLines={1}>
                {classTitle} • {new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.attModalCloseBtn}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close attendance register"
            >
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          {loadingStudents ? (
            <View style={styles.attModalLoading}>
              <ActivityIndicator color={COLORS.primary} size="large" />
              <Text style={styles.attModalLoadingText}>Loading student roster...</Text>
            </View>
          ) : (
            <>
              <View style={styles.attQuickBar}>
                <Text style={styles.attCountText}>
                  {presentCount} Present • {absentCount} Absent
                </Text>
                <TouchableOpacity style={styles.attMarkAllBtn} onPress={onMarkAllPresent} accessibilityRole="button" accessibilityLabel="Mark all students present">
                  <Text style={styles.attMarkAllText}>Mark All Present</Text>
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.attStudentsList} showsVerticalScrollIndicator={false}>
                {attendanceStudents.length === 0 ? (
                  <Text style={styles.attEmptyText}>No approved students found in roster.</Text>
                ) : (
                  attendanceStudents.map((st, idx) => (
                    <View key={st.id || idx} style={styles.attStudentRow}>
                      <View style={styles.attStudentInfo}>
                        <Text style={styles.attStudentName}>{st.name}</Text>
                        {st.email ? <Text style={styles.attStudentEmail}>{st.email}</Text> : null}
                      </View>

                      <TouchableOpacity
                        style={[
                          styles.attStatusChip,
                          st.status === 'present' ? styles.attStatusPresent : styles.attStatusAbsent,
                        ]}
                        onPress={() => onToggleStudent(st.id)}
                        accessibilityRole="button"
                        accessibilityLabel={`Mark ${st.name} ${st.status === 'present' ? 'absent' : 'present'}`}
                        accessibilityState={{ selected: st.status === 'present' }}
                      >
                        <Ionicons
                          name={st.status === 'present' ? 'checkmark-circle' : 'close-circle'}
                          size={14}
                          color={st.status === 'present' ? '#075B49' : '#991B1B'}
                        />
                        <Text
                          style={[
                            styles.attStatusText,
                            st.status === 'present' ? styles.attTextPresent : styles.attTextAbsent,
                          ]}
                        >
                          {st.status === 'present' ? 'Present' : 'Absent'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ))
                )}
              </ScrollView>

              <TouchableOpacity
                style={[styles.attSubmitBtn, savingAttendance && { opacity: 0.7 }]}
                onPress={onSubmit}
                disabled={savingAttendance || attendanceStudents.length === 0}
                accessibilityRole="button"
                accessibilityLabel="Save and submit attendance"
              >
                {savingAttendance ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <>
                    <Ionicons name="checkmark-done" size={18} color="#fff" />
                    <Text style={styles.attSubmitBtnText}>Save & Submit Attendance</Text>
                  </>
                )}
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
});
