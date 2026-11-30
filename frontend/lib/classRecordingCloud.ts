/**
 * SUFFAH – Live Class Recording Cloud Storage & Publishing Service (Stage E)
 *
 * Implements secure Firebase Storage upload, resumable progress tracking,
 * tenant & course scoped partitioning, recoverable failure handling (local preservation),
 * and Firestore metadata publication for student access.
 */

import {
  collection,
  doc,
  addDoc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import {
  ref as storageRef,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
} from 'firebase/storage';
import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { auth, db, storage } from '@/lib/firebase';
import { DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import { type SavedRecording } from '@/lib/classRecording';

export type RecordingStatus =
  | 'ready'
  | 'recording'
  | 'paused'
  | 'processing'
  | 'uploading'
  | 'upload_failed'
  | 'uploaded'
  | 'published'
  | 'archived';

export type RecordingVisibility = 'private' | 'enrolled_students';

export interface CloudRecordingMetadata {
  id: string;
  recordingId?: string;
  organization_id: string;
  organizationId?: string;
  course_id: string;
  courseId?: string;
  class_id: string;
  classId?: string;
  lesson_id?: string;
  lessonId?: string;

  title: string;
  description?: string;
  notes_text?: string;

  teacher_id: string;
  teacherId?: string;
  teacher_name?: string;
  teacherName?: string;

  storage_path: string;
  storagePath?: string;
  file_url: string;
  file_name: string;
  fileName?: string;
  file_size: number;
  fileSize?: number;
  mime_type: string;
  mimeType?: string;
  duration_sec: number;
  durationSeconds?: number;

  recording_status: RecordingStatus;
  visibility: RecordingVisibility;

  is_published: boolean;
  is_deleted: boolean;

  created_at: any;
  uploaded_at?: any;
  published_at?: any;
  updated_at?: any;
}

export const MAX_RECORDING_SIZE_BYTES = 200 * 1024 * 1024; // 200 MB limit
const ALLOWED_MIME_TYPES = [
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/mpeg',
  'audio/webm',
];

/**
 * Validates that local recording file exists and meets security & size constraints.
 */
export async function validateLocalRecordingForUpload(
  recording: SavedRecording
): Promise<{ valid: boolean; error?: string; fileInfo?: FileSystem.FileInfo }> {
  const uri = recording.file_uri || recording.file_url;
  if (!uri) {
    return { valid: false, error: 'Local recording URI is missing.' };
  }

  try {
    const fileInfo = await FileSystem.getInfoAsync(uri);
    if (!fileInfo.exists) {
      return { valid: false, error: 'Local recording file does not exist on device.' };
    }
    const size = fileInfo.size ?? 0;
    if (size === 0) {
      return { valid: false, error: 'Local recording file is empty (0 bytes).' };
    }
    if (size > MAX_RECORDING_SIZE_BYTES) {
      return {
        valid: false,
        error: `Recording size (${(size / (1024 * 1024)).toFixed(1)}MB) exceeds maximum limit of 200MB.`,
      };
    }
    const ext = uri.split('.').pop()?.toLowerCase();
    const ALLOWED_EXTS = ['m4a', 'mp4', 'aac', 'mp3', 'wav', 'webm', 'ogg'];
    if (!ext || !ALLOWED_EXTS.includes(ext)) {
      return { valid: false, error: 'Unsupported audio recording format.' };
    }
    return { valid: true, fileInfo };
  } catch (err: any) {
    return { valid: false, error: err?.message || 'Failed to inspect local audio file.' };
  }
}

/**
 * Uploads a local recording file to Firebase Storage with progress tracking.
 * If upload fails, the local file is strictly PRESERVED and an error is thrown.
 */
export async function uploadClassRecordingToCloud(
  localRecording: SavedRecording,
  options?: {
    publishImmediately?: boolean;
    onProgress?: (percentage: number) => void;
  }
): Promise<CloudRecordingMetadata> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Authentication required to upload class recording.');
  }

  // 1. Validate local file existence and bounds
  const validation = await validateLocalRecordingForUpload(localRecording);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid recording file.');
  }

  const orgId = localRecording.organization_id || DEFAULT_ORGANIZATION_ID;
  const courseId = localRecording.course_id;
  const classId = localRecording.class_id;

  if (!courseId) {
    throw new Error('Course ID is required for cloud recording upload.');
  }
  if (!classId) {
    throw new Error('Class ID is required for cloud recording upload.');
  }

  // 2. Prepare file blob
  const localUri = localRecording.file_uri || localRecording.file_url;
  let blob: Blob;
  try {
    const response = await fetch(localUri);
    blob = await response.blob();
  } catch (fetchErr: any) {
    throw new Error(`Failed to read local audio stream: ${fetchErr?.message || fetchErr}`);
  }

  // 3. Storage path: organizations/{orgId}/courses/{courseId}/recordings/{classId}/{fileName}
  const cleanEntropy = Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  const fileName = `rec_${cleanEntropy}.m4a`;
  const storagePath = `organizations/${orgId}/courses/${courseId}/recordings/${classId}/${fileName}`;
  const sRef = storageRef(storage, storagePath);

  // 4. Resumable Upload
  const metadata = {
    contentType: 'audio/m4a',
    customMetadata: {
      organizationId: orgId,
      courseId,
      classId,
      teacherId: currentUser.uid,
      teacherName: localRecording.teacher_name || 'Teacher',
      uploadedAt: new Date().toISOString(),
    },
  };

  const uploadTask = uploadBytesResumable(sRef, blob, metadata);

  await new Promise<void>((resolve, reject) => {
    uploadTask.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0 && options?.onProgress) {
          const progress = Math.round(
            (snapshot.bytesTransferred / snapshot.totalBytes) * 100
          );
          options.onProgress(progress);
        }
      },
      (error) => {
        console.error('[classRecordingCloud] Upload failed:', error);
        // PRESERVE local recording on failure
        reject(
          new Error(
            `Cloud upload failed: ${error.message}. Your local recording has been preserved on device.`
          )
        );
      },
      () => {
        resolve();
      }
    );
  });

  // 5. Retrieve Download URL
  let downloadUrl: string;
  try {
    downloadUrl = await getDownloadURL(sRef);
  } catch (urlErr: any) {
    throw new Error(`Failed to obtain download URL for uploaded audio: ${urlErr.message}`);
  }

  const isPublished = Boolean(options?.publishImmediately);

  // 6. Check for existing metadata to prevent duplicate document entries
  const recordingsCol = collection(db, 'recordings');
  const existingQuery = query(
    recordingsCol,
    where('class_id', '==', classId),
    where('teacher_id', '==', currentUser.uid)
  );
  const existingSnap = await getDocs(existingQuery);

  let docId: string;
  const now = serverTimestamp();

  const payload: any = {
    title: localRecording.title || 'Live Class Session Recording',
    description: localRecording.description || `Class recording by ${localRecording.teacher_name}`,
    file_url: downloadUrl,
    storage_path: storagePath,
    file_name: fileName,
    file_size: blob.size,
    mime_type: 'audio/m4a',
    course_id: courseId,
    class_id: classId,
    teacher_id: currentUser.uid,
    teacher_name: localRecording.teacher_name || 'Teacher',
    organization_id: orgId,
    duration: localRecording.duration_sec || 0,
    duration_sec: localRecording.duration_sec || 0,
    status: isPublished ? 'published' : 'uploaded',
    recording_status: isPublished ? 'published' : 'uploaded',
    visibility: isPublished ? 'enrolled_students' : 'private',
    is_published: isPublished,
    is_deleted: false,
    updated_at: now,
  };

  if (!existingSnap.empty) {
    // Update existing document
    const targetDoc = existingSnap.docs[0];
    docId = targetDoc.id;
    await updateDoc(doc(db, 'recordings', docId), {
      ...payload,
      uploaded_at: now,
      ...(isPublished ? { published_at: now } : {}),
    });
  } else {
    // Create new document
    const newDoc = await addDoc(recordingsCol, {
      ...payload,
      created_at: now,
      uploaded_at: now,
      ...(isPublished ? { published_at: now } : {}),
    });
    docId = newDoc.id;
  }

  // 7. Update local recording catalog to note cloud synchronization
  await markLocalRecordingSynced(localRecording.id, docId, downloadUrl);

  return {
    id: docId,
    organization_id: orgId,
    course_id: courseId,
    class_id: classId,
    title: payload.title,
    description: payload.description,
    teacher_id: currentUser.uid,
    teacher_name: payload.teacher_name,
    storage_path: storagePath,
    file_url: downloadUrl,
    file_name: fileName,
    file_size: blob.size,
    mime_type: 'audio/m4a',
    duration_sec: payload.duration_sec,
    recording_status: payload.recording_status,
    visibility: payload.visibility,
    is_published: isPublished,
    is_deleted: false,
    created_at: new Date(),
    uploaded_at: new Date(),
    published_at: isPublished ? new Date() : undefined,
  };
}

/**
 * Updates a local recording's cloud synchronization flag
 */
async function markLocalRecordingSynced(
  localId: string,
  cloudDocId: string,
  cloudUrl: string
): Promise<void> {
  const teacherUid = auth.currentUser?.uid || 'default';
  const storageKey = `@mslb_teacher_recordings_v1_${teacherUid}`;
  try {
    const raw = await AsyncStorage.getItem(storageKey);
    if (!raw) return;
    const records: SavedRecording[] = JSON.parse(raw);
    const updated = records.map((r) => {
      if (r.id === localId) {
        return {
          ...r,
          cloud_id: cloudDocId,
          cloud_synced: true,
          cloud_url: cloudUrl,
        };
      }
      return r;
    });
    await AsyncStorage.setItem(storageKey, JSON.stringify(updated));
  } catch (err) {
    console.warn('[classRecordingCloud] Could not mark local recording synced:', err);
  }
}

/**
 * Publishes or unpublishes a cloud recording for enrolled students.
 */
export async function publishCloudRecording(
  recordingId: string,
  isPublished: boolean
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Authentication required to modify recording publication.');
  }

  const recRef = doc(db, 'recordings', recordingId);
  const snap = await getDoc(recRef);
  if (!snap.exists()) {
    throw new Error('Recording document not found.');
  }

  const now = serverTimestamp();
  await updateDoc(recRef, {
    is_published: isPublished,
    status: isPublished ? 'published' : 'uploaded',
    recording_status: isPublished ? 'published' : 'uploaded',
    visibility: isPublished ? 'enrolled_students' : 'private',
    published_at: isPublished ? now : null,
    updated_at: now,
  });
}

/**
 * Updates metadata fields (title, description, notes) of a cloud recording.
 */
export async function updateCloudRecordingDetails(
  recordingId: string,
  data: { title?: string; description?: string; notes_text?: string }
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Authentication required.');
  }

  const recRef = doc(db, 'recordings', recordingId);
  const payload: any = {
    updated_at: serverTimestamp(),
  };

  if (data.title !== undefined) {
    payload.title = data.title.trim().slice(0, 200);
  }
  if (data.description !== undefined) {
    payload.description = data.description.trim().slice(0, 4000);
  }
  if (data.notes_text !== undefined) {
    payload.notes_text = data.notes_text.trim().slice(0, 10000);
  }

  await updateDoc(recRef, payload);
}

/**
 * Deletes a recording document from Firestore and its file from Storage safely.
 */
export async function deleteCloudClassRecording(
  recordingId: string,
  storagePath?: string
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Authentication required.');
  }

  // 1. Delete Firestore metadata document
  await deleteDoc(doc(db, 'recordings', recordingId));

  // 2. Delete file from Storage if path is provided
  if (storagePath) {
    try {
      const sRef = storageRef(storage, storagePath);
      await deleteObject(sRef);
    } catch (storageErr) {
      console.warn('[classRecordingCloud] Storage deletion non-fatal warning:', storageErr);
    }
  }
}

/**
 * Retries a previously failed upload for a local recording.
 */
export async function retryCloudRecordingUpload(
  localRecording: SavedRecording,
  onProgress?: (pct: number) => void
): Promise<CloudRecordingMetadata> {
  return uploadClassRecordingToCloud(localRecording, {
    publishImmediately: false,
    onProgress,
  });
}

/**
 * Verifies if a student is authorized to access a given recording.
 */
export function canStudentAccessRecording(
  recording: {
    organization_id?: string;
    course_id?: string;
    is_published?: boolean;
    status?: string;
    is_deleted?: boolean;
  },
  studentOrgId: string,
  enrolledCourseIds: Set<string>
): boolean {
  // Tenant check
  const recOrg = recording.organization_id || DEFAULT_ORGANIZATION_ID;
  if (recOrg !== studentOrgId) return false;

  // Deletion check
  if (recording.is_deleted) return false;

  // Publication check
  const isPublished = recording.is_published === true || recording.status === 'published';
  if (!isPublished) return false;

  // Enrollment check
  const courseId = recording.course_id || '';
  if (!courseId || !enrolledCourseIds.has(courseId)) return false;

  return true;
}
