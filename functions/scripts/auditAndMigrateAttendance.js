/**
 * SUFFAH Phase 2.1 — Legacy Attendance Audit & Non-Destructive Migration Script
 *
 * Inspects Firestore `attendance` records (especially legacy `mslb-main` records) for:
 * - Missing `organization_id`
 * - Missing `course_id`
 * - Invalid `organization_id` or `course_id` references (or cross-org course mismatches)
 * - Unmappable records where ownership cannot be deterministically proven
 *
 * Guarantees:
 * - DRY-RUN BY DEFAULT (`apply: false`). Pass `--apply` only after reviewing dry-run output.
 * - NEVER guesses organization_id or course_id when signals are missing or conflicting.
 * - NEVER overwrites valid existing `organization_id` or `course_id` values.
 * - Strictly idempotent: re-running `--apply` performs zero duplicate mutations.
 * - Redacts PII in examples (IDs, refs, counts, and status only).
 */
'use strict';

const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const MAX_EXAMPLES = 20;

function trimStr(val) {
  return typeof val === 'string' ? val.trim() : '';
}

function pushExample(arr, entry) {
  if (arr.length < MAX_EXAMPLES) {
    arr.push(entry);
  }
}

async function loadReferenceMaps(db) {
  const [orgsSnap, coursesSnap, usersSnap, liveClassesSnap, enrollmentsSnap] = await Promise.all([
    db.collection('organizations').get(),
    db.collection('courses').get(),
    db.collection('users').get(),
    db.collection('live_classes').get(),
    db.collection('enrollments').get(),
  ]);

  const orgIds = new Set(['mslb-main']);
  for (const d of orgsSnap.docs) {
    orgIds.add(d.id);
  }

  const coursesMap = new Map();
  for (const d of coursesSnap.docs) {
    const data = d.data() || {};
    coursesMap.set(d.id, {
      id: d.id,
      explicitOrg: trimStr(data.organization_id),
    });
  }

  const usersMap = new Map();
  for (const d of usersSnap.docs) {
    const data = d.data() || {};
    usersMap.set(d.id, {
      id: d.id,
      explicitOrg: trimStr(data.organization_id),
    });
  }

  const liveClassesMap = new Map();
  for (const d of liveClassesSnap.docs) {
    const data = d.data() || {};
    liveClassesMap.set(d.id, {
      id: d.id,
      explicitOrg: trimStr(data.organization_id),
      courseId: trimStr(data.course_id),
    });
  }

  const enrollmentOrgByPair = new Map();
  for (const d of enrollmentsSnap.docs) {
    const data = d.data() || {};
    const uid = trimStr(data.user_id);
    const cid = trimStr(data.course_id);
    const org = trimStr(data.organization_id);
    if (uid && cid && org) {
      enrollmentOrgByPair.set(`${uid}:${cid}`, org);
    }
  }

  return { orgIds, coursesMap, usersMap, liveClassesMap, enrollmentOrgByPair };
}

async function auditAndMigrateAttendance(db, options = {}) {
  const apply = Boolean(options.apply);
  const refs = await loadReferenceMaps(db);

  const report = {
    mode: apply ? 'apply' : 'dry-run',
    totalScanned: 0,
    alreadyValid: 0,
    missingOrganizationId: 0,
    missingCourseId: 0,
    invalidOrganizationRefs: 0,
    invalidCourseRefs: 0,
    crossOrgCourseMismatches: 0,
    safelyMigratedCount: 0,
    wouldMigrateCount: 0,
    unmappableCount: 0,
    examples: {
      missingOrganizationId: [],
      missingCourseId: [],
      invalidOrganizationRefs: [],
      invalidCourseRefs: [],
      crossOrgCourseMismatches: [],
      plannedMigrations: [],
      unmappable: [],
    },
    errors: [],
  };

  const attSnap = await db.collection('attendance').get();
  report.totalScanned = attSnap.size;

  const pendingWrites = [];

  for (const docSnap of attSnap.docs) {
    const data = docSnap.data() || {};
    const docId = docSnap.id;
    const rawOrg = trimStr(data.organization_id);
    const rawCourse = trimStr(data.course_id);
    const uid = trimStr(data.user_id);
    const liveClassId = trimStr(data.live_class_id);
    const date = trimStr(data.date);

    let hasInvalidOrg = false;
    let hasInvalidCourse = false;
    let hasCrossOrgMismatch = false;

    if (!rawOrg) {
      report.missingOrganizationId += 1;
      pushExample(report.examples.missingOrganizationId, {
        id: docId,
        course_id: rawCourse || null,
        live_class_id: liveClassId || null,
        date: date || null,
      });
    } else if (!refs.orgIds.has(rawOrg)) {
      hasInvalidOrg = true;
      report.invalidOrganizationRefs += 1;
      pushExample(report.examples.invalidOrganizationRefs, {
        id: docId,
        organization_id: rawOrg,
        course_id: rawCourse || null,
      });
    }

    if (!rawCourse) {
      report.missingCourseId += 1;
      pushExample(report.examples.missingCourseId, {
        id: docId,
        organization_id: rawOrg || null,
        live_class_id: liveClassId || null,
        date: date || null,
      });
    } else if (!refs.coursesMap.has(rawCourse)) {
      hasInvalidCourse = true;
      report.invalidCourseRefs += 1;
      pushExample(report.examples.invalidCourseRefs, {
        id: docId,
        organization_id: rawOrg || null,
        course_id: rawCourse,
      });
    }

    const existingCourse = rawCourse ? refs.coursesMap.get(rawCourse) : null;
    if (rawOrg && existingCourse && existingCourse.explicitOrg && existingCourse.explicitOrg !== rawOrg) {
      hasCrossOrgMismatch = true;
      report.crossOrgCourseMismatches += 1;
      pushExample(report.examples.crossOrgCourseMismatches, {
        id: docId,
        attendance_org: rawOrg,
        course_id: rawCourse,
        course_org: existingCourse.explicitOrg,
      });
    }

    if (rawOrg && rawCourse && !hasInvalidOrg && !hasInvalidCourse && !hasCrossOrgMismatch) {
      report.alreadyValid += 1;
      continue;
    }

    // Attempt deterministic, non-guessing derivation ONLY for missing fields.
    // Never overwrite valid existing rawOrg or rawCourse, and abort mapping on conflicts.
    const patch = {};
    const unmappableReasons = [];

    if (hasInvalidOrg) unmappableReasons.push(`invalid organization_id '${rawOrg}'`);
    if (hasInvalidCourse) unmappableReasons.push(`invalid course_id '${rawCourse}'`);
    if (hasCrossOrgMismatch) unmappableReasons.push('attendance org conflicts with course org');

    let derivedCourseId = rawCourse;
    if (!rawCourse && !hasInvalidOrg) {
      const liveClass = liveClassId ? refs.liveClassesMap.get(liveClassId) : null;
      if (liveClass && liveClass.courseId && refs.coursesMap.has(liveClass.courseId)) {
        const lcCourse = refs.coursesMap.get(liveClass.courseId);
        const courseOrgOk =
          !rawOrg || !lcCourse.explicitOrg || lcCourse.explicitOrg === rawOrg;
        if (courseOrgOk) {
          derivedCourseId = liveClass.courseId;
          patch.course_id = derivedCourseId;
        } else {
          unmappableReasons.push('live_class course org conflicts with attendance org');
        }
      } else {
        unmappableReasons.push('missing course_id with no valid live_class_id course mapping');
      }
    }

    if (!rawOrg && !hasInvalidCourse && !hasCrossOrgMismatch) {
      const candidateOrgs = new Set();
      const targetCourseForOrg = derivedCourseId ? refs.coursesMap.get(derivedCourseId) : null;
      if (targetCourseForOrg && targetCourseForOrg.explicitOrg) {
        candidateOrgs.add(targetCourseForOrg.explicitOrg);
      }
      if (uid && derivedCourseId) {
        const enrOrg = refs.enrollmentOrgByPair.get(`${uid}:${derivedCourseId}`);
        if (enrOrg) candidateOrgs.add(enrOrg);
      }
      if (liveClassId) {
        const lc = refs.liveClassesMap.get(liveClassId);
        if (lc && lc.explicitOrg) candidateOrgs.add(lc.explicitOrg);
      }
      if (uid) {
        const usr = refs.usersMap.get(uid);
        if (usr && usr.explicitOrg) candidateOrgs.add(usr.explicitOrg);
      }

      if (candidateOrgs.size === 1) {
        const onlyOrg = Array.from(candidateOrgs)[0];
        if (refs.orgIds.has(onlyOrg)) {
          patch.organization_id = onlyOrg;
        } else {
          unmappableReasons.push(`derived organization_id '${onlyOrg}' is not a valid org`);
        }
      } else if (candidateOrgs.size > 1) {
        unmappableReasons.push(
          `conflicting organization signals (${Array.from(candidateOrgs).join(', ')})`
        );
      } else {
        unmappableReasons.push('missing organization_id with zero authoritative org signals');
      }
    }

    // Only apply automatic patch if BOTH resulting org & course are valid and no unmappable errors remain
    const resultingOrg = patch.organization_id || rawOrg;
    const resultingCourse = patch.course_id || rawCourse;
    const patchKeys = Object.keys(patch);

    if (
      patchKeys.length > 0 &&
      unmappableReasons.length === 0 &&
      resultingOrg &&
      refs.orgIds.has(resultingOrg) &&
      resultingCourse &&
      refs.coursesMap.has(resultingCourse)
    ) {
      report.wouldMigrateCount += 1;
      pushExample(report.examples.plannedMigrations, {
        id: docId,
        patch,
      });
      if (apply) {
        pendingWrites.push({
          ref: docSnap.ref,
          id: docId,
          payload: {
            ...patch,
            migrated_from_legacy_attendance: true,
            migrated_at: FieldValue.serverTimestamp(),
          },
        });
      }
    } else {
      report.unmappableCount += 1;
      pushExample(report.examples.unmappable, {
        id: docId,
        organization_id: rawOrg || null,
        course_id: rawCourse || null,
        reasons: unmappableReasons.length ? unmappableReasons : ['insufficient deterministic mapping'],
      });
    }
  }

  if (apply && pendingWrites.length > 0) {
    const CHUNK = 400;
    for (let i = 0; i < pendingWrites.length; i += CHUNK) {
      const slice = pendingWrites.slice(i, i + CHUNK);
      const batch = db.batch();
      for (const item of slice) {
        batch.update(item.ref, item.payload);
      }
      try {
        await batch.commit();
        report.safelyMigratedCount += slice.length;
      } catch (err) {
        report.errors.push({ batchStart: i, error: err?.message || String(err) });
      }
    }
  }

  return report;
}

if (require.main === module) {
  const args = new Set(process.argv.slice(2));
  const apply = args.has('--apply');
  if (!getApps().length) {
    initializeApp();
  }
  const db = getFirestore();
  auditAndMigrateAttendance(db, { apply })
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
      process.exit(report.errors.length > 0 ? 1 : 0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}

module.exports = {
  auditAndMigrateAttendance,
};
