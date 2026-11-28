import { initializeApp, deleteApp } from 'firebase/app';
import {
  getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signOut,
} from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { firebaseConfig as fileConfig } from './firebaseConfig';

/**
 * Firebase setup. The web config is NOT a secret — Firebase protects data with the
 * security rules in firestore.rules. Values can come from src/firebaseConfig.js or from
 * VITE_FIREBASE_* environment variables (env vars win).
 */
const env = import.meta.env;
export const firebaseConfig = {
  apiKey:            env.VITE_FIREBASE_API_KEY            || fileConfig.apiKey,
  authDomain:        env.VITE_FIREBASE_AUTH_DOMAIN        || fileConfig.authDomain,
  projectId:         env.VITE_FIREBASE_PROJECT_ID         || fileConfig.projectId,
  appId:             env.VITE_FIREBASE_APP_ID             || fileConfig.appId,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || fileConfig.messagingSenderId,
};

// Local testing against the Firebase emulators: set VITE_USE_EMULATORS=true
const useEmulators = env.VITE_USE_EMULATORS === 'true';

export const isConfigured = useEmulators || Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

const app = isConfigured
  ? initializeApp(useEmulators ? { apiKey: 'demo-key', projectId: 'demo-dance-show', authDomain: 'localhost' } : firebaseConfig)
  : null;

export const auth = app ? getAuth(app) : null;
export const db = app ? getFirestore(app) : null;

if (app && useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

/**
 * Create a login for a staff member WITHOUT signing the admin out.
 * Firebase signs in whichever user was just created, so we do it on a throwaway
 * second app instance and then discard it.
 */
export async function createLoginWithoutSwitching(email, password) {
  const secondary = initializeApp(app.options, `staff-create-${Date.now()}`);
  try {
    const secondaryAuth = getAuth(secondary);
    if (useEmulators) connectAuthEmulator(secondaryAuth, 'http://127.0.0.1:9099', { disableWarnings: true });
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    await signOut(secondaryAuth);
    return cred.user.uid;
  } finally {
    await deleteApp(secondary);
  }
}
