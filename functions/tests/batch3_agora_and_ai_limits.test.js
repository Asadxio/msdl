/**
 * Batch 3 Verification Suite: Agora Server Token Generation & AI Daily Org Limits
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('================================================================');
console.log(' BATCH 3: AGORA TOKEN 007 & AI RATE LIMIT VERIFICATION');
console.log('================================================================');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log('  [PASS] ' + name);
    passed++;
  } catch (err) {
    console.error('  [FAIL] ' + name + ': ' + (err.stack || err.message));
    failed++;
  }
}

(async () => {
  const { buildAgoraAccessToken007 } = require('../lib/live/generateAgoraToken.js');
  const { enforceOrgAiDailyLimit } = require('../lib/ai/aiGateway.js');

  await test('AGORA-01: buildAgoraAccessToken007 generates valid 007 token', () => {
    const token = buildAgoraAccessToken007({
      appId: '1234567890abcdef1234567890abcdef',
      appCertificate: 'abcdef1234567890abcdef1234567890',
      channelName: 'org_jamia_live_101',
      uid: 42,
      expireSeconds: 3600,
      canPublishAudio: true,
    });
    assert.strictEqual(typeof token, 'string');
    assert.ok(token.startsWith('007'), 'Token must start with 007 prefix');
    assert.ok(token.length > 40, 'Token payload should be non-trivial');
  });

  await test('AGORA-02: distinct org channels produce distinct tokens', () => {
    const base = {
      appId: '1234567890abcdef1234567890abcdef',
      appCertificate: 'abcdef1234567890abcdef1234567890',
      uid: 7,
      expireSeconds: 3600,
      canPublishAudio: false,
    };
    const tokA = buildAgoraAccessToken007({ ...base, channelName: 'org_alpha_cls1' });
    const tokB = buildAgoraAccessToken007({ ...base, channelName: 'org_beta_cls1' });
    assert.notStrictEqual(tokA, tokB);
  });

  await test('AI-LIMIT-01: enforceOrgAiDailyLimit is exported as a function', () => {
    assert.strictEqual(typeof enforceOrgAiDailyLimit, 'function');
  });

  await test('AI-LIMIT-02: generateAIQuiz and generateAIFlashcards enforce org checks and limits', () => {
    const quizSrc = fs.readFileSync(path.join(__dirname, '../src/ai/generateAIQuiz.ts'), 'utf8');
    const fcSrc = fs.readFileSync(path.join(__dirname, '../src/ai/generateAIFlashcards.ts'), 'utf8');
    for (const src of [quizSrc, fcSrc]) {
      assert.ok(src.includes('assertOrgOperational'), 'Must call assertOrgOperational');
      assert.ok(src.includes('assertTenantMember'), 'Must call assertTenantMember');
      assert.ok(src.includes('enforceOrgAiDailyLimit'), 'Must call enforceOrgAiDailyLimit');
    }
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
})();
