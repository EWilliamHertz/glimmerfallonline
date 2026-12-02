// ==========================================
// Glimmer Pass — Floating Cross-World HUD Widget for www.glimmerfall.online
// Displays unified account status, all 3 cross-world milestone quests,
// and syncs +500 Glimmer / Emberwing Companion Pet rewards.
// ==========================================

const PASS_API_BASE = '';

export function initGlimmerPassWidget() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('gf-pass-fab')) return;

  const style = document.createElement('style');
  style.textContent = `
    #gf-pass-fab {
      position: fixed; right: 14px; bottom: 14px; z-index: 9500;
      display: flex; align-items: center; gap: 6px;
      padding: 8px 13px; border-radius: 999px;
      border: 1px solid rgba(250, 204, 21, 0.55);
      background: linear-gradient(135deg, rgba(17, 13, 34, 0.94), rgba(35, 22, 60, 0.94));
      color: #fde68a; font: 700 12px/1 system-ui, -apple-system, sans-serif;
      cursor: pointer; box-shadow: 0 10px 28px rgba(0,0,0,0.45);
    }
    #gf-pass-fab:hover { border-color: #facc15; transform: translateY(-1px); }
    #gf-pass-modal {
      position: fixed; inset: 0; z-index: 9600; display: none;
      align-items: center; justify-content: center;
      background: rgba(6, 7, 16, 0.72); backdrop-filter: blur(4px);
      font-family: system-ui, -apple-system, sans-serif;
    }
    #gf-pass-modal.open { display: flex; }
    .gf-pass-card {
      width: min(440px, 92vw); max-height: 88vh; overflow-y: auto;
      background: #0f1222; color: #f8fafc; border-radius: 16px;
      border: 1px solid rgba(250, 204, 21, 0.35); padding: 20px;
      box-shadow: 0 24px 60px rgba(0,0,0,0.65);
    }
    .gf-pass-hdr { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
    .gf-pass-title { font-size: 17px; font-weight: 800; color: #facc15; margin: 0; }
    .gf-pass-close { background: none; border: 0; color: #94a3b8; font-size: 20px; cursor: pointer; }
    .gf-pass-q {
      border: 1px solid rgba(148,163,184,0.22); border-radius: 10px; padding: 10px 12px;
      margin-bottom: 8px; background: rgba(15, 23, 42, 0.75);
    }
    .gf-pass-q.done { border-color: rgba(74, 222, 128, 0.45); background: rgba(20, 83, 45, 0.22); }
    .gf-pass-q-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-weight: 700; font-size: 13px; }
    .gf-pass-q-desc { font-size: 11px; color: #cbd5e1; margin: 4px 0; }
    .gf-pass-q-rew { font-size: 11px; color: #fcd34d; display: flex; justify-content: space-between; align-items: center; }
    .gf-pass-link { color: #93c5fd; text-decoration: none; font-weight: 600; }
    .gf-pass-btn {
      padding: 8px 12px; border-radius: 8px; border: 0; font-weight: 700; cursor: pointer; font-size: 12px;
      background: linear-gradient(135deg, #f59e0b, #eab308); color: #111827;
    }
    .gf-pass-btn-sec {
      padding: 6px 10px; border-radius: 8px; border: 1px solid rgba(148,163,184,0.3);
      background: #1e293b; color: #e2e8f0; cursor: pointer; font-size: 11px; font-weight: 600;
    }
    .gf-pass-input {
      width: 100%; box-sizing: border-box; padding: 8px 10px; margin-bottom: 8px;
      border-radius: 8px; border: 1px solid rgba(148,163,184,0.3); background: #0b1120; color: #fff; font-size: 13px;
    }
  `;
  document.head.appendChild(style);

  const fab = document.createElement('button');
  fab.id = 'gf-pass-fab';
  fab.type = 'button';
  fab.innerHTML = '<span>✦</span><span>Glimmer Pass</span>';
  document.body.appendChild(fab);

  const modal = document.createElement('div');
  modal.id = 'gf-pass-modal';
  modal.innerHTML = `<div class="gf-pass-card"><div class="gf-pass-hdr"><h2 class="gf-pass-title">✦ Glimmer Pass</h2><button class="gf-pass-close" aria-label="Close">&times;</button></div><div id="gf-pass-body">Loading...</div></div>`;
  document.body.appendChild(modal);

  const bodyEl = modal.querySelector('#gf-pass-body');
  modal.querySelector('.gf-pass-close').addEventListener('click', () => modal.classList.remove('open'));
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.remove('open'); });

  function getAuthHeaders() {
    const tok = localStorage.getItem('glimmerfall_auth_token') || localStorage.getItem('gf_token') || '';
    const hdrs = { 'Content-Type': 'application/json' };
    if (tok) hdrs.Authorization = `Bearer ${tok}`;
    return hdrs;
  }

  async function refreshPass() {
    try {
      const res = await fetch(`${PASS_API_BASE}/api/pass/me`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      renderBody(data);
    } catch (_) {
      bodyEl.innerHTML = '<p style="font-size:12px;color:#fca5a5;">Unable to reach Glimmer Pass service.</p>';
    }
  }

  function renderBody(data) {
    const pass = data?.pass || null;
    const quests = pass?.quests || data?.quests || [];
    const headerHtml = pass
      ? `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;padding:8px 10px;border-radius:10px;background:rgba(30,41,59,0.65);">
           <div>
             <div style="font-size:13px;font-weight:700;color:#fef08a;">${escapeHtml(pass.displayName)} ${pass.isGuest ? '(Guest)' : ''}</div>
             <div style="font-size:11px;color:#94a3b8;">Quests: ${pass.completedCount}/${pass.totalQuests} • ${pass.tcgLinked ? `TCG: ${escapeHtml(pass.tcgNickname || 'Linked')}` : 'TCG not linked'}</div>
           </div>
           <button class="gf-pass-btn-sec" id="gf-pass-logout">Sign Out</button>
         </div>`
      : `<div style="margin-bottom:12px;padding:10px;border-radius:10px;background:rgba(30,41,59,0.6);">
           <div style="font-size:12px;color:#cbd5e1;margin-bottom:8px;">Sign in once to sync rewards across all 6 GlimmerFall worlds.</div>
           <input id="gf-pass-u" class="gf-pass-input" placeholder="Username" />
           <input id="gf-pass-p" type="password" class="gf-pass-input" placeholder="Password" />
           <div id="gf-pass-err" style="font-size:11px;color:#fca5a5;margin-bottom:6px;"></div>
           <div style="display:flex;gap:8px;">
             <button class="gf-pass-btn" id="gf-pass-login" style="flex:1;">Sign In</button>
             <button class="gf-pass-btn-sec" id="gf-pass-reg" style="flex:1;">Create ID</button>
           </div>
         </div>`;

    const questsHtml = quests.map((q) => {
      const done = Boolean(q.completed);
      const canClaimOnline = done && q.rewards?.online && !q.rewardClaims?.online;
      return `<div class="gf-pass-q ${done ? 'done' : ''}">
        <div class="gf-pass-q-top">
          <span>${done ? '✅' : '✦'} ${escapeHtml(q.title)}</span>
          <span style="font-size:11px;color:${done ? '#4ade80' : '#94a3b8'};">${done ? 'Completed' : 'In Progress'}</span>
        </div>
        <div class="gf-pass-q-desc">${escapeHtml(q.description)}</div>
        <div class="gf-pass-q-rew">
          <span>Reward: ${escapeHtml(q.rewardLabel)}</span>
          ${canClaimOnline
            ? `<button class="gf-pass-btn" data-claim-quest="${escapeHtml(q.id)}">Claim</button>`
            : `<a class="gf-pass-link" href="${escapeHtml(q.sourceUrl)}" target="_blank" rel="noopener">Go &rarr;</a>`}
        </div>
      </div>`;
    }).join('');

    bodyEl.innerHTML = headerHtml + questsHtml;

    const logoutBtn = bodyEl.querySelector('#gf-pass-logout');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async () => {
        await fetch(`${PASS_API_BASE}/api/pass/logout`, { method: 'POST', credentials: 'include' });
        refreshPass();
      });
    }
    const doAuth = async (mode) => {
      const username = bodyEl.querySelector('#gf-pass-u')?.value.trim();
      const password = bodyEl.querySelector('#gf-pass-p')?.value || '';
      const errEl = bodyEl.querySelector('#gf-pass-err');
      if (!username || !password) { if (errEl) errEl.textContent = 'Enter username & password.'; return; }
      const res = await fetch(`${PASS_API_BASE}/api/pass/${mode}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, displayName: username }),
      });
      const out = await res.json();
      if (!res.ok || !out.ok) { if (errEl) errEl.textContent = out.error || 'Failed.'; return; }
      if (out.token) localStorage.setItem('glimmerfall_auth_token', out.token);
      refreshPass();
    };
    bodyEl.querySelector('#gf-pass-login')?.addEventListener('click', () => doAuth('login'));
    bodyEl.querySelector('#gf-pass-reg')?.addEventListener('click', () => doAuth('register'));
    bodyEl.querySelectorAll('[data-claim-quest]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const questId = btn.getAttribute('data-claim-quest');
        await fetch(`${PASS_API_BASE}/api/pass/rewards/claim`, {
          method: 'POST',
          credentials: 'include',
          headers: getAuthHeaders(),
          body: JSON.stringify({ questId, world: 'online' }),
        });
        refreshPass();
      });
    });

    if (pass) {
      fab.innerHTML = `<span>✦</span><span>Glimmer Pass (${pass.completedCount}/${pass.totalQuests})</span>`;
    }
  }

  fab.addEventListener('click', () => {
    modal.classList.add('open');
    refreshPass();
  });

  // Initial background status check
  refreshPass();
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
