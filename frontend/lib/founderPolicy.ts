/**
 * Founder / Platform Super-Admin Policy Helpers
 *
 * Security authority MUST come from server-verified Firebase Custom Claims
 * (`super_admin: true`, `role: 'super_admin'`) and/or Firestore server-controlled
 * `users/{uid}.role === 'super_admin'` with verified email.
 *
 * Hardcoded email checks are retained ONLY as @deprecated display/transition helpers
 * and must NEVER be used to auto-grant privileges or write elevated roles from the client.
 */

/** @deprecated Rely on Custom Claims (`super_admin`) and verified profile role instead. */
export const OWNER_EMAIL = 'sumraftm@gmail.com';

/** @deprecated Rely on Custom Claims (`super_admin`) and verified profile role instead. */
export const FOUNDER_EMAILS = [
  'sumraftm@gmail.com',
  'xioasad@gmail.com',
];

/** @deprecated Do not use for authorization decisions; inspect claims/role instead. */
export function isOwnerEmail(email?: string | null): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return clean === OWNER_EMAIL || FOUNDER_EMAILS.includes(clean);
}

/** @deprecated Do not use for authorization decisions; inspect claims/role instead. */
export function isFounderEmail(email?: string | null): boolean {
  if (!email) return false;
  return FOUNDER_EMAILS.includes(email.trim().toLowerCase());
}

/**
 * Authoritative client-side check for UI display / route gating.
 * Requires verified super_admin Custom Claim OR active server-stored `super_admin` role
 * on an email-verified account.
 */
export function hasSuperAdminAuthority(params: {
  emailVerified?: boolean;
  customClaims?: Record<string, unknown> | null;
  profileRole?: string | null;
  profileStatus?: string | null;
}): boolean {
  if (params.emailVerified === false) return false;
  const status = String(params.profileStatus || 'approved').trim().toLowerCase();
  if (['suspended', 'deactivated', 'rejected', 'deleted'].includes(status)) {
    return false;
  }
  const hasClaim =
    params.customClaims?.super_admin === true &&
    params.customClaims?.role === 'super_admin';
  const hasDocRole =
    params.profileRole === 'super_admin' &&
    (status === 'approved' || status === 'active');
  return hasClaim || hasDocRole;
}
