/**
 * SUFFAH — Safe Batched Cloud Functions v2 Deployment Orchestrator
 *
 * Guarantees:
 * 1. Dry-run by default: NEVER deploys to Firebase unless `--apply` is explicitly passed.
 * 2. Exact codebase targeting: uses `functions:mslb-functions:<exportName>` (verified against
 *    firebase-tools functionsDeployHelper for named codebase `mslb-functions` in firebase.json).
 * 3. 100% export coverage: validates compiled `lib/index.js` exports match the 6 disjoint
 *    batches (`62` exports total) with zero missing, duplicate, or unbatched functions.
 * 4. Quota safety: avoids deploying all 62 functions concurrently (~19.26+ vCPU overlap
 *    against regional 20 vCPU quota) by enforcing sequential batches (max 15 functions/batch).
 *
 * Usage:
 *   node scripts/deployBatches.js                  # Dry-run all 6 batches + verify 1:1 coverage
 *   node scripts/deployBatches.js --batch 1        # Dry-run Batch 1 only
 *   node scripts/deployBatches.js --batch 1 --apply
 *   node scripts/deployBatches.js --apply
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const PROJECT_ID = 'madrasa-app-50d6c';
const CODEBASE = 'mslb-functions';

const DEPLOY_BATCHES = [
  {
    batch: 1,
    name: 'Identity, Claims, User Admin & Moderation',
    secrets: [],
    functions: [
      'syncUserCustomClaims',
      'refreshMyPrivilegedClaims',
      'revokeMySessions',
      'updatePlatformConfig',
      'adminManageUser',
      'adminBulkUpdateUsersStatus',
      'moderateUserAction',
    ],
  },
  {
    batch: 2,
    name: 'RTDB Access Sync Triggers & Core Messaging',
    secrets: [],
    functions: [
      'onChatWrittenSyncRtdb',
      'onUserWrittenSyncRtdb',
      'onMembershipWrittenSyncRtdb',
      'syncMyChatRtdbAccess',
      'sendNotification',
    ],
  },
  {
    batch: 3,
    name: 'Media Security, Attendance Batch & Account Privacy',
    secrets: ['PRIVACY_VERIFICATION_SECRET (optional)', 'SMTP_* (optional)'],
    functions: [
      'getRecordingPlaybackUrl',
      'getProtectedMediaUrl',
      'setRecordingPublishState',
      'deleteRecordingSecurely',
      'markCourseAttendanceBatch',
      'processAccountDeletion',
      'submitSignedInDeletionRequest',
      'initiatePublicDeletionVerification',
      'verifyPublicDeletionRequest',
      'updateMyProfile',
    ],
  },
  {
    batch: 4,
    name: 'Payments, Razorpay, Orgs, Leads & Agora',
    secrets: ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'AGORA_CREDENTIALS_JSON'],
    functions: [
      'razorpayWebhook',
      'createRazorpayOrder',
      'verifyRazorpayPayment',
      'submitPaymentReference',
      'adminPaymentAction',
      'adminRefundPayment',
      'enrollInFreeCourse',
      'createOrganization',
      'updateOrganizationStatus',
      'recordManualPayment',
      'updateOrganizationSettings',
      'bulkImportStudents',
      'inviteUserToOrganization',
      'submitMadrasaLead',
      'generateAgoraToken',
    ],
  },
  {
    batch: 5,
    name: 'AI, Quizzes, Certificates, Course Delete & Onboarding',
    secrets: ['GEMINI_API_KEY', 'WHATSAPP_* / SMS_* / SMTP_* (optional)'],
    functions: [
      'askAITutor',
      'generateAIFlashcards',
      'generateAIQuiz',
      'getQuizQuestions',
      'getQuizCategoryCounts',
      'submitQuiz',
      'generateCertificate',
      'deleteCourse',
      'claimTeacherAccessCode',
      'createOrganizationTeacher',
      'updateTeacherAvailability',
      'createStatusCheck',
      'reactToStatus',
      'retryStudentWelcomeMessage',
      'getWhatsAppProviderHealthCallable',
    ],
  },
  {
    batch: 6,
    name: 'Event-Driven Firestore Notification Triggers',
    secrets: ['WHATSAPP_* / SMS_* (optional)'],
    functions: [
      'onUserCreatedWelcomeTrigger',
      'onUserApprovalTrigger',
      'onSubmissionWrittenTrigger',
      'onLiveClassWrittenTrigger',
      'onLessonWrittenTrigger',
      'onAssignmentCreatedTrigger',
      'onCertificateIssuedTrigger',
      'onPaymentSubmittedNotifyAdminsTrigger',
      'onPrivacyRequestCreatedAlertTrigger',
      'onPendingStudentSignupNotifyAdminsTrigger',
    ],
  },
];

function validateBatches(exportedNames) {
  const seen = new Map();
  const duplicates = [];
  for (const b of DEPLOY_BATCHES) {
    for (const fnName of b.functions) {
      if (seen.has(fnName)) {
        duplicates.push({ fnName, firstBatch: seen.get(fnName), duplicateBatch: b.batch });
      } else {
        seen.set(fnName, b.batch);
      }
    }
  }

  const exportedSet = new Set(exportedNames);
  const missingFromBatches = exportedNames.filter((n) => !seen.has(n));
  const unknownInBatches = [...seen.keys()].filter((n) => !exportedSet.has(n));

  return {
    totalExported: exportedNames.length,
    totalBatched: seen.size,
    duplicates,
    missingFromBatches,
    unknownInBatches,
    valid:
      duplicates.length === 0 &&
      missingFromBatches.length === 0 &&
      unknownInBatches.length === 0,
  };
}

function buildOnlyFilter(batch) {
  return batch.functions.map((fn) => `functions:${CODEBASE}:${fn}`).join(',');
}

function parseCliArgs(argv) {
  let apply = false;
  let batchNum = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') {
      apply = true;
    } else if (arg === '--batch') {
      const next = Number(argv[i + 1]);
      if (!Number.isInteger(next) || next < 1 || next > DEPLOY_BATCHES.length) {
        throw new Error(`Invalid --batch value "${argv[i + 1]}"; expected 1..${DEPLOY_BATCHES.length}`);
      }
      batchNum = next;
      i += 1;
    } else if (arg === '--help' || arg === '-h') {
      return { help: true, apply: false, batchNum: null };
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }
  return { help: false, apply, batchNum };
}

function loadCompiledExportNames() {
  const libIndex = path.resolve(__dirname, '../lib/index.js');
  if (!fs.existsSync(libIndex)) {
    throw new Error('Compiled functions/lib/index.js not found. Run "npm run build" first.');
  }
  const mod = require(libIndex);
  return Object.keys(mod);
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('Usage: node scripts/deployBatches.js [--batch 1..6] [--apply]');
    return 0;
  }

  const exportedNames = loadCompiledExportNames();
  const check = validateBatches(exportedNames);
  if (!check.valid) {
    console.error('[deployBatches] Batch parity validation FAILED:', JSON.stringify(check, null, 2));
    return 1;
  }

  const selected = opts.batchNum
    ? DEPLOY_BATCHES.filter((b) => b.batch === opts.batchNum)
    : DEPLOY_BATCHES;

  const repoRoot = path.resolve(__dirname, '../..');
  console.log(
    `[deployBatches] Validated ${check.totalBatched}/${check.totalExported} functions across 6 disjoint batches (codebase=${CODEBASE}, mode=${opts.apply ? 'APPLY' : 'DRY-RUN'})`
  );

  for (const b of selected) {
    const onlyArg = buildOnlyFilter(b);
    const args = ['deploy', '--project', PROJECT_ID, '--only', onlyArg];
    console.log(`\n[Batch ${b.batch}] ${b.name} (${b.functions.length} functions)`);
    console.log(`  Secrets: ${b.secrets.length ? b.secrets.join(', ') : 'None'}`);
    console.log(`  Command: firebase ${args.join(' ')}`);

    if (opts.apply) {
      execFileSync(process.platform === 'win32' ? 'firebase.cmd' : 'firebase', args, {
        cwd: repoRoot,
        stdio: 'inherit',
        shell: process.platform === 'win32',
      });
    }
  }

  return 0;
}

if (require.main === module) {
  try {
    process.exit(main());
  } catch (err) {
    console.error('[deployBatches] ERROR:', err.message);
    process.exit(1);
  }
}

module.exports = {
  CODEBASE,
  DEPLOY_BATCHES,
  PROJECT_ID,
  buildOnlyFilter,
  parseCliArgs,
  validateBatches,
};
