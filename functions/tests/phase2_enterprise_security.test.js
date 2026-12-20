/**
 * SUFFAH Phase 2 Complete Enterprise Security Emulator Suite
 *
 * Tests real Firebase Firestore Rules, Storage Rules, RTDB Rules, and
 * compiled backend modules (verifyAuth, tenantAuth, recordingAccess, rtdbAccessSync, migrations)
 * against local Firebase Emulators (Auth:9099, Firestore:8080, Database:9000, Storage:9199).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');

process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
process.env.FIREBASE_DATABASE_EMULATOR_HOST = process.env.FIREBASE_DATABASE_EMULATOR_HOST || '127.0.0.1:9000';
process.env.FIREBASE_STORAGE_EMULATOR_HOST = process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199';

const repoRoot = path.resolve(__dirname, '../..');
const firestoreRules = fs.readFileSync(path.join(repoRoot, 'firestore.rules'), 'utf8');
const storageRules = fs.readFileSync(path.join(repoRoot, 'storage.rules'), 'utf8');
const databaseRules = fs.readFileSync(path.join(repoRoot, 'database.rules.json'), 'utf8');

const PROJECT_ID = process.env.GCLOUD_PROJECT || 'madrasa-app-50d6c';

let passed = 0;
let failed = 0;

async function check(name, fn) {
  try {
    await fn();
    console.log(`  [PASS] ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`  [FAIL] ${name}: ${err.stack || err.message}`);
    failed += 1;
  }
}

(async () => {
  const testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: firestoreRules, host: '127.0.0.1', port: 8080 },
    storage: { rules: storageRules, host: '127.0.0.1', port: 9199 },
    database: { rules: databaseRules, host: '127.0.0.1', port: 9000 },
  });

  await testEnv.clearFirestore();
  await testEnv.clearStorage();
  await testEnv.clearDatabase();

  const SUPER_CLAIM_UID = 'p2_sa_claim';
  const REVOKED_SUPER_UID = 'p2_sa_revoked';
  const ADMIN_A = 'p2_admin_a';
  const TEACHER_A1 = 'p2_teacher_a1';
  const TEACHER_A2 = 'p2_teacher_a2';
  const ASST_A1 = 'p2_asst_a1';
  const ASST_A2_UNASSIGNED = 'p2_asst_a2';
  const STUDENT_A_ENR = 'p2_student_a_enr';
  const STUDENT_A_SUSP = 'p2_student_a_susp';
  const ADMIN_B = 'p2_admin_b';
  const ASST_B1 = 'p2_asst_b1';
  const STUDENT_B = 'p2_student_b';

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const storage = ctx.storage();
    const rtdb = ctx.database();

    await db.collection('organizations').doc('org_a').set({ id: 'org_a', name: 'Org A', status: 'active' });
    await db.collection('organizations').doc('org_b').set({ id: 'org_b', name: 'Org B', status: 'active' });

    const users = [
      { uid: SUPER_CLAIM_UID, email: 'super.claim@org.edu', role: 'super_admin', status: 'approved', organization_id: 'org_a' },
      { uid: REVOKED_SUPER_UID, email: 'revoked@org.edu', role: 'student', status: 'deactivated', organization_id: 'org_a' },
      { uid: ADMIN_A, email: 'admin.a@org.edu', role: 'admin', status: 'approved', organization_id: 'org_a' },
      { uid: TEACHER_A1, email: 't1@org.edu', role: 'teacher', status: 'approved', organization_id: 'org_a' },
      { uid: TEACHER_A2, email: 't2@org.edu', role: 'teacher', status: 'approved', organization_id: 'org_a' },
      { uid: ASST_A1, email: 'asst1@org.edu', role: 'assistant_teacher', status: 'approved', organization_id: 'org_a' },
      { uid: ASST_A2_UNASSIGNED, email: 'asst2@org.edu', role: 'assistant_teacher', status: 'approved', organization_id: 'org_a' },
      { uid: STUDENT_A_ENR, email: 's1@org.edu', role: 'student', status: 'approved', organization_id: 'org_a' },
      { uid: STUDENT_A_SUSP, email: 'susp@org.edu', role: 'student', status: 'suspended', organization_id: 'org_a' },
      { uid: ADMIN_B, email: 'admin.b@org.edu', role: 'admin', status: 'approved', organization_id: 'org_b' },
      { uid: ASST_B1, email: 'asstb1@org.edu', role: 'assistant_teacher', status: 'approved', organization_id: 'org_b' },
      { uid: STUDENT_B, email: 's2@org.edu', role: 'student', status: 'approved', organization_id: 'org_b' },
    ];
    for (const u of users) {
      await db.collection('users').doc(u.uid).set({ ...u, name: u.uid, created_at: new Date() });
    }

    const memberships = [
      { id: `org_a_${ADMIN_A}`, organization_id: 'org_a', user_id: ADMIN_A, role: 'admin', status: 'active' },
      { id: `org_a_${TEACHER_A1}`, organization_id: 'org_a', user_id: TEACHER_A1, role: 'teacher', status: 'active' },
      { id: `org_a_${TEACHER_A2}`, organization_id: 'org_a', user_id: TEACHER_A2, role: 'teacher', status: 'active' },
      { id: `org_a_${ASST_A1}`, organization_id: 'org_a', user_id: ASST_A1, role: 'assistant_teacher', status: 'active' },
      { id: `org_a_${ASST_A2_UNASSIGNED}`, organization_id: 'org_a', user_id: ASST_A2_UNASSIGNED, role: 'assistant_teacher', status: 'active' },
      { id: `org_a_${STUDENT_A_ENR}`, organization_id: 'org_a', user_id: STUDENT_A_ENR, role: 'student', status: 'active' },
      { id: `org_a_${STUDENT_A_SUSP}`, organization_id: 'org_a', user_id: STUDENT_A_SUSP, role: 'student', status: 'suspended' },
      { id: `org_b_${ADMIN_B}`, organization_id: 'org_b', user_id: ADMIN_B, role: 'admin', status: 'active' },
      { id: `org_b_${ASST_B1}`, organization_id: 'org_b', user_id: ASST_B1, role: 'assistant_teacher', status: 'active' },
      { id: `org_b_${STUDENT_B}`, organization_id: 'org_b', user_id: STUDENT_B, role: 'student', status: 'active' },
    ];
    for (const m of memberships) {
      await db.collection('organization_memberships').doc(m.id).set(m);
    }

    await db.collection('courses').doc('c_a1').set({
      name: 'Hifz A1',
      organization_id: 'org_a',
      teacher_id: TEACHER_A1,
      assigned_teachers: [TEACHER_A1, ASST_A1],
    });
    await db.collection('courses').doc('c_a2_unassigned').set({
      name: 'Fiqh A2',
      organization_id: 'org_a',
      teacher_id: TEACHER_A2,
      assigned_teachers: [TEACHER_A2],
    });
    await db.collection('attendance').doc('att_c_a1_1').set({
      user_id: STUDENT_A_ENR,
      organization_id: 'org_a',
      course_id: 'c_a1',
      marked_by_uid: TEACHER_A1,
      status: 'present',
      date: '2026-12-16',
    });
    await db.collection('live_classes').doc('lc_a1').set({
      title: 'Live A1',
      course_id: 'c_a1',
      organization_id: 'org_a',
      teacher_id: TEACHER_A1,
      status: 'live',
      created_at: new Date(),
    });
    await db.collection('enrollments').doc(`${STUDENT_A_ENR}:c_a1`).set({
      user_id: STUDENT_A_ENR,
      course_id: 'c_a1',
      organization_id: 'org_a',
      status: 'active',
    });

    await db.collection('chats').doc('chat_a').set({
      type: 'group',
      organization_id: 'org_a',
      participants: [TEACHER_A1, STUDENT_A_ENR, STUDENT_A_SUSP],
      created_by: TEACHER_A1,
      created_at: new Date(),
      updated_at: new Date(),
    });

    await storage.ref('chat_media/chat_a/' + STUDENT_A_ENR + '/note.pdf').put(Buffer.from('pdf'), {
      contentType: 'application/pdf',
    });
    await storage.ref('teacher_credentials/' + TEACHER_A1 + '/sanad.pdf').put(Buffer.from('sanad'), {
      contentType: 'application/pdf',
    });
    await storage
      .ref('organizations/org_a/courses/c_a1/recordings/lc_a1/t1_dars.m4a')
      .put(Buffer.from('audio'), {
        contentType: 'audio/mp4',
        customMetadata: { teacherId: TEACHER_A1 },
      });

    await rtdb.ref('chat_access/chat_a').set({
      organization_id: 'org_a',
      participants: { [TEACHER_A1]: true, [STUDENT_A_ENR]: true, [STUDENT_A_SUSP]: true },
    });
    await rtdb.ref('user_access').set({
      [TEACHER_A1]: { org: 'org_a', approved: true, role: 'teacher' },
      [STUDENT_A_ENR]: { org: 'org_a', approved: true, role: 'student' },
      // Even if chat_access still holds STUDENT_A_SUSP, user_access.approved=false MUST deny RTDB!
      [STUDENT_A_SUSP]: { org: 'org_a', approved: false, role: 'student' },
    });
    await rtdb.ref('messages/chat_a/msg1').set({
      id: 'msg1',
      chat_id: 'chat_a',
      sender_id: TEACHER_A1,
      text: 'Salam',
      created_at: Date.now(),
    });
  });

  const unverifiedFounderEmailCtx = testEnv.authenticatedContext('p2_fake_unv', {
    email: 'sumraftm@gmail.com',
    email_verified: false,
  });
  const superClaimCtx = testEnv.authenticatedContext(SUPER_CLAIM_UID, {
    email: 'super.claim@org.edu',
    email_verified: true,
    super_admin: true,
    role: 'super_admin',
  });
  const revokedClaimCtx = testEnv.authenticatedContext(REVOKED_SUPER_UID, {
    email: 'revoked@org.edu',
    email_verified: true,
    super_admin: true,
    role: 'super_admin',
  });
  const adminACtx = testEnv.authenticatedContext(ADMIN_A, { email: 'admin.a@org.edu', email_verified: true });
  const teacherA1Ctx = testEnv.authenticatedContext(TEACHER_A1, { email: 't1@org.edu', email_verified: true });
  const teacherA2Ctx = testEnv.authenticatedContext(TEACHER_A2, { email: 't2@org.edu', email_verified: true });
  const asstA1Ctx = testEnv.authenticatedContext(ASST_A1, { email: 'asst1@org.edu', email_verified: true });
  const asstA2UnassignedCtx = testEnv.authenticatedContext(ASST_A2_UNASSIGNED, { email: 'asst2@org.edu', email_verified: true });
  const asstB1Ctx = testEnv.authenticatedContext(ASST_B1, { email: 'asstb1@org.edu', email_verified: true });
  const studentEnrCtx = testEnv.authenticatedContext(STUDENT_A_ENR, { email: 's1@org.edu', email_verified: true });
  const studentSuspCtx = testEnv.authenticatedContext(STUDENT_A_SUSP, { email: 'susp@org.edu', email_verified: true });
  const studentBCtx = testEnv.authenticatedContext(STUDENT_B, { email: 's2@org.edu', email_verified: true });

  console.log('\n--- SEC-1: Custom Claims, Unverified Bypass Prevention & Revocation ---');
  await check('RBAC-01: Unverified founder email CANNOT read another org or elevate privileges (DENY)', async () => {
    await assertFails(unverifiedFounderEmailCtx.firestore().collection('courses').doc('c_a1').get());
    await assertFails(
      unverifiedFounderEmailCtx.storage().ref('teacher_credentials/' + TEACHER_A1 + '/sanad.pdf').getDownloadURL()
    );
  });
  await check('RBAC-02: Verified super_admin custom claim CAN access cross-org resources (ALLOW)', async () => {
    await assertSucceeds(superClaimCtx.firestore().collection('organizations').doc('org_b').get());
  });
  await check('RBAC-03: Revoked/deactivated account is IMMEDIATELY rejected even with cached super_admin claim (DENY)', async () => {
    await assertFails(revokedClaimCtx.firestore().collection('courses').doc('c_a1').get());
    await assertFails(revokedClaimCtx.firestore().collection('organizations').doc('org_b').update({ name: 'Hijack' }));
    await assertFails(
      revokedClaimCtx.storage().ref('organizations/org_a/courses/c_a1/recordings/lc_a1/t1_dars.m4a').getDownloadURL()
    );
  });
  await check('RBAC-04: Org A Admin CANNOT self-escalate or alter founder, CAN manage Org A student (DENY/ALLOW)', async () => {
    await assertFails(adminACtx.firestore().collection('users').doc(ADMIN_A).update({ role: 'super_admin' }));
    await assertFails(adminACtx.firestore().collection('users').doc(ADMIN_A).update({ founder: true }));
    await assertFails(adminACtx.firestore().collection('courses').doc('c_b').set({ name: 'X', organization_id: 'org_b' }));
    await assertSucceeds(adminACtx.firestore().collection('users').doc(STUDENT_A_ENR).update({ status: 'suspended' }));
    await assertSucceeds(adminACtx.firestore().collection('users').doc(STUDENT_A_ENR).update({ status: 'approved' }));
  });
  await check('RBAC-05: Student CAN update own avatar, CANNOT escalate role or change founder/status (ALLOW/DENY)', async () => {
    await assertSucceeds(studentEnrCtx.firestore().collection('users').doc(STUDENT_A_ENR).update({ avatar: 'crescent' }));
    await assertFails(studentEnrCtx.firestore().collection('users').doc(STUDENT_A_ENR).update({ role: 'admin' }));
    await assertFails(studentEnrCtx.firestore().collection('users').doc(STUDENT_A_ENR).update({ founder: true }));
    await assertFails(studentEnrCtx.firestore().collection('users').doc(STUDENT_A_ENR).update({ status: 'suspended' }));
  });

  console.log('\n--- SEC-1B: Attendance List Query Authorization & Isolation ---');
  await check('ATT-LIST-01: Authorized assistant teacher lists attendance for assigned org + course (ALLOW)', async () => {
    const snap = await assertSucceeds(
      asstA1Ctx.firestore().collection('attendance').where('organization_id', '==', 'org_a').where('course_id', '==', 'c_a1').get()
    );
    assert.strictEqual(snap.size, 1);
  });
  await check('ATT-LIST-02: Unassigned same-org assistant teacher CANNOT list attendance for c_a1 (DENY)', async () => {
    await assertFails(
      asstA2UnassignedCtx.firestore().collection('attendance').where('organization_id', '==', 'org_a').where('course_id', '==', 'c_a1').get()
    );
  });
  await check('ATT-LIST-03: Cross-organization assistant teacher CANNOT list org_a attendance (DENY)', async () => {
    await assertFails(
      asstB1Ctx.firestore().collection('attendance').where('organization_id', '==', 'org_a').where('course_id', '==', 'c_a1').get()
    );
  });
  await check('ATT-LIST-04: Assistant teacher CANNOT list attendance for wrong/unassigned course (DENY)', async () => {
    await assertFails(
      asstA1Ctx.firestore().collection('attendance').where('organization_id', '==', 'org_a').where('course_id', '==', 'c_a2_unassigned').get()
    );
  });
  await check('ATT-LIST-05: Assistant teacher attendance query missing organization_id is DENIED (DENY)', async () => {
    await assertFails(
      asstA1Ctx.firestore().collection('attendance').where('course_id', '==', 'c_a1').get()
    );
  });
  await check('ATT-LIST-06: Assistant teacher attendance query missing course_id is DENIED (DENY)', async () => {
    await assertFails(
      asstA1Ctx.firestore().collection('attendance').where('organization_id', '==', 'org_a').get()
    );
  });
  await check('ATT-COMPAT-01: Unaligned legacy date-only query (omitting organization_id) is DENIED for non-super-admin admin/teacher (DENY)', async () => {
    await assertFails(
      adminACtx.firestore().collection('attendance').where('date', '==', '2026-12-16').get()
    );
    await assertFails(
      teacherA1Ctx.firestore().collection('attendance').where('date', '==', '2026-12-16').get()
    );
  });
  await check('ATT-COMPAT-02: Aligned Admin & TeacherDashboard/about queries (organization_id + course_id/marked_by_uid) SUCCEED (ALLOW)', async () => {
    const adminSnap = await assertSucceeds(
      adminACtx.firestore().collection('attendance').where('organization_id', '==', 'org_a').where('date', '==', '2026-12-16').get()
    );
    assert.strictEqual(adminSnap.size, 1);

    const teacherCourseSnap = await assertSucceeds(
      teacherA1Ctx.firestore().collection('attendance').where('organization_id', '==', 'org_a').where('course_id', 'in', ['c_a1']).where('date', '==', '2026-12-16').get()
    );
    assert.strictEqual(teacherCourseSnap.size, 1);

    const teacherMarkedSnap = await assertSucceeds(
      teacherA1Ctx.firestore().collection('attendance').where('organization_id', '==', 'org_a').where('marked_by_uid', '==', TEACHER_A1).where('date', '==', '2026-12-16').get()
    );
    assert.strictEqual(teacherMarkedSnap.size, 1);
  });
  await check('ATT-COMPAT-03: Student own-record query (where user_id == uid) remains intact (ALLOW)', async () => {
    const stuSnap = await assertSucceeds(
      studentEnrCtx.firestore().collection('attendance').where('user_id', '==', STUDENT_A_ENR).get()
    );
    assert.strictEqual(stuSnap.size, 1);
  });

  console.log('\n--- SEC-2 & 3: Least-Privilege Storage & Chat Media ---');
  await check('STOR-01: Teacher A2 in same org CANNOT read or delete Teacher A1 credentials (DENY)', async () => {
    await assertFails(teacherA2Ctx.storage().ref('teacher_credentials/' + TEACHER_A1 + '/sanad.pdf').getDownloadURL());
    await assertFails(teacherA2Ctx.storage().ref('teacher_credentials/' + TEACHER_A1 + '/sanad.pdf').delete());
  });
  await check('STOR-02: Org A Admin CAN review Teacher A1 credentials (ALLOW)', async () => {
    await assertSucceeds(adminACtx.storage().ref('teacher_credentials/' + TEACHER_A1 + '/sanad.pdf').getDownloadURL());
  });
  await check('STOR-03: Teacher A2 CANNOT overwrite or delete Teacher A1 course recording (DENY)', async () => {
    await assertFails(
      teacherA2Ctx
        .storage()
        .ref('organizations/org_a/courses/c_a1/recordings/lc_a1/t1_dars.m4a')
        .put(Buffer.from('hijack'), { contentType: 'audio/mp4', customMetadata: { teacherId: TEACHER_A2 } })
    );
    await assertFails(
      teacherA2Ctx
        .storage()
        .ref('organizations/org_a/courses/c_a1/recordings/lc_a1/t1_dars.m4a')
        .delete()
    );
  });
  await check('STOR-04: Suspended participant CANNOT read or upload /chat_media (DENY), active participant CAN read (ALLOW)', async () => {
    await assertSucceeds(studentEnrCtx.storage().ref('chat_media/chat_a/' + STUDENT_A_ENR + '/note.pdf').getDownloadURL());
    await assertFails(studentSuspCtx.storage().ref('chat_media/chat_a/' + STUDENT_A_ENR + '/note.pdf').getDownloadURL());
    await assertFails(
      studentSuspCtx
        .storage()
        .ref('chat_media/chat_a/' + STUDENT_A_SUSP + '/susp_upload.pdf')
        .put(Buffer.from('pdf'), { contentType: 'application/pdf' })
    );
    await assertFails(studentBCtx.storage().ref('chat_media/chat_a/' + STUDENT_A_ENR + '/note.pdf').getDownloadURL());
  });
  await check('STOR-05: Course-name assignment in teachers/{uid}.assigned_courses works in same org and stays isolated across orgs (ALLOW/DENY)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.collection('courses').doc('c_a_named').set({
        name: 'Legacy Named Course',
        organization_id: 'org_a',
        teacher_id: TEACHER_A1,
        assigned_teachers: [TEACHER_A1],
      });
      await db.collection('teachers').doc(TEACHER_A2).set({
        user_uid: TEACHER_A2,
        organization_id: 'org_a',
        assigned_courses: ['Legacy Named Course'],
      });
      await db.collection('teachers').doc(ASST_B1).set({
        user_uid: ASST_B1,
        organization_id: 'org_b',
        assigned_courses: ['Legacy Named Course'],
      });
    });

    await assertSucceeds(
      teacherA2Ctx
        .storage()
        .ref('course_materials/c_a_named/legacy_notes_01.pdf')
        .put(Buffer.from('%PDF-1.4'), { contentType: 'application/pdf' })
    );
    await assertSucceeds(
      teacherA2Ctx
        .storage()
        .ref(`audio_lessons/c_a_named/${TEACHER_A2}/legacy_audio_01.mp3`)
        .put(Buffer.from('ID3audio'), { contentType: 'audio/mpeg' })
    );
    await assertSucceeds(
      teacherA2Ctx
        .storage()
        .ref('organizations/org_a/courses/c_a_named/recordings/lc_named_1/rec_01.m4a')
        .put(Buffer.from('audio'), { contentType: 'audio/mp4', customMetadata: { teacherId: TEACHER_A2 } })
    );

    await assertFails(
      asstA2UnassignedCtx
        .storage()
        .ref('course_materials/c_a_named/unassigned_01.pdf')
        .put(Buffer.from('%PDF-1.4'), { contentType: 'application/pdf' })
    );
    await assertFails(
      asstB1Ctx
        .storage()
        .ref('organizations/org_a/courses/c_a_named/recordings/lc_named_1/cross_org.m4a')
        .put(Buffer.from('audio'), { contentType: 'audio/mp4', customMetadata: { teacherId: ASST_B1 } })
    );
  });
  await check('STOR-06: Course with empty UI defaults (teacher_id:"", assigned_teachers:[]) allows live_class owner recording upload and blocks other teachers (ALLOW/DENY)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.collection('courses').doc('c_a_empty_defaults').set({
        name: 'Empty Defaults Course',
        organization_id: 'org_a',
        teacher_id: '',
        assigned_teachers: [],
      });
      await db.collection('live_classes').doc('lc_empty_defaults').set({
        title: 'Live Session',
        course_id: 'c_a_empty_defaults',
        organization_id: 'org_a',
        teacher_id: TEACHER_A1,
        status: 'live',
      });
    });

    await assertSucceeds(
      teacherA1Ctx
        .storage()
        .ref('organizations/org_a/courses/c_a_empty_defaults/recordings/lc_empty_defaults/take_1.m4a')
        .put(Buffer.from('audio'), { contentType: 'audio/mp4', customMetadata: { teacherId: TEACHER_A1 } })
    );
    await assertFails(
      asstA2UnassignedCtx
        .storage()
        .ref('organizations/org_a/courses/c_a_empty_defaults/recordings/lc_empty_defaults/intrude_1.m4a')
        .put(Buffer.from('audio'), { contentType: 'audio/mp4', customMetadata: { teacherId: ASST_A2_UNASSIGNED } })
    );
  });

  console.log('\n--- SEC-4: RTDB Immediate Suspension Revocation ---');
  await check('RTDB-SUSP-01: Suspended user with approved=false is BLOCKED from messages/typing/conversations even if chat_access exists (DENY)', async () => {
    await assertFails(studentSuspCtx.database().ref('messages/chat_a').once('value'));
    await assertFails(
      studentSuspCtx.database().ref('messages/chat_a/msg_susp').set({
        id: 'msg_susp',
        chat_id: 'chat_a',
        sender_id: STUDENT_A_SUSP,
        text: 'Should be blocked',
        created_at: Date.now(),
      })
    );
    await assertFails(
      studentSuspCtx.database().ref('typing/chat_a/' + STUDENT_A_SUSP).set({
        is_typing: true,
        updated_at: Date.now(),
      })
    );
    await assertFails(
      studentSuspCtx.database().ref('conversations/chat_a').set({
        last_sender_id: STUDENT_A_SUSP,
        updated_at: Date.now(),
      })
    );
  });

  console.log('\n--- SEC-9 & 10: Compiled Functions Auth, MFA Policy, Tenant Guard & Migration Helpers ---');
  await check('FN-AUTH-01: requireAuthenticatedUser rejects suspended accounts & requireSuperAdminUser enforces MFA policy flag', async () => {
    const { requireAuthenticatedUser, requireSuperAdminUser } = require('../lib/auth/verifyAuth');
    const { db: adminDb } = require('../lib/config/admin');

    await adminDb.collection('users').doc(STUDENT_A_SUSP).set({
      uid: STUDENT_A_SUSP,
      role: 'student',
      status: 'suspended',
      organization_id: 'org_a',
    });
    await adminDb.collection('users').doc(SUPER_CLAIM_UID).set({
      uid: SUPER_CLAIM_UID,
      role: 'super_admin',
      status: 'approved',
      organization_id: 'org_a',
    });

    await assert.rejects(
      () =>
        requireAuthenticatedUser({
          auth: {
            uid: STUDENT_A_SUSP,
            token: { email: 'susp@org.edu', email_verified: true },
          },
        }),
      /suspended/i
    );

    // Enable MFA policy in app_settings/security_policy and verify MFA-less super_admin is rejected
    await adminDb.collection('app_settings').doc('security_policy').set({ enforce_super_admin_mfa: true });
    await assert.rejects(
      () =>
        requireSuperAdminUser({
          auth: {
            uid: SUPER_CLAIM_UID,
            token: { email: 'super.claim@org.edu', email_verified: true, super_admin: true, role: 'super_admin' },
          },
        }),
      /Multi-factor authentication/i
    );

    // With sign_in_second_factor present, super_admin succeeds
    const verified = await requireSuperAdminUser({
      auth: {
        uid: SUPER_CLAIM_UID,
        token: {
          email: 'super.claim@org.edu',
          email_verified: true,
          super_admin: true,
          role: 'super_admin',
          firebase: { sign_in_second_factor: 'totp' },
        },
      },
    });
    assert.strictEqual(verified.mfaVerified, true);
    assert.strictEqual(verified.isSuperAdminClaim, true);
  });

  await check('MEDIA-01: getProtectedMediaUrl blocks confused-deputy submission & payment_proof path mismatches (DENY)', async () => {
    const { db: adminDb } = require('../lib/config/admin');
    const { getProtectedMediaUrl, extractFirebaseStoragePath } = require('../lib/recordings/recordingAccess');

    assert.strictEqual(
      extractFirebaseStoragePath('https://firebasestorage.googleapis.com/v0/b/madrasa-app-50d6c.appspot.com/o/recordings%2Flc_1%2Frec.m4a?alt=media&token=xyz'),
      'recordings/lc_1/rec.m4a'
    );

    await adminDb.collection('users').doc(STUDENT_A_ENR).set({
      uid: STUDENT_A_ENR,
      role: 'student',
      status: 'approved',
      organization_id: 'org_a',
    });
    await adminDb.collection('submissions').doc('sub_a1').set({
      user_id: STUDENT_A_ENR,
      course_id: 'c_a1',
      organization_id: 'org_a',
      storage_path: `assignment_submissions/${STUDENT_A_ENR}/hw1.pdf`,
    });
    await adminDb.collection('payments').doc('pay_a1').set({
      user_id: STUDENT_A_ENR,
      organization_id: 'org_a',
      proof_path: `organizations/org_a/payment_proofs/${STUDENT_A_ENR}/receipt.jpg`,
    });

    await assert.rejects(
      () =>
        getProtectedMediaUrl.run({
          auth: { uid: STUDENT_A_ENR, token: { email: 's1@org.edu', email_verified: true } },
          data: {
            mediaType: 'submission',
            resourceId: 'sub_a1',
            storagePath: `teacher_credentials/${TEACHER_A1}/sanad.pdf`,
          },
        }),
      /ownership scope/i
    );

    await assert.rejects(
      () =>
        getProtectedMediaUrl.run({
          auth: { uid: STUDENT_A_ENR, token: { email: 's1@org.edu', email_verified: true } },
          data: {
            mediaType: 'payment_proof',
            resourceId: 'pay_a1',
            storagePath: `organizations/org_a/payment_proofs/${STUDENT_B}/other.jpg`,
          },
        }),
      /ownership scope/i
    );
  });

  await check('MIG-01: auditAndNormalizeMemberships & migrateLegacyMediaUrls dry-run preserve data cleanly', async () => {
    const { db: adminDb } = require('../lib/config/admin');
    const { auditAndNormalizeMemberships } = require('../scripts/auditAndNormalizeMemberships');
    const { migrateLegacyMediaUrls } = require('../scripts/migrateLegacyMediaUrls');

    await adminDb.collection('organization_memberships').doc('org_a:legacy_u1').set({
      organization_id: 'org_a',
      user_id: 'legacy_u1',
      role: 'student',
      status: 'active',
    });
    await adminDb.collection('recordings').doc('rec_legacy_tok').set({
      title: 'Legacy',
      organization_id: 'org_a',
      course_id: 'c_a1',
      file_url: 'https://firebasestorage.googleapis.com/v0/b/madrasa-app-50d6c.appspot.com/o/recordings%2Flc_a1%2Fold.m4a?alt=media&token=abc-123',
      storage_path: '',
    });

    const memDry = await auditAndNormalizeMemberships(adminDb, { apply: false });
    assert.ok(memDry.legacyColonFound >= 1);
    assert.strictEqual((await adminDb.collection('organization_memberships').doc('org_a_legacy_u1').get()).exists, false);

    const mediaDry = await migrateLegacyMediaUrls(adminDb, null, { apply: false });
    assert.ok(mediaDry.migrated >= 1);
    const recStillHasOld = (await adminDb.collection('recordings').doc('rec_legacy_tok').get()).data().file_url;
    assert.ok(recStillHasOld.includes('token=abc-123'));
  });

  console.log(`\nPHASE 2 ENTERPRISE SECURITY RESULTS: ${passed} PASSED | ${failed} FAILED`);
  await testEnv.cleanup();
  process.exit(failed > 0 ? 1 : 0);
})().catch((err) => {
  console.error('Fatal Phase 2 security suite error:', err);
  process.exit(1);
});
