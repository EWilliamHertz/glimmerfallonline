import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { AccountsStore } from '../server/accountsStore.js';
import { handleApiRequest } from '../server/index.js';
import { computeHmacSignature } from '../server/glimmerPass.js';
import { NEXUS_FAMILIARS_CATALOG, FAMILIAR_BATTLE_KITS } from '../shared/protocol.js';

function createTestServer(accounts) {
  return http.createServer(async (req, res) => {
    const handled = await handleApiRequest(req, res, { accounts, rooms: null });
    if (!handled) {
      res.writeHead(404);
      res.end('Not found');
    }
  });
}

test('Emberwing companion pet is registered in familiar catalog and duel kits', () => {
  assert.ok(NEXUS_FAMILIARS_CATALOG.emberwing, 'emberwing must exist in NEXUS_FAMILIARS_CATALOG');
  assert.equal(NEXUS_FAMILIARS_CATALOG.emberwing.spriteKey, 'familiarEmberwing');
  assert.ok(FAMILIAR_BATTLE_KITS.emberwing, 'emberwing must exist in FAMILIAR_BATTLE_KITS');
});

test('Glimmer Pass SSO cookie, 90s handoff code, and 3 cross-world milestone quests work end-to-end', async () => {
  const accounts = new AccountsStore();
  const server = createTestServer(accounts);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Register via /api/pass/register -> sets HttpOnly gf_pass_session cookie & CORS allow-credentials
    const regRes = await fetch(`${base}/api/pass/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://www.manga.glimmerfall.online',
      },
      body: JSON.stringify({ username: 'solarihero', password: 'password123', displayName: 'SolariHero' }),
    });
    assert.equal(regRes.status, 200);
    assert.equal(regRes.headers.get('access-control-allow-origin'), 'https://www.manga.glimmerfall.online');
    assert.equal(regRes.headers.get('access-control-allow-credentials'), 'true');
    const setCookie = regRes.headers.get('set-cookie') || '';
    assert.match(setCookie, /gf_pass_session=/);
    const cookiePair = setCookie.split(';')[0];
    const regData = await regRes.json();
    assert.equal(regData.ok, true);
    const accountId = regData.pass.accountId;

    // 2. Complete Manga Chapter 1 via shared session cookie
    const mangaRes = await fetch(`${base}/api/pass/milestones/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookiePair },
      body: JSON.stringify({ questId: 'manga_ch1_read', sourceWorld: 'manga' }),
    });
    const mangaData = await mangaRes.json();
    assert.equal(mangaData.ok, true);
    assert.ok(mangaData.pass.unlockedSleeves.includes('solari_sunburst'));

    // 3. Complete Crypts Floor 3 -> grants +500 Glimmer in Online & allows single idempotent claim in Idle
    const accBefore = accounts.accountsById.get(accountId);
    const goldBefore = Number(accBefore.gold || 0);
    const cryptsRes = await fetch(`${base}/api/pass/milestones/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookiePair },
      body: JSON.stringify({ questId: 'crypts_floor3_clear', sourceWorld: 'crypts' }),
    });
    const cryptsData = await cryptsRes.json();
    assert.equal(cryptsData.ok, true);
    assert.equal(cryptsData.onlineGrant.amount, 500);
    assert.equal(Number(accounts.accountsById.get(accountId).gold), goldBefore + 500);

    // Idle claim is idempotent (first claim succeeds, second returns newlyClaimed: false)
    const idleClaim1 = await fetch(`${base}/api/pass/rewards/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookiePair },
      body: JSON.stringify({ questId: 'crypts_floor3_clear', world: 'idle' }),
    }).then((r) => r.json());
    assert.equal(idleClaim1.newlyClaimed, true);
    assert.equal(idleClaim1.reward.amount, 500);

    const idleClaim2 = await fetch(`${base}/api/pass/rewards/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookiePair },
      body: JSON.stringify({ questId: 'crypts_floor3_clear', world: 'idle' }),
    }).then((r) => r.json());
    assert.equal(idleClaim2.newlyClaimed, false);

    // 4. Handoff start -> 302 redirect with one-time code -> HMAC-signed verify
    const startRes = await fetch(
      `${base}/api/pass/handoff/start?returnTo=${encodeURIComponent('https://www.glimmerfalltcg.com/pass-callback')}`,
      { headers: { Cookie: cookiePair }, redirect: 'manual' }
    );
    assert.equal(startRes.status, 302);
    const loc = new URL(startRes.headers.get('location'));
    const code = loc.searchParams.get('code');
    assert.ok(code && code.length >= 20);

    const verifyPayload = { code, tcgUserId: 42, tcgNickname: 'SolariTCG', tcgTotalWins: 0 };
    const verifySig = computeHmacSignature(JSON.stringify({ code, tcgUserId: 42, tcgNickname: 'SolariTCG' }));
    const verifyRes = await fetch(`${base}/api/pass/handoff/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-GlimmerFall-Signature': verifySig },
      body: JSON.stringify(verifyPayload),
    });
    const verifyData = await verifyRes.json();
    assert.equal(verifyData.ok, true);
    assert.ok(verifyData.pass.unlockedSleeves.includes('solari_sunburst'));

    // Replaying the same one-time code must fail
    const replayRes = await fetch(`${base}/api/pass/handoff/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-GlimmerFall-Signature': verifySig },
      body: JSON.stringify(verifyPayload),
    });
    assert.equal(replayRes.status, 400);

    // 5. Server-to-server signed TCG Arena win -> unlocks Emberwing companion pet
    const winSig = computeHmacSignature(JSON.stringify({ accountId, questId: 'tcg_arena_win', sourceWorld: 'tcg' }));
    const winRes = await fetch(`${base}/api/pass/milestones/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-GlimmerFall-Signature': winSig },
      body: JSON.stringify({ accountId, questId: 'tcg_arena_win', sourceWorld: 'tcg', proof: { matchId: 99 } }),
    });
    const winData = await winRes.json();
    assert.equal(winData.ok, true);
    assert.equal(winData.onlineGrant.id, 'emberwing');
    assert.ok(winData.pass.unlockedFamiliars.includes('emberwing'));
    assert.ok(accounts.accountsById.get(accountId).progression.familiars.unlockedIds.includes('emberwing'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
