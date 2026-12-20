import fs from 'fs';
import path from 'path';
import { hasSuperAdminAuthority } from './founderPolicy';
import { hasPermission } from './rbac';
import { filterTeacherAssignedCourses } from './enrollments';
import { getAppCheckInitStatus } from './appCheck';

describe('Phase 2 Enterprise Security & Hardening Verification', () => {
  const frontendDir = path.resolve(__dirname, '..');

  it('Section 7: removes unused react-native-maps and Google Maps API key', () => {
    const appJson = fs.readFileSync(path.join(frontendDir, 'app.json'), 'utf8');
    const pkgJson = fs.readFileSync(path.join(frontendDir, 'package.json'), 'utf8');
    const manifestPath = path.join(frontendDir, 'android/app/src/main/AndroidManifest.xml');

    expect(pkgJson).not.toContain('"react-native-maps"');
    expect(appJson).not.toContain('"googleMaps"');
    expect(appJson).not.toContain('AIzaSyC4L8fnfXisqAzeEH0snYuxncP-gHMU6yA');
    // frontend/android/ is gitignored on clean CI checkouts; assert manifest when present locally.
    if (fs.existsSync(manifestPath)) {
      const manifest = fs.readFileSync(manifestPath, 'utf8');
      expect(manifest).not.toContain('com.google.android.geo.API_KEY');
      expect(manifest).not.toContain('AIzaSyC4L8fnfXisqAzeEH0snYuxncP-gHMU6yA');
    }
  });

  it('Section 1: rejects email-only / unverified / suspended RBAC escalation', () => {
    expect(
      hasSuperAdminAuthority({
        emailVerified: false,
        customClaims: { super_admin: true, role: 'super_admin' },
        profileRole: 'super_admin',
        profileStatus: 'approved',
      })
    ).toBe(false);

    expect(
      hasSuperAdminAuthority({
        emailVerified: true,
        customClaims: null,
        profileRole: 'student',
        profileStatus: 'approved',
      })
    ).toBe(false);

    expect(
      hasSuperAdminAuthority({
        emailVerified: true,
        customClaims: { super_admin: true, role: 'super_admin' },
        profileRole: 'super_admin',
        profileStatus: 'suspended',
      })
    ).toBe(false);

    expect(
      hasPermission(
        { uid: 'u1', name: 'Founder Email', email: 'sumraftm@gmail.com', role: 'student', status: 'approved' },
        'admin.users.manage'
      )
    ).toBe(false);
  });

  it('Section 1: AuthContext does not auto-write super_admin founder roles from client', () => {
    const authCtxSrc = fs.readFileSync(path.join(frontendDir, 'context/AuthContext.tsx'), 'utf8');
    expect(authCtxSrc).not.toContain("role: 'super_admin'");
    expect(authCtxSrc).toContain('refreshMyPrivilegedClaims');
  });

  it('Section 2: classRecordingCloud fails closed and never writes download tokens on recording upload; recordings disables external Linking', () => {
    const recCloudSrc = fs.readFileSync(path.join(frontendDir, 'lib/classRecordingCloud.ts'), 'utf8');
    const recordingsSrc = fs.readFileSync(path.join(frontendDir, 'app/recordings.tsx'), 'utf8');

    expect(recCloudSrc).not.toMatch(/\bgetDownloadURL\s*\(/);
    expect(recCloudSrc).not.toMatch(/import\s*\{[^}]*\bgetDownloadURL\b[^}]*\}\s*from\s*['"]firebase\/storage['"]/);
    expect(recordingsSrc).not.toContain('safeOpenExternal');
  });

  it('Section 5: prevents display-name substring course leakage and enforces org boundaries', () => {
    const courses = [
      { id: 'c1', name: 'Hifz', teacher_id: 'uid_fatima_noor', teacher_name: 'Ustaadha Fatima Noor', organization_id: 'org_a' },
      { id: 'c2', name: 'Fiqh', teacher_id: 'uid_fatima', teacher_name: 'Ustaadha Fatima', organization_id: 'org_b' },
    ];

    const matchingOnlyOwnOrgAndUid = filterTeacherAssignedCourses(
      courses,
      { id: 'uid_fatima', name: 'Fatima', organization_id: 'org_a' },
      'uid_fatima'
    );
    expect(matchingOnlyOwnOrgAndUid).toHaveLength(0);

    expect(filterTeacherAssignedCourses(courses, null, undefined)).toEqual([]);
  });

  it('Section 6: App Check readiness exposes safe status without claiming backend enforcement', () => {
    const appCheckSrc = fs.readFileSync(path.join(frontendDir, 'lib/appCheck.ts'), 'utf8');
    expect(appCheckSrc).not.toContain('debug-token-literal');
    expect(getAppCheckInitStatus().enforcedInBackend).toBe(false);
  });

  it('Section 6: decodeAppCheckJwtExpMs decodes JWT exp and falls back safely on opaque/invalid tokens', () => {
    const { decodeAppCheckJwtExpMs } = require('./appCheck');
    const expSec = Math.floor(1790000000);
    const payloadB64 = Buffer.from(JSON.stringify({ exp: expSec, sub: '1:123:android:abc' }), 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
    const fakeJwt = `eyJhbGciOiJSUzI1NiJ9.${payloadB64}.sig`;

    expect(decodeAppCheckJwtExpMs(fakeJwt, 1000)).toBe(expSec * 1000);
    expect(decodeAppCheckJwtExpMs('opaque-token', 1000)).toBe(1000 + 55 * 60 * 1000);
    expect(decodeAppCheckJwtExpMs('a.!!!invalid!!!.c', 1000)).toBe(1000 + 55 * 60 * 1000);
  });

  it('Section 6: native App Check CustomProvider bridge initializes native provider first and delegates JS SDK token retrieval', async () => {
    const initOrder: string[] = [];
    const configuredOptions: any[] = [];
    let capturedCustomProviderOptions: any = null;
    const rnAppObj = { name: '[DEFAULT]' };
    const rnAppCheckObj = { app: rnAppObj };

    const expSec = 1795000000;
    const payloadB64 = Buffer.from(JSON.stringify({ exp: expSec }), 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
    const sampleJwt = `hdr.${payloadB64}.sig`;

    let getTokenCalls = 0;
    const prevDebugEnv = process.env.EXPO_PUBLIC_APPCHECK_DEBUG_TOKEN;
    delete process.env.EXPO_PUBLIC_APPCHECK_DEBUG_TOKEN;

    try {
      let status: any = null;
      await jest.isolateModulesAsync(async () => {
        jest.doMock('react-native', () => ({
          Platform: { OS: 'android' },
        }));
        jest.doMock('@react-native-firebase/app', () => ({
          getApps: () => [rnAppObj],
          getApp: () => rnAppObj,
        }));
        jest.doMock('@react-native-firebase/app-check', () => ({
          ReactNativeFirebaseAppCheckProvider: class {
            configure(opts: any) {
              configuredOptions.push(opts);
            }
          },
          initializeAppCheck: (appArg: any) => {
            initOrder.push(`rnfb:${appArg?.name}`);
            return rnAppCheckObj;
          },
          getToken: async (_instance: any, forceRefresh?: boolean) => {
            getTokenCalls += 1;
            if (getTokenCalls === 1) {
              const err: any = new Error('provider not ready');
              err.code = 'appCheck/provider-not-ready';
              throw err;
            }
            expect(forceRefresh).toBe(false);
            return { token: sampleJwt };
          },
        }));
        jest.doMock('firebase/app-check', () => ({
          CustomProvider: class {
            _opts: any;
            constructor(opts: any) {
              this._opts = opts;
              capturedCustomProviderOptions = opts;
            }
          },
          initializeAppCheck: (appArg: any, opts: any) => {
            initOrder.push(`js:${appArg?.name}`);
            expect(opts.isTokenAutoRefreshEnabled).toBe(true);
            return {};
          },
          initializeAppCheckDebug: undefined,
        }));

        const { initializeSuffahAppCheck } = require('./appCheck');
        status = await initializeSuffahAppCheck({ name: '[DEFAULT]' } as any);
      });

      expect(status).toEqual({
        initialized: true,
        provider: 'rnfirebase_custom_bridge',
        enforcedInBackend: false,
        reason: expect.any(String),
      });
      expect(initOrder).toEqual(['rnfb:[DEFAULT]', 'js:[DEFAULT]']);
      expect(configuredOptions).toHaveLength(1);
      expect(configuredOptions[0]).toEqual({
        android: { provider: 'playIntegrity' },
        apple: { provider: 'appAttestWithDeviceCheckFallback' },
      });
      expect((globalThis as any).FIREBASE_APPCHECK_DEBUG_TOKEN).toBeUndefined();

      expect(typeof capturedCustomProviderOptions?.getToken).toBe('function');
      const bridgedToken = await capturedCustomProviderOptions.getToken();
      expect(getTokenCalls).toBe(2); // Retried once on provider-not-ready
      expect(bridgedToken).toEqual({
        token: sampleJwt,
        expireTimeMillis: expSec * 1000,
      });
    } finally {
      if (prevDebugEnv !== undefined) {
        process.env.EXPO_PUBLIC_APPCHECK_DEBUG_TOKEN = prevDebugEnv;
      }
    }
  });

  it('Section 6: native App Check bridge handles already-initialized idempotently and rejects empty native tokens', async () => {
    let capturedCustomProviderOptions: any = null;
    const rnAppObj = { name: '[DEFAULT]' };
    let status: any = null;

    await jest.isolateModulesAsync(async () => {
      jest.doMock('@react-native-firebase/app', () => ({
        getApps: () => [rnAppObj],
        getApp: () => rnAppObj,
      }));
      jest.doMock('@react-native-firebase/app-check', () => ({
        ReactNativeFirebaseAppCheckProvider: class {
          configure() {}
        },
        initializeAppCheck: () => ({ app: rnAppObj }),
        getToken: async () => ({ token: '   ' }),
      }));
      jest.doMock('firebase/app-check', () => ({
        CustomProvider: class {
          constructor(opts: any) {
            capturedCustomProviderOptions = opts;
          }
        },
        initializeAppCheck: () => {
          const err: any = new Error('already initialized');
          err.code = 'appCheck/already-initialized';
          throw err;
        },
      }));

      const { initializeSuffahAppCheck } = require('./appCheck');
      status = await initializeSuffahAppCheck({ name: '[DEFAULT]' } as any);
    });

    expect(status).toEqual({
      initialized: true,
      provider: 'rnfirebase_custom_bridge',
      enforcedInBackend: false,
      reason: expect.any(String),
    });
    await expect(capturedCustomProviderOptions.getToken()).rejects.toThrow(
      'Native App Check provider returned an empty token.'
    );
  });
});
