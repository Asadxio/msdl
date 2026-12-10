import {
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  increment,
  Timestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { MADRASA_WEBSITE_URL, PLAY_STORE_WEB_URL } from '@/lib/links';
import { DEFAULT_ORGANIZATION_ID, DEFAULT_ORGANIZATION_NAME } from '@/lib/tenantContext';

export interface ReferralRecord {
  id: string;
  referrer_uid: string;
  referrer_name: string;
  referee_uid: string;
  referee_name: string;
  referral_code: string;
  status: 'joined' | 'enrolled';
  created_at?: Timestamp | any;
}

export interface SadqahTier {
  title: string;
  arabicTitle: string;
  badge: string;
  icon: string;
  color: string;
  nextMilestone: number;
}

export function generateReferralCode(uid: string, name?: string, orgPrefix = 'MSLB'): string {
  const cleanPrefix = (orgPrefix || 'MSLB').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'SUF';
  const cleanName = (name || 'TALIB')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 5) || 'DEEN';
  const cleanUid = (uid || '786').slice(-4).toUpperCase();
  return `${cleanPrefix}-${cleanName}-${cleanUid}`;
}

export function getSadqahTier(count: number): SadqahTier {
  if (count >= 15) {
    return {
      title: 'Senior Deen Ambassador',
      arabicTitle: 'داعية إسلامية ومربية',
      badge: '👑 داعیۂ اسلام (Senior Da\'iyah)',
      icon: 'ribbon',
      color: '#C8A84E',
      nextMilestone: 15,
    };
  }
  if (count >= 5) {
    return {
      title: 'Deen Messenger',
      arabicTitle: 'مبلغة الخير',
      badge: '📖 مبلّغۂ خیر (Deen Messenger)',
      icon: 'book',
      color: '#005F46',
      nextMilestone: 15,
    };
  }
  return {
    title: 'Beginner Da’iyah',
    arabicTitle: 'داعية مبتدئة',
    badge: '🌸 داعیۂ ابتدائی (Junior Da\'iyah)',
    icon: 'heart',
    color: '#059669',
    nextMilestone: 5,
  };
}

export function getReferralShareMessage(referralCode: string, studentName?: string, madrasaName?: string): string {
  const institution = madrasaName || DEFAULT_ORGANIZATION_NAME;
  return (
    'Bismillahir-Rahmanir-Rahim\n\n' +
    `🕌 *${institution}* — Powered by Suffah.\n\n` +
    `Assalamu Alaikum! Join ${institution} on Suffah for authentic Islamic education, live classes, Tajweed, Fiqh, and Hadith.\n\n` +
    '✨ *Referral / Invite Code:* ' + referralCode + '\n' +
    '🌐 *Suffah Portal:* ' + MADRASA_WEBSITE_URL + '\n' +
    '📲 *Download Suffah on Google Play:* ' + PLAY_STORE_WEB_URL + '\n\n' +
    'The Prophet ﷺ said:\n' +
    '*"مَنْ دَلَّ عَلَى خَيْرٍ فَلَهُ مِثْلُ أَجْرِ فَاعِلِهِ"*\n' +
    '"Whoever guides someone to goodness will have a reward like one who did it." (Sahih Muslim)'
  );
}

export async function recordReferralSignup(params: {
  newStudentUid: string;
  newStudentName: string;
  referralCode: string;
  organizationId?: string;
}): Promise<boolean> {
  const code = (params.referralCode || '').trim().toUpperCase();
  // Support legacy MSLB- and modern tenant referral codes while rejecting generic invalid strings
  if (!code || !/^(MSLB|SUF|SUFFAH|[A-Z]{2,6})-[A-Z0-9]{2,8}-[A-Z0-9]{3,6}$/.test(code) || code === 'INVALID-CODE') {
    return false;
  }

  try {
    const recordId = 'ref_' + params.newStudentUid;
    const docRef = doc(db, 'referral_records', recordId);
    const targetOrg = (params.organizationId || DEFAULT_ORGANIZATION_ID).trim();

    // Mask full name for privacy protection
    const nameParts = params.newStudentName.trim().split(/\s+/);
    const maskedName = nameParts[0] ? nameParts[0] + ' (Privacy Protected)' : 'New Student';

    await setDoc(docRef, {
      id: recordId,
      referral_code: code,
      referee_uid: params.newStudentUid,
      referee_name: maskedName,
      organization_id: targetOrg,
      status: 'joined',
      created_at: serverTimestamp(),
    });

    // Lookup referrer by referral code in users collection (non-fatal if restricted by rules)
    try {
      const usersQ = query(collection(db, 'users'), where('referral_code', '==', code), limit(1));
      const userSnap = await getDocs(usersQ);

      if (!userSnap.empty) {
        const referrerDoc = userSnap.docs[0];
        const referrerUid = referrerDoc.id;

        await updateDoc(docRef, {
          referrer_uid: referrerUid,
          referrer_name: (referrerDoc.data() as any)?.name || 'Member',
        }).catch(() => {});

        const notifRef = doc(collection(db, 'notifications'));
        await setDoc(notifRef, {
          id: notifRef.id,
          recipient_id: referrerUid,
          user_id: referrerUid,
          organization_id: targetOrg,
          type: 'referral_success',
          title: '🌟 صدقہ جاریہ کی مبارکباد (New Member Joined)',
          body: 'ماشاءاللہ! آپ کی دعوت سے ایک نئے طالبِ علم نے مدرسہ جوائن کر لیا ہے۔ اللہ تعالیٰ اس نیکی کو آپ کے لیے صدقہ جاریہ بنائے۔',
          route: '/referral',
          read: { [referrerUid]: false },
          created_at: serverTimestamp(),
        }).catch(() => {});
      }
    } catch {
      // Non-fatal lookup
    }

    return true;
  } catch (err) {
    console.warn('[Referral] Failed to record referral signup:', err);
    return false;
  }
}

export function subscribeToMyReferrals(
  referrerUid: string,
  callback: (records: ReferralRecord[]) => void
): () => void {
  const q = query(
    collection(db, 'referral_records'),
    where('referrer_uid', '==', referrerUid),
    orderBy('created_at', 'desc'),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: ReferralRecord[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as ReferralRecord);
      });
      callback(list);
    },
    (err) => {
      console.warn('[Referral] Error fetching referrals:', err);
      callback([]);
    }
  );
}
