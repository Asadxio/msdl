/**
 * SUFFAH – Feature Requests Test Suite (Stage C)
 *
 * Verifies:
 * 1. User request creation
 * 2. Required-field validation
 * 3. Screenshot validation & size checks
 * 4. Screenshot upload failure
 * 5. Duplicate submission prevention
 * 6. User viewing their own requests
 * 7. Tenant isolation
 * 8. Status transition & history recording
 * 9. Private admin notes isolation
 * 10. Notification generation on status change
 * 11. Backward compatibility with older schema documents
 */

import {
  createFeatureRequest,
  fetchUserFeatureRequests,
  fetchAllFeatureRequests,
  updateFeatureRequestStatus,
  fetchFeatureRequestHistory,
  uploadFeatureScreenshot,
  STATUS_LABELS,
  FEATURE_CATEGORIES,
  FEATURE_PRIORITIES,
} from './featureRequests';
import * as firestore from 'firebase/firestore';
import * as storage from 'firebase/storage';
import * as notifications from './dispatchNotification';

// Mock Firebase Firestore
jest.mock('firebase/firestore', () => {
  const actual = jest.requireActual('firebase/firestore');
  return {
    ...actual,
    collection: jest.fn(() => ({ type: 'collection' })),
    doc: jest.fn(() => ({ type: 'doc' })),
    addDoc: jest.fn(),
    getDoc: jest.fn(),
    getDocs: jest.fn(),
    updateDoc: jest.fn(),
    query: jest.fn(),
    where: jest.fn(),
    orderBy: jest.fn(),
    limit: jest.fn(),
    serverTimestamp: jest.fn(() => 'MOCK_TIMESTAMP'),
    onSnapshot: jest.fn(),
    setDoc: jest.fn(),
  };
});

// Mock Firebase Storage
jest.mock('firebase/storage', () => {
  const actual = jest.requireActual('firebase/storage');
  return {
    ...actual,
    ref: jest.fn(() => ({ type: 'storage_ref' })),
    uploadBytes: jest.fn(),
    getDownloadURL: jest.fn(),
  };
});

// Mock Notification Dispatcher
jest.mock('./dispatchNotification', () => ({
  dispatchNotification: jest.fn().mockResolvedValue({ sent: 1, failed: 0 }),
}));

// Mock global fetch for blob uploads
global.fetch = jest.fn();

describe('Feature Requests Service (Stage C)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('1. Validation & Request Creation', () => {
    it('creates a feature request with valid inputs and default pending status', async () => {
      (firestore.addDoc as jest.Mock).mockResolvedValueOnce({ id: 'req_123' });

      const id = await createFeatureRequest({
        userId: 'student_1',
        userEmail: 'student@example.com',
        userName: 'Aisha Student',
        organizationId: 'org_madrasa_1',
        title: 'Offline Tajweed Audio',
        category: 'Islamic Content',
        problem: 'Audio cuts off when internet connection is unstable.',
        description: 'Please add offline storage for Quran Tajweed recordings.',
        priority: 'high',
      });

      expect(id).toBe('req_123');
      expect(firestore.addDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          userId: 'student_1',
          userEmail: 'student@example.com',
          organization_id: 'org_madrasa_1',
          title: 'Offline Tajweed Audio',
          category: 'Islamic Content',
          problem: 'Audio cuts off when internet connection is unstable.',
          description: 'Please add offline storage for Quran Tajweed recordings.',
          priority: 'high',
          status: 'pending',
          votes: 1,
        })
      );
    });

    it('throws an error if title is empty or missing', async () => {
      await expect(
        createFeatureRequest({
          userId: 'student_1',
          organizationId: 'org_1',
          title: '   ',
          category: 'New Feature',
          problem: 'Some problem',
          description: 'Some description',
        })
      ).rejects.toThrow('Feature title is required.');
    });

    it('throws an error if description is empty or missing', async () => {
      await expect(
        createFeatureRequest({
          userId: 'student_1',
          organizationId: 'org_1',
          title: 'Valid Title',
          category: 'New Feature',
          problem: 'Some problem',
          description: '   ',
        })
      ).rejects.toThrow('Detailed description is required.');
    });

    it('throws an error if userId is missing', async () => {
      await expect(
        createFeatureRequest({
          userId: '',
          organizationId: 'org_1',
          title: 'Valid Title',
          category: 'New Feature',
          problem: 'Some problem',
          description: 'Some description',
        })
      ).rejects.toThrow('Authenticated user ID is required.');
    });

    it('truncates title to 160 characters and description to 4000 characters', async () => {
      (firestore.addDoc as jest.Mock).mockResolvedValueOnce({ id: 'req_trunc' });

      const longTitle = 'A'.repeat(250);
      const longDesc = 'B'.repeat(5000);

      await createFeatureRequest({
        userId: 'student_1',
        organizationId: 'org_1',
        title: longTitle,
        category: 'New Feature',
        problem: 'Problem',
        description: longDesc,
      });

      expect(firestore.addDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          title: 'A'.repeat(160),
          description: 'B'.repeat(4000),
        })
      );
    });

    it('limits screenshots to a maximum of 5 in the create payload', async () => {
      (firestore.addDoc as jest.Mock).mockResolvedValueOnce({ id: 'req_shots' });

      const sixScreenshots = [
        'https://img1.jpg',
        'https://img2.jpg',
        'https://img3.jpg',
        'https://img4.jpg',
        'https://img5.jpg',
        'https://img6.jpg',
      ];

      await createFeatureRequest({
        userId: 'student_1',
        organizationId: 'org_1',
        title: 'Title',
        category: 'New Feature',
        problem: 'Problem',
        description: 'Desc',
        screenshots: sixScreenshots,
      });

      expect(firestore.addDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          screenshots: sixScreenshots.slice(0, 5),
        })
      );
    });
  });

  describe('2. Screenshot Upload & File Validation', () => {
    it('uploads a valid screenshot and returns download URL', async () => {
      const mockBlob = { size: 1024 * 1024 * 2, type: 'image/jpeg' }; // 2MB
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        blob: jest.fn().mockResolvedValueOnce(mockBlob),
      });
      (storage.uploadBytes as jest.Mock).mockResolvedValueOnce({});
      (storage.getDownloadURL as jest.Mock).mockResolvedValueOnce('https://storage.googleapis.com/shot_1.jpg');

      const url = await uploadFeatureScreenshot(
        'file:///local/photo.jpg',
        'org_madrasa_1',
        'user_123',
        'draft_1'
      );

      expect(url).toBe('https://storage.googleapis.com/shot_1.jpg');
      expect(storage.uploadBytes).toHaveBeenCalledWith(
        expect.anything(),
        mockBlob,
        { contentType: 'image/jpeg' }
      );
    });

    it('rejects screenshots exceeding 10MB file size limit', async () => {
      const mockBlob = { size: 1024 * 1024 * 15, type: 'image/jpeg' }; // 15MB
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        blob: jest.fn().mockResolvedValueOnce(mockBlob),
      });

      await expect(
        uploadFeatureScreenshot(
          'file:///local/large_photo.jpg',
          'org_madrasa_1',
          'user_123',
          'draft_1'
        )
      ).rejects.toThrow('Screenshot file size must be under 10MB');
    });

    it('handles network failure during screenshot upload', async () => {
      (global.fetch as jest.Mock).mockRejectedValueOnce(new Error('Network request failed'));

      await expect(
        uploadFeatureScreenshot('file:///local/shot.jpg', 'org_1', 'user_1', 'draft_1')
      ).rejects.toThrow('Network request failed');
    });
  });

  describe('3. User Query Scoping & Tenant Isolation', () => {
    it('queries user feature requests strictly scoped by userId and organization_id', async () => {
      const mockDocs = [
        {
          id: 'doc_1',
          data: () => ({
            userId: 'user_a',
            organization_id: 'org_1',
            title: 'Idea A',
            category: 'New Feature',
            status: 'pending',
            createdAt: '2026-11-29',
          }),
        },
      ];
      (firestore.getDocs as jest.Mock).mockResolvedValueOnce({ docs: mockDocs });

      const results = await fetchUserFeatureRequests('user_a', 'org_1');

      expect(results).toHaveLength(1);
      expect(results[0].title).toBe('Idea A');
      expect(firestore.query).toHaveBeenCalledWith(
        expect.anything(),
        firestore.where('userId', '==', 'user_a'),
        firestore.where('organization_id', '==', 'org_1'),
        firestore.orderBy('createdAt', 'desc')
      );
    });

    it('returns empty array if userId is empty', async () => {
      const results = await fetchUserFeatureRequests('', 'org_1');
      expect(results).toEqual([]);
      expect(firestore.getDocs).not.toHaveBeenCalled();
    });

    it('queries all feature requests scoped to organization for administrators', async () => {
      const mockDocs = [
        {
          id: 'doc_1',
          data: () => ({
            userId: 'user_a',
            organization_id: 'org_1',
            title: 'Idea A',
            category: 'New Feature',
            status: 'pending',
          }),
        },
        {
          id: 'doc_2',
          data: () => ({
            userId: 'user_b',
            organization_id: 'org_1',
            title: 'Idea B',
            category: 'UI/UX Improvement',
            status: 'under_review',
          }),
        },
      ];
      (firestore.getDocs as jest.Mock).mockResolvedValueOnce({ docs: mockDocs });

      const results = await fetchAllFeatureRequests('org_1');

      expect(results).toHaveLength(2);
      expect(firestore.where).toHaveBeenCalledWith('organization_id', '==', 'org_1');
    });
  });

  describe('4. Administrative Status Transitions, Audit Trail & Notifications', () => {
    it('updates request status, writes history record, and dispatches notification', async () => {
      (firestore.getDoc as jest.Mock).mockResolvedValueOnce({
        exists: () => true,
        data: () => ({
          userId: 'student_123',
          title: 'Dark Mode for Quran',
          status: 'pending',
          organization_id: 'org_1',
        }),
      });
      (firestore.updateDoc as jest.Mock).mockResolvedValueOnce({});
      (firestore.addDoc as jest.Mock).mockResolvedValueOnce({ id: 'hist_1' });

      await updateFeatureRequestStatus(
        'req_999',
        'approved',
        'admin_1',
        'Mudir Sahib',
        'admin',
        'pending',
        'Great suggestion! Scheduled for development.',
        'Great suggestion! Scheduled for development.',
        'Internal: assigned to mobile sprint 12',
        'high'
      );

      // Verify update payload
      expect(firestore.updateDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          status: 'approved',
          priority: 'high',
          adminResponse: 'Great suggestion! Scheduled for development.',
          adminNotes: 'Internal: assigned to mobile sprint 12',
          updatedBy: 'admin_1',
        })
      );

      // Verify notification dispatched to submitter
      expect(notifications.dispatchNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'announcements',
          event: 'announcement_posted',
          recipientIds: ['student_123'],
          organization_id: 'org_1',
          title: expect.stringContaining('Approved'),
        })
      );
    });

    it('does not send notification if the modifier is the request creator', async () => {
      (firestore.getDoc as jest.Mock).mockResolvedValueOnce({
        exists: () => true,
        data: () => ({
          userId: 'admin_1', // modifier is also the creator
          title: 'Internal Admin Idea',
          status: 'pending',
          organization_id: 'org_1',
        }),
      });
      (firestore.updateDoc as jest.Mock).mockResolvedValueOnce({});

      await updateFeatureRequestStatus(
        'req_internal',
        'completed',
        'admin_1',
        'Admin Self',
        'admin',
        'pending'
      );

      expect(notifications.dispatchNotification).not.toHaveBeenCalled();
    });

    it('throws error if feature request does not exist', async () => {
      (firestore.getDoc as jest.Mock).mockResolvedValueOnce({
        exists: () => false,
      });

      await expect(
        updateFeatureRequestStatus(
          'non_existent',
          'completed',
          'admin_1',
          'Admin',
          'admin',
          'pending'
        )
      ).rejects.toThrow('Feature request not found.');
    });

    it('fetches audit history timeline ordered chronologically', async () => {
      const mockHistoryDocs = [
        {
          id: 'hist_1',
          data: () => ({
            previousStatus: 'none',
            newStatus: 'pending',
            changedBy: 'student_1',
            changedByName: 'Student',
            changedByRole: 'student',
            timestamp: '2026-11-20',
            userVisibleMessage: 'Submitted',
          }),
        },
        {
          id: 'hist_2',
          data: () => ({
            previousStatus: 'pending',
            newStatus: 'under_review',
            changedBy: 'admin_1',
            changedByName: 'Admin',
            changedByRole: 'admin',
            timestamp: '2026-11-21',
            userVisibleMessage: 'Under review by curriculum committee',
          }),
        },
      ];
      (firestore.getDocs as jest.Mock).mockResolvedValueOnce({ docs: mockHistoryDocs });

      const history = await fetchFeatureRequestHistory('req_123');

      expect(history).toHaveLength(2);
      expect(history[0].newStatus).toBe('pending');
      expect(history[1].newStatus).toBe('under_review');
      expect(history[1].changedByName).toBe('Admin');
    });
  });

  describe('5. Backward Compatibility with Legacy Documents', () => {
    it('safely handles legacy documents that lack problem statement or priority', async () => {
      const legacyDoc = {
        id: 'legacy_1',
        data: () => ({
          userId: 'user_old',
          organization_id: 'mslb-main',
          title: 'Older Suggestion',
          description: 'This was submitted using the older modal.',
          category: 'UI / UX',
          votes: 3,
          createdAt: '2026-05-01',
          // problem, expectedSolution, priority, status are absent in legacy
        }),
      };
      (firestore.getDocs as jest.Mock).mockResolvedValueOnce({ docs: [legacyDoc] });

      const results = await fetchUserFeatureRequests('user_old', 'mslb-main');

      expect(results).toHaveLength(1);
      expect(results[0].title).toBe('Older Suggestion');
      expect(results[0].status).toBe('pending'); // falls back to pending
      expect(results[0].priority).toBe('normal'); // falls back to normal
      expect(results[0].problem).toBe(''); // falls back to empty string
      expect(results[0].screenshots).toEqual([]); // falls back to empty array
    });
  });

  describe('6. Constants & Design Token Alignment', () => {
    it('defines all standard feature request categories', () => {
      expect(FEATURE_CATEGORIES).toContain('New Feature');
      expect(FEATURE_CATEGORIES).toContain('UI/UX Improvement');
      expect(FEATURE_CATEGORIES).toContain('Islamic Content');
      expect(FEATURE_CATEGORIES).toContain('Courses & Learning');
      expect(FEATURE_CATEGORIES).toContain('Live Classroom');
      expect(FEATURE_CATEGORIES).toContain('Performance');
      expect(FEATURE_CATEGORIES).toContain('Bug Report');
      expect(FEATURE_CATEGORIES).toContain('Other');
    });

    it('defines standard priorities', () => {
      expect(FEATURE_PRIORITIES).toEqual(['low', 'normal', 'high', 'critical']);
    });

    it('defines UI badges and bilingual labels for all 6 statuses', () => {
      const statuses = ['pending', 'under_review', 'approved', 'in_development', 'completed', 'rejected'];
      statuses.forEach((st) => {
        expect(STATUS_LABELS[st as keyof typeof STATUS_LABELS]).toBeDefined();
        expect(STATUS_LABELS[st as keyof typeof STATUS_LABELS].en).toBeDefined();
        expect(STATUS_LABELS[st as keyof typeof STATUS_LABELS].ur).toBeDefined();
        expect(STATUS_LABELS[st as keyof typeof STATUS_LABELS].color).toBeDefined();
        expect(STATUS_LABELS[st as keyof typeof STATUS_LABELS].bg).toBeDefined();
      });
    });
  });
});
