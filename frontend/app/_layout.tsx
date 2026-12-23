import { Stack, useRouter, useSegments, useRootNavigationState, usePathname } from 'expo-router';
import type { Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, I18nManager, Platform, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { COLORS } from '@/constants/theme';
import { NetworkStatusBanner } from '@/components/NetworkStatusBanner';
import { ForceUpdateModal } from '@/components/ForceUpdateModal';
import { AppLockModal } from '@/components/AppLockModal';
import { LiveClassFloatingBanner } from '@/components/LiveClassFloatingBanner';
import { MaintenanceBanner } from '@/components/MaintenanceBanner';
import { fetchRemoteVersionConfig, evaluateVersionRequirements, type VersionStatus } from '@/lib/versionCheck';
import {
  isAppLockEnabled,
  recordBackgroundTimestamp,
  shouldLockOnResume,
  isSessionUnlocked,
} from '@/lib/appLock';
import { evaluateRouteAuthorization, isPublicUtilityPath } from '@/lib/navigationGuard';
import { ThemeProvider } from '@/context/ThemeContext';
import { GlobalAudioProvider } from '@/context/GlobalAudioContext';
import { GlobalAudioMiniPlayer } from '@/components/audio/GlobalAudioMiniPlayer';
import { LanguageProvider } from '@/context/LanguageContext';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { DataProvider } from '@/context/DataContext';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { SUFFAH_FONT_ASSETS } from '@/theme/fonts';
import { initPushNotifications, registerDevicePushToken } from '@/lib/pushNotifications';
import { syncAutomatedNotificationSchedules } from '@/lib/scheduledDailyNotifications';
import { scheduleOfflinePrayerAlarms } from '@/lib/prayerAlarmService';
import { checkAndTriggerInactivityNudge } from '@/lib/inactivityNudge';
import { validateConfig, getMissingConfigVars } from '@/lib/config';
import { dedupeNotificationEvent, resolveRouteFromNotificationData } from '@/lib/notificationCenter';
import { markNotificationDelivered, markNotificationOpened } from '@/lib/notificationTelemetryWriter';
import { getConsentStatus, LEGAL_DOCS } from '@/lib/legal';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { buildScopedNotificationQueries } from '@/lib/notificationQueries';
import { getActiveOrganizationIdSync, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import { reportError } from '@/lib/errorReporter';
import { getReleaseDiagnostics } from '@/lib/releaseDiagnostics';
import { FullScreenLoader } from '@/components/ui';
import { startupLog } from '@/lib/startup';
import { shouldShowOnboardingEntry } from '@/lib/onboarding';
import { safeReplace } from '@/lib/navigation';
import { hasSuperAdminAuthority } from '@/lib/founderPolicy';
import { OnboardingProvider } from '@/context/OnboardingContext';
import { TutorialProvider, useTutorial } from '@/context/TutorialContext';
import { InAppTutorialOverlay } from '@/components/ui/InAppTutorialOverlay';
import { isTutorialCompleted } from '@/lib/tutorialStorage';
import { markUserEnteredApp } from '@/lib/emailVerificationAnalytics';
import { trackEvent, type AnalyticsEventName } from '@/lib/analytics';
import { usePresence } from '@/hooks/usePresence';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { initCrashReporting, setCrashlyticsUser, logBreadcrumb } from '@/lib/crashlytics';
import { installProductionLogGuard } from '@/lib/logSanitizer';
import { ENV } from '@/config/environments';

// Ensure production builds never leak raw PII/secrets via console logs
installProductionLogGuard(ENV === 'production');

// Initialize production crash reporting early
initCrashReporting();

// Ensure any native splash screen is dismissed immediately on launch
SplashScreen.hideAsync().catch(() => {});

const ONBOARDING_GATE_TIMEOUT_MS = 2500;

function formatErrorMessage(error: unknown, fallback = 'An unexpected error occurred.') {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === 'string') {
    return error;
  }
  return fallback;
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const { user, profile, profileIssue, authLoading, emailVerified, customClaims, profileOffline, signupVerificationFlowActive, needsGoogleProfileCompletion } = useAuth();
  usePresence();
  const profileStatus = profile?.status;
  const [needsLegalAcceptance, setNeedsLegalAcceptance] = useState(false);
  const [onboardingStatus, setOnboardingStatus] = useState<'checking' | 'required' | 'complete'>('checking');
  const [splashHidden, setSplashHidden] = useState(true);
  const { setCurrentStep, setShowTutorial } = useTutorial();
  const [versionStatus, setVersionStatus] = useState<VersionStatus>({ type: 'ok' });
  const enteredAppTrackedRef = useRef<string | null>(null);
  const pushRegisteredUserRef = useRef<string | null>(null);
  const tutorialCheckedRef = useRef<string | null>(null);

  const checkVersion = useCallback(async () => {
    try {
      const config = await fetchRemoteVersionConfig();
      if (config) {
        const status = evaluateVersionRequirements(config);
        setVersionStatus(status);
      }
    } catch {}
  }, []);

  const [isAppLocked, setIsAppLocked] = useState(false);

  // Initial check for App Lock on launch
  useEffect(() => {
    if (user?.uid) {
      isAppLockEnabled().then((enabled) => {
        if (enabled && !isSessionUnlocked()) {
          setIsAppLocked(true);
        }
      });
    } else {
      setIsAppLocked(false);
    }
  }, [user?.uid]);

  useEffect(() => {
    checkVersion();
  }, [checkVersion]);

  // Handle AppState transitions for background auto-locking & version checking
  useEffect(() => {
    const sub = AppState.addEventListener('change', async (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        recordBackgroundTimestamp();
      } else if (nextState === 'active') {
        checkVersion();
        if (user?.uid) {
          const mustLock = await shouldLockOnResume();
          if (mustLock) {
            setIsAppLocked(true);
          }
        }
      }
    });
    return () => sub.remove();
  }, [user?.uid, checkVersion]);

  // Sync safe user context with Crashlytics
  useEffect(() => {
    if (user?.uid) {
      setCrashlyticsUser({ uid: user.uid, role: profile?.role });
      logBreadcrumb('User authenticated session active', { role: profile?.role });
    } else {
      setCrashlyticsUser(null);
    }
  }, [user?.uid, profile?.role]);

  useEffect(() => {
    try {
      validateConfig();
    } catch (error) {
      console.warn('[Config] Invalid environment configuration; continuing startup.', {
        error: formatErrorMessage(error, 'Invalid environment configuration.'),
        missingVars: getMissingConfigVars(),
      });
    }
  }, []);
  const hideRequestedRef = useRef(false);
  const rootLoaderClearedRef = useRef(false);
  const gateAnalyticsKeysRef = useRef(new Set<string>());
  const segments = useSegments();
  const segmentKey = segments.join('/');
  const pathname = usePathname() || (segmentKey ? `/${segmentKey}` : '/');
  const router = useRouter();
  const rootNavigationState = useRootNavigationState();
  const navigationReady = Boolean(rootNavigationState?.key);

  const performReplace = useCallback((route: string) => {
    try {
      // Use global-safe replace to coordinate with other components without
      // permanently suppressing auth-state redirects after sign-in.
      safeReplace(router, route as any);
    } catch (error) {
      startupLog('router.replace failed', { route, message: formatErrorMessage(error) });
    }
  }, [router]);


  const trackGateEvent = useCallback((name: AnalyticsEventName, reason: string, extra: Record<string, unknown> = {}) => {
    const uid = user?.uid || 'anonymous';
    const key = `${name}:${uid}:${reason}:${profile?.status || 'no-status'}:${profile?.role || 'no-role'}:${emailVerified}`;
    if (gateAnalyticsKeysRef.current.has(key)) return;
    gateAnalyticsKeysRef.current.add(key);
    trackEvent(name, {
      uid,
      reason,
      emailVerified,
      profileStatus: profile?.status || 'missing',
      role: profile?.role || 'missing',
      profileIssue: profileIssue || 'none',
      platform: Platform.OS,
      timestamp: Date.now(),
      ...extra,
    }, key);
  }, [emailVerified, profile?.role, profile?.status, profileIssue, user?.uid]);

  const safeHideSplash = useCallback(async () => {
    if (hideRequestedRef.current) return;
    hideRequestedRef.current = true;

    try {
      await SplashScreen.hideAsync();
      startupLog('Splash screen hidden');
    } catch (error) {
      startupLog('Splash screen hide failed', { message: formatErrorMessage(error) });
    } finally {
      setSplashHidden(true);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    let settled = false;
    startupLog('Onboarding gate timeout scheduled', { timeoutMs: ONBOARDING_GATE_TIMEOUT_MS });

    const onboardingTimeout = setTimeout(() => {
      if (!mounted || settled) return;
      settled = true;
      setOnboardingStatus('complete');
      startupLog('Onboarding gate timed out; continuing startup', { timeoutMs: ONBOARDING_GATE_TIMEOUT_MS });
    }, ONBOARDING_GATE_TIMEOUT_MS);

    const startupFallbackTimeout = setTimeout(() => {
      if (!mounted) return;
      startupLog('Startup fallback timeout reached', { timeoutMs: 8000 });
      void safeHideSplash();
    }, 8000);

    const runStartup = async () => {
      try {
        await shouldShowOnboardingEntry()
          .then((required) => {
            if (!mounted || settled) return;
            settled = true;
            clearTimeout(onboardingTimeout);
            setOnboardingStatus(required ? 'required' : 'complete');
            startupLog('Onboarding gate checked', { required });
          })
          .catch((error) => {
            if (!mounted || settled) return;
            settled = true;
            clearTimeout(onboardingTimeout);
            setOnboardingStatus('complete');
            startupLog('Onboarding gate check failed', { message: formatErrorMessage(error) });
          });
      } catch (error) {
        if (mounted && !settled) {
          setOnboardingStatus('complete');
          startupLog('Startup sequence failed before onboarding complete', { message: formatErrorMessage(error) });
        }
      } finally {
        clearTimeout(startupFallbackTimeout);
        await safeHideSplash();
      }
    };

    void runStartup();

    return () => {
      mounted = false;
      clearTimeout(onboardingTimeout);
      clearTimeout(startupFallbackTimeout);
    };
  }, [safeHideSplash]);

  const markEntryCompleteInSession = useCallback(() => {
    setOnboardingStatus('complete');
  }, []);

  const [legalCheckSettled, setLegalCheckSettled] = useState(false);

  useEffect(() => {
    if (!user?.uid || profileStatus !== 'approved') {
      setNeedsLegalAcceptance(false);
      setLegalCheckSettled(true);
      return;
    }
    setLegalCheckSettled(false);

    let isSubscribed = true;
    AsyncStorage.getItem(`@mslb_legal_accepted_${user.uid}`).then((cached) => {
      if (isSubscribed && cached === '1') {
        setNeedsLegalAcceptance(false);
        setLegalCheckSettled(true);
      }
    }).catch(() => {});

    const unsub = onSnapshot(
      doc(db, 'users', user.uid, 'compliance', 'legal_acceptance'),
      (snap) => {
        if (!snap.exists() && snap.metadata.fromCache) {
          // In offline cache without local record, do not trigger false lockout
          return;
        }
        const accepted = (snap.exists() ? (snap.data().accepted || {}) : {}) as Record<string, { version: string }>;
        const requiredDocs = Object.values(LEGAL_DOCS).filter((d) => d.required);
        const missing = requiredDocs.filter((d) => !accepted[d.key]?.version);
        const outdated = requiredDocs.filter((d) => accepted[d.key]?.version && accepted[d.key]?.version !== d.version);
        const needs = missing.length > 0 || outdated.length > 0;
        setNeedsLegalAcceptance(needs);
        setLegalCheckSettled(true);
        if (!needs) {
          AsyncStorage.setItem(`@mslb_legal_accepted_${user.uid}`, '1').catch(() => {});
        }
      },
      () => {
        setNeedsLegalAcceptance(false);
        setLegalCheckSettled(true);
      }
    );
    return () => {
      isSubscribed = false;
      unsub();
    };
  }, [user?.uid, profileStatus]);

  useEffect(() => {
    if (!navigationReady || authLoading || onboardingStatus === 'checking') {
      startupLog('Navigation guard waiting', { navigationReady, authLoading, onboardingStatus });
      return;
    }

    if (!rootLoaderClearedRef.current) {
      rootLoaderClearedRef.current = true;
      startupLog('Root loader cleared');
    }

    const inAuth = segments[0] === 'auth';
    const inPendingAuthRoute = segmentKey === 'auth/pending' || segmentKey === 'auth/change-email';
    const inOnboardingEntry = segments[0] === 'onboarding-entry';
    const inRegisterMadrasa = segmentKey === 'register-madrasa' || segments[0] === 'register-madrasa';
    const inJoinRoute = String(segments[0] || '') === 'join';
    const inCompleteProfile = segmentKey === 'auth/complete-profile';
    const inSelectMadrasa = segments[0] === 'select-madrasa';
    const inPublicUtilityRoute = isPublicUtilityPath(pathname);
    const isSuperAdminAuth = hasSuperAdminAuthority({
      emailVerified,
      customClaims,
      profileRole: profile?.role,
      profileStatus: profile?.status,
    });
    const isSuperAdminFounder = isSuperAdminAuth && (profile?.founder === true || customClaims?.super_admin === true);
    const isAdmin = isSuperAdminAuth || ((profile?.role === 'admin' || profile?.role === 'super_admin') && profile?.status === 'approved');
    const inAdmin = segments[0] === 'admin';
    const inUnauthorized = segments[0] === 'unauthorized';
    const legalConsentRoutes = ['legal-gate', 'terms', 'privacy', 'community-guidelines'];
    const inLegalConsentRoute = legalConsentRoutes.includes(String(segments[0] || ''));
    const inLegalGate = segments[0] === 'legal-gate';
    const holdingSignupVerificationPrompt = signupVerificationFlowActive && segmentKey === 'auth/signup';

    const authDecision = evaluateRouteAuthorization(
      pathname,
      user ? { uid: user.uid, email: user.email, emailVerified, customClaims: customClaims ?? undefined } : null,
      profile
    );

    if (onboardingStatus === 'required') {
      if (!inOnboardingEntry) {
        startupLog('Navigation complete', { action: 'replace', route: '/onboarding-entry', reason: 'onboarding-required' });
        performReplace('/onboarding-entry');
      } else {
        startupLog('Navigation complete', { route: 'onboarding-entry', reason: 'onboarding-required' });
      }
    } else if (inOnboardingEntry) {
      const route = user ? '/' : '/guest-tools';
      startupLog('Navigation complete', { action: 'replace', route, reason: 'onboarding-complete' });
      performReplace(route);
    } else if (!user) {
      if (!inAuth && !authDecision.allowed) {
        const targetRoute = authDecision.redirectTo || '/auth/login';
        startupLog('Navigation complete', { action: 'replace', route: targetRoute, reason: authDecision.reason || 'no-user' });
        performReplace(targetRoute);
      } else {
        startupLog('Navigation complete', { route: segmentKey || 'auth', reason: 'no-user-allowed-route' });
      }
    } else if (holdingSignupVerificationPrompt || inRegisterMadrasa || inJoinRoute) {
      startupLog('Navigation complete', { route: segmentKey, reason: inRegisterMadrasa ? 'madrasa-registration-flow' : inJoinRoute ? 'campus-join-link' : 'signup-verification-prompt' });
    } else if (user && needsGoogleProfileCompletion) {
      if (!inCompleteProfile && !inSelectMadrasa && !inLegalConsentRoute && !inPublicUtilityRoute) {
        startupLog('Navigation complete', { action: 'replace', route: '/auth/complete-profile', reason: 'google-profile-completion-required' });
        performReplace('/auth/complete-profile');
      } else {
        startupLog('Navigation complete', { route: segmentKey || 'auth/complete-profile', reason: 'awaiting-google-profile-completion' });
      }
    } else if (user && !emailVerified && !isSuperAdminAuth) {
      if (!inPendingAuthRoute && !inLegalConsentRoute && !inPublicUtilityRoute && segmentKey !== 'auth/verify-redirect') {
        startupLog('Navigation complete', { action: 'replace', route: '/auth/pending?state=verify-email', reason: 'email-verification-required' });
        performReplace('/auth/pending?state=verify-email');
      } else {
        startupLog('Navigation complete', { route: segmentKey || 'auth/pending', reason: 'awaiting-email-verification' });
      }
    } else if (legalCheckSettled && needsLegalAcceptance && !inLegalConsentRoute) {
      startupLog('Navigation complete', { action: 'replace', route: '/legal-gate', reason: 'needs-legal-acceptance' });
      performReplace('/legal-gate');
    } else if (legalCheckSettled && !needsLegalAcceptance && inLegalGate) {
      startupLog('Navigation complete', { action: 'replace', route: '/', reason: 'legal-gate-complete' });
      performReplace('/');
    } else if (inUnauthorized && isSuperAdminAuth) {
      // Allow regular approved users to see the /unauthorized explanation page; only rescue super_admin.
      startupLog('Navigation complete', { action: 'replace', route: '/', reason: 'super-admin-on-unauthorized' });
      performReplace('/');
    } else if (!authDecision.allowed && authDecision.redirectTo) {
      startupLog('Navigation complete', { action: 'replace', route: authDecision.redirectTo, reason: authDecision.reason || 'route-auth-denied' });
      performReplace(authDecision.redirectTo);
    } else if (profile?.status === 'rejected') {
      trackGateEvent('approval_rejected', 'account-rejected');
      if (emailVerified) trackGateEvent('user_stuck_after_verification', 'account-rejected');
      if (segments.join('/') !== 'auth/pending') {
        startupLog('Navigation complete', { action: 'replace', route: '/auth/pending?state=rejected', reason: 'account-status' });
        performReplace('/auth/pending?state=rejected');
      } else {
        startupLog('Navigation complete', { route: 'auth/pending', reason: 'already-pending' });
      }
    } else if (profile?.status === 'suspended') {
      if (emailVerified) trackGateEvent('user_stuck_after_verification', 'account-suspended');
      if (segments.join('/') !== 'auth/pending') {
        startupLog('Navigation complete', { action: 'replace', route: '/auth/pending?state=suspended', reason: 'account-suspended' });
        performReplace('/auth/pending?state=suspended');
      } else {
        startupLog('Navigation complete', { route: 'auth/pending', reason: 'already-pending' });
      }
    } else if (profile?.status === 'deactivated') {
      if (emailVerified) trackGateEvent('user_stuck_after_verification', 'account-deactivated');
      if (segments.join('/') !== 'auth/pending') {
        startupLog('Navigation complete', { action: 'replace', route: '/auth/pending?state=deactivated', reason: 'account-deactivated' });
        performReplace('/auth/pending?state=deactivated');
      } else {
        startupLog('Navigation complete', { route: 'auth/pending', reason: 'already-pending' });
      }
    } else if (profileIssue) {
      const eventName = profileIssue === 'missing_profile_document' ? 'missing_profile_document' : profileIssue;
      trackGateEvent(eventName, profileIssue);
      if (emailVerified) trackGateEvent('user_stuck_after_verification', profileIssue);
      if (segments.join('/') !== 'auth/pending') {
        startupLog('Navigation complete', { action: 'replace', route: '/auth/pending', reason: profileIssue });
        performReplace('/auth/pending');
      } else {
        startupLog('Navigation complete', { route: 'auth/pending', reason: profileIssue });
      }
    } else if (user && !profile && !profileOffline) {
      trackGateEvent('missing_profile_document', 'missing-profile-document');
      if (emailVerified) trackGateEvent('user_stuck_after_verification', 'missing-profile-document');
      if (segments.join('/') !== 'auth/pending') {
        startupLog('Navigation complete', { action: 'replace', route: '/auth/pending', reason: 'missing-profile-document' });
        performReplace('/auth/pending');
      } else {
        startupLog('Navigation complete', { route: 'auth/pending', reason: 'missing-profile-document' });
      }
    } else if (profile?.status === 'pending' && !isSuperAdminAuth) {
      if (segments.join('/') !== 'auth/pending' && !inPublicUtilityRoute) {
        startupLog('Navigation complete', { action: 'replace', route: '/auth/pending?state=pending', reason: 'approval-pending' });
        performReplace('/auth/pending?state=pending');
      } else {
        startupLog('Navigation complete', { route: 'auth/pending', reason: 'already-pending' });
      }
    } else if (user) {
      if (user.uid && enteredAppTrackedRef.current !== user.uid) {
        enteredAppTrackedRef.current = user.uid;
        void markUserEnteredApp(user.uid);
      }
      if (inAuth && !inPendingAuthRoute) {
        startupLog('Navigation complete', { action: 'replace', route: '/', reason: 'approved-user-in-auth' });
        performReplace('/');
      } else if (!inAuth) {
        startupLog('Navigation complete', { route: segmentKey || '/', reason: 'approved-user' });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigationReady, user, profile, authLoading, emailVerified, segments, router, profileOffline, needsLegalAcceptance, onboardingStatus, signupVerificationFlowActive, needsGoogleProfileCompletion]);

  // Trigger first-time interactive app tour safely only once user enters main approved app
  useEffect(() => {
    const uid = user?.uid;
    const topSegment = String(segments[0] || '');
    const inRestrictedFlow =
      topSegment === 'auth' ||
      topSegment === 'legal-gate' ||
      topSegment === 'onboarding-entry' ||
      topSegment === 'register-madrasa' ||
      topSegment === 'unauthorized';
    const isApproved = profile?.status === 'approved' || hasSuperAdminAuthority({
      emailVerified,
      customClaims,
      profileRole: profile?.role,
      profileStatus: profile?.status,
    });
    if (
      !uid ||
      authLoading ||
      onboardingStatus !== 'complete' ||
      needsLegalAcceptance ||
      isAppLocked ||
      !isApproved ||
      inRestrictedFlow ||
      tutorialCheckedRef.current === uid
    ) {
      return;
    }

    tutorialCheckedRef.current = uid;
    let active = true;
    void isTutorialCompleted().then((done) => {
      if (active && !done) {
        setCurrentStep('dashboard');
        setShowTutorial(true);
      }
    });
    return () => {
      active = false;
    };
  }, [authLoading, isAppLocked, needsLegalAcceptance, onboardingStatus, profile?.email, profile?.status, segments, setCurrentStep, setShowTutorial, user?.email, user?.uid]);

  useEffect(() => {
    try {
      const diag = getReleaseDiagnostics();
      if (__DEV__) {
        console.log('[release_diagnostics]', diag);
      }
    } catch (error) {
      reportError(error, { kind: 'ui', screen: 'root_layout', code: 'release_diag_failed' });
    }
  }, []);

  useEffect(() => {
    const globalHandler = (err: any, isFatal?: boolean) => {
      reportError(err, { kind: 'ui', screen: 'global', code: isFatal ? 'fatal' : 'non_fatal' });
    };
    const maybe = (globalThis as any)?.ErrorUtils;
    const original = maybe?.getGlobalHandler ? maybe.getGlobalHandler() : null;
    if (maybe?.setGlobalHandler) maybe.setGlobalHandler(globalHandler);
    return () => {
      if (maybe?.setGlobalHandler && original) maybe.setGlobalHandler(original);
    };
  }, []);

  useEffect(() => {
    initPushNotifications()
      .then(() =>
        Promise.allSettled([
          syncAutomatedNotificationSchedules(),
          scheduleOfflinePrayerAlarms(undefined, undefined, { requestPermissionIfMissing: false }),
        ])
      )
      .catch((error) => {
      console.log('[Notifications] initPushNotifications effect ERROR', error);
    });
  }, []);

  useEffect(() => {
    try {
      I18nManager.allowRTL(false);
      I18nManager.forceRTL(false);
    } catch {
      // no-op
    }
  }, []);

  useEffect(() => {
    if (!user?.uid) return;
    if (pushRegisteredUserRef.current !== user.uid) {
      pushRegisteredUserRef.current = user.uid;
      registerDevicePushToken(user.uid).catch(() => {});
    }
    if (profile?.role === 'student') {
      checkAndTriggerInactivityNudge(user.uid, profile?.name || '').catch(() => {});
    }
  }, [user?.uid, profile?.role, profile?.name]);

  useEffect(() => {
    if (!user?.uid) return () => {};
    const tokenSub = Notifications.addPushTokenListener(async (event) => {
      const nextToken = String((event as any)?.data || '').trim();
      if (!nextToken) return;
      await registerDevicePushToken(user.uid);
    });
    return () => tokenSub.remove();
  }, [user?.uid]);

  // Foreground Realtime Notification Trigger — covers all 3 notification shapes:
  //   1. user_id == uid  (direct)
  //   2. user_id == 'all' (broadcast)
  //   3. user_id == 'role_targeted' (role or user_id list targeting)
  // Fires a local banner for any NEW notification that arrives while app is open.
  // Deduped by document ID to prevent duplicate banners.
  const activeNotificationDedupeSet = useMemo(() => new Set<string>(), []);

  useEffect(() => {
    if (!user?.uid) return () => {};
    const sessionStart = Date.now();
    const seenNotifIds = new Set<string>();

    function fireLocalBanner(docData: Record<string, unknown>, docId: string): void {
      const dedupeKey = String(docData.dedupe_id || docId).trim();
      if (seenNotifIds.has(dedupeKey) || activeNotificationDedupeSet.has(dedupeKey)) return;
      seenNotifIds.add(dedupeKey);
      activeNotificationDedupeSet.add(dedupeKey);
      const createdAt = (docData.created_at_ms as number) ||
        ((docData.created_at as any)?.toMillis ? (docData.created_at as any).toMillis() : 0);
      // Only banner for notifications that arrived in this session (±3s clock skew)
      if (createdAt < sessionStart - 3000) return;
      // Do not self-notify
      if (String(docData.actor_id || '') === (user?.uid ?? '')) return;
      const rawRoute = docData.route;
      const resolvedRouteStr =
        typeof rawRoute === 'string' && rawRoute.trim()
          ? rawRoute.trim()
          : typeof rawRoute === 'object' && rawRoute !== null && typeof (rawRoute as any).pathname === 'string'
          ? String((rawRoute as any).pathname)
          : '';
      const route =
        resolvedRouteStr ||
        ((docData.channel as string) === 'live_classes' ? '/live-class' : '/notifications');
      void Notifications.scheduleNotificationAsync({
        content: {
          title: String(docData.title || 'Suffah Notice'),
          body: String((docData.message as string | undefined) || (docData.body as string | undefined) || ''),
          sound: 'default',
          priority: Notifications.AndroidNotificationPriority.MAX,
          data: {
            ...((docData.data as Record<string, unknown>) || {}),
            url: route,
            channel: docData.channel || 'announcements',
          },
        },
        trigger: null,
      }).catch(() => {});
    }

    const activeOrg = (profile?.organization_id || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID).trim() || DEFAULT_ORGANIZATION_ID;

    try {
      const queries = buildScopedNotificationQueries({
        uid: user.uid,
        role: profile?.role,
        organizationId: activeOrg,
        limitCount: 20,
      });

      const unsubs = queries.map((entry) =>
        onSnapshot(
          entry.ref,
          (snapshot) => {
            snapshot.docChanges().forEach((change) => {
              if (change.type === 'added') {
                fireLocalBanner(change.doc.data() as Record<string, unknown>, change.doc.id);
              }
            });
          },
          (err) => {
            console.log(`[Notifications] realtime listener error (${entry.key}):`, err);
          }
        )
      );

      return () => {
        unsubs.forEach((unsub) => unsub());
      };
    } catch {
      return () => {};
    }
  }, [user?.uid, profile?.role, profile?.organization_id]);



  useEffect(() => {
    try {
      const deliveredDedup = new Set<string>();
      const markDeliveredFromNotification = (notification: Notifications.Notification | null) => {
        if (!notification || !user?.uid) return;
        const data = (notification.request.content.data || {}) as any;
        const dedupe = String(data?.push_dedupe_id || data?.dedupe_id || notification.request.identifier || '').trim();
        if (!dedupe || deliveredDedup.has(dedupe) || activeNotificationDedupeSet.has(dedupe)) return;
        deliveredDedup.add(dedupe);
        activeNotificationDedupeSet.add(dedupe);
        void markNotificationDelivered(dedupe, user.uid).catch(() => {});
      };
      const openFromResponse = (response: Notifications.NotificationResponse | null) => {
        if (!response) return;
        try {
          const data = (response.notification.request.content.data || {}) as any;
          const dedupe = String(data?.push_dedupe_id || response.notification.request.identifier || '').trim();
          if (dedupe && dedupeNotificationEvent(dedupe)) return;
          const route = resolveRouteFromNotificationData(data || {});
          if (!route) return;
          if (dedupe && user?.uid) {
            void markNotificationOpened(dedupe, user.uid, route).catch(() => {});
          }
          if (route.startsWith('/')) router.push(route as Href);
        } catch (error) {
          console.log('[Notifications] response handler ERROR', error);
        }
      };
      const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
        markDeliveredFromNotification(notification);
      });
      const sub = Notifications.addNotificationResponseReceivedListener((response) => openFromResponse(response));
      Notifications.getLastNotificationResponseAsync().then((response) => {
        if (response?.notification) markDeliveredFromNotification(response.notification);
        openFromResponse(response);
      }).catch(() => {});
      return () => { sub.remove(); receivedSub.remove(); };
    } catch (error) {
      console.log('[Notifications] addNotificationResponseReceivedListener ERROR', error);
      return () => {};
    }
  }, [router, user?.uid]);

  const showLoader = !splashHidden || authLoading || onboardingStatus === 'checking';

  return (
    <OnboardingProvider value={{ markEntryCompleteInSession }}>
      <View style={{ flex: 1 }}>
        <NetworkStatusBanner />
        <MaintenanceBanner />
        <ForceUpdateModal status={versionStatus} onRefresh={checkVersion} />
        <AppLockModal visible={isAppLocked} onUnlock={() => setIsAppLocked(false)} />
        <InAppTutorialOverlay />
        {children}
        <LiveClassFloatingBanner />
        <GlobalAudioMiniPlayer />
        {showLoader ? (
          <View style={[StyleSheet.absoluteFill, { zIndex: 9999, backgroundColor: COLORS.background }]}>
            <FullScreenLoader label={splashHidden ? 'Loading account…' : 'Starting app…'} />
          </View>
        ) : null}
      </View>
    </OnboardingProvider>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(SUFFAH_FONT_ASSETS);

  useEffect(() => {
    if (fontError) {
      console.warn('[Fonts] Offline font load fallback active:', fontError.message);
    }
  }, [fontError]);

  void fontsLoaded;

  return (
    <ErrorBoundary>
      <ThemeProvider>
      <LanguageProvider>
      <ToastProvider>
      <AuthProvider>
        <DataProvider>
          <GlobalAudioProvider>
            <TutorialProvider>
            <AuthGate>
            <Stack
              screenOptions={{
                headerShown: false,
                animation: 'fade_from_bottom',
                animationDuration: 220,
                contentStyle: { backgroundColor: COLORS.background },
              }}
            >
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="search" options={{ animation: 'fade' }} />
              <Stack.Screen name="course/[id]" />
              <Stack.Screen name="teacher/[id]" />
              <Stack.Screen name="teacher/students" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="teacher/lessons" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="teacher/assignments" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="teacher/progress" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="book/[id]" />
              <Stack.Screen name="chat/[id]" />
              <Stack.Screen name="call/[id]" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="live-class/[id]" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="guest-tools" options={{ animation: 'fade' }} />
              <Stack.Screen name="guest-quiz" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="recordings" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="offline-downloads" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="timetable" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="privacy" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="terms" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="community-guidelines" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="data-privacy" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="legal-gate" options={{ animation: 'fade' }} />
              <Stack.Screen name="unauthorized" options={{ animation: 'fade' }} />
              <Stack.Screen name="status" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="notifications" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="status-player" options={{ animation: 'fade' }} />
              <Stack.Screen name="settings" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="more" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="qibla" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="islamic-dashboard" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="islamic-calendar" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="ramadan" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="islamic-radio" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="hadeeth-enc" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="islamhouse-library" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="halal-checker" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="hadith/index" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="hadith/[book]" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="duas/index" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="duas/[category]" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="asma-ul-husna/index" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="asma-ul-husna/[id]" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="azaan-audio/index" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="salah-guide/index" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="sabaq-diary" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="feature-requests/index" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="feature-requests/new" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="join/[slug]" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="onboarding/start-madrasa" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="nearby-masjids" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="asma-un-nabi" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="muhasabah" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="wirasat" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="umrah-hajj" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="six-kalmas" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="zakat" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="prayer-times" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="tasbeeh" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="flashcards" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="taharat-tracker" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="quran" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="quran-reader" options={{ animation: 'slide_from_right', headerShown: false }} />
              <Stack.Screen name="ai-assistant" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="referral/index" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="verify-sanad" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="fatawa/index" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="fatawa/[id]" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="fatawa/manage" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="payment" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="live-class/index" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="payment-history" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="admin/organization-settings" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="admin/organizations" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="admin/platform-controls" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="admin/add-book" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="admin/users" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="admin/payments" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="admin/manage-academics" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="admin/analytics" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="admin/privacy-requests" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="admin/moderation" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="admin/security" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="admin/telemetry" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="admin/ai-quiz-maker" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="admin/manage-quizzes" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="admin/send-push" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="admin/feature-requests" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="admin/islamic-content" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="onboarding-entry" options={{ animation: 'fade' }} />
              <Stack.Screen name="onboarding-first-time" options={{ animation: 'fade' }} />
              <Stack.Screen name="select-madrasa" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="register-madrasa" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="auth/login" options={{ animation: 'fade' }} />
              <Stack.Screen name="auth/signup" options={{ animation: 'fade' }} />
              <Stack.Screen name="auth/complete-profile" options={{ animation: 'fade' }} />
              <Stack.Screen name="auth/pending" options={{ animation: 'fade' }} />
              <Stack.Screen name="auth/verify-redirect" options={{ animation: 'fade' }} />
              <Stack.Screen name="auth/change-email" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="auth/forgot-password" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="+not-found" options={{ headerShown: false, animation: 'fade' }} />
            </Stack>
            </AuthGate>
            </TutorialProvider>
          </GlobalAudioProvider>
        </DataProvider>
      </AuthProvider>
      </ToastProvider>
      </LanguageProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

