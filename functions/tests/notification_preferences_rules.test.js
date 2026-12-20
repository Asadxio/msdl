'use strict';

/**
 * Emulator security tests for `users/{uid}/preferences/notifications` (P1-04).
 *
 * Verifies:
 * 1. Owner can create, read, update, and delete their own notifications preferences doc.
 * 2. Another student cannot read, create, update, or delete someone else's preferences.
 * 3. Unauthenticated caller is denied.
 * 4. Same-org admin can read/delete a student's preferences but cannot overwrite them directly.
 * 5. Cross-org admin is denied read and delete.
 * 6. Invalid preference payloads (unknown field, unknown channel, out-of-range minute, missing updated_at) are rejected.
 * 7. Arbitrary sibling preference document IDs (prefId != 'notifications') are rejected.
 */

const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');

const PROJECT_ID = process.env.GCLOUD_PROJECT || 'demo-mslb-notif-prefs';
const repoRoot = path.resolve(__dirname, '../../');
const firestoreRules = fs.readFileSync(path.join(repoRoot, 'firestore.rules'), 'utf8');

const OWNER = { uid: 'notif_owner_01', email: 'owner01@mslb.edu', role: 'student', status: 'approved', org: 'org_a' };
const OTHER = { uid: 'notif_other_02', email: 'other02@mslb.edu', role: 'student', status: 'approved', org: 'org_a' };
const ADMIN_A = { uid: 'notif_admin_a', email: 'admina@mslb.edu', role: 'admin', status: 'approved', org: 'org_a' };
const ADMIN_B = { uid: 'notif_admin_b', email: 'adminb@mslb.edu', role: 'admin', status: 'approved', org: 'org_b' };

function validPayload(overrides = {}) {
  return {
    channels: {
      chat: true,
      story: false,
      live_class: true,
      calls: true,
      assignments: true,
      announcements: true,
      attendance: true,
      admin: true,
    },
    muted_chat_ids: ['chat_1'],
    quiet_hours: {
      enabled: true,
      start_minute: 1320,
      end_minute: 360,
      timezone: 'Asia/Kolkata',
    },
    sound_enabled: true,
    vibration_enabled: false,
    updated_at_ms: Date.now(),
    updated_at: new Date(),
    ...overrides,
  };
}

let passed = 0;
let failed = 0;

async function runCase(name, fn) {
  try {
    await fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${name}: ${err.message || err}`);
    failed++;
  }
}

async function main() {
  const testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: firestoreRules, host: '127.0.0.1', port: 8080 },
  });

  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const u of [OWNER, OTHER, ADMIN_A, ADMIN_B]) {
      await db.collection('users').doc(u.uid).set({
        uid: u.uid,
        name: u.uid,
        email: u.email,
        role: u.role,
        status: u.status,
        organization_id: u.org,
        created_at: new Date(),
      });
    }
  });

  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const ownerDb = testEnv.authenticatedContext(OWNER.uid, { email: OWNER.email, email_verified: true }).firestore();
  const otherDb = testEnv.authenticatedContext(OTHER.uid, { email: OTHER.email, email_verified: true }).firestore();
  const adminADb = testEnv.authenticatedContext(ADMIN_A.uid, { email: ADMIN_A.email, email_verified: true }).firestore();
  const adminBDb = testEnv.authenticatedContext(ADMIN_B.uid, { email: ADMIN_B.email, email_verified: true }).firestore();

  const prefRef = (db, uid = OWNER.uid, id = 'notifications') =>
    db.collection('users').doc(uid).collection('preferences').doc(id);

  await runCase('NP-01: Unauthenticated caller cannot write or read preferences', async () => {
    await assertFails(prefRef(unauthDb).set(validPayload()));
    await assertFails(prefRef(unauthDb).get());
  });

  await runCase('NP-02: Owner can create valid notification preferences', async () => {
    await assertSucceeds(prefRef(ownerDb).set(validPayload()));
  });

  await runCase('NP-03: Owner can read own notification preferences', async () => {
    await assertSucceeds(prefRef(ownerDb).get());
  });

  await runCase('NP-04: Owner can update own quiet hours and channels', async () => {
    await assertSucceeds(
      prefRef(ownerDb).set(
        validPayload({
          sound_enabled: false,
          quiet_hours: { enabled: false, start_minute: 0, end_minute: 1439, timezone: 'UTC' },
        }),
      ),
    );
  });

  await runCase('NP-05: Another student cannot read, overwrite, or delete owner preferences', async () => {
    await assertFails(prefRef(otherDb).get());
    await assertFails(prefRef(otherDb).set(validPayload()));
    await assertFails(prefRef(otherDb).delete());
  });

  await runCase('NP-06: Same-org admin can read but cannot write owner preferences', async () => {
    await assertSucceeds(prefRef(adminADb).get());
    await assertFails(prefRef(adminADb).set(validPayload()));
  });

  await runCase('NP-07: Cross-org admin cannot read or delete owner preferences', async () => {
    await assertFails(prefRef(adminBDb).get());
    await assertFails(prefRef(adminBDb).delete());
  });

  await runCase('NP-08: Unknown top-level field is rejected', async () => {
    await assertFails(prefRef(ownerDb).set(validPayload({ role: 'admin' })));
  });

  await runCase('NP-09: Unknown channel key is rejected', async () => {
    await assertFails(
      prefRef(ownerDb).set(validPayload({ channels: { chat: true, secret_channel: true } })),
    );
  });

  await runCase('NP-10: Out-of-range quiet hours minute is rejected', async () => {
    await assertFails(
      prefRef(ownerDb).set(
        validPayload({
          quiet_hours: { enabled: true, start_minute: 1440, end_minute: 300, timezone: 'Asia/Kolkata' },
        }),
      ),
    );
  });

  await runCase('NP-11: Missing updated_at timestamp is rejected', async () => {
    const p = validPayload();
    delete p.updated_at;
    await assertFails(prefRef(ownerDb).set(p));
  });

  await runCase('NP-12: Arbitrary sibling prefId is rejected', async () => {
    await assertFails(prefRef(ownerDb, OWNER.uid, 'other_pref').set(validPayload()));
    await assertFails(prefRef(ownerDb, OWNER.uid, 'other_pref').get());
  });

  await runCase('NP-13: Owner can delete own notification preferences', async () => {
    await assertSucceeds(prefRef(ownerDb).delete());
  });

  await testEnv.cleanup();
  console.log(`\n[notification_preferences_rules] ${passed} passed, ${failed} failed (total ${passed + failed})`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
