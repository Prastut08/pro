import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
} from 'firebase/auth';
import firebaseConfigJson from '../../firebase-applet-config.json';

const firebaseConfig = {
  apiKey: import.meta.env['VITE_FIREBASE_API_KEY'] || firebaseConfigJson.apiKey,
  authDomain: import.meta.env['VITE_FIREBASE_AUTH_DOMAIN'] || firebaseConfigJson.authDomain,
  projectId: import.meta.env['VITE_FIREBASE_PROJECT_ID'] || firebaseConfigJson.projectId,
  storageBucket: import.meta.env['VITE_FIREBASE_STORAGE_BUCKET'] || firebaseConfigJson.storageBucket,
  messagingSenderId:
    import.meta.env['VITE_FIREBASE_MESSAGING_SENDER_ID'] || firebaseConfigJson.messagingSenderId,
  appId: import.meta.env['VITE_FIREBASE_APP_ID'] || firebaseConfigJson.appId,
  measurementId:
    import.meta.env['VITE_FIREBASE_MEASUREMENT_ID'] || firebaseConfigJson.measurementId || undefined,
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);
const LOCAL_TOKEN_KEY = 'briefready_local_auth_token';

export function getLocalAuthToken(): string | null {
  try {
    return window.localStorage.getItem(LOCAL_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setLocalAuthToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(LOCAL_TOKEN_KEY, token);
    else window.localStorage.removeItem(LOCAL_TOKEN_KEY);
  } catch {
    // ignore storage failures
  }
}

export const logOut = async () => {
  setLocalAuthToken(null);
  await signOut(auth);
};

export async function signUpWithEmail(email: string, password: string, displayName: string) {
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  if (displayName.trim()) {
    await updateProfile(credential.user, { displayName: displayName.trim() });
  }
  try {
    await sendEmailVerification(credential.user);
  } catch (err) {
    console.warn('Email verification send skipped:', err);
  }
  return credential;
}

export const signInWithEmail = (email: string, password: string) =>
  signInWithEmailAndPassword(auth, email, password);

export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email);

export const resendVerificationEmail = async () => {
  if (!auth.currentUser) throw new Error('You must be signed in.');
  await sendEmailVerification(auth.currentUser);
};

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  const localToken = getLocalAuthToken();
  const token = user ? await user.getIdToken() : localToken;
  if (!token) {
    throw new Error('User must be signed in.');
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

export async function publicOrAuthFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  const localToken = getLocalAuthToken();
  const token = user ? await user.getIdToken() : localToken;
  const headers = new Headers(init.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
