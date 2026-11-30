import {
  isTeacherAssignedToClass,
  joinClassAsParticipant,
  leaveClassAsParticipant,
  moderateParticipantMute,
  removeParticipantFromClass,
  broadcastClassAnnouncement,
  type LiveParticipant,
} from './liveClassParticipants';

// Mock Firebase dependencies
jest.mock('@/lib/firebase', () => ({
  auth: {
    currentUser: { uid: 'teacher_123', email: 'teacher@suffah.edu' },
  },
  db: {},
}));

const mockSetDoc = jest.fn().mockResolvedValue(undefined);
const mockGetDoc = jest.fn().mockResolvedValue({ exists: () => false, data: () => null });
const mockUpdateDoc = jest.fn().mockResolvedValue(undefined);
const mockDeleteDoc = jest.fn().mockResolvedValue(undefined);
const mockAddDoc = jest.fn().mockResolvedValue({ id: 'evt_123' });

jest.mock('firebase/firestore', () => ({
  collection: jest.fn((...args) => ({ type: 'collection', path: args.join('/') })),
  doc: jest.fn((...args) => ({ type: 'doc', path: args.join('/') })),
  getDoc: (...args: any[]) => mockGetDoc(...args),
  getDocs: jest.fn().mockResolvedValue({ forEach: jest.fn() }),
  setDoc: (...args: any[]) => mockSetDoc(...args),
  updateDoc: (...args: any[]) => mockUpdateDoc(...args),
  deleteDoc: (...args: any[]) => mockDeleteDoc(...args),
  addDoc: (...args: any[]) => mockAddDoc(...args),
  onSnapshot: jest.fn(),
  query: jest.fn(),
  where: jest.fn(),
  serverTimestamp: jest.fn(() => ({ _methodName: 'serverTimestamp' })),
}));

describe('Stage F: Classroom Control Center, Purdah Protection & Operations', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('1. Teacher Permission Boundary Enforcement (isTeacherAssignedToClass)', () => {
    const sampleClass = {
      teacher_id: 'ustaadha_fatima',
      course_id: 'tajweed_level_1',
    };

    it('grants full moderation authority to platform admin and super_admin', () => {
      const adminProfile: any = { role: 'admin', name: 'Admin User' };
      const superAdminProfile: any = { role: 'super_admin', name: 'Super Admin' };

      expect(isTeacherAssignedToClass(sampleClass, 'admin_99', adminProfile)).toBe(true);
      expect(isTeacherAssignedToClass(sampleClass, 'super_99', superAdminProfile)).toBe(true);
    });

    it('grants moderation authority to teacher directly assigned to the class', () => {
      const teacherProfile: any = { role: 'teacher', name: 'Ustaadha Fatima' };
      expect(isTeacherAssignedToClass(sampleClass, 'ustaadha_fatima', teacherProfile)).toBe(true);
    });

    it('grants moderation authority to assistant_teacher directly assigned to the class', () => {
      const assistantProfile: any = { role: 'assistant_teacher', name: 'Assistant Ayesha' };
      expect(isTeacherAssignedToClass(sampleClass, 'ustaadha_fatima', assistantProfile)).toBe(true);
    });

    it('grants moderation authority to teacher assigned to the course', () => {
      const courseTeacherProfile: any = {
        role: 'teacher',
        name: 'Ustaadha Zaynab',
        assigned_courses: ['tajweed_level_1', 'fiqh_101'],
      };
      // Teacher uid does not match class teacher_id, but assigned_courses includes tajweed_level_1
      expect(isTeacherAssignedToClass(sampleClass, 'ustaadha_zaynab', courseTeacherProfile)).toBe(true);
    });

    it('strictly denies moderation authority to a teacher from another course/class', () => {
      const otherTeacherProfile: any = {
        role: 'teacher',
        name: 'Ustaadha Khadija',
        assigned_courses: ['arabic_grammar_2'],
      };
      // Different teacher_id and different course
      expect(isTeacherAssignedToClass(sampleClass, 'ustaadha_khadija', otherTeacherProfile)).toBe(false);
    });

    it('strictly denies moderation authority to enrolled students', () => {
      const studentProfile: any = { role: 'student', name: 'Taliba Maryam' };
      expect(isTeacherAssignedToClass(sampleClass, 'student_123', studentProfile)).toBe(false);
    });

    it('handles missing or null arguments safely', () => {
      expect(isTeacherAssignedToClass(sampleClass, undefined, null)).toBe(false);
      expect(isTeacherAssignedToClass(sampleClass, 'user_1', undefined as any)).toBe(false);
      expect(isTeacherAssignedToClass({} as any, 'user_1', { role: 'student' } as any)).toBe(false);
    });
  });

  describe('2. Active Participant Roster Management', () => {
    it('registers current user in participant roster on join', async () => {
      const profile: any = { name: 'Taliba Hafsa', role: 'student' };
      await joinClassAsParticipant('class_abc', profile, 123456);

      expect(mockSetDoc).toHaveBeenCalledTimes(1);
      const callArgs = mockSetDoc.mock.calls[0];
      const payload = callArgs[1];

      expect(payload.user_id).toBe('teacher_123');
      expect(payload.agora_uid).toBe(123456);
      expect(payload.name).toBe('Taliba Hafsa');
      expect(payload.role).toBe('student');
      expect(payload.joined).toBe(true);
      expect(payload.force_muted).toBe(false);
    });

    it('cleans up participant document on class exit', async () => {
      await leaveClassAsParticipant('class_abc', 'teacher_123');
      expect(mockDeleteDoc).toHaveBeenCalledTimes(1);
    });

    it('falls back to marking joined: false if deleteDoc fails', async () => {
      mockDeleteDoc.mockRejectedValueOnce(new Error('Permission denied'));
      await leaveClassAsParticipant('class_abc', 'teacher_123');

      expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
      const updateArgs = mockUpdateDoc.mock.calls[0][1];
      expect(updateArgs.joined).toBe(false);
      expect(updateArgs.audio_enabled).toBe(false);
    });
  });

  describe('3. Teacher Moderation Controls & Audit Logging', () => {
    it('force mutes participant and writes an immutable audit event', async () => {
      await moderateParticipantMute(
        'class_abc',
        'student_target_1',
        654321,
        'Student One',
        'student',
        true, // forceMute
        'teacher_123'
      );

      // Verify participant record updated
      expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
      const updateArgs = mockUpdateDoc.mock.calls[0][1];
      expect(updateArgs.force_muted).toBe(true);
      expect(updateArgs.audio_enabled).toBe(false);

      // Verify audit event logged
      expect(mockAddDoc).toHaveBeenCalledTimes(1);
      const eventArgs = mockAddDoc.mock.calls[0][1];
      expect(eventArgs.type).toBe('mute');
      expect(eventArgs.target_user).toBe('student_target_1');
      expect(eventArgs.moderated_by).toBe('teacher_123');
      expect(eventArgs.success).toBe(true);
    });

    it('unmutes participant and logs unmuted audit event', async () => {
      await moderateParticipantMute(
        'class_abc',
        'student_target_1',
        654321,
        'Student One',
        'student',
        false, // unmute
        'teacher_123'
      );

      const updateArgs = mockUpdateDoc.mock.calls[0][1];
      expect(updateArgs.force_muted).toBe(false);
      expect(updateArgs.audio_enabled).toBe(true);

      const eventArgs = mockAddDoc.mock.calls[0][1];
      expect(eventArgs.reason).toContain('Unmuted');
    });

    it('kicks/removes participant from class and logs removal event', async () => {
      await removeParticipantFromClass(
        'class_abc',
        'disruptive_student',
        888888,
        'Disruptive Student',
        'student',
        'teacher_123',
        'Disrupting Quran recitation'
      );

      // Verify participant updated to joined: false and moderation.removed: true
      expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
      const updateArgs = mockUpdateDoc.mock.calls[0][1];
      expect(updateArgs.joined).toBe(false);
      expect(updateArgs.force_muted).toBe(true);
      expect(updateArgs.moderation.removed).toBe(true);
      expect(updateArgs.moderation.moderation_reason).toBe('Disrupting Quran recitation');
      expect(updateArgs.moderation.moderated_by).toBe('teacher_123');

      // Verify audit event
      expect(mockAddDoc).toHaveBeenCalledTimes(1);
      const eventArgs = mockAddDoc.mock.calls[0][1];
      expect(eventArgs.type).toBe('remove');
      expect(eventArgs.target_user).toBe('disruptive_student');
      expect(eventArgs.reason).toBe('Disrupting Quran recitation');
    });
  });

  describe('4. Sticky Announcement Broadcasting', () => {
    it('broadcasts trimmed announcement text to classroom', async () => {
      const text = '  Please open Surah Maryam, Ayah 15  ';
      await broadcastClassAnnouncement('class_abc', text);

      expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
      const updateArgs = mockUpdateDoc.mock.calls[0][1];
      expect(updateArgs.pinned_announcement).toBe('Please open Surah Maryam, Ayah 15');
      expect(typeof updateArgs.announcement_updated_at_ms).toBe('number');
    });

    it('clears announcement when null or empty is passed', async () => {
      await broadcastClassAnnouncement('class_abc', null);

      expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
      const updateArgs = mockUpdateDoc.mock.calls[0][1];
      expect(updateArgs.pinned_announcement).toBeNull();
    });

    it('caps announcements at 500 characters', async () => {
      const longText = 'A'.repeat(600);
      await broadcastClassAnnouncement('class_abc', longText);

      const updateArgs = mockUpdateDoc.mock.calls[0][1];
      expect(updateArgs.pinned_announcement.length).toBe(500);
    });
  });

  describe('5. Participant Roster Sorting Invariants', () => {
    it('sorts teachers first, followed by students alphabetically', () => {
      const participants: LiveParticipant[] = [
        { user_id: 's1', agora_uid: 1, name: 'Zaynab', role: 'student', joined: true, audio_enabled: false, video_enabled: false },
        { user_id: 't1', agora_uid: 2, name: 'Ustaadha Fatima', role: 'teacher', joined: true, audio_enabled: false, video_enabled: false },
        { user_id: 's2', agora_uid: 3, name: 'Ayesha', role: 'student', joined: true, audio_enabled: false, video_enabled: false },
        { user_id: 'a1', agora_uid: 4, name: 'Admin Zubair', role: 'admin', joined: true, audio_enabled: false, video_enabled: false },
      ];

      participants.sort((a, b) => {
        const isATeacher = a.role === 'teacher' || a.role === 'admin' || a.role === 'super_admin';
        const isBTeacher = b.role === 'teacher' || b.role === 'admin' || b.role === 'super_admin';
        if (isATeacher && !isBTeacher) return -1;
        if (!isATeacher && isBTeacher) return 1;
        return (a.name || '').localeCompare(b.name || '');
      });

      expect(participants[0].name).toBe('Admin Zubair'); // Teacher/Admin first
      expect(participants[1].name).toBe('Ustaadha Fatima'); // Teacher/Admin second
      expect(participants[2].name).toBe('Ayesha'); // Student A
      expect(participants[3].name).toBe('Zaynab'); // Student Z
    });
  });
});
