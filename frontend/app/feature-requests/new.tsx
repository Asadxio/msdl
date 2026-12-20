import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { COLORS, RADIUS, SPACING, SHADOWS, TYPOGRAPHY } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useActiveOrganization, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import { goBackOrReplace } from '@/lib/navigation';
import {
  FeatureRequestCategory,
  FeatureRequestPriority,
  FEATURE_CATEGORIES,
  FEATURE_PRIORITIES,
  createFeatureRequest,
  uploadFeatureScreenshot,
} from '@/lib/featureRequests';

export default function NewFeatureRequestScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, profile } = useAuth();
  const { activeOrgId, activeOrg } = useActiveOrganization();
  const targetOrgId = activeOrgId || activeOrg?.id || DEFAULT_ORGANIZATION_ID;
  const targetOrgName = activeOrg?.name || 'Suffah Digital Madrasa';

  // Form State
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<FeatureRequestCategory>('New Feature');
  const [problem, setProblem] = useState('');
  const [description, setDescription] = useState('');
  const [expectedSolution, setExpectedSolution] = useState('');
  const [priority, setPriority] = useState<FeatureRequestPriority>('normal');
  const [relevantScreen, setRelevantScreen] = useState('');

  // Screenshot Attachments
  const [localScreenshots, setLocalScreenshots] = useState<string[]>([]);
  const [uploadingScreenshots, setUploadingScreenshots] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const pickImage = async () => {
    if (localScreenshots.length >= 5) {
      Alert.alert('Limit Reached', 'You can attach up to 5 screenshots per request.');
      return;
    }

    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Permission Needed',
          'Please allow camera roll access to attach screenshots of the issue or feature idea.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.8,
        allowsEditing: false,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        // Enforce 10MB limit
        if (asset.fileSize && asset.fileSize > 10 * 1024 * 1024) {
          Alert.alert('Image Too Large', 'Please select an image smaller than 10MB.');
          return;
        }
        setLocalScreenshots((prev) => [...prev, asset.uri]);
      }
    } catch (err) {
      console.warn('[NewFeatureRequest] Image picker error:', err);
      Alert.alert('Error', 'Could not open image library.');
    }
  };

  const removeScreenshot = (index: number) => {
    setLocalScreenshots((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async () => {
    if (submitting) return;

    // Validate Required Fields
    if (!title.trim()) {
      Alert.alert('Title Required', 'Please enter a title for your suggestion.');
      return;
    }
    if (title.trim().length > 160) {
      Alert.alert('Title Too Long', 'Title must be 160 characters or fewer.');
      return;
    }
    if (!problem.trim()) {
      Alert.alert('Problem Statement Required', 'Please explain what problem or limitation you are facing.');
      return;
    }
    if (!description.trim()) {
      Alert.alert('Description Required', 'Please describe your idea or suggested improvement.');
      return;
    }
    if (!user?.uid) {
      Alert.alert('Authentication Required', 'Please sign in to submit a feature request.');
      return;
    }

    setSubmitting(true);
    setUploadProgress('Preparing submission...');

    try {
      // 1. Upload screenshots if any
      const uploadedUrls: string[] = [];
      if (localScreenshots.length > 0) {
        setUploadingScreenshots(true);
        const tempId = `draft_${Date.now()}`;
        for (let i = 0; i < localScreenshots.length; i++) {
          setUploadProgress(`Uploading screenshot ${i + 1} of ${localScreenshots.length}...`);
          const uri = localScreenshots[i];
          const url = await uploadFeatureScreenshot(
            uri,
            targetOrgId,
            user.uid,
            tempId,
            `shot_${i + 1}.jpg`
          );
          uploadedUrls.push(url);
        }
        setUploadingScreenshots(false);
      }

      setUploadProgress('Saving feature request to Madrasa system...');

      // Combine relevantScreen with description if provided
      const finalDescription = relevantScreen.trim()
        ? `[Relevant Screen: ${relevantScreen.trim()}]\n\n${description.trim()}`
        : description.trim();

      // 2. Create document in Firestore
      await createFeatureRequest({
        userId: user.uid,
        userEmail: user.email || profile?.email || '',
        userName: profile?.name || 'Student',
        organizationId: targetOrgId,
        organizationName: targetOrgName,
        title: title.trim(),
        category,
        problem: problem.trim(),
        description: finalDescription,
        expectedSolution: expectedSolution.trim() || undefined,
        screenshots: uploadedUrls,
        priority,
      });

      setSubmitting(false);
      Alert.alert(
        'JazakAllah Khair! / تجویز موصول ہوئی',
        `Your idea has been recorded for ${targetOrgName}. The academic and administration team will review it.`,
        [
          {
            text: 'View My Requests',
            onPress: () => router.replace('/feature-requests' as any),
          },
        ]
      );
    } catch (err: any) {
      setSubmitting(false);
      setUploadingScreenshots(false);
      console.warn('[NewFeatureRequest] Submission error:', err);
      Alert.alert(
        'Submission Failed',
        err?.message || 'Could not save your feature request. Please check your network and try again. Your input has been preserved.'
      );
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Top Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => goBackOrReplace(router, '/feature-requests' as any)}
          style={styles.backBtn}
          accessibilityLabel="Back"
          accessibilityRole="button"
        >
          <Ionicons name="arrow-back" size={22} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>Request a Feature</Text>
          <Text style={styles.headerSubtitle}>نئی تجویز یا بہتری کی درخواست</Text>
        </View>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Org Identification Badge */}
          <View style={styles.orgBadgeRow}>
            <Ionicons name="school" size={14} color="#005F46" />
            <Text style={styles.orgBadgeText}>
              Submitting for: <Text style={{ fontWeight: '700' }}>{targetOrgName}</Text>
            </Text>
          </View>

          {/* Feature Title (Required) */}
          <View style={styles.formGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>Feature Title / عنوان</Text>
              <Text style={styles.requiredAsterisk}>*</Text>
            </View>
            <TextInput
              style={styles.input}
              placeholder="e.g. Offline Quran Audio Cache, Urdu Quiz Search..."
              placeholderTextColor={COLORS.textTertiary}
              value={title}
              onChangeText={setTitle}
              maxLength={160}
            />
            <Text style={styles.charCount}>{title.length}/160</Text>
          </View>

          {/* Category Selection (Required) */}
          <View style={styles.formGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>Category / زمرہ</Text>
              <Text style={styles.requiredAsterisk}>*</Text>
            </View>
            <View style={styles.pillWrap}>
              {FEATURE_CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <TouchableOpacity
                    key={cat}
                    style={[styles.catPill, active && styles.catPillActive]}
                    onPress={() => setCategory(cat)}
                    accessibilityRole="button"
                    accessibilityLabel={`Select category ${cat}`}
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.catPillText, active && styles.catPillTextActive]}>
                      {cat}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Problem Statement (Required) */}
          <View style={styles.formGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>What Problem Are You Facing? / مسئلہ</Text>
              <Text style={styles.requiredAsterisk}>*</Text>
            </View>
            <Text style={styles.hintText}>
              Describe what is currently difficult, missing, or inconvenient.
            </Text>
            <TextInput
              style={[styles.input, styles.textArea, { minHeight: 80 }]}
              placeholder="e.g. When listening to Quran recitation in poor network areas, the audio cuts off..."
              placeholderTextColor={COLORS.textTertiary}
              value={problem}
              onChangeText={setProblem}
              multiline
              textAlignVertical="top"
              maxLength={2000}
            />
          </View>

          {/* Detailed Suggestion (Required) */}
          <View style={styles.formGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>Detailed Description / تجویز کی تفصیل</Text>
              <Text style={styles.requiredAsterisk}>*</Text>
            </View>
            <Text style={styles.hintText}>
              Explain how you would like this feature to work in Suffah.
            </Text>
            <TextInput
              style={[styles.input, styles.textArea, { minHeight: 110 }]}
              placeholder="e.g. Add a download button on each Surah so students can listen offline..."
              placeholderTextColor={COLORS.textTertiary}
              value={description}
              onChangeText={setDescription}
              multiline
              textAlignVertical="top"
              maxLength={4000}
            />
          </View>

          {/* Expected Solution (Optional) */}
          <View style={styles.formGroup}>
            <Text style={styles.label}>Proposed Solution (Optional)</Text>
            <Text style={styles.hintText}>
              Do you have a specific workflow or design idea in mind?
            </Text>
            <TextInput
              style={[styles.input, styles.textArea, { minHeight: 70 }]}
              placeholder="e.g. Similar to the library PDF reader, save MP3s in the app cache..."
              placeholderTextColor={COLORS.textTertiary}
              value={expectedSolution}
              onChangeText={setExpectedSolution}
              multiline
              textAlignVertical="top"
              maxLength={2000}
            />
          </View>

          {/* Priority (Optional) */}
          <View style={styles.formGroup}>
            <Text style={styles.label}>Suggested Priority / ترجیح</Text>
            <View style={styles.priorityRow}>
              {FEATURE_PRIORITIES.map((p) => {
                const active = priority === p;
                const colors: Record<FeatureRequestPriority, string> = {
                  low: '#6B7280',
                  normal: '#005F46',
                  high: '#D97706',
                  critical: '#DC2626',
                };
                return (
                  <TouchableOpacity
                    key={p}
                    style={[
                      styles.priorityBtn,
                      active && {
                        backgroundColor: colors[p],
                        borderColor: colors[p],
                      },
                    ]}
                    onPress={() => setPriority(p)}
                    accessibilityRole="button"
                    accessibilityLabel={`Select priority ${p}`}
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[
                        styles.priorityBtnText,
                        active && { color: '#FFFFFF', fontWeight: '800' },
                      ]}
                    >
                      {p.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Relevant Screen (Optional) */}
          <View style={styles.formGroup}>
            <Text style={styles.label}>Relevant App Screen (Optional)</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Quran Player, Live Classroom, Sabaq Diary, Quiz..."
              placeholderTextColor={COLORS.textTertiary}
              value={relevantScreen}
              onChangeText={setRelevantScreen}
              maxLength={100}
            />
          </View>

          {/* Screenshots Gallery (Optional, max 5) */}
          <View style={styles.formGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>Supporting Screenshots / تصاویر (Max 5)</Text>
            </View>
            <Text style={styles.hintText}>
              Attach screenshots showing the issue or a mockup sketch.
            </Text>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
              {localScreenshots.map((uri, idx) => (
                <View key={idx} style={styles.previewCard}>
                  <Image source={{ uri }} style={styles.previewImage} contentFit="cover" cachePolicy="memory-disk" accessibilityLabel="Selected attachment preview" />
                  <TouchableOpacity
                    style={styles.removeImgBtn}
                    onPress={() => removeScreenshot(idx)}
                    disabled={submitting}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove screenshot ${idx + 1}`}
                    accessibilityState={{ disabled: submitting }}
                  >
                    <Ionicons name="close" size={14} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              ))}

              {localScreenshots.length < 5 && (
                <TouchableOpacity
                  style={styles.addImgBtn}
                  onPress={pickImage}
                  disabled={submitting}
                  accessibilityRole="button"
                  accessibilityLabel="Add supporting screenshot image"
                  accessibilityState={{ disabled: submitting }}
                >
                  <Ionicons name="camera-outline" size={24} color="#005F46" />
                  <Text style={styles.addImgText}>Add Image</Text>
                </TouchableOpacity>
              )}
            </ScrollView>
          </View>

          {/* Upload Progress Indicator */}
          {submitting && (
            <View style={styles.progressBox}>
              <ActivityIndicator size="small" color="#005F46" style={{ marginRight: 8 }} />
              <Text style={styles.progressText}>{uploadProgress}</Text>
            </View>
          )}

          {/* Submit Button */}
          <TouchableOpacity
            style={[styles.submitButton, submitting && styles.submitButtonDisabled]}
            onPress={handleSubmit}
            disabled={submitting}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Submit feature request"
            accessibilityState={{ disabled: submitting, busy: submitting }}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="paper-plane" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
                <Text style={styles.submitButtonText}>Submit Feature Request / ارسال کریں</Text>
              </>
            )}
          </TouchableOpacity>

          <View style={{ height: 40 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  headerTitleWrap: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  headerSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontFamily: Platform.OS === 'ios' ? 'System' : 'sans-serif',
  },
  scrollContent: {
    padding: 16,
  },
  orgBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 6,
    marginBottom: 16,
  },
  orgBadgeText: {
    fontSize: 12,
    color: '#0369A1',
  },
  formGroup: {
    marginBottom: 16,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  requiredAsterisk: {
    fontSize: 13,
    fontWeight: '700',
    color: '#DC2626',
    marginLeft: 4,
  },
  hintText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  textArea: {
    lineHeight: 20,
  },
  charCount: {
    fontSize: 10,
    color: COLORS.textTertiary,
    textAlign: 'right',
    marginTop: 4,
  },
  pillWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  catPill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  catPillActive: {
    backgroundColor: '#005F46',
    borderColor: '#005F46',
  },
  catPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  catPillTextActive: {
    color: '#FFFFFF',
  },
  priorityRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  priorityBtn: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  priorityBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  previewCard: {
    width: 80,
    height: 80,
    borderRadius: 10,
    overflow: 'hidden',
    marginRight: 10,
    backgroundColor: '#F1F5F9',
    position: 'relative',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  removeImgBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  addImgBtn: {
    width: 80,
    height: 80,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#005F46',
    borderStyle: 'dashed',
    backgroundColor: '#F0FDF4',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  addImgText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#005F46',
    marginTop: 4,
  },
  progressBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    marginBottom: 16,
  },
  progressText: {
    fontSize: 12,
    color: '#005F46',
    fontWeight: '600',
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#005F46',
    borderRadius: 12,
    paddingVertical: 14,
    marginTop: 8,
    ...SHADOWS.md,
  },
  submitButtonDisabled: {
    opacity: 0.65,
  },
  submitButtonText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
