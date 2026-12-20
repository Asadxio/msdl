import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { db, storage } from '@/lib/firebase';
import { withTimeout } from '@/lib/errors';
import { isValidHttpsUrl } from '@/lib/links';
import { logFirestoreFailure } from '@/lib/firestoreDebug';

export interface SyllabusSubjectOption {
  id: string;
  name: string;
}

export interface SyllabusCourseTarget {
  id: string;
  name: string;
  organization_id?: string;
  subjects?: SyllabusSubjectOption[];
}

interface SyllabusModule {
  id: string;
  course_id: string;
  title: string;
  description?: string;
  order: number;
  subject_id?: string;
  subject_name?: string;
}

interface SyllabusLesson {
  id: string;
  course_id: string;
  module_id: string;
  title: string;
  description?: string;
  duration_minutes?: number;
  order: number;
  content_url?: string;
  video_url?: string;
  pdf_url?: string;
  subject_id?: string;
  subject_name?: string;
  published?: boolean;
}

interface AdminCourseSyllabusModalProps {
  visible: boolean;
  course: SyllabusCourseTarget | null;
  organizationId: string;
  actorUid?: string;
  actorName?: string;
  onClose: () => void;
  onSyllabusChanged?: () => void;
}

export function AdminCourseSyllabusModal({
  visible,
  course,
  organizationId,
  actorUid,
  actorName,
  onClose,
  onSyllabusChanged,
}: AdminCourseSyllabusModalProps) {
  const [modules, setModules] = useState<SyllabusModule[]>([]);
  const [lessons, setLessons] = useState<SyllabusLesson[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Module Editor State
  const [moduleFormOpen, setModuleFormOpen] = useState(false);
  const [editingModuleId, setEditingModuleId] = useState<string | null>(null);
  const [moduleTitle, setModuleTitle] = useState('');
  const [moduleDescription, setModuleDescription] = useState('');
  const [moduleOrder, setModuleOrder] = useState('1');
  const [moduleSubjectId, setModuleSubjectId] = useState('');

  // Lesson Editor State
  const [lessonFormOpen, setLessonFormOpen] = useState(false);
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [lessonModuleId, setLessonModuleId] = useState('');
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonDescription, setLessonDescription] = useState('');
  const [lessonDuration, setLessonDuration] = useState('30');
  const [lessonOrder, setLessonOrder] = useState('1');
  const [lessonVideoUrl, setLessonVideoUrl] = useState('');
  const [lessonPdfUrl, setLessonPdfUrl] = useState('');
  const [lessonSubjectId, setLessonSubjectId] = useState('');
  const [lessonPublished, setLessonPublished] = useState(true);
  const [uploadingPdf, setUploadingPdf] = useState(false);

  const courseSubjects = useMemo(
    () => (Array.isArray(course?.subjects) ? course.subjects : []),
    [course?.subjects]
  );

  const loadSyllabus = useCallback(async () => {
    if (!course?.id) return;
    setLoading(true);
    try {
      const [modSnap, lesSnap] = await Promise.all([
        withTimeout(getDocs(query(collection(db, 'modules'), where('course_id', '==', course.id))), 8000),
        withTimeout(getDocs(query(collection(db, 'lessons'), where('course_id', '==', course.id))), 8000),
      ]);

      const nextMods: SyllabusModule[] = [];
      modSnap.forEach((d) => {
        const data = d.data();
        nextMods.push({
          id: d.id,
          course_id: String(data.course_id || course.id),
          title: String(data.title || 'Untitled Module'),
          description: data.description || '',
          order: Number(data.order) || 1,
          subject_id: data.subject_id || '',
          subject_name: data.subject_name || '',
        });
      });
      nextMods.sort((a, b) => a.order - b.order);

      const nextLessons: SyllabusLesson[] = [];
      lesSnap.forEach((d) => {
        const data = d.data();
        nextLessons.push({
          id: d.id,
          course_id: String(data.course_id || course.id),
          module_id: String(data.module_id || ''),
          title: String(data.title || 'Untitled Lesson'),
          description: data.description || '',
          duration_minutes: Number(data.duration_minutes) || 30,
          order: Number(data.order) || 1,
          content_url: data.content_url || '',
          video_url: data.video_url || '',
          pdf_url: data.pdf_url || '',
          subject_id: data.subject_id || '',
          subject_name: data.subject_name || '',
          published: data.published ?? true,
        });
      });
      nextLessons.sort((a, b) => a.order - b.order);

      setModules(nextMods);
      setLessons(nextLessons);
    } catch (err: any) {
      logFirestoreFailure({ collection: 'modules', operation: 'get', query: `course_id=${course.id}` }, err);
      Alert.alert('Load Failed', err?.message || 'Could not load modules and lessons.');
    } finally {
      setLoading(false);
    }
  }, [course?.id]);

  useEffect(() => {
    if (visible && course?.id) {
      setModuleFormOpen(false);
      setLessonFormOpen(false);
      void loadSyllabus();
    }
  }, [visible, course?.id, loadSyllabus]);

  const lessonsByModule = useMemo(() => {
    const map = new Map<string, SyllabusLesson[]>();
    for (const l of lessons) {
      const key = l.module_id || '__unassigned__';
      const arr = map.get(key) || [];
      arr.push(l);
      map.set(key, arr);
    }
    return map;
  }, [lessons]);

  const targetOrgId = course?.organization_id || organizationId;

  const openAddModule = () => {
    setEditingModuleId(null);
    setModuleTitle('');
    setModuleDescription('');
    setModuleOrder(String(modules.length + 1));
    setModuleSubjectId('');
    setLessonFormOpen(false);
    setModuleFormOpen(true);
  };

  const openEditModule = (mod: SyllabusModule) => {
    setEditingModuleId(mod.id);
    setModuleTitle(mod.title);
    setModuleDescription(mod.description || '');
    setModuleOrder(String(mod.order || 1));
    setModuleSubjectId(mod.subject_id || '');
    setLessonFormOpen(false);
    setModuleFormOpen(true);
  };

  const handleSaveModule = async () => {
    if (!course?.id) return;
    if (!moduleTitle.trim()) {
      Alert.alert('Required', 'Please enter a module / chapter title.');
      return;
    }
    const orderNum = Math.max(1, parseInt(moduleOrder, 10) || modules.length + 1);
    const subj = courseSubjects.find((s) => s.id === moduleSubjectId);

    setSaving(true);
    try {
      const payload: Record<string, any> = {
        course_id: course.id,
        organization_id: targetOrgId,
        title: moduleTitle.trim(),
        description: moduleDescription.trim(),
        order: orderNum,
        subject_id: subj?.id || '',
        subject_name: subj?.name || '',
        updated_at: serverTimestamp(),
      };

      if (editingModuleId) {
        await withTimeout(updateDoc(doc(db, 'modules', editingModuleId), payload), 10000);
      } else {
        await withTimeout(
          addDoc(collection(db, 'modules'), {
            ...payload,
            created_by: actorName || actorUid || 'admin',
            created_at: serverTimestamp(),
          }),
          10000
        );
      }
      setModuleFormOpen(false);
      await loadSyllabus();
      onSyllabusChanged?.();
    } catch (err: any) {
      logFirestoreFailure({ collection: 'modules', operation: editingModuleId ? 'update' : 'add' }, err);
      Alert.alert('Save Failed', err?.message || 'Could not save module.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteModule = (mod: SyllabusModule) => {
    const childLessons = lessonsByModule.get(mod.id) || [];
    Alert.alert(
      'Delete Module?',
      childLessons.length > 0
        ? `"${mod.title}" has ${childLessons.length} lesson(s). Deleting the module will also delete those lessons.`
        : `Delete "${mod.title}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setSaving(true);
            try {
              for (const les of childLessons) {
                await withTimeout(deleteDoc(doc(db, 'lessons', les.id)), 8000);
              }
              await withTimeout(deleteDoc(doc(db, 'modules', mod.id)), 8000);
              await loadSyllabus();
              onSyllabusChanged?.();
            } catch (err: any) {
              Alert.alert('Delete Failed', err?.message || 'Could not delete module.');
            } finally {
              setSaving(false);
            }
          },
        },
      ]
    );
  };

  const openAddLesson = (moduleId: string) => {
    const existingCount = (lessonsByModule.get(moduleId) || []).length;
    setEditingLessonId(null);
    setLessonModuleId(moduleId);
    setLessonTitle('');
    setLessonDescription('');
    setLessonDuration('30');
    setLessonOrder(String(existingCount + 1));
    setLessonVideoUrl('');
    setLessonPdfUrl('');
    setLessonSubjectId('');
    setLessonPublished(true);
    setModuleFormOpen(false);
    setLessonFormOpen(true);
  };

  const openEditLesson = (les: SyllabusLesson) => {
    setEditingLessonId(les.id);
    setLessonModuleId(les.module_id);
    setLessonTitle(les.title);
    setLessonDescription(les.description || '');
    setLessonDuration(String(les.duration_minutes || 30));
    setLessonOrder(String(les.order || 1));
    setLessonVideoUrl(les.video_url || (!les.pdf_url ? les.content_url || '' : ''));
    setLessonPdfUrl(les.pdf_url || '');
    setLessonSubjectId(les.subject_id || '');
    setLessonPublished(les.published ?? true);
    setModuleFormOpen(false);
    setLessonFormOpen(true);
  };

  const handleUploadLessonPdf = async () => {
    if (!course?.id) return;
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      const rawName = (asset.name || 'lesson_notes.pdf').replace(/[^A-Za-z0-9._-]/g, '_');
      const fileName = `${Date.now()}_${rawName}`.slice(0, 150);

      setUploadingPdf(true);
      const response = await fetch(asset.uri);
      const blob = await response.blob();
      const sRef = storageRef(storage, `course_materials/${course.id}/${fileName}`);
      await uploadBytes(sRef, blob, { contentType: 'application/pdf' });
      const downloadUrl = await getDownloadURL(sRef);

      setLessonPdfUrl(downloadUrl);
      if (!lessonTitle.trim()) {
        setLessonTitle((asset.name || '').replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' '));
      }
      Alert.alert('PDF Attached', 'Lesson PDF uploaded and attached.');
    } catch (err: any) {
      Alert.alert('Upload Failed', err?.message || 'Could not upload PDF. You can paste a Google Drive link instead.');
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleSaveLesson = async () => {
    if (!course?.id) return;
    if (!lessonTitle.trim()) {
      Alert.alert('Required', 'Please enter a lesson title.');
      return;
    }
    const cleanVideo = lessonVideoUrl.trim();
    const cleanPdf = lessonPdfUrl.trim();
    if (cleanVideo && !isValidHttpsUrl(cleanVideo)) {
      Alert.alert('Invalid Video URL', 'Video / Drive URL must start with http:// or https://');
      return;
    }
    if (cleanPdf && !isValidHttpsUrl(cleanPdf)) {
      Alert.alert('Invalid PDF URL', 'PDF URL must start with http:// or https://');
      return;
    }

    const durationNum = Math.min(1440, Math.max(1, parseInt(lessonDuration, 10) || 30));
    const orderNum = Math.max(1, parseInt(lessonOrder, 10) || 1);
    const subj = courseSubjects.find((s) => s.id === lessonSubjectId);
    const primaryUrl = cleanVideo || cleanPdf || '';

    setSaving(true);
    try {
      const payload: Record<string, any> = {
        course_id: course.id,
        module_id: lessonModuleId,
        organization_id: targetOrgId,
        title: lessonTitle.trim(),
        description: lessonDescription.trim(),
        duration_minutes: durationNum,
        order: orderNum,
        content_url: primaryUrl,
        video_url: cleanVideo,
        pdf_url: cleanPdf,
        subject_id: subj?.id || '',
        subject_name: subj?.name || '',
        published: lessonPublished,
        updated_at: serverTimestamp(),
      };

      if (editingLessonId) {
        await withTimeout(updateDoc(doc(db, 'lessons', editingLessonId), payload), 10000);
      } else {
        await withTimeout(
          addDoc(collection(db, 'lessons'), {
            ...payload,
            created_by: actorName || actorUid || 'admin',
            teacher_id: actorUid || '',
            created_at: serverTimestamp(),
          }),
          10000
        );
      }
      setLessonFormOpen(false);
      await loadSyllabus();
      onSyllabusChanged?.();
    } catch (err: any) {
      logFirestoreFailure({ collection: 'lessons', operation: editingLessonId ? 'update' : 'add' }, err);
      Alert.alert('Save Failed', err?.message || 'Could not save lesson.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLesson = (les: SyllabusLesson) => {
    Alert.alert('Delete Lesson?', `Remove "${les.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setSaving(true);
          try {
            await withTimeout(deleteDoc(doc(db, 'lessons', les.id)), 8000);
            await loadSyllabus();
            onSyllabusChanged?.();
          } catch (err: any) {
            Alert.alert('Delete Failed', err?.message || 'Could not delete lesson.');
          } finally {
            setSaving(false);
          }
        },
      },
    ]);
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.headerTitle} numberOfLines={1}>
                Syllabus: {course?.name || 'Course'}
              </Text>
              <Text style={styles.headerSub}>
                {modules.length} Modules • {lessons.length} Lessons
              </Text>
            </View>
            <TouchableOpacity
              style={styles.addHeaderBtn}
              accessibilityRole="button"
              accessibilityLabel="Add new syllabus module"
              onPress={openAddModule}
            >
              <Ionicons name="add" size={16} color="#FFFFFF" />
              <Text style={styles.addHeaderBtnText}>Add Module</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close syllabus editor"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={22} color={COLORS.textMain} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {/* Module Form */}
            {moduleFormOpen ? (
              <View style={styles.formBox}>
                <Text style={styles.formTitle}>
                  {editingModuleId ? 'Edit Module / Chapter' : 'New Module / Chapter'}
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="Module title (e.g. Bab 2: Makharij-ul-Huroof)"
                  placeholderTextColor={COLORS.textMuted}
                  value={moduleTitle}
                  onChangeText={setModuleTitle}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Order (e.g. 1, 2, 3)"
                  placeholderTextColor={COLORS.textMuted}
                  keyboardType="numeric"
                  value={moduleOrder}
                  onChangeText={(t) => setModuleOrder(t.replace(/[^0-9]/g, ''))}
                />
                <TextInput
                  style={[styles.input, { minHeight: 60, textAlignVertical: 'top' }]}
                  placeholder="Short description (optional)"
                  placeholderTextColor={COLORS.textMuted}
                  multiline
                  value={moduleDescription}
                  onChangeText={setModuleDescription}
                />
                {courseSubjects.length > 0 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                    {courseSubjects.map((s) => {
                      const active = moduleSubjectId === s.id;
                      return (
                        <TouchableOpacity
                          key={s.id}
                          style={[styles.chip, active && styles.chipActive]}
                          accessibilityRole="radio"
                          accessibilityLabel={`Assign module to subject ${s.name}`}
                          accessibilityState={{ selected: active }}
                          onPress={() => setModuleSubjectId(active ? '' : s.id)}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>{s.name}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                ) : null}
                <View style={styles.formActions}>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel module changes"
                    onPress={() => setModuleFormOpen(false)}
                  >
                    <Text style={styles.cancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.saveBtn}
                    accessibilityRole="button"
                    accessibilityLabel={editingModuleId ? 'Update module' : 'Save new module'}
                    accessibilityState={{ disabled: saving, busy: saving }}
                    onPress={handleSaveModule}
                    disabled={saving}
                  >
                    {saving ? <ActivityIndicator size="small" color="#FFF" /> : <Text style={styles.saveBtnText}>Save Module</Text>}
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {/* Lesson Form */}
            {lessonFormOpen ? (
              <View style={styles.formBox}>
                <Text style={styles.formTitle}>
                  {editingLessonId ? 'Edit Lesson / Sabaq' : 'Add Lesson / Sabaq'}
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="Lesson title (e.g. Sabaq 2: Halqi Huroof)"
                  placeholderTextColor={COLORS.textMuted}
                  value={lessonTitle}
                  onChangeText={setLessonTitle}
                />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    placeholder="Order (1, 2...)"
                    placeholderTextColor={COLORS.textMuted}
                    keyboardType="numeric"
                    value={lessonOrder}
                    onChangeText={(t) => setLessonOrder(t.replace(/[^0-9]/g, ''))}
                  />
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    placeholder="Minutes (30)"
                    placeholderTextColor={COLORS.textMuted}
                    keyboardType="numeric"
                    value={lessonDuration}
                    onChangeText={(t) => setLessonDuration(t.replace(/[^0-9]/g, ''))}
                  />
                </View>
                <TextInput
                  style={styles.input}
                  placeholder="Video / YouTube / Drive Link (optional)"
                  placeholderTextColor={COLORS.textMuted}
                  autoCapitalize="none"
                  value={lessonVideoUrl}
                  onChangeText={setLessonVideoUrl}
                />
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <TextInput
                    style={[styles.input, { flex: 1, marginBottom: 0 }]}
                    placeholder="Notes PDF URL (or upload ->)"
                    placeholderTextColor={COLORS.textMuted}
                    autoCapitalize="none"
                    value={lessonPdfUrl}
                    onChangeText={setLessonPdfUrl}
                  />
                  <TouchableOpacity
                    style={styles.uploadBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Upload lesson PDF file"
                    accessibilityState={{ disabled: uploadingPdf, busy: uploadingPdf }}
                    onPress={handleUploadLessonPdf}
                    disabled={uploadingPdf}
                  >
                    {uploadingPdf ? (
                      <ActivityIndicator size="small" color="#FFF" />
                    ) : (
                      <>
                        <Ionicons name="cloud-upload-outline" size={16} color="#FFF" />
                        <Text style={styles.uploadBtnText}>PDF</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
                <TextInput
                  style={[styles.input, { minHeight: 68, textAlignVertical: 'top', marginTop: 8 }]}
                  placeholder="Lesson summary / instructions (optional)"
                  placeholderTextColor={COLORS.textMuted}
                  multiline
                  value={lessonDescription}
                  onChangeText={setLessonDescription}
                />
                {courseSubjects.length > 0 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                    {courseSubjects.map((s) => {
                      const active = lessonSubjectId === s.id;
                      return (
                        <TouchableOpacity
                          key={s.id}
                          style={[styles.chip, active && styles.chipActive]}
                          accessibilityRole="radio"
                          accessibilityLabel={`Assign lesson to subject ${s.name}`}
                          accessibilityState={{ selected: active }}
                          onPress={() => setLessonSubjectId(active ? '' : s.id)}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>{s.name}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                ) : null}
                <View style={styles.switchRow}>
                  <Text style={styles.switchLabel}>Visible to Enrolled Students</Text>
                  <Switch value={lessonPublished} onValueChange={setLessonPublished} />
                </View>
                <View style={styles.formActions}>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel lesson changes"
                    onPress={() => setLessonFormOpen(false)}
                  >
                    <Text style={styles.cancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.saveBtn}
                    accessibilityRole="button"
                    accessibilityLabel={editingLessonId ? 'Update lesson' : 'Save new lesson'}
                    accessibilityState={{ disabled: saving, busy: saving }}
                    onPress={handleSaveLesson}
                    disabled={saving}
                  >
                    {saving ? <ActivityIndicator size="small" color="#FFF" /> : <Text style={styles.saveBtnText}>Save Lesson</Text>}
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {/* Modules & Lessons List */}
            {loading ? (
              <View style={styles.center}>
                <ActivityIndicator size="large" color={COLORS.primary} />
                <Text style={styles.emptySub}>Loading syllabus...</Text>
              </View>
            ) : modules.length === 0 ? (
              <View style={styles.center}>
                <Ionicons name="book-outline" size={40} color={COLORS.textMuted} />
                <Text style={styles.emptyTitle}>No Modules Yet</Text>
                <Text style={styles.emptySub}>
                  Tap &quot;+ Add Module&quot; above to create Chapter 1, then add your PDF/video lessons inside it.
                </Text>
              </View>
            ) : (
              modules.map((mod) => {
                const modLessons = lessonsByModule.get(mod.id) || [];
                return (
                  <View key={mod.id} style={styles.moduleCard}>
                    <View style={styles.moduleHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.moduleTitle}>
                          {mod.order}. {mod.title}
                        </Text>
                        {mod.subject_name ? (
                          <Text style={styles.moduleMeta}>Subject: {mod.subject_name}</Text>
                        ) : null}
                      </View>
                      <TouchableOpacity
                        style={styles.miniBtn}
                        accessibilityRole="button"
                        accessibilityLabel={`Add lesson to ${mod.title}`}
                        onPress={() => openAddLesson(mod.id)}
                      >
                        <Ionicons name="add" size={14} color={COLORS.primary} />
                        <Text style={styles.miniBtnText}>Lesson</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.iconBtn}
                        accessibilityRole="button"
                        accessibilityLabel={`Edit module ${mod.title}`}
                        onPress={() => openEditModule(mod)}
                      >
                        <Ionicons name="pencil" size={15} color={COLORS.primary} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.iconBtn}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete module ${mod.title}`}
                        onPress={() => handleDeleteModule(mod)}
                      >
                        <Ionicons name="trash-outline" size={15} color={COLORS.error} />
                      </TouchableOpacity>
                    </View>

                    {modLessons.length === 0 ? (
                      <Text style={styles.noLessonText}>No lessons in this module yet.</Text>
                    ) : (
                      modLessons.map((les) => (
                        <View key={les.id} style={styles.lessonRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.lessonTitle}>
                              {les.order}. {les.title}
                            </Text>
                            <Text style={styles.lessonMeta}>
                              {les.duration_minutes || 30} min
                              {les.video_url ? ' • Video' : ''}
                              {les.pdf_url ? ' • PDF' : ''}
                              {les.published === false ? ' • Hidden' : ''}
                            </Text>
                          </View>
                          <TouchableOpacity
                            style={styles.iconBtn}
                            accessibilityRole="button"
                            accessibilityLabel={`Edit lesson ${les.title}`}
                            onPress={() => openEditLesson(les)}
                          >
                            <Ionicons name="pencil" size={14} color={COLORS.primary} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.iconBtn}
                            accessibilityRole="button"
                            accessibilityLabel={`Delete lesson ${les.title}`}
                            onPress={() => handleDeleteLesson(les)}
                          >
                            <Ionicons name="trash-outline" size={14} color={COLORS.error} />
                          </TouchableOpacity>
                        </View>
                      ))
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
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    height: '88%',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTitle: { fontSize: 16, fontWeight: '800', color: COLORS.textMain },
  headerSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 1 },
  addHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
  },
  addHeaderBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { padding: SPACING.md, gap: 12, paddingBottom: 36 },
  formBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.primary,
    gap: 8,
    ...SHADOWS.card,
  },
  formTitle: { fontSize: 14, fontWeight: '800', color: COLORS.primary, marginBottom: 2 },
  input: {
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: COLORS.textMain,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
  },
  uploadBtnText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  chipRow: { gap: 6, paddingVertical: 4 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceAlt,
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: 11, fontWeight: '600', color: COLORS.textMain },
  chipTextActive: { color: '#FFFFFF' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  switchLabel: { fontSize: 12, fontWeight: '600', color: COLORS.textMain },
  formActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  cancelBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  cancelBtnText: { fontSize: 13, fontWeight: '600', color: COLORS.textMain },
  saveBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
  },
  saveBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  center: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40, gap: 8 },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: COLORS.textMain },
  emptySub: { fontSize: 12, color: COLORS.textMuted, textAlign: 'center', paddingHorizontal: 16 },
  moduleCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
    ...SHADOWS.card,
  },
  moduleHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  moduleTitle: { fontSize: 14, fontWeight: '800', color: COLORS.textMain },
  moduleMeta: { fontSize: 11, color: COLORS.primary, fontWeight: '600', marginTop: 1 },
  miniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
  },
  miniBtnText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  iconBtn: { padding: 6 },
  noLessonText: { fontSize: 12, color: COLORS.textMuted, fontStyle: 'italic' },
  lessonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  lessonTitle: { fontSize: 13, fontWeight: '600', color: COLORS.textMain },
  lessonMeta: { fontSize: 11, color: COLORS.textMuted, marginTop: 1 },
});
