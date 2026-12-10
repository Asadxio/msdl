import { addDoc, collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export const QUIZ_PASS_THRESHOLD_PERCENT = 60;

export interface QuizCertificateData {
  id?: string;
  certificateId: string;
  userId: string;
  studentName: string;
  quizCategory: string;
  score: number;
  totalQuestions: number;
  percentage: number;
  issueDateGregorian: string;
  issueDateHijri: string;
  gradeLabel: string;
  createdAtMs: number;
  institutionName?: string;
  institutionArabic?: string;
  institutionSeal?: string;
  logoUrl?: string;
}

const HIJRI_MONTHS: Record<string, string> = {
  "Dhuʻl-Qiʻdah": 'Zul Qidah',
  "Dhu’l-Qi’dah": 'Zul Qidah',
  "Dhuʻl-Hijjah": 'Zul Hijjah',
  "Dhu’l-Hijjah": 'Zul Hijjah',
  'Dhu al-Hijjah': 'Zul Hijjah',
  'Rabiʻ I': 'Rabi al-Awwal',
  'Rabi’ I': 'Rabi al-Awwal',
  'Rabiʻ II': 'Rabi al-Thani',
  'Rabi’ II': 'Rabi al-Thani',
};

export function formatHijriDate(date: Date = new Date()): string {
  try {
    const raw = new Intl.DateTimeFormat('en-TN-u-ca-islamic', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
    return Object.entries(HIJRI_MONTHS).reduce((value, [from, to]) => value.replace(from, to), raw);
  } catch {
    return '1447 AH';
  }
}

export function formatGregorianDate(date: Date = new Date()): string {
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function generateCertificateSerialId(userId: string, category: string, orgPrefix?: string): string {
  const cleanCat = category.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase() || 'GEN';
  const prefix = (orgPrefix || 'MSLB').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || 'MSLB';
  const year = new Date().getFullYear();
  const randomSalt = Math.random().toString(36).slice(2, 6).toUpperCase();
  const userPrefix = (userId || 'USR').slice(-3).toUpperCase();
  return `${prefix}-QZ-${year}-${cleanCat}-${userPrefix}${randomSalt}`;
}

export function getGradeLabel(percentage: number): string {
  if (percentage >= 90) return 'Distinction (Mumtaz - ممتاز)';
  if (percentage >= 80) return 'Excellent (Jayyid Jiddan - جيد جدا)';
  if (percentage >= 70) return 'Very Good (Jayyid - جيد)';
  return 'Pass (Maqbool - مقبول)';
}

export interface SaveQuizCertificateOptions {
  organizationId?: string;
  institutionName?: string;
  institutionArabic?: string;
  orgSlug?: string;
}

/**
 * Saves or updates a quiz certificate in Firestore
 */
export async function saveQuizCertificate(
  userId: string,
  studentName: string,
  quizCategory: string,
  score: number,
  totalQuestions: number,
  options?: SaveQuizCertificateOptions
): Promise<QuizCertificateData> {
  const percentage = totalQuestions > 0 ? Math.round((score / totalQuestions) * 100) : 0;
  const certificateId = generateCertificateSerialId(userId, quizCategory, options?.orgSlug);
  const now = new Date();
  const issueDateGregorian = formatGregorianDate(now);
  const issueDateHijri = formatHijriDate(now);
  const gradeLabel = getGradeLabel(percentage);
  const orgId = (options?.organizationId || 'mslb-main').trim() || 'mslb-main';
  const isDefaultOrg = orgId === 'mslb-main';
  const instName = options?.institutionName || (isDefaultOrg ? 'Madrasatu-s-Salikat Lil Banat' : 'Digital Madrasa');
  const instArabic = options?.institutionArabic !== undefined
    ? options.institutionArabic
    : (isDefaultOrg ? 'مدرسۃ السالکات للبنات' : '');

  const certData: QuizCertificateData = {
    certificateId,
    userId,
    studentName: studentName.trim() || 'Student',
    quizCategory,
    score,
    totalQuestions,
    percentage,
    issueDateGregorian,
    issueDateHijri,
    gradeLabel,
    createdAtMs: Date.now(),
    institutionName: instName,
    institutionArabic: instArabic,
  };

  try {
    const docRef = await addDoc(collection(db, 'certificates'), {
      certificate_id: certificateId,
      user_id: userId,
      user_name: certData.studentName,
      course_name: `Quiz: ${quizCategory}`,
      type: 'quiz_assessment',
      quiz_category: quizCategory,
      score,
      total_questions: totalQuestions,
      percentage,
      grade_label: gradeLabel,
      organization_id: orgId,
      institution_name: instName,
      institution_arabic: instArabic,
      completion_date: issueDateGregorian,
      hijri_date: issueDateHijri,
      created_at: serverTimestamp(),
    });

    return { ...certData, id: docRef.id };
  } catch (err) {
    console.warn('[saveQuizCertificate] Firestore write failed, returning local cert data:', err);
    return certData;
  }
}

export interface SubmitQuizCertificateResolution {
  cert: QuizCertificateData | null;
  errorNotice?: string;
}

/**
 * Resolves the certificate object after submitQuiz completes.
 * - Uses server-issued certificateId / certificateData without a client Firestore write.
 * - Surfaces server-reported certificateError without failing the quiz result.
 * - Falls back to legacy saveQuizCertificate only when deployed backend omits certificateId.
 */
export async function resolveQuizCertificateFromSubmit(params: {
  serverResult: {
    score: number;
    total: number;
    certificateId?: string;
    certificateError?: string;
    certificateData?: Partial<QuizCertificateData>;
  };
  userId: string;
  studentName: string;
  quizCategory: string;
  options?: SaveQuizCertificateOptions;
}): Promise<SubmitQuizCertificateResolution> {
  const { serverResult, userId, studentName, quizCategory, options } = params;
  const total = Number(serverResult.total || 0);
  const score = Number(serverResult.score || 0);
  const percentage = total > 0 ? Math.round((score / total) * 100) : 0;

  if (percentage < 60 || !userId) {
    return { cert: null };
  }

  const orgId = (options?.organizationId || 'mslb-main').trim() || 'mslb-main';
  const isDefaultOrg = orgId === 'mslb-main';

  if (serverResult.certificateId) {
    const srv = serverResult.certificateData || {};
    const now = new Date();
    return {
      cert: {
        id: serverResult.certificateId,
        certificateId: serverResult.certificateId,
        userId,
        studentName: srv.studentName || studentName.trim() || 'Student',
        quizCategory: srv.quizCategory || quizCategory,
        score: typeof srv.score === 'number' ? srv.score : score,
        totalQuestions: typeof srv.totalQuestions === 'number' ? srv.totalQuestions : total,
        percentage: typeof srv.percentage === 'number' ? srv.percentage : percentage,
        issueDateGregorian: srv.issueDateGregorian || formatGregorianDate(now),
        issueDateHijri: srv.issueDateHijri || formatHijriDate(now),
        gradeLabel: srv.gradeLabel || getGradeLabel(percentage),
        createdAtMs: typeof srv.createdAtMs === 'number' ? srv.createdAtMs : now.getTime(),
        institutionName: srv.institutionName || options?.institutionName || (isDefaultOrg ? 'Madrasatu-s-Salikat Lil Banat' : 'Digital Madrasa'),
        institutionArabic: srv.institutionArabic !== undefined
          ? srv.institutionArabic
          : options?.institutionArabic !== undefined
            ? options.institutionArabic
            : (isDefaultOrg ? 'مدرسۃ السالکات للبنات' : ''),
      },
    };
  }

  if (serverResult.certificateError) {
    return {
      cert: null,
      errorNotice: String(serverResult.certificateError),
    };
  }

  // Backward compatibility with legacy deployed submitQuiz (which did not return certificateId)
  const legacyCert = await saveQuizCertificate(
    userId,
    studentName,
    quizCategory,
    score,
    total,
    options
  );
  return { cert: legacyCert };
}
