import { initUniversePortal } from './universePortal.js';

// Mount/hydrate the lightweight Universe Portal IMMEDIATELY (~25 KB entry chunk)
initUniversePortal();

window.addEventListener('selectstart', (e) => e.preventDefault());

window.toggleScanlines = function () {
  const ov = document.getElementById('crt-overlay');
  if (!ov) return;
  ov.classList.toggle('active');
};

let engineBootPromise = null;
function bootGameEngine() {
  if (engineBootPromise) return engineBootPromise;
  engineBootPromise = Promise.all([
    import('./glimmerPassWidget.js'),
    import('./sprites.js'),
    import('./uiLayout.js'),
    import('./game.js'),
  ]).then(([{ initGlimmerPassWidget }, { buildSpriteSheet }, { initUiLayout }, { initGame }]) => {
    initGlimmerPassWidget();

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
  });
  return engineBootPromise;
}

// Start preloading the full MMORPG engine right after the portal paints (non-blocking)
if (typeof requestIdleCallback === 'function') {
  requestIdleCallback(() => bootGameEngine(), { timeout: 300 });
} else {
  setTimeout(() => bootGameEngine(), 50);
}
