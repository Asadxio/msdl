/**
 * SUFFAH – Feature Request Service & Types (Stage C)
 *
 * Supports multi-tenant submission, tracking, screenshot attachments,
 * administrative lifecycle reviews, audit history, and notification dispatches.
 */

import {
  collection,
  doc,
  addDoc,
  getDoc,
  getDocs,
  updateDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  Timestamp,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, storage } from '@/lib/firebase';
import { DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import { dispatchNotification } from '@/lib/dispatchNotification';

export type FeatureRequestStatus =
  | 'pending'
  | 'under_review'
  | 'approved'
  | 'in_development'
  | 'completed'
  | 'rejected';

export type FeatureRequestPriority = 'low' | 'normal' | 'high' | 'critical';

export type FeatureRequestCategory =
  | 'New Feature'
  | 'UI/UX Improvement'
  | 'Islamic Content'
  | 'Courses & Learning'
  | 'Live Classroom'
  | 'Performance'
  | 'Bug Report'
  | 'Other';

export interface FeatureRequest {
  id: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  organization_id: string;
  organizationId?: string;
  organization_name?: string;
  title: string;
  category: FeatureRequestCategory;
  problem: string;
  description: string;
  expectedSolution?: string;
  screenshots?: string[];
  priority: FeatureRequestPriority;
  status: FeatureRequestStatus;
  adminResponse?: string;
  adminNotes?: string;
  votes?: number;
  createdAt: any;
  updatedAt?: any;
  updatedBy?: string;
}

export interface FeatureRequestHistoryItem {
  id: string;
  previousStatus: string;
  newStatus: FeatureRequestStatus;
  changedBy: string;
  changedByName: string;
  changedByRole: string;
  timestamp: any;
  userVisibleMessage?: string;
}

export interface CreateFeatureRequestInput {
  userId: string;
  userEmail?: string;
  userName?: string;
  organizationId: string;
  organizationName?: string;
  title: string;
  category: FeatureRequestCategory;
  problem: string;
  description: string;
  expectedSolution?: string;
  screenshots?: string[];
  priority?: FeatureRequestPriority;
}

export const FEATURE_CATEGORIES: FeatureRequestCategory[] = [
  'New Feature',
  'UI/UX Improvement',
  'Islamic Content',
  'Courses & Learning',
  'Live Classroom',
  'Performance',
  'Bug Report',
  'Other',
];

export const FEATURE_PRIORITIES: FeatureRequestPriority[] = [
  'low',
  'normal',
  'high',
  'critical',
];

export const STATUS_LABELS: Record<FeatureRequestStatus, { en: string; ur: string; color: string; bg: string }> = {
  pending: { en: 'Pending', ur: 'زیرِ جائزہ', color: '#D97706', bg: '#FEF3C7' },
  under_review: { en: 'Under Review', ur: 'تصدیق جاری ہے', color: '#2563EB', bg: '#DBEAFE' },
  approved: { en: 'Approved', ur: 'منظور شدہ', color: '#059669', bg: '#D1FAE5' },
  in_development: { en: 'In Development', ur: 'تیاری کے مراحل میں', color: '#7C3AED', bg: '#EDE9FE' },
  completed: { en: 'Completed', ur: 'مکمل', color: '#16A34A', bg: '#DCFCE7' },
  rejected: { en: 'Rejected', ur: 'مسترد', color: '#DC2626', bg: '#FEE2E2' },
};

/**
 * Uploads a feature request screenshot to tenant-isolated Storage path:
 * organizations/{orgId}/feature_suggestions/{userId}/{requestId}/{fileName}
 */
export async function uploadFeatureScreenshot(
  uri: string,
  orgId: string,
  userId: string,
  requestId: string,
  fileName?: string
): Promise<string> {
  const safeOrgId = orgId || DEFAULT_ORGANIZATION_ID;
  const safeName = fileName || `screenshot_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.jpg`;
  const path = `organizations/${safeOrgId}/feature_suggestions/${userId}/${requestId}/${safeName}`;
  const sRef = storageRef(storage, path);

  const response = await fetch(uri);
  const blob = await response.blob();

  // Validate size (max 10MB)
  if (blob.size > 10 * 1024 * 1024) {
    throw new Error('Screenshot file size must be under 10MB');
  }

  const contentType = blob.type || 'image/jpeg';
  await uploadBytes(sRef, blob, { contentType });
  const downloadUrl = await getDownloadURL(sRef);
  return downloadUrl;
}

/**
 * Creates a new feature request with audit history
 */
export async function createFeatureRequest(
  input: CreateFeatureRequestInput
): Promise<string> {
  if (!input.title?.trim()) {
    throw new Error('Feature title is required.');
  }
  if (!input.description?.trim()) {
    throw new Error('Detailed description is required.');
  }
  if (!input.userId) {
    throw new Error('Authenticated user ID is required.');
  }

  const targetOrgId = input.organizationId || DEFAULT_ORGANIZATION_ID;
  const targetOrgName = input.organizationName || 'Suffah Digital Madrasa';

  const docPayload = {
    userId: input.userId,
    userEmail: input.userEmail || '',
    userName: input.userName || 'Student',
    organization_id: targetOrgId,
    organizationId: targetOrgId,
    organization_name: targetOrgName,
    title: input.title.trim().substring(0, 160),
    problem: (input.problem || '').trim().substring(0, 2000),
    description: input.description.trim().substring(0, 4000),
    expectedSolution: (input.expectedSolution || '').trim().substring(0, 2000),
    screenshots: (input.screenshots || []).slice(0, 5),
    category: input.category || 'New Feature',
    priority: input.priority || 'normal',
    status: 'pending' as FeatureRequestStatus,
    votes: 1,
    createdAt: serverTimestamp(),
  };

  const docRef = await addDoc(collection(db, 'feature_suggestions'), docPayload);

  // Write initial history record
  try {
    const historyCol = collection(db, 'feature_suggestions', docRef.id, 'history');
    await addDoc(historyCol, {
      organization_id: docPayload.organization_id,
      previousStatus: 'none',
      newStatus: 'pending',
      changedBy: input.userId,
      changedByName: input.userName || 'User',
      changedByRole: 'student',
      timestamp: serverTimestamp(),
      userVisibleMessage: 'Feature request submitted / نئی تجویز موصول ہوئی',
    });
  } catch (err) {
    console.warn('[FeatureRequests] Could not write initial history record:', err);
  }

  return docRef.id;
}

/**
 * Fetches feature requests submitted by the current user
 */
export async function fetchUserFeatureRequests(
  userId: string,
  orgId?: string
): Promise<FeatureRequest[]> {
  if (!userId) return [];
  const targetOrgId = orgId || DEFAULT_ORGANIZATION_ID;

  const q = query(
    collection(db, 'feature_suggestions'),
    where('userId', '==', userId),
    where('organization_id', '==', targetOrgId),
    orderBy('createdAt', 'desc')
  );

  const snapshot = await getDocs(q);
  return snapshot.docs.map((docSnap) => {
    const d = docSnap.data();
    return {
      id: docSnap.id,
      userId: d.userId,
      userEmail: d.userEmail,
      userName: d.userName,
      organization_id: d.organization_id || d.organizationId || targetOrgId,
      organizationId: d.organizationId || d.organization_id || targetOrgId,
      organization_name: d.organization_name,
      title: d.title || 'Untitled Suggestion',
      category: d.category || 'New Feature',
      problem: d.problem || '',
      description: d.description || '',
      expectedSolution: d.expectedSolution || '',
      screenshots: d.screenshots || [],
      priority: d.priority || 'normal',
      status: (d.status as FeatureRequestStatus) || 'pending',
      adminResponse: d.adminResponse,
      adminNotes: d.adminNotes,
      votes: d.votes || 1,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
      updatedBy: d.updatedBy,
    };
  });
}

/**
 * Fetches all feature requests for an organization (Admin only)
 */
export async function fetchAllFeatureRequests(
  orgId: string
): Promise<FeatureRequest[]> {
  const targetOrgId = orgId || DEFAULT_ORGANIZATION_ID;

  const q = query(
    collection(db, 'feature_suggestions'),
    where('organization_id', '==', targetOrgId),
    orderBy('createdAt', 'desc'),
    limit(200)
  );

  const snapshot = await getDocs(q);
  return snapshot.docs.map((docSnap) => {
    const d = docSnap.data();
    return {
      id: docSnap.id,
      userId: d.userId,
      userEmail: d.userEmail,
      userName: d.userName,
      organization_id: d.organization_id || d.organizationId || targetOrgId,
      organizationId: d.organizationId || d.organization_id || targetOrgId,
      organization_name: d.organization_name,
      title: d.title || 'Untitled Suggestion',
      category: d.category || 'New Feature',
      problem: d.problem || '',
      description: d.description || '',
      expectedSolution: d.expectedSolution || '',
      screenshots: d.screenshots || [],
      priority: d.priority || 'normal',
      status: (d.status as FeatureRequestStatus) || 'pending',
      adminResponse: d.adminResponse,
      adminNotes: d.adminNotes,
      votes: d.votes || 1,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
      updatedBy: d.updatedBy,
    };
  });
}

/**
 * Updates a feature request status, records history, and dispatches user notification
 */
export async function updateFeatureRequestStatus(
  requestId: string,
  newStatus: FeatureRequestStatus,
  adminId: string,
  adminName: string,
  adminRole: string,
  previousStatus: string,
  userMessage?: string,
  adminResponse?: string,
  adminNotes?: string,
  priority?: FeatureRequestPriority
): Promise<void> {
  const docRef = doc(db, 'feature_suggestions', requestId);
  const snap = await getDoc(docRef);
  if (!snap.exists()) {
    throw new Error('Feature request not found.');
  }

  const existing = snap.data();
  const updatePayload: any = {
    status: newStatus,
    updatedAt: serverTimestamp(),
    updatedBy: adminId,
  };

  if (adminResponse !== undefined) {
    updatePayload.adminResponse = adminResponse.trim();
  }
  if (adminNotes !== undefined) {
    updatePayload.adminNotes = adminNotes.trim();
  }
  if (priority !== undefined) {
    updatePayload.priority = priority;
  }

  await updateDoc(docRef, updatePayload);

  // Write audit history record
  try {
    const historyCol = collection(db, 'feature_suggestions', requestId, 'history');
    await addDoc(historyCol, {
      organization_id: existing.organization_id || DEFAULT_ORGANIZATION_ID,
      previousStatus: previousStatus || existing.status || 'pending',
      newStatus,
      changedBy: adminId,
      changedByName: adminName || 'Admin',
      changedByRole: adminRole || 'admin',
      timestamp: serverTimestamp(),
      userVisibleMessage: userMessage || adminResponse || `Status changed to ${newStatus}`,
    });
  } catch (err) {
    console.warn('[FeatureRequests] Could not record history item:', err);
  }

  // Also write isolated admin notes to subcollection if provided
  if (adminNotes && adminNotes.trim()) {
    try {
      const notesCol = collection(db, 'feature_suggestions', requestId, 'admin_notes');
      await addDoc(notesCol, {
        organization_id: existing.organization_id || DEFAULT_ORGANIZATION_ID,
        note: adminNotes.trim(),
        authorId: adminId,
        authorName: adminName,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn('[FeatureRequests] Could not record private note:', err);
    }
  }

  // Dispatch notification to submitter
  if (existing.userId && existing.userId !== adminId) {
    try {
      const statusMeta = STATUS_LABELS[newStatus] || { en: newStatus };
      await dispatchNotification({
        channel: 'announcements',
        event: 'announcement_posted',
        title: `Feature Request Update: ${statusMeta.en}`,
        body: userMessage || adminResponse || `Your suggestion "${existing.title}" is now marked as ${statusMeta.en}.`,
        recipientIds: [existing.userId],
        organization_id: existing.organization_id || DEFAULT_ORGANIZATION_ID,
        data: {
          route: '/feature-requests',
          requestId,
          newStatus,
        },
      });
    } catch (err) {
      console.warn('[FeatureRequests] Could not dispatch notification to user:', err);
    }
  }
}

/**
 * Fetches status change history for a feature request
 */
export async function fetchFeatureRequestHistory(
  requestId: string
): Promise<FeatureRequestHistoryItem[]> {
  try {
    const historyCol = collection(db, 'feature_suggestions', requestId, 'history');
    const q = query(historyCol, orderBy('timestamp', 'asc'));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        previousStatus: data.previousStatus,
        newStatus: data.newStatus,
        changedBy: data.changedBy,
        changedByName: data.changedByName || 'Admin',
        changedByRole: data.changedByRole || 'admin',
        timestamp: data.timestamp,
        userVisibleMessage: data.userVisibleMessage,
      };
    });
  } catch (err) {
    console.warn('[FeatureRequests] Error loading history:', err);
    return [];
  }
}
