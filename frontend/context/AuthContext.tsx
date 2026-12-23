import React, { createContext, useContext, useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithCredential,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  sendEmailVerification,
  User,
  updateEmail,
  updateProfile,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reload,
  multiFactor,
} from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import {
  collection, doc, getDoc, getDocs, increment, limit, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { auth, db, functions } from '@/lib/firebase';
import { isLikelyOffline, normalizeFirebaseError, withTimeout } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { startupLog } from '@/lib/startup';
import { normalizeRole, type AppRole, type OnboardingRole } from '@/lib/roles';
import { hasSuperAdminAuthority } from '@/lib/founderPolicy';
import { getActiveOrganizationIdSync, setActiveOrganizationId, shouldAutoApproveVerifiedStudent, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import {
  markSignupCompleted,
  markVerificationEmailSent,
  trackEmailVerificationError,
} from '@/lib/emailVerificationAnalytics';
import { trackEvent } from '@/lib/analytics';
import { sendPasswordResetEmailWithFallback, sendVerificationEmailWithFallback } from '@/lib/emailVerificationSettings';
import { signInWithGoogleNative, signOutGoogleNative } from '@/lib/googleAuth';
import { dispatchWelcomeNotification } from '@/lib/notifications';
import { LEGAL_DOCS } from '@/lib/legal';

const AUTH_STARTUP_WATCHDOG_MS = 5000;
const PROFILE_LOOKUP_TIMEOUT_MS = 8000;
const PROFILE_CACHE_TIMEOUT_MS = 1200;

export type UserProfile = {
  uid?: string;
  name: string;
  email: string;
  role: AppRole;
  status: 'pending' | 'approved' | 'deactivated' | 'rejected' | 'suspended';
  phone?: string;
  photo_url?: string;
  avatar?: string;
  referral_code?: string;
  referral_count?: number;
  founder?: boolean;
  organization_id?: string;
  gender?: 'male' | 'female' | 'unspecified';
  is_minor?: boolean;
  age_bracket?: string;
  guardian_name?: string;
  guardian_phone?: string;
  name_updated_at?: any;
};

export type ProfileIssue = 'missing_profile_document' | 'profile_incomplete' | 'role_missing' | null;

export type ChangeEmailResult = {
  error: string | null;
  code?: string;
  email?: string;
};

export type GoogleSignInResult = {
  error: string | null;
  cancelled?: boolean;
  needsProfileCompletion?: boolean;
  code?: string;
};

export type CompleteGoogleProfileInput = {
  name: string;
  gender: 'male' | 'female';
  phone: string;
  is_minor: boolean;
  age_bracket: string;
  guardian_name?: string;
  guardian_phone?: string;
  whatsapp_consent: boolean;
  organization_id?: string;
  teacher_code?: string;
};

type AuthContextType = {
  user: User | null;
  profile: UserProfile | null;
  profileIssue: ProfileIssue;
  authLoading: boolean;
  emailVerified: boolean;
  needsGoogleProfileCompletion: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signInWithGoogle: () => Promise<GoogleSignInResult>;
  completeGoogleProfile: (input: CompleteGoogleProfileInput) => Promise<{ error: string | null; teacherWarning?: string }>;
  signUp: (
    name: string,
    email: string,
    password: string,
    role: OnboardingRole,
    referralCode?: string,
    complianceData?: {
      is_minor?: boolean;
      age_bracket?: string;
      guardian_name?: string;
      guardian_phone?: string;
      phone?: string;
      whatsapp_consent?: boolean;
      organization_id?: string;
      gender?: 'male' | 'female';
    }
  ) => Promise<string | null>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  resendVerification: () => Promise<string | null>;
  changeEmailAddress: (newEmail: string, currentPassword?: string) => Promise<ChangeEmailResult>;
  updateProfileName: (newName: string) => Promise<{ success: boolean; error?: string }>;
  resetPassword: (email: string) => Promise<string | null>;
  refreshUser: () => Promise<boolean>;
  profileOffline: boolean;
  customClaims: Record<string, any> | null;
  hasSuperAdminClaim: boolean;
  hasMfaEnrolled: boolean;
  refreshClaims: () => Promise<void>;
  showSignupVerificationPrompt: boolean;
  signupVerificationFlowActive: boolean;
  acknowledgeSignupVerificationPrompt: () => void;
  setExternalSignupInProgress: (inFlight: boolean) => void;
};

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  profileIssue: null,
  authLoading: true,
  emailVerified: false,
  needsGoogleProfileCompletion: false,
  signIn: async () => null,
  signInWithGoogle: async () => ({ error: null }),
  completeGoogleProfile: async () => ({ error: null }),
  signUp: async () => null,
  signOut: async () => {},
  refreshProfile: async () => {},
  resendVerification: async () => null,
  changeEmailAddress: async () => ({ error: 'Not signed in' }),
  updateProfileName: async () => ({ success: false, error: 'Not signed in' }),
  resetPassword: async () => null,
  refreshUser: async () => false,
  profileOffline: false,
  customClaims: null,
  hasSuperAdminClaim: false,
  hasMfaEnrolled: false,
  refreshClaims: async () => {},
  showSignupVerificationPrompt: false,
  signupVerificationFlowActive: false,
  acknowledgeSignupVerificationPrompt: () => {},
  setExternalSignupInProgress: () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

function generateReferralCode(name: string): string {
  const prefix = name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'USER';
  return `${prefix}${Math.floor(1000 + Math.random() * 9000)}`;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileIssue, setProfileIssue] = useState<ProfileIssue>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profileOffline, setProfileOffline] = useState(false);
  const [customClaims, setCustomClaims] = useState<Record<string, any> | null>(null);
  const [hasMfaEnrolled, setHasMfaEnrolled] = useState(false);
  const [showSignupVerificationPrompt, setShowSignupVerificationPrompt] = useState(false);
  const [signupVerificationFlowActive, setSignupVerificationFlowActive] = useState(false);
  const [needsGoogleProfileCompletion, setNeedsGoogleProfileCompletion] = useState(false);
  const needsGoogleProfileCompletionRef = useRef(false);
  const claimsSyncAttemptedRef = useRef<string | null>(null);

  const updateNeedsGoogleProfileCompletion = useCallback((value: boolean) => {
    needsGoogleProfileCompletionRef.current = value;
    setNeedsGoogleProfileCompletion(value);
  }, []);

  const emailVerified = user?.emailVerified ?? false;
  const hasSuperAdminClaim = Boolean(
    emailVerified &&
      customClaims?.super_admin === true &&
      customClaims?.role === 'super_admin'
  );
  const getProfileCacheKey = (uid: string) => `profile_cache_${uid}`;
  const getVerificationResendKey = (uid: string) => `verification_resend_${uid}`;


  const validateProfileData = (
    raw: any,
    uid: string,
    source: string,
    tokenClaims?: Record<string, any> | null,
    isEmailVerified?: boolean
  ): { profile: UserProfile; issue: ProfileIssue } => {
    const rawRole = raw?.role;
    const rawStatus = String(raw?.status || '').trim().toLowerCase();
    const rawEmail = String(raw?.email || '').trim().toLowerCase();

    const validStatuses: UserProfile['status'][] = ['pending', 'approved', 'deactivated', 'rejected', 'suspended'];
    const status: UserProfile['status'] = validStatuses.includes(rawStatus as UserProfile['status'])
      ? (rawStatus as UserProfile['status'])
      : (rawStatus === 'active' ? 'approved' : 'pending');

    const hasVerifiedSuperClaim = Boolean(
      isEmailVerified &&
        tokenClaims?.super_admin === true &&
        tokenClaims?.role === 'super_admin' &&
        (status === 'approved')
    );

    const role = hasVerifiedSuperClaim ? 'super_admin' : normalizeRole(rawRole, source);

    const profileData = {
      ...(raw as UserProfile),
      uid: raw?.uid || uid,
      name: String(raw?.name || '').trim() || (role === 'super_admin' ? 'Administrator' : ''),
      email: rawEmail,
      role,
      status,
    } as UserProfile;

    let issue: ProfileIssue = null;
    if (!hasVerifiedSuperClaim) {
      if (!rawRole || role !== String(rawRole).trim().toLowerCase()) issue = 'role_missing';
      if (!profileData.name || !profileData.email || !rawStatus || (status !== rawStatus && rawStatus !== 'active')) {
        issue = issue || 'profile_incomplete';
      }
    }
    return { profile: profileData, issue };
  };

  const parseCachedProfile = (raw: string | null, source: string): UserProfile | null => {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as UserProfile;
      return { ...parsed, role: normalizeRole((parsed as any)?.role, source) } as UserProfile;
    } catch (err) {
      logger.warn('Ignoring invalid cached profile:', err);
      return null;
    }
  };

  const readCachedProfile = async (uid: string, source: string): Promise<UserProfile | null> => {
    try {
      const cached = await withTimeout(AsyncStorage.getItem(getProfileCacheKey(uid)), PROFILE_CACHE_TIMEOUT_MS);
      return parseCachedProfile(cached, source);
    } catch (err) {
      logger.warn('Cached profile read timed out or failed:', err);
      return null;
    }
  };

  const applyCachedProfile = async (uid: string, source: string): Promise<boolean> => {
    const cachedProfile = await readCachedProfile(uid, source);
    if (!cachedProfile) return false;
    setProfile(cachedProfile);
    setProfileIssue(null);
    setProfileOffline(true);
    return true;
  };

  const loadTokenState = useCallback(async (firebaseUser: User | null, forceRefresh = false) => {
    if (!firebaseUser) {
      setCustomClaims(null);
      setHasMfaEnrolled(false);
      return null;
    }
    try {
      const mfaFactors = typeof multiFactor === 'function' ? multiFactor(firebaseUser)?.enrolledFactors : undefined;
      setHasMfaEnrolled(Array.isArray(mfaFactors) && mfaFactors.length > 0);
    } catch {
      setHasMfaEnrolled(false);
    }
    try {
      const result = await firebaseUser.getIdTokenResult(forceRefresh);
      const claims = (result?.claims || {}) as Record<string, any>;
      setCustomClaims(claims);
      return claims;
    } catch {
      return null;
    }
  }, []);

  const refreshClaims = useCallback(async () => {
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) return;
    try {
      const fn = httpsCallable(functions, 'refreshMyPrivilegedClaims');
      await fn({});
      await loadTokenState(currentUser, true);
    } catch {
      // Non-fatal if offline or callable unavailable
    }
  }, [loadTokenState]);

  const fetchProfile = async (uid: string) => {
    try {
      const snap = await withTimeout(getDoc(doc(db, 'users', uid)), PROFILE_LOOKUP_TIMEOUT_MS);
      if (snap.exists()) {
        const claims = await loadTokenState(auth.currentUser, false);
        const { profile: nextProfile, issue } = validateProfileData(
          snap.data(),
          uid,
          'auth.fetchProfile',
          claims,
          Boolean(auth.currentUser?.emailVerified)
        );
        setProfile(nextProfile);
        setProfileIssue(issue);
        setProfileOffline(false);
        const isPlatformSupervisor = hasSuperAdminAuthority({
          emailVerified: auth.currentUser?.emailVerified,
          customClaims: claims,
          profileRole: nextProfile.role,
          profileStatus: nextProfile.status,
        });
        if (!isPlatformSupervisor) {
          const orgIdToSync = nextProfile?.organization_id || DEFAULT_ORGANIZATION_ID;
          void setActiveOrganizationId(orgIdToSync).catch(() => {});
        }
        await AsyncStorage.setItem(getProfileCacheKey(uid), JSON.stringify(nextProfile)).catch(() => {});
      } else {
        if (isSigningUpRef.current || needsGoogleProfileCompletionRef.current) {
          logger.info('[AuthContext] fetchProfile skipped auto-heal because signup/profile completion is in-flight for uid:', uid);
          return;
        }
        const currentUser = auth.currentUser;
        if (currentUser && currentUser.uid === uid) {
          const isGoogleAccount = Array.isArray(currentUser.providerData)
            && currentUser.providerData.some((p) => p?.providerId === 'google.com');
          if (isGoogleAccount) {
            const claims = await loadTokenState(currentUser, false);
            const hasSuperClaim = Boolean(
              currentUser.emailVerified && claims?.super_admin === true && claims?.role === 'super_admin'
            );
            if (!hasSuperClaim) {
              updateNeedsGoogleProfileCompletion(true);
              setProfile(null);
              setProfileIssue(null);
              setProfileOffline(false);
              return;
            }
          }
          try {
            const fallbackName = currentUser.displayName || (currentUser.email?.split('@')[0] || 'طالبہ');
            const safeEmail = (currentUser.email || '').trim().toLowerCase();
            const isVerified = Boolean(currentUser.emailVerified);
            const fallbackOrgId = getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID;
            await currentUser.getIdToken(true).catch(() => {});
            
            await setDoc(doc(db, 'users', uid), {
              name: fallbackName,
              email: safeEmail,
              role: 'student',
              status: 'pending',
              organization_id: fallbackOrgId,
              referral_code: generateReferralCode(fallbackName),
              referred_by: null,
              referral_count: 0,
              last_login_at: serverTimestamp(),
              created_at: serverTimestamp(),
              is_minor: false,
              age_bracket: '18_plus',
            });
            const shouldAutoApprove = isVerified ? await shouldAutoApproveVerifiedStudent(fallbackOrgId) : false;
            if (shouldAutoApprove) {
              await updateDoc(doc(db, 'users', uid), {
                status: 'approved',
                updated_at: serverTimestamp(),
              }).catch(() => {});
            }
            await setDoc(doc(db, 'public_profiles', uid), {
              uid,
              name: fallbackName,
              role: 'student',
              status: shouldAutoApprove ? 'approved' : 'pending',
              organization_id: fallbackOrgId,
              searchable: shouldAutoApprove,
              is_active: shouldAutoApprove,
              photo_url: '',
              avatar: 'person',
              updated_at: serverTimestamp(),
            }, { merge: true }).catch(() => {});
            
            const healedProfile: UserProfile = {
              uid,
              name: fallbackName,
              email: safeEmail,
              role: 'student',
              status: shouldAutoApprove ? 'approved' : 'pending',
              organization_id: fallbackOrgId,
            };
            setProfile(healedProfile);
            setProfileIssue(null);
            setProfileOffline(false);
            await AsyncStorage.setItem(getProfileCacheKey(uid), JSON.stringify(healedProfile)).catch(() => {});
            return;
          } catch (healErr) {
            logger.warn('[AuthContext] fetchProfile self-heal note:', healErr);
          }
        }
        setProfile(null);
        setProfileIssue('missing_profile_document');
        setProfileOffline(false);
        trackEvent('missing_profile_document', { uid, timestamp: Date.now(), source: 'fetchProfile', platform: Platform.OS }, `missing-profile-${uid}-${Date.now()}`);
        await AsyncStorage.removeItem(getProfileCacheKey(uid)).catch(() => {});
      }
    } catch (err) {
      logger.warn('Failed to fetch profile:', err);
      const usedCache = await applyCachedProfile(uid, 'auth.cachedProfile');
      if (!usedCache) {
        setProfile(null);
        // Do not falsely report missing_profile_document on transient network/permission errors.
        setProfileOffline(isLikelyOffline(err));
      }
    }
  };

  const syncPublicProfile = async (uid: string, nextProfile: UserProfile) => {
    const resolvedOrgId = nextProfile.organization_id || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID;
    await setDoc(doc(db, 'public_profiles', uid), {
      uid,
      name: nextProfile.name || 'User',
      role: nextProfile.role,
      status: nextProfile.status,
      organization_id: resolvedOrgId,
      searchable: nextProfile.status === 'approved',
      is_active: nextProfile.status === 'approved',
      photo_url: nextProfile.photo_url || '',
      avatar: nextProfile.avatar || 'person',
      updated_at: serverTimestamp(),
    }, { merge: true }).catch(() => {});
  };

  const refreshProfile = async () => {
    if (user) {
      await fetchProfile(user.uid);
    }
  };

  const refreshUser = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    try {
      await auth.currentUser.reload();
      if (auth.currentUser.emailVerified) {
        try {
          await auth.currentUser.getIdToken(true);
        } catch {}
      }
      logger.info('Auth user refreshed', { uid: auth.currentUser.uid, emailVerified: auth.currentUser.emailVerified });
      setUser({ ...auth.currentUser, emailVerified: auth.currentUser.emailVerified } as User);
      return true;
    } catch (err) {
      logger.error('Failed to refresh auth user:', err);
      return false;
    }
  };

  const authStartupCompletedRef = useRef(false);
  const authLoaderClearReasonRef = useRef<string | null>(null);
  const isSigningUpRef = useRef(false);
  const setExternalSignupInProgress = useCallback((inFlight: boolean) => {
    isSigningUpRef.current = inFlight;
  }, []);

  useEffect(() => {
    let mounted = true;
    let profileUnsub: (() => void) | null = null;
    let authUnsub: (() => void) | null = null;

    startupLog('Auth provider mounted', { authLoadingInitial: true });

    // ─── Fresh-install guard ─────────────────────────────────────────────────
    // Android AccountManager keeps Firebase credentials even after an uninstall.
    // We detect the very first launch after install and if ANY old user session
    // is restored, we force sign-out immediately so the login screen is displayed.
    const INSTALL_SENTINEL = 'MSLB_INSTALLED_v3';
    let isFreshInstall = false;

    const clearAuthLoader = (reason: string) => {
      if (!mounted) return;
      authStartupCompletedRef.current = true;
      if (!authLoaderClearReasonRef.current) {
        authLoaderClearReasonRef.current = reason;
        startupLog('Loader cleared', { reason });
      }
      setAuthLoading(false);
    };

    startupLog('Auth startup watchdog scheduled', { timeoutMs: AUTH_STARTUP_WATCHDOG_MS });
    const watchdog = setTimeout(() => {
      if (!mounted || authStartupCompletedRef.current) return;
      logger.warn('Auth startup watchdog elapsed; continuing with cached/offline state');
      startupLog('Auth startup watchdog fired', { timeoutMs: AUTH_STARTUP_WATCHDOG_MS, hasCurrentUser: Boolean(auth.currentUser?.uid) });
      const currentUser = auth.currentUser;
      setUser(currentUser ?? null);
      clearAuthLoader('watchdog');
      if (currentUser?.uid) {
        setProfileOffline(true);
        applyCachedProfile(currentUser.uid, 'auth.watchdogCachedProfile').catch(() => {});
      } else {
        setProfile(null);
        setProfileIssue(null);
      }
    }, AUTH_STARTUP_WATCHDOG_MS);

    void (async () => {
      try {
        const sentinel = await AsyncStorage.getItem(INSTALL_SENTINEL);
        if (sentinel === null) {
          isFreshInstall = true;
          await AsyncStorage.setItem(INSTALL_SENTINEL, '1').catch(() => {});
          startupLog('Fresh install detected: marked for forced sign-out of any restored session');
        }
      } catch {
        // Continue normally
      }

      try {
        authUnsub = onAuthStateChanged(auth, async (firebaseUser) => {
          startupLog('Auth restored', { hasUser: Boolean(firebaseUser?.uid), emailVerified: Boolean(firebaseUser?.emailVerified) });

          // On fresh install, discard any restored background credential
          if (firebaseUser && isFreshInstall) {
            isFreshInstall = false;
            startupLog('Fresh install: signing out restored background user session');
            try {
              await firebaseSignOut(auth);
            } catch {}
            setUser(null);
            setProfile(null);
            clearTimeout(watchdog);
            clearAuthLoader('fresh-install-signout');
            return;
          }

          try {
            if (profileUnsub) {
              profileUnsub();
              profileUnsub = null;
            }
            setUser(firebaseUser);
            setProfileOffline(false);
            if (firebaseUser) {
              const tokenClaims = await loadTokenState(firebaseUser, false);
              const usedCachedProfile = await applyCachedProfile(firebaseUser.uid, 'auth.cachedRealtime');
              startupLog('Cached profile lookup complete', { usedCache: usedCachedProfile });
              profileUnsub = onSnapshot(doc(db, 'users', firebaseUser.uid), async (snap) => {
                setProfileOffline(Boolean(snap.metadata.fromCache && !snap.metadata.hasPendingWrites));
                if (!snap.exists()) {
                  startupLog('Profile loaded', { exists: false, fromCache: snap.metadata.fromCache });
                  if (isSigningUpRef.current || needsGoogleProfileCompletionRef.current) {
                    startupLog('Profile document missing while signUp/Google onboarding is in-flight; skipping auto-heal');
                    return;
                  }
                  const isGoogleAccount = Array.isArray(firebaseUser.providerData)
                    && firebaseUser.providerData.some((p) => p?.providerId === 'google.com');
                  if (isGoogleAccount) {
                    const hasSuperClaim = Boolean(
                      firebaseUser.emailVerified && tokenClaims?.super_admin === true && tokenClaims?.role === 'super_admin'
                    );
                    if (!hasSuperClaim) {
                      updateNeedsGoogleProfileCompletion(true);
                      setProfile(null);
                      setProfileIssue(null);
                      return;
                    }
                  }
                  try {
                    const fallbackName = firebaseUser.displayName || (firebaseUser.email?.split('@')[0] || 'طالبہ');
                    const safeEmail = (firebaseUser.email || '').trim().toLowerCase();
                    const isVerified = Boolean(firebaseUser.emailVerified);
                    const fallbackOrgId = getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID;
                    logger.info('[AuthContext] Auto-healing missing user profile in snapshot for:', firebaseUser.uid);
                    await firebaseUser.getIdToken(true).catch(() => {});

                    await setDoc(doc(db, 'users', firebaseUser.uid), {
                      name: fallbackName,
                      email: safeEmail,
                      role: 'student',
                      status: 'pending',
                      organization_id: fallbackOrgId,
                      referral_code: generateReferralCode(fallbackName),
                      referred_by: null,
                      referral_count: 0,
                      last_login_at: serverTimestamp(),
                      created_at: serverTimestamp(),
                      is_minor: false,
                      age_bracket: '18_plus',
                    });
                    const shouldAutoApprove = isVerified ? await shouldAutoApproveVerifiedStudent(fallbackOrgId) : false;
                    if (shouldAutoApprove) {
                      await updateDoc(doc(db, 'users', firebaseUser.uid), {
                        status: 'approved',
                        updated_at: serverTimestamp(),
                      }).catch(() => {});
                    }
                    await setDoc(doc(db, 'public_profiles', firebaseUser.uid), {
                      uid: firebaseUser.uid,
                      name: fallbackName,
                      role: 'student',
                      status: shouldAutoApprove ? 'approved' : 'pending',
                      organization_id: fallbackOrgId,
                      searchable: shouldAutoApprove,
                      is_active: shouldAutoApprove,
                      photo_url: '',
                      avatar: 'person',
                      updated_at: serverTimestamp(),
                    }, { merge: true }).catch(() => {});
                    return;
                  } catch (healErr) {
                    logger.error('[AuthContext] Failed to auto-heal student profile:', healErr);
                  }
                  setProfile(null);
                  setProfileIssue('missing_profile_document');
                  trackEvent('missing_profile_document', { uid: firebaseUser.uid, timestamp: Date.now(), source: 'snapshot', platform: Platform.OS }, `missing-profile-${firebaseUser.uid}-${Date.now()}`);
                  await AsyncStorage.removeItem(getProfileCacheKey(firebaseUser.uid)).catch(() => {});
                  return;
                }
                const { profile: nextProfile, issue } = validateProfileData(
                  snap.data(),
                  firebaseUser.uid,
                  'auth.snapshotProfile',
                  tokenClaims,
                  Boolean(firebaseUser.emailVerified)
                );
                startupLog('Profile loaded', { exists: true, status: nextProfile.status, role: nextProfile.role, issue, fromCache: snap.metadata.fromCache });

                if (nextProfile.status === 'approved' && !firebaseUser.emailVerified) {
                  try {
                    await firebaseUser.reload();
                    await firebaseUser.getIdToken(true);
                    setUser({ ...firebaseUser, emailVerified: firebaseUser.emailVerified } as User);
                  } catch (reloadErr) {
                    // Non-fatal — cached token will still be used
                  }
                }

                // Sync authoritative server Custom Claims once when privileged role does not match token claims
                if (
                  firebaseUser.emailVerified &&
                  (nextProfile.role === 'super_admin' || nextProfile.role === 'admin') &&
                  nextProfile.status === 'approved' &&
                  claimsSyncAttemptedRef.current !== firebaseUser.uid &&
                  (tokenClaims?.role !== nextProfile.role ||
                    Boolean(tokenClaims?.super_admin) !== (nextProfile.role === 'super_admin'))
                ) {
                  claimsSyncAttemptedRef.current = firebaseUser.uid;
                  void refreshClaims();
                }

                // After email verification detected — respect campus auto_approve_verified_students policy
                if (firebaseUser.emailVerified && nextProfile.status === 'pending' && nextProfile.role === 'student') {
                  try {
                    const resolvedOrgId = nextProfile.organization_id || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID;
                    const shouldAutoApprove = await shouldAutoApproveVerifiedStudent(resolvedOrgId);
                    if (shouldAutoApprove) {
                      await firebaseUser.getIdToken(true);
                      await updateDoc(doc(db, 'users', firebaseUser.uid), {
                        status: 'approved',
                        updated_at: serverTimestamp(),
                      });
                      // Also update public_profiles
                      await setDoc(doc(db, 'public_profiles', firebaseUser.uid), {
                        uid: firebaseUser.uid,
                        name: nextProfile.name || firebaseUser.displayName || 'Student',
                        role: nextProfile.role,
                        status: 'approved',
                        organization_id: resolvedOrgId,
                        searchable: true,
                        is_active: true,
                        updated_at: serverTimestamp(),
                      }, { merge: true }).catch(() => {});
                      nextProfile.status = 'approved';
                      void dispatchWelcomeNotification(firebaseUser.uid, nextProfile.name, undefined, resolvedOrgId).catch(() => {});
                    }
                  } catch (e) {
                    // Non-fatal; user can re-login to retry
                  }
                }

                setProfile((prev) => {
                  if (prev && JSON.stringify(prev) === JSON.stringify(nextProfile)) {
                    return prev;
                  }
                  return nextProfile;
                });
                updateNeedsGoogleProfileCompletion(false);
                setProfileIssue(issue);
                await AsyncStorage.setItem(getProfileCacheKey(firebaseUser.uid), JSON.stringify(nextProfile)).catch(() => {});
                if (firebaseUser.emailVerified && nextProfile.status === 'approved') {
                  await syncPublicProfile(firebaseUser.uid, nextProfile);
                }
              }, async (err) => {
                logger.warn('Profile realtime listener failed:', err);
                startupLog('Profile listener failed', { message: String((err as any)?.message || err) });
                setProfileOffline(true);
                await fetchProfile(firebaseUser.uid);
              });
            } else {
              startupLog('Profile loaded', { skipped: 'no-user' });
              updateNeedsGoogleProfileCompletion(false);
              setProfile(null);
              setProfileIssue(null);
            }
          } catch (err) {
            logger.warn('Auth startup callback failed:', err);
            startupLog('Auth startup callback failed', { message: String((err as any)?.message || err) });
            setUser(auth.currentUser ?? null);
            if (!auth.currentUser) setProfile(null);
          } finally {
            clearTimeout(watchdog);
            clearAuthLoader('auth-state-callback');
          }
        });
      } catch (err) {
        logger.warn('Auth state subscription failed:', err);
        startupLog('Auth state subscription failed', { message: String((err as any)?.message || err) });
        clearTimeout(watchdog);
        setUser(auth.currentUser ?? null);
        if (!auth.currentUser) setProfile(null);
        clearAuthLoader('auth-subscribe-error');
      }
    })();

    return () => {
      mounted = false;
      clearTimeout(watchdog);
      if (profileUnsub) profileUnsub();
      if (authUnsub) authUnsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signIn = async (email: string, password: string): Promise<string | null> => {
    const safeEmail = email.trim().toLowerCase();
    if (!safeEmail || !password) return 'Please enter email and password';
    try {
      const cred = await withTimeout(
        signInWithEmailAndPassword(auth, safeEmail, password),
        25000,
        'Sign-in timed out. Please check your connection and try again.'
      );
      try {
        await withTimeout(cred.user.reload(), 10000);
        await withTimeout(cred.user.getIdToken(true), 10000);
      } catch {}
      await withTimeout(
        updateDoc(doc(db, 'users', cred.user.uid), { last_login_at: serverTimestamp() }),
        5000
      ).catch(() => {});
      await fetchProfile(cred.user.uid);
      return null;
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/user-not-found' || code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        return 'Invalid email or password';
      }
      if (code === 'auth/invalid-email') return 'Invalid email format';
      if (code === 'auth/too-many-requests') return 'Too many attempts. Please try again later';
      if (code === 'auth/network-request-failed') return 'Connection is slow or unavailable. Please check your internet and try again.';
      if (code === 'auth/user-disabled') return 'This account has been disabled';
      if (code === 'auth/operation-not-allowed') return 'Email/password sign-in is currently unavailable. Please contact Madrasa support.';
      if (code === 'auth/internal-error') return 'Authentication service encountered an error. Please try again.';
      return normalizeFirebaseError(err, 'Login failed. Please try again');
    }
  };

  const signInWithGoogle = async (): Promise<GoogleSignInResult> => {
    const nativeResult = await signInWithGoogleNative();
    if (nativeResult.cancelled) {
      return { error: null, cancelled: true };
    }
    if (nativeResult.error || !nativeResult.idToken) {
      return {
        error: nativeResult.error || 'Google Sign-In failed.',
        code: 'code' in nativeResult ? nativeResult.code : undefined,
      };
    }

    isSigningUpRef.current = true;
    try {
      const credential = GoogleAuthProvider.credential(nativeResult.idToken);
      const cred = await withTimeout(
        signInWithCredential(auth, credential),
        25000,
        'Google sign-in timed out. Please check your connection and try again.'
      );

      try {
        await withTimeout(cred.user.reload(), 10000);
      } catch {}
      const claims = await loadTokenState(cred.user, true);

      const userSnap = await withTimeout(
        getDoc(doc(db, 'users', cred.user.uid)),
        15000,
        'Profile lookup timed out. Please try again.'
      );

      if (userSnap.exists()) {
        // Existing Student / Teacher / Admin / Super Admin — preserve all server-assigned fields.
        updateNeedsGoogleProfileCompletion(false);
        await withTimeout(
          updateDoc(doc(db, 'users', cred.user.uid), { last_login_at: serverTimestamp() }),
          5000
        ).catch(() => {});
        await fetchProfile(cred.user.uid);
        return { error: null, needsProfileCompletion: false };
      }

      // Verified Custom-Claim-only Super Admin (no Firestore doc required)
      const isClaimSuperAdmin = Boolean(
        cred.user.emailVerified && claims?.super_admin === true && claims?.role === 'super_admin'
      );
      if (isClaimSuperAdmin) {
        updateNeedsGoogleProfileCompletion(false);
        return { error: null, needsProfileCompletion: false };
      }

      // New Google user — hold on /auth/complete-profile until mandatory SUFFAH & Child Safety details are saved.
      updateNeedsGoogleProfileCompletion(true);
      setProfile(null);
      setProfileIssue(null);
      setProfileOffline(false);
      return { error: null, needsProfileCompletion: true };
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/account-exists-with-different-credential') {
        return {
          error: 'An account already exists with this email using Email & Password. Please sign in with your password instead.',
          code,
        };
      }
      if (code === 'auth/user-disabled') {
        return { error: 'This account has been disabled. Please contact Madrasa support.', code };
      }
      if (code === 'auth/too-many-requests') {
        return { error: 'Too many attempts. Please wait a minute and try again.', code };
      }
      if (code === 'auth/operation-not-allowed') {
        return { error: 'Google Sign-In is currently unavailable. Please use Email & Password.', code };
      }
      if (code === 'auth/network-request-failed') {
        return { error: 'Connection is slow or unavailable. Please check your internet and try again.', code };
      }
      return { error: normalizeFirebaseError(err, 'Google Sign-In failed. Please try again.'), code };
    } finally {
      isSigningUpRef.current = false;
    }
  };

  const completeGoogleProfile = async (
    input: CompleteGoogleProfileInput
  ): Promise<{ error: string | null; teacherWarning?: string }> => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      return { error: 'Your Google session expired. Please sign in again.' };
    }

    const safeName = input.name.trim();
    const safeEmail = (currentUser.email || '').trim().toLowerCase();
    const targetOrgId = (
      input.organization_id ||
      getActiveOrganizationIdSync() ||
      DEFAULT_ORGANIZATION_ID
    ).trim().slice(0, 64) || DEFAULT_ORGANIZATION_ID;

    if (safeName.length < 3) {
      return { error: 'Please enter a valid full name (at least 3 characters).' };
    }
    if (!safeEmail) {
      return { error: 'No verified email found on your Google account. Please use Email & Password signup.' };
    }

    const isPermissionDeniedError = (err: unknown): boolean => {
      const code = String((err as any)?.code || '').toLowerCase();
      const message = String((err as any)?.message || '').toLowerCase();
      return code.includes('permission-denied') || message.includes('insufficient permissions');
    };

    isSigningUpRef.current = true;
    try {
      const userRef = doc(db, 'users', currentUser.uid);
      const existingSnap = await withTimeout(getDoc(userRef), 10000).catch(() => null);
      if (existingSnap?.exists()) {
        // Never overwrite an existing profile (preserves Teacher/Admin/Super Admin roles).
        updateNeedsGoogleProfileCompletion(false);
        await fetchProfile(currentUser.uid);
        return { error: null };
      }

      const createPayload: Record<string, any> = {
        name: safeName,
        email: safeEmail,
        role: 'student',
        status: 'pending',
        organization_id: targetOrgId,
        referral_code: generateReferralCode(safeName),
        referred_by: null,
        referral_count: 0,
        last_login_at: serverTimestamp(),
        created_at: serverTimestamp(),
        is_minor: Boolean(input.is_minor),
        age_bracket: input.age_bracket || (input.is_minor ? 'under_18' : '18_plus'),
        ...(input.guardian_name ? { guardian_name: input.guardian_name.trim() } : {}),
        ...(input.guardian_phone ? { guardian_phone: input.guardian_phone.trim() } : {}),
        ...(input.phone ? { phone: input.phone.trim() } : {}),
        gender: input.gender,
        whatsapp_consent: Boolean(input.whatsapp_consent),
        whatsapp_consent_at: serverTimestamp(),
      };

      try {
        await withTimeout(setDoc(userRef, createPayload), 20000, 'Profile initialization timed out');
      } catch (err) {
        if (isPermissionDeniedError(err) && 'gender' in createPayload) {
          const { gender: _omitGender, ...legacyPayload } = createPayload;
          await withTimeout(setDoc(userRef, legacyPayload), 20000, 'Profile initialization timed out');
        } else {
          throw err;
        }
      }

      const isVerified = Boolean(currentUser.emailVerified);
      let finalStatus: UserProfile['status'] = 'pending';
      if (isVerified) {
        const allowAutoApprove = await shouldAutoApproveVerifiedStudent(targetOrgId);
        if (allowAutoApprove) {
          await withTimeout(currentUser.getIdToken(true), 10000).catch(() => {});
          try {
            await withTimeout(
              updateDoc(userRef, {
                status: 'approved',
                updated_at: serverTimestamp(),
              }),
              15000
            );
            finalStatus = 'approved';
          } catch (approveErr) {
            if (__DEV__) {
              console.warn('[AuthContext] Google auto-approval update failed; keeping pending status until retry:', approveErr);
            }
            finalStatus = 'pending';
          }
        }
      }

      await withTimeout(
        setDoc(doc(db, 'users', currentUser.uid, 'compliance', 'legal_acceptance'), {
          accepted: {
            terms: { version: LEGAL_DOCS.terms.version, acceptedAt: serverTimestamp() },
            privacy: { version: LEGAL_DOCS.privacy.version, acceptedAt: serverTimestamp() },
            community: { version: LEGAL_DOCS.community.version, acceptedAt: serverTimestamp() },
            ...(input.is_minor ? {
              minor_guardian_consent: { version: LEGAL_DOCS.terms.version, acceptedAt: serverTimestamp() },
            } : {}),
          },
          acceptance_updated_at: serverTimestamp(),
          policy_bundle_version: `${LEGAL_DOCS.terms.version}|${LEGAL_DOCS.privacy.version}|${LEGAL_DOCS.community.version}`,
          is_minor: Boolean(input.is_minor),
          age_bracket: input.age_bracket || (input.is_minor ? 'under_18' : '18_plus'),
          ...(input.guardian_name ? { guardian_name: input.guardian_name.trim() } : {}),
          ...(input.guardian_phone ? { guardian_phone: input.guardian_phone.trim() } : {}),
        }),
        10000
      ).catch(() => {});

      const publicPayload: Record<string, any> = {
        uid: currentUser.uid,
        name: safeName,
        role: 'student',
        status: finalStatus,
        organization_id: targetOrgId,
        gender: input.gender,
        searchable: finalStatus === 'approved',
        is_active: finalStatus === 'approved',
        photo_url: currentUser.photoURL || '',
        avatar: 'person',
        updated_at: serverTimestamp(),
      };
      try {
        await withTimeout(setDoc(doc(db, 'public_profiles', currentUser.uid), publicPayload, { merge: true }), 10000);
      } catch (pubErr) {
        if (isPermissionDeniedError(pubErr)) {
          const { gender: _omitGender, ...legacyPublic } = publicPayload;
          await withTimeout(setDoc(doc(db, 'public_profiles', currentUser.uid), legacyPublic, { merge: true }), 10000).catch(() => {});
        }
      }

      void setActiveOrganizationId(targetOrgId).catch(() => {});

      let teacherWarning: string | undefined;
      const cleanTeacherCode = (input.teacher_code || '').trim();
      if (cleanTeacherCode && isVerified) {
        try {
          const claimCall = httpsCallable(functions, 'claimTeacherAccessCode');
          await withTimeout(claimCall({ code: cleanTeacherCode }), 15000);
          await refreshClaims();
        } catch (claimErr: any) {
          teacherWarning = normalizeFirebaseError(
            claimErr,
            'Your account is ready, but the Teacher Access Code could not be applied. You can enter it later from Account settings.'
          );
        }
      }

      await fetchProfile(currentUser.uid);
      if (finalStatus === 'approved') {
        void dispatchWelcomeNotification(currentUser.uid, safeName, undefined, targetOrgId).catch(() => {});
      }
      updateNeedsGoogleProfileCompletion(false);
      void markSignupCompleted(currentUser.uid);
      return { error: null, teacherWarning };
    } catch (err: any) {
      return { error: normalizeFirebaseError(err, 'Could not finish setting up your account. Please try again.') };
    } finally {
      isSigningUpRef.current = false;
    }
  };

  const signUp = async (
    name: string,
    email: string,
    password: string,
    role: OnboardingRole,
    referralCode?: string,
    complianceData?: {
      is_minor?: boolean;
      age_bracket?: string;
      guardian_name?: string;
      guardian_phone?: string;
      phone?: string;
      whatsapp_consent?: boolean;
      organization_id?: string;
      gender?: 'male' | 'female';
    }
  ): Promise<string | null> => {
    // Role protection - only student or teacher allowed
    const safeRole = role === 'teacher' ? 'teacher' : 'student';
    const safeName = name.trim();
    const safeEmail = email.trim().toLowerCase();
    // Preserve exact password without trimming so signUp and signIn always match
    if (!safeName || !safeEmail || !password) return 'Please fill in all required fields';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeEmail)) return 'Invalid email format';
    if (password.length < 6) return 'Password must be at least 6 characters';

    const debugLog = (...args: any[]) => {
      if (__DEV__) {
        console.log(...args);
      }
    };
    const debugError = (...args: any[]) => {
      if (__DEV__) {
        console.error(...args);
      }
    };

    const isPermissionDeniedError = (err: unknown): boolean => {
      const code = String((err as any)?.code || '').toLowerCase();
      const message = String((err as any)?.message || '').toLowerCase();
      return code.includes('permission-denied') || message.includes('insufficient permissions');
    };

    const writeUserDocWithLegacyGenderFallback = async (
      ref: ReturnType<typeof doc>,
      payload: Record<string, any>,
      options?: { merge?: boolean },
    ) => {
      try {
        await withTimeout(
          options?.merge ? setDoc(ref, payload, { merge: true }) : setDoc(ref, payload),
          20000,
          'Profile initialization timed out'
        );
      } catch (err) {
        if (isPermissionDeniedError(err) && 'gender' in payload) {
          debugLog('[SIGNUP_DEBUG] Retrying users doc write without gender field for compatibility with deployed Firestore rules');
          const { gender: _omitGender, ...legacyCompatiblePayload } = payload;
          await withTimeout(
            options?.merge
              ? setDoc(ref, legacyCompatiblePayload, { merge: true })
              : setDoc(ref, legacyCompatiblePayload),
            20000,
            'Profile initialization timed out'
          );
          return;
        }
        throw err;
      }
    };

    const writePublicProfileNonFatal = async (
      uid: string,
      payload: Record<string, any>,
    ) => {
      try {
        await withTimeout(setDoc(doc(db, 'public_profiles', uid), payload, { merge: true }), 10000);
        debugLog('[SIGNUP_DEBUG] Successfully wrote public_profiles/', uid);
      } catch (pubErr: any) {
        if (isPermissionDeniedError(pubErr) && 'gender' in payload) {
          const { gender: _omitGender, ...legacyPublicPayload } = payload;
          await withTimeout(setDoc(doc(db, 'public_profiles', uid), legacyPublicPayload, { merge: true }), 10000).catch((retryErr) => {
            debugError('[SIGNUP_DEBUG] Non-fatal public_profiles retry warning:', retryErr);
          });
          return;
        }
        debugError('[SIGNUP_DEBUG] Non-fatal public_profiles write warning:', pubErr);
      }
    };

    const writeLegalAcceptanceNonFatal = async (uid: string) => {
      try {
        await withTimeout(
          setDoc(doc(db, 'users', uid, 'compliance', 'legal_acceptance'), {
            accepted: {
              terms: { version: LEGAL_DOCS.terms.version, acceptedAt: serverTimestamp() },
              privacy: { version: LEGAL_DOCS.privacy.version, acceptedAt: serverTimestamp() },
              community: { version: LEGAL_DOCS.community.version, acceptedAt: serverTimestamp() },
              ...(complianceData?.is_minor ? {
                minor_guardian_consent: { version: LEGAL_DOCS.terms.version, acceptedAt: serverTimestamp() },
              } : {}),
            },
            acceptance_updated_at: serverTimestamp(),
            policy_bundle_version: `${LEGAL_DOCS.terms.version}|${LEGAL_DOCS.privacy.version}|${LEGAL_DOCS.community.version}`,
            is_minor: Boolean(complianceData?.is_minor),
            age_bracket: complianceData?.age_bracket || (complianceData?.is_minor ? 'under_18' : '18_plus'),
            ...(complianceData?.guardian_name ? { guardian_name: complianceData.guardian_name } : {}),
            ...(complianceData?.guardian_phone ? { guardian_phone: complianceData.guardian_phone } : {}),
          }),
          10000
        );
      } catch (legalErr: any) {
        debugError('[SIGNUP_DEBUG] Non-fatal legal_acceptance write warning:', legalErr);
      }
    };

    setSignupVerificationFlowActive(true);
    isSigningUpRef.current = true;
    try {
      const referrerId: string | null = null;
      const targetOrgId = (
        complianceData?.organization_id ||
        getActiveOrganizationIdSync() ||
        DEFAULT_ORGANIZATION_ID
      ).trim().slice(0, 64) || DEFAULT_ORGANIZATION_ID;

      debugLog('[SIGNUP_DEBUG] Attempting createUserWithEmailAndPassword for:', safeEmail);
      const cred = await withTimeout(
        createUserWithEmailAndPassword(auth, safeEmail, password),
        25000,
        'Account creation timed out. Please check your connection and try again.'
      );
      debugLog('[SIGNUP_DEBUG] createUserWithEmailAndPassword SUCCESS, uid:', cred.user.uid);

      // Write users/{uid} document immediately to establish authoritative profile before any background listeners
      debugLog('[SIGNUP_DEBUG] Attempting immediate write to users/', cred.user.uid);
      try {
        await writeUserDocWithLegacyGenderFallback(doc(db, 'users', cred.user.uid), {
          name: safeName,
          email: (cred.user.email || safeEmail).trim().toLowerCase(),
          role: safeRole,
          status: 'pending',
          organization_id: targetOrgId,
          referral_code: generateReferralCode(safeName),
          referred_by: referrerId,
          referral_count: 0,
          last_login_at: serverTimestamp(),
          created_at: serverTimestamp(),
          is_minor: Boolean(complianceData?.is_minor),
          age_bracket: complianceData?.age_bracket || (complianceData?.is_minor ? 'under_18' : '18_plus'),
          ...(complianceData?.guardian_name ? { guardian_name: complianceData.guardian_name } : {}),
          ...(complianceData?.guardian_phone ? { guardian_phone: complianceData.guardian_phone } : {}),
          ...(complianceData?.phone ? { phone: complianceData.phone } : {}),
          ...(complianceData?.gender ? { gender: complianceData.gender } : {}),
          whatsapp_consent: Boolean(complianceData?.whatsapp_consent ?? true),
          whatsapp_consent_at: serverTimestamp(),
        });
        debugLog('[SIGNUP_DEBUG] Successfully wrote users/', cred.user.uid);

        void setActiveOrganizationId(targetOrgId).catch(() => {});

        const initialProfile: UserProfile = {
          uid: cred.user.uid,
          name: safeName,
          email: safeEmail,
          role: safeRole,
          status: 'pending',
          organization_id: targetOrgId,
          ...(complianceData?.gender ? { gender: complianceData.gender } : {}),
        };
        setProfile(initialProfile);
        setProfileOffline(false);
        void AsyncStorage.setItem(getProfileCacheKey(cred.user.uid), JSON.stringify(initialProfile)).catch(() => {});
      } catch (userErr: any) {
        const offlineOrTimeout = isLikelyOffline(userErr);
        debugError('[SIGNUP_DEBUG] FAILED write to users/. Code:', userErr?.code, 'Message:', userErr?.message, 'offlineOrTimeout:', offlineOrTimeout);
        if (offlineOrTimeout) {
          // Do NOT delete the Auth user on timeout: the Firestore write may have already landed server-side.
          // Sign out before releasing signupVerificationFlowActive so AuthGate does not bounce to /auth/pending.
          await firebaseSignOut(auth).catch(() => {});
        } else {
          // Roll back orphaned Firebase Auth account on definitive rejection (e.g. permission-denied)
          // so subsequent retries do not hit 'email-already-in-use'.
          await cred.user.delete().catch(async (delErr) => {
            debugError('[SIGNUP_DEBUG] Auth user rollback deletion warning:', delErr);
            await firebaseSignOut(auth).catch(() => {});
          });
        }
        setProfile(null);
        throw userErr;
      }

      try {
        await withTimeout(cred.user.getIdToken(true), 10000);
      } catch (tokenRefreshErr) {
        debugLog('[SIGNUP_DEBUG] Initial token refresh note:', tokenRefreshErr);
      }

      // Send verification email
      try {
        debugLog('[SIGNUP_DEBUG] Attempting sendEmailVerification for uid:', cred.user.uid);
        trackEvent('verification_email_delivery_attempt', {
          source: 'signup',
          status: 'requested',
          uid: cred.user.uid,
          emailDomain: safeEmail.split('@')[1] || 'unknown',
        }, `verification-email-signup-requested-${cred.user.uid}`);
        await sendVerificationEmailWithFallback(cred.user, 10000);
        debugLog('[SIGNUP_DEBUG] sendEmailVerification SUCCESS for uid:', cred.user.uid);
        void markVerificationEmailSent(cred.user.uid);
      } catch (error: any) {
        debugError('[SIGNUP_DEBUG] FAILED sendEmailVerification. Code:', error?.code, 'Message:', error?.message);
        trackEmailVerificationError('verification_email_send_failed', error, { uid: cred.user.uid });
      }

      // Record auditable legal acceptance & parental consent document (NON-FATAL)
      await writeLegalAcceptanceNonFatal(cred.user.uid);

      // Record initial public profile (NON-FATAL; omits gender on retry if live rules reject it)
      debugLog('[SIGNUP_DEBUG] Attempting write to public_profiles/', cred.user.uid);
      await writePublicProfileNonFatal(cred.user.uid, {
        uid: cred.user.uid,
        name: safeName,
        role: safeRole,
        status: 'pending',
        organization_id: targetOrgId,
        ...(complianceData?.gender ? { gender: complianceData.gender } : {}),
        searchable: false,
        is_active: false,
        photo_url: '',
        avatar: 'person',
        updated_at: serverTimestamp(),
      });

      // Welcome notification is dispatched once email verification promotes the student to 'approved'
      // (Firestore rules require verified active org membership to write notifications).
      void markSignupCompleted(cred.user.uid);
      setShowSignupVerificationPrompt(true);
      return null;
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/email-already-in-use') {
        // Auto-heal recovery: if this user was previously created in Auth during an interrupted signup,
        // recover by signing them in and completing their pending profile transparently.
        try {
          debugLog('[SIGNUP_DEBUG] Email already registered; attempting recovery sign-in for:', safeEmail);
          const recoveryCred = await withTimeout(
            signInWithEmailAndPassword(auth, safeEmail, password),
            20000,
            'Recovery sign-in timed out'
          );
          if (recoveryCred.user) {
            const userDocRef = doc(db, 'users', recoveryCred.user.uid);
            const userSnap = await withTimeout(getDoc(userDocRef), 12000);
            const existingData = userSnap.exists() ? userSnap.data() : null;
            const canRecoverPendingStudent =
              !userSnap.exists() ||
              (existingData?.status === 'pending' && (existingData?.role || 'student') === 'student');

            if (canRecoverPendingStudent) {
              debugLog('[SIGNUP_DEBUG] Found pending/incomplete profile during signup retry; completing profile write');
              const recoveryOrgId = (
                complianceData?.organization_id ||
                existingData?.organization_id ||
                getActiveOrganizationIdSync() ||
                DEFAULT_ORGANIZATION_ID
              ).trim().slice(0, 64) || DEFAULT_ORGANIZATION_ID;
              await writeUserDocWithLegacyGenderFallback(
                userDocRef,
                {
                  name: safeName,
                  email: (recoveryCred.user.email || safeEmail).trim().toLowerCase(),
                  role: userSnap.exists() ? 'student' : safeRole,
                  status: 'pending',
                  organization_id: recoveryOrgId,
                  referral_code: existingData?.referral_code || generateReferralCode(safeName),
                  referred_by: existingData?.referred_by ?? null,
                  referral_count: existingData?.referral_count ?? 0,
                  last_login_at: serverTimestamp(),
                  created_at: existingData?.created_at ?? serverTimestamp(),
                  ...(userSnap.exists() ? { updated_at: serverTimestamp() } : {}),
                  is_minor: Boolean(complianceData?.is_minor),
                  age_bracket: complianceData?.age_bracket || (complianceData?.is_minor ? 'under_18' : '18_plus'),
                  ...(complianceData?.guardian_name ? { guardian_name: complianceData.guardian_name } : {}),
                  ...(complianceData?.guardian_phone ? { guardian_phone: complianceData.guardian_phone } : {}),
                  ...(complianceData?.phone ? { phone: complianceData.phone } : {}),
                  ...(complianceData?.gender ? { gender: complianceData.gender } : {}),
                  whatsapp_consent: Boolean(complianceData?.whatsapp_consent ?? true),
                  whatsapp_consent_at: serverTimestamp(),
                },
                { merge: true }
              );

              await writeLegalAcceptanceNonFatal(recoveryCred.user.uid);
              await writePublicProfileNonFatal(recoveryCred.user.uid, {
                uid: recoveryCred.user.uid,
                name: safeName,
                role: userSnap.exists() ? 'student' : safeRole,
                status: 'pending',
                organization_id: recoveryOrgId,
                ...(complianceData?.gender ? { gender: complianceData.gender } : {}),
                searchable: false,
                is_active: false,
                photo_url: '',
                avatar: 'person',
                updated_at: serverTimestamp(),
              });

              try {
                await sendVerificationEmailWithFallback(recoveryCred.user, 10000);
                void markVerificationEmailSent(recoveryCred.user.uid);
              } catch (verErr: any) {
                trackEmailVerificationError('verification_email_send_failed', verErr, { uid: recoveryCred.user.uid });
              }

              void setActiveOrganizationId(recoveryOrgId).catch(() => {});
              const recoveryProfile: UserProfile = {
                uid: recoveryCred.user.uid,
                name: safeName,
                email: safeEmail,
                role: userSnap.exists() ? 'student' : safeRole,
                status: 'pending',
                organization_id: recoveryOrgId,
                ...(complianceData?.gender ? { gender: complianceData.gender } : {}),
              };
              setProfile(recoveryProfile);
              setProfileOffline(false);
              void AsyncStorage.setItem(getProfileCacheKey(recoveryCred.user.uid), JSON.stringify(recoveryProfile)).catch(() => {});

              void markSignupCompleted(recoveryCred.user.uid);
              setSignupVerificationFlowActive(true);
              setShowSignupVerificationPrompt(true);
              return null;
            }

            // Account already exists and is active/approved/etc. — sign back out so AuthGate does not
            // silently log the user in while displaying an "already registered" error.
            await firebaseSignOut(auth).catch(() => {});
            setProfile(null);
            setSignupVerificationFlowActive(false);
            setShowSignupVerificationPrompt(false);
            return 'This email is already registered. Please sign in instead.';
          }
        } catch (recoveryErr: any) {
          debugLog('[SIGNUP_DEBUG] Orphaned account recovery skipped/failed:', recoveryErr?.message);
          if (auth.currentUser) {
            await firebaseSignOut(auth).catch(() => {});
          }
        }
        setSignupVerificationFlowActive(false);
        setShowSignupVerificationPrompt(false);
        return 'This email is already registered. Please sign in or reset your password.';
      }
      setSignupVerificationFlowActive(false);
      setShowSignupVerificationPrompt(false);
      if (code === 'auth/weak-password') return 'Password must be at least 6 characters';
      if (code === 'auth/invalid-email') return 'Invalid email format';
      if (code === 'auth/too-many-requests') return 'Too many signup attempts. Please wait a minute and try again.';
      if (code === 'auth/user-disabled') return 'This account has been disabled. Please contact Madrasa support.';
      if (code === 'auth/operation-not-allowed') return 'Account registration is currently unavailable. Please contact Madrasa support.';
      if (code === 'auth/internal-error') return 'Registration service encountered an error. Please try again.';
      if (code === 'auth/network-request-failed') return 'Connection is slow or unavailable. Please check your internet and try again.';
      if (isPermissionDeniedError(err)) {
        return 'Unable to save your account profile due to a server permission error. Please try again or contact Madrasa support.';
      }
      return normalizeFirebaseError(err, 'Signup failed. Please try again');
    } finally {
      isSigningUpRef.current = false;
    }
  };

  const resendVerification = async (): Promise<string | null> => {
    if (!auth.currentUser) return 'Not signed in';
    try {
      await sendVerificationEmailWithFallback(auth.currentUser, 10000);
      logger.info('Verification email sent', { uid: auth.currentUser.uid, email: auth.currentUser.email });
      return null;
    } catch (err: any) {
      logger.error('Verification email resend failed', err);
      if (err?.code === 'auth/too-many-requests') return 'Please wait before requesting another email';
      return err?.message || 'Failed to send verification email';
    }
  };


  const changeEmailAddress = async (newEmail: string, currentPassword?: string): Promise<ChangeEmailResult> => {
    const currentUser = auth.currentUser;
    if (!currentUser) return { error: 'Not signed in', code: 'auth/no-current-user' };

    const safeEmail = newEmail.trim().toLowerCase();
    const previousEmail = currentUser.email || profile?.email || '';
    const emailDomain = safeEmail.split('@')[1] || 'unknown';
    const eventBase = {
      uid: currentUser.uid,
      emailDomain,
      platform: Platform.OS,
      timestamp: Date.now(),
    };

    const fail = (code: string, message: string): ChangeEmailResult => {
      trackEvent('verification_change_email_failed', {
        ...eventBase,
        code,
      }, `verification-change-email-failed-${currentUser.uid}-${Date.now()}`);
      return { error: message, code };
    };

    if (!safeEmail) return fail('auth/missing-email', 'Please enter your new email address');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeEmail)) return fail('auth/invalid-email', 'Please enter a valid email address');
    if (safeEmail === previousEmail.trim().toLowerCase()) return fail('auth/same-email', 'Please enter a different email address');

    try {
      if (currentPassword && previousEmail) {
        const credential = EmailAuthProvider.credential(previousEmail, currentPassword);
        await reauthenticateWithCredential(currentUser, credential);
      }

      await updateEmail(currentUser, safeEmail);
      await currentUser.getIdToken(true).catch(() => {});
      await sendVerificationEmailWithFallback(currentUser, 10000);
      await AsyncStorage.removeItem(getVerificationResendKey(currentUser.uid)).catch(() => {});
      await setDoc(doc(db, 'users', currentUser.uid), {
        email: safeEmail,
        updated_at: serverTimestamp(),
      }, { merge: true });
      setProfile((prev) => prev ? { ...prev, email: safeEmail } : prev);
      await reload(currentUser);
      setUser({ ...currentUser } as User);
      await fetchProfile(currentUser.uid);
      trackEvent('verification_change_email_success', {
        ...eventBase,
        previousEmailDomain: previousEmail.split('@')[1] || 'unknown',
      }, `verification-change-email-success-${currentUser.uid}-${Date.now()}`);
      return { error: null, email: safeEmail };
    } catch (err: any) {
      const code = err?.code || 'unknown';
      if (code === 'auth/requires-recent-login') return fail(code, 'For your security, please enter your current password and try again.');
      if (code === 'auth/invalid-email') return fail(code, 'Please enter a valid email address');
      if (code === 'auth/email-already-in-use') return fail(code, 'This email address is already in use. Please use a different email or sign in with that account.');
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') return fail(code, 'The current password you entered is incorrect. Please try again.');
      if (code === 'auth/too-many-requests') return fail(code, 'Too many attempts. Please wait and try again later.');
      if (code === 'auth/network-request-failed') return fail(code, 'Network error. Check your internet connection and try again.');
      return fail(code, normalizeFirebaseError(err, 'Failed to update email address. Please try again.'));
    }
  };

  const updateProfileName = useCallback(async (newName: string): Promise<{ success: boolean; error?: string }> => {
    const currentUser = auth.currentUser;
    if (!currentUser || !profile) {
      return { success: false, error: 'User is not signed in.' };
    }

    if (profile.role !== 'student') {
      return {
        success: false,
        error: 'Faculty and Admin names are tied to official courses. Please contact Madrasa administration to change your name.',
      };
    }

    const trimmed = newName.trim();

    // 1. Length validation (3 to 40 characters)
    if (trimmed.length < 3 || trimmed.length > 40) {
      return { success: false, error: 'Name must be between 3 and 40 characters.' };
    }

    // 2. Character validation (allow letters, spaces, Arabic/Urdu unicode characters, hyphens, apostrophes)
    const validCharRegex = /^[\p{L}\s'-]+$/u;
    if (!validCharRegex.test(trimmed)) {
      return { success: false, error: 'Name can only contain letters, spaces, and hyphens.' };
    }

    // 3. Block restricted titles / impersonation keywords
    const restrictedKeywords = ['admin', 'super admin', 'super_admin', 'moderator', 'principal', 'ustaadha', 'ustadha', 'founder', 'system', 'staff'];
    const lowerName = trimmed.toLowerCase();
    const hasRestricted = restrictedKeywords.some((kw) => lowerName.includes(kw));
    if (hasRestricted) {
      return {
        success: false,
        error: 'Name cannot contain official titles like "Admin", "Moderator", "Ustaadha", or "Founder".',
      };
    }

    // 4. Check if unchanged
    if (trimmed === profile.name) {
      return { success: false, error: 'New name must be different from your current name.' };
    }

    // 5. 30-day cooldown check
    if (profile.name_updated_at) {
      let lastUpdatedMs: number | null = null;
      if (profile.name_updated_at?.toMillis) {
        lastUpdatedMs = profile.name_updated_at.toMillis();
      } else if (profile.name_updated_at?.seconds) {
        lastUpdatedMs = profile.name_updated_at.seconds * 1000;
      } else if (typeof profile.name_updated_at === 'number') {
        lastUpdatedMs = profile.name_updated_at;
      } else if (profile.name_updated_at instanceof Date) {
        lastUpdatedMs = profile.name_updated_at.getTime();
      }

      if (lastUpdatedMs) {
        const cooldownPeriodMs = 30 * 24 * 60 * 60 * 1000; // 30 days
        const timePassed = Date.now() - lastUpdatedMs;
        if (timePassed < cooldownPeriodMs) {
          const daysRemaining = Math.ceil((cooldownPeriodMs - timePassed) / (24 * 60 * 60 * 1000));
          return {
            success: false,
            error: `You can only change your name once every 30 days. Please wait ${daysRemaining} more day${daysRemaining > 1 ? 's' : ''}.`,
          };
        }
      }
    }

    try {
      const userRef = doc(db, 'users', currentUser.uid);
      const publicProfileRef = doc(db, 'public_profiles', currentUser.uid);
      const now = new Date();

      // Update Firestore users collection
      await updateDoc(userRef, {
        name: trimmed,
        name_updated_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });

      // Update public_profiles collection (merge so directory and chats stay in sync)
      const resolvedOrgId = profile.organization_id || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID;
      await setDoc(publicProfileRef, {
        uid: currentUser.uid,
        name: trimmed,
        role: profile.role,
        status: profile.status,
        organization_id: resolvedOrgId,
        searchable: profile.status === 'approved',
        is_active: profile.status === 'approved',
        updated_at: serverTimestamp(),
      }, { merge: true }).catch((err) => {
        logger.warn('Failed to update public_profile name', { err });
      });

      // Update Firebase Auth displayName
      await updateProfile(currentUser, { displayName: trimmed }).catch((err) => {
        logger.warn('Failed to update auth displayName', { err });
      });

      // Update local state and cache
      const updatedProfile: UserProfile = {
        ...profile,
        name: trimmed,
        name_updated_at: now,
      };
      setProfile(updatedProfile);
      await AsyncStorage.setItem(getProfileCacheKey(currentUser.uid), JSON.stringify(updatedProfile)).catch(() => {});

      trackEvent('profile_name_updated', {
        uid: currentUser.uid,
        role: profile.role,
      }, `profile-name-updated-${currentUser.uid}-${Date.now()}`);

      return { success: true };
    } catch (err: any) {
      logger.error('Failed to update profile name:', err);
      const msg = normalizeFirebaseError(err, 'Failed to update name. Please check your connection and try again.');
      return { success: false, error: msg };
    }
  }, [profile]);

  const resetPassword = async (email: string): Promise<string | null> => {
    const safeEmail = email.trim().toLowerCase();
    if (!safeEmail) return 'Please enter your email';
    try {
      await sendPasswordResetEmailWithFallback(auth, safeEmail, 20000);
      return null;
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/user-not-found' || code === 'auth/invalid-credential') return 'No account found with this email';
      if (code === 'auth/invalid-email') return 'Invalid email format';
      if (code === 'auth/too-many-requests') return 'Please wait before requesting another email';
      if (code === 'auth/user-disabled') return 'This account has been disabled. Please contact Madrasa support.';
      if (code === 'auth/operation-not-allowed') return 'Password reset is currently unavailable. Please contact Madrasa support.';
      if (code === 'auth/network-request-failed') return 'Connection is slow or unavailable. Please check your internet and try again.';
      return normalizeFirebaseError(err, 'Failed to send reset email');
    }
  };

  const signOutUser = async () => {
    const uid = auth.currentUser?.uid || user?.uid || null;
    // 1. Clear state immediately so UI responds at once
    setUser(null);
    setProfile(null);
    setCustomClaims(null);
    setHasMfaEnrolled(false);
    setProfileOffline(false);
    updateNeedsGoogleProfileCompletion(false);
    claimsSyncAttemptedRef.current = null;
    try {
      // 2. Clean up push tokens for current device BEFORE auth signOut (requires active auth token)
      if (uid && auth.currentUser) {
        try {
          const { unregisterDevicePushToken } = await import('@/lib/pushNotifications');
          await withTimeout(unregisterDevicePushToken(uid), 2500);
        } catch (pushErr) {
          logger.warn('Push token unregistration non-fatal note on logout:', pushErr);
        }
      }

      // 3. Reset active tenant cache to default
      const { resetActiveOrganization } = await import('@/lib/tenantContext');
      await resetActiveOrganization().catch(() => {});

      // 4. Sign out from native Google chooser + Firebase Auth (shared phones can switch accounts cleanly)
      await signOutGoogleNative();
      await firebaseSignOut(auth);

      // 5. Lock session & clear PIN/lockout SecureStore records on logout (B-21)
      try {
        const { lockSession, clearAppLockSecretsOnSignOut } = await import('@/lib/appLock');
        lockSession();
        await clearAppLockSecretsOnSignOut();
      } catch (lockErr) {
        logger.warn('App lock cleanup non-fatal note on logout:', lockErr);
      }

      // 6. Selective AsyncStorage cleanup: purge all session/account data while preserving device utility preferences
      const { cleanupSessionStorageOnSignOut } = await import('@/lib/sessionStorageCleanup');
      await cleanupSessionStorageOnSignOut(uid);

      logger.info('Signed out cleanly — push tokens unregistered, Firebase session ended, session storage cleaned', { uid });
    } catch (err) {
      logger.error('Sign out error (state already cleared):', err);
    }
  };

  const acknowledgeSignupVerificationPrompt = () => {
    setShowSignupVerificationPrompt(false);
    setSignupVerificationFlowActive(false);
  };

  const contextValue = useMemo(() => ({
    user, profile, profileIssue, authLoading, emailVerified, needsGoogleProfileCompletion,
    signIn, signInWithGoogle, completeGoogleProfile, signUp, signOut: signOutUser, refreshProfile,
    resendVerification, changeEmailAddress, updateProfileName, resetPassword, refreshUser, profileOffline,
    customClaims, hasSuperAdminClaim, hasMfaEnrolled, refreshClaims,
    showSignupVerificationPrompt, signupVerificationFlowActive, acknowledgeSignupVerificationPrompt,
    setExternalSignupInProgress,
  }), [
    user, profile, profileIssue, authLoading, emailVerified, needsGoogleProfileCompletion, profileOffline,
    customClaims, hasSuperAdminClaim, hasMfaEnrolled, refreshClaims,
    showSignupVerificationPrompt, signupVerificationFlowActive, updateProfileName, setExternalSignupInProgress,
  ]);

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}
