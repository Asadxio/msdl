/**
 * SUFFAH Phase 2 — Organization Memberships Audit & Canonicalization Script
 *
 * Audits `organization_memberships` for legacy colon-delimited IDs (`{orgId}:{uid}`)
 * vs canonical underscore-delimited IDs (`{orgId}_{uid}`), reports duplicates and
 * conflicts (e.g., suspended legacy vs active canonical), and safely copies missing
 * canonical records.
 *
 * DRY-RUN BY DEFAULT: pass `--apply` to create canonical records; legacy deletion
 * is NEVER performed unless `--prune-legacy` is also explicitly supplied after review.
 */
'use strict';

const { initializeApp, getApps, getApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

async function auditAndNormalizeMemberships(db, options = {}) {
  const apply = Boolean(options.apply);
  const pruneLegacy = Boolean(options.pruneLegacy);

  const report = {
    totalScanned: 0,
    alreadyCanonical: 0,
    legacyColonFound: 0,
    migratedToCanonical: 0,
    conflictsDetected: [],
    malformedIds: [],
    legacyPruned: 0,
    errors: [],
  };

  const snap = await db.collection('organization_memberships').get();
  report.totalScanned = snap.size;

  const docsById = new Map();
  for (const docSnap of snap.docs) {
    docsById.set(docSnap.id, docSnap);
  }

  for (const docSnap of snap.docs) {
    const id = docSnap.id;
    const data = docSnap.data() || {};
    const orgId = typeof data.organization_id === 'string' ? data.organization_id.trim() : '';
    const userId = typeof data.user_id === 'string' ? data.user_id.trim() : '';

    if (!orgId || !userId) {
      report.malformedIds.push({ id, reason: 'Missing organization_id or user_id field' });
      continue;
    }

    const canonicalId = `${orgId}_${userId}`;
    const legacyId = `${orgId}:${userId}`;

    if (id === canonicalId) {
      report.alreadyCanonical += 1;
      continue;
    }

    if (id !== legacyId) {
      report.malformedIds.push({ id, expectedCanonical: canonicalId, reason: 'Non-standard membership doc ID' });
      continue;
    }

    report.legacyColonFound += 1;
    const canonicalSnap = docsById.get(canonicalId);

    if (canonicalSnap) {
      const cData = canonicalSnap.data() || {};
      if (cData.status !== data.status || cData.role !== data.role) {
        report.conflictsDetected.push({
          legacyId,
          canonicalId,
          legacy: { role: data.role, status: data.status },
          canonical: { role: cData.role, status: cData.status },
        });
        // Skip destructive changes on conflicting records; require manual review
        continue;
      }
      if (apply && pruneLegacy) {
        await docSnap.ref.delete().catch((e) => report.errors.push({ id, error: e.message }));
        report.legacyPruned += 1;
      }
      continue;
    }

    report.migratedToCanonical += 1;
    if (apply) {
      try {
        await db.collection('organization_memberships').doc(canonicalId).set(
          {
            ...data,
            id: canonicalId,
            migrated_from_id: legacyId,
            updated_at: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        if (pruneLegacy) {
          await docSnap.ref.delete();
          report.legacyPruned += 1;
        }
      } catch (err) {
        report.errors.push({ id: canonicalId, error: err.message || String(err) });
      }
    }
  }

  return report;
}

if (require.main === module) {
  (async () => {
    if (!getApps().length) {
      initializeApp();
    }
    const db = getFirestore(getApp());
    const apply = process.argv.includes('--apply');
    const pruneLegacy = process.argv.includes('--prune-legacy');

    const report = await auditAndNormalizeMemberships(db, { apply, pruneLegacy });
    console.log('====================================================');
    console.log(`Organization Memberships Audit (${apply ? 'APPLY' : 'DRY-RUN'})`);
    console.log('====================================================');
    console.log(`Scanned:              ${report.totalScanned}`);
    console.log(`Already Canonical:    ${report.alreadyCanonical}`);
    console.log(`Legacy Colon Records: ${report.legacyColonFound}`);
    console.log(`To Normalize:         ${report.migratedToCanonical}`);
    console.log(`Conflicts Detected:   ${report.conflictsDetected.length}`);
    console.log(`Malformed IDs:        ${report.malformedIds.length}`);
    console.log(`Legacy Pruned:        ${report.legacyPruned}`);
    console.log(`Errors:               ${report.errors.length}`);
    if (report.conflictsDetected.length > 0) {
      console.log('Conflicts requiring owner review:', JSON.stringify(report.conflictsDetected, null, 2));
    }
    process.exit(report.errors.length > 0 ? 1 : 0);
  })();
}

module.exports = {
  auditAndNormalizeMemberships,
};
