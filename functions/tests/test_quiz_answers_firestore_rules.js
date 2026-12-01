const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const fs = require('fs');
const path = require('path');

async function runQuizAnswersFirestoreTests() {
  console.log('================================================================');
  console.log(' STREAM 1 PATCH TEST: QUIZZES READ STAFF-ONLY & ORG WRITE SCOPE ');
  console.log('================================================================\n');

  const rulesPath = path.resolve(__dirname, '../../firestore.rules.quiz-answers-patch');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  const testEnv = await initializeTestEnvironment({
    projectId: 'demo-mslb-quiz-answers',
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
        email: 'admin_main@mslb.edu',
        role: 'admin',
        status: 'approved',
        organization_id: 'mslb-main',
      });

      await db.collection('users').doc('admin_other').set({
        uid: 'admin_other',
        email: 'admin_other@mslb.edu',
        role: 'admin',
        status: 'approved',
        organization_id: 'org-other',
      });

      await db.collection('users').doc('teacher_main').set({
        uid: 'teacher_main',
        email: 'teacher_main@mslb.edu',
        role: 'teacher',
        status: 'approved',
        organization_id: 'mslb-main',
      });

      await db.collection('users').doc('teacher_other').set({
        uid: 'teacher_other',
        email: 'teacher_other@mslb.edu',
        role: 'teacher',
        status: 'approved',
        organization_id: 'org-other',
      });

      await db.collection('users').doc('teacher_pending').set({
        uid: 'teacher_pending',
        email: 'teacher_pending@mslb.edu',
        role: 'teacher',
        status: 'pending',
        organization_id: 'mslb-main',
      });

      await db.collection('users').doc('student_main').set({
        uid: 'student_main',
        email: 'student_main@mslb.edu',
        role: 'student',
        status: 'approved',
        organization_id: 'mslb-main',
      });

      await db.collection('quizzes').doc('quiz_main_01').set({
        question: 'What is Tajweed?',
        options: ['A', 'B', 'C', 'D'],
        correct_answer: 'A',
        category: 'Tajweed',
        organization_id: 'mslb-main',
      });

      await db.collection('quizzes').doc('quiz_legacy_no_org').set({
        question: 'Legacy question without organization_id',
        options: ['A', 'B', 'C', 'D'],
        correct_answer: 'B',
        category: 'Fiqh',
      });

      await db.collection('quizzes').doc('quiz_other_01').set({
        question: 'Other org question',
        options: ['A', 'B', 'C', 'D'],
        correct_answer: 'C',
        category: 'History',
        organization_id: 'org-other',
      });

      await db.collection('categories').doc('cat_tajweed').set({
        name: 'Tajweed',
        organization_id: 'mslb-main',
      });

      await db.collection('audio_lessons').doc('audio_01').set({
        title: 'Lesson 1',
        organization_id: 'mslb-main',
      });
    });

    const dbAnon = testEnv.unauthenticatedContext().firestore();
    const dbStudent = testEnv.authenticatedContext('student_main', { email: 'student_main@mslb.edu', email_verified: true }).firestore();
    const dbTeacherPending = testEnv.authenticatedContext('teacher_pending', { email: 'teacher_pending@mslb.edu', email_verified: true }).firestore();
    const dbTeacherMain = testEnv.authenticatedContext('teacher_main', { email: 'teacher_main@mslb.edu', email_verified: true }).firestore();
    const dbTeacherOther = testEnv.authenticatedContext('teacher_other', { email: 'teacher_other@mslb.edu', email_verified: true }).firestore();
    const dbAdminMain = testEnv.authenticatedContext('admin_main', { email: 'admin_main@mslb.edu', email_verified: true }).firestore();
    const dbAdminOther = testEnv.authenticatedContext('admin_other', { email: 'admin_other@mslb.edu', email_verified: true }).firestore();

    console.log('--- 1. Quizzes Reads (Staff-only, no org condition on reads) ---');
    await check('Anonymous get quiz DENIED', dbAnon.collection('quizzes').doc('quiz_main_01').get(), false);
    await check('Approved student get quiz DENIED', dbStudent.collection('quizzes').doc('quiz_main_01').get(), false);
    await check('Approved student list quizzes DENIED', dbStudent.collection('quizzes').get(), false);
    await check('Approved student query quizzes by category DENIED', dbStudent.collection('quizzes').where('category', '==', 'Tajweed').get(), false);
    await check('Pending teacher get quiz DENIED', dbTeacherPending.collection('quizzes').doc('quiz_main_01').get(), false);
    await check('Approved teacher get main quiz ALLOWED', dbTeacherMain.collection('quizzes').doc('quiz_main_01').get(), true);
    await check('Approved teacher unfiltered list quizzes ALLOWED', dbTeacherMain.collection('quizzes').get(), true);
    await check('Approved admin get legacy quiz ALLOWED', dbAdminMain.collection('quizzes').doc('quiz_legacy_no_org').get(), true);
    await check('Approved teacher list across orgs (no read org filter) ALLOWED', dbTeacherOther.collection('quizzes').doc('quiz_main_01').get(), true);

    console.log('\n--- 2. Other canReadLearningContent collections remain untouched ---');
    await check('Approved student read categories ALLOWED', dbStudent.collection('categories').doc('cat_tajweed').get(), true);
    await check('Approved student read audio_lessons ALLOWED', dbStudent.collection('audio_lessons').doc('audio_01').get(), true);

    console.log('\n--- 3. Quizzes Create (Same org only, missing org defaults to mslb-main) ---');
    await check('Student create quiz DENIED', dbStudent.collection('quizzes').add({ question: 'X', options: ['A', 'B'], correct_answer: 'A', category: 'Fiqh', organization_id: 'mslb-main' }), false);
    await check('Teacher main create in mslb-main ALLOWED', dbTeacherMain.collection('quizzes').add({ question: 'New Q', options: ['A', 'B'], correct_answer: 'A', category: 'Fiqh', organization_id: 'mslb-main' }), true);
    await check('Teacher main create legacy doc without organization_id ALLOWED', dbTeacherMain.collection('quizzes').add({ question: 'Legacy Q', options: ['A', 'B'], correct_answer: 'A', category: 'Fiqh' }), true);
    await check('Teacher main create in org-other DENIED', dbTeacherMain.collection('quizzes').add({ question: 'Cross Q', options: ['A', 'B'], correct_answer: 'A', category: 'Fiqh', organization_id: 'org-other' }), false);
    await check('Teacher other create in org-other ALLOWED', dbTeacherOther.collection('quizzes').add({ question: 'Other Q', options: ['A', 'B'], correct_answer: 'A', category: 'Fiqh', organization_id: 'org-other' }), true);
    await check('Teacher other create without organization_id (defaults mslb-main) DENIED', dbTeacherOther.collection('quizzes').add({ question: 'Bad Legacy', options: ['A', 'B'], correct_answer: 'A', category: 'Fiqh' }), false);

    console.log('\n--- 4. Quizzes Update & Delete (Same org only) ---');
    await check('Student update quiz DENIED', dbStudent.collection('quizzes').doc('quiz_main_01').update({ question: 'Hacked' }), false);
    await check('Teacher main update mslb-main quiz ALLOWED', dbTeacherMain.collection('quizzes').doc('quiz_main_01').update({ question: 'Updated Q' }), true);
    await check('Teacher main update legacy quiz (no org -> mslb-main) with org=mslb-main ALLOWED', dbTeacherMain.collection('quizzes').doc('quiz_legacy_no_org').update({ question: 'Updated Legacy', organization_id: 'mslb-main' }), true);
    await check('Teacher main update org-other quiz DENIED', dbTeacherMain.collection('quizzes').doc('quiz_other_01').update({ question: 'Cross Update' }), false);
    await check('Teacher main re-assign mslb-main quiz to org-other DENIED', dbTeacherMain.collection('quizzes').doc('quiz_main_01').update({ organization_id: 'org-other' }), false);
    await check('Teacher other update mslb-main quiz DENIED', dbTeacherOther.collection('quizzes').doc('quiz_main_01').update({ question: 'Cross Update 2' }), false);
    await check('Teacher main delete quiz DENIED (admin-only delete)', dbTeacherMain.collection('quizzes').doc('quiz_main_01').delete(), false);
    await check('Admin main delete org-other quiz DENIED', dbAdminMain.collection('quizzes').doc('quiz_other_01').delete(), false);
    await check('Admin other delete mslb-main quiz DENIED', dbAdminOther.collection('quizzes').doc('quiz_main_01').delete(), false);
    await check('Admin main delete mslb-main quiz ALLOWED', dbAdminMain.collection('quizzes').doc('quiz_main_01').delete(), true);
    await check('Admin other delete org-other quiz ALLOWED', dbAdminOther.collection('quizzes').doc('quiz_other_01').delete(), true);

    console.log('\n================================================================');
    console.log(`STREAM 1 FIRESTORE TEST SUMMARY: ${passed} PASSED | ${failed} FAILED`);
    console.log('================================================================\n');

    if (failed > 0) {
      process.exit(1);
    }
  } finally {
    await testEnv.cleanup();
  }
}

runQuizAnswersFirestoreTests().catch((err) => {
  console.error('Fatal Stream 1 test error:', err);
  process.exit(1);
});
