// SPDX-License-Identifier: GPL-2.0-only
/**
 * js/firebase-client.js
 * Firebase Web SDK integration (Modular ES Modules - Zero Build Step)
 * Shared Auth & Cloud Firestore with Flashcards (Project: flashcards-ead57)
 */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {
  getAuth,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  GoogleAuthProvider
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {
  initializeFirestore,
  getFirestore,
  doc,
  getDoc,
  setDoc,
  onSnapshot
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

export const firebaseConfig = {
  apiKey: atob('QUl6YVN5QnFaa1ZoOWpmNDlFZXB3clpwWWNkSFVfX3dGcXphWWFr'),
  authDomain: "flashcards-ead57.firebaseapp.com",
  projectId: "flashcards-ead57",
  storageBucket: "flashcards-ead57.firebasestorage.app",
  messagingSenderId: "771727467889",
  appId: "1:771727467889:web:2bbd7c4f85d794074b82d0",
  measurementId: "G-SPVWZ9SG8P"
};

// Initialize Firebase App
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Initialize Cloud Firestore with ignoreUndefinedProperties
let firestoreDb;
try {
  firestoreDb = initializeFirestore(app, { ignoreUndefinedProperties: true });
} catch (e) {
  firestoreDb = getFirestore(app);
}
export const db = firestoreDb;

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BACKEND_URL = 'https://flashcards-backend.camblu.workers.dev';

let cachedUserProStatus = null;

/**
 * Returns cached Pro status details (provider, Clube CAMBLU tier, validUntil, etc.)
 */
export function getUserProStatus(user = auth.currentUser) {
  if (!user) return null;
  if (cachedUserProStatus && cachedUserProStatus.uid === user.uid) {
    return cachedUserProStatus;
  }
  try {
    const local = localStorage.getItem(`gorit_pro_cache_${user.uid}`);
    if (local) {
      const parsed = JSON.parse(local);
      if (parsed && parsed.uid === user.uid) {
        return parsed;
      }
    }
  } catch {
    // ignore invalid cache
  }
  return null;
}

/**
 * Checks whether user has active PRO status (lifetime whitelist, Stripe subscription, or Clube CAMBLU tierCode >= 2)
 */
export function isUserPro(user = auth.currentUser) {
  if (!user) return false;
  if (user.pro === true) return true;

  const status = getUserProStatus(user);
  if (status && status.uid === user.uid) {
    return Boolean(status.isPro || status.subscription?.status === 'active');
  }

  return false;
}

/**
 * Validates active subscription status with Flashcards backend (Stripe, Clube CAMBLU, or server whitelist)
 * and keeps Firebase Auth ID token `pro` custom claim synchronized for Firestore security rules.
 */
export async function fetchUserProStatus(user = auth.currentUser) {
  if (!user) {
    cachedUserProStatus = null;
    return { isPro: false };
  }

  try {
    const token = await user.getIdToken();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 10000) : null;
    let res;
    try {
      res = await fetch(`${BACKEND_URL}/api/user/status`, {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        signal: controller ? controller.signal : undefined
      });
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }

    if (res.ok) {
      const data = await res.json();
      const resolvedIsPro = Boolean(data.isPro || data.subscription?.status === 'active');
      cachedUserProStatus = {
        uid: user.uid,
        isPro: resolvedIsPro,
        isLifetimePro: Boolean(data.isLifetimePro),
        proSource: data.proSource || data.subscription?.provider || null,
        provider: data.subscription?.provider || data.proSource || null,
        plan: data.subscription?.plan || (data.isLifetimePro ? 'pro_lifetime' : 'pro_monthly'),
        status: data.subscription?.status || (resolvedIsPro ? 'active' : 'inactive'),
        tier: data.cambluClube?.tier || data.subscription?.tier || null,
        tierCode: Number(data.cambluClube?.tierCode ?? data.subscription?.tierCode ?? 0),
        tierName: data.cambluClube?.tierName || data.subscription?.tierName || null,
        validUntil: data.cambluClube?.validUntil || data.subscription?.validUntil || null,
        cambluClube: data.cambluClube || null,
        subscription: data.subscription || null
      };
      try {
        localStorage.setItem(`gorit_pro_cache_${user.uid}`, JSON.stringify(cachedUserProStatus));
      } catch {
        // ignore storage quota errors
      }

      // Sync Firebase Auth custom claim (`pro`) so Firestore security rules (`request.auth.token.pro == true`) succeed immediately
      if (typeof user.getIdTokenResult === 'function' && typeof user.getIdToken === 'function') {
        try {
          const tokenResult = await user.getIdTokenResult();
          const tokenHasPro = tokenResult?.claims?.pro === true;
          if (tokenHasPro !== resolvedIsPro) {
            await user.getIdToken(true);
          }
        } catch {
          // ignore token refresh failure
        }
      }

      return cachedUserProStatus;
    }
  } catch (e) {
    console.warn('[Gorit Auth] Backend status check fallback to cache:', e);
  }

  try {
    const local = localStorage.getItem(`gorit_pro_cache_${user.uid}`);
    if (local) {
      const parsed = JSON.parse(local);
      if (parsed && parsed.uid === user.uid) {
        cachedUserProStatus = parsed;
        return cachedUserProStatus;
      }
    }
  } catch {
    // ignore invalid cache
  }

  return { isPro: false };
}

/**
 * Sign in with Google Popup
 */
export async function signInWithGoogle() {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error) {
    if (error.code === 'auth/popup-closed-by-user') {
      return null;
    }
    console.error('[Gorit Auth] Google Sign-In error:', error);
    throw error;
  }
}

/**
 * Sign out from Firebase
 */
export async function signOutUser() {
  try {
    await signOut(auth);
    cachedUserProStatus = null;
  } catch (error) {
    console.error('[Gorit Auth] Sign out error:', error);
    throw error;
  }
}

/**
 * Listen to auth state changes
 */
export function onAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}

/**
 * Saves Gorit subjects & progress to Cloud Firestore for PRO users
 */
export async function saveGoritToCloud(subjects, updatedAt = null, semesterDates = null) {
  const user = auth.currentUser;
  if (!user) return { success: false, reason: 'not_authenticated' };
  if (!isUserPro(user)) return { success: false, reason: 'not_pro' };

  const now = String(updatedAt || new Date().toISOString()).slice(0, 64);
  const goritPayload = {
    subjects: Array.isArray(subjects) ? subjects.slice(0, 200) : [],
    updatedAt: now,
    clientVersion: '1.5.0'
  };
  if (semesterDates && typeof semesterDates === 'object') {
    goritPayload.semesterDates = {
      startDate: typeof semesterDates.startDate === 'string' ? semesterDates.startDate.slice(0, 32) : '',
      endDate: typeof semesterDates.endDate === 'string' ? semesterDates.endDate.slice(0, 32) : ''
    };
  }

  const writeDoc = () => setDoc(doc(db, 'users', user.uid), { gorit: goritPayload }, { merge: true });

  try {
    // Uses merge: true to avoid overwriting Flashcards deckSlots or other user data
    await writeDoc();
    return { success: true, timestamp: now };
  } catch (e) {
    // Self-heal once if custom claim `pro: true` was just minted on the backend
    if (e?.code === 'permission-denied' && typeof user.getIdToken === 'function') {
      try {
        await user.getIdToken(true);
        await writeDoc();
        return { success: true, timestamp: now };
      } catch (retryErr) {
        console.error('[Gorit Cloud] Save error after token refresh:', retryErr);
        return { success: false, error: retryErr };
      }
    }
    console.error('[Gorit Cloud] Save error:', e);
    return { success: false, error: e };
  }
}

/**
 * Loads Gorit subjects from Cloud Firestore for PRO users
 */
export async function loadGoritFromCloud() {
  const user = auth.currentUser;
  if (!user) return null;
  if (!isUserPro(user)) return null;

  const readDoc = async () => {
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (snap.exists()) {
      const data = snap.data();
      if (data && data.gorit && Array.isArray(data.gorit.subjects)) {
        return data.gorit;
      }
    }
    return null;
  };

  try {
    return await readDoc();
  } catch (e) {
    if (e?.code === 'permission-denied' && typeof user.getIdToken === 'function') {
      try {
        await user.getIdToken(true);
        return await readDoc();
      } catch (retryErr) {
        console.error('[Gorit Cloud] Load error after token refresh:', retryErr);
        return null;
      }
    }
    console.error('[Gorit Cloud] Load error:', e);
  }
  return null;
}

/**
 * Real-time listener for Firestore changes across devices (PRO users)
 */
export function listenGoritCloud(callback) {
  const user = auth.currentUser;
  if (!user || !isUserPro(user)) return () => {};

  return onSnapshot(doc(db, 'users', user.uid), (snap) => {
    // Ignore local unconfirmed writes so our own pending edits never echo back as remote updates
    if (snap.metadata && snap.metadata.hasPendingWrites) return;
    if (snap.exists()) {
      const data = snap.data();
      if (data && data.gorit && Array.isArray(data.gorit.subjects)) {
        callback(data.gorit);
      }
    }
  }, (err) => {
    console.warn('[Gorit Cloud] Snapshot listener warning:', err);
  });
}

/**
 * Shares a single subject to Firestore 'shares' collection (Flashcards PRO Feature)
 * Preserves contents & exam deadlines, but friend gets independent subtasks and completion
 */
export async function shareSubjectToCloud(subject) {
  const user = auth.currentUser;
  if (!user) return { success: false, reason: 'not_authenticated' };
  if (!isUserPro(user)) return { success: false, reason: 'not_pro' };
  if (!subject) return { success: false, reason: 'invalid_subject' };

  try {
    const shareSlug = `gorit-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 7)}`;
    
    // Clean contents: preserve titles, exam dates, notes, but provide fresh empty completion and subtasks
    const cleanContents = (subject.contents || []).slice(0, 500).map(c => ({
      id: `cnt-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      title: String(c.title || '').slice(0, 500),
      examDate: typeof c.examDate === 'string' ? c.examDate.slice(0, 32) : null,
      notes: String(c.notes || '').slice(0, 5000),
      completed: false,
      todos: []
    }));

    const safeName = (String(subject.name || '').trim() || 'Matéria').slice(0, 500);
    const safeIcon = String(subject.icon || subject.emoji || '📚').slice(0, 100);

    const subjectData = {
      name: safeName,
      code: String(subject.code || '').slice(0, 100),
      color: String(subject.color || '#3b82f7').slice(0, 50),
      icon: safeIcon,
      emoji: safeIcon,
      contents: cleanContents
    };

    const payload = {
      type: 'gorit_subject',
      shareSlug,
      title: safeName,
      subjectData,
      sharedBy: {
        uid: user.uid,
        name: ((user.displayName || '').trim() || 'Usuário PRO').slice(0, 200)
      },
      createdAt: Date.now()
    };

    await setDoc(doc(db, 'shares', shareSlug), payload);

    const origin = window.location.origin;
    const path = window.location.pathname
      .replace(/\/index\.html?$/i, '')
      .replace(/\/$/, '');
    const shareUrl = `${origin}${path}/?share=${shareSlug}`;

    return {
      success: true,
      shareSlug,
      shareUrl,
      subjectName: subject.name
    };
  } catch (err) {
    console.error('[Gorit Share] Share error:', err);
    return { success: false, error: err };
  }
}

/**
 * Loads a shared subject from Firestore 'shares' collection
 */
export async function loadSharedSubjectFromCloud(shareSlug) {
  if (!shareSlug || typeof shareSlug !== 'string') return null;
  const trimmed = shareSlug.trim();
  if (!/^gorit-[a-z0-9-]+$/.test(trimmed) || trimmed.length > 100) return null;
  try {
    const snap = await getDoc(doc(db, 'shares', trimmed));
    if (snap.exists()) {
      const data = snap.data();
      if (data && (data.type === 'gorit_subject' || data.subjectData)) {
        return data;
      }
    }
  } catch (err) {
    console.error('[Gorit Share] Fetch shared subject error:', err);
  }
  return null;
}
