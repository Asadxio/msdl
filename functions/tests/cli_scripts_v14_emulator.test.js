/**
 * Standalone CLI Execution Tests under Firebase Admin v14 against Real Firebase Emulators:
 * Spawns actual child Node processes (no injected `db` mock/argument) for:
 * 1. functions/scripts/manageSuperAdminClaims.js (--verify, --grant --dry-run, --break-glass --dry-run)
 * 2. functions/scripts/auditAndNormalizeMemberships.js (dry-run, --apply, conflict preservation, idempotency, legacy retention)
 * 3. functions/scripts/migrateLegacyMediaUrls.js (dry-run, --revoke-tokens safety guard, --apply without revocation, external URL flagging)
 */
'use strict';

const assert = require('assert');
const path = require('path');
const { execFileSync } = require('child_process');

process.env.GCLOUD_PROJECT = 'madrasa-app-50d6c';
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
process.env.FIREBASE_STORAGE_EMULATOR_HOST = process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199';

const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { getStorage } = require('firebase-admin/storage');

if (!getApps().length) {
  initializeApp({
    projectId: 'madrasa-app-50d6c',
    storageBucket: 'madrasa-app-50d6c.appspot.com',
  });
}

const db = getFirestore();
const auth = getAuth();
const bucket = getStorage().bucket('madrasa-app-50d6c.appspot.com');

const scriptsDir = path.resolve(__dirname, '../scripts');

function runCli(scriptName, args = []) {
  const scriptPath = path.join(scriptsDir, scriptName);
  return execFileSync('node', [scriptPath, ...args], {
    cwd: path.resolve(__dirname, '..'),
    encoding: 'utf8',
    env: {
      ...process.env,
      GCLOUD_PROJECT: 'madrasa-app-50d6c',
      FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST,
      FIREBASE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST,
      FIREBASE_STORAGE_EMULATOR_HOST: process.env.FIREBASE_STORAGE_EMULATOR_HOST,
      FIREBASE_STORAGE_BUCKET: 'madrasa-app-50d6c.appspot.com',
    },
  });
}

async function clearCol(name) {
  const snap = await db.collection(name).get();
  if (snap.empty) return;
  const batch = db.batch();
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
}

async function run() {
  console.log('\n--- Standalone Firebase Admin v14 CLI Scripts Emulator Suite ---');

  // ── 1. manageSuperAdminClaims.js ────────────────────────────────────────────
  const cliUid = `cli_founder_${Date.now()}`;
  const cliEmail = `cli_founder_${Date.now()}@suffah.test`;
  try { await auth.deleteUser(cliUid); } catch {}
  await auth.createUser({
    uid: cliUid,
    email: cliEmail,
    password: 'StrongCliPassword123!',
    emailVerified: true,
  });
  await db.collection('users').doc(cliUid).set({
    name: 'CLI Test Founder',
    role: 'super_admin',
    status: 'approved',
    organization_id: 'mslb-main',
  });

  const logsBeforeClaims = (await db.collection('admin_logs').where('target_uid', '==', cliUid).get()).size;

  const verifyOut = runCli('manageSuperAdminClaims.js', ['--verify', '--email', cliEmail]);
  assert.ok(verifyOut.includes('Email Verified:   true'), 'Expected verified email output');
  assert.ok(verifyOut.includes('Verification:     NOT_MIGRATED_OR_UNVERIFIED'), 'Expected unmigrated claim state');

  const grantDryOut = runCli('manageSuperAdminClaims.js', ['--grant', '--email', cliEmail, '--dry-run']);
  assert.ok(grantDryOut.includes('DRY-RUN'), 'Expected dry-run banner');
  assert.ok(grantDryOut.includes('Planned Claims:   super_admin=true, role=super_admin'), 'Expected planned claims');

  const breakGlassDryOut = runCli('manageSuperAdminClaims.js', ['--break-glass', '--email', cliEmail, '--dry-run', '--reason', 'Drill']);
  assert.ok(breakGlassDryOut.includes('DRY-RUN complete'), 'Expected break-glass dry-run completion');

  const userAfterDry = await auth.getUser(cliUid);
  assert.ok(!userAfterDry.customClaims || !userAfterDry.customClaims.super_admin, 'Dry-run must NOT mutate Auth customClaims');
  const logsAfterClaims = (await db.collection('admin_logs').where('target_uid', '==', cliUid).get()).size;
  assert.strictEqual(logsAfterClaims, logsBeforeClaims, 'Dry-run must NOT write admin_logs');
  console.log('  [PASS] CLI-CLAIMS: manageSuperAdminClaims.js --verify, --grant --dry-run, --break-glass --dry-run (0 claim mutations)');

  // ── 2. auditAndNormalizeMemberships.js ──────────────────────────────────────
  await clearCol('organization_memberships');
  await db.collection('organization_memberships').doc('org_cli:u_legacy_1').set({
    organization_id: 'org_cli',
    user_id: 'u_legacy_1',
    role: 'student',
    status: 'active',
  });
  await db.collection('organization_memberships').doc('org_cli:u_conflict').set({
    organization_id: 'org_cli',
    user_id: 'u_conflict',
    role: 'student',
    status: 'active',
  });
  await db.collection('organization_memberships').doc('org_cli_u_conflict').set({
    id: 'org_cli_u_conflict',
    organization_id: 'org_cli',
    user_id: 'u_conflict',
    role: 'student',
    status: 'suspended',
  });

  const memDryOut = runCli('auditAndNormalizeMemberships.js', []);
  assert.ok(memDryOut.includes('Legacy Colon Records: 2'), 'Dry-run should detect 2 legacy colon records');
  assert.ok(memDryOut.includes('To Normalize:         1'), 'Dry-run should plan 1 normalization');
  assert.ok(memDryOut.includes('Conflicts Detected:   1'), 'Dry-run should detect 1 status conflict');
  assert.strictEqual((await db.collection('organization_memberships').doc('org_cli_u_legacy_1').get()).exists, false, 'Dry-run must not write canonical doc');

  const memApplyOut = runCli('auditAndNormalizeMemberships.js', ['--apply']);
  assert.ok(memApplyOut.includes('(APPLY)'));
  assert.ok(memApplyOut.includes('Conflicts Detected:   1'));
  assert.ok(memApplyOut.includes('Legacy Pruned:        0'), 'Legacy docs must stay preserved without --prune-legacy');

  const canonicalSnap = await db.collection('organization_memberships').doc('org_cli_u_legacy_1').get();
  const legacyStillSnap = await db.collection('organization_memberships').doc('org_cli:u_legacy_1').get();
  const conflictCanonicalAfter = await db.collection('organization_memberships').doc('org_cli_u_conflict').get();
  assert.strictEqual(canonicalSnap.exists, true, 'Canonical doc must exist after --apply');
  assert.strictEqual(canonicalSnap.data().migrated_from_id, 'org_cli:u_legacy_1');
  assert.strictEqual(legacyStillSnap.exists, true, 'Legacy doc must remain preserved when --prune-legacy is omitted');
  assert.strictEqual(conflictCanonicalAfter.data().status, 'suspended', 'Conflicting record must NOT be overwritten');

  const memReapplyOut = runCli('auditAndNormalizeMemberships.js', ['--apply']);
  assert.ok(memReapplyOut.includes('To Normalize:         0'), 'Re-running --apply must be 100% idempotent');
  console.log('  [PASS] CLI-MEM: auditAndNormalizeMemberships.js standalone dry-run, --apply, conflict protection, legacy retention & idempotency');

  // ── 3. migrateLegacyMediaUrls.js ────────────────────────────────────────────
  await clearCol('recordings');
  const testStoragePath = 'recordings/c_cli_1/lesson_1.m4a';
  await bucket.file(testStoragePath).save(Buffer.from('dummy m4a content'), {
    metadata: {
      contentType: 'audio/mp4',
      metadata: { firebaseStorageDownloadTokens: 'preserve-me-token' },
    },
  });

  await db.collection('recordings').doc('rec_cli_firebase').set({
    title: 'Legacy Firebase Recording',
    course_id: 'c_cli_1',
    organization_id: 'org_cli',
    file_url: 'https://firebasestorage.googleapis.com/v0/b/madrasa-app-50d6c.appspot.com/o/recordings%2Fc_cli_1%2Flesson_1.m4a?alt=media&token=preserve-me-token',
  });
  await db.collection('recordings').doc('rec_cli_ext_token').set({
    title: 'External Legacy Token URL',
    course_id: 'c_cli_1',
    organization_id: 'org_cli',
    file_url: 'https://cdn.example.com/audio/lesson.mp3?token=ext-999',
  });
  await db.collection('recordings').doc('rec_cli_ext_plain').set({
    title: 'External Legacy Plain URL',
    course_id: 'c_cli_1',
    organization_id: 'org_cli',
    file_url: 'https://cdn.example.com/audio/plain.mp3',
  });

  // Safety: --revoke-tokens WITHOUT --apply must NOT modify docs or revoke tokens
  const mediaDryRevokeOut = runCli('migrateLegacyMediaUrls.js', ['--revoke-tokens']);
  assert.ok(mediaDryRevokeOut.includes('(DRY-RUN)'));
  assert.ok(mediaDryRevokeOut.includes('Tokens Revoked: 0'));
  assert.ok((await db.collection('recordings').doc('rec_cli_firebase').get()).data().file_url.includes('token=preserve-me-token'));

  // Apply WITHOUT --revoke-tokens -> extracts storage_path, scrubs file_url, preserves Storage download token!
  const mediaApplyOut = runCli('migrateLegacyMediaUrls.js', ['--apply']);
  assert.ok(mediaApplyOut.includes('(APPLY)'));
  assert.ok(mediaApplyOut.includes('To Migrate:     1'));
  assert.ok(mediaApplyOut.includes('Tokens Revoked: 0'));
  const fbRecAfter = (await db.collection('recordings').doc('rec_cli_firebase').get()).data();
  assert.strictEqual(fbRecAfter.storage_path, testStoragePath);
  assert.strictEqual(fbRecAfter.file_url, '');
  const [metaAfter] = await bucket.file(testStoragePath).getMetadata();
  assert.strictEqual(
    metaAfter?.metadata?.firebaseStorageDownloadTokens,
    'preserve-me-token',
    'Storage download token must NOT be revoked unless --revoke-tokens is passed with --apply'
  );
  const extPlainAfter = (await db.collection('recordings').doc('rec_cli_ext_plain').get()).data();
  assert.strictEqual(extPlainAfter.file_url, 'https://cdn.example.com/audio/plain.mp3', 'Non-Firebase URL preserved');
  console.log('  [PASS] CLI-MEDIA: migrateLegacyMediaUrls.js standalone dry-run, --revoke-tokens guard, storage_path extraction & token preservation');

  console.log('\nALL 3 STANDALONE FIREBASE ADMIN V14 CLI SCRIPTS PASSED ON REAL EMULATORS (3/3)!\n');
}

run().catch((err) => {
  console.error('\n[FAIL]', err);
  process.exit(1);
});
