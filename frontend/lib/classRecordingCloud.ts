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
import { httpsCallable } from 'firebase/functions';
import * as FirebaseConfig from '@/lib/firebase';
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

  const isPublished = Boolean(options?.publishImmediately);
  let downloadUrl = '';
  if (isPublished) {
    try {
      downloadUrl = await getDownloadURL(sRef);
    } catch (urlErr: any) {
      throw new Error(`Failed to obtain download URL for uploaded audio: ${urlErr.message}`);
    }
  }

  // 6. Check if THIS specific local take was already uploaded (allow multiple takes per classId without overwriting Part 1)
  const recordingsCol = collection(db, 'recordings');
  const existingDocId = (localRecording as any).cloud_id as string | undefined;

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

  try {
    if (existingDocId) {
      await updateDoc(doc(db, 'recordings', existingDocId), {
        ...payload,
        uploaded_at: now,
        ...(isPublished ? { published_at: now } : {}),
      });
      docId = existingDocId;
    } else {
      const newDoc = await addDoc(recordingsCol, {
        ...payload,
        created_at: now,
        uploaded_at: now,
        ...(isPublished ? { published_at: now } : {}),
      });
      docId = newDoc.id;
    }
  } catch (fsErr: any) {
    // Rollback uploaded Storage blob if Firestore metadata creation fails so blobs never orphan
    await deleteObject(sRef).catch(() => {});
    throw fsErr;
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
 * Resolves a short-lived authenticated playback URL from Cloud Functions so
 * revoked/unpublished recordings cannot be played with stale URLs.
 */
export async function resolveAuthenticatedRecordingPlaybackUrl(
  recordingId: string,
  fallbackUrl?: string
): Promise<string> {
  const functionsInstance = (FirebaseConfig as any).functions;
  if (functionsInstance && recordingId && !recordingId.startsWith('rec_local_')) {
    try {
      const fn = httpsCallable(functionsInstance, 'getRecordingPlaybackUrl');
      const res = await fn({ recordingId });
      const url = (res?.data as any)?.url;
      if (typeof url === 'string' && url.trim()) {
        return url.trim();
      }
    } catch (err: any) {
      if (err?.code === 'functions/permission-denied' || err?.code === 'functions/not-found') {
        throw err;
      }
      console.warn('[classRecordingCloud] Signed playback URL lookup fell back:', err?.message);
    }
  }
  if (fallbackUrl && fallbackUrl.trim()) {
    return fallbackUrl.trim();
  }
  throw new Error('Playback URL is unavailable. Please ensure this recording is published.');
}

/**
 * Publishes or unpublishes a cloud recording for enrolled students.
 * Rotates/revokes Storage download tokens on unpublish via Cloud Function when available.
 */
export async function publishCloudRecording(
  recordingId: string,
  isPublished: boolean
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Authentication required to modify recording publication.');
  }

  const functionsInstance = (FirebaseConfig as any).functions;
  if (functionsInstance) {
    try {
      const fn = httpsCallable(functionsInstance, 'setRecordingPublishState');
      await fn({ recordingId, isPublished });
      return;
    } catch (fnErr: any) {
      if (fnErr?.code === 'functions/permission-denied' || fnErr?.code === 'functions/not-found') {
        throw fnErr;
      }
      console.warn('[classRecordingCloud] Cloud publish fallback:', fnErr?.message);
    }
  }

  const recRef = doc(db, 'recordings', recordingId);
  const snap = await getDoc(recRef);
  if (!snap.exists()) {
    throw new Error('Recording document not found.');
  }

  const now = serverTimestamp();
  const data = snap.data() as any;
  let nextUrl = data?.file_url || '';
  if (isPublished && !nextUrl && data?.storage_path) {
    nextUrl = await getDownloadURL(storageRef(storage, data.storage_path)).catch(() => '');
  } else if (!isPublished) {
    nextUrl = '';
  }

  await updateDoc(recRef, {
    is_published: isPublished,
    status: isPublished ? 'published' : 'uploaded',
    recording_status: isPublished ? 'published' : 'uploaded',
    visibility: isPublished ? 'enrolled_students' : 'private',
    published_at: isPublished ? now : null,
    file_url: nextUrl,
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
 * Deletes a recording document and its Cloud Storage object atomically (Storage first,
 * or via Cloud Function deleteRecordingSecurely so blobs are never orphaned).
 */
export async function deleteCloudClassRecording(
  recordingId: string,
  storagePath?: string
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Authentication required.');
  }

  const functionsInstance = (FirebaseConfig as any).functions;
  if (functionsInstance) {
    try {
      const fn = httpsCallable(functionsInstance, 'deleteRecordingSecurely');
      await fn({ recordingId });
      return;
    } catch (fnErr: any) {
      if (fnErr?.code === 'functions/permission-denied') {
        throw fnErr;
      }
      if (fnErr?.code === 'functions/not-found') {
        return;
      }
      console.warn('[classRecordingCloud] Cloud delete fallback:', fnErr?.message);
    }
  }

  // Look up storage_path from Firestore doc if caller omitted it
  let resolvedPath = storagePath;
  if (!resolvedPath) {
    const snap = await getDoc(doc(db, 'recordings', recordingId)).catch(() => null);
    if (snap?.exists()) {
      resolvedPath = (snap.data() as any)?.storage_path;
    }
  }

  // 1. Delete Cloud Storage object FIRST so it is never orphaned if deletion fails
  if (resolvedPath && !resolvedPath.startsWith('file://')) {
    try {
      const sRef = storageRef(storage, resolvedPath);
      await deleteObject(sRef);
    } catch (storageErr: any) {
      if (storageErr?.code !== 'storage/object-not-found') {
        throw new Error(`Could not delete audio file from Storage: ${storageErr?.message || storageErr}`);
      }
    }
  }

  // 2. Delete Firestore metadata document after Storage succeeds
  await deleteDoc(doc(db, 'recordings', recordingId));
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
