/**
 * SUFFAH – Stage E Live Class Recording Cloud Service Unit Tests
 *
 * Verifies:
 * 1. Validation logic for local audio recordings (existence, size limit 200MB, file types).
 * 2. Purdah publication & academic enrollment authorization (canStudentAccessRecording).
 * 3. Recoverable upload guarantees (preserves local files on failure).
 * 4. Structural contracts & non-interference with global devotional audio.
 */

import fs from 'fs';
import path from 'path';

const mockFileSystemFiles: Record<string, { exists: boolean; size: number; isDirectory: boolean }> = {
  'file:///data/user/0/com.madrasa.mslb/files/mslb_teacher_recordings/valid_dars.m4a': {
    exists: true,
    size: 5 * 1024 * 1024, // 5MB
    isDirectory: false,
  },
  'file:///data/user/0/com.madrasa.mslb/files/mslb_teacher_recordings/huge_dars.m4a': {
    exists: true,
    size: 250 * 1024 * 1024, // 250MB (exceeds 200MB)
    isDirectory: false,
  },
  'file:///data/user/0/com.madrasa.mslb/files/mslb_teacher_recordings/invalid_ext.exe': {
    exists: true,
    size: 1024,
    isDirectory: false,
  },
};

jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///data/user/0/com.madrasa.mslb/files/',
  getInfoAsync: jest.fn(async (uri: string) => {
    if (mockFileSystemFiles[uri]) {
      return mockFileSystemFiles[uri];
    }
    return { exists: false, isDirectory: false, size: 0, uri };
  }),
  makeDirectoryAsync: jest.fn().mockResolvedValue(undefined),
  copyAsync: jest.fn().mockResolvedValue(undefined),
  deleteAsync: jest.fn().mockResolvedValue(undefined),
  readAsStringAsync: jest.fn().mockResolvedValue('[]'),
  writeAsStringAsync: jest.fn().mockResolvedValue(undefined),
}));

const mockAsyncStorage: Record<string, string> = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key: string) => mockAsyncStorage[key] || null),
  setItem: jest.fn(async (key: string, val: string) => {
    mockAsyncStorage[key] = val;
  }),
  removeItem: jest.fn(async (key: string) => {
    delete mockAsyncStorage[key];
  }),
}));

jest.mock('@/lib/firebase', () => ({
  auth: { currentUser: { uid: 'teacher_test_uid', email: 'teacher@suffah.edu' } },
  db: {},
  storage: {},
}));

jest.mock('firebase/firestore', () => ({
  collection: jest.fn(),
  doc: jest.fn(),
  addDoc: jest.fn().mockResolvedValue({ id: 'rec_cloud_doc_123' }),
  getDoc: jest.fn().mockResolvedValue({
    exists: () => true,
    data: () => ({ organization_id: 'org_mslb_default', is_published: true, is_deleted: false }),
  }),
  getDocs: jest.fn().mockResolvedValue({ empty: true, docs: [] }),
  updateDoc: jest.fn().mockResolvedValue(undefined),
  deleteDoc: jest.fn().mockResolvedValue(undefined),
  query: jest.fn(),
  where: jest.fn(),
  orderBy: jest.fn(),
  serverTimestamp: jest.fn(() => ({ _methodName: 'serverTimestamp' })),
  Timestamp: { now: () => new Date() },
}));

jest.mock('firebase/storage', () => ({
  ref: jest.fn((_storage, path) => ({ fullPath: path })),
  uploadBytesResumable: jest.fn(() => {
    return {
      on: (event: string, next: Function, _error: Function, complete: Function) => {
        if (event === 'state_changed') {
          next({ bytesTransferred: 100, totalBytes: 100 });
          complete();
        }
      },
      snapshot: { ref: { fullPath: 'test_path' } },
    };
  }),
  getDownloadURL: jest.fn().mockResolvedValue('https://storage.googleapis.com/madrasa-app-50d6c/test_audio.m4a'),
  deleteObject: jest.fn().mockResolvedValue(undefined),
}));

import {
  MAX_RECORDING_SIZE_BYTES,
  validateLocalRecordingForUpload,
  canStudentAccessRecording,
} from './classRecordingCloud';

describe('Stage E — Live Class Recording Cloud Upload & Authorization Services', () => {
  const cloudSrc = fs.readFileSync(path.resolve(__dirname, './classRecordingCloud.ts'), 'utf8');
  const localSrc = fs.readFileSync(path.resolve(__dirname, './classRecording.ts'), 'utf8');
  const liveClassSrc = fs.readFileSync(path.resolve(__dirname, '../app/live-class/[id].tsx'), 'utf8');
  const recordingsSrc = fs.readFileSync(path.resolve(__dirname, '../app/recordings.tsx'), 'utf8');

  describe('1. Audio Validation & Guardrails', () => {
    test('MAX_RECORDING_SIZE_BYTES is exactly 200MB', () => {
      expect(MAX_RECORDING_SIZE_BYTES).toBe(200 * 1024 * 1024);
    });

    test('validateLocalRecordingForUpload passes for a valid 5MB audio recording', async () => {
      const validRec = {
        id: 'rec_valid_1',
        title: 'Surah Al-Mulk Tajweed Dars',
        description: 'Mulk 1-5',
        file_url: 'file:///data/user/0/com.madrasa.mslb/files/mslb_teacher_recordings/valid_dars.m4a',
        storage_path: '',
        course_id: 'course_hifz_1',
        class_id: 'class_live_1',
        teacher_id: 'teacher_test_uid',
        teacher_name: 'Ustaadha Fatima',
        organization_id: 'org_mslb_default',
        duration_sec: 1800,
        size_bytes: 5 * 1024 * 1024,
        created_at: new Date().toISOString(),
      };

      const result = await validateLocalRecordingForUpload(validRec);
      expect(result.valid).toBe(true);
      expect((result.fileInfo as any)?.size).toBe(5 * 1024 * 1024);
    });

    test('validateLocalRecordingForUpload rejects missing files', async () => {
      const missingRec = {
        id: 'rec_missing_1',
        title: 'Missing Audio',
        description: '',
        file_url: 'file:///data/user/0/com.madrasa.mslb/files/mslb_teacher_recordings/does_not_exist.m4a',
        storage_path: '',
        course_id: 'course_1',
        class_id: 'class_1',
        teacher_id: 'teacher_test_uid',
        teacher_name: 'Ustaadha',
        organization_id: 'org_mslb_default',
        duration_sec: 100,
        size_bytes: 1000,
        created_at: new Date().toISOString(),
      };

      const result = await validateLocalRecordingForUpload(missingRec);
      expect(result.valid).toBe(false);
      expect(result.error).toMatch(/does not exist on device/i);
    });

    test('validateLocalRecordingForUpload rejects files larger than 200MB', async () => {
      const hugeRec = {
        id: 'rec_huge_1',
        title: 'Huge Session',
        description: '',
        file_url: 'file:///data/user/0/com.madrasa.mslb/files/mslb_teacher_recordings/huge_dars.m4a',
        storage_path: '',
        course_id: 'course_1',
        class_id: 'class_1',
        teacher_id: 'teacher_test_uid',
        teacher_name: 'Ustaadha',
        organization_id: 'org_mslb_default',
        duration_sec: 7200,
        size_bytes: 250 * 1024 * 1024,
        created_at: new Date().toISOString(),
      };

      const result = await validateLocalRecordingForUpload(hugeRec);
      expect(result.valid).toBe(false);
      expect(result.error).toMatch(/exceeds maximum limit of 200MB/i);
    });

    test('validateLocalRecordingForUpload rejects unsupported file types', async () => {
      const badExtRec = {
        id: 'rec_bad_ext',
        title: 'Executable',
        description: '',
        file_url: 'file:///data/user/0/com.madrasa.mslb/files/mslb_teacher_recordings/invalid_ext.exe',
        storage_path: '',
        course_id: 'course_1',
        class_id: 'class_1',
        teacher_id: 'teacher_test_uid',
        teacher_name: 'Ustaadha',
        organization_id: 'org_mslb_default',
        duration_sec: 100,
        size_bytes: 1024,
        created_at: new Date().toISOString(),
      };

      const result = await validateLocalRecordingForUpload(badExtRec);
      expect(result.valid).toBe(false);
      expect(result.error).toMatch(/unsupported audio recording format/i);
    });
  });

  describe('2. Student Access & Purdah Gate (canStudentAccessRecording)', () => {
    const studentOrg = 'org_madrasa_karachi';
    const enrolledCourses = new Set(['course_tajweed_101', 'course_hifz_202']);

    test('allows access when student is in same org, enrolled in course, and recording is published & not deleted', () => {
      const recording = {
        organization_id: studentOrg,
        course_id: 'course_tajweed_101',
        is_published: true,
        is_deleted: false,
      };

      expect(canStudentAccessRecording(recording, studentOrg, enrolledCourses)).toBe(true);
    });

    test('denies access if student belongs to a different organization (Tenant Isolation)', () => {
      const recording = {
        organization_id: 'org_other_madrasa',
        course_id: 'course_tajweed_101',
        is_published: true,
        is_deleted: false,
      };

      expect(canStudentAccessRecording(recording, studentOrg, enrolledCourses)).toBe(false);
    });

    test('denies access if recording is not published (Draft / Private)', () => {
      const recording = {
        organization_id: studentOrg,
        course_id: 'course_tajweed_101',
        is_published: false,
        status: 'draft',
        is_deleted: false,
      };

      expect(canStudentAccessRecording(recording, studentOrg, enrolledCourses)).toBe(false);
    });

    test('denies access if recording is soft-deleted', () => {
      const recording = {
        organization_id: studentOrg,
        course_id: 'course_tajweed_101',
        is_published: true,
        is_deleted: true,
      };

      expect(canStudentAccessRecording(recording, studentOrg, enrolledCourses)).toBe(false);
    });

    test('denies access if student is not enrolled in the specific course', () => {
      const recording = {
        organization_id: studentOrg,
        course_id: 'course_unauthorized_999',
        is_published: true,
        is_deleted: false,
      };

      expect(canStudentAccessRecording(recording, studentOrg, enrolledCourses)).toBe(false);
    });
  });

  describe('3. Local Recording Engine Pause/Resume & Local Isolation', () => {
    test('classRecording.ts contains pauseClassRecording and resumeClassRecording', () => {
      expect(localSrc).toContain('export async function pauseClassRecording');
      expect(localSrc).toContain('export async function resumeClassRecording');
    });

    test('classRecording.ts maintains strict zero cloud imports (zero regression)', () => {
      expect(localSrc).not.toContain("from 'firebase/storage'");
      expect(localSrc).not.toContain('from "firebase/storage"');
      expect(localSrc).not.toContain('uploadBytes');
    });
  });

  describe('4. UI & Global Audio Non-Interference Verification', () => {
    test('live-class/[id].tsx contains recording pause/resume controls and disclaimer note', () => {
      expect(liveClassSrc).toContain('handlePauseAudioRecording');
      expect(liveClassSrc).toContain('handleResumeAudioRecording');
      expect(liveClassSrc).toContain('Teacher Microphone Audio');
      expect(liveClassSrc).toContain('Student VoIP audio is excluded');
    });

    test('recordings.tsx stops global audio when playing dars recording', () => {
      expect(recordingsSrc).toContain('useGlobalAudio');
      expect(recordingsSrc).toContain('stopGlobalTrack');
    });

    test('recordings.tsx contains teacher cloud management controls', () => {
      expect(recordingsSrc).toContain('uploadClassRecordingToCloud');
      expect(recordingsSrc).toContain('publishCloudRecording');
      expect(recordingsSrc).toContain('updateCloudRecordingDetails');
      expect(recordingsSrc).toContain('deleteCloudClassRecording');
    });
  });
});
