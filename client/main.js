import { initGame } from './game.js';
import { buildSpriteSheet } from './sprites.js';
import { initUiLayout } from './uiLayout.js';
import { initUniversePortal } from './universePortal.js';
import { initGlimmerPassWidget } from './glimmerPassWidget.js';
import { initFirebaseAuth } from './firebaseAuth.js';

// Mount/hydrate the binding Universe Portal IMMEDIATELY before heavy sprite/game engine setup
initUniversePortal();
initGlimmerPassWidget();
initFirebaseAuth();

window.addEventListener('selectstart', (e) => e.preventDefault());

window.toggleScanlines = function () {
  const ov = document.getElementById('crt-overlay');
  if (!ov) return;
  ov.classList.toggle('active');
};

const sheet = buildSpriteSheet();

// Render Vanguard pixel portrait into top-left unit frame
const portraitCanvas = document.getElementById('portrait-canvas');
if (portraitCanvas) {
  const pctx = portraitCanvas.getContext('2d');
  pctx.imageSmoothingEnabled = false;
  pctx.fillStyle = '#1e1b4b';
  pctx.fillRect(0, 0, 28, 28);
  pctx.drawImage(sheet.hero.down[0], 2, 2);
}

// Render default Solari Herald mentor portrait into RPG dialogue box
const npcCanvas = document.getElementById('npc-portrait-canvas');
if (npcCanvas) {
  const nctx = npcCanvas.getContext('2d');
  nctx.imageSmoothingEnabled = false;
  const portrait = sheet.npcPortraits?.heraldNpc || (sheet.heraldNpc && sheet.heraldNpc[0]);
  if (portrait) {
    nctx.drawImage(portrait, 0, 0);
  }
}

initUiLayout();
initGame();
