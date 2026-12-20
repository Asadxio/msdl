/**
 * SUFFAH Super-Admin Custom Claims Provisioning & Emergency Break-Glass Recovery CLI
 *
 * Uses Firebase Admin SDK (Application Default Credentials / GOOGLE_APPLICATION_CREDENTIALS).
 * DRY-RUN BY DEFAULT: pass `--apply` to persist changes.
 *
 * Examples:
 *   node functions/scripts/manageSuperAdminClaims.js --verify --email sumraftm@gmail.com
 *   node functions/scripts/manageSuperAdminClaims.js --grant --email sumraftm@gmail.com --dry-run
 *   node functions/scripts/manageSuperAdminClaims.js --grant --email sumraftm@gmail.com --apply
 *   node functions/scripts/manageSuperAdminClaims.js --revoke --uid <UID> --apply --reason "Privilege rotation"
 *   node functions/scripts/manageSuperAdminClaims.js --break-glass --email sumraftm@gmail.com --apply --reason "Emergency recovery"
 */
'use strict';

const { initializeApp, getApps, getApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

function parseArgs(argv) {
  const args = {
    apply: false,
    mode: 'verify',
    uid: '',
    email: '',
    orgId: 'mslb-main',
    reason: 'CLI privilege administration',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--apply') args.apply = true;
    else if (token === '--dry-run') args.apply = false;
    else if (token === '--verify') args.mode = 'verify';
    else if (token === '--grant') args.mode = 'grant';
    else if (token === '--revoke') args.mode = 'revoke';
    else if (token === '--break-glass') args.mode = 'break-glass';
    else if (token === '--uid' && argv[i + 1]) args.uid = String(argv[++i]).trim();
    else if (token.startsWith('--uid=')) args.uid = token.slice(6).trim();
    else if (token === '--email' && argv[i + 1]) args.email = String(argv[++i]).trim().toLowerCase();
    else if (token.startsWith('--email=')) args.email = token.slice(8).trim().toLowerCase();
    else if (token === '--org' && argv[i + 1]) args.orgId = String(argv[++i]).trim();
    else if (token.startsWith('--org=')) args.orgId = token.slice(6).trim();
    else if (token === '--reason' && argv[i + 1]) args.reason = String(argv[++i]).trim();
    else if (token.startsWith('--reason=')) args.reason = token.slice(9).trim();
  }
  return args;
}

async function resolveAuthUser(auth, uid, email) {
  if (uid) return auth.getUser(uid);
  if (email) return auth.getUserByEmail(email);
  throw new Error('Specify --uid <uid> or --email <email>.');
}

async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);

  if (!getApps().length) {
    initializeApp();
  }
  const app = getApp();
  const auth = getAuth(app);
  const db = getFirestore(app);

  const user = await resolveAuthUser(auth, args.uid, args.email);
  const userDocRef = db.collection('users').doc(user.uid);
  const userSnap = await userDocRef.get();
  const userData = userSnap.exists ? userSnap.data() : {};
  const existingClaims = user.customClaims || {};

  const mfaCount = Array.isArray(user.multiFactor && user.multiFactor.enrolledFactors)
    ? user.multiFactor.enrolledFactors.length
    : 0;

  console.log('====================================================');
  console.log(`SUFFAH Super-Admin Claims Tool (${args.apply ? 'APPLY' : 'DRY-RUN'})`);
  console.log('====================================================');
  console.log(`Mode:             ${args.mode}`);
  console.log(`UID:              ${user.uid.slice(0, 8)}***`);
  console.log(`Email Verified:   ${Boolean(user.emailVerified)}`);
  console.log(`Disabled in Auth: ${Boolean(user.disabled)}`);
  console.log(`MFA Factors:      ${mfaCount}`);
  console.log(`Firestore Role:   ${userData.role || 'none'} (status=${userData.status || 'missing'})`);
  console.log(`Current Claims:   super_admin=${Boolean(existingClaims.super_admin)}, role=${existingClaims.role || 'none'}`);

  if (args.mode === 'verify') {
    const ok = Boolean(existingClaims.super_admin === true && existingClaims.role === 'super_admin' && user.emailVerified);
    console.log(`Verification:     ${ok ? 'READY' : 'NOT_MIGRATED_OR_UNVERIFIED'}`);
    return;
  }

  if ((args.mode === 'grant' || args.mode === 'break-glass') && !user.emailVerified) {
    throw new Error('Refusing to grant super_admin claims to an account whose email is not verified.');
  }

  const nextClaims =
    args.mode === 'revoke'
      ? {
          ...existingClaims,
          role: 'student',
          super_admin: false,
          org_id: userData.organization_id || args.orgId,
          claims_version: 2,
        }
      : {
          ...existingClaims,
          role: 'super_admin',
          super_admin: true,
          org_id: userData.organization_id || args.orgId,
          claims_version: 2,
        };

  console.log(`Planned Claims:   super_admin=${nextClaims.super_admin}, role=${nextClaims.role}, org=${nextClaims.org_id}`);

  if (!args.apply) {
    console.log('DRY-RUN complete. Re-run with --apply to write Custom Claims.');
    return;
  }

  await auth.setCustomUserClaims(user.uid, nextClaims);
  if (args.mode === 'revoke') {
    await auth.revokeRefreshTokens(user.uid);
  }

  const now = FieldValue.serverTimestamp();
  await userDocRef.set(
    {
      role: nextClaims.role,
      status: args.mode === 'revoke' ? (userData.status || 'approved') : 'approved',
      organization_id: nextClaims.org_id,
      claims_synced_at: now,
      claims_version: 2,
      updated_at: now,
    },
    { merge: true }
  );

  await db.collection('admin_logs').add({
    action: args.mode === 'break-glass'
      ? 'break_glass_super_admin_recovery'
      : args.mode === 'revoke'
        ? 'super_admin_claims_revoked'
        : 'super_admin_claims_granted',
    target_uid: user.uid,
    reason: args.reason,
    source: 'cli:manageSuperAdminClaims',
    created_at: now,
  });

  console.log('APPLIED successfully. Target user must refresh ID token to receive updated claims.');
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Error:', err.message || err);
      process.exit(1);
    });
}

module.exports = { parseArgs, main };
