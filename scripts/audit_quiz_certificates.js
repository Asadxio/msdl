/**
 * Stream 2 Read-Only Audit Script:
 * Lists quiz certificates in Firestore that have NO matching passing `quiz_results` document.
 *
 * STRICTLY READ-ONLY: Never writes, updates, or deletes any document.
 * Requires Application Default Credentials / GOOGLE_APPLICATION_CREDENTIALS or FIRESTORE_EMULATOR_HOST.
 *
 * Usage:
 *   node scripts/audit_quiz_certificates.js
 */
const path = require('path');
const fs = require('fs');

let admin;
try {
  admin = require(path.resolve(__dirname, '../functions/node_modules/firebase-admin'));
} catch {
  admin = require('firebase-admin');
}

function normalizeCategory(value) {
  return String(value || '')
    .replace(/^Quiz:\s*/i, '')
    .trim()
    .toLowerCase();
}

function findUnmatchedQuizCertificates(certDocs, quizResultDocs) {
  const passingResultsByUser = new Map();

  for (const resDoc of quizResultDocs) {
    const uid = String(resDoc.user_id || resDoc.uid || '').trim();
    if (!uid) continue;
    const pct = Number(resDoc.percentage ?? 0);
    const isPassing = resDoc.passed === true || pct >= 60;
    if (!isPassing) continue;

    if (!passingResultsByUser.has(uid)) {
      passingResultsByUser.set(uid, []);
    }
    passingResultsByUser.get(uid).push({
      id: resDoc.id,
      category: normalizeCategory(resDoc.category),
      percentage: pct,
      organization_id: String(resDoc.organization_id || 'mslb-main'),
    });
  }

  const unmatched = [];
  for (const cert of certDocs) {
    const type = String(cert.type || '');
    const courseName = String(cert.course_name || '');
    const isQuizCert = type === 'quiz_assessment' || /^Quiz:/i.test(courseName);
    if (!isQuizCert) continue;

    const uid = String(cert.user_id || cert.uid || '').trim();
    const certCategory = normalizeCategory(cert.quiz_category || courseName);
    const certOrg = String(cert.organization_id || 'mslb-main');
    const userResults = passingResultsByUser.get(uid) || [];

    const hasMatch = userResults.some(
      (r) =>
        (!certCategory || r.category === certCategory) &&
        r.organization_id === certOrg
    );

    if (!hasMatch) {
      unmatched.push({
        certificateDocId: cert.id,
        certificate_id: cert.certificate_id || cert.certificateId || cert.id,
        user_id: uid || null,
        quiz_category: cert.quiz_category || courseName || null,
        percentage: cert.percentage ?? null,
        organization_id: certOrg,
        created_at: cert.created_at || null,
      });
    }
  }

  return unmatched;
}

async function main() {
  if (!admin.apps.length) {
    admin.initializeApp();
  }
  const db = admin.firestore();

  const [certSnap, resultSnap] = await Promise.all([
    db.collection('certificates').get(),
    db.collection('quiz_results').get(),
  ]);

  const certs = certSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const results = resultSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const unmatched = findUnmatchedQuizCertificates(certs, results);

  console.log(
    JSON.stringify(
      {
        mode: 'READ_ONLY',
        totalCertificatesScanned: certs.length,
        totalQuizResultsScanned: results.length,
        unmatchedQuizCertificatesCount: unmatched.length,
        unmatchedQuizCertificates: unmatched,
      },
      null,
      2
    )
  );
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[audit_quiz_certificates] Read-only scan failed:', err.message);
    process.exit(1);
  });
}

module.exports = { findUnmatchedQuizCertificates, normalizeCategory };
