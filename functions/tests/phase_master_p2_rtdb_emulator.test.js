const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const fs = require('fs');
const path = require('path');

const PROJECT_ID = process.env.GCLOUD_PROJECT || 'demo-mslb-p1-security';
const repoRoot = path.resolve(__dirname, '../..');

const SENDER = { uid: 'st_sender_p2', email: 'sender@org1.test' };
const RECIPIENT = { uid: 'st_recip_p2', email: 'recip@org1.test' };
const OUTSIDER = { uid: 'st_out_p2', email: 'outsider@org1.test' };

let passed = 0;
let failed = 0;
async function check(name, fn) {
  try {
    await fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${name}:`, err && err.message ? err.message : err);
    failed++;
  }
}

(async () => {
  const testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    database: {
      rules: fs.readFileSync(path.join(repoRoot, 'database.rules.json'), 'utf8'),
    },
  });

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.database();
    await db.ref('chat_access/chat_p2').set({
      organization_id: 'org_1',
      participants: { [SENDER.uid]: true, [RECIPIENT.uid]: true },
    });
    await db.ref('messages/chat_p2/m_p2_1').set({
      id: 'm_p2_1',
      chat_id: 'chat_p2',
      sender_id: SENDER.uid,
      text: 'Salam',
      status: 'sent',
      created_at: Date.now(),
    });
  });

  const senderCtx = testEnv.authenticatedContext(SENDER.uid, { email: SENDER.email, email_verified: true });
  const recipCtx = testEnv.authenticatedContext(RECIPIENT.uid, { email: RECIPIENT.email, email_verified: true });
  const outCtx = testEnv.authenticatedContext(OUTSIDER.uid, { email: OUTSIDER.email, email_verified: true });

  console.log('\n--- WS05 RTDB Participant Read Receipts, Reactions & Unsend ---');
  await check('RTDB-01: Recipient participant CAN write own read_by, status=seen, reactions, deleted_for (ALLOW)', async () => {
    await assertSucceeds(recipCtx.database().ref(`messages/chat_p2/m_p2_1/read_by/${RECIPIENT.uid}`).set(true));
    await assertSucceeds(recipCtx.database().ref(`messages/chat_p2/m_p2_1/status`).set('seen'));
    await assertSucceeds(recipCtx.database().ref(`messages/chat_p2/m_p2_1/reactions/${RECIPIENT.uid}`).set('🤲'));
    await assertSucceeds(recipCtx.database().ref(`messages/chat_p2/m_p2_1/deleted_for/${RECIPIENT.uid}`).set(true));
  });

  await check('RTDB-02: Recipient CANNOT overwrite another user reaction/read_by or mutate sender_id (DENY)', async () => {
    await assertFails(recipCtx.database().ref(`messages/chat_p2/m_p2_1/reactions/${SENDER.uid}`).set('❤️'));
    await assertFails(recipCtx.database().ref(`messages/chat_p2/m_p2_1/sender_id`).set(RECIPIENT.uid));
    await assertFails(recipCtx.database().ref(`messages/chat_p2/m_p2_1/text`).set('Tampered'));
  });

  await check('RTDB-03: Outsider CANNOT read or write read_by/reactions on chat_p2 (DENY)', async () => {
    await assertFails(outCtx.database().ref('messages/chat_p2').once('value'));
    await assertFails(outCtx.database().ref(`messages/chat_p2/m_p2_1/read_by/${OUTSIDER.uid}`).set(true));
  });

  await check('RTDB-04: Sender CAN unsend own message (text + deleted_for_everyone + clear media_url) (ALLOW)', async () => {
    await assertSucceeds(senderCtx.database().ref('messages/chat_p2/m_p2_1').update({
      text: '🚫 This message was deleted',
      deleted_for_everyone: true,
      is_deleted: true,
      media_url: null,
      media_name: null,
    }));
  });

  console.log(`\nPHASE 2 RTDB EMULATOR RESULTS: ${passed} PASSED | ${failed} FAILED`);
  await testEnv.cleanup();
  process.exit(failed > 0 ? 1 : 0);
})().catch((err) => {
  console.error('Fatal P2 RTDB suite error:', err);
  process.exit(1);
});
