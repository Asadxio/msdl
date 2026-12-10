import { DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';

export type UserGender = 'male' | 'female' | 'unspecified';

export function normalizeGender(raw?: string | null): UserGender {
  const clean = (raw || '').trim().toLowerCase();
  if (clean === 'male' || clean === 'm' || clean === 'brother' || clean === 'talib') {
    return 'male';
  }
  if (clean === 'female' || clean === 'f' || clean === 'sister' || clean === 'taliba') {
    return 'female';
  }
  return 'unspecified';
}

export function getStudentRoleTitle(gender?: string | null, orgId?: string | null): string {
  const g = normalizeGender(gender);
  if (g === 'male') return 'Talib';
  if (g === 'female') return 'Taliba';
  return orgId === DEFAULT_ORGANIZATION_ID ? 'Taliba' : 'Student';
}

export function getStudentRoleUrdu(gender?: string | null, orgId?: string | null): string {
  const g = normalizeGender(gender);
  if (g === 'male') return 'طالبِ علم';
  if (g === 'female') return 'طالبہ';
  return orgId === DEFAULT_ORGANIZATION_ID ? 'طالبہ' : 'طالبِ علم';
}

export function getStudentPortalTag(gender?: string | null, orgId?: string | null): string {
  const g = normalizeGender(gender);
  if (g === 'male') return 'TALIB LEARNING PORTAL';
  if (g === 'female') return 'TALIBAT LEARNING PORTAL';
  return orgId === DEFAULT_ORGANIZATION_ID ? 'TALIBAT LEARNING PORTAL' : 'STUDENT LEARNING PORTAL';
}

export function getStudentRoleBadgeTag(gender?: string | null, orgId?: string | null): string {
  const g = normalizeGender(gender);
  if (g === 'male') return 'TALIB • STUDENT';
  if (g === 'female') return 'TALIBA • STUDENT';
  return orgId === DEFAULT_ORGANIZATION_ID ? 'TALIBA • STUDENT' : 'STUDENT • LEARNER';
}

export function getTeacherRoleBadgeTag(gender?: string | null, orgId?: string | null): string {
  const g = normalizeGender(gender);
  if (g === 'male') return 'USTAADH • FACULTY';
  if (g === 'female') return 'USTAADHA • FACULTY';
  return orgId === DEFAULT_ORGANIZATION_ID ? 'USTAADHA • FACULTY' : 'FACULTY • TEACHER';
}

export function getRenameProfileTitle(gender?: string | null, orgId?: string | null): string {
  const g = normalizeGender(gender);
  if (g === 'male') return 'طالب کا نام تبدیل کریں';
  if (g === 'female') return 'طالبہ کا نام تبدیل کریں';
  return orgId === DEFAULT_ORGANIZATION_ID ? 'طالبہ کا نام تبدیل کریں' : 'اپنا نام تبدیل کریں';
}

export function getCurrentHijriYearLabel(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { year: 'numeric' }).formatToParts(date);
    const yearPart = parts.find((p) => p.type === 'year')?.value;
    if (yearPart && /^\d{4}$/.test(yearPart)) {
      return `${yearPart} AH`;
    }
  } catch {
    // Fallback if Intl islamic calendar is unavailable on older JS runtimes
  }
  const approxHijriYear = Math.round(((date.getFullYear() - 622) * 33) / 32);
  return `${approxHijriYear} AH`;
}
