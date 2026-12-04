// Unified Glimmer Pass, International Top 50 Leaderboard, Cross-World Rewards & Firestore Achievements
import {
  auth,
  db,
  googleProvider,
  COUNTRIES,
  MMORPG_ACHIEVEMENTS,
  getCountryMeta,
  detectDefaultCountry,
  saveCountryCode,
  computeMmorpgScore,
  setSharedSessionHint,
  ensureUserProfile,
  unlockAchievement,
  unlockMmorpgAchievement,
  updateQuestProgress,
  publishMmorpgLeaderboard,
  fetchMmorpgLeaderboard,
  markCrossWorldRewardClaimed,
  signInWithPopup,
  signInWithRedirect,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  signInWithCustomToken,
  signOut,
  updateProfile,
  onAuthStateChanged,
} from './firebaseAuth.js';
import { doc, collection, onSnapshot } from 'firebase/firestore';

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

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getLocalClaimedRewards(uid) {
  try {
    const raw = localStorage.getItem(`gf_mmorpg_claimed_rewards_${uid || 'guest'}`);
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

function setLocalClaimedReward(uid, key) {
  try {
    const cur = getLocalClaimedRewards(uid);
    cur[key] = true;
    localStorage.setItem(`gf_mmorpg_claimed_rewards_${uid || 'guest'}`, JSON.stringify(cur));
  } catch (_) {}
}

function injectStylesOnce() {
  if (document.getElementById('gf-pass-lb-styles')) return;
  const style = document.createElement('style');
  style.id = 'gf-pass-lb-styles';
  style.textContent = `
    #gf-pass-dock {
      position: fixed;
      right: 16px;
      bottom: 16px;
      z-index: 660;
      display: flex;
      align-items: center;
      gap: 8px;
      font-family: Outfit, sans-serif;
    }
    #gf-pass-btn, #gf-lb-btn {
      padding: 8px 13px;
      border-radius: 999px;
      border: 1px solid rgba(251,191,36,0.55);
      background: rgba(18,14,36,0.95);
      color: #fde68a;
      font-family: Outfit, sans-serif;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      box-shadow: 0 4px 16px rgba(0,0,0,0.5);
      transition: transform 0.14s ease, border-color 0.14s ease, background 0.14s ease;
    }
    #gf-pass-btn:hover, #gf-lb-btn:hover {
      transform: translateY(-1px);
      border-color: #facc15;
      background: rgba(34,24,62,0.98);
    }
    #gf-toast-stack {
      position: fixed;
      top: 76px;
      right: 16px;
      z-index: 10020;
      display: flex;
      flex-direction: column;
      gap: 10px;
      pointer-events: none;
      max-width: 350px;
      font-family: Outfit, sans-serif;
    }
    .gf-golden-toast {
      pointer-events: auto;
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 12px 14px;
      border-radius: 14px;
      border: 1px solid rgba(250, 204, 21, 0.78);
      background: linear-gradient(135deg, rgba(30, 20, 48, 0.97), rgba(45, 29, 10, 0.96));
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.65), 0 0 22px rgba(250, 204, 21, 0.28);
      color: #fef3c7;
      animation: gfToastIn 0.28s ease-out;
    }
    @keyframes gfToastIn {
      from { opacity: 0; transform: translateX(22px) scale(0.96); }
      to { opacity: 1; transform: translateX(0) scale(1); }
    }
    @media (max-width: 640px) {
      #gf-pass-dock { right: 10px; bottom: 10px; gap: 6px; }
      #gf-pass-btn, #gf-lb-btn { padding: 7px 10px; font-size: 11px; }
      #gf-toast-stack { right: 10px; left: 10px; max-width: none; }
    }
  `;
  document.head.appendChild(style);
}

export function showGoldenToast(title, subtitle, icon = '✦') {
  if (typeof document === 'undefined') return;
  injectStylesOnce();
  let stack = document.getElementById('gf-toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'gf-toast-stack';
    document.body.appendChild(stack);
  }
  const el = document.createElement('div');
  el.className = 'gf-golden-toast';
  el.innerHTML = `
    <div style="font-size:22px;line-height:1;filter:drop-shadow(0 0 6px rgba(250,204,21,0.6));">${escapeHtml(icon)}</div>
    <div style="flex:1;min-width:0;">
      <div style="font-size:10px;letter-spacing:0.16em;text-transform:uppercase;color:#facc15;font-weight:800;">GlimmerFall Milestone</div>
      <div style="font-size:13px;font-weight:800;color:#fff;margin-top:2px;">${escapeHtml(title)}</div>
      <div style="font-size:11px;color:#fde68a;margin-top:3px;line-height:1.35;">${escapeHtml(subtitle)}</div>
    </div>
  `;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity 0.35s ease, transform 0.35s ease';
    el.style.opacity = '0';
    el.style.transform = 'translateX(18px)';
    setTimeout(() => el.remove(), 380);
  }, 6200);
}

function dispatchCrossWorldRewardToGame(rewardKey) {
  if (typeof window === 'undefined') return;
  if (typeof window.gfGrantCrossWorldReward === 'function') {
    window.gfGrantCrossWorldReward(rewardKey);
  } else {
    window.__gfPendingCrossWorldRewards = window.__gfPendingCrossWorldRewards || [];
    if (!window.__gfPendingCrossWorldRewards.includes(rewardKey)) {
      window.__gfPendingCrossWorldRewards.push(rewardKey);
    }
  }
}

export function initGlimmerPassWidget() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (document.getElementById('gf-pass-btn')) return;

  injectStylesOnce();

  try {
    const params = new URLSearchParams(window.location.search);
    const sso = params.get('gf_sso');
    if (sso) {
      params.delete('gf_sso');
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${params.toString() ? '?' + params.toString() : ''}${window.location.hash}`
      );
      signInWithCustomToken(auth, sso).catch(() => {});
    }
  } catch (_) {}

  window.glimmerFirebase = {
    auth,
    db,
    unlockAchievement,
    unlockMmorpgAchievement,
    updateQuestProgress,
    publishMmorpgLeaderboard,
    fetchMmorpgLeaderboard,
  };

  // Unified Bottom-Right Dock (never overlaps top #gf-nexus-floating-btn)
  const dock = document.createElement('div');
  dock.id = 'gf-pass-dock';

  const lbBtn = document.createElement('button');
  lbBtn.id = 'gf-lb-btn';
  lbBtn.type = 'button';
  lbBtn.textContent = '🏆 Top 50';

  const btn = document.createElement('button');
  btn.id = 'gf-pass-btn';
  btn.type = 'button';
  btn.textContent = '✦ Glimmer Pass';

  dock.appendChild(lbBtn);
  dock.appendChild(btn);
  document.body.appendChild(dock);

  const modal = document.createElement('div');
  modal.id = 'gf-pass-modal';
  modal.style.cssText =
    'position:fixed;inset:0;z-index:9996;background:rgba(0,0,0,0.82);backdrop-filter:blur(6px);display:none;align-items:center;justify-content:center;padding:16px;font-family:Outfit,sans-serif;';
  document.body.appendChild(modal);

  const lbModal = document.createElement('div');
  lbModal.id = 'gf-lb-modal';
  lbModal.style.cssText =
    'position:fixed;inset:0;z-index:9997;background:rgba(0,0,0,0.84);backdrop-filter:blur(6px);display:none;align-items:center;justify-content:center;padding:16px;font-family:Outfit,sans-serif;';
  document.body.appendChild(lbModal);

  let currentUser = null;
  let currentProfile = null;
  let currentMmorpgStatsDoc = null;
  let liveQuests = {};
  let liveAchievements = {};
  let selectedCountry = detectDefaultCountry();
  let mode = 'login';
  let statusMsg = '';
  let errorMsg = '';

  // Leaderboard state
  let lbTab = 'global'; // 'global' | 'country'
  let lbRows = [];
  let lbLoading = false;
  let lbError = '';
  let lbLastFetchedAt = 0;

  // Latest local MMORPG stats reported by client/game.js
  let latestLocalStats = {
    displayName: '',
    championLevel: 1,
    siegeRating: 1000,
    mythicClears: 0,
    bossKills: 0,
    faction: 'Solari',
  };
  let lastPublishedSignature = '';
  let lastPublishTs = 0;
  let publishTimer = null;
  const sessionAwardedRewards = new Set();
  const sessionUnlockedAchIds = new Set();

  function updateBtnLabel() {
    if (!currentUser) {
      btn.textContent = '✦ Glimmer Pass';
      return;
    }
    const done = CANONICAL_QUESTS.filter((q) => liveQuests[q.id]?.status === 'completed').length;
    btn.textContent = `✦ Glimmer Pass (${done}/${CANONICAL_QUESTS.length})`;
  }

  function getEffectiveDisplayName() {
    return (
      latestLocalStats.displayName ||
      currentProfile?.displayName ||
      currentUser?.displayName ||
      currentUser?.email?.split('@')[0] ||
      'Nexus Champion'
    );
  }

  function scheduleLeaderboardPublish(force = false) {
    if (!currentUser || !currentUser.emailVerified) return;
    const payload = {
      displayName: getEffectiveDisplayName(),
      countryCode: selectedCountry,
      championLevel: Math.max(
        Number(latestLocalStats.championLevel || 1),
        Number(currentMmorpgStatsDoc?.championLevel || 1)
      ),
      siegeRating: Math.max(
        Number(latestLocalStats.siegeRating || 1000),
        Number(currentMmorpgStatsDoc?.siegeRating || 1000)
      ),
      mythicClears: Math.max(
        Number(latestLocalStats.mythicClears || 0),
        Number(currentMmorpgStatsDoc?.mythicClears || 0)
      ),
      bossKills: Math.max(
        Number(latestLocalStats.bossKills || 0),
        Number(currentMmorpgStatsDoc?.bossKills || 0)
      ),
      faction: latestLocalStats.faction || currentMmorpgStatsDoc?.faction || 'Solari',
    };
    const sig = JSON.stringify(payload);
    if (!force && sig === lastPublishedSignature) return;

    const now = Date.now();
    const delay = force ? 150 : Math.max(250, 6000 - (now - lastPublishTs));
    if (publishTimer) clearTimeout(publishTimer);
    publishTimer = setTimeout(async () => {
      publishTimer = null;
      try {
        await publishMmorpgLeaderboard(payload);
        lastPublishedSignature = sig;
        lastPublishTs = Date.now();
      } catch (_) {}
    }, delay);
  }

  function evaluateCrossWorldRewards() {
    if (!currentUser) return;
    const uid = currentUser.uid;
    const localClaimed = getLocalClaimedRewards(uid);
    const cloudClaimed = currentMmorpgStatsDoc?.claimedCrossWorldRewards || {};

    // 1. TCG Arena Victory -> Emberwing Companion Pet
    const tcgDone = liveQuests.tcg_arena_win?.status === 'completed';
    if (tcgDone && !localClaimed.emberwing && !cloudClaimed.emberwing && !sessionAwardedRewards.has(`${uid}:emberwing`)) {
      sessionAwardedRewards.add(`${uid}:emberwing`);
      setLocalClaimedReward(uid, 'emberwing');
      dispatchCrossWorldRewardToGame('emberwing');
      markCrossWorldRewardClaimed('emberwing', {
        id: 'pet_emberwing',
        name: 'Emberwing Companion Pet',
        category: 'companion',
        sourceQuest: 'tcg_arena_win',
      });
      showGoldenToast(
        'Emberwing Companion Pet Unlocked!',
        'Cross-World Reward from www.glimmerfalltcg.com Arena Victory has joined your MMORPG roster!',
        '🔥'
      );
    }

    // 2. Crypts Floor 3 Clear -> +500 Glimmer
    const cryptsDone = liveQuests.crypts_floor3_clear?.status === 'completed';
    if (
      cryptsDone &&
      !localClaimed.crypts_500_glimmer &&
      !cloudClaimed.crypts_500_glimmer &&
      !sessionAwardedRewards.has(`${uid}:crypts_500_glimmer`)
    ) {
      sessionAwardedRewards.add(`${uid}:crypts_500_glimmer`);
      setLocalClaimedReward(uid, 'crypts_500_glimmer');
      dispatchCrossWorldRewardToGame('crypts_500_glimmer');
      markCrossWorldRewardClaimed('crypts_500_glimmer');
      showGoldenToast(
        '+500 Glimmer Granted!',
        'Cross-World Reward from www.crypts.glimmerfall.online Floor 3 Clear added to your champion!',
        '✦'
      );
    }
  }

  async function triggerFirestoreAchievement(achievementId) {
    if (!MMORPG_ACHIEVEMENTS[achievementId]) return;
    if (!currentUser || !currentUser.emailVerified) return;
    const key = `${currentUser.uid}:${achievementId}`;
    if (liveAchievements[achievementId] || sessionUnlockedAchIds.has(key)) return;
    sessionUnlockedAchIds.add(key);

    const res = await unlockMmorpgAchievement(achievementId);
    if (res?.unlocked && res.meta) {
      showGoldenToast(
        `Achievement Unlocked: ${res.meta.title}`,
        `${res.meta.description} (+${res.meta.points} Glimmer Pass XP)`,
        res.meta.icon || '🏆'
      );
    }
  }

  async function handleMmorpgEvent(detail) {
    if (!detail || !detail.type) return;
    if (detail.stats) {
      latestLocalStats = { ...latestLocalStats, ...detail.stats };
      scheduleLeaderboardPublish(false);
    }
    switch (detail.type) {
      case 'zone_boss_killed':
        await triggerFirestoreAchievement('mmorpg_first_zone_boss');
        break;
      case 'siege_win':
        await triggerFirestoreAchievement('mmorpg_first_siege_win');
        scheduleLeaderboardPublish(true);
        break;
      case 'level_reached':
        if (Number(detail.level || latestLocalStats.championLevel || 1) >= 10) {
          await triggerFirestoreAchievement('mmorpg_level_10');
        }
        break;
      case 'mythic_clear':
        await triggerFirestoreAchievement('mmorpg_mythic_clear');
        scheduleLeaderboardPublish(true);
        break;
      default:
        break;
    }
  }

  window.addEventListener('gf-mmorpg-event', (ev) => {
    handleMmorpgEvent(ev?.detail);
  });

  async function refreshLeaderboard(force = false) {
    if (lbLoading) return;
    if (!force && lbRows.length > 0 && Date.now() - lbLastFetchedAt < 10000) {
      renderLeaderboardModal();
      return;
    }
    lbLoading = true;
    lbError = '';
    renderLeaderboardModal();
    try {
      lbRows = await fetchMmorpgLeaderboard(50);
      lbLastFetchedAt = Date.now();
    } catch (err) {
      lbError = err?.message || 'Unable to load leaderboard right now.';
    } finally {
      lbLoading = false;
      renderLeaderboardModal();
    }
  }

  function renderLeaderboardModal() {
    const myCountryMeta = getCountryMeta(selectedCountry);
    const filteredRows =
      lbTab === 'country'
        ? lbRows.filter((r) => String(r.countryCode || 'GLOBAL').toUpperCase() === selectedCountry)
        : lbRows;

    const countryOptionsHtml = COUNTRIES.map(
      (c) =>
        `<option value="${c.code}" ${c.code === selectedCountry ? 'selected' : ''}>${c.flag} ${escapeHtml(c.name)}</option>`
    ).join('');

    const rowsHtml = lbLoading
      ? `<div style="padding:28px;text-align:center;color:#94a3b8;font-size:13px;">Loading Top 50 International Champions...</div>`
      : lbError
      ? `<div style="padding:20px;text-align:center;color:#fda4af;font-size:12px;">${escapeHtml(lbError)}</div>`
      : filteredRows.length === 0
      ? `<div style="padding:28px;text-align:center;color:#94a3b8;font-size:12px;">${
          lbTab === 'country'
            ? `No verified champions ranked yet for ${myCountryMeta.flag} ${escapeHtml(myCountryMeta.name)}. Claim the #1 spot!`
            : 'No verified champions ranked yet. Sign in with Glimmer Pass to claim #1!'
        }</div>`
      : filteredRows
          .map((row, idx) => {
            const rank = idx + 1;
            const rankBadge =
              rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`;
            const cMeta = getCountryMeta(row.countryCode);
            const isMe = currentUser && row.uid === currentUser.uid;
            return `
              <tr style="border-bottom:1px solid rgba(148,163,184,0.12);background:${
                isMe ? 'rgba(250,204,21,0.12)' : 'transparent'
              };">
                <td style="padding:9px 8px;font-weight:800;color:${
                  rank <= 3 ? '#facc15' : '#cbd5e1'
                };white-space:nowrap;">${rankBadge}</td>
                <td style="padding:9px 8px;">
                  <div style="display:flex;align-items:center;gap:6px;">
                    <span title="${escapeHtml(cMeta.name)}">${cMeta.flag}</span>
                    <span style="font-weight:700;color:${isMe ? '#fde68a' : '#f8fafc'};">${escapeHtml(
                      row.displayName
                    )}${isMe ? ' (You)' : ''}</span>
                  </div>
                  <div style="font-size:10px;color:#94a3b8;">${escapeHtml(row.faction || 'Solari')}</div>
                </td>
                <td style="padding:9px 6px;text-align:center;color:#e2e8f0;font-weight:700;">Lv.${row.championLevel}</td>
                <td style="padding:9px 6px;text-align:center;color:#7dd3fc;font-weight:700;">${row.siegeRating}</td>
                <td style="padding:9px 6px;text-align:center;color:#c084fc;font-weight:700;">${row.mythicClears}</td>
                <td style="padding:9px 8px;text-align:right;color:#facc15;font-weight:800;">${row.score.toLocaleString()}</td>
              </tr>
            `;
          })
          .join('');

    const myGlobalIdx = currentUser ? lbRows.findIndex((r) => r.uid === currentUser.uid) : -1;
    const myLocalScore = computeMmorpgScore(latestLocalStats);
    const pinnedFooterHtml =
      currentUser && currentUser.emailVerified
        ? `
          <div style="margin-top:12px;padding:11px 13px;border-radius:12px;border:1px solid rgba(250,204,21,0.38);background:rgba(250,204,21,0.08);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
            <div>
              <div style="font-size:10px;letter-spacing:0.14em;text-transform:uppercase;color:#facc15;font-weight:800;">Your International Rank</div>
              <div style="font-size:13px;font-weight:800;color:#fff;margin-top:2px;">
                ${myCountryMeta.flag} ${escapeHtml(getEffectiveDisplayName())} · ${
                  myGlobalIdx >= 0 ? `Global #${myGlobalIdx + 1}` : 'Publishing...'
                }
              </div>
              <div style="font-size:11px;color:#cbd5e1;margin-top:2px;">
                Lv.${latestLocalStats.championLevel} · Siege ${latestLocalStats.siegeRating} · Mythic ${latestLocalStats.mythicClears} · Score ${myLocalScore.toLocaleString()}
              </div>
            </div>
            <button type="button" id="gf-lb-sync-now" style="padding:7px 11px;border-radius:8px;border:none;background:linear-gradient(90deg,#f59e0b,#facc15);color:#0f172a;font-weight:800;font-size:11px;cursor:pointer;">Publish Now</button>
          </div>
        `
        : `
          <div style="margin-top:12px;padding:11px 13px;border-radius:12px;border:1px solid rgba(148,163,184,0.28);background:rgba(15,23,42,0.75);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
            <div style="font-size:11px;color:#cbd5e1;">
              ${
                currentUser
                  ? 'Verify your Glimmer Pass email to publish your Champion to the International Top 50.'
                  : 'Playing in Guest Mode. Sign in with Glimmer Pass to rank internationally!'
              }
            </div>
            <button type="button" id="gf-lb-open-pass" style="padding:7px 11px;border-radius:8px;border:none;background:linear-gradient(90deg,#f59e0b,#facc15);color:#0f172a;font-weight:800;font-size:11px;cursor:pointer;">${
              currentUser ? 'Verify Account' : 'Sign In / Register'
            }</button>
          </div>
        `;

    lbModal.innerHTML = `
      <div style="width:100%;max-width:640px;max-height:88vh;display:flex;flex-direction:column;border-radius:16px;border:1px solid rgba(251,191,36,0.4);background:#0d101f;color:#f1f5f9;padding:18px;box-shadow:0 0 55px rgba(0,0,0,0.88);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <div>
            <div style="font-size:10px;letter-spacing:0.2em;color:#fbbf24;font-weight:700;">WWW.GLIMMERFALL.ONLINE · LIVE FIRESTORE RANKINGS</div>
            <div style="font-size:19px;font-weight:800;color:#fff;">🏆 Top 50 International Leaderboard</div>
          </div>
          <button type="button" id="gf-lb-close" style="background:none;border:none;color:#94a3b8;font-size:22px;cursor:pointer;line-height:1;">×</button>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          <div style="display:flex;gap:6px;">
            <button type="button" id="gf-lb-tab-global" style="padding:7px 13px;border-radius:999px;border:1px solid ${
              lbTab === 'global' ? '#facc15' : 'rgba(148,163,184,0.28)'
            };background:${
              lbTab === 'global' ? 'rgba(250,204,21,0.18)' : 'rgba(15,23,42,0.7)'
            };color:${lbTab === 'global' ? '#fde68a' : '#cbd5e1'};font-weight:700;font-size:12px;cursor:pointer;">🌍 Global Top 50</button>
            <button type="button" id="gf-lb-tab-country" style="padding:7px 13px;border-radius:999px;border:1px solid ${
              lbTab === 'country' ? '#facc15' : 'rgba(148,163,184,0.28)'
            };background:${
              lbTab === 'country' ? 'rgba(250,204,21,0.18)' : 'rgba(15,23,42,0.7)'
            };color:${lbTab === 'country' ? '#fde68a' : '#cbd5e1'};font-weight:700;font-size:12px;cursor:pointer;">${myCountryMeta.flag} My Country</button>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <select id="gf-lb-country-select" style="padding:6px 9px;border-radius:8px;border:1px solid rgba(255,255,255,0.18);background:#14192d;color:#f8fafc;font-size:11px;font-weight:600;cursor:pointer;">
              ${countryOptionsHtml}
            </select>
            <button type="button" id="gf-lb-refresh" style="padding:6px 10px;border-radius:8px;border:1px solid rgba(148,163,184,0.3);background:rgba(15,23,42,0.8);color:#e2e8f0;font-size:11px;font-weight:700;cursor:pointer;">↻ Refresh</button>
          </div>
        </div>

        <div style="flex:1;overflow-y:auto;border-radius:12px;border:1px solid rgba(148,163,184,0.18);background:rgba(15,23,42,0.6);">
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead>
              <tr style="border-bottom:1px solid rgba(148,163,184,0.2);background:rgba(30,41,59,0.7);color:#94a3b8;font-size:10px;text-transform:uppercase;letter-spacing:0.08em;">
                <th style="padding:8px;text-align:left;">Rank</th>
                <th style="padding:8px;text-align:left;">Champion</th>
                <th style="padding:8px;text-align:center;">Level</th>
                <th style="padding:8px;text-align:center;">Siege</th>
                <th style="padding:8px;text-align:center;">Mythic</th>
                <th style="padding:8px;text-align:right;">Score</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </div>

        ${pinnedFooterHtml}
      </div>
    `;

    lbModal.querySelector('#gf-lb-close')?.addEventListener('click', () => {
      lbModal.style.display = 'none';
    });
    lbModal.querySelector('#gf-lb-tab-global')?.addEventListener('click', () => {
      lbTab = 'global';
      renderLeaderboardModal();
    });
    lbModal.querySelector('#gf-lb-tab-country')?.addEventListener('click', () => {
      lbTab = 'country';
      renderLeaderboardModal();
    });
    lbModal.querySelector('#gf-lb-country-select')?.addEventListener('change', (e) => {
      selectedCountry = saveCountryCode(e.target.value);
      scheduleLeaderboardPublish(true);
      renderLeaderboardModal();
    });
    lbModal.querySelector('#gf-lb-refresh')?.addEventListener('click', () => {
      refreshLeaderboard(true);
    });
    lbModal.querySelector('#gf-lb-sync-now')?.addEventListener('click', async () => {
      scheduleLeaderboardPublish(true);
      setTimeout(() => refreshLeaderboard(true), 650);
    });
    lbModal.querySelector('#gf-lb-open-pass')?.addEventListener('click', () => {
      lbModal.style.display = 'none';
      renderModal();
      modal.style.display = 'flex';
    });
  }

  function openLeaderboard() {
    lbModal.style.display = 'flex';
    refreshLeaderboard(false);
  }

  function renderModal() {
    const localClaimed = currentUser ? getLocalClaimedRewards(currentUser.uid) : {};
    const cloudClaimed = currentMmorpgStatsDoc?.claimedCrossWorldRewards || {};

    const questsHtml = CANONICAL_QUESTS.map((q) => {
      const done = liveQuests[q.id]?.status === 'completed';
      const isRewardClaimed =
        (q.id === 'tcg_arena_win' && (localClaimed.emberwing || cloudClaimed.emberwing)) ||
        (q.id === 'crypts_floor3_clear' &&
          (localClaimed.crypts_500_glimmer || cloudClaimed.crypts_500_glimmer));
      return `
        <div style="border-radius:12px;border:1px solid ${
          done ? 'rgba(16,185,129,0.45)' : 'rgba(148,163,184,0.22)'
        };background:${done ? 'rgba(6,78,59,0.2)' : 'rgba(15,23,42,0.7)'};padding:11px;margin-bottom:8px;">
          <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;color:#f8fafc;">
            <span>${done ? '✅' : '✦'} ${q.title}</span>
            <span style="color:${done ? '#34d399' : '#94a3b8'};">${
              isRewardClaimed ? 'Claimed in MMORPG ✓' : done ? 'Completed' : 'In Progress'
            }</span>
          </div>
          <div style="font-size:11px;color:#cbd5e1;margin-top:4px;">${q.description}</div>
          <div style="display:flex;justify-content:space-between;margin-top:6px;font-size:11px;">
            <span style="color:#fcd34d;">Reward: ${q.rewardLabel}</span>
            <a href="${q.url}" target="_blank" rel="noopener noreferrer" style="color:#7dd3fc;font-weight:600;text-decoration:none;">Open →</a>
          </div>
        </div>
      `;
    }).join('');

    const achListHtml = Object.values(MMORPG_ACHIEVEMENTS)
      .map((ach) => {
        const unlocked = Boolean(liveAchievements[ach.id]);
        return `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:10px;border:1px solid ${
            unlocked ? 'rgba(250,204,21,0.45)' : 'rgba(148,163,184,0.18)'
          };background:${unlocked ? 'rgba(250,204,21,0.1)' : 'rgba(15,23,42,0.6)'};margin-bottom:6px;">
            <div style="display:flex;align-items:center;gap:8px;">
              <span style="font-size:16px;">${ach.icon}</span>
              <div>
                <div style="font-size:12px;font-weight:700;color:${unlocked ? '#fde68a' : '#e2e8f0'};">${escapeHtml(
                  ach.title
                )}</div>
                <div style="font-size:10px;color:#94a3b8;">${escapeHtml(ach.description)}</div>
              </div>
            </div>
            <span style="font-size:10px;font-weight:800;white-space:nowrap;color:${
              unlocked ? '#34d399' : '#64748b'
            };">${unlocked ? `✓ +${ach.points} XP` : `+${ach.points} XP`}</span>
          </div>
        `;
      })
      .join('');

    const achCount = Object.keys(liveAchievements).length;
    const countryMeta = getCountryMeta(selectedCountry);

    const authSection = !currentUser
      ? `
        <div style="border-radius:12px;border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.02);padding:14px;margin-bottom:14px;">
          <button type="button" id="gf-fb-google" style="width:100%;padding:10px;border-radius:10px;border:none;background:#fff;color:#0f172a;font-weight:800;font-size:12px;cursor:pointer;margin-bottom:10px;">Continue with Google</button>
          <div style="text-align:center;font-size:10px;color:#64748b;margin-bottom:10px;">OR EMAIL &amp; PASSWORD</div>
          <form id="gf-fb-form" style="display:flex;flex-direction:column;gap:8px;">
            ${
              mode === 'register'
                ? '<input id="gf-fb-name" type="text" placeholder="Display Name" style="padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.15);background:rgba(0,0,0,0.5);color:#fff;font-size:12px;" />'
                : ''
            }
            <input id="gf-fb-email" type="email" required placeholder="Email address" style="padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.15);background:rgba(0,0,0,0.5);color:#fff;font-size:12px;" />
            <input id="gf-fb-pass" type="password" required minlength="6" placeholder="Password (min 6 chars)" style="padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.15);background:rgba(0,0,0,0.5);color:#fff;font-size:12px;" />
            <button type="submit" style="padding:9px;border-radius:8px;border:none;background:linear-gradient(90deg,#f59e0b,#facc15);color:#0f172a;font-weight:800;font-size:12px;cursor:pointer;">${
              mode === 'register' ? 'Create Account & Verify Email' : 'Sign In'
            }</button>
          </form>
          <button type="button" id="gf-fb-toggle" style="width:100%;margin-top:8px;background:none;border:none;color:#fcd34d;font-size:11px;cursor:pointer;">${
            mode === 'login'
              ? 'New to GlimmerFall? Create a Glimmer Pass account'
              : 'Already have a Glimmer Pass? Sign in'
          }</button>
        </div>
      `
      : `
        <div style="border-radius:12px;border:1px solid rgba(16,185,129,0.35);background:rgba(6,78,59,0.25);padding:12px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div>
            <div style="font-size:12px;font-weight:700;color:#fde68a;">${countryMeta.flag} ${escapeHtml(
              currentProfile?.displayName || currentUser.displayName || currentUser.email
            )}</div>
            <div style="font-size:11px;color:#94a3b8;">${escapeHtml(currentUser.email || '')}</div>
            <div style="font-size:11px;margin-top:3px;">${
              currentUser.emailVerified
                ? '<span style="color:#6ee7b7;font-weight:600;">✓ Verified</span>'
                : '<span style="color:#fcd34d;font-weight:600;">⚠ Unverified</span>'
            } <span style="color:#94a3b8;">• Lv.${currentProfile?.globalLevel || 1} • ${
              currentProfile?.totalXP || 0
            } XP • ${achCount} Achievements</span></div>
          </div>
          <button type="button" id="gf-fb-signout" style="padding:5px 10px;border-radius:8px;border:1px solid rgba(244,63,94,0.45);background:rgba(244,63,94,0.1);color:#fda4af;font-weight:700;font-size:11px;cursor:pointer;">Sign Out</button>
        </div>
        ${
          !currentUser.emailVerified
            ? '<div style="padding:10px;border-radius:10px;border:1px solid rgba(251,191,36,0.5);background:rgba(251,191,36,0.1);margin-bottom:12px;font-size:11px;"><div style="font-weight:700;color:#fde68a;margin-bottom:6px;">Email Verification Required</div><div style="display:flex;gap:8px;"><button type="button" id="gf-fb-resend" style="padding:6px 10px;border-radius:8px;border:none;background:#fbbf24;color:#0f172a;font-weight:700;font-size:11px;cursor:pointer;">Resend Verification Email</button><button type="button" id="gf-fb-refresh" style="padding:6px 10px;border-radius:8px;border:1px solid rgba(251,191,36,0.5);background:none;color:#fde68a;font-size:11px;cursor:pointer;">Refresh Status</button></div></div>'
            : ''
        }
      `;

    modal.innerHTML = `
      <div style="width:100%;max-width:460px;max-height:88vh;overflow-y:auto;border-radius:16px;border:1px solid rgba(251,191,36,0.35);background:#0f1222;color:#f1f5f9;padding:20px;box-shadow:0 0 50px rgba(0,0,0,0.85);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <div>
            <div style="font-size:10px;letter-spacing:0.2em;color:#fbbf24;font-weight:700;">UNIFIED 6-WORLD FIREBASE ACCOUNT</div>
            <div style="font-size:18px;font-weight:800;color:#fff;">✦ Glimmer Pass</div>
          </div>
          <button type="button" id="gf-fb-close" style="background:none;border:none;color:#94a3b8;font-size:20px;cursor:pointer;">×</button>
        </div>
        ${authSection}
        <button type="button" id="gf-pass-open-lb" style="width:100%;padding:9px 12px;border-radius:10px;border:1px solid rgba(250,204,21,0.45);background:rgba(250,204,21,0.12);color:#fde68a;font-weight:800;font-size:12px;cursor:pointer;margin-bottom:12px;">
          🏆 Open Top 50 International Leaderboard
        </button>
        ${statusMsg ? `<div style="margin-bottom:10px;font-size:12px;color:#6ee7b7;">${escapeHtml(statusMsg)}</div>` : ''}
        ${errorMsg ? `<div style="margin-bottom:10px;font-size:12px;color:#fda4af;">${escapeHtml(errorMsg)}</div>` : ''}
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.12em;color:#94a3b8;margin-bottom:8px;">Cross-World Milestone Quests</div>
        ${questsHtml}
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.12em;color:#94a3b8;margin:14px 0 8px;">MMORPG Persistent Achievements</div>
        ${achListHtml}
      </div>
    `;

    modal.querySelector('#gf-fb-close')?.addEventListener('click', () => {
      modal.style.display = 'none';
    });
    modal.querySelector('#gf-pass-open-lb')?.addEventListener('click', () => {
      modal.style.display = 'none';
      openLeaderboard();
    });
    modal.querySelector('#gf-fb-toggle')?.addEventListener('click', () => {
      mode = mode === 'login' ? 'register' : 'login';
      statusMsg = '';
      errorMsg = '';
      renderModal();
    });
    modal.querySelector('#gf-fb-google')?.addEventListener('click', async () => {
      try {
        const cred = await signInWithPopup(auth, googleProvider);
        await ensureUserProfile(cred.user);
        statusMsg = 'Signed in with Google.';
        errorMsg = '';
      } catch (e) {
        if (e?.code === 'auth/popup-blocked') {
          await signInWithRedirect(auth, googleProvider);
          return;
        }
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
      try {
        await sendEmailVerification(auth.currentUser);
        statusMsg = 'Verification email resent!';
        errorMsg = '';
      } catch (err) {
        errorMsg = err?.message || 'Failed to resend.';
      }
      renderModal();
    });
    modal.querySelector('#gf-fb-refresh')?.addEventListener('click', async () => {
      try {
        await auth.currentUser.reload();
        currentUser = auth.currentUser;
        if (currentUser.emailVerified) {
          await ensureUserProfile(currentUser);
          scheduleLeaderboardPublish(true);
        }
        statusMsg = currentUser.emailVerified ? 'Email verified!' : 'Not verified yet.';
        errorMsg = '';
      } catch (err) {
        errorMsg = err?.message || 'Refresh failed.';
      }
      renderModal();
    });
    modal.querySelector('#gf-fb-signout')?.addEventListener('click', async () => {
      setSharedSessionHint(null);
      await signOut(auth);
      statusMsg = 'Signed out.';
      renderModal();
    });
  }

  btn.addEventListener('click', () => {
    renderModal();
    modal.style.display = 'flex';
  });
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.style.display = 'none';
  });
  lbBtn.addEventListener('click', () => {
    openLeaderboard();
  });
  lbModal.addEventListener('click', (e) => {
    if (e.target === lbModal) lbModal.style.display = 'none';
  });

  window.gfMmorpgSync = {
    openLeaderboard,
    showGoldenToast,
    reportStats(stats) {
      if (!stats) return;
      latestLocalStats = { ...latestLocalStats, ...stats };
      if (Number(latestLocalStats.championLevel || 1) >= 10) {
        triggerFirestoreAchievement('mmorpg_level_10');
      }
      if (Number(latestLocalStats.bossKills || 0) >= 1) {
        triggerFirestoreAchievement('mmorpg_first_zone_boss');
      }
      if (Number(latestLocalStats.mythicClears || 0) >= 1) {
        triggerFirestoreAchievement('mmorpg_mythic_clear');
      }
      scheduleLeaderboardPublish(false);
    },
    reportEvent(detail) {
      handleMmorpgEvent(detail);
    },
  };

  let unsubP = null;
  let unsubQ = null;
  let unsubA = null;
  let unsubS = null;
  onAuthStateChanged(auth, async (user) => {
    unsubP?.();
    unsubQ?.();
    unsubA?.();
    unsubS?.();
    currentUser = user;
    if (!user) {
      currentProfile = null;
      currentMmorpgStatsDoc = null;
      liveQuests = {};
      liveAchievements = {};
      lastPublishedSignature = '';
      setSharedSessionHint(null);
      updateBtnLabel();
      return;
    }
    setSharedSessionHint(user.uid);
    try {
      await ensureUserProfile(user);
    } catch (_) {}
    updateBtnLabel();

    unsubP = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        currentProfile = snap.exists() ? snap.data() : null;
        if (currentProfile?.countryCode && !localStorage.getItem('gf_country_code')) {
          selectedCountry = saveCountryCode(currentProfile.countryCode);
        }
        if (modal.style.display === 'flex') renderModal();
      },
      () => {}
    );

    unsubS = onSnapshot(
      doc(db, 'users', user.uid, 'stats', 'mmorpg'),
      (snap) => {
        currentMmorpgStatsDoc = snap.exists() ? snap.data() : null;
        evaluateCrossWorldRewards();
        if (user.emailVerified) scheduleLeaderboardPublish(false);
      },
      () => {}
    );

    unsubQ = onSnapshot(
      collection(db, 'users', user.uid, 'quests'),
      (snap) => {
        const next = {};
        snap.forEach((d) => {
          next[d.id] = d.data();
        });
        liveQuests = next;
        updateBtnLabel();
        evaluateCrossWorldRewards();
        if (modal.style.display === 'flex') renderModal();
      },
      () => {}
    );

    unsubA = onSnapshot(
      collection(db, 'users', user.uid, 'achievements'),
      (snap) => {
        const next = {};
        snap.forEach((d) => {
          next[d.id] = d.data();
        });
        liveAchievements = next;
        if (modal.style.display === 'flex') renderModal();
      },
      () => {}
    );

    if (user.emailVerified) {
      scheduleLeaderboardPublish(true);
    }
  });
}
