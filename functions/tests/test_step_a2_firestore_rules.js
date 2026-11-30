const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const fs = require('fs');
const path = require('path');

async function runStepA2FirestoreTests() {
  console.log('================================================================');
  console.log('   STEP A2 MINIMAL PATCH TEST: USERS LIST & CHATS READ LEAKS    ');
  console.log('================================================================\n');

  const rulesPath = path.resolve(__dirname, '../../firestore.rules.step-a2-patch');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  const testEnv = await initializeTestEnvironment({
    projectId: 'demo-mslb-step-a2',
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

    // Setup fixtures with security rules disabled
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();

      // Admin user
      await db.collection('users').doc('admin_user_01').set({
        uid: 'admin_user_01',
        email: 'admin@mslb.edu',
        role: 'admin',
        status: 'approved',
        organization_id: 'mslb-main',
        created_at: new Date(),
      });

      // Teacher user
      await db.collection('users').doc('teacher_user_01').set({
        uid: 'teacher_user_01',
        email: 'teacher@mslb.edu',
        role: 'teacher',
        status: 'approved',
        organization_id: 'mslb-main',
        created_at: new Date(),
      });

      // Student Alice (approved)
      await db.collection('users').doc('student_alice').set({
        uid: 'student_alice',
        email: 'alice@mslb.edu',
        role: 'student',
        status: 'approved',
        organization_id: 'mslb-main',
        email_verified: true,
        created_at: new Date(),
      });

      // Student Bob (approved)
      await db.collection('users').doc('student_bob').set({
        uid: 'student_bob',
        email: 'bob@mslb.edu',
        role: 'student',
        status: 'approved',
        organization_id: 'mslb-main',
        email_verified: true,
        created_at: new Date(),
      });

      // Student Charlie (pending)
      await db.collection('users').doc('student_charlie_pending').set({
        uid: 'student_charlie_pending',
        email: 'charlie@mslb.edu',
        role: 'student',
        status: 'pending',
        organization_id: 'mslb-main',
        email_verified: false,
        created_at: new Date(),
      });

      // Direct Chat: Alice + Teacher
      await db.collection('chats').doc('chat_alice_teacher').set({
        type: 'direct',
        organization_id: 'mslb-main',
        participants: ['student_alice', 'teacher_user_01'],
        created_by: 'student_alice',
        created_at: new Date(),
        updated_at: new Date(),
        last_message: 'Salam teacher',
      });

      // Direct Chat: Bob + Teacher (Alice is NOT a participant)
      await db.collection('chats').doc('chat_bob_teacher').set({
        type: 'direct',
        organization_id: 'mslb-main',
        participants: ['student_bob', 'teacher_user_01'],
        created_by: 'student_bob',
        created_at: new Date(),
        updated_at: new Date(),
        last_message: 'Salam teacher from Bob',
      });

      // Broadcast Chat (Announcements)
      await db.collection('chats').doc('chat_broadcast_announcements').set({
        type: 'broadcast',
        organization_id: 'mslb-main',
        name: 'General Announcements',
        created_by: 'admin_user_01',
        created_at: new Date(),
        updated_at: new Date(),
        last_message: 'Madrasa exam schedule',
      });
    });

    const adminCtx = testEnv.authenticatedContext('admin_user_01', { email: 'admin@mslb.edu', email_verified: true });
    const teacherCtx = testEnv.authenticatedContext('teacher_user_01', { email: 'teacher@mslb.edu', email_verified: true });
    const aliceCtx = testEnv.authenticatedContext('student_alice', { email: 'alice@mslb.edu', email_verified: true });
    const bobCtx = testEnv.authenticatedContext('student_bob', { email: 'bob@mslb.edu', email_verified: true });
    const charlieCtx = testEnv.authenticatedContext('student_charlie_pending', { email: 'charlie@mslb.edu', email_verified: false });
    const anonCtx = testEnv.unauthenticatedContext();

    const dbAdmin = adminCtx.firestore();
    const dbTeacher = teacherCtx.firestore();
    const dbAlice = aliceCtx.firestore();
    const dbBob = bobCtx.firestore();
    const dbCharlie = charlieCtx.firestore();
    const dbAnon = anonCtx.firestore();

    console.log('--- 1. Users List Queries (Scraping Leak Prevention) ---');
    await check('Pending student listing users with limit(1) is DENIED', dbCharlie.collection('users').limit(1).get(), false);
    await check('Pending student listing users with limit(2) is DENIED', dbCharlie.collection('users').limit(2).get(), false);
    await check('Approved student Alice listing users with limit(1) is DENIED', dbAlice.collection('users').limit(1).get(), false);
    await check('Approved student Alice listing users with limit(2) is DENIED', dbAlice.collection('users').limit(2).get(), false);
    await check('Anonymous user listing users is DENIED', dbAnon.collection('users').limit(1).get(), false);
    await check('Admin user listing users with organization_id filter is ALLOWED', dbAdmin.collection('users').where('organization_id', '==', 'mslb-main').limit(10).get(), true);
    await check('Student reading own user document (get) is ALLOWED', dbAlice.collection('users').doc('student_alice').get(), true);
    await check('Student reading another user document (get) is DENIED', dbAlice.collection('users').doc('student_bob').get(), false);

    console.log('\n--- 2. Chats Read Access & Participant Isolation ---');
    await check('Student Alice reading own direct chat with teacher is ALLOWED', dbAlice.collection('chats').doc('chat_alice_teacher').get(), true);
    await check('Student Alice reading Bob direct chat (non-participant) is DENIED', dbAlice.collection('chats').doc('chat_bob_teacher').get(), false);
    await check('Student Bob reading own direct chat is ALLOWED', dbBob.collection('chats').doc('chat_bob_teacher').get(), true);
    await check('Student Bob reading Alice direct chat (non-participant) is DENIED', dbBob.collection('chats').doc('chat_alice_teacher').get(), false);
    await check('Approved student Alice reading broadcast chat is ALLOWED', dbAlice.collection('chats').doc('chat_broadcast_announcements').get(), true);
    await check('Pending student reading broadcast chat is DENIED', dbCharlie.collection('chats').doc('chat_broadcast_announcements').get(), false);
    await check('Anonymous user reading broadcast chat is DENIED', dbAnon.collection('chats').doc('chat_broadcast_announcements').get(), false);
    await check('Admin reading any chat (for moderation) is ALLOWED', dbAdmin.collection('chats').doc('chat_alice_teacher').get(), true);
    await check('Student Alice reading non-existent chat (resource == null check) is ALLOWED', dbAlice.collection('chats').doc('chat_non_existent_check').get(), true);

    console.log('\n--- 3. Real App Chat Collection Queries ---');
    // Query 1: Participants array-contains query from chats.tsx / _layout.tsx
    const aliceChatsQuery = dbAlice.collection('chats').where('participants', 'array-contains', 'student_alice');
    await check('Alice querying chats where participants contains student_alice is ALLOWED', aliceChatsQuery.get(), true);

    const bobChatsQuery = dbBob.collection('chats').where('participants', 'array-contains', 'student_bob');
    await check('Bob querying chats where participants contains student_bob is ALLOWED', bobChatsQuery.get(), true);

    // Query 2: Broadcast chats query from chats.tsx
    const broadcastQuery = dbAlice.collection('chats').where('type', '==', 'broadcast');
    await check('Alice querying chats where type == broadcast is ALLOWED', broadcastQuery.get(), true);

    // Query 3: Student trying to query all chats unfiltered (snooping)
    const allChatsQuery = dbAlice.collection('chats');
    await check('Alice querying all chats unfiltered is DENIED', allChatsQuery.get(), false);

    console.log('\n================================================================');
    console.log(`STEP A2 FIRESTORE TEST SUMMARY: ${passed} PASSED | ${failed} FAILED`);
    console.log('================================================================\n');

    if (failed > 0) {
      process.exit(1);
    }
  } finally {
    await testEnv.cleanup();
  }
}

runStepA2FirestoreTests().catch((err) => {
  console.error('Fatal Step A2 test error:', err);
  process.exit(1);
});
