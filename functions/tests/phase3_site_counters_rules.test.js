/**
 * Phase 3 Website Privacy-Friendly Analytics Counter Rules Verification
 * Verifies strict +1 increment enforcement, whitelisted IDs, zero PII,
 * founder/super-admin read restriction, and zero loosening of existing rules.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const firebase = require('firebase/compat/app');
require('firebase/compat/firestore');

const { increment, serverTimestamp } = firebase.firestore.FieldValue;

const repoRoot = path.resolve(__dirname, '../../');
const firestoreRules = fs.readFileSync(path.join(repoRoot, 'firestore.rules'), 'utf8');
const PROJECT_ID = process.env.GCLOUD_PROJECT || 'demo-suffah-counters';

let passed = 0;
let failed = 0;

async function check(name, fn) {
  try {
    await fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${name}: ${err.stack || err.message}`);
    failed++;
  }
}

(async () => {
  const testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: firestoreRules, host: '127.0.0.1', port: 8080 },
  });

  await testEnv.clearFirestore();

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection('users').doc('founder_1').set({
      uid: 'founder_1',
      email: 'xioasad@gmail.com',
      role: 'super_admin',
      status: 'approved',
      founder: true,
      organization_id: 'mslb-main',
    });
    await db.collection('users').doc('student_1').set({
      uid: 'student_1',
      email: 'student1@org1.edu',
      role: 'student',
      status: 'approved',
      organization_id: 'mslb-main',
    });
  });

  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const anonDb = testEnv.authenticatedContext('anon_visitor_1', {
    firebase: { sign_in_provider: 'anonymous' },
  }).firestore();
  const studentDb = testEnv.authenticatedContext('student_1', {
    email: 'student1@org1.edu',
    email_verified: true,
  }).firestore();
  const founderDb = testEnv.authenticatedContext('founder_1', {
    email: 'xioasad@gmail.com',
    email_verified: true,
  }).firestore();

  console.log('--- public_site_counters Rules Suite ---');

  await check('SC-01: Unauthenticated visitor CANNOT create, update, read, or delete counters (DENY)', async () => {
    await assertFails(unauthDb.collection('public_site_counters').doc('register_click').set({ count: 1, updated_at: serverTimestamp() }));
    await assertFails(unauthDb.collection('public_site_counters').doc('register_click').get());
    await assertFails(unauthDb.collection('public_site_counters').doc('register_click').delete());
  });

  await check('SC-02: Anonymous visitor CANNOT create non-whitelisted metric ID (DENY)', async () => {
    await assertFails(anonDb.collection('public_site_counters').doc('evil_metric').set({ count: 1, updated_at: serverTimestamp() }));
  });

  await check('SC-03: Anonymous visitor CANNOT create with count != 1 or extra PII fields (DENY)', async () => {
    await assertFails(anonDb.collection('public_site_counters').doc('register_click').set({ count: 50, updated_at: serverTimestamp() }));
    await assertFails(anonDb.collection('public_site_counters').doc('register_click').set({
      count: 1,
      updated_at: serverTimestamp(),
      ip: '127.0.0.1',
    }));
  });

  await check('SC-04: Anonymous visitor CANNOT create with spoofed client timestamp (DENY)', async () => {
    await assertFails(anonDb.collection('public_site_counters').doc('register_click').set({
      count: 1,
      updated_at: new Date('2020-01-01T00:00:00Z'),
    }));
  });

  await check('SC-05: Anonymous visitor CAN create whitelisted metrics with count: 1 + serverTimestamp (ALLOW)', async () => {
    await assertSucceeds(anonDb.collection('public_site_counters').doc('register_click').set({ count: 1, updated_at: serverTimestamp() }));
    await assertSucceeds(anonDb.collection('public_site_counters').doc('form_submit').set({ count: 1, updated_at: serverTimestamp() }));
    await assertSucceeds(anonDb.collection('public_site_counters').doc('playstore_click').set({ count: 1, updated_at: serverTimestamp() }));
  });

  await check('SC-06: Anonymous visitor CAN increment by +1 via FieldValue.increment(1) + serverTimestamp (ALLOW)', async () => {
    await assertSucceeds(anonDb.collection('public_site_counters').doc('register_click').update({
      count: increment(1),
      updated_at: serverTimestamp(),
    }));
  });

  await check('SC-07: Anonymous visitor CANNOT increment by +2, -1, reset to 999, or attach extra fields (DENY)', async () => {
    await assertFails(anonDb.collection('public_site_counters').doc('register_click').update({
      count: increment(2),
      updated_at: serverTimestamp(),
    }));
    await assertFails(anonDb.collection('public_site_counters').doc('register_click').update({
      count: increment(-1),
      updated_at: serverTimestamp(),
    }));
    await assertFails(anonDb.collection('public_site_counters').doc('register_click').update({
      count: 999,
      updated_at: serverTimestamp(),
    }));
    await assertFails(anonDb.collection('public_site_counters').doc('register_click').update({
      count: increment(1),
      updated_at: serverTimestamp(),
      ua: 'spoof',
    }));
  });

  await check('SC-08: Anonymous visitor & normal student CANNOT read or delete counters (DENY)', async () => {
    await assertFails(anonDb.collection('public_site_counters').doc('register_click').get());
    await assertFails(studentDb.collection('public_site_counters').doc('register_click').get());
    await assertFails(anonDb.collection('public_site_counters').doc('register_click').delete());
    await assertFails(studentDb.collection('public_site_counters').doc('register_click').delete());
  });

  await check('SC-09: Founder CAN read verified aggregate count == 2 (ALLOW)', async () => {
    const snap = await assertSucceeds(founderDb.collection('public_site_counters').doc('register_click').get());
    assert.strictEqual(snap.exists, true);
    assert.strictEqual(snap.data().count, 2);
  });

  await check('SC-10: Existing approved student CAN still read own /users doc & unauthorized doc still denied', async () => {
    const snap = await assertSucceeds(studentDb.collection('users').doc('student_1').get());
    assert.strictEqual(snap.exists, true);
    await assertFails(studentDb.collection('users').doc('founder_1').get());
  });

  console.log(`\nPHASE 3 COUNTER RULES RESULTS: ${passed} PASSED | ${failed} FAILED`);
  await testEnv.cleanup();
  process.exit(failed > 0 ? 1 : 0);
})().catch((err) => {
  console.error('Fatal emulator error:', err);
  process.exit(1);
});
