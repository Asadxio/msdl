import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  setDoc,
  updateDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { withTimeout } from '@/lib/errors';
import {
  DEFAULT_ORGANIZATION_ID,
  DEFAULT_ORGANIZATION_NAME,
  getActiveOrganizationIdSync,
} from '@/lib/tenantContext';

export type FatawaCategoryKey =
  | 'taharat'
  | 'salah'
  | 'sawm'
  | 'purdah'
  | 'family'
  | 'general';

export interface FatawaCategoryDef {
  key: FatawaCategoryKey;
  title: string;
  arabicTitle: string;
  icon: string;
  description: string;
}

export const FATAWA_CATEGORIES: Record<FatawaCategoryKey, FatawaCategoryDef> = {
  taharat: {
    key: 'taharat',
    title: 'Taharat & Ghusl',
    arabicTitle: 'طَہَارَت وَ غُسْل',
    icon: 'water-outline',
    description: 'Purity, ritual purification (wudu & ghusl), and personal women\'s hygiene rulings.',
  },
  salah: {
    key: 'salah',
    title: 'Salah & Prayers',
    arabicTitle: 'صَلَاۃ وَ نَمَاز',
    icon: 'time-outline',
    description: 'Pillars of prayer, missed prayers (qadha), Sajda Sahw, and prayer timings.',
  },
  sawm: {
    key: 'sawm',
    title: 'Sawm & Ramadan',
    arabicTitle: 'صَوْم وَ رَمَضَان',
    icon: 'moon-outline',
    description: 'Fasting regulations, Ramadan rulings, fidya, and kaffarah.',
  },
  purdah: {
    key: 'purdah',
    title: 'Purdah & Haya',
    arabicTitle: 'حِجَاب وَ پَرْدَہ',
    icon: 'shield-checkmark-outline',
    description: 'Islamic modesty, hijab guidelines, and dress code etiquette.',
  },
  family: {
    key: 'family',
    title: 'Family & Nikah',
    arabicTitle: 'نِکَاح وَ خَانْدَان',
    icon: 'heart-outline',
    description: 'Marriage, mutual spousal rights, parents, and child upbringing.',
  },
  general: {
    key: 'general',
    title: 'General Deeni Masail',
    arabicTitle: 'عَام دِینِی مَسَائِل',
    icon: 'book-outline',
    description: 'General religious questions, daily transactions, beliefs, and ethics.',
  },
};

export interface FatawaQuestion {
  id: string;
  student_id: string;
  student_name: string;
  organization_id?: string;
  institution_name?: string;
  category: FatawaCategoryKey;
  title: string;
  question: string;
  status: 'pending' | 'answered' | 'rejected';
  answer?: string;
  answered_by_uid?: string;
  answered_by_name?: string;
  answered_at?: Timestamp | any;
  reference_kitab?: string;
  is_public: boolean;
  created_at?: Timestamp | any;
  updated_at?: Timestamp | any;
}

export async function askFatawaQuestion(params: {
  userId: string;
  userName: string;
  organizationId?: string;
  institutionName?: string;
  category: FatawaCategoryKey;
  title: string;
  question: string;
}): Promise<string> {
  const title = params.title.trim();
  const question = params.question.trim();

  if (!title || title.length < 3) {
    throw new Error('Title must be at least 3 characters long.');
  }
  if (!question || question.length < 10) {
    throw new Error('Question must be at least 10 characters long.');
  }

  const targetOrgId = params.organizationId || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID;
  const targetOrgName = params.institutionName || (targetOrgId === DEFAULT_ORGANIZATION_ID ? DEFAULT_ORGANIZATION_NAME : 'Madrasa');

  const colRef = collection(db, 'fatawa_questions');
  const newDocRef = doc(colRef);

  const payload = {
    id: newDocRef.id,
    student_id: params.userId,
    student_name: params.userName || 'Taliba',
    organization_id: targetOrgId,
    institution_name: targetOrgName,
    category: params.category,
    title,
    question,
    status: 'pending',
    is_public: false,
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  };

  await withTimeout(
    setDoc(newDocRef, payload),
    12000,
    'Failed to submit fatwa question: server timed out.'
  );

  // Notify teachers/Dar-ul-Ifta scholars of this specific madrasa
  try {
    const notifRef = doc(collection(db, 'notifications'));
    const dedupeId = `fatwa_ask:${newDocRef.id}:${Date.now()}`;
    await withTimeout(
      setDoc(notifRef, {
        id: notifRef.id,
        user_id: 'role_targeted',
        organization_id: targetOrgId,
        institution_name: targetOrgName,
        target_roles: ['teacher'],
        recipient_id: 'all_teachers',
        actor_id: params.userId,
        category: 'fatawa_question_asked',
        channel: 'announcements',
        event: 'system_alert',
        title: `New Dar-ul-Iftaa Question (${targetOrgName})`,
        message: `A student has submitted a new question: "${title}"`,
        body: `A student has submitted a new question: "${title}"`,
        route: '/fatawa/manage',
        read: {},
        dedupe_id: dedupeId,
        created_at: serverTimestamp(),
        created_at_ms: Date.now(),
      }),
      8000,
      'Notification write timed out'
    );
  } catch (err) {
    console.warn('[Fatawa] Teacher notification dispatch failed:', err);
  }

  return newDocRef.id;
}

export function subscribeToMyQuestions(
  userId: string,
  callback: (questions: FatawaQuestion[]) => void,
  orgId?: string
): () => void {
  const q = query(
    collection(db, 'fatawa_questions'),
    where('student_id', '==', userId),
    orderBy('created_at', 'desc'),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: FatawaQuestion[] = [];
      snapshot.forEach((docSnap) => {
        const item = docSnap.data() as FatawaQuestion;
        if (orgId && orgId !== 'all') {
          const itemOrg = item.organization_id || DEFAULT_ORGANIZATION_ID;
          if (itemOrg !== orgId) return;
        }
        list.push(item);
      });
      callback(list);
    },
    (err) => {
      console.warn('[Fatawa] Error fetching user questions:', err);
      callback([]);
    }
  );
}

export function subscribeToPublicFatawa(
  categoryFilter: FatawaCategoryKey | 'all',
  callback: (questions: FatawaQuestion[]) => void,
  orgId?: string
): () => void {
  const targetOrg = orgId || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID;

  const baseQuery = targetOrg === DEFAULT_ORGANIZATION_ID
    ? (categoryFilter === 'all'
        ? query(
            collection(db, 'fatawa_questions'),
            where('is_public', '==', true),
            where('status', '==', 'answered'),
            limit(150)
          )
        : query(
            collection(db, 'fatawa_questions'),
            where('is_public', '==', true),
            where('status', '==', 'answered'),
            where('category', '==', categoryFilter),
            limit(150)
          ))
    : (categoryFilter === 'all'
        ? query(
            collection(db, 'fatawa_questions'),
            where('is_public', '==', true),
            where('status', '==', 'answered'),
            where('organization_id', '==', targetOrg),
            limit(150)
          )
        : query(
            collection(db, 'fatawa_questions'),
            where('is_public', '==', true),
            where('status', '==', 'answered'),
            where('organization_id', '==', targetOrg),
            where('category', '==', categoryFilter),
            limit(150)
          ));

  return onSnapshot(
    baseQuery,
    (snapshot) => {
      const list: FatawaQuestion[] = [];
      snapshot.forEach((docSnap) => {
        const item = docSnap.data() as FatawaQuestion;
        if (targetOrg === DEFAULT_ORGANIZATION_ID) {
          if (item.organization_id && item.organization_id !== DEFAULT_ORGANIZATION_ID) {
            return;
          }
        }
        // Redact student name for privacy in public view
        item.student_name = 'Anonymous Student (Privacy Protected)';
        list.push(item);
      });

      // Sort descending by answered_at or created_at
      list.sort((a, b) => {
        const tA = a.answered_at?.toMillis?.() ?? a.created_at?.toMillis?.() ?? 0;
        const tB = b.answered_at?.toMillis?.() ?? b.created_at?.toMillis?.() ?? 0;
        return tB - tA;
      });

      callback(list);
    },
    (err) => {
      console.warn('[Fatawa] Error fetching public fatawa:', err);
      callback([]);
    }
  );
}

export type TeacherFatawaFilter = 'all' | 'pending' | 'answered';

export function subscribeToQuestionsForTeacher(
  options: {
    orgId?: string;
    status?: TeacherFatawaFilter;
    category?: FatawaCategoryKey | 'all';
  },
  callback: (questions: FatawaQuestion[]) => void
): () => void {
  const targetOrg = options.orgId || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID;

  // Multi-tenant query: partition by madrasa
  const q = targetOrg === DEFAULT_ORGANIZATION_ID
    ? query(collection(db, 'fatawa_questions'))
    : query(collection(db, 'fatawa_questions'), where('organization_id', '==', targetOrg));

  return onSnapshot(
    q,
    (snapshot) => {
      const all: FatawaQuestion[] = [];
      snapshot.forEach((docSnap) => {
        const item = docSnap.data() as FatawaQuestion;
        if (targetOrg === DEFAULT_ORGANIZATION_ID) {
          if (item.organization_id && item.organization_id !== DEFAULT_ORGANIZATION_ID) {
            return;
          }
        }
        all.push(item);
      });

      // Sort by creation date descending in memory to avoid missing composite index crashes
      all.sort((a, b) => {
        const tA = a.created_at?.toMillis?.() ?? 0;
        const tB = b.created_at?.toMillis?.() ?? 0;
        return tB - tA;
      });

      const filtered = all.filter((item) => {
        // Status filter
        if (options.status && options.status !== 'all') {
          if (item.status !== options.status) return false;
        }
        // Category filter
        if (options.category && options.category !== 'all') {
          if (item.category !== options.category) return false;
        }
        return true;
      });

      callback(filtered);
    },
    (err) => {
      console.warn('[Fatawa] Error fetching questions for teacher:', err);
      callback([]);
    }
  );
}

export function subscribeToPendingQuestionsForTeacher(
  callback: (questions: FatawaQuestion[]) => void,
  orgId?: string
): () => void {
  return subscribeToQuestionsForTeacher({ status: 'pending', orgId }, callback);
}

export async function answerFatawaQuestion(params: {
  questionId: string;
  teacherUid: string;
  teacherName: string;
  answer: string;
  referenceKitab?: string;
  isPublic: boolean;
}): Promise<void> {
  const answer = params.answer.trim();
  if (!answer || answer.length < 5) {
    throw new Error('Answer must be at least 5 characters long.');
  }

  const docRef = doc(db, 'fatawa_questions', params.questionId);
  const snap = await withTimeout(
    getDoc(docRef),
    10000,
    'Failed to fetch question details: server timed out.'
  );

  await withTimeout(
    updateDoc(docRef, {
      answer,
      answered_by_uid: params.teacherUid,
      answered_by_name: params.teacherName || 'Muftiah / Ustaadha',
      answered_at: serverTimestamp(),
      reference_kitab: params.referenceKitab?.trim() || 'Classical Books of Fiqh & Fatawa',
      is_public: params.isPublic,
      status: 'answered',
      updated_at: serverTimestamp(),
    }),
    12000,
    'Failed to update fatwa answer: server timed out.'
  );

  if (snap.exists()) {
    const qData = snap.data() as FatawaQuestion;
    if (qData.student_id) {
      try {
        const notifRef = doc(collection(db, 'notifications'));
        const dedupeId = `fatwa_ans:${params.questionId}:${Date.now()}`;
        await withTimeout(
          setDoc(notifRef, {
            id: notifRef.id,
            recipient_id: qData.student_id,
            user_id: qData.student_id,
            organization_id: qData.organization_id || DEFAULT_ORGANIZATION_ID,
            actor_id: params.teacherUid,
            channel: 'announcements',
            event: 'system_alert',
            type: 'fatwa_answered',
            category: 'fatwa_answered',
            title: 'Fatwa Answered',
            message: `Your question "${qData.title}" has been answered by Dar-ul-Iftaa.`,
            body: `Your question "${qData.title}" has been answered by Dar-ul-Iftaa.`,
            route: `/fatawa/${params.questionId}`,
            read: { [qData.student_id]: false },
            dedupe_id: dedupeId,
            created_at: serverTimestamp(),
            created_at_ms: Date.now(),
          }),
          8000,
          'Notification write timed out'
        );
      } catch (err) {
        console.warn('[Fatawa] Notification write skipped:', err);
      }
    }
  }
}
