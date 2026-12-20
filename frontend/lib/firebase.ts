import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore, initializeFirestore, type Firestore } from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';
import { getStorage } from 'firebase/storage';
import { getDatabase, type Database } from 'firebase/database';

import * as FirebaseAuth from 'firebase/auth';
import type { Auth, Persistence } from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { startupLog } from '@/lib/startup';
import { initializeSuffahAppCheck } from '@/lib/appCheck';

const firebaseConfig = {
  apiKey: "AIzaSyDFk_Cc6yEIROJ60vq0VtyFx0qd4YUeqxQ",
  authDomain: "madrasa-app-50d6c.firebaseapp.com",
  projectId: "madrasa-app-50d6c",
  storageBucket: "madrasa-app-50d6c.firebasestorage.app",
  messagingSenderId: "675123731963",
  appId: "1:675123731963:web:2b892063276a7c452cbf5e",
  databaseURL: "https://madrasa-app-50d6c-default-rtdb.firebaseio.com",
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
startupLog('Firebase initialized', { reusedApp: getApps().length > 1 });
void initializeSuffahAppCheck(app);
let db: Firestore;
try {
  db = getFirestore(app);
  startupLog('Firestore initialized', { mode: 'getFirestore' });
} catch (err) {
  db = initializeFirestore(app, {});
  startupLog('Firestore initialized', { mode: 'initializeFirestore' });
}

let auth: Auth;
try {
  if (Platform.OS === 'web') {
    auth = FirebaseAuth.initializeAuth(app, {
      persistence: [FirebaseAuth.browserLocalPersistence, FirebaseAuth.indexedDBLocalPersistence],
    });
    startupLog('Firebase Auth initialized', { persistence: 'browserLocalPersistence' });
  } else {
    const getReactNativePersistence = (FirebaseAuth as any).getReactNativePersistence as
      | ((storage: typeof AsyncStorage) => Persistence)
      | undefined;
    auth = FirebaseAuth.initializeAuth(app, getReactNativePersistence ? {
      persistence: getReactNativePersistence(AsyncStorage),
    } : undefined);
    startupLog('Firebase Auth initialized', { persistence: getReactNativePersistence ? 'asyncStorage' : 'default' });
  }
} catch {
  auth = FirebaseAuth.getAuth(app);
  startupLog('Firebase Auth initialized', { persistence: 'existing' });
}

const functions = getFunctions(app, 'us-central1');
const storage = getStorage(app);
let rtdb: Database;
try {
  rtdb = getDatabase(app);
  startupLog('Firebase RTDB initialized', { status: 'ready' });
} catch (err) {
  startupLog('Firebase RTDB init error', { error: String(err) });
  rtdb = getDatabase(app);
}

export { db, rtdb, auth, functions, storage, app };
