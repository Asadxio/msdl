import type { UserProfile } from '@/context/AuthContext';
import { hasSuperAdminAuthority } from '@/lib/founderPolicy';
import { hasPermission, type Permission } from '@/lib/rbac';
import { normalizeRole } from '@/lib/roles';

export interface RouteAuthorizationResult {
  allowed: boolean;
  redirectTo?: string;
  reason?: string;
}

const PUBLIC_UTILITY_EXACT_PATHS = new Set([
  '/guest-tools',
  '/guest-quiz',
  '/quran',
  '/quran-reader',
  '/prayer-times',
  '/qibla',
  '/hadith',
  '/duas',
  '/tasbeeh',
  '/six-kalmas',
  '/asma-ul-husna',
  '/asma-un-nabi',
  '/islamic-dashboard',
  '/islamic-calendar',
  '/ramadan',
  '/salah-guide',
  '/azaan-audio',
  '/zakat',
  '/wirasat',
  '/umrah-hajj',
  '/muhasabah',
  '/taharat-tracker',
  '/nearby-masjids',
  '/islamic-radio',
  '/flashcards',
  '/hadeeth-enc',
  '/islamhouse-library',
  '/halal-checker',
]);

const PUBLIC_UTILITY_PREFIXES = ['/hadith/', '/duas/', '/asma-ul-husna/'];

const TEACHER_WORKSPACE_ROUTES = new Set([
  '/teacher',
  '/teacher/students',
  '/teacher/lessons',
  '/teacher/assignments',
  '/teacher/progress',
]);

const TEACHER_WORKSPACE_PREFIXES = [
  '/teacher/students/',
  '/teacher/lessons/',
  '/teacher/assignments/',
  '/teacher/progress/',
];

/**
 * Single source of truth for offline/personal Islamic tools that any Indian Muslim
 * (guest, pending, or unverified user) can use without logging in or joining a madrasa.
 */
export function isPublicUtilityPath(pathname: string): boolean {
  const cleanPath = String(pathname || '').split('?')[0].replace(/\/+$/, '') || '/';
  if (PUBLIC_UTILITY_EXACT_PATHS.has(cleanPath)) return true;
  return PUBLIC_UTILITY_PREFIXES.some((prefix) => cleanPath.startsWith(prefix));
}

/**
 * Detailed Route Permission Matrix for MSLB.
 * Maps exact route patterns to required roles or permissions.
 */
export function evaluateRouteAuthorization(
  pathname: string,
  user: { uid: string; email?: string | null; emailVerified?: boolean; customClaims?: Record<string, unknown> } | null,
  profile: UserProfile | null,
  activeOrgStatus?: 'active' | 'trial' | 'suspended' | 'archived' | null
): RouteAuthorizationResult {
  const cleanPath = pathname.split('?')[0].replace(/\/+$/, '') || '/';
  const isSuperAdmin = hasSuperAdminAuthority({
    emailVerified: user?.emailVerified,
    customClaims: user?.customClaims ?? null,
    profileRole: profile?.role,
    profileStatus: profile?.status,
  });
  const userRole = isSuperAdmin ? 'super_admin' : normalizeRole(profile?.role);
  const isApproved = profile?.status === 'approved' || isSuperAdmin;

  // 1. Guest Routes — Allowed for non-authenticated users
  const isUtilityRoute = isPublicUtilityPath(cleanPath);

  const isGuestRoute =
    cleanPath.startsWith('/auth') ||
    cleanPath === '/select-madrasa' ||
    cleanPath === '/register-madrasa' ||
    cleanPath === '/join' ||
    cleanPath.startsWith('/join/') ||
    cleanPath.startsWith('/onboarding') ||
    cleanPath === '/verify-sanad' ||
    cleanPath === '/terms' ||
    cleanPath === '/privacy' ||
    cleanPath === '/community-guidelines' ||
    cleanPath === '/data-privacy' ||
    isUtilityRoute;

  if (!user) {
    if (isGuestRoute) return { allowed: true };
    if (cleanPath === '/' || cleanPath === '/more' || cleanPath === '/(tabs)') {
      return { allowed: false, redirectTo: '/guest-tools', reason: 'guest-daily-hub' };
    }
    return { allowed: false, redirectTo: '/auth/login', reason: 'unauthenticated' };
  }

  // 2. Lifecycle Status & Email Verification Entrapment (pending, rejected, suspended, deactivated, unverified)
  // Google Play policy requires users in ANY account state to remain able to access Privacy & Account Deletion.
  const isAccountAccessSelfService =
    cleanPath === '/data-privacy' ||
    cleanPath === '/privacy' ||
    cleanPath === '/terms' ||
    cleanPath === '/community-guidelines';

  if (profile?.status === 'rejected') {
    if (cleanPath === '/auth/pending' || isAccountAccessSelfService) return { allowed: true };
    return { allowed: false, redirectTo: '/auth/pending?state=rejected', reason: 'account-rejected' };
  }

  if (profile?.status === 'suspended') {
    if (cleanPath === '/auth/pending' || isAccountAccessSelfService) return { allowed: true };
    return { allowed: false, redirectTo: '/auth/pending?state=suspended', reason: 'account-suspended' };
  }

  if (profile?.status === 'deactivated') {
    if (cleanPath === '/auth/pending' || isAccountAccessSelfService) return { allowed: true };
    return { allowed: false, redirectTo: '/auth/pending?state=deactivated', reason: 'account-deactivated' };
  }

  if (user.emailVerified === false && !isSuperAdmin) {
    if (
      cleanPath === '/auth/pending' ||
      cleanPath === '/auth/change-email' ||
      cleanPath === '/auth/verify-redirect' ||
      cleanPath === '/register-madrasa' ||
      cleanPath === '/join' ||
      cleanPath.startsWith('/join/') ||
      cleanPath === '/legal-gate' ||
      isAccountAccessSelfService ||
      isUtilityRoute
    ) {
      return { allowed: true };
    }
    return { allowed: false, redirectTo: '/auth/pending?state=verify-email', reason: 'email-verification-required' };
  }

  if (profile?.status === 'pending' && !isSuperAdmin) {
    if (cleanPath === '/auth/pending' || cleanPath === '/join' || cleanPath.startsWith('/join/') || isAccountAccessSelfService || isUtilityRoute) {
      return { allowed: true };
    }
    return { allowed: false, redirectTo: '/auth/pending?state=pending', reason: 'approval-pending' };
  }

  // 3. Authenticated user trying to access login/signup
  if (cleanPath === '/auth/login' || cleanPath === '/auth/signup') {
    return { allowed: false, redirectTo: '/', reason: 'already-authenticated' };
  }

  // 4. Platform Super Admin Route — /admin/organizations
  if (cleanPath === '/admin/organizations') {
    if (userRole === 'super_admin' || isSuperAdmin) {
      return { allowed: true };
    }
    return {
      allowed: false,
      redirectTo: '/unauthorized?required=super_admin',
      reason: 'super-admin-required',
    };
  }

  // 5. Security & Audit Routes — /admin/security, /admin/telemetry, /admin/analytics
  if (cleanPath === '/admin/security' || cleanPath === '/admin/telemetry') {
    if (isSuperAdmin || hasPermission(profile, 'admin.analytics.read') || userRole === 'super_admin' || userRole === 'admin') {
      return { allowed: true };
    }
    return { allowed: false, redirectTo: '/unauthorized?required=admin', reason: 'analytics-read-required' };
  }

  // 6. Moderation Route — /admin/moderation
  if (cleanPath === '/admin/moderation') {
    if (isSuperAdmin || userRole === 'moderator' || userRole === 'admin' || userRole === 'super_admin') {
      return { allowed: true };
    }
    return { allowed: false, redirectTo: '/unauthorized?required=moderator', reason: 'moderator-required' };
  }

  // 7. General Admin Routes — /admin/*
  if (cleanPath.startsWith('/admin/')) {
    if (isSuperAdmin || userRole === 'admin' || userRole === 'super_admin') {
      return { allowed: true };
    }
    return { allowed: false, redirectTo: '/unauthorized?required=admin', reason: 'admin-required' };
  }

  // 8. Fatawa Management — /fatawa/manage
  if (cleanPath === '/fatawa/manage') {
    if (isSuperAdmin || userRole === 'admin' || userRole === 'super_admin' || userRole === 'teacher') {
      return { allowed: true };
    }
    return { allowed: false, redirectTo: '/unauthorized?required=teacher', reason: 'teacher-required' };
  }

  // 9. Teacher Workspace Routes (keep public /teacher/[id] profile open to approved students)
  const isTeacherWorkspaceRoute =
    TEACHER_WORKSPACE_ROUTES.has(cleanPath) ||
    TEACHER_WORKSPACE_PREFIXES.some((prefix) => cleanPath.startsWith(prefix));
  if (isTeacherWorkspaceRoute) {
    if (
      isSuperAdmin ||
      userRole === 'teacher' ||
      userRole === 'assistant_teacher' ||
      userRole === 'admin' ||
      userRole === 'super_admin'
    ) {
      return { allowed: true };
    }
    return { allowed: false, redirectTo: '/unauthorized?required=teacher', reason: 'teacher-required' };
  }

  // All other screens allowed
  return { allowed: true };
}
