// ==========================================
// GlimmerFall Universe Portal & 7-World Nexus Switcher
// Synchronizes Equipment (Mouse & Keyboard) vs Touchscreen (Virtual D-Pad)
// across all GlimmerFall domains via .glimmerfall.online cookie + URL param.
// ==========================================

import { toggleTouchControls } from './touch.js';

const COOKIE_NAME = 'gf_controls';

export const UNIVERSE_SITES = [
  {
    id: 'tcg',
    label: 'GlimmerFall TCG',
    tag: 'TCG & STORE',
    badge: '✦ HOLO FOIL',
    accent: '#F2A900',
    visualType: 'foil-card',
    thumb: 'https://wqnuijtdmorxprhl.public.blob.vercel-storage.com/glimmerfall/awk-cards/AWK_011_trim.webp',
    thumbBg: 'https://wqnuijtdmorxprhl.public.blob.vercel-storage.com/glimmerfall/awk-art/AWK_011_art.webp',
    url: 'https://www.glimmerfalltcg.com',
    description: 'Tactical digital Battle Arena, 322-card First Edition Oracle, Deck Builder, and physical Collector Store.',
    equipmentDesc: 'Mouse & Keyboard drag-and-drop Arena board and wide Deck Builder.',
    touchDesc: 'Touch-first Arena card controls and mobile navigation bar.',
  },
  {
    id: 'mmorpg',
    label: 'GlimmerFall Online',
    tag: '2D MMORPG',
    badge: '24 ZONES · PVP',
    accent: '#38BDF8',
    visualType: 'art',
    thumb: 'https://wqnuijtdmorxprhl.public.blob.vercel-storage.com/glimmerfall/awk-art/AWK_001_art.webp',
    hoverThumb: '/previews/mmorpg.webp',
    url: 'https://www.glimmerfall.online',
    description: 'Explore 24 World Atlas zones, conquer Mythic Keystone Crypts, and battle in 3v3 Outpost Sieges.',
    equipmentDesc: 'Mouse & Keyboard hotbars. Hides all on-screen Touch D-Pads.',
    touchDesc: 'On-screen Virtual Thumbstick with Sprint, Target, Glimmer & Act buttons.',
  },
  {
    id: 'manga',
    label: 'GlimmerFall Manga',
    tag: 'SEASON 1 MANGA',
    badge: 'CH.01–10',
    accent: '#C084FC',
    visualType: 'manga',
    thumb: 'https://uviycqegnbsx1wu2.public.blob.vercel-storage.com/manga/ch-01/001.jpg',
    thumbSecondary: 'https://uviycqegnbsx1wu2.public.blob.vercel-storage.com/manga/ch-01/002.jpg',
    url: 'https://www.manga.glimmerfall.online',
    description: 'Read the canonical 10-chapter Season 1 story arc with synchronized official soundtrack.',
    equipmentDesc: 'Keyboard arrow navigation & desktop wide-spread view.',
    touchDesc: 'Touch-friendly swipe & vertical scroll for tablets and phones.',
  },
  {
    id: 'idle',
    label: 'GlimmerFall Idle',
    tag: 'IDLE RPG',
    badge: 'LV.99 SQUADS',
    accent: '#22E07B',
    visualType: 'art',
    thumb: 'https://wqnuijtdmorxprhl.public.blob.vercel-storage.com/glimmerfall/awk-art/AWK_055_art.webp',
    hoverThumb: '/previews/idle.webp',
    url: 'https://www.idle.glimmerfall.online',
    description: 'Command 4-faction squads, level 7 canonical skills to 99, and harvest Glimmer across the Fractured Nexus.',
    equipmentDesc: 'Mouse & Keyboard. Hides all on-screen Touch D-Pads for a clean desktop HUD.',
    touchDesc: 'Touchscreen & On-Screen D-Pad optimized for iPad and mobile play.',
  },
  {
    id: 'crypts',
    label: 'GlimmerFall: Crypts',
    tag: 'ROGUELIKE',
    badge: 'TWIN-STICK',
    accent: '#F59E0B',
    visualType: 'art',
    thumb: 'https://wqnuijtdmorxprhl.public.blob.vercel-storage.com/glimmerfall/awk-art/AWK_030_art.webp',
    hoverThumb: '/previews/crypts.webp',
    url: 'https://www.crypts.glimmerfall.online',
    description: 'A twin-stick roguelike dungeon crawler featuring procedural exploration, diverse champions, and fast-paced combat.',
    equipmentDesc: 'Mouse & Keyboard (WASD + Arrows/Mouse). Completely hides on-screen Touch D-Pads.',
    touchDesc: 'On-screen Dual Virtual Sticks with thumb Rite & Flash buttons.',
  },
  {
    id: 'jrpg',
    label: 'GlimmerFall Chronicles',
    tag: 'FF-STYLE JRPG',
    badge: 'CTB · 10 CH.',
    accent: '#06B6D4',
    visualType: 'art',
    thumb: 'https://wqnuijtdmorxprhl.public.blob.vercel-storage.com/glimmerfall/awk-art/AWK_084_art.webp',
    hoverThumb: '/previews/jrpg.webp',
    url: 'https://www.jrpg.glimmerfall.online',
    description: 'Classic turn-based CTB combat, 10 canonical chapters, faction combo chains, and 322 collectible card sockets.',
    equipmentDesc: 'Keyboard movement & mouse-driven menus. Hides on-screen Touch D-Pad.',
    touchDesc: 'On-screen Touch D-Pad & tap-to-target tactical menus.',
  },
  {
    id: 'wiki',
    label: 'GlimmerFall Wiki',
    tag: 'WIKI & CODEX',
    badge: 'CODEX · LORE',
    accent: '#F4E3B8',
    visualType: 'art',
    thumb: 'https://wqnuijtdmorxprhl.public.blob.vercel-storage.com/glimmerfall/static/codex-plate.jpg',
    url: 'https://wiki.glimmerfall.online',
    description: 'Official universe encyclopedia & Codex: Covenants, 151 Entity dossiers, 322-card Oracle, Manga archive, and Master Realm OST.',
    equipmentDesc: 'Desktop multi-column Codex layout, instant Ctrl+K search palette, and full Oracle filter tables.',
    touchDesc: 'Slide-out mobile Codex navigation, tap-to-search palette, and responsive lore dossiers.',
  },
];

const TWIN_CHEVRON_LAYOUT = [
  { id: 'mmorpg', slotClass: 'gfp-slot-up-wing gfp-r1c1' },
  { id: 'tcg', slotClass: 'gfp-slot-up-peak gfp-r1c2' },
  { id: 'manga', slotClass: 'gfp-slot-up-wing gfp-r1c3' },
  { id: 'wiki', slotClass: 'gfp-slot-center gfp-r2c2' },
  { id: 'idle', slotClass: 'gfp-slot-down-wing gfp-r3c1' },
  { id: 'crypts', slotClass: 'gfp-slot-down-valley gfp-r3c2' },
  { id: 'jrpg', slotClass: 'gfp-slot-down-wing gfp-r3c3' },
];

const ASSETS = {
  logo: 'https://wqnuijtdmorxprhl.public.blob.vercel-storage.com/glimmerfall/logos/glimmerfall-logo-256.png',
  backdrop: 'https://wqnuijtdmorxprhl.public.blob.vercel-storage.com/glimmerfall/static/hero_bg-LEXvPiF25DW4GwYAIML7yqFaTveuiz.png',
  factions: [
    { name: 'Solari', src: 'https://wqnuijtdmorxprhl.public.blob.vercel-storage.com/glimmerfall/factions/solari_nobg.png' },
    { name: 'Umbri', src: 'https://wqnuijtdmorxprhl.public.blob.vercel-storage.com/glimmerfall/factions/umbri_nobg.png' },
    { name: 'Terra', src: 'https://wqnuijtdmorxprhl.public.blob.vercel-storage.com/glimmerfall/factions/terra_nobg.png' },
    { name: 'Aether', src: 'https://wqnuijtdmorxprhl.public.blob.vercel-storage.com/glimmerfall/factions/aether_nobg.png' },
  ],
};

export function readUniverseControlMode() {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('controls');
    if (fromQuery === 'touch' || fromQuery === 'equipment') {
      writeUniverseControlMode(fromQuery);
      return fromQuery;
    }
  } catch (_) {}
  try {
    const match = document.cookie.match(new RegExp('(?:^|; )' + COOKIE_NAME + '=([^;]*)'));
    const val = match ? decodeURIComponent(match[1]) : null;
    if (val === 'touch' || val === 'equipment') return val;
  } catch (_) {}
  try {
    const saved = localStorage.getItem('glimmerfall_control_mode');
    if (saved === 'touch' || saved === 'equipment') return saved;
    const legacy = localStorage.getItem('glimmerfall_touch_controls');
    if (legacy === '1') return 'touch';
    if (legacy === '0') return 'equipment';
  } catch (_) {}
  const coarse =
    window.matchMedia?.('(pointer: coarse)')?.matches ||
    'ontouchstart' in window ||
    (typeof navigator !== 'undefined' && Number(navigator.maxTouchPoints) > 0);
  return coarse ? 'touch' : 'equipment';
}

export function writeUniverseControlMode(mode) {
  const clean = mode === 'touch' ? 'touch' : 'equipment';
  try {
    localStorage.setItem('glimmerfall_control_mode', clean);
    localStorage.setItem('glimmerfall_touch_controls', clean === 'touch' ? '1' : '0');
  } catch (_) {}
  try {
    const host = window.location.hostname || '';
    const domainAttr = host.endsWith('glimmerfall.online') ? '; domain=.glimmerfall.online' : '';
    const secureAttr = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${COOKIE_NAME}=${clean}${domainAttr}; path=/; max-age=31536000; SameSite=Lax${secureAttr}`;
    document.body.dataset.controlMode = clean;
  } catch (_) {}
  try {
    toggleTouchControls(clean === 'touch');
  } catch (_) {}
  return clean;
}

function buildUniverseHref(baseUrl, controlMode) {
  try {
    const u = new URL(baseUrl);
    u.searchParams.set('controls', controlMode === 'touch' ? 'touch' : 'equipment');
    return u.toString();
  } catch (_) {
    return baseUrl;
  }
}

function renderRealmVisualHtml(s) {
  if (s.visualType === 'foil-card') {
    return `
      <div class="gfp-art-box">
        <div class="gfp-foil-stage">
          <img src="${s.thumbBg}" alt="" aria-hidden="true" referrerpolicy="no-referrer" class="gfp-foil-backdrop" />
          <div class="gfp-holo-card">
            <img src="${s.thumb}" alt="Emberwing Courier Foil Card" referrerpolicy="no-referrer" />
            <span class="gfp-holo-rainbow"></span>
            <span class="gfp-holo-glint"></span>
          </div>
          <span class="gfp-art-badge" style="border-color:rgba(242,169,0,0.55);color:#FCE39D;">${s.badge}</span>
        </div>
      </div>
    `;
  }
  if (s.visualType === 'manga') {
    return `
      <div class="gfp-art-box">
        <div class="gfp-manga-spread">
          <div class="gfp-manga-panel"><img src="${s.thumb}" alt="GlimmerFall Manga Panel 1" referrerpolicy="no-referrer" /></div>
          <div class="gfp-manga-panel"><img src="${s.thumbSecondary}" alt="GlimmerFall Manga Panel 2" referrerpolicy="no-referrer" /></div>
        </div>
        <span class="gfp-art-badge" style="border-color:rgba(192,132,252,0.55);color:#E9D5FF;">${s.badge}</span>
      </div>
    `;
  }
  return `
    <div class="gfp-art-box">
      <img src="${s.thumb}" alt="${s.label}" referrerpolicy="no-referrer" class="${s.hoverThumb ? 'gfp-art-img gfp-art-base' : 'gfp-art-img'}" />
      ${s.hoverThumb ? `<img src="${s.hoverThumb}" alt="${s.label} live gameplay" class="gfp-art-img gfp-art-hover" />` : ''}
      <div class="gfp-art-vignette" style="z-index:2;"></div>
      <span class="gfp-art-badge">${s.badge}</span>
    </div>
  `;
}

const SVG_SPARKLES = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#F2A900" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/></svg>`;
const SVG_CHEVRON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#F2A900" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><path d="m9 18 6-6-6-6"/></svg>`;
const SVG_EXT = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>`;

const PORTAL_CSS = `
  @keyframes gfpHoloRainbow {
    0%, 100% { background-position: 0% 50%; }
    50% { background-position: 100% 50%; }
  }
  @keyframes gfpHoloGlint {
    0% { transform: translateX(-140%) skewX(-18deg); opacity: 0; }
    20% { opacity: 0.9; }
    55% { transform: translateX(220%) skewX(-18deg); opacity: 0; }
    100% { transform: translateX(220%) skewX(-18deg); opacity: 0; }
  }
  #universe-portal-overlay {
    position: fixed; inset: 0; z-index: 9990;
    background: #07080D; color: #f1f5f9;
    font-family: 'Outfit', system-ui, sans-serif;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    padding: 20px 12px; overflow-y: auto; overflow-x: hidden; -webkit-overflow-scrolling: touch; touch-action: pan-y;
    user-select: none; box-sizing: border-box;
  }
  #universe-portal-overlay *, #nexus-switcher-modal * { box-sizing: border-box; }
  #universe-portal-overlay .gfp-bg {
    position: fixed; inset: 0; pointer-events: none;
    background-size: cover; background-position: center; opacity: 0.3; transform: scale(1.05);
  }
  #universe-portal-overlay .gfp-scrim {
    position: fixed; inset: 0; pointer-events: none;
    background: radial-gradient(circle at center, rgba(242,169,0,0.10) 0%, transparent 60%),
                linear-gradient(to bottom, rgba(7,8,13,0.80), rgba(7,8,13,0.60), #07080D);
  }
  .gfp-screen1 {
    position: relative; z-index: 2; width: 100%; max-width: 768px; margin: auto;
    display: flex; flex-direction: column; align-items: center; text-align: center;
  }
  .gfp-factions { display: flex; align-items: center; gap: 16px; margin-bottom: 10px; }
  .gfp-factions img { width: 28px; height: 28px; object-fit: contain; opacity: 0.85; }
  .gfp-logo { width: 96px; height: 96px; object-fit: contain; margin-bottom: 8px; filter: drop-shadow(0 0 26px rgba(242,169,0,0.34)); }
  .gfp-wordmark { font-family: 'Cinzel', serif; font-size: clamp(28px, 4.2vw, 38px); font-weight: 900; letter-spacing: 0.14em; color: #fff; margin: 0 0 4px; line-height: 1.05; }
  .gfp-wordmark span { color: #F2A900; }
  .gfp-kicker { font-size: 12px; text-transform: uppercase; letter-spacing: 0.28em; color: rgba(242,169,0,0.9); margin: 0 0 16px; font-weight: 500; }
  .gfp-enter-btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 12px;
    padding: 12px 32px; border-radius: 12px;
    border: 1px solid rgba(242,169,0,0.6);
    background: linear-gradient(to bottom, rgba(242,169,0,0.25), rgba(242,169,0,0.10));
    color: #FCE39D; font-family: 'Outfit', system-ui, sans-serif; font-size: 14px; font-weight: 600;
    letter-spacing: 0.18em; text-transform: uppercase; line-height: 1.4;
    box-shadow: 0 0 32px rgba(242,169,0,0.22); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
    cursor: pointer; transition: all 0.18s ease;
  }
  .gfp-enter-btn:hover { border-color: #F2A900; background: rgba(242,169,0,0.25); transform: scale(1.03); }
  .gfp-net-wrap { margin-top: 20px; width: 100%; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 14px; }
  .gfp-net-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.22em; color: #94a3b8; margin: 0 0 8px; font-weight: 400; }

  .gfp-chevron-stage { position: relative; width: 100%; max-width: 740px; margin: 0 auto; padding: 14px 2px 16px; }
  .gfp-chevron-lines { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 0; }
  .gfp-chevron-center-gem {
    position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
    width: 24px; height: 24px; border-radius: 999px;
    border: 1px solid rgba(242,169,0,0.55);
    background: radial-gradient(circle, rgba(242,169,0,0.30) 0%, rgba(7,8,13,0.95) 75%);
    color: #F2A900; font-size: 11px; display: flex; align-items: center; justify-content: center;
    box-shadow: 0 0 18px rgba(242,169,0,0.45); pointer-events: none; z-index: 1;
  }
  .gfp-chevron-grid {
    position: relative; z-index: 2; display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    column-gap: 12px; row-gap: 12px; align-items: stretch;
  }
  .gfp-r1c1 { grid-area: 1 / 1; }
  .gfp-r1c2 { grid-area: 1 / 2; }
  .gfp-r1c3 { grid-area: 1 / 3; }
  .gfp-r2c2 { grid-area: 2 / 2; }
  .gfp-r3c1 { grid-area: 3 / 1; }
  .gfp-r3c2 { grid-area: 3 / 2; }
  .gfp-r3c3 { grid-area: 3 / 3; }
  .gfp-slot-up-peak { transform: translateY(-12px); }
  .gfp-slot-up-wing { transform: translateY(10px); }
  .gfp-slot-center { margin: -8px 0; }
  .gfp-slot-down-wing { transform: translateY(-10px); }
  .gfp-slot-down-valley { transform: translateY(12px); }
  .gfp-world-card.is-wiki {
    border-color: rgba(244,227,184,0.42);
    background: linear-gradient(180deg, rgba(212,178,115,0.12), rgba(11,14,23,0.93));
  }

  .gfp-world-card {
    display: flex; flex-direction: column; width: 100%; height: 100%;
    border-radius: 12px; border: 1px solid rgba(255,255,255,0.13);
    background: rgba(11,14,23,0.88); overflow: hidden; text-decoration: none; color: #f8fafc;
    backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
    box-shadow: 0 10px 26px rgba(0,0,0,0.55);
    transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
  }
  .gfp-world-card:hover {
    transform: translateY(-3px) scale(1.02);
    border-color: rgba(242,169,0,0.72);
    box-shadow: 0 14px 30px rgba(0,0,0,0.72), 0 0 22px rgba(242,169,0,0.24);
  }
  .gfp-world-card.is-active {
    border-color: rgba(242,169,0,0.85);
    background: linear-gradient(180deg, rgba(242,169,0,0.14), rgba(11,14,23,0.94));
    box-shadow: 0 10px 28px rgba(0,0,0,0.65), 0 0 24px rgba(242,169,0,0.28);
  }
  .gfp-art-box {
    position: relative; width: 100%; height: 88px; overflow: hidden;
    background: #070910; border-bottom: 1px solid rgba(255,255,255,0.08);
  }
  .gfp-art-img { width: 100%; height: 100%; object-fit: cover; object-position: center 22%; display: block; transform: rotate(0deg); transition: opacity 0.32s ease, transform 0.35s ease; }
  .gfp-art-hover { position: absolute; inset: 0; object-position: center center; opacity: 0; z-index: 1; transform: rotate(0deg); }
  .gfp-world-card:hover .gfp-art-img, .gfp-world-card:focus-visible .gfp-art-img { transform: scale(1.04) rotate(0deg); }
  .gfp-world-card:hover .gfp-art-base, .gfp-world-card:focus-visible .gfp-art-base { opacity: 0; }
  .gfp-world-card:hover .gfp-art-hover, .gfp-world-card:focus-visible .gfp-art-hover { opacity: 1; transform: scale(1.03) rotate(0deg); }
  .gfp-art-vignette {
    position: absolute; inset: 0; pointer-events: none;
    background: linear-gradient(to top, rgba(8,10,18,0.78) 0%, rgba(8,10,18,0.08) 55%, rgba(8,10,18,0.22) 100%);
  }
  .gfp-art-badge {
    position: absolute; right: 6px; bottom: 5px; z-index: 4;
    padding: 1.5px 6px; border-radius: 999px;
    background: rgba(7,8,13,0.82); border: 1px solid rgba(255,255,255,0.18);
    font-size: 8.5px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #f8fafc; white-space: nowrap;
  }
  .gfp-foil-stage {
    position: relative; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; overflow: hidden;
    background: radial-gradient(circle at 50% 45%, rgba(242,169,0,0.34), rgba(8,10,18,0.96) 74%);
  }
  .gfp-foil-backdrop {
    position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center 28%;
    filter: blur(5px) saturate(1.3) brightness(0.48); transform: scale(1.15);
  }
  .gfp-holo-card {
    position: relative; z-index: 2; height: 80px; width: 57px; border-radius: 5px; overflow: hidden;
    border: 1px solid rgba(255,226,138,0.92);
    box-shadow: 0 6px 16px rgba(0,0,0,0.8), 0 0 16px rgba(242,169,0,0.5);
    transform: rotate(0deg); flex-shrink: 0;
  }
  .gfp-holo-card img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .gfp-holo-rainbow {
    position: absolute; inset: 0; pointer-events: none;
    background: linear-gradient(125deg, rgba(255,70,150,0) 10%, rgba(255,90,170,0.52) 26%, rgba(255,222,89,0.56) 42%, rgba(72,245,198,0.52) 58%, rgba(96,165,255,0.54) 74%, rgba(196,115,255,0.46) 86%, rgba(255,70,150,0) 96%);
    background-size: 240% 240%; mix-blend-mode: color-dodge; opacity: 0.82; animation: gfpHoloRainbow 3.6s ease-in-out infinite;
  }
  .gfp-holo-glint {
    position: absolute; top: -15%; bottom: -15%; width: 52%; pointer-events: none;
    background: linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,250,220,0.72) 50%, rgba(255,255,255,0) 100%);
    mix-blend-mode: overlay; animation: gfpHoloGlint 3.6s ease-in-out infinite;
  }
  .gfp-manga-spread { width: 100%; height: 100%; display: grid; grid-template-columns: 1fr 1fr; gap: 3px; padding: 4px; background: #090b12; }
  .gfp-manga-panel { position: relative; width: 100%; height: 100%; overflow: hidden; border-radius: 3px; border: 1.5px solid rgba(248,250,252,0.88); background: #111827; }
  .gfp-manga-panel img { width: 100%; height: 100%; object-fit: cover; object-position: center 16%; display: block; filter: contrast(1.06); }
  .gfp-card-meta { padding: 7px 9px 8px; display: flex; flex-direction: column; align-items: flex-start; text-align: left; gap: 2px; }
  .gfp-card-tag-row { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 4px; }
  .gfp-card-tag { font-size: 9.5px; font-weight: 800; letter-spacing: 0.09em; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .gfp-card-title { font-size: 12px; font-weight: 700; color: #f8fafc; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; width: 100%; }

  @media (max-width: 639px) {
    .gfp-logo { width: 80px; height: 80px; }
    .gfp-chevron-stage { padding: 10px 0 12px; }
    .gfp-chevron-grid { column-gap: 7px; row-gap: 8px; }
    .gfp-slot-up-peak { transform: translateY(-7px); }
    .gfp-slot-up-wing { transform: translateY(5px); }
    .gfp-slot-center { margin: -4px 0; }
    .gfp-slot-down-wing { transform: translateY(-5px); }
    .gfp-slot-down-valley { transform: translateY(7px); }
    .gfp-art-box { height: 64px; }
    .gfp-holo-card { height: 58px; width: 41px; border-radius: 4px; }
    .gfp-art-badge { display: none; }
    .gfp-card-meta { padding: 5px 6px 6px; }
    .gfp-card-tag { font-size: 8px; letter-spacing: 0.04em; }
    .gfp-card-title { font-size: 10px; }
    .gfp-chevron-center-gem { width: 18px; height: 18px; font-size: 9px; }
  }

  .gfp-screen2 {
    position: relative; z-index: 2; width: 100%; max-width: 560px; margin: auto;
    border-radius: 16px; border: 1px solid rgba(242,169,0,0.32);
    background: rgba(13,16,25,0.94); padding: 26px; box-shadow: 0 0 50px rgba(0,0,0,0.8);
  }
  .gfp-mode-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; margin-bottom: 18px; }
  .gfp-mode-card {
    border-radius: 12px; border: 1px solid rgba(255,255,255,0.12);
    background: rgba(255,255,255,0.025); padding: 15px; text-align: left; cursor: pointer; color: #e2e8f0;
  }
  .gfp-mode-card.sel-eq { border-color: #F2A900; background: rgba(242,169,0,0.13); box-shadow: 0 0 20px rgba(242,169,0,0.16); }
  .gfp-mode-card.sel-tc { border-color: #06B6D4; background: rgba(6,182,212,0.13); box-shadow: 0 0 20px rgba(6,182,212,0.16); }
  .gfp-launch-btn {
    width: 100%; border: none; border-radius: 12px; padding: 14px;
    background: linear-gradient(90deg, #F2A900, #D97706); color: #07080D;
    font-weight: 800; font-size: 13.5px; letter-spacing: 0.16em; text-transform: uppercase;
    box-shadow: 0 0 24px rgba(242,169,0,0.3); cursor: pointer;
  }
  #gf-nexus-floating-btn {
    position: fixed; top: 72px; left: 50%; transform: translateX(-50%); z-index: 650;
    display: inline-flex; align-items: center; gap: 6px; white-space: nowrap;
    padding: 6px 14px; border-radius: 999px;
    border: 1px solid rgba(242,169,0,0.55); background: rgba(11,14,23,0.92);
    color: #FCE39D; font-family: 'Outfit', sans-serif; font-size: 11.5px; font-weight: 700;
    letter-spacing: 0.08em; cursor: pointer; backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
    box-shadow: 0 4px 18px rgba(0,0,0,0.45), 0 0 16px rgba(242,169,0,0.18);
    transition: top 0.16s ease-out, background 0.16s ease, border-color 0.16s ease, opacity 0.16s ease;
  }
  #gf-nexus-floating-btn.is-hidden-for-portal { opacity: 0; pointer-events: none; }
  #gf-nexus-floating-btn:hover { border-color: #F2A900; background: rgba(242,169,0,0.22); }
  #nexus-switcher-modal {
    position: fixed; inset: 0; z-index: 9995;
    background: rgba(0,0,0,0.84); backdrop-filter: blur(8px);
    display: none; align-items: center; justify-content: center; padding: 16px;
    overflow-y: auto; -webkit-overflow-scrolling: touch; touch-action: pan-y;
    font-family: 'Outfit', system-ui, sans-serif;
  }
  #nexus-switcher-modal.open { display: flex; }
  .nxm-card {
    width: 100%; max-width: 820px; max-height: 88dvh; overflow-y: auto;
    border-radius: 16px; border: 1px solid rgba(242,169,0,0.4);
    background: #0D1019; color: #f1f5f9; padding: 22px; box-shadow: 0 0 60px rgba(0,0,0,0.85);
  }
  .nxm-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 11px; }
  .nxm-site {
    display: flex; flex-direction: column; justify-content: space-between; overflow: hidden;
    border-radius: 12px; border: 1px solid rgba(255,255,255,0.1);
    background: rgba(255,255,255,0.025); text-decoration: none; color: inherit;
    transition: border-color 0.15s ease;
  }
  .nxm-site:hover, .nxm-site.active { border-color: rgba(242,169,0,0.65); background: rgba(242,169,0,0.09); }
  @media (min-width: 720px) { .nxm-site.is-wiki { grid-column: 2; } }
`;

export function initUniversePortal() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (document.getElementById('gf-portal-style')) return;

  const style = document.createElement('style');
  style.id = 'gf-portal-style';
  style.textContent = PORTAL_CSS;
  document.head.appendChild(style);

  let controlMode = writeUniverseControlMode(readUniverseControlMode());
  let audioEnabled = true;
  let step = 'screen1';
  const currentSite = UNIVERSE_SITES.find((s) => s.id === 'mmorpg');

  const modal = document.createElement('div');
  modal.id = 'nexus-switcher-modal';
  modal.setAttribute('data-scrollable', 'true');
  document.body.appendChild(modal);

  function renderSwitcherModal() {
    const cardsHtml = UNIVERSE_SITES.map((s) => {
      const isCur = s.id === 'mmorpg';
      const href = isCur ? '#' : buildUniverseHref(s.url, controlMode);
      return `
        <a href="${href}" data-site="${s.id}" class="nxm-site ${isCur ? 'active' : ''} ${s.id === 'wiki' ? 'is-wiki' : ''}">
          ${renderRealmVisualHtml(s)}
          <div style="padding:12px 14px;display:flex;flex-direction:column;justify-content:space-between;flex:1;">
            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <span style="font-size:10px;font-weight:800;letter-spacing:0.14em;color:${s.accent};">${s.tag}</span>
                <span style="font-size:10px;color:${isCur ? '#FCD34D' : '#94a3b8'};">${isCur ? 'Active' : '↗'}</span>
              </div>
              <div style="font-family:'Cinzel',serif;font-weight:700;font-size:14.5px;color:#fff;">${s.label}</div>
              <p style="font-size:12px;color:#94a3b8;line-height:1.4;margin:6px 0 0;">${s.description}</p>
            </div>
            <div style="margin-top:10px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.06);text-align:right;font-size:11px;font-weight:700;color:#F2A900;">
              ${isCur ? 'Playing Now' : 'Launch →'}
            </div>
          </div>
        </a>
      `;
    }).join('');

    modal.innerHTML = `
      <div class="nxm-card" data-scrollable="true">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(255,255,255,0.1);padding-bottom:12px;margin-bottom:14px;">
          <div>
            <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.22em;color:#F2A900;font-weight:700;">One Fractured Nexus · Seven Worlds</div>
            <div style="font-family:'Cinzel',serif;font-size:19px;font-weight:800;color:#fff;margin-top:2px;">GlimmerFall Universe Network</div>
          </div>
          <button type="button" id="nxm-close" style="padding:6px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.15);background:rgba(255,255,255,0.06);color:#e2e8f0;cursor:pointer;">✕</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;padding:11px 13px;border-radius:10px;border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.03);margin-bottom:14px;">
          <span style="font-size:12px;color:#cbd5e1;">Play Mode synced across GlimmerFall realms:</span>
          <div style="display:flex;gap:8px;">
            <button type="button" data-nxm-mode="equipment" style="padding:6px 12px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid ${controlMode === 'equipment' ? '#F2A900' : 'rgba(255,255,255,0.14)'};background:${controlMode === 'equipment' ? 'rgba(242,169,0,0.18)' : 'rgba(0,0,0,0.4)'};color:${controlMode === 'equipment' ? '#FCE39D' : '#cbd5e1'};">🖱️ Equipment (M&K)</button>
            <button type="button" data-nxm-mode="touch" style="padding:6px 12px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid ${controlMode === 'touch' ? '#06B6D4' : 'rgba(255,255,255,0.14)'};background:${controlMode === 'touch' ? 'rgba(6,182,212,0.18)' : 'rgba(0,0,0,0.4)'};color:${controlMode === 'touch' ? '#A5F3FC' : '#cbd5e1'};">📱 Touchscreen</button>
          </div>
        </div>
        <div class="nxm-grid">${cardsHtml}</div>
      </div>
    `;

    modal.querySelector('#nxm-close')?.addEventListener('click', () => modal.classList.remove('open'));
    modal.querySelectorAll('[data-nxm-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        controlMode = writeUniverseControlMode(btn.getAttribute('data-nxm-mode'));
        renderSwitcherModal();
      });
    });
    modal.querySelector('[data-site="mmorpg"]')?.addEventListener('click', (e) => {
      e.preventDefault();
      modal.classList.remove('open');
    });
  }

  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.remove('open');
  });

  window.openUniverseNexusModal = function () {
    controlMode = readUniverseControlMode();
    renderSwitcherModal();
    modal.classList.add('open');
  };

  // Persistent Floating Nexus Button (rests cleanly underneath .gf-top-navbar at top, follows top edge on scroll)
  const floatBtn = document.createElement('button');
  floatBtn.type = 'button';
  floatBtn.id = 'gf-nexus-floating-btn';
  floatBtn.innerHTML = '<span>✦</span><span>NEXUS · 7 WORLDS</span>';
  floatBtn.addEventListener('click', () => window.openUniverseNexusModal());
  document.body.appendChild(floatBtn);

  function updateNexusBtnPosition() {
    const landingEl = document.getElementById('landing-overlay');
    const landingVisible = Boolean(landingEl && getComputedStyle(landingEl).display !== 'none');
    if (landingVisible) {
      const nav = landingEl.querySelector('.gf-top-navbar');
      if (nav) {
        const rect = nav.getBoundingClientRect();
        if (rect.height > 0 && rect.bottom > 0) {
          floatBtn.style.top = `${Math.max(10, Math.round(rect.bottom + 8))}px`;
          return;
        }
      }
      const scrollTop = Math.max(window.scrollY || 0, landingEl.scrollTop || 0);
      floatBtn.style.top = scrollTop <= 12 ? '72px' : '10px';
      return;
    }
    floatBtn.style.top = '10px';
  }

  const landingOverlayEl = document.getElementById('landing-overlay');
  if (landingOverlayEl) {
    landingOverlayEl.addEventListener('scroll', updateNexusBtnPosition, { passive: true });
    if (typeof MutationObserver !== 'undefined') {
      const mo = new MutationObserver(() => requestAnimationFrame(updateNexusBtnPosition));
      mo.observe(landingOverlayEl, { attributes: true, attributeFilter: ['style', 'class'], childList: true });
    }
  }
  window.addEventListener('scroll', updateNexusBtnPosition, { passive: true });
  window.addEventListener('resize', updateNexusBtnPosition, { passive: true });
  requestAnimationFrame(updateNexusBtnPosition);
  setTimeout(updateNexusBtnPosition, 250);
  setTimeout(updateNexusBtnPosition, 900);

  let skipPortal = false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (
      params.get('autostart') === '1' ||
      params.get('loadout') === '1' ||
      params.get('landing') === '1' ||
      Boolean(params.get('tab'))
    ) {
      skipPortal = true;
    }
  } catch (_) {}

  if (skipPortal) {
    document.getElementById('universe-portal-overlay')?.remove();
    return;
  }

  floatBtn.classList.add('is-hidden-for-portal');
  let portal = document.getElementById('universe-portal-overlay');
  if (!portal) {
    portal = document.createElement('div');
    portal.id = 'universe-portal-overlay';
    portal.setAttribute('data-scrollable', 'true');
    document.body.appendChild(portal);
  } else {
    portal.removeAttribute('style');
  }

  function renderPortal() {
    if (step === 'screen1') {
      const facHtml = ASSETS.factions.map((f) => `<img src="${f.src}" alt="${f.name}" referrerpolicy="no-referrer" />`).join('');
      const chevronCardsHtml = TWIN_CHEVRON_LAYOUT.map(({ id, slotClass }) => {
        const s = UNIVERSE_SITES.find((item) => item.id === id);
        if (!s) return '';
        const isCur = s.id === 'mmorpg';
        const href = isCur ? '#' : buildUniverseHref(s.url, controlMode);
        return `
          <div class="${slotClass}">
            <a href="${href}" data-portal-site="${s.id}" class="gfp-world-card ${isCur ? 'is-active' : ''} ${s.id === 'wiki' ? 'is-wiki' : ''}">
              ${renderRealmVisualHtml(s)}
              <div class="gfp-card-meta">
                <div class="gfp-card-tag-row">
                  <span class="gfp-card-tag" style="color:${s.accent};">${s.tag}</span>
                  ${isCur ? '<span style="font-size:9px;font-weight:700;letter-spacing:0.06em;color:#FCE39D;flex-shrink:0;">HERE</span>' : SVG_EXT}
                </div>
                <div class="gfp-card-title">${s.label}</div>
              </div>
            </a>
          </div>
        `;
      }).join('');

      portal.innerHTML = `
        <div class="gfp-bg" style="background-image:url('${ASSETS.backdrop}')"></div>
        <div class="gfp-scrim"></div>
        <div class="gfp-screen1">
          <div class="gfp-factions">${facHtml}</div>
          <img src="${ASSETS.logo}" alt="GlimmerFall" referrerpolicy="no-referrer" class="gfp-logo" />
          <h1 class="gfp-wordmark">GLIMMER<span>FALL</span></h1>
          <p class="gfp-kicker">One Fractured Nexus · Seven Worlds</p>
          <button type="button" id="gfp-enter" class="gfp-enter-btn">
            ${SVG_SPARKLES}<span>Enter the Nexus</span>${SVG_CHEVRON}
          </button>
          <div class="gfp-net-wrap">
            <p class="gfp-net-label">GlimmerFall Universe Network</p>
            <div class="gfp-chevron-stage">
              <svg class="gfp-chevron-lines" viewBox="0 0 600 520" preserveAspectRatio="none" aria-hidden="true">
                <polyline points="95,135 300,80 505,135" fill="none" stroke="rgba(242,169,0,0.34)" stroke-width="1.5" stroke-dasharray="4 4"></polyline>
                <polyline points="95,385 300,440 505,385" fill="none" stroke="rgba(242,169,0,0.34)" stroke-width="1.5" stroke-dasharray="4 4"></polyline>
              </svg>
              <div class="gfp-chevron-grid">${chevronCardsHtml}</div>
            </div>
          </div>
        </div>
      `;

      portal.querySelector('#gfp-enter')?.addEventListener('click', () => {
        step = 'screen2';
        renderPortal();
      });
      portal.querySelector('[data-portal-site="mmorpg"]')?.addEventListener('click', (e) => {
        e.preventDefault();
        step = 'screen2';
        renderPortal();
      });
    } else {
      portal.innerHTML = `
        <div class="gfp-bg" style="background-image:url('${ASSETS.backdrop}')"></div>
        <div class="gfp-scrim"></div>
        <div class="gfp-screen2">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:20px;">
            <div>
              <span style="display:inline-block;padding:2px 9px;border-radius:6px;border:1px solid rgba(242,169,0,0.45);background:rgba(242,169,0,0.12);font-size:11px;font-weight:700;letter-spacing:0.14em;color:#F2A900;">${currentSite.tag}</span>
              <h2 style="font-family:'Cinzel',serif;font-size:23px;font-weight:800;color:#fff;margin:8px 0 4px;">${currentSite.label}</h2>
              <p style="font-size:13px;color:#94a3b8;line-height:1.45;margin:0;">${currentSite.description}</p>
            </div>
            <button type="button" id="gfp-back" style="padding:6px 12px;border-radius:8px;border:1px solid rgba(255,255,255,0.12);background:rgba(255,255,255,0.05);color:#cbd5e1;font-size:12px;cursor:pointer;white-space:nowrap;">← Back</button>
          </div>
          <p style="font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.18em;color:#F2A900;margin:0 0 10px;">Choose Control Setup</p>
          <div class="gfp-mode-grid">
            <button type="button" data-gfp-mode="equipment" class="gfp-mode-card ${controlMode === 'equipment' ? 'sel-eq' : ''}">
              <div style="font-weight:700;color:#fff;font-size:14px;margin-bottom:4px;">🖱️ Equipment</div>
              <div style="font-size:10.5px;text-transform:uppercase;letter-spacing:0.08em;color:#94a3b8;margin-bottom:6px;">No On-Screen D-Pad</div>
              <div style="font-size:12px;color:#cbd5e1;line-height:1.45;">${currentSite.equipmentDesc}</div>
            </button>
            <button type="button" data-gfp-mode="touch" class="gfp-mode-card ${controlMode === 'touch' ? 'sel-tc' : ''}">
              <div style="font-weight:700;color:#fff;font-size:14px;margin-bottom:4px;">📱 Touchscreen</div>
              <div style="font-size:10.5px;text-transform:uppercase;letter-spacing:0.08em;color:#94a3b8;margin-bottom:6px;">Show Touch D-Pad</div>
              <div style="font-size:12px;color:#cbd5e1;line-height:1.45;">${currentSite.touchDesc}</div>
            </button>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;padding:11px 14px;border-radius:12px;border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.02);margin-bottom:18px;">
            <span style="font-size:13px;color:#e2e8f0;">🔊 Official Soundtrack &amp; SFX</span>
            <button type="button" id="gfp-audio" style="padding:5px 12px;border-radius:8px;font-size:11.5px;font-weight:700;cursor:pointer;border:1px solid ${audioEnabled ? 'rgba(242,169,0,0.55)' : 'rgba(255,255,255,0.12)'};background:${audioEnabled ? 'rgba(242,169,0,0.2)' : 'rgba(255,255,255,0.05)'};color:${audioEnabled ? '#F2A900' : '#94a3b8'};">${audioEnabled ? 'ON' : 'MUTED'}</button>
          </div>
          <button type="button" id="gfp-launch" class="gfp-launch-btn">Launch ${currentSite.label}</button>
        </div>
      `;

      portal.querySelector('#gfp-back')?.addEventListener('click', () => {
        step = 'screen1';
        renderPortal();
      });
      portal.querySelectorAll('[data-gfp-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          controlMode = btn.getAttribute('data-gfp-mode');
          renderPortal();
        });
      });
      portal.querySelector('#gfp-audio')?.addEventListener('click', () => {
        audioEnabled = !audioEnabled;
        renderPortal();
      });
      portal.querySelector('#gfp-launch')?.addEventListener('click', () => {
        writeUniverseControlMode(controlMode);
        try {
          localStorage.setItem(
            'glimmerfall_mmorpg_config',
            JSON.stringify({ siteId: 'mmorpg', controlMode, audioEnabled })
          );
          if (!audioEnabled && window._landing?.audio) {
            window._landing.audio.muted = true;
          }
        } catch (_) {}
        portal.remove();
        floatBtn.classList.remove('is-hidden-for-portal');
        requestAnimationFrame(updateNexusBtnPosition);
      });
    }
  }

  renderPortal();
}
