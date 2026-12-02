// ==========================================
// GlimmerFall Online 2D — Authoritative Multiplayer HTTP + WebSocket Server
// Tick Rate: 20 Hz (50ms) | Protocol: ws (/ws) + REST (/api/*) + Neon PostgreSQL
// ==========================================

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { AccountsStore } from './accountsStore.js';
import { PartyManager } from './partyManager.js';
import { ExchangeManager } from './exchangeManager.js';
import { GuildManager } from './guildManager.js';
import { TradeManager } from './tradeManager.js';
import { DuelManager } from './duelManager.js';
import { TcgManager } from './tcgManager.js';
import { RoomManager } from './roomManager.js';
import { TICK_RATE, ROOM_TYPES, ROOM_CONFIGS } from '../shared/protocol.js';
import {
  handleGlimmerPassRequest,
  buildCorsHeaders,
  buildPassCookieHeader,
  extractPassCookieToken,
} from './glimmerPass.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '0.0.0.0';

// WebSocket ingress guardrails. A legitimate client sends ~20 movement packets/s
// plus occasional actions and a 5s ping, so this budget is generous.
const MAX_WS_FRAME_BYTES = 16 * 1024;
const WS_PACKET_BUCKET_MAX = 90;
const WS_PACKET_REFILL_PER_SEC = 45;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-GlimmerFall-Token, X-Admin-Password, ngrok-skip-browser-warning',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
};

export function sendJson(res, status, body, req = null, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...buildCorsHeaders(req),
    ...extraHeaders,
  });
  res.end(payload);
}

export function readJsonBody(req) {
  // Support pre-parsed req.body in serverless runtimes (e.g. Vercel)
  if (req.body && typeof req.body === 'object') {
    return Promise.resolve(req.body);
  }
  if (typeof req.body === 'string' && req.body.length > 0) {
    try {
      return Promise.resolve(JSON.parse(req.body));
    } catch (_) {
      return Promise.reject(new Error('Invalid JSON payload'));
    }
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 64 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (_) {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function extractRequestToken(req, body = null) {
  const gfHdr = req.headers['x-glimmerfall-token'];
  if (gfHdr && typeof gfHdr === 'string') return gfHdr.trim();
  const authHdr = req.headers.authorization;
  if (authHdr && typeof authHdr === 'string') return authHdr.trim();
  if (body && typeof body === 'object' && (body.currentToken || body.token)) {
    return String(body.currentToken || body.token || '').trim();
  }
  return extractPassCookieToken(req);
}

export async function handleApiRequest(req, res, { accounts, rooms = null, tcg = null }) {
  const tcgEngine = tcg || rooms?.tcg || new TcgManager();
  if (req.method === 'OPTIONS') {
    res.writeHead(204, buildCorsHeaders(req));
    res.end();
    return true;
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  if (pathname === '/health' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      service: 'glimmerfall-online-2d-mmo',
      realm: 'EU-Stockholm Global Realm',
      uptimeSec: Math.round(process.uptime()),
      tickRate: TICK_RATE,
      tickStats: rooms ? rooms.getTickStats() : null,
      dbConnected: accounts.dbConnected,
      onlinePlayers: rooms ? rooms.clients.size : 0,
      activeRooms: rooms ? rooms.rooms.size : 0,
      timestamp: new Date().toISOString(),
    });
    return true;
  }

  if (pathname === '/api/metrics' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      realm: 'EU-Stockholm Global Realm',
      uptimeSec: Math.round(process.uptime()),
      tickRate: TICK_RATE,
      tickStats: rooms ? rooms.getTickStats() : { avgMs: 0, p95Ms: 0, maxMs: 0, sampleCount: 0 },
      onlinePlayers: rooms ? rooms.clients.size : 0,
      activeRooms: rooms ? rooms.rooms.size : 0,
      dbConnected: accounts.dbConnected,
      serverUtcTime: new Date().toISOString(),
    });
    return true;
  }

  if (!pathname.startsWith('/api/')) return false;

  const verifyWithRefresh = async (rawTok) => {
    if (!rawTok) return null;
    const sub = accounts.decodeTokenSubject(rawTok);
    if (sub) await accounts.ensureFreshFromPostgres({ id: sub });
    return accounts.verifyToken(rawTok);
  };

  try {
    if (pathname.startsWith('/api/pass/')) {
      const handledPass = await handleGlimmerPassRequest(req, res, {
        accounts,
        rooms,
        readJsonBody,
        verifyWithRefresh,
        extractToken: extractRequestToken,
      });
      if (handledPass) return true;
    }

    if (pathname === '/api/ping') {
      if (req.method === 'HEAD') {
        res.writeHead(200, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Length': '0',
          ...CORS_HEADERS,
        });
        res.end();
        return true;
      }
      const body = 'pong';
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
        ...CORS_HEADERS,
      });
      res.end(body);
      return true;
    }

    if (pathname === '/api/status' && req.method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        service: 'glimmerfall-online-2d-mmo',
        realm: 'EU-Stockholm Global Realm',
        tickRate: TICK_RATE,
        tickStats: rooms ? rooms.getTickStats() : null,
        dbConnected: accounts.dbConnected,
        totalAccounts: accounts.accountsById.size,
        onlinePlayers: rooms ? rooms.clients.size : 0,
        rooms: rooms ? rooms.listPublicRooms() : [],
        ssoBridge: 'glimmerfalltcg.com',
        serverUtcTime: new Date().toISOString(),
      });
      return true;
    }

    if (pathname === '/api/rooms' && req.method === 'GET') {
      sendJson(res, 200, { ok: true, rooms: rooms ? rooms.listPublicRooms() : [] });
      return true;
    }

    if (pathname === '/api/auth/me' && req.method === 'GET') {
      const acc = await verifyWithRefresh(extractRequestToken(req) || url.searchParams.get('token'));
      if (!acc) {
        sendJson(res, 401, { ok: false, error: 'Invalid or expired GlimmerFall ID session.' });
        return true;
      }
      sendJson(res, 200, { ok: true, profile: accounts.toPublicProfile(acc) });
      return true;
    }

    if (pathname === '/api/auth/save-vitals' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const acc = await verifyWithRefresh(extractRequestToken(req, body) || url.searchParams.get('token'));
      if (!acc) {
        sendJson(res, 401, { ok: false, error: 'Invalid or expired GlimmerFall ID session.' });
        return true;
      }
      const targetCharId = (body.characterId && accounts.charactersByAccount.get(acc.id)?.has(body.characterId))
        ? body.characterId
        : acc.activeCharacterId;
      const incomingPos = body.lastPosition && typeof body.lastPosition === 'object' ? body.lastPosition : null;
      let safeLastPos = null;
      if (incomingPos?.roomType && incomingPos.roomType !== ROOM_TYPES.ARENA_3V3 && ROOM_CONFIGS[incomingPos.roomType]) {
        const cfg = ROOM_CONFIGS[incomingPos.roomType];
        const rx = Number(incomingPos.x);
        const ry = Number(incomingPos.y);
        const halfW = cfg.halfW || 280;
        const halfH = cfg.halfH || 280;
        safeLastPos = {
          roomType: incomingPos.roomType,
          x: Number.isFinite(rx) ? Math.max(-halfW + 14, Math.min(halfW - 14, Math.round(rx))) : (cfg.spawnX ?? 0),
          y: Number.isFinite(ry) ? Math.max(-halfH + 14, Math.min(halfH - 14, Math.round(ry))) : (cfg.spawnY ?? 0),
        };
      }
      const liveClient = rooms?.clients?.get(acc.id);
      const isLiveWalking = Boolean(
        liveClient &&
        liveClient.activeCharacterId === targetCharId &&
        (liveClient.isMoving || (Date.now() - (liveClient.lastMovePacketAt || 0)) < 2500)
      );
      const effectivePos = (isLiveWalking && liveClient.roomType && liveClient.roomType !== ROOM_TYPES.ARENA_3V3 && ROOM_CONFIGS[liveClient.roomType])
        ? {
            roomType: liveClient.roomType,
            x: Math.round(Number(liveClient.x) || 0),
            y: Math.round(Number(liveClient.y) || 0),
          }
        : safeLastPos;
      accounts.saveCharacterState(acc.id, targetCharId, {
        hp: typeof body.hp === 'number' && body.hp > 0 ? Math.round(body.hp) : undefined,
        solarCharge: typeof body.solarCharge === 'number' && body.solarCharge >= 0 ? Math.round(body.solarCharge) : 0,
        lastPosition: effectivePos,
      });
      if (liveClient && liveClient.activeCharacterId === targetCharId && effectivePos) {
        if (!isLiveWalking && liveClient.roomType === effectivePos.roomType && Math.hypot(effectivePos.x - liveClient.x, effectivePos.y - liveClient.y) <= 240) {
          liveClient.x = effectivePos.x;
          liveClient.y = effectivePos.y;
        }
        liveClient._lastSavedRoomType = effectivePos.roomType;
        liveClient._lastSavedX = effectivePos.x;
        liveClient._lastSavedY = effectivePos.y;
        liveClient._lastSavedAt = Date.now();
      }
      await accounts.flushToPostgres();
      sendJson(res, 200, { ok: true, profile: accounts.toPublicProfile(acc) });
      return true;
    }

    if (pathname === '/api/auth/guest' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const rawReqTok = extractRequestToken(req, body);
      const existing = await verifyWithRefresh(rawReqTok);
      if (existing) {
        sendJson(res, 200, {
          ok: true,
          token: accounts.signToken(existing.id),
          profile: accounts.toPublicProfile(existing),
        });
        return true;
      }
      if (rawReqTok && !accounts.dbConnected) {
        sendJson(res, 503, {
          ok: false,
          dbOffline: true,
          error: 'Database unavailable on this realm; preserving existing GlimmerFall session token.',
        });
        return true;
      }
      const { account, token } = accounts.createGuestAccount({
        preferredName: body.preferredName,
        faction: body.faction,
        classId: body.classId,
        clientProgression: body.clientProgression,
      });
      await accounts.flushToPostgres();
      sendJson(res, 200, { ok: true, token, profile: accounts.toPublicProfile(account) });
      return true;
    }

    if (pathname === '/api/auth/register' && req.method === 'POST') {
      const body = await readJsonBody(req);
      await accounts.ensureFreshFromPostgres({ username: body.username });
      const currentAcc = await verifyWithRefresh(extractRequestToken(req, body));
      const { account, token } = accounts.registerAccount({
        username: body.username,
        password: body.password,
        displayName: body.displayName,
        faction: body.faction,
        classId: body.classId,
        orderTag: body.orderTag,
        orderName: body.orderName,
        loadout: body.loadout,
        equipment: body.equipment,
        tcgHandle: body.tcgHandle,
        upgradeAccountId: currentAcc ? currentAcc.id : null,
        clientProgression: body.clientProgression,
      });
      await accounts.flushToPostgres();
      if (rooms) rooms.refreshClientFromAccount(account.id);
      sendJson(res, 200, { ok: true, token, profile: accounts.toPublicProfile(account) }, req, {
        'Set-Cookie': buildPassCookieHeader(req, token),
      });
      return true;
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await readJsonBody(req);
      await accounts.ensureFreshFromPostgres({ username: body.username });
      const { account, token } = accounts.loginAccount({
        username: body.username,
        password: body.password,
      });
      await accounts.flushToPostgres();
      sendJson(res, 200, { ok: true, token, profile: accounts.toPublicProfile(account) }, req, {
        'Set-Cookie': buildPassCookieHeader(req, token),
      });
      return true;
    }

    if (pathname === '/api/auth/sso/glimmerfall' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const currentAcc = await verifyWithRefresh(extractRequestToken(req, body));

      if (body.ssoToken) {
        const verifiedSsoAcc = await verifyWithRefresh(body.ssoToken);
        if (verifiedSsoAcc) {
          const token = accounts.signToken(verifiedSsoAcc.id);
          if (rooms) rooms.refreshClientFromAccount(verifiedSsoAcc.id);
          sendJson(res, 200, { ok: true, token, profile: accounts.toPublicProfile(verifiedSsoAcc) });
          return true;
        }
      }

      if (!currentAcc) {
        const created = accounts.createGuestAccount({
          preferredName: body.tcgHandle || 'Summoner',
          faction: body.faction || 'Solari',
          classId: body.classId || 'solari_vanguard',
        });
        const linked = accounts.linkGlimmerFallTcgAccount(created.account.id, body);
        await accounts.flushToPostgres();
        sendJson(res, 200, {
          ok: true,
          token: created.token,
          profile: accounts.toPublicProfile(linked),
        });
        return true;
      }

      const updated = accounts.linkGlimmerFallTcgAccount(currentAcc.id, body);
      await accounts.flushToPostgres();
      if (rooms) rooms.refreshClientFromAccount(updated.id);
      sendJson(res, 200, {
        ok: true,
        token: accounts.signToken(updated.id),
        profile: accounts.toPublicProfile(updated),
      });
      return true;
    }

    if (pathname === '/api/account/profile' && (req.method === 'PATCH' || req.method === 'POST')) {
      const body = await readJsonBody(req);
      const currentAcc = await verifyWithRefresh(extractRequestToken(req, body));
      if (!currentAcc) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized' });
        return true;
      }
      const updated = accounts.updateProfile(currentAcc.id, body);
      await accounts.flushToPostgres();
      if (rooms) rooms.refreshClientFromAccount(updated.id);
      sendJson(res, 200, { ok: true, profile: accounts.toPublicProfile(updated) });
      return true;
    }

    if (pathname === '/api/characters' && req.method === 'GET') {
      const currentAcc = await verifyWithRefresh(extractRequestToken(req) || url.searchParams.get('token'));
      if (!currentAcc) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized' });
        return true;
      }
      sendJson(res, 200, {
        ok: true,
        characters: accounts.listCharacters(currentAcc.id),
        activeCharacterId: currentAcc.activeCharacterId,
      });
      return true;
    }

    if (pathname === '/api/characters' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const currentAcc = await verifyWithRefresh(extractRequestToken(req, body));
      if (!currentAcc) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized' });
        return true;
      }
      const prevClientBeforeFlush = rooms?.getClientById(currentAcc.id) || null;
      const hadLiveClientBeforeFlush = Boolean(prevClientBeforeFlush);
      const prevCharId = prevClientBeforeFlush?.activeCharacterId || null;
      const charObj = accounts.createOrSelectCharacter(currentAcc.id, body);
      await accounts.flushToPostgres();
      if (rooms) {
        const liveBeforeRefresh = rooms.getClientById(currentAcc.id);
        const wsJoinedSameCharMidFlush = !hadLiveClientBeforeFlush && liveBeforeRefresh?.activeCharacterId === charObj.id;
        rooms.refreshClientFromAccount(currentAcc.id);
        const liveClient = rooms.getClientById(currentAcc.id);
        if (liveClient && !wsJoinedSameCharMidFlush) {
          const targetRoom = (charObj.lastPosition?.roomType && charObj.lastPosition.roomType !== ROOM_TYPES.ARENA_3V3 && ROOM_CONFIGS[charObj.lastPosition.roomType])
            ? charObj.lastPosition.roomType
            : body.enterRealm;
          const charChanged = (liveBeforeRefresh?.activeCharacterId || prevCharId) !== charObj.id;
          const roomChanged = Boolean(targetRoom && liveClient.roomType !== targetRoom);
          if (charChanged || roomChanged) {
            if (charObj.lastPosition?.roomType && charObj.lastPosition.roomType !== ROOM_TYPES.ARENA_3V3 && ROOM_CONFIGS[charObj.lastPosition.roomType]) {
              rooms.joinRoom(liveClient, charObj.lastPosition.roomType, null, charObj.lastPosition.x, charObj.lastPosition.y);
            } else if (body.enterRealm) {
              const hasBodyCoords = body.x !== null && body.x !== undefined && body.y !== null && body.y !== undefined && Number.isFinite(Number(body.x)) && Number.isFinite(Number(body.y));
              rooms.joinRoom(
                liveClient,
                body.enterRealm,
                null,
                hasBodyCoords ? Number(body.x) : null,
                hasBodyCoords ? Number(body.y) : null,
              );
            }
          }
        }
      }
      sendJson(res, 200, {
        ok: true,
        character: charObj,
        profile: accounts.toPublicProfile(currentAcc),
      });
      return true;
    }

    if (pathname === '/api/characters' && req.method === 'DELETE') {
      const body = await readJsonBody(req);
      const currentAcc = await verifyWithRefresh(extractRequestToken(req, body));
      if (!currentAcc) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized' });
        return true;
      }
      accounts.deleteCharacter(currentAcc.id, body.characterId || url.searchParams.get('id'));
      await accounts.flushToPostgres();
      if (rooms) rooms.refreshClientFromAccount(currentAcc.id);
      sendJson(res, 200, { ok: true, profile: accounts.toPublicProfile(currentAcc) });
      return true;
    }

    if (pathname === '/api/admin/auth' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const pw = req.headers['x-admin-password'] || body.password || '';
      if (!accounts.verifyAdminPassword(pw)) {
        sendJson(res, 401, { ok: false, error: 'Invalid admin password.' });
        return true;
      }
      const summary = await accounts.listSerialKeys();
      sendJson(res, 200, { ok: true, ...summary });
      return true;
    }

    if (pathname === '/api/admin/keys' && req.method === 'GET') {
      const pw = req.headers['x-admin-password'] || url.searchParams.get('password') || '';
      if (!accounts.verifyAdminPassword(pw)) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized: invalid admin password.' });
        return true;
      }
      const summary = await accounts.listSerialKeys();
      sendJson(res, 200, { ok: true, ...summary });
      return true;
    }

    if (pathname === '/api/admin/keys/generate' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const pw = req.headers['x-admin-password'] || body.password || '';
      if (!accounts.verifyAdminPassword(pw)) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized: invalid admin password.' });
        return true;
      }
      const created = await accounts.generateSerialKeys({
        count: body.count || 1,
        note: body.note || '',
        tier: body.tier || 'founder',
      });
      const summary = await accounts.listSerialKeys();
      sendJson(res, 200, { ok: true, created, ...summary });
      return true;
    }

    if ((pathname === '/api/admin/keys/revoke' && req.method === 'POST') || (pathname === '/api/admin/keys' && req.method === 'DELETE')) {
      const body = await readJsonBody(req);
      const pw = req.headers['x-admin-password'] || body.password || url.searchParams.get('password') || '';
      if (!accounts.verifyAdminPassword(pw)) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized: invalid admin password.' });
        return true;
      }
      const targetKey = body.key || url.searchParams.get('key') || '';
      const result = await accounts.revokeSerialKey(targetKey);
      if (result.error) {
        sendJson(res, 400, { ok: false, error: result.error });
        return true;
      }
      const summary = await accounts.listSerialKeys();
      sendJson(res, 200, { ok: true, revoked: result.key, ...summary });
      return true;
    }

    if (pathname === '/api/account/redeem-key' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const currentAcc = await verifyWithRefresh(extractRequestToken(req, body));
      const result = await accounts.redeemSerialKey(
        currentAcc?.id || null,
        body.key,
        body.displayName || currentAcc?.displayName || 'Adventurer'
      );
      if (result.error) {
        sendJson(res, 400, { ok: false, error: result.error });
        return true;
      }
      if (currentAcc && rooms) {
        rooms.refreshClientFromAccount(currentAcc.id);
      }
      sendJson(res, 200, {
        ok: true,
        key: result.key,
        editionTier: result.editionTier,
        profile: result.profile || null,
      });
      return true;
    }

    // ---- 1v1 GlimmerFallTCG.com Tavern Card Duel Endpoints ----
    if (pathname === '/api/tcg/cards' && req.method === 'GET') {
      const cards = await tcgEngine.getCards(url.searchParams.get('refresh') === '1');
      sendJson(res, 200, { ok: true, total: cards.length, cards });
      return true;
    }

    if (pathname === '/api/tcg/decks' && req.method === 'GET') {
      const data = await tcgEngine.getDecks(url.searchParams.get('refresh') === '1');
      sendJson(res, 200, { ok: true, ...data });
      return true;
    }

    if (pathname === '/api/tcg/decks' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const currentAcc = await verifyWithRefresh(extractRequestToken(req, body));
      const saved = await tcgEngine.saveDeck({
        username: body.username || currentAcc?.displayName || 'Summoner',
        deckName: body.deck_name || body.deckName || 'Custom Tavern Deck',
        deckCards: body.deck_cards || body.deckCards || [],
      });
      sendJson(res, 200, { ok: true, deck: saved });
      return true;
    }

    if (pathname === '/api/tcg/matchmaking' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const currentAcc = await verifyWithRefresh(extractRequestToken(req, body));
      const matchRes = await tcgEngine.startMatch({
        username: body.username || currentAcc?.displayName || 'Summoner',
        playerId: currentAcc?.id || body.playerId || null,
        deckId: body.deckId,
        deckName: body.deckName,
        faction: body.faction,
        deckCards: body.deckCards,
        vsAI: Boolean(body.vsAI),
        aiDeckName: body.aiDeckName,
        roomCode: body.roomCode,
      });
      sendJson(res, 200, { ok: true, ...matchRes });
      return true;
    }

    if (pathname === '/api/tcg/match' && req.method === 'GET') {
      const matchId = url.searchParams.get('id');
      const slot = Number(url.searchParams.get('slot') || 1);
      const isSpectator = url.searchParams.get('isSpectator') === 'true';
      const matchRes = await tcgEngine.getMatch(matchId, slot, isSpectator);
      sendJson(res, 200, { ok: true, ...matchRes });
      return true;
    }

    if (pathname === '/api/tcg/action' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const actRes = await tcgEngine.performAction({
        matchId: body.matchId,
        slot: body.slot || 1,
        action: body.action,
        payload: body.payload || {},
      });
      sendJson(res, 200, actRes);
      return true;
    }

    if (pathname === '/api/tcg/featured' && req.method === 'GET') {
      sendJson(res, 200, { ok: true, matches: tcgEngine.listLiveMatches() });
      return true;
    }

    if (pathname === '/api/exchange/history' && req.method === 'GET') {
      const itemId = url.searchParams.get('itemId') || '';
      const limit = Number(url.searchParams.get('limit') || 25);
      const history = rooms?.exchange ? rooms.exchange.getItemPriceHistory(itemId, limit) : [];
      sendJson(res, 200, { ok: true, itemId: itemId || null, history });
      return true;
    }

    if (pathname === '/api/hiscores' && req.method === 'GET') {
      const category = url.searchParams.get('category') || 'overall';
      const page = Number(url.searchParams.get('page') || 1);
      const pageSize = Number(url.searchParams.get('limit') || 20);
      const search = url.searchParams.get('search') || '';
      const board = accounts.getHiscores({ category, page, pageSize, search });
      sendJson(res, 200, { ok: true, ...board });
      return true;
    }

    sendJson(res, 404, { ok: false, error: `Unknown API endpoint: ${pathname}` });
    return true;
  } catch (err) {
    sendJson(res, 400, { ok: false, error: err.message || 'Request failed' });
    return true;
  }
}

export function createGlimmerFallServer() {
  const accounts = new AccountsStore();

  let rooms = null;
  const parties = new PartyManager(
    (id) => rooms?.getClientById(id),
    (name) => rooms?.findClientByName(name)
  );

  const exchange = new ExchangeManager({
    accountsStore: accounts,
    getClientById: (id) => rooms?.getClientById(id),
    broadcastToAll: (msg) => rooms?.broadcastToAll(msg),
  });

  const guilds = new GuildManager({
    accountsStore: accounts,
    getClientById: (id) => rooms?.getClientById(id),
    findClientByName: (name) => rooms?.findClientByName(name),
  });

  const ready = accounts.init().then(async () => {
    await exchange.initAsync(accounts.db);
    await guilds.initAsync(accounts.db);
  });

  const trades = new TradeManager({
    accountsStore: accounts,
    getClientById: (id) => rooms?.getClientById(id),
    findClientByName: (name) => rooms?.findClientByName(name),
  });

  const duels = new DuelManager({
    getClientById: (id) => rooms?.getClientById(id),
    findClientByName: (name) => rooms?.findClientByName(name),
    getRoomById: (id) => rooms?.rooms.get(id),
    broadcastToRoom: (room, msg) => rooms?.broadcastToRoom(room, msg),
  });

  rooms = new RoomManager({
    accountsStore: accounts,
    partyManager: parties,
    exchangeManager: exchange,
    tradeManager: trades,
    duelManager: duels,
    guildManager: guilds,
  });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    // Lightweight keep-alive endpoint for cron-job.org / monitoring
    if (pathname === '/ping') {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, CORS_HEADERS);
        res.end();
        return;
      }
      if (req.method === 'HEAD') {
        res.writeHead(200, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Length': '0',
          ...CORS_HEADERS,
        });
        res.end();
        return;
      }
      const body = 'pong';
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
        ...CORS_HEADERS,
      });
      res.end(body);
      return;
    }

    await ready;
    const handledApi = await handleApiRequest(req, res, { accounts, rooms });
    if (handledApi) return;

    // Serve hidden /admin portal and /newcards design showcase directly from public/ or dist/
    if (pathname === '/admin' || pathname === '/admin/' || pathname === '/admin/index.html') {
      const pubAdmin = path.resolve(__dirname, '../public/admin/index.html');
      const distAdmin = path.resolve(DIST_DIR, 'admin/index.html');
      const targetAdmin = fs.existsSync(pubAdmin) ? pubAdmin : (fs.existsSync(distAdmin) ? distAdmin : null);
      if (targetAdmin) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        fs.createReadStream(targetAdmin).pipe(res);
        return;
      }
    }

    if (pathname === '/newcards' || pathname === '/newcards/' || pathname === '/newcards/index.html') {
      const pubNewCards = path.resolve(__dirname, '../public/newcards/index.html');
      const distNewCards = path.resolve(DIST_DIR, 'newcards/index.html');
      const targetNewCards = fs.existsSync(pubNewCards) ? pubNewCards : (fs.existsSync(distNewCards) ? distNewCards : null);
      if (targetNewCards) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        fs.createReadStream(targetNewCards).pipe(res);
        return;
      }
    }

    // Production static file serving from dist/
    if (fs.existsSync(DIST_DIR)) {
      let rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      if (rel === 'game.html' || rel === 'game') rel = 'index.html';
      let fullPath = path.resolve(DIST_DIR, rel);
      if (fs.existsSync(fullPath) && fs.statSync(fullPath).isDirectory()) {
        fullPath = path.join(fullPath, 'index.html');
      }
      if (fullPath.startsWith(DIST_DIR) && fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        const ext = path.extname(fullPath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        fs.createReadStream(fullPath).pipe(res);
        return;
      }
    }

    sendJson(res, 404, { ok: false, error: 'Not found' });
  });

  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false, // Disables compression overhead and buffer queues for low latency
  });

  server.on('upgrade', async (req, socket, head) => {
    socket.setNoDelay(true); // Disable Nagle's algorithm on TCP socket to prevent 200ms packet bunching
    socket.setKeepAlive(true, 15000);
    await ready;
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    // Accounts/characters created or edited through the Vercel serverless /api live only in Neon;
    // pull the latest copy before authenticating so the WS session sees them.
    // (Skip the forced reload if that account is already online here, to protect unsaved progress.)
    try {
      const sub = accounts.decodeTokenSubject(url.searchParams.get('token'));
      if (sub) {
        await accounts.ensureFreshFromPostgres({ id: sub, force: !rooms.clients.has(sub) });
      }
    } catch (_) {}

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, url);
    });
  });

  const ipConnections = new Map();
  const MAX_CONCURRENT_PER_IP = 15;
  const accountRecentLogins = new Map();
  const MAX_LOGINS_PER_WINDOW = 5;
  const LOGIN_WINDOW_MS = 6000;

  wss.on('connection', (ws, _req, url) => {
    const rawIp = _req.headers['x-forwarded-for']?.split(',')[0]?.trim() || _req.socket?.remoteAddress || 'unknown';
    const curIpCount = ipConnections.get(rawIp) || 0;
    if (curIpCount >= MAX_CONCURRENT_PER_IP) {
      try {
        ws.send(JSON.stringify({
          type: 'sys_msg',
          category: 'system',
          text: '[Security] Concurrent connection limit reached for your network.',
        }));
        ws.close(1008, 'Too many connections from IP');
      } catch (_) {}
      return;
    }
    ipConnections.set(rawIp, curIpCount + 1);

    let cleanedIp = false;
    const cleanupIp = () => {
      if (cleanedIp) return;
      cleanedIp = true;
      const rem = (ipConnections.get(rawIp) || 1) - 1;
      if (rem <= 0) ipConnections.delete(rawIp);
      else ipConnections.set(rawIp, rem);
    };

    if (ws._socket) {
      ws._socket.setNoDelay(true);
      ws._socket.setKeepAlive(true, 15000);
    }

    // RFC 6455 Ping/Pong Heartbeat to keep ngrok & intermediate reverse proxies alive
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });
    const heartbeatTimer = setInterval(() => {
      if (ws.readyState !== 1) {
        clearInterval(heartbeatTimer);
        return;
      }
      if (ws.isAlive === false) {
        clearInterval(heartbeatTimer);
        try { ws.terminate(); } catch (_) {}
        return;
      }
      ws.isAlive = false;
      try { ws.ping(); } catch (_) {}
    }, 12000);

    const token = url.searchParams.get('token');
    const preferredRoom = url.searchParams.get('room') || null;
    const reqCharId = url.searchParams.get('characterId') || null;
    const reqX = url.searchParams.get('x');
    const reqY = url.searchParams.get('y');
    let account = token ? accounts.verifyToken(token) : null;
    let issuedToken = null;

    if (!account && token && !accounts.dbConnected) {
      try {
        ws.send(JSON.stringify({
          type: 'sys_msg',
          category: 'system',
          text: '⚠️ Local realm database is offline (dbConnected: false). Your saved character session was preserved rather than replaced with a Level 1 guest.',
        }));
        ws.close(4401, 'Database offline for token verification');
      } catch (_) {}
      clearInterval(heartbeatTimer);
      cleanupIp();
      return;
    }

    if (!account) {
      const created = accounts.createGuestAccount({
        preferredName: url.searchParams.get('name') || undefined,
        faction: url.searchParams.get('faction') || 'Solari',
        classId: url.searchParams.get('classId') || 'solari_vanguard',
      });
      account = created.account;
      issuedToken = created.token;
    }

    const now = Date.now();
    const recentTimes = (accountRecentLogins.get(account.id) || []).filter((t) => now - t < LOGIN_WINDOW_MS);
    if (recentTimes.length >= MAX_LOGINS_PER_WINDOW) {
      try {
        ws.send(JSON.stringify({
          type: 'sys_msg',
          category: 'system',
          text: '[Security] Rapid reconnect rate limit reached. Please wait a few seconds.',
        }));
        ws.close(4029, 'Rate limit exceeded');
      } catch (_) {}
      cleanupIp();
      return;
    }
    recentTimes.push(now);
    accountRecentLogins.set(account.id, recentTimes);

    if (accounts.isAccountBanned(account)) {
      try {
        ws.send(JSON.stringify({ type: 'sys_msg', category: 'combat', text: `[Moderation] Account suspended${account.banReason ? `: ${account.banReason}` : '.'}` }));
        ws.close(4403, 'Account suspended');
      } catch (_) {}
      clearInterval(heartbeatTimer);
      cleanupIp();
      return;
    }

    const session = rooms.attachConnection(ws, account, preferredRoom, reqX, reqY, reqCharId);
    if (issuedToken) {
      session.send({ type: 'session_token', token: issuedToken });
    }

    let packetTokens = WS_PACKET_BUCKET_MAX;
    let packetRefillAt = Date.now();
    let floodDrops = 0;
    let parseErrors = 0;

    ws.on('message', (raw) => {
      const frameBytes = typeof raw === 'string' ? Buffer.byteLength(raw) : (raw?.length || 0);
      if (frameBytes > MAX_WS_FRAME_BYTES) {
        try { ws.close(1009, 'Frame too large'); } catch (_) {}
        return;
      }

      const now = Date.now();
      const refill = ((now - packetRefillAt) / 1000) * WS_PACKET_REFILL_PER_SEC;
      if (refill > 0) {
        packetTokens = Math.min(WS_PACKET_BUCKET_MAX, packetTokens + refill);
        packetRefillAt = now;
      }
      if (packetTokens < 1) {
        floodDrops += 1;
        if (floodDrops > 120) {
          try { ws.close(1008, 'Rate limit exceeded'); } catch (_) {}
        }
        return;
      }
      packetTokens -= 1;

      try {
        const msg = JSON.parse(String(raw));
        // Immediate low-latency ping response
        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', ts: msg.ts, serverTs: Date.now() }));
          return;
        }
        rooms.handlePacket(session, msg);
      } catch (err) {
        parseErrors += 1;
        // Keep normal play quiet; only the first few malformed frames are logged.
        if (parseErrors <= 3) console.warn('[WS] Dropped malformed frame:', err?.message || err);
        if (parseErrors > 200) {
          try { ws.close(1008, 'Malformed frames'); } catch (_) {}
        }
      }
    });

    ws.on('close', () => {
      cleanupIp();
      clearInterval(heartbeatTimer);
      rooms.removeClient(session);
    });

    ws.on('error', () => {
      cleanupIp();
      clearInterval(heartbeatTimer);
      rooms.removeClient(session);
    });
  });

  const shutdown = async () => {
    for (const client of rooms.clients.values()) {
      rooms.saveClientState(client);
    }
    rooms.stop();
    exchange.save();
    await exchange.flush().catch(() => {});
    await guilds.flush().catch(() => {});
    await accounts.flushToPostgres().catch(() => {});
  };

  return { server, wss, accounts, parties, exchange, trades, duels, guilds, rooms, ready, shutdown };
}

const isMain =
  Boolean(process.env.pm_id !== undefined || process.env.PM2_HOME) ||
  (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url));
if (isMain) {
  const app = createGlimmerFallServer();
  app.ready.then(() => {
    app.server.listen(PORT, HOST, () => {
      console.log(
        `[GlimmerFall 2D MMO Server] Authoritative ${TICK_RATE}Hz server listening on http://${HOST}:${PORT} (Neon DB: ${app.accounts.dbConnected ? 'CONNECTED' : 'LOCAL'})`
      );
    });
  });

  process.on('SIGINT', async () => {
    await app.shutdown();
    process.exit(0);
  });
  process.on('SIGTERM', async () => {
    await app.shutdown();
    process.exit(0);
  });
}
