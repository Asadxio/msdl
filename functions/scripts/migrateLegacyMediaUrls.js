/**
 * SUFFAH Phase 2 — Legacy Tokenized Media URL Migration Script
 *
 * Scans Firestore `recordings` (and `live_classes/{id}/recordings`) for persisted
 * long-lived `firebasestorage.googleapis.com` URLs containing `?alt=media&token=...`.
 *
 * DRY-RUN BY DEFAULT: pass `--apply` to execute Firestore cleanup, and optionally
 * `--revoke-tokens` to clear `firebaseStorageDownloadTokens` metadata on Storage blobs
 * (forcing all playback exclusively through short-lived `getRecordingPlaybackUrl` V4 signed URLs).
 */
'use strict';

const { initializeApp, getApps, getApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');

function extractStoragePathFromFirebaseUrl(url) {
  if (typeof url !== 'string' || !url.includes('firebasestorage.googleapis.com')) {
    return '';
  }
  const match = url.match(/\/o\/([^?]+)/);
  if (!match || !match[1]) return '';
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return '';
  }
}

function hasBearerTokenUrl(url) {
  return typeof url === 'string' && /token=[A-Za-z0-9-]+/.test(url) && url.includes('firebasestorage.googleapis.com');
}

async function migrateLegacyMediaUrls(db, bucket, options = {}) {
  const apply = Boolean(options.apply);
  const revokeTokens = Boolean(options.revokeTokens);

  const report = {
    scanned: 0,
    migrated: 0,
    tokensRevoked: 0,
    flaggedReview: 0,
    unchanged: 0,
    errors: [],
    actions: [],
  };

  const snap = await db.collection('recordings').get();
  report.scanned = snap.size;

  for (const docSnap of snap.docs) {
    const data = docSnap.data() || {};
    const existingUrl = typeof data.file_url === 'string' ? data.file_url.trim() : '';
    const existingPath = typeof data.storage_path === 'string' ? data.storage_path.trim() : '';

    if (!existingUrl && existingPath) {
      report.unchanged += 1;
      continue;
    }

    const tokenInUrl = hasBearerTokenUrl(existingUrl);
    const derivedPath = existingPath || extractStoragePathFromFirebaseUrl(existingUrl);

    if (!tokenInUrl && !derivedPath) {
      report.unchanged += 1;
      continue;
    }

    if (!derivedPath) {
      report.flaggedReview += 1;
      report.actions.push({ id: docSnap.id, action: 'REVIEW_REQUIRED', reason: 'Token URL without derivable storage_path' });
      if (apply) {
        await docSnap.ref.update({
          legacy_url_review: true,
          updated_at: FieldValue.serverTimestamp(),
        }).catch((err) => report.errors.push({ id: docSnap.id, error: err.message }));
      }
      continue;
    }

    report.migrated += 1;
    report.actions.push({ id: docSnap.id, action: 'SCRUB_TOKEN_URL', storagePath: derivedPath });

    if (apply) {
      try {
        if (apply && revokeTokens && bucket) {
          const file = bucket.file(derivedPath);
          const [exists] = await file.exists();
          if (exists) {
            await file.setMetadata({ metadata: { firebaseStorageDownloadTokens: '' } });
            report.tokensRevoked += 1;
          }
        }
        await docSnap.ref.update({
          storage_path: derivedPath,
          file_url: '',
          legacy_token_scrubbed_at: FieldValue.serverTimestamp(),
          updated_at: FieldValue.serverTimestamp(),
        });
      } catch (err) {
        report.errors.push({ id: docSnap.id, error: err.message || String(err) });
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
    const app = getApp();
    const db = getFirestore(app);
    const bucket = getStorage(app).bucket(process.env.FIREBASE_STORAGE_BUCKET || 'madrasa-app-50d6c.firebasestorage.app');
    const apply = process.argv.includes('--apply');
    const requestedRevoke = process.argv.includes('--revoke-tokens');
    const revokeTokens = Boolean(apply && requestedRevoke);
    if (requestedRevoke && !apply) {
      console.warn('Ignoring --revoke-tokens in DRY-RUN mode (requires explicit --apply --revoke-tokens).');
    }

    const report = await migrateLegacyMediaUrls(db, bucket, { apply, revokeTokens });
    console.log('====================================================');
    console.log(`Legacy Media Token Migration (${apply ? 'APPLY' : 'DRY-RUN'})`);
    console.log('====================================================');
    console.log(`Scanned:        ${report.scanned}`);
    console.log(`To Migrate:     ${report.migrated}`);
    console.log(`Tokens Revoked: ${report.tokensRevoked}`);
    console.log(`Review Needed:  ${report.flaggedReview}`);
    console.log(`Unchanged:      ${report.unchanged}`);
    console.log(`Errors:         ${report.errors.length}`);
    process.exit(report.errors.length > 0 ? 1 : 0);
  })();
}

module.exports = {
  extractStoragePathFromFirebaseUrl,
  hasBearerTokenUrl,
  migrateLegacyMediaUrls,
};
