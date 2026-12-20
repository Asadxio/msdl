/**
 * MSLB Firebase Admin SDK Initialization
 *
 * Uses Application Default Credentials (ADC) in all environments.
 * - Local development: Firebase Emulator Suite / gcloud auth
 * - Production (Cloud Functions): Automatic service account credential
 *
 * DO NOT hard-code service account JSON here.
 * DO NOT commit credentials to Git.
 *
 * firebase-admin v14+ uses modular sub-package imports.
 * The monolithic `admin.firestore()`, `admin.auth()` etc. namespace was removed.
 */
import { initializeApp, getApps, getApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";
import { getMessaging } from "firebase-admin/messaging";
import { getStorage } from "firebase-admin/storage";
import { getDatabase, getDatabaseWithUrl } from "firebase-admin/database";

const DEFAULT_DATABASE_URL =
  process.env.FIREBASE_RTDB_URL || "https://madrasa-app-50d6c-default-rtdb.firebaseio.com";
export const DEFAULT_STORAGE_BUCKET =
  process.env.FIREBASE_STORAGE_BUCKET || "madrasa-app-50d6c.firebasestorage.app";

if (!getApps().length) {
  initializeApp({
    projectId: process.env.GCLOUD_PROJECT || process.env.FIREBASE_CONFIG ? undefined : "madrasa-app-50d6c",
    databaseURL: DEFAULT_DATABASE_URL,
    storageBucket: DEFAULT_STORAGE_BUCKET,
  });
}

const defaultApp = getApp();
const resolvedDatabaseUrl = defaultApp.options.databaseURL || DEFAULT_DATABASE_URL;

export const db = getFirestore(defaultApp);
export const auth = getAuth(defaultApp);
export const messaging = getMessaging(defaultApp);
export const storage = getStorage(defaultApp);
export const rtdb = defaultApp.options.databaseURL
  ? getDatabase(defaultApp)
  : getDatabaseWithUrl(resolvedDatabaseUrl, defaultApp);
