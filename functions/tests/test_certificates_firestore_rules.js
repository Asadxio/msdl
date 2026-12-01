const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const fs = require('fs');
const path = require('path');

async function runCertificatesFirestoreTests() {
  console.log('================================================================');
  console.log(' STREAM 2 PATCH TEST: REMOVE STUDENT SELF-CREATE ON CERTIFICATES');
  console.log('================================================================\n');

  const rulesPath = path.resolve(__dirname, '../../firestore.rules.certificates-patch');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  const testEnv = await initializeTestEnvironment({
    projectId: 'demo-mslb-certificates',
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

      await db.collection('users').doc('student_other').set({
        uid: 'student_other',
        email: 'other@mslb.edu',
        role: 'student',
        status: 'approved',
        organization_id: 'org-other',
      });

      await db.collection('certificates').doc('cert_existing_student').set({
        certificate_id: 'cert_existing_student',
        user_id: 'student_main',
        user_name: 'Student Main',
        course_name: 'Quiz: Fiqh',
        organization_id: 'mslb-main',
      });

      await db.collection('certificate_verifications').doc('cert_existing_student').set({
        certificateId: 'cert_existing_student',
        courseTitle: 'Quiz: Fiqh',
        studentNameMasked: 'Student (محفوظ)',
        status: 'issued',
        organization_id: 'mslb-main',
      });
    });

    const dbAnon = testEnv.unauthenticatedContext().firestore();
    const dbStudent = testEnv.authenticatedContext('student_main', { email: 'student@mslb.edu', email_verified: true }).firestore();
    const dbOtherStudent = testEnv.authenticatedContext('student_other', { email: 'other@mslb.edu', email_verified: true }).firestore();
    const dbTeacher = testEnv.authenticatedContext('teacher_main', { email: 'teacher@mslb.edu', email_verified: true }).firestore();
    const dbAdmin = testEnv.authenticatedContext('admin_main', { email: 'admin@mslb.edu', email_verified: true }).firestore();

    const forgedQuizCert = {
      certificate_id: 'cert_forged_123',
      user_id: 'student_main',
      user_name: 'Student Main',
      course_name: 'Quiz: Fiqh',
      type: 'quiz_assessment',
      quiz_category: 'Fiqh',
      score: 10,
      total_questions: 10,
      percentage: 100,
      grade_label: 'Distinction (Mumtaz - ممتاز)',
      completion_date: '2026-12-01',
      hijri_date: '21 Jumada al-Thani 1448 AH',
      created_at: new Date(),
      organization_id: 'mslb-main',
      institution_name: 'MSLB',
    };

    console.log('--- 1. Certificates Create (Student denied, Staff allowed in same org) ---');
    await check('Approved student self-create quiz_assessment certificate DENIED', dbStudent.collection('certificates').doc('cert_forged_123').set(forgedQuizCert), false);
    await check('Anonymous create certificate DENIED', dbAnon.collection('certificates').doc('cert_forged_anon').set(forgedQuizCert), false);
    await check('Teacher create certificate in own org ALLOWED', dbTeacher.collection('certificates').doc('cert_staff_01').set({ ...forgedQuizCert, certificate_id: 'cert_staff_01' }), true);
    await check('Teacher create certificate in another org DENIED', dbTeacher.collection('certificates').doc('cert_staff_cross').set({ ...forgedQuizCert, certificate_id: 'cert_staff_cross', organization_id: 'org-other' }), false);
    await check('Admin create certificate in own org ALLOWED', dbAdmin.collection('certificates').doc('cert_admin_01').set({ ...forgedQuizCert, certificate_id: 'cert_admin_01' }), true);

    console.log('\n--- 2. Certificates Read & Verification Records ---');
    await check('Student get own certificate ALLOWED', dbStudent.collection('certificates').doc('cert_existing_student').get(), true);
    await check('Other student get student_main certificate DENIED', dbOtherStudent.collection('certificates').doc('cert_existing_student').get(), false);
    await check('Anonymous get public certificate_verifications doc ALLOWED', dbAnon.collection('certificate_verifications').doc('cert_existing_student').get(), true);
    await check('Student list certificate_verifications DENIED', dbStudent.collection('certificate_verifications').get(), false);
    await check('Student write certificate_verifications DENIED', dbStudent.collection('certificate_verifications').doc('cert_forged_ver').set({ certificateId: 'cert_forged_ver' }), false);

    console.log('\n================================================================');
    console.log(`STREAM 2 FIRESTORE TEST SUMMARY: ${passed} PASSED | ${failed} FAILED`);
    console.log('================================================================\n');

    if (failed > 0) {
      process.exit(1);
    }
  } finally {
    await testEnv.cleanup();
  }
}

runCertificatesFirestoreTests().catch((err) => {
  console.error('Fatal Stream 2 rules test error:', err);
  process.exit(1);
});
