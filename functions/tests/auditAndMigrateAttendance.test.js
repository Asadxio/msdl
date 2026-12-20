/**
 * Real Firebase Firestore Emulator Test Suite for `auditAndMigrateAttendance.js`:
 * Tests:
 * 1. Dry-run accurately counts and reports missing organization_id, missing course_id,
 *    invalid org/course refs, cross-org mismatches, and unmappable records without mutating docs.
 * 2. Never guesses when org signals conflict (e.g. course=org_b vs user=mslb-main) or are absent.
 * 3. Never overwrites existing valid organization_id / course_id fields.
 * 4. Apply mode deterministically migrates mslb-main legacy records (and live_class_id->course_id)
 *    and is strictly idempotent on re-run.
 */
'use strict';

const assert = require('assert');

process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';

const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

if (!getApps().length) {
  initializeApp({ projectId: 'madrasa-app-50d6c' });
}

const db = getFirestore();
const { auditAndMigrateAttendance } = require('../scripts/auditAndMigrateAttendance');

async function clearCollection(colName) {
  const snap = await db.collection(colName).get();
  if (snap.empty) return;
  const batch = db.batch();
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
}

async function run() {
  console.log('\n--- Legacy Attendance Migration Emulator Tests ---');

  await Promise.all([
    clearCollection('attendance'),
    clearCollection('organizations'),
    clearCollection('courses'),
    clearCollection('users'),
    clearCollection('live_classes'),
    clearCollection('enrollments'),
  ]);

  // Seed authoritative reference collections
  await db.collection('organizations').doc('org_b').set({ id: 'org_b', name: 'Org B', status: 'active' });
  await db.collection('courses').doc('c_mslb_1').set({ id: 'c_mslb_1', name: 'MSLB Course 1', organization_id: 'mslb-main' });
  await db.collection('courses').doc('c_org_b_1').set({ id: 'c_org_b_1', name: 'Org B Course', organization_id: 'org_b' });

  await db.collection('users').doc('stu_mslb').set({ name: 'MSLB Student', role: 'student', organization_id: 'mslb-main', status: 'approved' });
  await db.collection('users').doc('stu_unstamped').set({ name: 'Unstamped Student', role: 'student', status: 'approved' });

  await db.collection('live_classes').doc('lc_mslb_1').set({
    id: 'lc_mslb_1',
    course_id: 'c_mslb_1',
    organization_id: 'mslb-main',
  });
  await db.collection('enrollments').doc('stu_mslb:c_mslb_1').set({
    user_id: 'stu_mslb',
    course_id: 'c_mslb_1',
    organization_id: 'mslb-main',
    status: 'active',
  });

  // Seed 7 attendance test scenarios
  await Promise.all([
    // A: Already valid mslb-main record -> must stay untouched
    db.collection('attendance').doc('att_valid').set({
      user_id: 'stu_mslb',
      organization_id: 'mslb-main',
      course_id: 'c_mslb_1',
      date: '2026-12-01',
      status: 'present',
    }),
    // B: Missing organization_id, mappable deterministically via course + enrollment + user = mslb-main
    db.collection('attendance').doc('att_missing_org_safe').set({
      user_id: 'stu_mslb',
      course_id: 'c_mslb_1',
      date: '2026-12-02',
      status: 'present',
    }),
    // C: Missing organization_id AND missing course_id, mappable via valid live_class_id -> lc_mslb_1
    db.collection('attendance').doc('att_missing_both_via_lc').set({
      user_id: 'stu_mslb',
      live_class_id: 'lc_mslb_1',
      date: '2026-12-03',
      status: 'present',
    }),
    // D: Missing course_id WITHOUT live_class_id -> unmappable (never guess course_id!)
    db.collection('attendance').doc('att_missing_course_unmappable').set({
      user_id: 'stu_mslb',
      organization_id: 'mslb-main',
      date: '2026-12-04',
      status: 'present',
    }),
    // E: Missing organization_id WITH conflicting signals (course=org_b vs user=mslb-main) -> unmappable
    db.collection('attendance').doc('att_conflict_unmappable').set({
      user_id: 'stu_mslb',
      course_id: 'c_org_b_1',
      date: '2026-12-05',
      status: 'absent',
    }),
    // F: Invalid organization_id reference -> flagged invalid, never overwritten
    db.collection('attendance').doc('att_invalid_org').set({
      user_id: 'stu_mslb',
      organization_id: 'nonexistent_org',
      course_id: 'c_mslb_1',
      date: '2026-12-06',
      status: 'present',
    }),
    // G: Invalid course_id reference + no org -> flagged invalid, unmappable
    db.collection('attendance').doc('att_invalid_course').set({
      user_id: 'stu_unstamped',
      course_id: 'deleted_or_typo_course',
      date: '2026-12-07',
      status: 'present',
    }),
  ]);

  // Step 1: Dry-run (default)
  const dryReport = await auditAndMigrateAttendance(db, { apply: false });
  assert.strictEqual(dryReport.mode, 'dry-run');
  assert.strictEqual(dryReport.totalScanned, 7);
  assert.strictEqual(dryReport.alreadyValid, 1);
  assert.strictEqual(dryReport.missingOrganizationId, 4); // B, C, E, G
  assert.strictEqual(dryReport.missingCourseId, 2); // C, D
  assert.strictEqual(dryReport.invalidOrganizationRefs, 1); // F
  assert.strictEqual(dryReport.invalidCourseRefs, 1); // G
  assert.strictEqual(dryReport.wouldMigrateCount, 2); // B, C
  assert.strictEqual(dryReport.safelyMigratedCount, 0);
  assert.strictEqual(dryReport.unmappableCount, 4); // D, E, F, G

  // Verify dry-run mutated NOTHING in Firestore
  const dryCheckB = (await db.collection('attendance').doc('att_missing_org_safe').get()).data();
  assert.strictEqual(dryCheckB.organization_id, undefined, 'Dry-run must not write organization_id');
  console.log('  [PASS] MIG-01: Dry-run reported exact counts & examples with zero mutations');

  // Step 2: Apply mode
  const applyReport = await auditAndMigrateAttendance(db, { apply: true });
  assert.strictEqual(applyReport.mode, 'apply');
  assert.strictEqual(applyReport.wouldMigrateCount, 2);
  assert.strictEqual(applyReport.safelyMigratedCount, 2);
  assert.strictEqual(applyReport.unmappableCount, 4);
  assert.strictEqual(applyReport.errors.length, 0);

  const bAfter = (await db.collection('attendance').doc('att_missing_org_safe').get()).data();
  const cAfter = (await db.collection('attendance').doc('att_missing_both_via_lc').get()).data();
  const validAfter = (await db.collection('attendance').doc('att_valid').get()).data();
  const conflictAfter = (await db.collection('attendance').doc('att_conflict_unmappable').get()).data();
  const invalidOrgAfter = (await db.collection('attendance').doc('att_invalid_org').get()).data();

  assert.strictEqual(bAfter.organization_id, 'mslb-main');
  assert.strictEqual(cAfter.organization_id, 'mslb-main');
  assert.strictEqual(cAfter.course_id, 'c_mslb_1');
  assert.strictEqual(validAfter.migrated_from_legacy_attendance, undefined, 'Valid doc must remain untouched');
  assert.strictEqual(conflictAfter.organization_id, undefined, 'Conflicting signals must NOT be guessed');
  assert.strictEqual(invalidOrgAfter.organization_id, 'nonexistent_org', 'Invalid existing org must NOT be blindly overwritten');
  console.log('  [PASS] MIG-02: Apply mode migrated deterministic MSLB records without guessing or overwriting');

  // Step 3: Idempotent second apply run
  const secondApplyReport = await auditAndMigrateAttendance(db, { apply: true });
  assert.strictEqual(secondApplyReport.alreadyValid, 3); // A, B, C now valid
  assert.strictEqual(secondApplyReport.wouldMigrateCount, 0);
  assert.strictEqual(secondApplyReport.safelyMigratedCount, 0);
  assert.strictEqual(secondApplyReport.unmappableCount, 4);
  console.log('  [PASS] MIG-03: Re-running apply mode is 100% idempotent (0 duplicate writes)');

  console.log('\nALL 3 LEGACY ATTENDANCE MIGRATION EMULATOR TESTS PASSED (3/3)!\n');
}

run().catch((err) => {
  console.error('\n[FAIL]', err);
  process.exit(1);
});
