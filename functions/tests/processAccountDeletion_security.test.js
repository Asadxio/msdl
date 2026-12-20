/**
 * Security integration tests for processAccountDeletion & submitSignedInDeletionRequest
 * against the real Firebase Auth + Firestore Emulators:
 * 1. Unverified `public_web` request in `state: 'requested'` (`target_uid: null`,
 *    `verification_status: 'unverified'`) is still rejected with `failed-precondition`.
 * 2. Even a forged `public_web` request (`verification_status: 'verified'`, `target_uid: null`)
 *    without a verified server token in `privacy_verification_tokens` is rejected.
 * 3. Tenant `admin` from `org-alpha` CANNOT process a deletion request belonging to `org-beta`
 *    (rejected with `permission-denied`, state stays `'requested'`).
 * 4. Platform `super_admin` CAN process a `'requested'` deletion request from `org-beta`.
 * 5. `submitSignedInDeletionRequest` rejects anonymous users, blocks duplicate open requests,
 *    and records the request without deleting the user.
 */
const assert = require('assert');

process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';

const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');

if (!getApps().length) {
  initializeApp({
    projectId: 'madrasa-app-50d6c',
    databaseURL: 'https://madrasa-app-50d6c-default-rtdb.firebaseio.com',
    storageBucket: 'madrasa-app-50d6c.appspot.com',
  });
}

const db = getFirestore();
const auth = getAuth();

const { executeAccountDeletion } = require('../lib/privacy/processAccountDeletion');
const { executeSubmitSignedInDeletionRequest } = require('../lib/privacy/submitSignedInDeletionRequest');

class MockBucket {
  async getFiles() {
    return [[]];
  }
  async deleteFiles() {
    return [];
  }
}

async function seedAuthUser(uid, email) {
  try {
    await auth.deleteUser(uid);
  } catch {}
  await auth.createUser({ uid, email, password: 'TestPassword!123', emailVerified: true });
}

async function run() {
  const bucketOverride = new MockBucket();

  // 1. Unverified public_web request (state='requested', target_uid=null, verification_status='unverified')
  const unverifiedReqId = `unv_pub_${Date.now()}`;
  await db.collection('privacy_requests').doc(unverifiedReqId).set({
    user_id: 'anon_user_1',
    anonymous_requester_uid: 'anon_user_1',
    source: 'public_web',
    email: 'victim@example.com',
    type: 'deletion',
    reason: 'Requested without email verification',
    state: 'requested',
    verification_status: 'unverified',
    target_uid: null,
    created_at: FieldValue.serverTimestamp(),
    updated_at: FieldValue.serverTimestamp(),
  });

  let unverifiedErr = null;
  try {
    await executeAccountDeletion(
      { uid: 'super_1', role: 'super_admin', email: 'sumraftm@gmail.com' },
      { requestId: unverifiedReqId },
      { bucketOverride }
    );
  } catch (err) {
    unverifiedErr = err;
  }
  assert.ok(unverifiedErr, 'Unverified public_web request must be rejected');
  assert.strictEqual(unverifiedErr.code, 'failed-precondition');
  console.log('[PASS] Guard 1: Unverified public_web request in state=requested blocked (failed-precondition)');

  // 2. Forged public_web request with verification_status='verified' but target_uid=null & no server token
  const forgedReqId = `forged_pub_${Date.now()}`;
  await db.collection('privacy_requests').doc(forgedReqId).set({
    user_id: 'anon_user_2',
    source: 'public_web',
    email: 'victim2@example.com',
    type: 'deletion',
    reason: 'Attempted status spoof',
    state: 'requested',
    verification_status: 'verified',
    target_uid: null,
    created_at: FieldValue.serverTimestamp(),
    updated_at: FieldValue.serverTimestamp(),
  });

  let forgedErr = null;
  try {
    await executeAccountDeletion(
      { uid: 'super_1', role: 'super_admin', email: 'sumraftm@gmail.com' },
      { requestId: forgedReqId },
      { bucketOverride }
    );
  } catch (err) {
    forgedErr = err;
  }
  assert.ok(forgedErr, 'Public request without verified token must be rejected');
  assert.strictEqual(forgedErr.code, 'failed-precondition');
  console.log('[PASS] Guard 2: Forged public_web request without server token blocked (failed-precondition)');

  // 3. Cross-org tenant admin isolation check
  const orgBStudentUid = `orgb_student_${Date.now()}`;
  const orgBStudentEmail = `${orgBStudentUid}@example.com`;
  await seedAuthUser(orgBStudentUid, orgBStudentEmail);
  await db.collection('users').doc(orgBStudentUid).set({
    name: 'Org B Student',
    email: orgBStudentEmail,
    role: 'student',
    organization_id: 'org-beta',
    status: 'approved',
  });

  const orgAAdminUid = `orga_admin_${Date.now()}`;
  await db.collection('users').doc(orgAAdminUid).set({
    name: 'Org A Admin',
    email: `${orgAAdminUid}@example.com`,
    role: 'admin',
    organization_id: 'org-alpha',
    status: 'approved',
  });

  const submitRes = await executeSubmitSignedInDeletionRequest(
    { uid: orgBStudentUid, email: orgBStudentEmail, signInProvider: 'password' },
    { reason: 'Testing cross-org admin isolation and super_admin execution.' }
  );
  assert.strictEqual(submitRes.success, true);

  // Auth user must NOT be deleted automatically by submitSignedInDeletionRequest
  const authAfterSubmit = await auth.getUser(orgBStudentUid);
  assert.strictEqual(authAfterSubmit.uid, orgBStudentUid);

  // Duplicate open request must be blocked
  let dupErr = null;
  try {
    await executeSubmitSignedInDeletionRequest(
      { uid: orgBStudentUid, email: orgBStudentEmail, signInProvider: 'password' },
      { reason: 'Second duplicate deletion request.' }
    );
  } catch (err) {
    dupErr = err;
  }
  assert.ok(dupErr && dupErr.code === 'failed-precondition');
  console.log('[PASS] Guard 3: submitSignedInDeletionRequest recorded request without auto-delete and blocked duplicate');

  // Anonymous provider must be rejected
  let anonErr = null;
  try {
    await executeSubmitSignedInDeletionRequest(
      { uid: 'anon_caller', signInProvider: 'anonymous' },
      { reason: 'Anonymous attempt must fail.' }
    );
  } catch (err) {
    anonErr = err;
  }
  assert.ok(anonErr && anonErr.code === 'permission-denied');
  console.log('[PASS] Guard 4: Anonymous sign-in rejected by submitSignedInDeletionRequest');

  // Org A admin must be blocked from processing Org B's request, and state must remain 'requested'
  let crossOrgErr = null;
  try {
    await executeAccountDeletion(
      { uid: orgAAdminUid, role: 'admin', email: `${orgAAdminUid}@example.com`, organization_id: 'org-alpha' },
      { requestId: submitRes.requestId },
      { bucketOverride }
    );
  } catch (err) {
    crossOrgErr = err;
  }
  assert.ok(crossOrgErr, 'Org A admin must be denied on Org B request');
  assert.strictEqual(crossOrgErr.code, 'permission-denied');
  const reqAfterCrossOrgAttempt = (await db.collection('privacy_requests').doc(submitRes.requestId).get()).data();
  assert.strictEqual(reqAfterCrossOrgAttempt.state, 'requested', 'Cross-org denial must not mutate state to processing');
  console.log('[PASS] Guard 5: Cross-org admin rejected (permission-denied) and request state stayed requested');

  // 4. Platform super_admin CAN process Org B's 'requested' deletion request
  const superRes = await executeAccountDeletion(
    { uid: 'super_1', role: 'super_admin', email: 'sumraftm@gmail.com' },
    { requestId: submitRes.requestId },
    { bucketOverride }
  );
  assert.strictEqual(superRes.success, true);
  assert.strictEqual(superRes.targetUid, orgBStudentUid);
  const reqAfterSuper = (await db.collection('privacy_requests').doc(submitRes.requestId).get()).data();
  assert.strictEqual(reqAfterSuper.state, 'completed');
  console.log('[PASS] Guard 6: Platform super_admin processed org-beta requested deletion cleanly');
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('TEST FAILED:', err);
    process.exit(1);
  });
