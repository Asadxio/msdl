/**
 * Real Firebase Emulator Integration Tests for Admin User-Management & Moderation Cloud Functions:
 * - executeAdminManageUser
 * - executeAdminBulkUpdateUsersStatus
 * - executeModerateUserAction
 * Also verifies student self-profile updates remain preserved via Firestore rules.
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';

const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { initializeTestEnvironment, assertSucceeds } = require('@firebase/rules-unit-testing');

if (!getApps().length) {
  initializeApp({
    projectId: 'madrasa-app-50d6c',
    databaseURL: 'https://madrasa-app-50d6c-default-rtdb.firebaseio.com',
    storageBucket: 'madrasa-app-50d6c.appspot.com',
  });
}

const db = getFirestore();
const auth = getAuth();

const {
  executeAdminManageUser,
  executeAdminBulkUpdateUsersStatus,
  executeModerateUserAction,
} = require('../lib/users/manageUserAdmin');

const repoRoot = path.resolve(__dirname, '../..');
const firestoreRules = fs.readFileSync(path.join(repoRoot, 'firestore.rules'), 'utf8');

async function seedAuthUser(uid, email, emailVerified = true) {
  try {
    await auth.deleteUser(uid);
  } catch {
    // ignore absent user
  }
  await auth.createUser({
    uid,
    email,
    password: 'StrongTestPassword123!',
    emailVerified,
  });
}

function makeVerifiedActor(overrides) {
  return {
    uid: 'actor_default',
    email: 'actor@test.local',
    emailVerified: true,
    role: 'admin',
    organization_id: 'org_a',
    mfaVerified: false,
    signInSecondFactor: null,
    isSuperAdminClaim: false,
    ...overrides,
  };
}

async function expectRejectCode(fn, expectedCode, label) {
  let caught = null;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, `${label}: expected rejection (${expectedCode}), but succeeded`);
  assert.strictEqual(
    caught.code,
    expectedCode,
    `${label}: expected code='${expectedCode}', got '${caught.code}' (${caught.message})`
  );
  console.log(`  [PASS] ${label}`);
}

async function runTests() {
  console.log('\n--- Admin User-Management Cloud Functions Emulator Suite ---');

  const suffix = Date.now();
  const UID_SUPER = `mu_super_${suffix}`;
  const UID_ADMIN_A = `mu_admin_a_${suffix}`;
  const UID_MOD_A = `mu_mod_a_${suffix}`;
  const UID_TEACHER_A = `mu_teacher_a_${suffix}`;
  const UID_STUDENT_A1 = `mu_stu_a1_${suffix}`;
  const UID_STUDENT_A2 = `mu_stu_a2_${suffix}`;
  const UID_STUDENT_B = `mu_stu_b_${suffix}`;
  const UID_FOUNDER_A = `mu_founder_${suffix}`;

  await Promise.all([
    seedAuthUser(UID_SUPER, `super_${suffix}@suffah.test`, true),
    seedAuthUser(UID_ADMIN_A, `admin_a_${suffix}@suffah.test`, true),
    seedAuthUser(UID_MOD_A, `mod_a_${suffix}@suffah.test`, true),
    seedAuthUser(UID_TEACHER_A, `teacher_a_${suffix}@suffah.test`, true),
    seedAuthUser(UID_STUDENT_A1, `stu_a1_${suffix}@suffah.test`, true),
    seedAuthUser(UID_STUDENT_A2, `stu_a2_${suffix}@suffah.test`, true),
    seedAuthUser(UID_STUDENT_B, `stu_b_${suffix}@suffah.test`, true),
    seedAuthUser(UID_FOUNDER_A, `founder_${suffix}@suffah.test`, true),
  ]);

  const now = FieldValue.serverTimestamp();
  await Promise.all([
    db.collection('organizations').doc('org_a').set({ id: 'org_a', name: 'Org A', status: 'active' }),
    db.collection('organizations').doc('org_b').set({ id: 'org_b', name: 'Org B', status: 'active' }),

    db.collection('users').doc(UID_SUPER).set({ name: 'Super Admin', email: `super_${suffix}@suffah.test`, role: 'super_admin', status: 'approved', organization_id: 'mslb-main', updated_at: now }),
    db.collection('users').doc(UID_ADMIN_A).set({ name: 'Admin A', email: `admin_a_${suffix}@suffah.test`, role: 'admin', status: 'approved', organization_id: 'org_a', updated_at: now }),
    db.collection('users').doc(UID_MOD_A).set({ name: 'Mod A', email: `mod_a_${suffix}@suffah.test`, role: 'moderator', status: 'approved', organization_id: 'org_a', updated_at: now }),
    db.collection('users').doc(UID_TEACHER_A).set({ name: 'Teacher A', email: `teacher_a_${suffix}@suffah.test`, role: 'teacher', status: 'approved', organization_id: 'org_a', updated_at: now }),
    db.collection('users').doc(UID_STUDENT_A1).set({ name: 'Student A1', email: `stu_a1_${suffix}@suffah.test`, role: 'student', status: 'pending', phone: '+919999900001', updated_at: now }),
    db.collection('users').doc(UID_STUDENT_A2).set({ name: 'Student A2', email: `stu_a2_${suffix}@suffah.test`, role: 'student', status: 'pending', organization_id: 'org_a', updated_at: now }),
    db.collection('users').doc(UID_STUDENT_B).set({ name: 'Student B', email: `stu_b_${suffix}@suffah.test`, role: 'student', status: 'approved', organization_id: 'org_b', updated_at: now }),
    db.collection('users').doc(UID_FOUNDER_A).set({ name: 'Founder', email: `founder_${suffix}@suffah.test`, role: 'admin', founder: true, status: 'approved', organization_id: 'org_a', updated_at: now }),

    db.collection('organization_memberships').doc(`org_a_${UID_ADMIN_A}`).set({ organization_id: 'org_a', user_id: UID_ADMIN_A, role: 'admin', status: 'active' }),
    db.collection('organization_memberships').doc(`org_a_${UID_MOD_A}`).set({ organization_id: 'org_a', user_id: UID_MOD_A, role: 'moderator', status: 'active' }),
    db.collection('organization_memberships').doc(`org_a_${UID_TEACHER_A}`).set({ organization_id: 'org_a', user_id: UID_TEACHER_A, role: 'teacher', status: 'active' }),
    db.collection('organization_memberships').doc(`org_b_${UID_STUDENT_B}`).set({ organization_id: 'org_b', user_id: UID_STUDENT_B, role: 'student', status: 'active' }),
  ]);

  const adminActor = makeVerifiedActor({ uid: UID_ADMIN_A, role: 'admin', organization_id: 'org_a' });
  const superActorNoMfa = makeVerifiedActor({ uid: UID_SUPER, role: 'super_admin', organization_id: 'mslb-main', isSuperAdminClaim: true, mfaVerified: false });
  const superActorMfa = makeVerifiedActor({ uid: UID_SUPER, role: 'super_admin', organization_id: 'mslb-main', isSuperAdminClaim: true, mfaVerified: true });
  const modActor = makeVerifiedActor({ uid: UID_MOD_A, role: 'moderator', organization_id: 'org_a' });

  // 1. Unverified or non-admin callers rejected
  await expectRejectCode(
    () => executeAdminManageUser(makeVerifiedActor({ uid: UID_ADMIN_A, emailVerified: false }), { targetUid: UID_STUDENT_A1, status: 'approved' }),
    'permission-denied',
    'MUA-01: Unverified email admin rejected'
  );

  await expectRejectCode(
    () => executeAdminManageUser(makeVerifiedActor({ uid: UID_STUDENT_A1, role: 'student', organization_id: 'org_a' }), { targetUid: UID_STUDENT_A2, status: 'approved' }),
    'permission-denied',
    'MUA-02: Student caller cannot invoke adminManageUser'
  );

  // 2. Org A admin approves unstamped pending student & stamps org_a + syncs membership + PII-free audit
  const approveRes = await executeAdminManageUser(adminActor, {
    targetUid: UID_STUDENT_A1,
    status: 'approved',
    organizationId: 'org_a',
    source: 'test_suite',
  });
  assert.strictEqual(approveRes.status, 'approved');
  assert.strictEqual(approveRes.organizationId, 'org_a');
  const stu1After = (await db.collection('users').doc(UID_STUDENT_A1).get()).data();
  const stu1Mem = (await db.collection('organization_memberships').doc(`org_a_${UID_STUDENT_A1}`).get()).data();
  const stu1Pub = (await db.collection('public_profiles').doc(UID_STUDENT_A1).get()).data();
  assert.strictEqual(stu1After.status, 'approved');
  assert.strictEqual(stu1After.organization_id, 'org_a');
  assert.strictEqual(stu1Mem.status, 'active');
  assert.strictEqual(stu1Pub.searchable, true);

  const logsSnap = await db.collection('admin_logs').where('target_uid', '==', UID_STUDENT_A1).limit(5).get();
  assert.ok(!logsSnap.empty, 'Expected admin_logs audit doc');
  const auditEntry = logsSnap.docs[0].data();
  assert.strictEqual(auditEntry.phone, undefined, 'Audit log must not leak target phone PII');
  assert.strictEqual(auditEntry.email, undefined, 'Audit log must not leak target email PII');
  console.log('  [PASS] MUA-03: Org A Admin approved student, stamped org_a, synced membership/public_profiles, logged PII-free audit');

  // 3. Admin self-escalation & founder mutation blocked
  await expectRejectCode(
    () => executeAdminManageUser(adminActor, { targetUid: UID_ADMIN_A, role: 'super_admin' }),
    'permission-denied',
    'MUA-04: Admin self-escalation to super_admin blocked'
  );
  await expectRejectCode(
    () => executeAdminManageUser(adminActor, { targetUid: UID_STUDENT_A1, founder: true }),
    'permission-denied',
    'MUA-05: Admin setting founder=true blocked'
  );
  await expectRejectCode(
    () => executeAdminManageUser(adminActor, { targetUid: UID_STUDENT_A1, role: 'admin' }),
    'permission-denied',
    'MUA-06: Org Admin cannot promote another user to admin'
  );
  await expectRejectCode(
    () => executeAdminManageUser(adminActor, { targetUid: UID_FOUNDER_A, status: 'suspended' }),
    'permission-denied',
    'MUA-07: Org Admin cannot suspend founder account'
  );

  // 4. Cross-organization isolation
  await expectRejectCode(
    () => executeAdminManageUser(adminActor, { targetUid: UID_STUDENT_B, status: 'suspended' }),
    'permission-denied',
    'MUA-08: Org A Admin cannot modify Org B user'
  );
  await expectRejectCode(
    () => executeAdminManageUser(adminActor, { targetUid: UID_STUDENT_A1, organizationId: 'org_b', status: 'approved' }),
    'permission-denied',
    'MUA-09: Org A Admin cannot reassign Org A user to Org B'
  );

  // 5. Verified Super Admin assigns admin role -> syncs Auth custom claims + role audit log + respects MFA policy
  await db.collection('app_settings').doc('security_policy').set({ enforce_super_admin_mfa: true });
  await expectRejectCode(
    () => executeAdminManageUser(superActorNoMfa, { targetUid: UID_TEACHER_A, role: 'admin' }),
    'permission-denied',
    'MUA-10: Super Admin without MFA rejected when enforce_super_admin_mfa=true'
  );
  const promoteRes = await executeAdminManageUser(superActorMfa, {
    targetUid: UID_TEACHER_A,
    role: 'admin',
    reason: 'Promoted in emulator test',
  });
  assert.strictEqual(promoteRes.role, 'admin');
  const promotedAuth = await auth.getUser(UID_TEACHER_A);
  assert.strictEqual(promotedAuth.customClaims?.role, 'admin');
  assert.strictEqual(promotedAuth.customClaims?.org_id, 'org_a');
  const roleLogs = await db.collection('role_transition_audit_logs').where('target_user', '==', UID_TEACHER_A).get();
  assert.ok(!roleLogs.empty, 'Expected role_transition_audit_logs doc');
  console.log('  [PASS] MUA-11: Verified MFA Super Admin promoted Teacher A -> Admin with Auth Custom Claims + audit trail');

  // 6. Bulk status update: Org A batch allowed, cross-org or self/admin targets rejected
  await expectRejectCode(
    () => executeAdminBulkUpdateUsersStatus(adminActor, {
      userIds: [UID_STUDENT_A2, UID_STUDENT_B],
      status: 'approved',
      organizationId: 'org_a',
    }),
    'permission-denied',
    'MUA-12: Bulk update rejects mixed cross-organization userIds'
  );
  const bulkRes = await executeAdminBulkUpdateUsersStatus(adminActor, {
    userIds: [UID_STUDENT_A2],
    status: 'approved',
    organizationId: 'org_a',
  });
  assert.strictEqual(bulkRes.updated, 1);
  assert.strictEqual((await db.collection('users').doc(UID_STUDENT_A2).get()).data().status, 'approved');
  console.log('  [PASS] MUA-13: Org A bulk status update approved Student A2 cleanly');

  // 7. Moderation Cloud Function hierarchy & suspension
  await expectRejectCode(
    () => executeModerateUserAction(modActor, { targetUid: UID_STUDENT_A1, action: 'permanent_ban', reason: 'Too severe for mod' }),
    'permission-denied',
    'MUA-14: Moderator cannot issue permanent_ban (escalation required)'
  );
  await expectRejectCode(
    () => executeModerateUserAction(modActor, { targetUid: UID_ADMIN_A, action: 'warn_user', reason: 'Cannot mod admin' }),
    'permission-denied',
    'MUA-15: Moderator cannot moderate Admin account'
  );
  const modWarn = await executeModerateUserAction(modActor, {
    targetUid: UID_STUDENT_A1,
    action: 'warn_user',
    reason: 'Maintain adab in live class chat',
    durationMinutes: 60,
  });
  assert.ok(modWarn.moderationActionId);
  assert.strictEqual((await db.collection('users').doc(UID_STUDENT_A1).get()).data().moderation_state, 'warn_user');
  console.log('  [PASS] MUA-16: Moderator warned Org A Student cleanly');

  // Admin suspends Student A2 via moderateUserAction -> updates status + membership
  await executeModerateUserAction(adminActor, {
    targetUid: UID_STUDENT_A2,
    action: 'suspend_user',
    reason: 'Repeated policy breach',
    durationMinutes: 1440,
  });
  assert.strictEqual((await db.collection('users').doc(UID_STUDENT_A2).get()).data().status, 'suspended');
  assert.strictEqual((await db.collection('organization_memberships').doc(`org_a_${UID_STUDENT_A2}`).get()).data().status, 'suspended');
  console.log('  [PASS] MUA-17: Admin suspended Student A2 via moderateUserAction & synced membership');

  // 8. Student self-profile update STILL preserved in Firestore rules
  const testEnv = await initializeTestEnvironment({
    projectId: 'madrasa-app-50d6c',
    firestore: { rules: firestoreRules },
  });
  try {
    const stuCtx = testEnv.authenticatedContext(UID_STUDENT_A1, {
      email: `stu_a1_${suffix}@suffah.test`,
      email_verified: true,
    });
    await assertSucceeds(
      stuCtx.firestore().collection('users').doc(UID_STUDENT_A1).update({
        avatar: 'crescent',
      })
    );
    console.log('  [PASS] MUA-18: Legitimate student self-profile update (avatar) preserved via Firestore rules');
  } finally {
    await testEnv.cleanup();
  }

  // Cleanup test policy doc
  await db.collection('app_settings').doc('security_policy').delete().catch(() => {});

  console.log('\nALL 18 ADMIN USER-MANAGEMENT EMULATOR ASSERTIONS PASSED (18/18)!\n');
}

runTests().catch((err) => {
  console.error('\n[FAIL]', err);
  process.exit(1);
});
