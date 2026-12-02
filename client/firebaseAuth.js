// Shared GlimmerFall Firebase Auth & Firestore Client (glimmerfall-shared)
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  signInWithCustomToken,
  signOut,
  updateProfile,
  onAuthStateChanged,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  collection,
  onSnapshot,
  serverTimestamp,
  increment,
} from 'firebase/firestore';

const WORLD_ID = 'mmorpg';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyAQRVknWk24uptdf2aZb-U5M7O-C3H1Thw',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'glimmerfall-shared.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'glimmerfall-shared',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'glimmerfall-shared.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '154285910211',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:154285910211:web:a4f90012b5596e138ada76',
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

function setSharedSessionHint(uid) {
  try {
    const host = window.location.hostname || '';
    const domainAttr = host.endsWith('glimmerfall.online') ? '; domain=.glimmerfall.online' : '';
    const secureAttr = window.location.protocol === 'https:' ? '; Secure' : '';
    if (uid) {
      document.cookie = `gf_fb_uid=${encodeURIComponent(uid)}${domainAttr}; path=/; max-age=2592000; SameSite=Lax${secureAttr}`;
    } else {
      document.cookie = `gf_fb_uid=${domainAttr}; path=/; max-age=0; SameSite=Lax${secureAttr}`;
      document.cookie = `gf_fb_session=${domainAttr}; path=/; max-age=0; SameSite=Lax${secureAttr}`;
    }
  } catch (_) {}
}

async function ensureUserProfile(user) {
  const ref = doc(db, 'users', user.uid);
  const snap = await getDoc(ref);
  const base = {
    displayName: user.displayName || user.email?.split('@')[0] || 'Nexus Wanderer',
    email: user.email || '',
    emailVerified: Boolean(user.emailVerified),
    avatar: user.photoURL || '',
    lastSeenWorld: WORLD_ID,
    updatedAt: serverTimestamp(),
  };
  if (!snap.exists()) {
    await setDoc(ref, { ...base, globalLevel: 1, totalXP: 0, currencies: { glimmer: 0, shards: 0 }, createdAt: serverTimestamp() }, { merge: true });
  } else {
    await setDoc(ref, base, { merge: true });
  }
}

export async function unlockAchievement(achievementId, data) {
  const uid = auth.currentUser?.uid;
  if (!uid || !auth.currentUser?.emailVerified) throw new Error('Verify email first.');
  await setDoc(doc(db, 'users', uid, 'achievements', achievementId), {
    achievementId,
    title: data.title || achievementId,
    worldId: data.worldId || WORLD_ID,
    tier: data.tier || 'gold',
    points: Number(data.points || 25),
    unlockedAt: serverTimestamp(),
  }, { merge: true });
  await setDoc(doc(db, 'users', uid), { totalXP: increment(Number(data.points || 25)), lastSeenWorld: WORLD_ID, updatedAt: serverTimestamp() }, { merge: true });
}

export async function updateQuestProgress(questId, progress, target = 1) {
  const uid = auth.currentUser?.uid;
  if (!uid || !auth.currentUser?.emailVerified) throw new Error('Verify email first.');
  const completed = progress >= target;
  await setDoc(doc(db, 'users', uid, 'quests', questId), {
    questId,
    worldId: WORLD_ID,
    progress,
    target,
    status: completed ? 'completed' : progress > 0 ? 'in_progress' : 'available',
    ...(completed ? { completedAt: serverTimestamp() } : {}),
    rewardClaimed: false,
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

export function initFirebaseAuth() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (document.getElementById('gf-fb-id-btn')) return;

  try {
    const params = new URLSearchParams(window.location.search);
    const sso = params.get('gf_sso');
    if (sso) {
      params.delete('gf_sso');
      window.history.replaceState({}, '', `${window.location.pathname}${params.toString() ? '?' + params.toString() : ''}${window.location.hash}`);
      signInWithCustomToken(auth, sso).catch(() => {});
    }
  } catch (_) {}

  window.glimmerFirebase = { auth, db, unlockAchievement, updateQuestProgress };

  const btn = document.createElement('button');
  btn.id = 'gf-fb-id-btn';
  btn.type = 'button';
  btn.textContent = '✦ GlimmerFall ID';
  btn.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:660;padding:8px 14px;border-radius:999px;border:1px solid rgba(242,169,0,0.55);background:rgba(13,16,25,0.94);color:#FCE39D;font-family:Outfit,sans-serif;font-size:12px;font-weight:700;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,0.5);';
  document.body.appendChild(btn);

  const modal = document.createElement('div');
  modal.id = 'gf-fb-auth-modal';
  modal.style.cssText = 'position:fixed;inset:0;z-index:9996;background:rgba(0,0,0,0.82);backdrop-filter:blur(6px);display:none;align-items:center;justify-content:center;padding:16px;font-family:Outfit,sans-serif;';
  document.body.appendChild(modal);

  let currentUser = null;
  let currentProfile = null;
  let achCount = 0;
  let mode = 'login';
  let statusMsg = '';
  let errorMsg = '';

  function renderModal() {
    if (!currentUser) {
      modal.innerHTML = `
        <div style="width:100%;max-width:410px;border-radius:16px;border:1px solid rgba(242,169,0,0.4);background:#0D1019;color:#f1f5f9;padding:20px;box-shadow:0 0 50px rgba(0,0,0,0.85);">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
            <div><div style="font-size:10px;letter-spacing:0.2em;color:#F2A900;font-weight:700;">UNIFIED 6-WORLD ACCOUNT</div><div style="font-size:18px;font-weight:800;color:#fff;">GlimmerFall ID</div></div>
            <button type="button" id="gf-fb-close" style="background:none;border:none;color:#94a3b8;font-size:20px;cursor:pointer;">×</button>
          </div>
          <button type="button" id="gf-fb-google" style="width:100%;padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,0.2);background:#fff;color:#0f172a;font-weight:700;font-size:13px;cursor:pointer;margin-bottom:12px;">Continue with Google</button>
          <form id="gf-fb-form" style="display:flex;flex-direction:column;gap:8px;">
            ${mode === 'register' ? '<input id="gf-fb-name" type="text" placeholder="Display Name" style="padding:9px 11px;border-radius:8px;border:1px solid rgba(255,255,255,0.15);background:rgba(0,0,0,0.5);color:#fff;font-size:12px;" />' : ''}
            <input id="gf-fb-email" type="email" required placeholder="Email address" style="padding:9px 11px;border-radius:8px;border:1px solid rgba(255,255,255,0.15);background:rgba(0,0,0,0.5);color:#fff;font-size:12px;" />
            <input id="gf-fb-pass" type="password" required minlength="6" placeholder="Password (min 6 chars)" style="padding:9px 11px;border-radius:8px;border:1px solid rgba(255,255,255,0.15);background:rgba(0,0,0,0.5);color:#fff;font-size:12px;" />
            <button type="submit" style="padding:10px;border-radius:10px;border:none;background:linear-gradient(90deg,#F2A900,#D97706);color:#07080D;font-weight:800;font-size:12px;text-transform:uppercase;cursor:pointer;">${mode === 'register' ? 'Create Account & Verify' : 'Sign In'}</button>
          </form>
          <button type="button" id="gf-fb-toggle" style="width:100%;margin-top:10px;background:none;border:none;color:#FCD34D;font-size:12px;cursor:pointer;">${mode === 'login' ? 'Need a GlimmerFall ID? Create account' : 'Already have an account? Sign in'}</button>
          ${statusMsg ? `<div style="margin-top:8px;font-size:12px;color:#6ee7b7;">${statusMsg}</div>` : ''}
          ${errorMsg ? `<div style="margin-top:8px;font-size:12px;color:#fda4af;">${errorMsg}</div>` : ''}
        </div>
      `;
    } else {
      const verified = Boolean(currentUser.emailVerified);
      modal.innerHTML = `
        <div style="width:100%;max-width:410px;border-radius:16px;border:1px solid rgba(242,169,0,0.4);background:#0D1019;color:#f1f5f9;padding:20px;box-shadow:0 0 50px rgba(0,0,0,0.85);">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
            <div><div style="font-size:10px;letter-spacing:0.2em;color:#F2A900;font-weight:700;">UNIFIED 6-WORLD ACCOUNT</div><div style="font-size:18px;font-weight:800;color:#fff;">${currentProfile?.displayName || currentUser.displayName || 'Wanderer'}</div></div>
            <button type="button" id="gf-fb-close" style="background:none;border:none;color:#94a3b8;font-size:20px;cursor:pointer;">×</button>
          </div>
          <div style="font-size:12px;color:#94a3b8;margin-bottom:10px;">${currentUser.email} · ${verified ? '<span style="color:#6ee7b7;">✓ Verified</span>' : '<span style="color:#fcd34d;">⚠ Unverified</span>'} · ${achCount} Achievements</div>
          ${!verified ? '<div style="padding:10px;border-radius:10px;border:1px solid rgba(251,191,36,0.5);background:rgba(251,191,36,0.1);margin-bottom:12px;font-size:12px;"><div style="font-weight:700;color:#fde68a;margin-bottom:6px;">Email Verification Required</div><div style="display:flex;gap:8px;"><button type="button" id="gf-fb-resend" style="padding:6px 10px;border-radius:8px;border:none;background:#fbbf24;color:#0f172a;font-weight:700;font-size:11px;cursor:pointer;">Resend Verification Email</button><button type="button" id="gf-fb-refresh" style="padding:6px 10px;border-radius:8px;border:1px solid rgba(251,191,36,0.5);background:none;color:#fde68a;font-size:11px;cursor:pointer;">Refresh Status</button></div></div>' : ''}
          <button type="button" id="gf-fb-signout" style="width:100%;padding:9px;border-radius:10px;border:1px solid rgba(244,63,94,0.45);background:rgba(244,63,94,0.1);color:#fda4af;font-weight:700;font-size:12px;cursor:pointer;">Sign Out Everywhere</button>
          ${statusMsg ? `<div style="margin-top:8px;font-size:12px;color:#6ee7b7;">${statusMsg}</div>` : ''}
          ${errorMsg ? `<div style="margin-top:8px;font-size:12px;color:#fda4af;">${errorMsg}</div>` : ''}
        </div>
      `;
    }

    modal.querySelector('#gf-fb-close')?.addEventListener('click', () => { modal.style.display = 'none'; });
    modal.querySelector('#gf-fb-toggle')?.addEventListener('click', () => { mode = mode === 'login' ? 'register' : 'login'; statusMsg = ''; errorMsg = ''; renderModal(); });
    modal.querySelector('#gf-fb-google')?.addEventListener('click', async () => {
      try {
        const cred = await signInWithPopup(auth, googleProvider);
        await ensureUserProfile(cred.user);
        statusMsg = 'Signed in with Google.';
        errorMsg = '';
      } catch (e) {
        if (e?.code === 'auth/popup-blocked') { await signInWithRedirect(auth, googleProvider); return; }
        errorMsg = e?.message || 'Google sign-in failed.';
      }
      renderModal();
    });
    modal.querySelector('#gf-fb-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = modal.querySelector('#gf-fb-email')?.value?.trim() || '';
      const pass = modal.querySelector('#gf-fb-pass')?.value || '';
      const name = modal.querySelector('#gf-fb-name')?.value?.trim() || '';
      try {
        if (mode === 'register') {
          const cred = await createUserWithEmailAndPassword(auth, email, pass);
          if (name) await updateProfile(cred.user, { displayName: name });
          await sendEmailVerification(cred.user);
          await ensureUserProfile(cred.user);
          statusMsg = 'Account created! Verification email sent.';
        } else {
          const cred = await signInWithEmailAndPassword(auth, email, pass);
          await ensureUserProfile(cred.user);
          statusMsg = 'Signed in to GlimmerFall.';
        }
        errorMsg = '';
      } catch (err) {
        errorMsg = err?.message || 'Authentication failed.';
      }
      renderModal();
    });
    modal.querySelector('#gf-fb-resend')?.addEventListener('click', async () => {
      try { await sendEmailVerification(auth.currentUser); statusMsg = 'Verification email resent!'; errorMsg = ''; } catch (err) { errorMsg = err?.message || 'Failed to resend.'; }
      renderModal();
    });
    modal.querySelector('#gf-fb-refresh')?.addEventListener('click', async () => {
      try {
        await auth.currentUser.reload();
        currentUser = auth.currentUser;
        if (currentUser.emailVerified) await ensureUserProfile(currentUser);
        statusMsg = currentUser.emailVerified ? 'Email verified!' : 'Not verified yet.';
        errorMsg = '';
      } catch (err) { errorMsg = err?.message || 'Refresh failed.'; }
      renderModal();
    });
    modal.querySelector('#gf-fb-signout')?.addEventListener('click', async () => {
      setSharedSessionHint(null);
      await signOut(auth);
      statusMsg = 'Signed out.';
      renderModal();
    });
  }

  btn.addEventListener('click', () => { renderModal(); modal.style.display = 'flex'; });
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.style.display = 'none'; });

  let unsubP = null;
  let unsubA = null;
  onAuthStateChanged(auth, async (user) => {
    unsubP?.(); unsubA?.();
    currentUser = user;
    if (!user) {
      currentProfile = null;
      achCount = 0;
      setSharedSessionHint(null);
      btn.textContent = '✦ GlimmerFall ID';
      return;
    }
    setSharedSessionHint(user.uid);
    try { await ensureUserProfile(user); } catch (_) {}
    btn.textContent = `✦ ${user.displayName || 'Account'}`;
    unsubP = onSnapshot(doc(db, 'users', user.uid), (snap) => {
      currentProfile = snap.exists() ? snap.data() : null;
      btn.textContent = `✦ ${currentProfile?.displayName || user.displayName || 'Account'} · Lv.${currentProfile?.globalLevel || 1}`;
    }, () => {});
    unsubA = onSnapshot(collection(db, 'users', user.uid, 'achievements'), (snap) => { achCount = snap.size; }, () => {});
  });
}
