// Unified Glimmer Pass Widget powered by glimmerfall-shared Firebase Auth + Firestore
import {
  auth,
  db,
  googleProvider,
  unlockAchievement,
  updateQuestProgress,
} from './firebaseAuth.js';
import {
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
import { doc, setDoc, getDoc, collection, onSnapshot, serverTimestamp } from 'firebase/firestore';

const CANONICAL_QUESTS = [
  {
    id: 'manga_ch1_read',
    title: 'Awakening Reader',
    description: 'Read Manga Chapter 1 on www.manga.glimmerfall.online.',
    rewardLabel: 'Solari Card Sleeve in TCG',
    url: 'https://www.manga.glimmerfall.online/reader',
  },
  {
    id: 'crypts_floor3_clear',
    title: 'Delver of the Third Sanctum',
    description: 'Clear Floor 3 in Crypts on www.crypts.glimmerfall.online.',
    rewardLabel: '+500 Glimmer in Idle RPG & 2D MMORPG',
    url: 'https://www.crypts.glimmerfall.online',
  },
  {
    id: 'tcg_arena_win',
    title: 'Arena Champion',
    description: 'Win 1 TCG Arena match on www.glimmerfalltcg.com.',
    rewardLabel: 'Emberwing Companion Pet in 2D MMORPG',
    url: 'https://www.glimmerfalltcg.com/play',
  },
];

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
      document.cookie = `gf_pass=${domainAttr}; path=/; max-age=0; SameSite=Lax${secureAttr}`;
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
    lastSeenWorld: 'mmorpg',
    updatedAt: serverTimestamp(),
  };
  if (!snap.exists()) {
    await setDoc(ref, { ...base, globalLevel: 1, totalXP: 0, currencies: { glimmer: 0, shards: 0 }, createdAt: serverTimestamp() }, { merge: true });
  } else {
    await setDoc(ref, base, { merge: true });
  }
}

export function initGlimmerPassWidget() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (document.getElementById('gf-pass-btn')) return;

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
  btn.id = 'gf-pass-btn';
  btn.type = 'button';
  btn.textContent = '✦ Glimmer Pass';
  btn.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:660;padding:8px 14px;border-radius:999px;border:1px solid rgba(251,191,36,0.55);background:rgba(18,14,36,0.95);color:#fde68a;font-family:Outfit,sans-serif;font-size:12px;font-weight:700;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,0.5);';
  document.body.appendChild(btn);

  const modal = document.createElement('div');
  modal.id = 'gf-pass-modal';
  modal.style.cssText = 'position:fixed;inset:0;z-index:9996;background:rgba(0,0,0,0.82);backdrop-filter:blur(6px);display:none;align-items:center;justify-content:center;padding:16px;font-family:Outfit,sans-serif;';
  document.body.appendChild(modal);

  let currentUser = null;
  let currentProfile = null;
  let liveQuests = {};
  let achCount = 0;
  let mode = 'login';
  let statusMsg = '';
  let errorMsg = '';

  function updateBtnLabel() {
    if (!currentUser) {
      btn.textContent = '✦ Glimmer Pass';
      return;
    }
    const done = CANONICAL_QUESTS.filter((q) => liveQuests[q.id]?.status === 'completed').length;
    btn.textContent = `✦ Glimmer Pass (${done}/${CANONICAL_QUESTS.length})`;
  }

  function renderModal() {
    const questsHtml = CANONICAL_QUESTS.map((q) => {
      const done = liveQuests[q.id]?.status === 'completed';
      return `
        <div style="border-radius:12px;border:1px solid ${done ? 'rgba(16,185,129,0.45)' : 'rgba(148,163,184,0.22)'};background:${done ? 'rgba(6,78,59,0.2)' : 'rgba(15,23,42,0.7)'};padding:11px;margin-bottom:8px;">
          <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;color:#f8fafc;">
            <span>${done ? '✅' : '✦'} ${q.title}</span>
            <span style="color:${done ? '#34d399' : '#94a3b8'};">${done ? 'Completed' : 'In Progress'}</span>
          </div>
          <div style="font-size:11px;color:#cbd5e1;margin-top:4px;">${q.description}</div>
          <div style="display:flex;justify-content:space-between;margin-top:6px;font-size:11px;">
            <span style="color:#fcd34d;">Reward: ${q.rewardLabel}</span>
            <a href="${q.url}" target="_blank" rel="noopener noreferrer" style="color:#7dd3fc;font-weight:600;text-decoration:none;">Open →</a>
          </div>
        </div>
      `;
    }).join('');

    const authSection = !currentUser
      ? `
        <div style="border-radius:12px;border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.02);padding:14px;margin-bottom:14px;">
          <button type="button" id="gf-fb-google" style="width:100%;padding:10px;border-radius:10px;border:none;background:#fff;color:#0f172a;font-weight:800;font-size:12px;cursor:pointer;margin-bottom:10px;">Continue with Google</button>
          <div style="text-align:center;font-size:10px;color:#64748b;margin-bottom:10px;">OR EMAIL &amp; PASSWORD</div>
          <form id="gf-fb-form" style="display:flex;flex-direction:column;gap:8px;">
            ${mode === 'register' ? '<input id="gf-fb-name" type="text" placeholder="Display Name" style="padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.15);background:rgba(0,0,0,0.5);color:#fff;font-size:12px;" />' : ''}
            <input id="gf-fb-email" type="email" required placeholder="Email address" style="padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.15);background:rgba(0,0,0,0.5);color:#fff;font-size:12px;" />
            <input id="gf-fb-pass" type="password" required minlength="6" placeholder="Password (min 6 chars)" style="padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.15);background:rgba(0,0,0,0.5);color:#fff;font-size:12px;" />
            <button type="submit" style="padding:9px;border-radius:8px;border:none;background:linear-gradient(90deg,#f59e0b,#facc15);color:#0f172a;font-weight:800;font-size:12px;cursor:pointer;">${mode === 'register' ? 'Create Account & Verify Email' : 'Sign In'}</button>
          </form>
          <button type="button" id="gf-fb-toggle" style="width:100%;margin-top:8px;background:none;border:none;color:#fcd34d;font-size:11px;cursor:pointer;">${mode === 'login' ? 'New to GlimmerFall? Create a Glimmer Pass account' : 'Already have a Glimmer Pass? Sign in'}</button>
        </div>
      `
      : `
        <div style="border-radius:12px;border:1px solid rgba(16,185,129,0.35);background:rgba(6,78,59,0.25);padding:12px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div>
            <div style="font-size:12px;font-weight:700;color:#fde68a;">${currentProfile?.displayName || currentUser.displayName || currentUser.email}</div>
            <div style="font-size:11px;color:#94a3b8;">${currentUser.email}</div>
            <div style="font-size:11px;margin-top:3px;">${currentUser.emailVerified ? '<span style="color:#6ee7b7;font-weight:600;">✓ Verified</span>' : '<span style="color:#fcd34d;font-weight:600;">⚠ Unverified</span>'} <span style="color:#94a3b8;">• Lv.${currentProfile?.globalLevel || 1} • ${currentProfile?.totalXP || 0} XP • ${achCount} Achievements</span></div>
          </div>
          <button type="button" id="gf-fb-signout" style="padding:5px 10px;border-radius:8px;border:1px solid rgba(244,63,94,0.45);background:rgba(244,63,94,0.1);color:#fda4af;font-weight:700;font-size:11px;cursor:pointer;">Sign Out</button>
        </div>
        ${!currentUser.emailVerified ? '<div style="padding:10px;border-radius:10px;border:1px solid rgba(251,191,36,0.5);background:rgba(251,191,36,0.1);margin-bottom:12px;font-size:11px;"><div style="font-weight:700;color:#fde68a;margin-bottom:6px;">Email Verification Required</div><div style="display:flex;gap:8px;"><button type="button" id="gf-fb-resend" style="padding:6px 10px;border-radius:8px;border:none;background:#fbbf24;color:#0f172a;font-weight:700;font-size:11px;cursor:pointer;">Resend Verification Email</button><button type="button" id="gf-fb-refresh" style="padding:6px 10px;border-radius:8px;border:1px solid rgba(251,191,36,0.5);background:none;color:#fde68a;font-size:11px;cursor:pointer;">Refresh Status</button></div></div>' : ''}
      `;

    modal.innerHTML = `
      <div style="width:100%;max-width:440px;max-height:88vh;overflow-y:auto;border-radius:16px;border:1px solid rgba(251,191,36,0.35);background:#0f1222;color:#f1f5f9;padding:20px;box-shadow:0 0 50px rgba(0,0,0,0.85);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <div>
            <div style="font-size:10px;letter-spacing:0.2em;color:#fbbf24;font-weight:700;">UNIFIED 6-WORLD FIREBASE ACCOUNT</div>
            <div style="font-size:18px;font-weight:800;color:#fff;">✦ Glimmer Pass</div>
          </div>
          <button type="button" id="gf-fb-close" style="background:none;border:none;color:#94a3b8;font-size:20px;cursor:pointer;">×</button>
        </div>
        ${authSection}
        ${statusMsg ? `<div style="margin-bottom:10px;font-size:12px;color:#6ee7b7;">${statusMsg}</div>` : ''}
        ${errorMsg ? `<div style="margin-bottom:10px;font-size:12px;color:#fda4af;">${errorMsg}</div>` : ''}
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.12em;color:#94a3b8;margin-bottom:8px;">Cross-World Milestone Quests</div>
        ${questsHtml}
      </div>
    `;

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
          statusMsg = 'Signed in to Glimmer Pass.';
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
  let unsubQ = null;
  let unsubA = null;
  onAuthStateChanged(auth, async (user) => {
    unsubP?.(); unsubQ?.(); unsubA?.();
    currentUser = user;
    if (!user) {
      currentProfile = null;
      liveQuests = {};
      achCount = 0;
      setSharedSessionHint(null);
      updateBtnLabel();
      return;
    }
    setSharedSessionHint(user.uid);
    try { await ensureUserProfile(user); } catch (_) {}
    updateBtnLabel();
    unsubP = onSnapshot(doc(db, 'users', user.uid), (snap) => { currentProfile = snap.exists() ? snap.data() : null; }, () => {});
    unsubQ = onSnapshot(collection(db, 'users', user.uid, 'quests'), (snap) => {
      const next = {};
      snap.forEach((d) => { next[d.id] = d.data(); });
      liveQuests = next;
      updateBtnLabel();
    }, () => {});
    unsubA = onSnapshot(collection(db, 'users', user.uid, 'achievements'), (snap) => { achCount = snap.size; }, () => {});
  });
}
