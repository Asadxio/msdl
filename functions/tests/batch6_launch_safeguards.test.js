/**
 * Batch 6 Pre-Marketing Safeguards Verification Suite:
 * 1. AI Primary Model pin ('gemini-2.5-flash')
 * 2. Starter Islamic Quiz Pack structure & category alignment with frontend QUIZ_CATEGORIES
 * 3. Per-User Organization Creation Spam Guard (max 2 active orgs for non-super_admin)
 * 4. Pending Student Signup Admin Alert trigger routing & isolation guards
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('================================================================');
console.log(' BATCH 6: PRE-MARKETING BACKEND SAFEGUARDS VERIFICATION');
console.log('================================================================');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('  [PASS] ' + name);
    passed++;
  } catch (err) {
    console.error('  [FAIL] ' + name + ': ' + (err.stack || err.message));
    failed++;
  }
}

test('AI-MODEL-01: ALLOWED_MODEL is set to gemini-2.5-flash', () => {
  const aiGateway = require('../lib/ai/aiGateway.js');
  assert.strictEqual(aiGateway.ALLOWED_MODEL, 'gemini-2.5-flash');
});

test('STARTER-QUIZ-01: Starter quiz pack has 15 valid questions matching frontend QUIZ_CATEGORIES', () => {
  const { STARTER_ISLAMIC_QUIZZES } = require('../lib/organizations/starterQuizzes.js');
  const quizCatSrc = fs.readFileSync(path.join(__dirname, '../../frontend/constants/quizCategories.ts'), 'utf8');
  assert.ok(Array.isArray(STARTER_ISLAMIC_QUIZZES));
  assert.strictEqual(STARTER_ISLAMIC_QUIZZES.length, 15);

  const seenQuestions = new Set();
  for (const q of STARTER_ISLAMIC_QUIZZES) {
    assert.ok(typeof q.category === 'string' && q.category.length > 0, 'category required');
    assert.ok(
      quizCatSrc.includes(`"${q.category}"`),
      `Category "${q.category}" must match frontend QUIZ_CATEGORIES exactly`
    );
    assert.ok(typeof q.question === 'string' && q.question.length > 10, 'question text required');
    assert.ok(!seenQuestions.has(q.question), `Duplicate question: ${q.question}`);
    seenQuestions.add(q.question);
    assert.ok(Array.isArray(q.options) && q.options.length === 4, '4 options required');
    assert.ok(q.options.includes(q.correct_answer), `correct_answer must appear in options for: ${q.question}`);
    assert.ok(typeof q.explanation === 'string' && q.explanation.length > 10, 'explanation required');
  }
});

test('ORG-GUARD-01: createOrganization enforces per-user workspace cap and seeds starter quizzes', () => {
  const orgSvcSrc = fs.readFileSync(path.join(__dirname, '../src/organizations/organizationService.ts'), 'utf8');
  assert.ok(orgSvcSrc.includes('activeOwnedCount >= 2'), 'Must cap non-super_admin orgs at 2');
  assert.ok(orgSvcSrc.includes('resourceExhaustedError'), 'Must throw resourceExhaustedError on cap');
  assert.ok(orgSvcSrc.includes('STARTER_ISLAMIC_QUIZZES'), 'Must seed STARTER_ISLAMIC_QUIZZES');
  assert.ok(orgSvcSrc.includes('starter_quizzes_count'), 'Must return starter_quizzes_count');
});

test('SIGNUP-TRIGGER-01: onPendingStudentSignupNotifyAdminsTrigger uses shared notifyOrgAdmins and isolates super_admin pings to mslb-main', () => {
  const trigSrc = fs.readFileSync(path.join(__dirname, '../src/notifications/notificationTriggers.ts'), 'utf8');
  assert.ok(trigSrc.includes('export const onPendingStudentSignupNotifyAdminsTrigger'), 'Trigger must be exported');
  assert.ok(trigSrc.includes('includeSuperAdmins: orgId === "mslb-main"'), 'Super admins must only be included for mslb-main pending student signups');
  assert.ok(trigSrc.includes('route: "/admin/users"'), 'Notification must deep-link to /admin/users');
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
