// ==========================================
// Glimmer Pass — Unified Cross-World SSO, Profile & Milestone Quest Authority
// Shared across:
//   - www.glimmerfall.online (2D MMORPG & Identity Authority)
//   - www.glimmerfalltcg.com (TCG — Secure One-Time Token Handoff + HMAC Sync)
//   - www.manga.glimmerfall.online (Manga Reader)
//   - www.idle.glimmerfall.online (Idle RPG)
//   - www.crypts.glimmerfall.online (Crypts Roguelike)
//   - www.jrpg.glimmerfall.online (JRPG)
// ==========================================

import crypto from 'node:crypto';
import { getDbPool } from './db.js';
import { normalizeFamiliarState } from '../shared/protocol.js';

export const PASS_COOKIE_NAME = 'gf_pass_session';
export const PASS_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
export const HANDOFF_TTL_MS = 90 * 1000; // 90 seconds

export const ALLOWED_ORIGINS = new Set([
  'https://www.glimmerfall.online',
  'https://glimmerfall.online',
  'https://www.manga.glimmerfall.online',
  'https://manga.glimmerfall.online',
  'https://www.idle.glimmerfall.online',
  'https://idle.glimmerfall.online',
  'https://www.crypts.glimmerfall.online',
  'https://crypts.glimmerfall.online',
  'https://www.jrpg.glimmerfall.online',
  'https://jrpg.glimmerfall.online',
  'https://www.glimmerfalltcg.com',
  'https://glimmerfalltcg.com',
]);

export const GLIMMER_PASS_QUESTS = {
  manga_ch1_read: {
    id: 'manga_ch1_read',
    title: 'Awakening Reader',
    description: 'Read Manga Chapter 1 to the final page on www.manga.glimmerfall.online.',
    sourceWorld: 'manga',
    sourceUrl: 'https://www.manga.glimmerfall.online/reader',
    rewardLabel: 'Solari Card Sleeve in TCG',
    rewardWorlds: ['tcg'],
    rewards: {
      tcg: { type: 'sleeve', id: 'solari_sunburst', label: 'Solari Card Sleeve' },
    },
  },
  crypts_floor3_clear: {
    id: 'crypts_floor3_clear',
    title: 'Delver of the Third Sanctum',
    description: 'Clear Floor 3 in Crypts on www.crypts.glimmerfall.online.',
    sourceWorld: 'crypts',
    sourceUrl: 'https://www.crypts.glimmerfall.online',
    rewardLabel: '+500 Glimmer in Idle RPG & 2D MMORPG',
    rewardWorlds: ['idle', 'online'],
    rewards: {
      idle: { type: 'glimmer', amount: 500, label: '+500 Glimmer' },
      online: { type: 'glimmer', amount: 500, label: '+500 Glimmer (Solar Gold)' },
    },
  },
  tcg_arena_win: {
    id: 'tcg_arena_win',
    title: 'Arena Champion',
    description: 'Win 1 TCG Arena match (PvP or AI) on www.glimmerfalltcg.com.',
    sourceWorld: 'tcg',
    sourceUrl: 'https://www.glimmerfalltcg.com/play',
    rewardLabel: 'Emberwing Companion Pet in 2D MMORPG',
    rewardWorlds: ['online'],
    rewards: {
      online: { type: 'familiar', id: 'emberwing', label: 'Emberwing Companion Pet' },
    },
  },
};

export const VALID_CLOUD_SAVE_WORLDS = new Set(['manga', 'idle', 'crypts', 'jrpg']);

// In-memory fallback stores (used when DATABASE_URL is absent, e.g., unit tests / local dev)
const memProfiles = new Map();
const memMilestones = new Map(); // key: `${accountId}:${questId}`
const memHandoffs = new Map();   // key: code
const memCloudSaves = new Map(); // key: `${accountId}:${worldId}`

export function getSsoSecret() {
  if (process.env.GLIMMERFALL_SSO_SECRET) return process.env.GLIMMERFALL_SSO_SECRET;
  if (process.env.SUPABASE_JWT_SECRET) return process.env.SUPABASE_JWT_SECRET;
  if (process.env.DATABASE_URL) {
    return crypto.createHash('sha256').update(`glimmerfall-id-secret:${process.env.DATABASE_URL}`).digest('hex');
  }
  return 'glimmerfall-fallback-dev-secret-2026';
}

export function isAllowedOrigin(origin) {
  if (!origin || typeof origin !== 'string') return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  if (/^https:\/\/([a-z0-9-]+\.)*glimmerfall\.online$/i.test(origin)) return true;
  return false;
}

export function buildCorsHeaders(req) {
  const origin = req?.headers?.origin || '';
  const headers = {
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-GlimmerFall-Token, X-GlimmerFall-Signature, X-Admin-Password, ngrok-skip-browser-warning',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    Vary: 'Origin',
  };
  if (isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Credentials'] = 'true';
  } else {
    headers['Access-Control-Allow-Origin'] = '*';
  }
  return headers;
}

export function parseCookies(req) {
  const raw = req?.headers?.cookie || '';
  const out = {};
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function extractPassCookieToken(req) {
  const cookies = parseCookies(req);
  return cookies[PASS_COOKIE_NAME] || '';
}

export function buildPassCookieHeader(req, token, { clear = false } = {}) {
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').toLowerCase();
  const isGlimmerOnline = host === 'glimmerfall.online' || host.endsWith('.glimmerfall.online');
  const isHttps = (req?.headers?.['x-forwarded-proto'] || '').includes('https') || isGlimmerOnline;
  const parts = [
    `${PASS_COOKIE_NAME}=${clear ? '' : encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${clear ? 0 : PASS_COOKIE_MAX_AGE}`,
  ];
  if (isGlimmerOnline) {
    parts.push('Domain=.glimmerfall.online');
  }
  if (isHttps) {
    parts.push('Secure');
    parts.push('SameSite=None');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function computeHmacSignature(payloadStr) {
  return crypto.createHmac('sha256', getSsoSecret()).update(payloadStr).digest('hex');
}

export function verifyHmacSignature(payloadStr, signature) {
  if (!signature || typeof signature !== 'string') return false;
  const expected = computeHmacSignature(payloadStr);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function sendPassJson(req, res, status, body, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...buildCorsHeaders(req),
    ...extraHeaders,
  });
  res.end(payload);
}

async function ensurePassProfile(account) {
  const db = getDbPool();
  if (db) {
    await db.query(
      `INSERT INTO glimmer_pass_profiles (account_id, display_name, email, tcg_nickname)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (account_id) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         tcg_nickname = COALESCE(glimmer_pass_profiles.tcg_nickname, EXCLUDED.tcg_nickname),
         updated_at = NOW()`,
      [account.id, account.displayName || account.username || 'Adventurer', account.tcgEmail || null, account.tcgHandle || null]
    );
    const { rows } = await db.query('SELECT * FROM glimmer_pass_profiles WHERE account_id = $1', [account.id]);
    return rows[0];
  }
  let p = memProfiles.get(account.id);
  if (!p) {
    p = {
      account_id: account.id,
      display_name: account.displayName || account.username || 'Adventurer',
      email: account.tcgEmail || null,
      tcg_user_id: null,
      tcg_nickname: account.tcgHandle || null,
      shared_glimmer: 0,
      unlocked_rewards: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    memProfiles.set(account.id, p);
  }
  return p;
}

async function listMilestones(accountId) {
  const db = getDbPool();
  if (db) {
    const { rows } = await db.query(
      'SELECT quest_id, source_world, completed_at, proof, reward_claims FROM glimmer_pass_milestones WHERE account_id = $1',
      [accountId]
    );
    return rows;
  }
  const list = [];
  for (const [k, v] of memMilestones.entries()) {
    if (k.startsWith(`${accountId}:`)) list.push(v);
  }
  return list;
}

async function completeMilestoneRecord(account, questId, sourceWorld, proof = {}) {
  const quest = GLIMMER_PASS_QUESTS[questId];
  if (!quest) throw new Error(`Unknown Glimmer Pass quest: ${questId}`);
  await ensurePassProfile(account);

  const db = getDbPool();
  if (db) {
    await db.query(
      `INSERT INTO glimmer_pass_milestones (account_id, quest_id, source_world, proof)
       VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (account_id, quest_id) DO NOTHING`,
      [account.id, questId, sourceWorld || quest.sourceWorld, JSON.stringify(proof || {})]
    );
  } else {
    const key = `${account.id}:${questId}`;
    if (!memMilestones.has(key)) {
      memMilestones.set(key, {
        account_id: account.id,
        quest_id: questId,
        source_world: sourceWorld || quest.sourceWorld,
        completed_at: new Date().toISOString(),
        proof: proof || {},
        reward_claims: {},
      });
    }
  }
  return quest;
}

async function claimWorldRewardRecord(accountId, questId, world) {
  const quest = GLIMMER_PASS_QUESTS[questId];
  if (!quest || !quest.rewards[world]) {
    throw new Error(`No reward for world "${world}" on quest "${questId}".`);
  }
  const db = getDbPool();
  const nowIso = new Date().toISOString();
  if (db) {
    const { rows } = await db.query(
      'SELECT reward_claims FROM glimmer_pass_milestones WHERE account_id = $1 AND quest_id = $2',
      [accountId, questId]
    );
    if (!rows.length) {
      return { completed: false, newlyClaimed: false, reward: quest.rewards[world] };
    }
    const claims = rows[0].reward_claims && typeof rows[0].reward_claims === 'object' ? rows[0].reward_claims : {};
    if (claims[world]) {
      return { completed: true, newlyClaimed: false, claimedAt: claims[world], reward: quest.rewards[world] };
    }
    claims[world] = nowIso;
    await db.query(
      'UPDATE glimmer_pass_milestones SET reward_claims = $3::jsonb WHERE account_id = $1 AND quest_id = $2',
      [accountId, questId, JSON.stringify(claims)]
    );
    return { completed: true, newlyClaimed: true, claimedAt: nowIso, reward: quest.rewards[world] };
  }

  const key = `${accountId}:${questId}`;
  const rec = memMilestones.get(key);
  if (!rec) return { completed: false, newlyClaimed: false, reward: quest.rewards[world] };
  if (rec.reward_claims[world]) {
    return { completed: true, newlyClaimed: false, claimedAt: rec.reward_claims[world], reward: quest.rewards[world] };
  }
  rec.reward_claims[world] = nowIso;
  return { completed: true, newlyClaimed: true, claimedAt: nowIso, reward: quest.rewards[world] };
}

function applyOnlineRewardToAccount(accounts, rooms, account, questId) {
  const ch = accounts.getActiveCharacter ? accounts.getActiveCharacter(account.id) : null;
  if (questId === 'crypts_floor3_clear') {
    const bonus = 500;
    account.gold = (Number(account.gold) || 0) + bonus;
    if (ch) {
      ch.gold = (Number(ch.gold) || 0) + bonus;
      if (Array.isArray(ch.inventory)) {
        const slot = ch.inventory.find((it) => it && it.id === 'solar_gold');
        if (slot) slot.qty = (Number(slot.qty) || 0) + bonus;
        else ch.inventory.push({ id: 'solar_gold', qty: bonus });
      }
    }
    if (accounts._dirtyAccounts) accounts._dirtyAccounts.add(account.id);
    if (ch && accounts._dirtyCharacters) accounts._dirtyCharacters.add(ch.id);
    if (rooms && typeof rooms.refreshClientFromAccount === 'function') {
      rooms.refreshClientFromAccount(account.id);
    }
    return { granted: 'glimmer', amount: bonus };
  }
  if (questId === 'tcg_arena_win') {
    const targets = [account];
    if (ch) targets.push(ch);
    for (const target of targets) {
      if (!target.progression || typeof target.progression !== 'object') target.progression = {};
      const fam = normalizeFamiliarState(target.progression.familiars);
      if (!fam.unlockedIds.includes('emberwing')) {
        fam.unlockedIds.push('emberwing');
      }
      if (!fam.activeId) {
        fam.activeId = 'emberwing';
      }
      target.progression.familiars = fam;
    }
    if (accounts._dirtyAccounts) accounts._dirtyAccounts.add(account.id);
    if (ch && accounts._dirtyCharacters) accounts._dirtyCharacters.add(ch.id);
    if (rooms && typeof rooms.refreshClientFromAccount === 'function') {
      rooms.refreshClientFromAccount(account.id);
    }
    return { granted: 'familiar', id: 'emberwing' };
  }
  return null;
}

export async function buildGlimmerPassPayload(accounts, account) {
  const profile = await ensurePassProfile(account);
  const milestoneRows = await listMilestones(account.id);
  const byQuest = new Map(milestoneRows.map((m) => [m.quest_id, m]));

  const quests = Object.values(GLIMMER_PASS_QUESTS).map((q) => {
    const row = byQuest.get(q.id);
    return {
      ...q,
      completed: Boolean(row),
      completedAt: row ? row.completed_at : null,
      rewardClaims: row?.reward_claims || {},
    };
  });

  const unlockedSleeves = ['default'];
  if (byQuest.has('manga_ch1_read')) unlockedSleeves.push('solari_sunburst');

  const unlockedFamiliars = [];
  if (byQuest.has('tcg_arena_win')) unlockedFamiliars.push('emberwing');

  return {
    accountId: account.id,
    username: account.username || null,
    displayName: account.displayName || profile.display_name,
    isGuest: Boolean(account.isGuest),
    faction: account.faction || 'Solari',
    tcgLinked: Boolean(account.tcgLinked || profile.tcg_user_id),
    tcgNickname: account.tcgHandle || profile.tcg_nickname || null,
    quests,
    unlockedSleeves,
    unlockedFamiliars,
    completedCount: quests.filter((q) => q.completed).length,
    totalQuests: quests.length,
  };
}

async function createHandoffCode(accountId, targetOrigin) {
  const code = crypto.randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + HANDOFF_TTL_MS);
  const db = getDbPool();
  if (db) {
    await db.query(
      `INSERT INTO glimmer_pass_handoff_codes (code, account_id, target_origin, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [code, accountId, targetOrigin, expiresAt]
    );
  } else {
    memHandoffs.set(code, { code, account_id: accountId, target_origin: targetOrigin, expires_at: expiresAt, used_at: null });
  }
  return code;
}

async function consumeHandoffCode(code) {
  const db = getDbPool();
  if (db) {
    const { rows } = await db.query(
      `UPDATE glimmer_pass_handoff_codes
       SET used_at = NOW()
       WHERE code = $1 AND used_at IS NULL AND expires_at > NOW()
       RETURNING account_id, target_origin`,
      [code]
    );
    return rows[0] || null;
  }
  const rec = memHandoffs.get(code);
  if (!rec || rec.used_at || rec.expires_at.getTime() <= Date.now()) return null;
  rec.used_at = new Date();
  return { account_id: rec.account_id, target_origin: rec.target_origin };
}

function renderHandoffLoginHtml(returnTo) {
  const safeReturn = String(returnTo || 'https://www.glimmerfalltcg.com/pass-callback').replace(/"/g, '&quot;');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Glimmer Pass — Connect Account</title>
  <style>
    body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center;
      background:radial-gradient(circle at top,#1f1636,#090910); color:#f8fafc; font-family:system-ui,-apple-system,sans-serif; }
    .card { width:100%; max-width:400px; padding:28px; border-radius:16px; background:rgba(15,18,32,0.92);
      border:1px solid rgba(250,204,21,0.35); box-shadow:0 24px 60px rgba(0,0,0,0.6); }
    h1 { margin:0 0 6px; font-size:22px; color:#facc15; }
    p { margin:0 0 18px; font-size:13px; color:#cbd5e1; line-height:1.45; }
    label { display:block; font-size:12px; color:#94a3b8; margin-bottom:4px; }
    input { width:100%; box-sizing:border-box; padding:10px 12px; margin-bottom:12px; border-radius:8px;
      border:1px solid rgba(148,163,184,0.3); background:#0f172a; color:#fff; font-size:14px; }
    .row { display:flex; gap:8px; margin-top:4px; }
    button { flex:1; padding:11px; border:0; border-radius:8px; font-weight:700; cursor:pointer; font-size:14px; }
    .primary { background:linear-gradient(135deg,#f59e0b,#eab308); color:#111827; }
    .secondary { background:#1e293b; color:#e2e8f0; border:1px solid rgba(148,163,184,0.3); }
    .err { color:#fca5a5; font-size:12px; margin-bottom:10px; min-height:16px; }
  </style>
</head>
<body>
  <div class="card">
    <h1>✦ Glimmer Pass</h1>
    <p>Sign in or create your unified GlimmerFall ID to link your account with <strong>www.glimmerfalltcg.com</strong> and sync cross-world rewards.</p>
    <div id="err" class="err"></div>
    <label>Username</label>
    <input id="user" autocomplete="username" placeholder="Your GlimmerFall username" />
    <label>Password</label>
    <input id="pass" type="password" autocomplete="current-password" placeholder="Password (min 6 chars)" />
    <div class="row">
      <button class="primary" onclick="submitAuth('login')">Sign In &amp; Link</button>
      <button class="secondary" onclick="submitAuth('register')">Create Account</button>
    </div>
  </div>
  <script>
    const returnTo = "${safeReturn}";
    async function submitAuth(mode) {
      const errEl = document.getElementById('err');
      errEl.textContent = '';
      const username = document.getElementById('user').value.trim();
      const password = document.getElementById('pass').value;
      if (!username || !password) { errEl.textContent = 'Enter both username and password.'; return; }
      try {
        const res = await fetch('/api/pass/' + mode, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password, displayName: username })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) { errEl.textContent = data.error || 'Authentication failed.'; return; }
        window.location.href = '/api/pass/handoff/start?returnTo=' + encodeURIComponent(returnTo);
      } catch (e) {
        errEl.textContent = 'Network error. Please try again.';
      }
    }
  </script>
</body>
</html>`;
}

export async function handleGlimmerPassRequest(req, res, { accounts, rooms = null, readJsonBody, verifyWithRefresh, extractToken }) {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  if (!pathname.startsWith('/api/pass/')) return false;

  // GET /api/pass/quests (public catalog)
  if (pathname === '/api/pass/quests' && req.method === 'GET') {
    sendPassJson(req, res, 200, { ok: true, quests: Object.values(GLIMMER_PASS_QUESTS) });
    return true;
  }

  // GET /api/pass/me
  if (pathname === '/api/pass/me' && req.method === 'GET') {
    const rawTok = extractPassCookieToken(req) || extractToken(req) || url.searchParams.get('token');
    const acc = await verifyWithRefresh(rawTok);
    if (!acc) {
      sendPassJson(req, res, 200, {
        ok: true,
        authenticated: false,
        pass: null,
        quests: Object.values(GLIMMER_PASS_QUESTS).map((q) => ({ ...q, completed: false, rewardClaims: {} })),
      });
      return true;
    }
    const pass = await buildGlimmerPassPayload(accounts, acc);
    sendPassJson(req, res, 200, { ok: true, authenticated: true, pass });
    return true;
  }

  // POST /api/pass/login
  if (pathname === '/api/pass/login' && req.method === 'POST') {
    const body = await readJsonBody(req);
    await accounts.ensureFreshFromPostgres({ username: body.username });
    const { account, token } = accounts.loginAccount({
      username: body.username,
      password: body.password,
    });
    await accounts.flushToPostgres();
    const pass = await buildGlimmerPassPayload(accounts, account);
    sendPassJson(req, res, 200, { ok: true, token, pass, profile: accounts.toPublicProfile(account) }, {
      'Set-Cookie': buildPassCookieHeader(req, token),
    });
    return true;
  }

  // POST /api/pass/register
  if (pathname === '/api/pass/register' && req.method === 'POST') {
    const body = await readJsonBody(req);
    await accounts.ensureFreshFromPostgres({ username: body.username });
    const currentAcc = await verifyWithRefresh(extractPassCookieToken(req) || extractToken(req, body));
    const { account, token } = accounts.registerAccount({
      username: body.username,
      password: body.password,
      displayName: body.displayName || body.username,
      faction: body.faction || 'Solari',
      classId: body.classId || 'solari_vanguard',
      upgradeAccountId: currentAcc && currentAcc.isGuest ? currentAcc.id : null,
    });
    await accounts.flushToPostgres();
    const pass = await buildGlimmerPassPayload(accounts, account);
    sendPassJson(req, res, 200, { ok: true, token, pass, profile: accounts.toPublicProfile(account) }, {
      'Set-Cookie': buildPassCookieHeader(req, token),
    });
    return true;
  }

  // POST /api/pass/logout
  if (pathname === '/api/pass/logout' && req.method === 'POST') {
    sendPassJson(req, res, 200, { ok: true }, {
      'Set-Cookie': buildPassCookieHeader(req, '', { clear: true }),
    });
    return true;
  }

  // GET /api/pass/handoff/start?returnTo=https://www.glimmerfalltcg.com/pass-callback
  if (pathname === '/api/pass/handoff/start' && req.method === 'GET') {
    const returnTo = url.searchParams.get('returnTo') || 'https://www.glimmerfalltcg.com/pass-callback';
    let parsedReturn;
    try {
      parsedReturn = new URL(returnTo);
    } catch (_) {
      sendPassJson(req, res, 400, { ok: false, error: 'Invalid returnTo URL' });
      return true;
    }
    if (!isAllowedOrigin(parsedReturn.origin)) {
      sendPassJson(req, res, 400, { ok: false, error: 'Disallowed returnTo origin' });
      return true;
    }
    const rawTok = extractPassCookieToken(req) || extractToken(req) || url.searchParams.get('token');
    const acc = await verifyWithRefresh(rawTok);
    if (!acc) {
      const html = renderHandoffLoginHtml(parsedReturn.toString());
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return true;
    }
    const code = await createHandoffCode(acc.id, parsedReturn.origin);
    parsedReturn.searchParams.set('code', code);
    res.writeHead(302, { Location: parsedReturn.toString() });
    res.end();
    return true;
  }

  // POST /api/pass/handoff/verify (server-to-server from www.glimmerfalltcg.com)
  if (pathname === '/api/pass/handoff/verify' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const sig = req.headers['x-glimmerfall-signature'];
    const canonical = JSON.stringify({ code: body.code || '', tcgUserId: body.tcgUserId ?? null, tcgNickname: body.tcgNickname || '' });
    if (!verifyHmacSignature(canonical, sig)) {
      sendPassJson(req, res, 401, { ok: false, error: 'Invalid server signature' });
      return true;
    }
    const consumed = await consumeHandoffCode(String(body.code || ''));
    if (!consumed) {
      sendPassJson(req, res, 400, { ok: false, error: 'Handoff code is invalid, expired, or already used' });
      return true;
    }
    await accounts.ensureFreshFromPostgres({ id: consumed.account_id });
    const acc = accounts.accountsById.get(consumed.account_id);
    if (!acc) {
      sendPassJson(req, res, 404, { ok: false, error: 'Glimmer Pass account not found' });
      return true;
    }
    if (body.tcgNickname) {
      acc.tcgLinked = true;
      acc.tcgHandle = String(body.tcgNickname).slice(0, 40);
      acc.tcgSyncedAt = new Date().toISOString();
      if (accounts._dirtyAccounts) accounts._dirtyAccounts.add(acc.id);
      await accounts.flushToPostgres();
    }
    const db = getDbPool();
    if (db && (body.tcgUserId || body.tcgNickname)) {
      await db.query(
        `INSERT INTO glimmer_pass_profiles (account_id, display_name, tcg_user_id, tcg_nickname)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (account_id) DO UPDATE SET
           tcg_user_id = COALESCE(EXCLUDED.tcg_user_id, glimmer_pass_profiles.tcg_user_id),
           tcg_nickname = COALESCE(EXCLUDED.tcg_nickname, glimmer_pass_profiles.tcg_nickname),
           updated_at = NOW()`,
        [acc.id, acc.displayName || acc.username || 'Adventurer', body.tcgUserId || null, body.tcgNickname || null]
      );
    }
    // Retroactive check: if TCG user already won an arena match, complete tcg_arena_win now!
    if (Number(body.tcgTotalWins || 0) >= 1) {
      await completeMilestoneRecord(acc, 'tcg_arena_win', 'tcg', { retroactiveWins: Number(body.tcgTotalWins) });
      const claim = await claimWorldRewardRecord(acc.id, 'tcg_arena_win', 'online');
      if (claim.newlyClaimed) {
        applyOnlineRewardToAccount(accounts, rooms, acc, 'tcg_arena_win');
        await accounts.flushToPostgres();
      }
    }
    const pass = await buildGlimmerPassPayload(accounts, acc);
    sendPassJson(req, res, 200, { ok: true, pass });
    return true;
  }

  // POST /api/pass/milestones/complete
  if (pathname === '/api/pass/milestones/complete' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const questId = String(body.questId || '');
    if (!GLIMMER_PASS_QUESTS[questId]) {
      sendPassJson(req, res, 400, { ok: false, error: `Unknown questId: ${questId}` });
      return true;
    }

    let acc = null;
    // Server-to-server signed completion (used by www.glimmerfalltcg.com for tcg_arena_win)
    const sig = req.headers['x-glimmerfall-signature'];
    if (sig && body.accountId) {
      const canonical = JSON.stringify({ accountId: String(body.accountId), questId, sourceWorld: String(body.sourceWorld || '') });
      if (!verifyHmacSignature(canonical, sig)) {
        sendPassJson(req, res, 401, { ok: false, error: 'Invalid server signature' });
        return true;
      }
      await accounts.ensureFreshFromPostgres({ id: String(body.accountId) });
      acc = accounts.accountsById.get(String(body.accountId)) || null;
    } else {
      const rawTok = extractPassCookieToken(req) || extractToken(req, body);
      acc = await verifyWithRefresh(rawTok);
    }

    if (!acc) {
      sendPassJson(req, res, 401, { ok: false, error: 'Sign in to Glimmer Pass to record cross-world milestones.' });
      return true;
    }

    await completeMilestoneRecord(acc, questId, body.sourceWorld || GLIMMER_PASS_QUESTS[questId].sourceWorld, body.proof || {});

    // Auto-deliver 2D MMORPG rewards immediately on completion so they're ready when the player enters www.glimmerfall.online
    let onlineGrant = null;
    if (GLIMMER_PASS_QUESTS[questId].rewards.online) {
      const claim = await claimWorldRewardRecord(acc.id, questId, 'online');
      if (claim.newlyClaimed) {
        onlineGrant = applyOnlineRewardToAccount(accounts, rooms, acc, questId);
        await accounts.flushToPostgres();
      }
    }

    const pass = await buildGlimmerPassPayload(accounts, acc);
    sendPassJson(req, res, 200, { ok: true, questId, onlineGrant, pass });
    return true;
  }

  // POST /api/pass/rewards/claim
  if (pathname === '/api/pass/rewards/claim' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const questId = String(body.questId || '');
    const world = String(body.world || '');
    const rawTok = extractPassCookieToken(req) || extractToken(req, body);
    const acc = await verifyWithRefresh(rawTok);
    if (!acc) {
      sendPassJson(req, res, 401, { ok: false, error: 'Unauthorized' });
      return true;
    }
    const result = await claimWorldRewardRecord(acc.id, questId, world);
    let onlineGrant = null;
    if (result.newlyClaimed && world === 'online') {
      onlineGrant = applyOnlineRewardToAccount(accounts, rooms, acc, questId);
      await accounts.flushToPostgres();
    }
    const pass = await buildGlimmerPassPayload(accounts, acc);
    sendPassJson(req, res, 200, { ok: true, ...result, onlineGrant, pass });
    return true;
  }

  // GET /api/pass/server-profile?accountId=... (HMAC-signed read for www.glimmerfalltcg.com)
  if (pathname === '/api/pass/server-profile' && req.method === 'GET') {
    const accountId = url.searchParams.get('accountId') || '';
    const sig = req.headers['x-glimmerfall-signature'];
    if (!verifyHmacSignature(JSON.stringify({ accountId }), sig)) {
      sendPassJson(req, res, 401, { ok: false, error: 'Invalid server signature' });
      return true;
    }
    await accounts.ensureFreshFromPostgres({ id: accountId });
    const acc = accounts.accountsById.get(accountId);
    if (!acc) {
      sendPassJson(req, res, 404, { ok: false, error: 'Not found' });
      return true;
    }
    const pass = await buildGlimmerPassPayload(accounts, acc);
    sendPassJson(req, res, 200, { ok: true, pass });
    return true;
  }

  // GET / PUT /api/pass/saves/:worldId
  const saveMatch = pathname.match(/^\/api\/pass\/saves\/([a-z0-9_-]+)$/i);
  if (saveMatch) {
    const worldId = saveMatch[1].toLowerCase();
    if (!VALID_CLOUD_SAVE_WORLDS.has(worldId)) {
      sendPassJson(req, res, 400, { ok: false, error: `Unsupported worldId: ${worldId}` });
      return true;
    }
    const rawTok = extractPassCookieToken(req) || extractToken(req);
    const acc = await verifyWithRefresh(rawTok);
    if (!acc) {
      sendPassJson(req, res, 401, { ok: false, error: 'Unauthorized' });
      return true;
    }
    const db = getDbPool();
    if (req.method === 'GET') {
      if (db) {
        const { rows } = await db.query(
          'SELECT world_id, schema_version, payload, updated_at FROM glimmer_pass_cloud_saves WHERE account_id = $1 AND world_id = $2',
          [acc.id, worldId]
        );
        sendPassJson(req, res, 200, { ok: true, save: rows[0] || null });
        return true;
      }
      sendPassJson(req, res, 200, { ok: true, save: memCloudSaves.get(`${acc.id}:${worldId}`) || null });
      return true;
    }
    if (req.method === 'PUT' || req.method === 'POST') {
      const body = await readJsonBody(req);
      const schemaVersion = Number(body.schemaVersion || 1);
      const payload = body.payload && typeof body.payload === 'object' ? body.payload : {};
      const nowIso = new Date().toISOString();
      if (db) {
        await db.query(
          `INSERT INTO glimmer_pass_cloud_saves (account_id, world_id, schema_version, payload, updated_at)
           VALUES ($1, $2, $3, $4::jsonb, NOW())
           ON CONFLICT (account_id, world_id) DO UPDATE SET
             schema_version = EXCLUDED.schema_version,
             payload = EXCLUDED.payload,
             updated_at = NOW()`,
          [acc.id, worldId, schemaVersion, JSON.stringify(payload)]
        );
      } else {
        memCloudSaves.set(`${acc.id}:${worldId}`, { world_id: worldId, schema_version: schemaVersion, payload, updated_at: nowIso });
      }
      sendPassJson(req, res, 200, { ok: true, updatedAt: nowIso });
      return true;
    }
  }

  return false;
}
