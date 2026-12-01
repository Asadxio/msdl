import {
  doc,
  getDoc,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { MADRASA_WEBSITE_URL } from '@/lib/links';

export interface VerifiedSanad {
  certificateId: string;
  studentName: string;
  courseName: string;
  completionDate: string;
  hijriDate?: string;
  gradeLabel?: string;
  scorePercentage?: number;
  issuingAuthority: string;
  organizationName?: string;
  organizationId?: string;
  verified: boolean;
  issuedAtTimestamp?: number;
}

export function getSanadVerificationUrl(certificateId: string): string {
  const cleanId = encodeURIComponent(certificateId || '');
  const baseUrl = MADRASA_WEBSITE_URL.endsWith('/') ? MADRASA_WEBSITE_URL : `${MADRASA_WEBSITE_URL}/`;
  return `${baseUrl}verify-sanad.html?id=${cleanId}`;
}

export function getSanadQrCodeUrl(certificateId: string): string {
  const targetUrl = encodeURIComponent(getSanadVerificationUrl(certificateId));
  return 'https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=' + targetUrl + '&margin=6&color=005F46';
}

export async function verifySanadById(rawCertificateId: string): Promise<VerifiedSanad | null> {
  const certId = (rawCertificateId || '').trim();
  if (!certId || certId.length < 3) return null;

  try {
    // Public QR verification reads masked records in certificate_verifications only
    const verificationRef = doc(db, 'certificate_verifications', certId);
    const verificationSnap = await getDoc(verificationRef);

    if (!verificationSnap.exists()) {
      return null;
    }

    const data = verificationSnap.data() || {};
    if (String(data.status || '').toLowerCase() === 'revoked') {
      return null;
    }

    const institution = typeof data.institution === 'string' && data.institution.trim()
      ? data.institution.trim()
      : (typeof data.organization_name === 'string' && data.organization_name.trim() ? data.organization_name.trim() : '');

    return {
      certificateId: String(data.certificateId || data.certificate_id || certId),
      studentName: String(data.studentNameMasked || data.user_name || data.student_name || ''),
      courseName: String(data.courseTitle || data.course_name || data.quiz_category || ''),
      completionDate: String(data.completionDate || data.completion_date || ''),
      hijriDate: typeof data.hijriDate === 'string' && data.hijriDate.trim()
        ? data.hijriDate.trim()
        : (typeof data.hijri_date === 'string' && data.hijri_date.trim() ? data.hijri_date.trim() : undefined),
      gradeLabel: typeof data.gradeLabel === 'string' && data.gradeLabel.trim()
        ? data.gradeLabel.trim()
        : (typeof data.grade_label === 'string' && data.grade_label.trim() ? data.grade_label.trim() : undefined),
      scorePercentage: typeof data.scorePercentage === 'number'
        ? data.scorePercentage
        : (typeof data.percentage === 'number' ? data.percentage : undefined),
      issuingAuthority: String(data.issuing_authority || institution),
      organizationName: institution || undefined,
      organizationId: typeof data.organization_id === 'string' && data.organization_id.trim()
        ? data.organization_id.trim()
        : undefined,
      verified: true,
    };
  } catch (err) {
    console.warn('[SanadVerification] Verification query failed:', err);
    return null;
  }
}
