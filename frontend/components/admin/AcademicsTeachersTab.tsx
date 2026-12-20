import React from 'react';
import {
  ActivityIndicator,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '@/constants/theme';

export interface AcademicsTeacherItem {
  id: string;
  name: string;
  organization_id?: string;
  title: string;
  photo_url?: string;
  assigned_courses: string[];
  teacher_id?: string;
  user_uid?: string;
  email?: string;
  phone?: string;
  islamic_qualification?: string;
  qualifications?: string[];
  specializations?: string[];
  experience_years?: number;
  bio?: string;
  status?: string;
  verification_status?: string;
}

export interface AcademicsTeachersTabProps {
  teacherName: string;
  teacherTitle: string;
  teacherEmail: string;
  teacherPassword: string;
  teacherPhone: string;
  teacherPhoto: string;
  onChangeTeacherName: (val: string) => void;
  onChangeTeacherTitle: (val: string) => void;
  onChangeTeacherEmail: (val: string) => void;
  onChangeTeacherPassword: (val: string) => void;
  onChangeTeacherPhone: (val: string) => void;
  onChangeTeacherPhoto: (val: string) => void;
  teachers: AcademicsTeacherItem[];
  selectedTeacherId: string;
  courseNames: string[];
  selectedCourses: string[];
  actionLoading: boolean;
  onAddTeacher: () => void;
  onSaveTeacherProfile: () => void;
  onSelectTeacher: (id: string) => void;
  onEditTeacherProfile: (teacher: AcademicsTeacherItem) => void;
  onRemoveTeacher: (teacher: AcademicsTeacherItem) => void;
  onToggleTeacherCourse: (courseName: string) => void;
  onAssignCourses: () => void;
  styles: any;
}

export function AcademicsTeachersTab({
  teacherName,
  teacherTitle,
  teacherEmail,
  teacherPassword,
  teacherPhone,
  teacherPhoto,
  onChangeTeacherName,
  onChangeTeacherTitle,
  onChangeTeacherEmail,
  onChangeTeacherPassword,
  onChangeTeacherPhone,
  onChangeTeacherPhoto,
  teachers,
  selectedTeacherId,
  courseNames,
  selectedCourses,
  actionLoading,
  onAddTeacher,
  onSaveTeacherProfile,
  onSelectTeacher,
  onEditTeacherProfile,
  onRemoveTeacher,
  onToggleTeacherCourse,
  onAssignCourses,
  styles,
}: AcademicsTeachersTabProps) {
  return (
    <>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Teachers & Direct Login Setup</Text>
        <Text style={[styles.helper, { marginBottom: 4 }]}>
          Email aur Password bharne par Teacher ka login account aur Faculty profile ek saath ban jaayega (bina student signup kiye).
        </Text>
        <TextInput
          style={styles.input}
          placeholder="Teacher name *"
          placeholderTextColor={COLORS.textMuted}
          value={teacherName}
          onChangeText={onChangeTeacherName}
        />
        <TextInput
          style={styles.input}
          placeholder="Title (e.g. Alima Fazila)"
          placeholderTextColor={COLORS.textMuted}
          value={teacherTitle}
          onChangeText={onChangeTeacherTitle}
        />
        <TextInput
          style={styles.input}
          placeholder="Teacher Email (for direct login account)"
          placeholderTextColor={COLORS.textMuted}
          value={teacherEmail}
          onChangeText={onChangeTeacherEmail}
          autoCapitalize="none"
          keyboardType="email-address"
        />
        {teacherEmail.trim().length > 0 ? (
          <>
            <TextInput
              style={styles.input}
              placeholder="Initial Password (min 6 chars, or blank for setup link)"
              placeholderTextColor={COLORS.textMuted}
              value={teacherPassword}
              onChangeText={onChangeTeacherPassword}
              secureTextEntry
              autoCapitalize="none"
            />
            <TextInput
              style={styles.input}
              placeholder="Phone / WhatsApp (optional)"
              placeholderTextColor={COLORS.textMuted}
              value={teacherPhone}
              onChangeText={onChangeTeacherPhone}
              keyboardType="phone-pad"
            />
          </>
        ) : null}
        <TextInput
          style={styles.input}
          placeholder="Photo URL (optional)"
          placeholderTextColor={COLORS.textMuted}
          value={teacherPhoto}
          onChangeText={onChangeTeacherPhoto}
          autoCapitalize="none"
        />
        <TouchableOpacity
          style={[styles.primaryBtn, actionLoading && styles.disabledBtn]}
          accessibilityRole="button"
          accessibilityLabel={teacherEmail.trim() ? 'Create teacher login and profile' : 'Add teacher display profile'}
          accessibilityState={{ disabled: actionLoading, busy: actionLoading }}
          onPress={onAddTeacher}
          disabled={actionLoading}
        >
          {actionLoading ? (
            <ActivityIndicator size="small" color={COLORS.primary} />
          ) : (
            <Text style={styles.primaryBtnText}>
              {teacherEmail.trim() ? 'Create Teacher Login & Profile' : 'Add Display Profile Only'}
            </Text>
          )}
        </TouchableOpacity>
        {selectedTeacherId ? (
          <TouchableOpacity
            style={styles.secondaryBtn}
            accessibilityRole="button"
            accessibilityLabel="Save selected teacher profile"
            onPress={onSaveTeacherProfile}
          >
            <Text style={styles.secondaryBtnText}>Save Selected Teacher Profile</Text>
          </TouchableOpacity>
        ) : null}

        {teachers.length === 0 ? (
          <Text style={styles.helper}>No teachers added yet.</Text>
        ) : (
          teachers.map((teacher) => (
            <TouchableOpacity
              key={teacher.id}
              accessibilityRole="button"
              accessibilityLabel={`Select teacher ${teacher.name}${teacher.title ? `, ${teacher.title}` : ''}`}
              accessibilityState={{ selected: selectedTeacherId === teacher.id }}
              style={[styles.itemRow, selectedTeacherId === teacher.id && styles.selectedRow]}
              onPress={() => onSelectTeacher(teacher.id)}
            >
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Text style={styles.itemTitle}>{teacher.name}</Text>
                  {teacher.teacher_id ? (
                    <View style={{ backgroundColor: '#EDE9FE', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                      <Text style={{ fontSize: 10, fontWeight: '800', color: '#6D28D9' }}>{teacher.teacher_id}</Text>
                    </View>
                  ) : null}
                  <View style={{ backgroundColor: teacher.user_uid ? '#D1FAE5' : '#FEF3C7', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: teacher.user_uid ? '#065F46' : '#92400E' }}>
                      {teacher.user_uid ? 'Login Active' : 'Profile Only'}
                    </Text>
                  </View>
                </View>
                <Text style={styles.itemMeta}>{teacher.title}</Text>
              </View>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Edit profile for ${teacher.name}`}
                onPress={() => onEditTeacherProfile(teacher)}
                style={[styles.smallBtn, { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0', marginRight: 6 }]}
              >
                <Text style={[styles.smallBtnText, { color: '#166534' }]}>Edit Profile</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Remove teacher ${teacher.name}`}
                onPress={() => onRemoveTeacher(teacher)}
                style={[styles.smallBtn, styles.deleteSmallBtn]}
              >
                <Text style={[styles.smallBtnText, { color: COLORS.error }]}>Remove</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          ))
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Assign Courses to Teacher</Text>
        <Text style={styles.helper}>
          Selected teacher: {teachers.find((t) => t.id === selectedTeacherId)?.name || 'None'}
        </Text>

        {courseNames.length === 0 ? (
          <Text style={styles.helper}>No courses available for assignment.</Text>
        ) : (
          courseNames.map((name) => {
            const selected = selectedCourses.includes(name);
            return (
              <TouchableOpacity
                key={name}
                accessibilityRole="checkbox"
                accessibilityLabel={`Assign course ${name}`}
                accessibilityState={{ checked: selected }}
                style={[styles.courseChip, selected && styles.courseChipSelected]}
                onPress={() => onToggleTeacherCourse(name)}
              >
                <Ionicons name={selected ? 'checkbox' : 'square-outline'} size={18} color={selected ? COLORS.primary : COLORS.textMuted} />
                <Text style={[styles.courseChipText, selected && styles.courseChipTextSelected]}>{name}</Text>
              </TouchableOpacity>
            );
          })
        )}

        <TouchableOpacity
          style={[styles.primaryBtn, actionLoading && styles.disabledBtn]}
          accessibilityRole="button"
          accessibilityLabel="Save teacher course assignment"
          accessibilityState={{ disabled: actionLoading, busy: actionLoading }}
          onPress={onAssignCourses}
          disabled={actionLoading}
        >
          {actionLoading ? (
            <ActivityIndicator size="small" color={COLORS.primary} />
          ) : (
            <Text style={styles.primaryBtnText}>Save Assignment</Text>
          )}
        </TouchableOpacity>
      </View>
    </>
  );
}
