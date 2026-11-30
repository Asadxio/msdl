const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const fs = require('fs');
const path = require('path');

async function runEmergencyRTDBTests() {
  console.log('================================================================');
  console.log('   EMERGENCY CONTAINMENT: DATABASE.RULES.JSON SECURITY TESTS    ');
  console.log('================================================================\n');

  const rulesPath = path.resolve(__dirname, '../../database.rules.json');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  const testEnv = await initializeTestEnvironment({
    projectId: 'demo-mslb-test',
    database: {
      rules,
      host: '127.0.0.1',
      port: 9000,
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
    const user1Ctx = testEnv.authenticatedContext('user_alice');
    const user2Ctx = testEnv.authenticatedContext('user_bob');
    const anonCtx = testEnv.unauthenticatedContext();

    const db1 = user1Ctx.database();
    const db2 = user2Ctx.database();
    const dbAnon = anonCtx.database();

    console.log('--- 1. Parent Node Reads (Root Scraping Prevention) ---');
    await check('Parent /messages read by authenticated user is DENIED', db1.ref('messages').get(), false);
    await check('Parent /typing read by authenticated user is DENIED', db1.ref('typing').get(), false);
    await check('Parent /conversations read by authenticated user is DENIED', db1.ref('conversations').get(), false);
    await check('Parent /messages read by unauthenticated user is DENIED', dbAnon.ref('messages').get(), false);

    console.log('\n--- 2. Per-Chat Read Access ---');
    await check('Per-chat /messages/chat_123 read by authenticated user is ALLOWED', db1.ref('messages/chat_123').get(), true);
    await check('Per-chat /typing/chat_123 read by authenticated user is ALLOWED', db1.ref('typing/chat_123').get(), true);
    await check('Per-chat /messages/chat_123 read by unauthenticated user is DENIED', dbAnon.ref('messages/chat_123').get(), false);

    console.log('\n--- 3. Message Writes & Anti-Spoofing ---');
    // Normal message create: sender_id matches auth.uid
    const validMessage = {
      sender_id: 'user_alice',
      sender_name: 'Alice',
      text: 'Salam from Alice',
      created_at: Date.now(),
    };
    await check('Normal message send with matching sender_id is ALLOWED', db1.ref('messages/chat_123/msg_001').set(validMessage), true);

    // Spoofed message create: sender_id does NOT match auth.uid
    const spoofedMessage = {
      sender_id: 'user_bob',
      sender_name: 'Bob Impersonator',
      text: 'I am pretending to be Bob',
      created_at: Date.now(),
    };
    await check('Spoofed message send (sender_id != auth.uid) is DENIED', db1.ref('messages/chat_123/msg_spoof').set(spoofedMessage), false);

    // Unauthenticated message send
    await check('Unauthenticated message send is DENIED', dbAnon.ref('messages/chat_123/msg_anon').set(validMessage), false);

    // Tampering with sender_id on existing message update
    await check('Tampering with sender_id on existing message is DENIED', db1.ref('messages/chat_123/msg_001/sender_id').set('user_bob'), false);

    // Another user modifying existing message
    await check('Another user modifying Alice message is DENIED', db2.ref('messages/chat_123/msg_001/text').set('Hacked text'), false);

    console.log('\n--- 4. Typing Indicator Access ---');
    await check('User setting own typing state (/typing/chat_123/user_alice) is ALLOWED', db1.ref('typing/chat_123/user_alice').set(true), true);
    await check('User setting another user typing state is DENIED', db1.ref('typing/chat_123/user_bob').set(true), false);

    console.log('\n--- 5. Presence & Status Access ---');
    await check('User updating own status (/status/user_alice) is ALLOWED', db1.ref('status/user_alice').set({ is_online: true, last_seen: Date.now() }), true);
    await check('User updating another user status (/status/user_bob) is DENIED', db1.ref('status/user_bob').set({ is_online: true }), false);
    await check('Authenticated user reading /status is ALLOWED', db1.ref('status').get(), true);

    console.log('\n--- 6. Conversations Access ---');
    await check('User writing /conversations/chat_123 summary is ALLOWED', db1.ref('conversations/chat_123').set({ last_message: 'Salam', updated_at: Date.now() }), true);
    await check('User reading /conversations is DENIED', db1.ref('conversations').get(), false);

    console.log('\n================================================================');
    console.log(`EMERGENCY RTDB TEST SUMMARY: ${passed} PASSED | ${failed} FAILED`);
    console.log('================================================================\n');

    if (failed > 0) {
      process.exit(1);
    }
  } finally {
    await testEnv.cleanup();
  }
}

runEmergencyRTDBTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
