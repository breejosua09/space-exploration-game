// main.js — bootstrap and game loop for Stellar Cartographer. Wires keyboard + mouse
// to the simulation (world.js), draws every frame (render.js), runs the deterministic
// screenshot scenes (?shot=cover|flight|planet|missions), and exposes window.__game
// for play-testing. No network, no external files: one canvas, ES modules under src/.

import { createState, loadGame, saveGame, hasSave } from './state.js';
import { update, buyFuel, repairHull, sellAll, buyUpgrade, acceptContract, deliverContract, landOnPlanet, dockStation, leaveSurface, scanNearest } from './world.js';
import { render, clickTargets, W, H } from './render.js';
import { applyShot } from './shots.js';
import { setMuted, sfxClick } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const SHOT_MODE = !!shotName;

let state;
if (SHOT_MODE) {
  state = createState('campaign');
  if (!applyShot(state, shotName)) state.screen = 'title';
} else {
  state = createState('campaign');
}
state._canContinue = hasSave();

const input = { keys: new Set(), pressed: new Set(), mouse: { x: 0, y: 0, down: false } };

/** Convert a pointer event to canvas coordinates (canvas is scaled by CSS). */
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
}

/** Handle one click: find the topmost click target, run its action. */
function handleClick(mx, my) {
  const targets = clickTargets(state);
  for (let i = targets.length - 1; i >= 0; i--) {
    const t = targets[i];
    if (mx >= t.x && mx <= t.x + t.w && my >= t.y && my <= t.y + t.h) {
      runAction(t.action, t.data);
      return true;
    }
  }
  return false;
}

function startGame(mode, restored) {
  state = restored || createState(mode);
  state._canContinue = hasSave();
  if (!restored) {
    // Begin inside the home system, docked view: ship at the rim of Aurelia.
    state.screen = 'system';
    state.view.systemId = 'aurelia';
    state.ship.x = 90; state.ship.y = 40;
    state.ship.vx = 0; state.ship.vy = 0;
    state.ship.angle = -Math.PI / 2;
  }
  sfxClick();
}

function runAction(action, data) {
  sfxClick();
  switch (action) {
    case 'start-campaign': startGame('campaign'); break;
    case 'start-free': startGame('free'); break;
    case 'continue': {
      const saved = loadGame();
      if (saved) startGame(saved.mode, saved);
      break;
    }
    case 'help': state.screen = 'help'; break;
    case 'help-close': state.screen = 'title'; break;
    case 'restart': startGame(state.mode); break;
    case 'station-tab': state.stationTab = data; break;
    case 'buy-fuel': buyFuel(state, 1000); break;
    case 'repair': repairHull(state); break;
    case 'sell': sellAll(state); break;
    case 'buy-upgrade': buyUpgrade(state, data); break;
    case 'accept-contract': acceptContract(state, data); break;
    case 'deliver-contract': deliverContract(state, data); break;
    case 'close-station': state.screen = 'system'; break;
    case 'surface-node': {
      if (state.surface) {
        for (const n of state.surface.nodes) n.active = false;
        data.active = true;
        data.progress = 0;
      }
      break;
    }
    case 'surface-return': leaveSurface(state); break;
    case 'target-system': state.target = { kind: 'system', id: data }; break;
    case 'target-planet': state.target = { kind: 'planet', id: data }; break;
  }
}

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  input.keys.add(e.code);
  input.pressed.add(e.code);
  if (e.code === 'KeyM') { state.muted = !state.muted; setMuted(state.muted); }
  if (e.code === 'KeyH') state.screen = state.screen === 'help' ? 'title' : 'help';
  if (e.code === 'KeyF' && (state.screen === 'system' || state.screen === 'galaxy')) scanNearest(state);
  if (e.code === 'Escape') {
    if (state.screen === 'station') state.screen = 'system';
    else if (state.screen === 'surface') leaveSurface(state);
    else if (state.screen === 'help') state.screen = 'title';
  }
  if (e.code === 'KeyE' && state.screen === 'system') {
    if (state.nearPlanet) landOnPlanet(state, state.nearPlanet);
    else if (state.nearStation) dockStation(state);
  }
});
window.addEventListener('keyup', (e) => input.keys.delete(e.code));
canvas.addEventListener('pointerdown', (e) => {
  const p = canvasPos(e);
  input.mouse.x = p.x; input.mouse.y = p.y; input.mouse.down = true;
  handleClick(p.x, p.y);
});
window.addEventListener('pointerup', () => { input.mouse.down = false; });
canvas.addEventListener('pointermove', (e) => {
  const p = canvasPos(e);
  input.mouse.x = p.x; input.mouse.y = p.y;
});
window.addEventListener('blur', () => { input.keys.clear(); input.mouse.down = false; });

/** Main loop: fixed-clamp step, then draw. In shot mode, one frozen frame. */
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!SHOT_MODE) {
    update(state, input, dt);
    input.pressed.clear();
  }
  render(ctx, state, state._canContinue);
  if (SHOT_MODE) {
    window.__shotReady = true;
  } else {
    requestAnimationFrame(frame);
  }
}

if (SHOT_MODE) {
  // One deterministic frame, then signal the screenshot harness.
  render(ctx, state, false);
  window.__shotReady = true;
} else {
  requestAnimationFrame(frame);
}

// Exposed for headless play-testing: state, input and the actions above.
window.__game = { get state() { return state; }, input, startGame, runAction, saveGame };
