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
  getDocs,
  collection,
  query,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  increment,
} from 'firebase/firestore';

export const WORLD_ID = 'mmorpg';

export const COUNTRIES = [
  { code: 'GLOBAL', name: 'International', flag: '🌍' },
  { code: 'SE', name: 'Sweden', flag: '🇸🇪' },
  { code: 'US', name: 'United States', flag: '🇺🇸' },
  { code: 'GB', name: 'United Kingdom', flag: '🇬🇧' },
  { code: 'DE', name: 'Germany', flag: '🇩🇪' },
  { code: 'FR', name: 'France', flag: '🇫🇷' },
  { code: 'CA', name: 'Canada', flag: '🇨🇦' },
  { code: 'AU', name: 'Australia', flag: '🇦🇺' },
  { code: 'JP', name: 'Japan', flag: '🇯🇵' },
  { code: 'KR', name: 'South Korea', flag: '🇰🇷' },
  { code: 'NO', name: 'Norway', flag: '🇳🇴' },
  { code: 'DK', name: 'Denmark', flag: '🇩🇰' },
  { code: 'FI', name: 'Finland', flag: '🇫🇮' },
  { code: 'NL', name: 'Netherlands', flag: '🇳🇱' },
  { code: 'PL', name: 'Poland', flag: '🇵🇱' },
  { code: 'BR', name: 'Brazil', flag: '🇧🇷' },
  { code: 'ES', name: 'Spain', flag: '🇪🇸' },
  { code: 'IT', name: 'Italy', flag: '🇮🇹' },
];

export const COUNTRY_MAP = Object.fromEntries(COUNTRIES.map((c) => [c.code, c]));

export const MMORPG_ACHIEVEMENTS = {
  mmorpg_first_zone_boss: {
    id: 'mmorpg_first_zone_boss',
    title: 'First Zone Boss',
    description: 'Vanquish your first Continental Zone Boss.',
    points: 50,
    tier: 'gold',
    icon: '⚔️',
  },
  mmorpg_first_siege_win: {
    id: 'mmorpg_first_siege_win',
    title: 'First Outpost Siege Win',
    description: 'Claim victory in an Outpost Siege or Shattered Shard battle.',
    points: 75,
    tier: 'gold',
    icon: '🏰',
  },
  mmorpg_level_10: {
    id: 'mmorpg_level_10',
    title: 'Level 10 Vanguard',
    description: 'Ascend your Champion to Level 10 in GlimmerFall Online.',
    points: 100,
    tier: 'gold',
    icon: '🛡️',
  },
  mmorpg_mythic_clear: {
    id: 'mmorpg_mythic_clear',
    title: 'Mythic Keystone Clear',
    description: 'Clear a Mythic Keystone Crypt before the timer expires.',
    points: 150,
    tier: 'mythic',
    icon: '🗝️',
  },
};

export function getCountryMeta(code) {
  const upper = String(code || 'GLOBAL').toUpperCase();
  return COUNTRY_MAP[upper] || COUNTRY_MAP.GLOBAL;
}

export function detectDefaultCountry() {
  try {
    const saved = localStorage.getItem('gf_country_code');
    if (saved && COUNTRY_MAP[saved.toUpperCase()]) return saved.toUpperCase();
    const lang = (navigator.language || navigator.languages?.[0] || '').toUpperCase();
    const region = lang.includes('-') ? lang.split('-').pop() : '';
    if (region && COUNTRY_MAP[region]) return region;
  } catch (_) {}
  return 'GLOBAL';
}

export function saveCountryCode(code) {
  const safe = COUNTRY_MAP[String(code || '').toUpperCase()] ? String(code).toUpperCase() : 'GLOBAL';
  try {
    localStorage.setItem('gf_country_code', safe);
  } catch (_) {}
  return safe;
}

export function computeMmorpgScore({ championLevel = 1, siegeRating = 1000, mythicClears = 0, bossKills = 0 } = {}) {
  const lvl = Math.max(1, Number(championLevel) || 1);
  const siege = Math.max(0, Number(siegeRating) || 0);
  const mythic = Math.max(0, Number(mythicClears) || 0);
  const bosses = Math.max(0, Number(bossKills) || 0);
  return Math.round(lvl * 120 + siege + mythic * 450 + bosses * 80);
}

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

export function setSharedSessionHint(uid) {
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

export async function ensureUserProfile(user) {
  const ref = doc(db, 'users', user.uid);
  const snap = await getDoc(ref);
  const countryCode = detectDefaultCountry();
  const base = {
    displayName: user.displayName || user.email?.split('@')[0] || 'Nexus Wanderer',
    email: user.email || '',
    emailVerified: Boolean(user.emailVerified),
    avatar: user.photoURL || '',
    lastSeenWorld: WORLD_ID,
    updatedAt: serverTimestamp(),
  };
  if (!snap.exists()) {
    await setDoc(
      ref,
      {
        ...base,
        countryCode,
        globalLevel: 1,
        totalXP: 0,
        currencies: { glimmer: 0, shards: 0 },
        createdAt: serverTimestamp(),
      },
      { merge: true }
    );
  } else {
    const existing = snap.data();
    await setDoc(
      ref,
      {
        ...base,
        ...(existing?.countryCode ? {} : { countryCode }),
      },
      { merge: true }
    );
  }
}

export async function unlockAchievement(achievementId, data = {}) {
  const uid = auth.currentUser?.uid;
  if (!uid || !auth.currentUser?.emailVerified) throw new Error('Verify email first.');
  const achRef = doc(db, 'users', uid, 'achievements', achievementId);
  const existing = await getDoc(achRef);
  if (existing.exists()) {
    return { alreadyUnlocked: true, achievementId };
  }
  const points = Number(data.points || 25);
  await setDoc(
    achRef,
    {
      achievementId,
      title: data.title || achievementId,
      description: data.description || '',
      worldId: data.worldId || WORLD_ID,
      tier: data.tier || 'gold',
      points,
      unlockedAt: serverTimestamp(),
    },
    { merge: true }
  );
  await setDoc(
    doc(db, 'users', uid),
    {
      totalXP: increment(points),
      lastSeenWorld: WORLD_ID,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return { alreadyUnlocked: false, achievementId };
}

export async function unlockMmorpgAchievement(achievementId) {
  const meta = MMORPG_ACHIEVEMENTS[achievementId];
  if (!meta) return { unlocked: false, reason: 'unknown' };
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return { unlocked: false, reason: 'unverified' };
  try {
    const res = await unlockAchievement(meta.id, {
      title: meta.title,
      description: meta.description,
      worldId: WORLD_ID,
      tier: meta.tier,
      points: meta.points,
    });
    return { unlocked: !res.alreadyUnlocked, meta };
  } catch (err) {
    return { unlocked: false, reason: err?.message || 'error' };
  }
}

export async function updateQuestProgress(questId, progress, target = 1) {
  const uid = auth.currentUser?.uid;
  if (!uid || !auth.currentUser?.emailVerified) throw new Error('Verify email first.');
  const completed = progress >= target;
  await setDoc(
    doc(db, 'users', uid, 'quests', questId),
    {
      questId,
      worldId: WORLD_ID,
      progress,
      target,
      status: completed ? 'completed' : progress > 0 ? 'in_progress' : 'available',
      ...(completed ? { completedAt: serverTimestamp() } : {}),
      rewardClaimed: false,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function publishMmorpgLeaderboard({
  displayName,
  countryCode,
  championLevel = 1,
  siegeRating = 1000,
  mythicClears = 0,
  bossKills = 0,
  faction = 'Solari',
} = {}) {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return null;

  const safeCountry = COUNTRY_MAP[String(countryCode || '').toUpperCase()]
    ? String(countryCode).toUpperCase()
    : detectDefaultCountry();
  const safeName = String(
    displayName || user.displayName || user.email?.split('@')[0] || 'Nexus Champion'
  ).slice(0, 32);
  const lvl = Math.max(1, Math.round(Number(championLevel) || 1));
  const siege = Math.max(0, Math.round(Number(siegeRating) || 1000));
  const mythic = Math.max(0, Math.round(Number(mythicClears) || 0));
  const bosses = Math.max(0, Math.round(Number(bossKills) || 0));
  const score = computeMmorpgScore({
    championLevel: lvl,
    siegeRating: siege,
    mythicClears: mythic,
    bossKills: bosses,
  });

  const payload = {
    uid: user.uid,
    displayName: safeName,
    countryCode: safeCountry,
    championLevel: lvl,
    siegeRating: siege,
    mythicClears: mythic,
    bossKills: bosses,
    faction: String(faction || 'Solari').slice(0, 24),
    score,
    worldId: WORLD_ID,
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'worlds', WORLD_ID, 'leaderboards', user.uid), payload, { merge: true });
  await setDoc(
    doc(db, 'users', user.uid, 'stats', WORLD_ID),
    {
      championLevel: lvl,
      siegeRating: siege,
      mythicClears: mythic,
      bossKills: bosses,
      faction: payload.faction,
      countryCode: safeCountry,
      score,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  await setDoc(
    doc(db, 'users', user.uid),
    { countryCode: safeCountry, lastSeenWorld: WORLD_ID, updatedAt: serverTimestamp() },
    { merge: true }
  );
  return payload;
}

export async function fetchMmorpgLeaderboard(limitCount = 50) {
  const q = query(
    collection(db, 'worlds', WORLD_ID, 'leaderboards'),
    orderBy('score', 'desc'),
    limit(Math.min(100, Math.max(1, Number(limitCount) || 50)))
  );
  const snap = await getDocs(q);
  const rows = [];
  snap.forEach((docSnap) => {
    const d = docSnap.data() || {};
    rows.push({
      uid: d.uid || docSnap.id,
      displayName: d.displayName || 'Nexus Champion',
      countryCode: String(d.countryCode || 'GLOBAL').toUpperCase(),
      championLevel: Number(d.championLevel || 1),
      siegeRating: Number(d.siegeRating || 1000),
      mythicClears: Number(d.mythicClears || 0),
      bossKills: Number(d.bossKills || 0),
      faction: d.faction || 'Solari',
      score: Number(d.score || 0),
    });
  });
  return rows;
}

export async function markCrossWorldRewardClaimed(rewardKey, extraInventoryDoc = null) {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  try {
    await setDoc(
      doc(db, 'users', user.uid, 'stats', WORLD_ID),
      {
        claimedCrossWorldRewards: { [rewardKey]: true },
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    if (extraInventoryDoc && extraInventoryDoc.id) {
      await setDoc(
        doc(db, 'users', user.uid, 'inventory', extraInventoryDoc.id),
        {
          ...extraInventoryDoc,
          worldId: WORLD_ID,
          grantedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (_) {}
}

export function initFirebaseAuth() {
  if (typeof window === 'undefined') return;
  window.glimmerFirebase = {
    auth,
    db,
    unlockAchievement,
    unlockMmorpgAchievement,
    updateQuestProgress,
    publishMmorpgLeaderboard,
    fetchMmorpgLeaderboard,
  };
}

// Re-export auth helpers for unified Glimmer Pass modal
export {
  signInWithPopup,
  signInWithRedirect,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  signInWithCustomToken,
  signOut,
  updateProfile,
  onAuthStateChanged,
};
