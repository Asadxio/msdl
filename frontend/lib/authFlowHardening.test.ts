import fs from 'fs';
import path from 'path';
import { normalizeFirebaseError } from './errors';

const frontendDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(frontendDir, '..');

describe('Auth flow hardening regressions (signup, signin, reset, rules)', () => {
  it('allows validated gender enum across Firestore user and public_profiles rules', () => {
    const rules = fs.readFileSync(path.join(repoRoot, 'firestore.rules'), 'utf8');

    const userCreateFn = rules.slice(rules.indexOf('function isValidUserCreate'), rules.indexOf('function isCallerSuperAdmin'));
    expect(userCreateFn).toContain("'gender'");
    expect(userCreateFn).toContain("d.gender in ['male', 'female', 'unspecified']");

    const adminUpdateFn = rules.slice(rules.indexOf('function isValidUserUpdateByAdmin'), rules.indexOf('// 4. ACADEMICS'));
    expect(adminUpdateFn).toContain("'gender'");
    expect(adminUpdateFn).toContain("d.gender in ['male', 'female', 'unspecified']");

    const publicProfileFn = rules.slice(rules.indexOf('function isValidPublicProfileCommon'), rules.indexOf('function isValidPublicProfileSelfFlags'));
    expect(publicProfileFn).toContain("'gender'");
    expect(publicProfileFn).toContain("d.gender in ['male', 'female', 'unspecified']");

    const selfUpdateFn = rules.slice(rules.indexOf('function isValidSelfUserUpdate'), rules.indexOf('function canUpdateUserDocument'));
    expect(selfUpdateFn).toContain("'gender'");
    expect(selfUpdateFn).toContain("d.gender in ['male', 'female', 'unspecified']");
  });

  it('normalizes permission-denied, rate-limit, unavailable, and timeout errors cleanly', () => {
    expect(
      normalizeFirebaseError({ code: 'permission-denied', message: 'Missing or insufficient permissions.' }, 'fallback')
    ).toContain('server permission mismatch');
    expect(
      normalizeFirebaseError({ message: 'Missing or insufficient permissions.' }, 'fallback')
    ).toContain('server permission mismatch');
    expect(
      normalizeFirebaseError({ code: 'auth/too-many-requests', message: 'too many' }, 'fallback')
    ).toContain('Too many attempts');
    expect(
      normalizeFirebaseError({ code: 'unavailable', message: 'Service unavailable' }, 'fallback')
    ).toContain('taking longer than expected');
    expect(
      normalizeFirebaseError({ code: 'auth/operation-not-allowed', message: 'disabled' }, 'fallback')
    ).toContain('currently unavailable');
    expect(
      normalizeFirebaseError(new Error('Profile initialization timed out'), 'fallback')
    ).toContain('Connection is slow or unavailable');
  });

  it('preserves exact passwords, adds legacy gender retry, and avoids deleting users on timeout', () => {
    const authSrc = fs.readFileSync(path.join(frontendDir, 'context/AuthContext.tsx'), 'utf8');

    expect(authSrc).not.toContain('const normalizedPassword = password.trim()');
    expect(authSrc).toContain('writeUserDocWithLegacyGenderFallback');
    expect(authSrc).toContain('writePublicProfileNonFatal');
    expect(authSrc).toContain('Do NOT delete the Auth user on timeout');
    expect(authSrc).toContain('await firebaseSignOut(auth).catch(() => {})');
    expect(authSrc).toContain("return 'This email is already registered. Please sign in instead.'");
    expect(authSrc).toContain('sendPasswordResetEmailWithFallback');
    expect(authSrc).not.toContain("void dispatchWelcomeNotification(cred.user.uid, safeName)");
    expect(authSrc).toContain('if (firebaseUser.emailVerified && nextProfile.status === \'approved\')');
  });

  it('hardens signup, login, forgot-password, pending, and verify-redirect screens', () => {
    const signupSrc = fs.readFileSync(path.join(frontendDir, 'app/auth/signup.tsx'), 'utf8');
    const loginSrc = fs.readFileSync(path.join(frontendDir, 'app/auth/login.tsx'), 'utf8');
    const forgotSrc = fs.readFileSync(path.join(frontendDir, 'app/auth/forgot-password.tsx'), 'utf8');
    const pendingSrc = fs.readFileSync(path.join(frontendDir, 'app/auth/pending.tsx'), 'utf8');
    const layoutSrc = fs.readFileSync(path.join(frontendDir, 'app/_layout.tsx'), 'utf8');
    const verifyRedirectPath = path.join(frontendDir, 'app/auth/verify-redirect.tsx');

    expect(signupSrc).toContain('switchOrganization(searchParams.orgId)');
    expect(signupSrc).toContain('Math.max(insets.bottom, 24) + 32');
    expect(signupSrc).not.toContain('[FUTURE_ARCHITECTURE] Phone capability trigger placeholder');
    expect(signupSrc).toContain('disabled={loading}');
    expect(signupSrc).not.toContain('disabled={loading || !formIsValid}');
    expect(signupSrc).toContain("isDarkMode ? '#34D399' : '#005F46'");

    expect(loginSrc).toContain('Math.max(insets.bottom, 24) + 32');
    expect(loginSrc).toContain("isDarkMode ? '#34D399' : '#005F46'");

    expect(forgotSrc).toContain('Math.max(insets.bottom, 24) + 36');
    expect(forgotSrc).toContain('onSubmitEditing={handleReset}');
    expect(forgotSrc).toContain("isDarkMode ? '#34D399' : '#005F46'");

    expect(pendingSrc).not.toContain('isFounderEmail');
    expect(pendingSrc).toContain('hasSuperAdminAuthority');

    expect(fs.existsSync(verifyRedirectPath)).toBe(true);
    expect(layoutSrc).toContain('<Stack.Screen name="auth/verify-redirect"');
    expect(layoutSrc).toContain('<Stack.Screen name="auth/complete-profile"');
    expect(layoutSrc).toContain('needsGoogleProfileCompletion');
  });

  it('wires Google Sign-In, Complete Profile, Teacher verification, and removes runtime founder-email bypasses', () => {
    const appJson = fs.readFileSync(path.join(frontendDir, 'app.json'), 'utf8');
    const authSrc = fs.readFileSync(path.join(frontendDir, 'context/AuthContext.tsx'), 'utf8');
    const loginSrc = fs.readFileSync(path.join(frontendDir, 'app/auth/login.tsx'), 'utf8');
    const signupSrc = fs.readFileSync(path.join(frontendDir, 'app/auth/signup.tsx'), 'utf8');
    const completeProfileSrc = fs.readFileSync(path.join(frontendDir, 'app/auth/complete-profile.tsx'), 'utf8');
    const claimTeacherSrc = fs.readFileSync(path.join(repoRoot, 'functions/src/teachers/claimTeacherAccessCode.ts'), 'utf8');
    const createTeacherSrc = fs.readFileSync(path.join(repoRoot, 'functions/src/teachers/createOrganizationTeacher.ts'), 'utf8');

    expect(appJson).toContain('"@react-native-google-signin/google-signin"');
    expect(authSrc).toContain('signInWithGoogle');
    expect(authSrc).toContain('completeGoogleProfile');
    expect(authSrc).toContain('signOutGoogleNative');
    expect(authSrc).toContain('auth/account-exists-with-different-credential');
    expect(authSrc).toContain('Never overwrite an existing profile');

    expect(loginSrc).toContain('GoogleSignInButton');
    expect(signupSrc).toContain('GoogleSignInButton');
    expect(completeProfileSrc).toContain('completeGoogleProfile');
    expect(completeProfileSrc).toContain('complete-profile-terms-checkbox');
    expect(completeProfileSrc).toContain('complete-profile-age-minor');

    expect(claimTeacherSrc).toContain('if (!user.emailVerified)');
    expect(claimTeacherSrc).toContain('public_profiles');
    expect(claimTeacherSrc).toContain('organization_memberships');
    expect(createTeacherSrc).not.toContain('data.password.trim()');

    // Ensure zero active admin/tab/lib runtime files rely on deprecated isFounderEmail/isOwnerEmail
    const auditedFiles = [
      'app/(tabs)/about.tsx',
      'app/(tabs)/library.tsx',
      'app/admin/add-book.tsx',
      'app/admin/analytics.tsx',
      'app/admin/islamic-content.tsx',
      'app/admin/manage-academics.tsx',
      'app/admin/organizations.tsx',
      'app/admin/organization-settings.tsx',
      'app/admin/payments.tsx',
      'app/admin/privacy-requests.tsx',
      'app/admin/users.tsx',
      'app/more/index.tsx',
      'app/auth/pending.tsx',
      'components/admin/AdminDashboard.tsx',
      'app/chat/[id].tsx',
      'app/payment.tsx',
      'app/register-madrasa.tsx',
      'app/timetable.tsx',
      'context/DataContext.tsx',
      'lib/adminLogs.ts',
      'lib/notifications.ts',
    ];
    for (const rel of auditedFiles) {
      const src = fs.readFileSync(path.join(frontendDir, rel), 'utf8');
      expect(src).not.toContain('isFounderEmail');
      expect(src).not.toContain('isOwnerEmail');
    }
  });
});
