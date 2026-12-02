const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const fs = require('fs');
const path = require('path');

async function runTests() {
  const rulesFile = process.env.RULES_FILE || 'firestore.rules.medium-patch';
  const rulesPath = path.resolve(__dirname, '../../', rulesFile);
  const rules = fs.readFileSync(rulesPath, 'utf8');

  console.log('================================================================');
  console.log(` STREAM 3 RULES TEST (${rulesFile})`);
  console.log('================================================================\n');

  const testEnv = await initializeTestEnvironment({
    projectId: 'demo-mslb-medium-patch',
    firestore: {
      rules,
      host: '127.0.0.1',
      port: 8080,
    },
  });

  let passed = 0;
  let failed = 0;

  async function check(name, promise, shouldSucceed) {
    try {
      if (shouldSucceed) {
        await assertSucceeds(promise);
      } else {
        await assertFails(promise);
      }
      console.log(`  [PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`  [FAIL] ${name}: ${err.message}`);
      failed++;
    }
  }

  try {
    await testEnv.clearFirestore();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.collection('users').doc('admin_main').set({
        uid: 'admin_main',
        email: 'admin@mslb.edu',
        role: 'admin',
        status: 'approved',
        organization_id: 'mslb-main',
      });
      await db.collection('users').doc('teacher_main').set({
        uid: 'teacher_main',
        email: 'teacher@mslb.edu',
        role: 'teacher',
        status: 'approved',
        organization_id: 'mslb-main',
      });
      await db.collection('users').doc('student_main').set({
        uid: 'student_main',
        email: 'student@mslb.edu',
        role: 'student',
        status: 'approved',
        organization_id: 'mslb-main',
      });
      await db.collection('users').doc('student_pending').set({
        uid: 'student_pending',
        email: 'pending@mslb.edu',
        role: 'student',
        status: 'pending',
        organization_id: 'mslb-main',
      });
      await db.collection('users').doc('student_other').set({
        uid: 'student_other',
        email: 'other@mslb.edu',
        role: 'student',
        status: 'approved',
        organization_id: 'org-other',
      });
      await db.collection('notification_dedupe').doc('existing_student_dedupe').set({
        notification_id: 'n1',
        recipient_id: 'student_main',
        user_id: 'student_main',
        organization_id: 'mslb-main',
        created_at: new Date(),
        created_at_ms: Date.now(),
      });
      await db.collection('notification_delivery_logs').doc('d1:student_main').set({
        notification_id: 'n1',
        dedupe_id: 'd1',
        recipient_id: 'student_main',
        organization_id: 'mslb-main',
        event: 'live_class',
        channel: 'in_app',
        status: 'created',
        created_at: new Date(),
        updated_at: new Date(),
      });
    });

    const dbAnon = testEnv.unauthenticatedContext().firestore();
    const dbPending = testEnv.authenticatedContext('student_pending', { email: 'pending@mslb.edu', email_verified: true }).firestore();
    const dbStudent = testEnv.authenticatedContext('student_main', { email: 'student@mslb.edu', email_verified: true }).firestore();
    const dbOther = testEnv.authenticatedContext('student_other', { email: 'other@mslb.edu', email_verified: true }).firestore();
    const dbTeacher = testEnv.authenticatedContext('teacher_main', { email: 'teacher@mslb.edu', email_verified: true }).firestore();
    const dbAdmin = testEnv.authenticatedContext('admin_main', { email: 'admin@mslb.edu', email_verified: true }).firestore();

    console.log('--- 1. notification_dedupe ---');
    await check('Pending student create notification_dedupe DENIED', dbPending.collection('notification_dedupe').doc('p1').set({
      user_id: 'student_pending',
      created_at: new Date(),
      created_at_ms: Date.now(),
    }), false);
    await check('Student create own notification_dedupe ALLOWED', dbStudent.collection('notification_dedupe').doc('s1').set({
      user_id: 'student_main',
      created_at: new Date(),
      created_at_ms: Date.now(),
    }), true);
    await check('Student spoof other actor/user notification_dedupe DENIED', dbStudent.collection('notification_dedupe').doc('s_spoof').set({
      user_id: 'student_other',
      recipient_id: 'student_other',
      created_at: new Date(),
      created_at_ms: Date.now(),
    }), false);
    await check('Student create notification_dedupe with disallowed arbitrary key DENIED', dbStudent.collection('notification_dedupe').doc('s_bad_key').set({
      user_id: 'student_main',
      created_at: new Date(),
      evil_field: 'hacked',
    }), false);
    await check('Student get non-existent dedupe marker (idempotency pre-check) ALLOWED', dbStudent.collection('notification_dedupe').doc('nonexistent_key').get(), true);
    await check('Student get other-org/other-user dedupe marker DENIED', dbOther.collection('notification_dedupe').doc('existing_student_dedupe').get(), false);
    await check('Teacher create notification_dedupe for broadcast/student in own org ALLOWED', dbTeacher.collection('notification_dedupe').doc('t1').set({
      notification_id: 'n_t1',
      recipient_id: 'all',
      actor_id: 'teacher_main',
      organization_id: 'mslb-main',
      created_at: new Date(),
      created_at_ms: Date.now(),
    }), true);

    console.log('\n--- 2. notification_delivery_logs ---');
    await check('Pending student create delivery log DENIED', dbPending.collection('notification_delivery_logs').doc('d2:student_pending').set({
      notification_id: 'n2',
      dedupe_id: 'd2',
      recipient_id: 'student_pending',
      status: 'created',
      created_at: new Date(),
    }), false);
    await check('Student create own delivery log ALLOWED', dbStudent.collection('notification_delivery_logs').doc('d3:student_main').set({
      notification_id: 'n3',
      dedupe_id: 'd3',
      recipient_id: 'student_main',
      event: 'chat',
      channel: 'push',
      status: 'created',
      created_at: new Date(),
      updated_at: new Date(),
      retry_count: 0,
      last_error: '',
      transport: 'expo_push',
      device_id: 'dev1',
      app_state: 'active',
      route: '/chats',
      app_version: '1.0.50',
      platform: 'android',
    }), true);
    await check('Student update own delivery log opened state ALLOWED', dbStudent.collection('notification_delivery_logs').doc('d1:student_main').update({
      status: 'opened',
      opened_at: new Date(),
      updated_at: new Date(),
    }), true);
    await check('Student create delivery log for another recipient DENIED', dbStudent.collection('notification_delivery_logs').doc('d4:admin_main').set({
      notification_id: 'n4',
      dedupe_id: 'd4',
      recipient_id: 'admin_main',
      status: 'created',
    }), false);
    await check('Student read another student delivery log DENIED', dbOther.collection('notification_delivery_logs').doc('d1:student_main').get(), false);
    await check('Student write delivery log with disallowed field DENIED', dbStudent.collection('notification_delivery_logs').doc('d1:student_main').update({
      unexpected_admin_flag: true,
    }), false);
    await check('Teacher create delivery log for student in own org ALLOWED', dbTeacher.collection('notification_delivery_logs').doc('d5:student_main').set({
      notification_id: 'n5',
      dedupe_id: 'd5',
      recipient_id: 'student_main',
      organization_id: 'mslb-main',
      status: 'created',
      created_at: new Date(),
      updated_at: new Date(),
    }), true);

    console.log('\n--- 3. admission_inquiries (unauthenticated allowed, bounded fields/lengths) ---');
    await check('Unauthenticated valid admission_inquiry create ALLOWED', dbAnon.collection('admission_inquiries').add({
      student_name: 'Amina Khatoon',
      whatsapp_number: '+919876543210',
      email: 'amina@example.com',
      course_id: 'course_fiqh_1',
      course_name: 'Fiqh Basics',
      notes: 'Interested in morning batch',
      organization_id: 'mslb-main',
      status: 'new',
      created_at: new Date(),
    }), true);
    await check('Authenticated student admission_inquiry concession create ALLOWED', dbStudent.collection('admission_inquiries').add({
      student_name: 'Student Main',
      whatsapp_number: '9999999999',
      course_id: 'course_fiqh_1',
      course_name: 'Fiqh Basics',
      notes: 'Fee concession request',
      created_at: new Date(),
    }), true);
    await check('Unauthenticated admission_inquiry with extra unexpected key DENIED', dbAnon.collection('admission_inquiries').add({
      student_name: 'Amina',
      whatsapp_number: '9876543210',
      created_at: new Date(),
      is_approved: true,
    }), false);
    await check('Unauthenticated admission_inquiry exceeding notes max length (>1500) DENIED', dbAnon.collection('admission_inquiries').add({
      student_name: 'Amina',
      whatsapp_number: '9876543210',
      notes: 'x'.repeat(1600),
      created_at: new Date(),
    }), false);
    await check('Unauthenticated admission_inquiry exceeding student_name max length (>120) DENIED', dbAnon.collection('admission_inquiries').add({
      student_name: 'A'.repeat(121),
      whatsapp_number: '9876543210',
      created_at: new Date(),
    }), false);
    await check('Unauthenticated read admission_inquiries DENIED', dbAnon.collection('admission_inquiries').get(), false);
    await check('Admin read admission_inquiries ALLOWED', dbAdmin.collection('admission_inquiries').get(), true);

    console.log('\n================================================================');
    console.log(`STREAM 3 RULES SUMMARY (${rulesFile}): ${passed} PASSED | ${failed} FAILED`);
    console.log('================================================================\n');

    if (failed > 0) {
      process.exit(1);
    }
  } finally {
    await testEnv.cleanup();
  }
}

runTests().catch((err) => {
  console.error('Fatal Stream 3 rules test error:', err);
  process.exit(1);
});
