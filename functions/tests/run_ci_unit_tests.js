'use strict';

/**
 * Pure Node CI-safe unit test runner for Cloud Functions & policy suites.
 * Does NOT require Firebase Emulators (Firestore/Storage/Auth) or live network credentials.
 * Note: Emulator suites (phase4, phase53_1, phase60..79) remain in package.json `test`
 * and run separately via `firebase emulators:exec`. Pre-existing stale UI-regex suites
 * (phase16, phase24, phase56, phase57, phase65_3, phase62, phase63, phase64, phase85)
 * are omitted here rather than deleted or weakened.
 */

const { spawnSync } = require('child_process');
const path = require('path');

const CI_SAFE_TESTS = [
  'tests/paymentFunctions.test.js',
  'tests/verifyRazorpayPayment.test.js',
  'tests/quizFunctions.test.js',
  'tests/certificateTests.test.js',
  'tests/notificationTriggers.test.js',
  'tests/phase8_automatic_payment.test.js',
  'tests/phase8_webview_checkout_security.test.js',
  'tests/phase9d_teacher_rbac_security.test.js',
  'tests/phase10_student_complete_audit.test.js',
  'tests/phase10_1_open_items_resolution.test.js',
  'tests/phase11_teacher_complete_audit.test.js',
  'tests/phase12_admin_complete_audit.test.js',
  'tests/phase13_final_release_audit.test.js',
  'tests/phase14_final_play_store_pre_submission.test.js',
  'tests/phase15_production_release_gate.test.js',
  'tests/phase17_complete_functional_qa.test.js',
  'tests/phase18_live_class_e2e_security.test.js',
  'tests/phase19_play_store_release.test.js',
  'tests/phase20_interaction_latency.test.js',
  'tests/phase21_final_release_candidate.test.js',
  'tests/phase22_institutional_ui.test.js',
  'tests/phase23_ui_consistency.test.js',
  'tests/phase25_profile_premium_ui.test.js',
  'tests/phase26_chat_complete_forensic.test.js',
  'tests/phase26_1_chat_reliability_gate.test.js',
  'tests/phase27_chat_whatsapp.test.js',
  'tests/phase28_chat_release_gate.test.js',
  'tests/phase29_universal_chat.test.js',
  'tests/phase30_chat_engine_reliability.test.js',
  'tests/phase31_chat_real_world_final_gate.test.js',
  'tests/phase32_chat_two_device_acceptance.test.js',
  'tests/p01_final_production_ai_verification.test.js',
  'tests/p03_2_teacher_academic_visibility.test.js',
  'tests/phase50_multi_tenant_saas.test.js',
  'tests/phase51_saas_onboarding.test.js',
  'tests/phase52_customer_ready_saas.test.js',
  'tests/phase53_two_tenant_security.test.js',
  'tests/phase54a_navigation_suite.test.js',
  'tests/phase54b_admin_dashboard.test.js',
  'tests/phase58_production_readiness.test.js',
  'tests/phase59_student_teacher_e2e.test.js',
  'tests/phase60_quran_offline_downloader.test.js',
  'tests/phase61_media_notification_controls.test.js',
  'tests/phase65_welcome_onboarding_system.test.js',
  'tests/phase65_2_self_hosted_whatsapp_audit.test.js',
  'tests/phase77_payment_separation.test.js',
  'tests/phase77_teacher_access_code.test.js',
  'tests/phase78_notification_delivery_end_to_end.test.js',
  'tests/phase79_multitenant_quiz_ai_isolation.test.js',
  'tests/phase7c_e2e_verification.test.js',
  'tests/phase80_free_course_security.test.js',
  'tests/phase81_account_deletion_recovery.test.js',
  'tests/phase82_privacy_security_hardening.test.js',
  'tests/phase83_multitenant_fatawa_library_sabaq.test.js',
  'tests/phase84_offline_quran_and_sabaq_cache.test.js',
];

const functionsRoot = path.resolve(__dirname, '..');
let passed = 0;
let failed = 0;

for (const relPath of CI_SAFE_TESTS) {
  const res = spawnSync(process.execPath, [relPath], {
    cwd: functionsRoot,
    encoding: 'utf8',
    timeout: 30000,
  });
  if (res.status === 0) {
    passed++;
  } else {
    failed++;
    console.error(`[FAIL] ${relPath} (exit=${res.status})`);
    if (res.stdout) console.error(res.stdout.slice(-1000));
    if (res.stderr) console.error(res.stderr.slice(-1000));
  }
}

console.log(`CI_UNIT_SUMMARY: ${passed} PASSED | ${failed} FAILED (TOTAL=${CI_SAFE_TESTS.length})`);
if (failed > 0) {
  process.exit(1);
}
