/**
 * Phase 1 Master Security & Functional Emulator Verification Suite
 * Covers WS12 (Attendance), WS13 (Live Class Messaging), WS08 (Recordings + Storage),
 * and WS05 (Realtime Database Cross-Tenant Containment).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');

const repoRoot = path.resolve(__dirname, '../../');
const firestoreRules = fs.readFileSync(path.join(repoRoot, 'firestore.rules'), 'utf8');
const storageRules = fs.readFileSync(path.join(repoRoot, 'storage.rules'), 'utf8');
const databaseRules = fs.readFileSync(path.join(repoRoot, 'database.rules.json'), 'utf8');

const PROJECT_ID = process.env.GCLOUD_PROJECT || 'demo-mslb-p1-security';

const TEACHER_A = { uid: 't_a_p1', email: 'teacher_a@org1.edu', role: 'teacher', status: 'approved', organization_id: 'org_1' };
const ASSISTANT_A = { uid: 'asst_a_p1', email: 'asst_a@org1.edu', role: 'assistant_teacher', status: 'approved', organization_id: 'org_1' };
const MOD_A = { uid: 'mod_a_p1', email: 'mod_a@org1.edu', role: 'moderator', status: 'approved', organization_id: 'org_1' };
const STUDENT_A_ENR = { uid: 'st_a_enr_p1', email: 'st_a_enr@org1.edu', role: 'student', status: 'approved', organization_id: 'org_1' };
const STUDENT_A_UNENR = { uid: 'st_a_unenr_p1', email: 'st_a_unenr@org1.edu', role: 'student', status: 'approved', organization_id: 'org_1' };
const SUSPENDED_MEMBER_A = { uid: 'susp_a_p1', email: 'susp_a@org1.edu', role: 'student', status: 'approved', organization_id: 'org_1' };
const TEACHER_B = { uid: 't_b_p1', email: 'teacher_b@org2.edu', role: 'teacher', status: 'approved', organization_id: 'org_2' };
const STUDENT_B = { uid: 'st_b_p1', email: 'st_b@org2.edu', role: 'student', status: 'approved', organization_id: 'org_2' };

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
    storage: { rules: storageRules, host: '127.0.0.1', port: 9199 },
    database: { rules: databaseRules, host: '127.0.0.1', port: 9000 },
  });

  await testEnv.clearFirestore();
  await testEnv.clearStorage();
  await testEnv.clearDatabase();

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const u of [TEACHER_A, ASSISTANT_A, MOD_A, STUDENT_A_ENR, STUDENT_A_UNENR, SUSPENDED_MEMBER_A, TEACHER_B, STUDENT_B]) {
      await db.collection('users').doc(u.uid).set({
        uid: u.uid, name: u.uid, email: u.email, role: u.role, status: u.status, organization_id: u.organization_id,
      });
    }
    await db.collection('organizations').doc('org_1').set({ id: 'org_1', name: 'Org 1', status: 'active' });
    await db.collection('organizations').doc('org_2').set({ id: 'org_2', name: 'Org 2', status: 'active' });

    await db.collection('organization_memberships').doc(`org_1_${SUSPENDED_MEMBER_A.uid}`).set({
      organization_id: 'org_1', user_id: SUSPENDED_MEMBER_A.uid, role: 'student', status: 'suspended',
    });

    await db.collection('courses').doc('course_1').set({
      name: 'Tajweed 1', organization_id: 'org_1', teacher_id: TEACHER_A.uid, assigned_teachers: [TEACHER_A.uid, ASSISTANT_A.uid],
    });
    await db.collection('courses').doc('course_2').set({
      name: 'Fiqh 2', organization_id: 'org_2', teacher_id: TEACHER_B.uid,
    });
    await db.collection('teachers').doc(ASSISTANT_A.uid).set({
      uid: ASSISTANT_A.uid, assigned_courses: ['course_1'], organization_id: 'org_1',
    });

    await db.collection('enrollments').doc(`${STUDENT_A_ENR.uid}:course_1`).set({
      user_id: STUDENT_A_ENR.uid, course_id: 'course_1', status: 'active',
    });
    await db.collection('enrollments').doc(`${SUSPENDED_MEMBER_A.uid}:course_1`).set({
      user_id: SUSPENDED_MEMBER_A.uid, course_id: 'course_1', status: 'active',
    });

    // Live class led by TEACHER_A, assistant ASSISTANT_A co-teaches via course_1
    await db.collection('live_classes').doc('lc_1').set({
      title: 'Live Tajweed', course_id: 'course_1', teacher_id: TEACHER_A.uid, organization_id: 'org_1',
      status: 'live', chat_enabled: false, created_at: new Date(),
    });
    await db.collection('live_classes').doc('lc_1').collection('messages').doc('st_msg_1').set({
      class_id: 'lc_1', organization_id: 'org_1', sender_id: STUDENT_A_ENR.uid, sender_name: 'Student A',
      sender_role: 'student', text: 'Salam', is_announcement: false, is_pinned: false, is_deleted: false, created_at: new Date(),
    });

    // Recordings: 1 draft (missing is_published, status: 'draft'), 1 published
    await db.collection('recordings').doc('rec_draft').set({
      title: 'Draft Take', course_id: 'course_1', teacher_id: TEACHER_A.uid, organization_id: 'org_1',
      status: 'draft', storage_path: 'organizations/org_1/courses/course_1/recordings/lc_1/draft.m4a', created_at: new Date(),
    });
    await db.collection('recordings').doc('rec_pub').set({
      title: 'Published Take', course_id: 'course_1', teacher_id: TEACHER_A.uid, organization_id: 'org_1',
      status: 'published', is_published: true, is_deleted: false, storage_path: 'organizations/org_1/courses/course_1/recordings/lc_1/pub.m4a', created_at: new Date(),
    });
    await ctx.storage().ref('organizations/org_1/courses/course_1/recordings/lc_1/pub.m4a').put(Buffer.from('audio'), { contentType: 'audio/mp4' });

    // Seed RTDB ACL & presence for WS05
    const rtdb = ctx.database();
    await rtdb.ref('chat_access/chat_1').set({
      organization_id: 'org_1',
      participants: { [TEACHER_A.uid]: true, [STUDENT_A_ENR.uid]: true },
    });
    await rtdb.ref('user_access').set({
      [TEACHER_A.uid]: { org: 'org_1', approved: true },
      [STUDENT_A_ENR.uid]: { org: 'org_1', approved: true },
      [STUDENT_B.uid]: { org: 'org_2', approved: true },
    });
    await rtdb.ref('status/' + TEACHER_A.uid).set({ state: 'online', last_changed: Date.now() });
    await rtdb.ref('messages/chat_1/m1').set({
      id: 'm1', chat_id: 'chat_1', sender_id: TEACHER_A.uid, text: 'Hello student', created_at: Date.now(),
    });
    await rtdb.ref('conversations/chat_1').set({
      last_message: 'Hello student', last_sender_id: TEACHER_A.uid, updated_at: Date.now(),
    });
  });

  const teacherACtx = testEnv.authenticatedContext(TEACHER_A.uid, { email: TEACHER_A.email, email_verified: true });
  const asstACtx = testEnv.authenticatedContext(ASSISTANT_A.uid, { email: ASSISTANT_A.email, email_verified: true });
  const modACtx = testEnv.authenticatedContext(MOD_A.uid, { email: MOD_A.email, email_verified: true });
  const stEnrCtx = testEnv.authenticatedContext(STUDENT_A_ENR.uid, { email: STUDENT_A_ENR.email, email_verified: true });
  const stUnenrCtx = testEnv.authenticatedContext(STUDENT_A_UNENR.uid, { email: STUDENT_A_UNENR.email, email_verified: true });
  const suspCtx = testEnv.authenticatedContext(SUSPENDED_MEMBER_A.uid, { email: SUSPENDED_MEMBER_A.email, email_verified: true });
  const stBCtx = testEnv.authenticatedContext(STUDENT_B.uid, { email: STUDENT_B.email, email_verified: true });

  console.log('\n--- WS12: Attendance Rules ---');
  await check('WS12-01: Assistant Teacher assigned to course_1 can mark attendance (ALLOW)', async () => {
    await assertSucceeds(asstACtx.firestore().collection('attendance').doc(`att_${STUDENT_A_ENR.uid}_2026-12-03_course_1`).set({
      user_id: STUDENT_A_ENR.uid, user_name: 'Student A', date: '2026-12-03', status: 'present',
      marked_by: 'teacher', marked_by_uid: ASSISTANT_A.uid, marked_by_name: 'Asst A',
      course_id: 'course_1', organization_id: 'org_1', marked_at: new Date(), updated_at: new Date(),
    }));
  });
  await check('WS12-02: Sabaq Diary sync with marked_by=sabaq_diary and marked_at is accepted (ALLOW)', async () => {
    await assertSucceeds(teacherACtx.firestore().collection('attendance').doc(`att_${STUDENT_A_ENR.uid}_2026-12-04_course_1`).set({
      user_id: STUDENT_A_ENR.uid, user_name: 'Student A', date: '2026-12-04', status: 'present',
      marked_by: 'sabaq_diary', marked_by_uid: TEACHER_A.uid, marked_by_name: 'Teacher A',
      course_id: 'course_1', organization_id: 'org_1', marked_at: new Date(), updated_at: new Date(),
    }));
  });
  await check('WS12-03: Teacher A cannot mark attendance for Org 2 student (DENY)', async () => {
    await assertFails(teacherACtx.firestore().collection('attendance').doc(`att_${STUDENT_B.uid}_2026-12-03_course_1`).set({
      user_id: STUDENT_B.uid, user_name: 'Student B', date: '2026-12-03', status: 'present',
      marked_by: 'teacher', marked_by_uid: TEACHER_A.uid, marked_by_name: 'Teacher A',
      course_id: 'course_1', organization_id: 'org_1', marked_at: new Date(), updated_at: new Date(),
    }));
  });

  console.log('\n--- WS13: Live Class Messaging Rules ---');
  await check('WS13-01: Co-teacher/Assistant can post live class announcement even when chat_enabled=false (ALLOW)', async () => {
    await assertSucceeds(asstACtx.firestore().collection('live_classes').doc('lc_1').collection('messages').add({
      class_id: 'lc_1', organization_id: 'org_1', sender_id: ASSISTANT_A.uid, sender_name: 'Asst A',
      sender_role: 'assistant_teacher', text: 'Class announcement', is_announcement: true, is_pinned: false,
      is_deleted: false, created_at: new Date(),
    }));
  });
  await check('WS13-02: Student soft-delete with only is_deleted + updated_at succeeds (ALLOW)', async () => {
    await assertSucceeds(stEnrCtx.firestore().collection('live_classes').doc('lc_1').collection('messages').doc('st_msg_1').update({
      is_deleted: true, updated_at: new Date(),
    }));
  });
  await check('WS13-03: Student cannot post while chat_enabled=false (DENY)', async () => {
    await assertFails(stEnrCtx.firestore().collection('live_classes').doc('lc_1').collection('messages').add({
      class_id: 'lc_1', organization_id: 'org_1', sender_id: STUDENT_A_ENR.uid, sender_name: 'Student A',
      sender_role: 'student', text: 'Blocked msg', is_announcement: false, is_pinned: false, is_deleted: false, created_at: new Date(),
    }));
  });
  await check('WS13-04: Unenrolled student cannot read live class messages (DENY)', async () => {
    await assertFails(stUnenrCtx.firestore().collection('live_classes').doc('lc_1').collection('messages').doc('st_msg_1').get());
  });
  await check('WS13-05: Enrolled student CAN post regular message when chat_enabled=true (ALLOW)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().collection('live_classes').doc('lc_1').update({ chat_enabled: true });
    });
    await assertSucceeds(stEnrCtx.firestore().collection('live_classes').doc('lc_1').collection('messages').add({
      class_id: 'lc_1', organization_id: 'org_1', sender_id: STUDENT_A_ENR.uid, sender_name: 'Student A',
      sender_role: 'student', text: 'Assalamu alaikum teacher', is_announcement: false, is_pinned: false,
      is_deleted: false, created_at: new Date(),
    }));
  });

  console.log('\n--- WS08: Dars Recording Firestore & Storage Rules ---');
  await check('WS08-01: Enrolled student CANNOT read draft recording without is_published (DENY)', async () => {
    await assertFails(stEnrCtx.firestore().collection('recordings').doc('rec_draft').get());
  });
  await check('WS08-02: Enrolled student CAN read published non-deleted recording (ALLOW)', async () => {
    await assertSucceeds(stEnrCtx.firestore().collection('recordings').doc('rec_pub').get());
  });
  await check('WS08-03: Teacher CANNOT mutate teacher_id on update (DENY)', async () => {
    await assertFails(teacherACtx.firestore().collection('recordings').doc('rec_pub').update({ teacher_id: ASSISTANT_A.uid }));
  });
  await check('WS08-04: Moderator CANNOT upload or delete recording in Storage (DENY)', async () => {
    await assertFails(modACtx.storage().ref('organizations/org_1/courses/course_1/recordings/lc_1/mod.m4a').put(Buffer.from('x'), { contentType: 'audio/mp4' }));
    await assertFails(modACtx.storage().ref('organizations/org_1/courses/course_1/recordings/lc_1/pub.m4a').delete());
  });
  await check('WS08-05: Suspended Org 1 member CANNOT read Storage recording even with active enrollment (DENY)', async () => {
    await assertFails(suspCtx.storage().ref('organizations/org_1/courses/course_1/recordings/lc_1/pub.m4a').getDownloadURL());
  });

  console.log('\n--- WS05: RTDB Security Rules ---');
  await check('WS05-01: Authorized participant can read/write RTDB chat message & conversation (ALLOW)', async () => {
    await assertSucceeds(stEnrCtx.database().ref('messages/chat_1').once('value'));
    await assertSucceeds(stEnrCtx.database().ref('messages/chat_1/m2').set({
      id: 'm2', chat_id: 'chat_1', sender_id: STUDENT_A_ENR.uid, text: 'Wa alaikum assalam', created_at: Date.now(),
    }));
    await assertSucceeds(stEnrCtx.database().ref('conversations/chat_1').set({
      last_message: 'Wa alaikum assalam', last_sender_id: STUDENT_A_ENR.uid, updated_at: Date.now(),
    }));
  });
  await check('WS05-02: Unrelated same-org user CANNOT read or forge RTDB messages/typing/conversations (DENY)', async () => {
    await assertFails(stUnenrCtx.database().ref('messages/chat_1').once('value'));
    await assertFails(stUnenrCtx.database().ref('messages/chat_1/forged').set({
      id: 'forged', chat_id: 'chat_1', sender_id: TEACHER_A.uid, text: 'Forged', created_at: Date.now(),
    }));
    await assertFails(stUnenrCtx.database().ref('typing/chat_1/' + stUnenrCtx.uid).set({ is_typing: true, updated_at: Date.now() }));
    await assertFails(stUnenrCtx.database().ref('conversations/chat_1').once('value'));
  });
  await check('WS05-03: Cross-tenant Student B CANNOT read Org 1 presence status or root /status (DENY)', async () => {
    await assertFails(stBCtx.database().ref('status').once('value'));
    await assertFails(stBCtx.database().ref('status/' + TEACHER_A.uid).once('value'));
  });
  await check('WS05-04: Client CANNOT tamper with /chat_access (DENY)', async () => {
    await assertFails(stUnenrCtx.database().ref(`chat_access/chat_1/participants/${STUDENT_A_UNENR.uid}`).set(true));
  });

  console.log(`\nPHASE 1 EMULATOR SECURITY RESULTS: ${passed} PASSED | ${failed} FAILED`);
  await testEnv.cleanup();
  process.exit(failed > 0 ? 1 : 0);
})().catch((err) => {
  console.error('Fatal emulator suite error:', err);
  process.exit(1);
});
