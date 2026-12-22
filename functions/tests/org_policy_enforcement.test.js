/**
 * Org Policy Enforcement Verification Suite
 *
 * Verifies that all 4 saved campus policy fields are actively wired into
 * backend and client logic (no dead saved-only policy fields):
 * - auto_approve_verified_students (notificationTriggers + tenantContext/pending/AuthContext)
 * - passing_score_percent (submitQuiz)
 * - min_attendance_percent (generateCertificate)
 * - fee_due_day (createRazorpayOrder + paymentAmount/PaymentStepConfigure/StudentFeeDueCard)
 */
'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const functionsRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(__dirname, '../..');

function read(rel) {
  return fs.readFileSync(path.join(repoRoot, rel), 'utf8');
}

function run() {
  console.log('--- Running Org Policy Enforcement Verification ---');

  // 1. passing_score_percent wired in submitQuiz.ts
  const submitQuizSrc = read('functions/src/quiz/submitQuiz.ts');
  assert.ok(
    submitQuizSrc.includes('orgData.passing_score_percent'),
    'submitQuiz must read orgData.passing_score_percent'
  );
  assert.ok(
    submitQuizSrc.includes('percentage >= passingScorePercent'),
    'submitQuiz must evaluate pass/certificate threshold from passingScorePercent'
  );
  assert.ok(
    submitQuizSrc.includes('pass_threshold_percent: passingScorePercent'),
    'submitQuiz must stamp pass_threshold_percent on quiz_results'
  );
  assert.ok(
    submitQuizSrc.includes('QUIZ_PASS_THRESHOLD_PERCENT = 60') &&
      submitQuizSrc.includes('let passingScorePercent = QUIZ_PASS_THRESHOLD_PERCENT;'),
    'submitQuiz must preserve backward-compatible 60% default when unset'
  );
  console.log('PASS: passing_score_percent enforced in submitQuiz');

  // 2. min_attendance_percent wired in generateCertificate.ts
  const genCertSrc = read('functions/src/certificates/generateCertificate.ts');
  assert.ok(
    genCertSrc.includes('oData?.min_attendance_percent'),
    'generateCertificate must read organization min_attendance_percent'
  );
  assert.ok(
    genCertSrc.includes('recordedAttendancePercent < minAttendancePercent'),
    'generateCertificate must reject certificate issuance below min_attendance_percent when tracked'
  );
  assert.ok(
    genCertSrc.includes('attendance_percent: recordedAttendancePercent'),
    'generateCertificate must record attendance_percent when tracked'
  );
  console.log('PASS: min_attendance_percent enforced in generateCertificate');

  // 3. auto_approve_verified_students wired on backend trigger & frontend helpers
  const notifTriggerSrc = read('functions/src/notifications/notificationTriggers.ts');
  assert.ok(
    notifTriggerSrc.includes('auto_approve_verified_students !== false'),
    'onPendingStudentSignupNotifyAdminsTrigger must read auto_approve_verified_students'
  );
  assert.ok(
    notifTriggerSrc.includes('authUser?.emailVerified === true'),
    'onPendingStudentSignupNotifyAdminsTrigger must verify Firebase Auth emailVerified before auto-approving'
  );
  const tenantCtxSrc = read('frontend/lib/tenantContext.ts');
  assert.ok(
    tenantCtxSrc.includes('export async function shouldAutoApproveVerifiedStudent'),
    'tenantContext must export shouldAutoApproveVerifiedStudent'
  );
  const pendingSrc = read('frontend/app/auth/pending.tsx');
  assert.ok(
    pendingSrc.includes('shouldAutoApproveVerifiedStudent'),
    'pending.tsx must guard client auto-approval with shouldAutoApproveVerifiedStudent'
  );
  const authCtxSrc = read('frontend/context/AuthContext.tsx');
  assert.ok(
    authCtxSrc.includes('shouldAutoApproveVerifiedStudent'),
    'AuthContext must guard Google auto-approval with shouldAutoApproveVerifiedStudent'
  );
  console.log('PASS: auto_approve_verified_students enforced on backend & client');

  // 4. fee_due_day wired on backend payment metadata & frontend display
  const razorOrderSrc = read('functions/src/payments/createRazorpayOrder.ts');
  assert.ok(
    razorOrderSrc.includes('orgSnap.data()?.fee_due_day'),
    'createRazorpayOrder must read organization fee_due_day'
  );
  assert.ok(
    razorOrderSrc.includes('is_past_due_day: isPastDueDay'),
    'createRazorpayOrder must stamp is_past_due_day metadata without blocking late payments'
  );
  const paymentAmountSrc = read('frontend/lib/paymentAmount.ts');
  assert.ok(
    paymentAmountSrc.includes('dueDay?: number | null'),
    'formatMonthlyDueDateLabel must accept org dueDay'
  );
  const stepCfgSrc = read('frontend/components/payment/PaymentStepConfigure.tsx');
  assert.ok(
    stepCfgSrc.includes('formatMonthlyDueDateLabel(new Date(), feeDueDay)'),
    'PaymentStepConfigure must render org feeDueDay'
  );
  const dueCardSrc = read('frontend/components/dashboard/StudentFeeDueCard.tsx');
  assert.ok(
    dueCardSrc.includes('formatMonthlyDueDateLabel(now, feeDueDay)'),
    'StudentFeeDueCard must render org feeDueDay'
  );
  console.log('PASS: fee_due_day wired in createRazorpayOrder and payment UI');

  // 5. Verify compiled functions bundle exports still intact
  const indexPath = path.join(functionsRoot, 'lib', 'index.js');
  if (fs.existsSync(indexPath)) {
    const idx = require(indexPath);
    assert.ok(idx.submitQuiz, 'submitQuiz exported');
    assert.ok(idx.generateCertificate, 'generateCertificate exported');
    assert.ok(idx.onPendingStudentSignupNotifyAdminsTrigger, 'onPendingStudentSignupNotifyAdminsTrigger exported');
    assert.ok(idx.createRazorpayOrder, 'createRazorpayOrder exported');
    console.log('PASS: compiled functions exports verified');
  }

  console.log('\nALL org policy enforcement checks PASSED!');
}

run();
