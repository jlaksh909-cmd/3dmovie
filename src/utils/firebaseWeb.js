import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInAnonymously,
  updateProfile,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
};

export const isFirebaseWebConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);

let cachedAuth = null;
let cachedDb = null;
let sessionPromise = null;

function getFirebaseApp() {
  if (!isFirebaseWebConfigured) return null;
  return getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
}

function getFirebaseAuth() {
  const app = getFirebaseApp();
  if (!app) return null;
  if (cachedAuth) return cachedAuth;
  cachedAuth = getAuth(app);
  return cachedAuth;
}

export function getFirebaseDb() {
  const app = getFirebaseApp();
  if (!app) return null;
  if (cachedDb) return cachedDb;
  cachedDb = getFirestore(app);
  return cachedDb;
}

export async function ensureFirebaseSession() {
  const auth = getFirebaseAuth();
  if (!auth) return null;
  if (auth.currentUser) return auth.currentUser;
  if (!sessionPromise) {
    sessionPromise = signInAnonymously(auth)
      .then((cred) => cred.user)
      .catch(() => auth.currentUser || null)
      .finally(() => {
        sessionPromise = null;
      });
  }
  return sessionPromise;
}

export function getFirebaseUid() {
  const auth = getFirebaseAuth();
  return auth?.currentUser?.uid || null;
}

function mapFirebaseUser(fbUser) {
  if (!fbUser || !fbUser.email) return null;
  return {
    uid: fbUser.uid,
    name:
      fbUser.displayName ||
      fbUser.email
        .split('@')[0]
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase()),
    email: fbUser.email.toLowerCase(),
    photoURL: fbUser.photoURL || null,
    provider: fbUser.providerData?.[0]?.providerId || 'firebase',
    isGuest: false,
  };
}

export async function signInWithGoogle() {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error('Firebase Auth is not configured.');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return mapFirebaseUser(cred.user);
}

export async function signInWithFirebaseEmail({ email, password }) {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error('Firebase Auth is not configured.');
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return mapFirebaseUser(cred.user);
}

export async function signUpWithFirebaseEmail({ name, email, password }) {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error('Firebase Auth is not configured.');
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  if (name && cred.user) {
    await updateProfile(cred.user, { displayName: name }).catch(() => {});
  }
  return mapFirebaseUser({ ...cred.user, displayName: name || cred.user.displayName });
}

export async function signOutFirebase() {
  const auth = getFirebaseAuth();
  if (!auth) return;
  await signOut(auth).catch(() => {});
}

export async function getFirebaseIdToken() {
  const auth = getFirebaseAuth();
  if (!auth || !auth.currentUser || auth.currentUser.isAnonymous) return null;
  try {
    return await auth.currentUser.getIdToken();
  } catch {
    return null;
  }
}

export function subscribeFirebaseAuth(onUser) {
  const auth = getFirebaseAuth();
  if (!auth) return () => {};
  return onAuthStateChanged(auth, (fbUser) => {
    if (!fbUser || fbUser.isAnonymous) return;
    onUser(mapFirebaseUser(fbUser));
  });
}
