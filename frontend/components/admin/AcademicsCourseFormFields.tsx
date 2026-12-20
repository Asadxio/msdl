import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { type CourseSubject } from '@/app/admin/manage-academics';

export interface AcademicsCourseFormValue {
  name: string;
  teacher_name: string;
  teacher_id?: string;
  schedule: string;
  class_time?: string;
  meet_link: string;
  description: string;
  subjects?: CourseSubject[];
  status?: 'active' | 'inactive';
  admission_fee?: number;
  course_fee?: number;
}

export interface AcademicsCourseTeacherOption {
  id: string;
  name: string;
  title?: string;
}

export interface AcademicsCourseFormSharedStyles {
  helper: StyleProp<TextStyle>;
  input: StyleProp<TextStyle>;
}

export interface AcademicsCourseFormFieldsProps<T extends AcademicsCourseFormValue> {
  courseForm: T;
  onChangeCourseForm: React.Dispatch<React.SetStateAction<T>>;
  teachers: AcademicsCourseTeacherOption[];
  editingCourseId: string | null;
  subjectDraftName: string;
  subjectDraftSchedule: string;
  subjectDraftTeacherId: string;
  onChangeSubjectDraftName: (value: string) => void;
  onChangeSubjectDraftSchedule: (value: string) => void;
  onToggleSubjectDraftTeacher: (teacherId: string) => void;
  onAddSubject: () => void;
  onRemoveSubject: (index: number) => void;
  starterModuleTitle: string;
  starterLessonTitle: string;
  starterLessonUrl: string;
  onChangeStarterModuleTitle: (value: string) => void;
  onChangeStarterLessonTitle: (value: string) => void;
  onChangeStarterLessonUrl: (value: string) => void;
  sharedStyles: AcademicsCourseFormSharedStyles;
}

export function AcademicsCourseFormFields<T extends AcademicsCourseFormValue>({
  courseForm,
  onChangeCourseForm,
  teachers,
  editingCourseId,
  subjectDraftName,
  subjectDraftSchedule,
  subjectDraftTeacherId,
  onChangeSubjectDraftName,
  onChangeSubjectDraftSchedule,
  onToggleSubjectDraftTeacher,
  onAddSubject,
  onRemoveSubject,
  starterModuleTitle,
  starterLessonTitle,
  starterLessonUrl,
  onChangeStarterModuleTitle,
  onChangeStarterLessonTitle,
  onChangeStarterLessonUrl,
  sharedStyles,
}: AcademicsCourseFormFieldsProps<T>) {
  return (
    <>
      {/* ── Lead Teacher Picker ── */}
      <View style={styles.subSectionBox}>
        <View style={styles.subSectionHeader}>
          <Ionicons name="person-circle-outline" size={18} color={COLORS.primary} />
          <Text style={styles.subSectionTitle}>Lead Teacher / Ustaadhah</Text>
        </View>
        {teachers.length > 0 ? (
          <>
            <Text style={[sharedStyles.helper, { marginBottom: 6 }]}>
              Neeche se teacher chunein — naam aur ID automatic set ho jaayega:
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
              {teachers.map((t) => {
                const isSelected = courseForm.teacher_id === t.id;
                return (
                  <TouchableOpacity
                    key={t.id}
                    accessibilityRole="radio"
                    accessibilityLabel={`Select lead teacher ${t.name}${t.title ? `, ${t.title}` : ''}`}
                    accessibilityState={{ selected: isSelected }}
                    style={[styles.teacherPickerChip, isSelected && styles.teacherPickerChipSelected]}
                    onPress={() =>
                      onChangeCourseForm((p) => ({
                        ...p,
                        teacher_id: isSelected ? '' : t.id,
                        teacher_name: isSelected ? '' : t.name,
                      }))
                    }
                    activeOpacity={0.75}
                  >
                    <Ionicons
                      name={isSelected ? 'checkmark-circle' : 'person-outline'}
                      size={16}
                      color={isSelected ? '#FFFFFF' : COLORS.primary}
                    />
                    <View style={{ marginLeft: 6 }}>
                      <Text style={[styles.teacherPickerName, isSelected && styles.teacherPickerNameSelected]}>
                        {t.name}
                      </Text>
                      {t.title ? (
                        <Text style={[styles.teacherPickerTitle, isSelected && { color: 'rgba(255,255,255,0.8)' }]} numberOfLines={1}>
                          {t.title}
                        </Text>
                      ) : null}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            {courseForm.teacher_id ? (
              <View style={styles.teacherSelectedBadge}>
                <Ionicons name="checkmark-circle" size={14} color="#059669" />
                <Text style={styles.teacherSelectedBadgeText}>
                  ✓ {courseForm.teacher_name} assigned as lead teacher
                </Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Clear selected lead teacher ${courseForm.teacher_name}`}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  onPress={() => onChangeCourseForm((p) => ({ ...p, teacher_id: '', teacher_name: '' }))}
                >
                  <Ionicons name="close-circle-outline" size={16} color={COLORS.textMuted} />
                </TouchableOpacity>
              </View>
            ) : null}
          </>
        ) : null}
        <Text style={[sharedStyles.helper, { marginTop: 8, marginBottom: 4 }]}>
          Ya manually naam likhein (agar teacher list mein nahi hai):
        </Text>
        <TextInput
          style={[sharedStyles.input, { marginBottom: 0 }]}
          placeholder="Teacher Name (manual)"
          placeholderTextColor={COLORS.textMuted}
          value={courseForm.teacher_name}
          onChangeText={(v) => onChangeCourseForm((p) => ({ ...p, teacher_name: v, teacher_id: v ? p.teacher_id : '' }))}
        />
      </View>

      {/* Course Status Selector */}
      <View style={{ marginBottom: 12 }}>
        <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.textMain, marginBottom: 6 }}>
          Course Status:
        </Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TouchableOpacity
            accessibilityRole="radio"
            accessibilityLabel="Active, admissions open"
            accessibilityState={{ selected: courseForm.status !== 'inactive' }}
            style={[
              styles.statusToggleBtn,
              courseForm.status !== 'inactive' && styles.statusToggleBtnActive,
            ]}
            onPress={() => onChangeCourseForm((p) => ({ ...p, status: 'active' }))}
          >
            <Ionicons name="checkmark-circle" size={14} color={courseForm.status !== 'inactive' ? '#FFF' : '#059669'} />
            <Text style={[styles.statusToggleBtnText, courseForm.status !== 'inactive' && styles.statusToggleBtnTextActive]}>
              Active (Admissions Open)
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="radio"
            accessibilityLabel="Inactive, admissions paused"
            accessibilityState={{ selected: courseForm.status === 'inactive' }}
            style={[
              styles.statusToggleBtn,
              courseForm.status === 'inactive' && styles.statusToggleBtnInactive,
            ]}
            onPress={() => onChangeCourseForm((p) => ({ ...p, status: 'inactive' }))}
          >
            <Ionicons name="pause-circle" size={14} color={courseForm.status === 'inactive' ? '#FFF' : '#D97706'} />
            <Text style={[styles.statusToggleBtnText, courseForm.status === 'inactive' && styles.statusToggleBtnTextInactive]}>
              Inactive (Admissions Paused)
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Fee Configuration */}
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 11, fontWeight: '700', color: COLORS.textMain, marginBottom: 4 }}>
            Admission Fee (₹):
          </Text>
          <TextInput
            style={[sharedStyles.input, { marginBottom: 0 }]}
            placeholder="100"
            placeholderTextColor={COLORS.textMuted}
            keyboardType="numeric"
            value={courseForm.admission_fee !== undefined ? String(courseForm.admission_fee) : '100'}
            onChangeText={(v) => {
              const num = parseInt(v.replace(/[^0-9]/g, ''), 10);
              onChangeCourseForm((p) => ({ ...p, admission_fee: isNaN(num) ? 0 : num }));
            }}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 11, fontWeight: '700', color: COLORS.textMain, marginBottom: 4 }}>
            Course Fee (₹, 0 = Free):
          </Text>
          <TextInput
            style={[sharedStyles.input, { marginBottom: 0 }]}
            placeholder="500"
            placeholderTextColor={COLORS.textMuted}
            keyboardType="numeric"
            value={courseForm.course_fee !== undefined ? String(courseForm.course_fee) : '500'}
            onChangeText={(v) => {
              const num = parseInt(v.replace(/[^0-9]/g, ''), 10);
              onChangeCourseForm((p) => ({ ...p, course_fee: isNaN(num) ? 0 : num }));
            }}
          />
        </View>
      </View>

      <TextInput
        style={sharedStyles.input}
        placeholder="Schedule (e.g. Mon-Thu)"
        placeholderTextColor={COLORS.textMuted}
        value={courseForm.schedule}
        onChangeText={(v) => onChangeCourseForm((p) => ({ ...p, schedule: v }))}
      />
      <TextInput
        style={sharedStyles.input}
        placeholder="Class time (e.g. 10:00 AM / 14:30)"
        placeholderTextColor={COLORS.textMuted}
        value={courseForm.class_time}
        onChangeText={(v) => onChangeCourseForm((p) => ({ ...p, class_time: v }))}
      />
      <TextInput
        style={sharedStyles.input}
        placeholder="Google Meet link"
        placeholderTextColor={COLORS.textMuted}
        value={courseForm.meet_link}
        onChangeText={(v) => onChangeCourseForm((p) => ({ ...p, meet_link: v }))}
        autoCapitalize="none"
      />
      <TextInput
        style={[sharedStyles.input, styles.textArea]}
        placeholder="Course Description / Syllabus Overview"
        placeholderTextColor={COLORS.textMuted}
        value={courseForm.description}
        onChangeText={(v) => onChangeCourseForm((p) => ({ ...p, description: v }))}
        multiline
      />

      {/* Academic Subjects Builder */}
      <View style={styles.subSectionBox}>
        <View style={styles.subSectionHeader}>
          <Ionicons name="library-outline" size={18} color="#059669" />
          <Text style={styles.subSectionTitle}>Academic Subjects & Faculty (Optional)</Text>
        </View>
        <Text style={sharedStyles.helper}>
          Add individual subjects belonging to this class with specific assigned teachers (e.g. Tajweed → Ustaadha Sumra, Fiqh → Ustaadha Sumra, Hadith → Ustaadha Fatima).
        </Text>

        {Array.isArray(courseForm.subjects) && courseForm.subjects.length > 0 ? (
          <View style={{ gap: 6, marginVertical: 8 }}>
            {courseForm.subjects.map((sub, sIdx) => (
              <View key={sub.id || sIdx} style={styles.subjectDraftItem}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.subjectDraftName}>{sub.name}</Text>
                  <Text style={styles.subjectDraftMeta}>
                    Faculty: {sub.teacher_name || 'Unassigned'} {sub.schedule ? `• ${sub.schedule}` : ''}
                  </Text>
                </View>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Remove subject ${sub.name}`}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  onPress={() => onRemoveSubject(sIdx)}
                  style={styles.subjectDraftRemoveBtn}
                >
                  <Ionicons name="trash-outline" size={16} color={COLORS.error} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        ) : (
          <Text style={[sharedStyles.helper, { fontStyle: 'italic', marginVertical: 4 }]}>
            No additional subjects defined for this course.
          </Text>
        )}

        <View style={styles.subjectAddRow}>
          <TextInput
            style={[sharedStyles.input, { flex: 1, marginBottom: 0 }]}
            placeholder="Subject Name (e.g. Tajweed)"
            placeholderTextColor={COLORS.textMuted}
            value={subjectDraftName}
            onChangeText={onChangeSubjectDraftName}
          />
          <TextInput
            style={[sharedStyles.input, { width: 110, marginBottom: 0 }]}
            placeholder="Schedule"
            placeholderTextColor={COLORS.textMuted}
            value={subjectDraftSchedule}
            onChangeText={onChangeSubjectDraftSchedule}
          />
        </View>

        {teachers.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginVertical: 6 }}>
            {teachers.map((t) => {
              const sel = subjectDraftTeacherId === t.id;
              return (
                <TouchableOpacity
                  key={t.id}
                  accessibilityRole="radio"
                  accessibilityLabel={`Assign subject teacher ${t.name}`}
                  accessibilityState={{ selected: sel }}
                  style={[styles.teacherChipSmall, sel && styles.teacherChipSmallSelected]}
                  onPress={() => onToggleSubjectDraftTeacher(t.id)}
                >
                  <Ionicons name={sel ? 'checkmark-circle' : 'person-outline'} size={13} color={sel ? '#FFF' : COLORS.textMuted} />
                  <Text style={[styles.teacherChipSmallText, sel && styles.teacherChipSmallTextSelected]}>{t.name}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        ) : null}

        <TouchableOpacity
          style={styles.addSubjectBtn}
          accessibilityRole="button"
          accessibilityLabel="Add subject to class"
          onPress={onAddSubject}
        >
          <Ionicons name="add-circle-outline" size={16} color={COLORS.primary} />
          <Text style={styles.addSubjectBtnText}>+ Add Subject to Class</Text>
        </TouchableOpacity>
      </View>

      {/* Starter Curriculum & First Lesson Shortcut (Only when creating new course) */}
      {!editingCourseId && (
        <View style={[styles.subSectionBox, { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }]}>
          <View style={styles.subSectionHeader}>
            <Ionicons name="sparkles-outline" size={18} color="#15803D" />
            <Text style={[styles.subSectionTitle, { color: '#15803D' }]}>Initial Syllabus & Lesson Shortcut (Recommended)</Text>
          </View>
          <Text style={[sharedStyles.helper, { color: '#166534', marginBottom: 8 }]}>
            Course add karte hi student ko empty &quot;Curriculum preparing&quot; na dikhe, iske liye pehla Module aur Sabaq automatic ready ho jayega.
          </Text>

          <Text style={{ fontSize: 11, fontWeight: '700', color: COLORS.textMain, marginBottom: 4 }}>Module / Chapter 1 Title:</Text>
          <TextInput
            style={[sharedStyles.input, { backgroundColor: '#FFF', marginBottom: 8 }]}
            placeholder="e.g. Bab 1 / Module 1: Introduction & Fundamentals"
            placeholderTextColor={COLORS.textMuted}
            value={starterModuleTitle}
            onChangeText={onChangeStarterModuleTitle}
          />

          <Text style={{ fontSize: 11, fontWeight: '700', color: COLORS.textMain, marginBottom: 4 }}>Lesson / Sabaq 1 Title:</Text>
          <TextInput
            style={[sharedStyles.input, { backgroundColor: '#FFF', marginBottom: 8 }]}
            placeholder="e.g. Sabaq 1: Taaruf wa Ibtida (Overview)"
            placeholderTextColor={COLORS.textMuted}
            value={starterLessonTitle}
            onChangeText={onChangeStarterLessonTitle}
          />

          <Text style={{ fontSize: 11, fontWeight: '700', color: COLORS.textMain, marginBottom: 4 }}>Lesson PDF / Video URL (Optional):</Text>
          <TextInput
            style={[sharedStyles.input, { backgroundColor: '#FFF', marginBottom: 4 }]}
            placeholder="https://drive.google.com/... or https://youtube.com/..."
            placeholderTextColor={COLORS.textMuted}
            value={starterLessonUrl}
            onChangeText={onChangeStarterLessonUrl}
            autoCapitalize="none"
          />
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  textArea: { minHeight: 80, textAlignVertical: 'top' },
  subSectionBox: {
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  subSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  subSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  subjectDraftItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surface,
    padding: 8,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  subjectDraftName: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  subjectDraftMeta: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  subjectDraftRemoveBtn: {
    padding: 6,
  },
  subjectAddRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    marginVertical: 4,
  },
  teacherChipSmall: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  teacherChipSmallSelected: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  teacherChipSmallText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  teacherChipSmallTextSelected: {
    color: '#FFF',
    fontWeight: '700',
  },
  addSubjectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: 'rgba(15,169,88,0.4)',
    backgroundColor: 'rgba(15,169,88,0.08)',
    borderRadius: RADIUS.md,
    paddingVertical: 8,
    marginTop: 6,
  },
  addSubjectBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  teacherPickerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.surface,
    ...SHADOWS.card,
  },
  teacherPickerChipSelected: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  teacherPickerName: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  teacherPickerNameSelected: {
    color: '#FFFFFF',
  },
  teacherPickerTitle: {
    fontSize: 10,
    color: COLORS.textMuted,
    marginTop: 1,
    maxWidth: 140,
  },
  teacherSelectedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: RADIUS.md,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 8,
  },
  teacherSelectedBadgeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#065F46',
  },
  statusToggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  statusToggleBtnActive: {
    backgroundColor: '#059669',
    borderColor: '#059669',
  },
  statusToggleBtnInactive: {
    backgroundColor: '#D97706',
    borderColor: '#D97706',
  },
  statusToggleBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  statusToggleBtnTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  statusToggleBtnTextInactive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
