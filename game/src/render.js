// render.js — every pixel of Stellar Cartographer: starfields, the galaxy chart, system
// orbits, planet surfaces, the HUD, the discovery log and all panels. Canvas only, so
// screenshots are exact renders of the game. Also exports clickTargets(state): the
// clickable regions of the current screen for input handling.

import {
  RESOURCES, CONTRACTS, UPGRADES, FUEL_CAPS, CARGO_CAPS, HULL_CAPS,
  BIOMES, findSystem, findPlanet, planetLocalPos, mulberry32, GALAXY_W, GALAXY_H,
} from './data.js';
import { cargoUsed } from './state.js';
import { beltAsteroids, stationLocalPos } from './world.js';

export const W = 1280;
export const H = 720;

const FONT = (size, bold) => `${bold ? 'bold ' : ''}${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
const MONO = (size, bold) => `${bold ? 'bold ' : ''}${size}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;

/* ------------------------------------------------------------------ helpers */

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, fill = 'rgba(8,14,26,0.88)', stroke = 'rgba(120,180,255,0.35)') {
  rr(ctx, x, y, w, h, 8);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function bar(ctx, x, y, w, h, frac, color, bg = 'rgba(255,255,255,0.14)') {
  rr(ctx, x, y, w, h, 3);
  ctx.fillStyle = bg;
  ctx.fill();
  if (frac > 0) {
    rr(ctx, x, y, Math.max(4, w * Math.min(1, frac)), h, 3);
    ctx.fillStyle = color;
    ctx.fill();
  }
}

function text(ctx, s, x, y, font, color, align = 'left') {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(s, x, y);
}

function wrapText(ctx, s, maxW) {
  const words = s.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && cur) { lines.push(cur); cur = w; }
    else cur = test;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Seeded starfield: 240 stars + 7 nebula blobs, stable across runs. */
const STARFIELD = (() => {
  const rng = mulberry32(1337);
  const stars = [];
  for (let i = 0; i < 260; i++) stars.push({ x: rng() * GALAXY_W, y: rng() * GALAXY_H, r: 0.5 + rng() * 1.6, a: 0.25 + rng() * 0.75, tw: rng() * Math.PI * 2 });
  const nebulae = [];
  const cols = ['rgba(90,60,180,0.10)', 'rgba(30,120,160,0.09)', 'rgba(180,60,120,0.08)', 'rgba(200,140,40,0.07)'];
  for (let i = 0; i < 9; i++) nebulae.push({ x: rng() * GALAXY_W, y: rng() * GALAXY_H, r: 180 + rng() * 260, c: cols[i % cols.length] });
  return { stars, nebulae };
})();

function drawStarfield(ctx, camX, camY, t) {
  ctx.fillStyle = '#04060d';
  ctx.fillRect(0, 0, W, H);
  for (const n of STARFIELD.nebulae) {
    const sx = n.x - camX, sy = n.y - camY;
    if (sx < -n.r || sx > W + n.r || sy < -n.r || sy > H + n.r) continue;
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, n.r);
    g.addColorStop(0, n.c);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(sx, sy, n.r, 0, Math.PI * 2); ctx.fill();
  }
  for (const s of STARFIELD.stars) {
    const sx = s.x - camX, sy = s.y - camY;
    if (sx < -4 || sx > W + 4 || sy < -4 || sy > H + 4) continue;
    const tw = 0.75 + 0.25 * Math.sin(t * 1.5 + s.tw);
    ctx.fillStyle = `rgba(220,235,255,${(s.a * tw).toFixed(3)})`;
    ctx.beginPath(); ctx.arc(sx, sy, s.r, 0, Math.PI * 2); ctx.fill();
  }
}

function drawShip(ctx, x, y, angle, thrusting, invuln, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (thrusting) {
    const fl = 16 + Math.sin(t * 40) * 5;
    const g = ctx.createLinearGradient(-10, 0, -10 - fl, 0);
    g.addColorStop(0, 'rgba(255,200,80,0.95)');
    g.addColorStop(1, 'rgba(255,80,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-10, -5); ctx.lineTo(-10 - fl, 0); ctx.lineTo(-10, 5); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#dfe8f5';
  ctx.strokeStyle = '#7fb2ff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(18, 0); ctx.lineTo(-10, -9); ctx.lineTo(-5, 0); ctx.lineTo(-10, 9);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath(); ctx.arc(4, 0, 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  if (invuln && Math.floor(t * 8) % 2 === 0) {
    ctx.strokeStyle = 'rgba(127,231,255,0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.stroke();
  }
}

/* ------------------------------------------------------------------ HUD */

function drawHUD(ctx, state) {
  const ship = state.ship;
  panel(ctx, 0, 0, W, 46, 'rgba(6,10,20,0.92)', 'rgba(120,180,255,0.25)');
  text(ctx, 'STELLAR CARTOGRAPHER', 14, 29, FONT(15, true), '#9fd0ff');
  // Credits
  text(ctx, '◈', 218, 29, FONT(15, true), '#ffd27f');
  text(ctx, `${Math.floor(state.credits)} cr`, 236, 29, MONO(14, true), '#ffd27f');
  // Fuel
  text(ctx, 'FUEL', 330, 20, FONT(10, true), '#8fb8e8');
  bar(ctx, 330, 25, 130, 9, state.fuel / FUEL_CAPS[state.upgrades.tank], state.fuel < 20 ? '#ff5a4a' : '#38bdf8');
  text(ctx, `${Math.floor(state.fuel)}`, 466, 34, MONO(11), '#cfe6ff');
  // Hull
  text(ctx, 'HULL', 500, 20, FONT(10, true), '#8fb8e8');
  bar(ctx, 500, 25, 130, 9, state.hull / HULL_CAPS[state.upgrades.hull], state.hull < 30 ? '#ff5a4a' : '#7dff9a');
  text(ctx, `${Math.floor(state.hull)}`, 636, 34, MONO(11), '#cfe6ff');
  // Cargo
  text(ctx, 'CARGO', 670, 20, FONT(10, true), '#8fb8e8');
  bar(ctx, 670, 25, 110, 9, cargoUsed(state) / CARGO_CAPS[state.upgrades.cargo], '#f2c14e');
  text(ctx, `${cargoUsed(state)}/${CARGO_CAPS[state.upgrades.cargo]}`, 786, 34, MONO(11), '#cfe6ff');
  // Right side: sol, system, contracts
  const done = state.contracts.filter((c) => c.status === 'done').length;
  text(ctx, `SOL ${state.sol}`, 1000, 29, MONO(13, true), '#e8f2ff');
  const sysName = state.view.systemId ? findSystem(state.galaxy, state.view.systemId).name : 'DEEP SPACE';
  text(ctx, sysName.toUpperCase(), 1090, 29, FONT(12, true), '#9fd0ff');
  if (state.mode === 'campaign') text(ctx, `☰ ${done}/8`, 1225, 29, MONO(13, true), '#ffd27f', 'right');
  // Mute + help hints
  text(ctx, '[H] help  [M] sound', 872, 29, FONT(10), 'rgba(200,220,255,0.55)');
}

function drawLog(ctx, state) {
  panel(ctx, 1006, 56, 262, 300);
  text(ctx, 'DISCOVERY LOG', 1018, 78, FONT(11, true), '#9fd0ff');
  ctx.strokeStyle = 'rgba(120,180,255,0.25)';
  ctx.beginPath(); ctx.moveTo(1018, 86); ctx.lineTo(1256, 86); ctx.stroke();
  ctx.font = FONT(11);
  const entries = state.log.slice(-9);
  let y = 104;
  for (const e of entries) {
    const lines = wrapText(ctx, e.text, 236);
    ctx.fillStyle = '#ffd27f';
    ctx.fillText(`S${e.sol}`, 1018, y);
    ctx.fillStyle = '#dbe9ff';
    for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], 1046, y + i * 14);
    y += lines.length * 14 + 6;
    if (y > 340) break;
  }
  if (entries.length === 0) text(ctx, 'No discoveries yet.', 1018, 110, FONT(11), 'rgba(200,220,255,0.6)');
}

function drawObjectives(ctx, state) {
  if (state.mode !== 'campaign') return;
  const active = state.contracts.filter((c) => c.status === 'active');
  const open = state.contracts.filter((c) => c.status === 'open');
  panel(ctx, 12, 56, 252, 210);
  text(ctx, 'CONTRACTS', 24, 78, FONT(11, true), '#9fd0ff');
  ctx.strokeStyle = 'rgba(120,180,255,0.25)';
  ctx.beginPath(); ctx.moveTo(24, 86); ctx.lineTo(252, 86); ctx.stroke();
  ctx.font = FONT(11);
  let y = 104;
  const show = [...active, ...open].slice(0, 4);
  for (const c of show) {
    const def = CONTRACTS.find((d) => d.id === c.id);
    ctx.fillStyle = c.status === 'active' ? '#ffd27f' : 'rgba(200,220,255,0.6)';
    ctx.fillText(`${c.status === 'active' ? '▶' : '○'} ${def.name}`, 24, y);
    if (c.status === 'active') {
      bar(ctx, 24, y + 5, 216, 5, c.progress / def.goal, '#38bdf8');
      ctx.fillStyle = '#cfe6ff';
      ctx.fillText(`${Math.min(c.progress, def.goal)}/${def.goal}  ·  ${def.reward} cr`, 24, y + 24);
      y += 30;
    } else {
      ctx.fillStyle = 'rgba(200,220,255,0.55)';
      ctx.fillText(`Accept at any station · ${def.reward} cr`, 24, y + 16);
      y += 22;
    }
    y += 8;
    if (y > 250) break;
  }
  if (show.length === 0) text(ctx, 'All contracts complete!', 24, 110, FONT(11), '#7dff9a');
}

function drawBottomBar(ctx, state) {
  panel(ctx, 0, H - 34, W, 34, 'rgba(6,10,20,0.92)', 'rgba(120,180,255,0.25)');
  let hint = 'W thrust · A/D steer · S brake · F scan · E interact · Esc back';
  if (state.screen === 'galaxy') hint += ' · click a star to set course';
  if (state.screen === 'system') hint += ' · fly out past the rim to leave';
  if (state.screen === 'surface') hint += ' · click a deposit to harvest it';
  text(ctx, hint, 14, H - 12, FONT(11), 'rgba(200,220,255,0.75)');
  if (state.fuel <= 0 && (state.screen === 'galaxy' || state.screen === 'system')) {
    text(ctx, 'FUEL EMPTY — press R for rescue beacon', 1270, H - 12, FONT(11, true), '#ff8a7a', 'right');
  }
  if (state.prompt) {
    panel(ctx, W / 2 - 190, H - 76, 380, 30, 'rgba(20,32,56,0.95)', 'rgba(255,210,127,0.6)');
    text(ctx, state.prompt, W / 2, H - 56, FONT(13, true), '#ffd27f', 'center');
  }
  if (state.toast && state.time < state.toast.until) {
    text(ctx, state.toast.text, W / 2, 66, FONT(12, true), '#ffd27f', 'center');
  }
}

function drawMinimap(ctx, state) {
  const x = 12, y = H - 196, w = 200, h = 150;
  panel(ctx, x, y, w, h);
  text(ctx, 'GALAXY CHART', x + 10, y + 16, FONT(10, true), '#9fd0ff');
  const sx = (w - 16) / GALAXY_W, sy = (h - 28) / GALAXY_H;
  for (const s of state.galaxy.systems) {
    const px = x + 8 + s.x * sx, py = y + 22 + s.y * sy;
    ctx.fillStyle = s.discovered ? s.color : 'rgba(160,170,190,0.5)';
    ctx.beginPath(); ctx.arc(px, py, s.discovered ? 3 : 2, 0, Math.PI * 2); ctx.fill();
  }
  if (state.target && state.target.kind === 'system') {
    const s = findSystem(state.galaxy, state.target.id);
    if (s) {
      ctx.strokeStyle = '#ffd27f';
      ctx.beginPath(); ctx.arc(x + 8 + s.x * sx, y + 22 + s.y * sy, 6, 0, Math.PI * 2); ctx.stroke();
    }
  }
  const shipPx = x + 8 + state.ship.x * sx, shipPy = y + 22 + state.ship.y * sy;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(shipPx, shipPy, 3, 0, Math.PI * 2); ctx.fill();
}

/* ------------------------------------------------------------------ views */

function drawGalaxy(ctx, state) {
  const ship = state.ship;
  const camX = Math.max(0, Math.min(GALAXY_W - W, ship.x - W / 2));
  const camY = Math.max(0, Math.min(GALAXY_H - H, ship.y - H / 2));
  drawStarfield(ctx, camX, camY, state.time);
  // Route line to the targeted system.
  if (state.target && state.target.kind === 'system') {
    const s = findSystem(state.galaxy, state.target.id);
    if (s) {
      ctx.strokeStyle = 'rgba(255,210,127,0.55)';
      ctx.setLineDash([8, 6]);
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(ship.x - camX, ship.y - camY); ctx.lineTo(s.x - camX, s.y - camY); ctx.stroke();
      ctx.setLineDash([]);
      const d = Math.hypot(s.x - ship.x, s.y - ship.y);
      text(ctx, `${Math.round(d / 10)}u`, (ship.x + s.x) / 2 - camX, (ship.y + s.y) / 2 - camY - 8, MONO(11, true), '#ffd27f', 'center');
    }
  }
  // Radiation storms.
  for (const st of state.galaxy.storms) {
    const sx = st.x - camX, sy = st.y - camY;
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, st.r);
    g.addColorStop(0, 'rgba(200,60,220,0.20)');
    g.addColorStop(0.7, 'rgba(160,40,200,0.10)');
    g.addColorStop(1, 'rgba(160,40,200,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(sx, sy, st.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(230,120,255,0.5)';
    ctx.setLineDash([4, 6]);
    ctx.beginPath(); ctx.arc(sx, sy, st.r, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    text(ctx, '⚠ RADIATION STORM', sx, sy - st.r - 6, FONT(10, true), '#e78aff', 'center');
  }
  // Systems.
  for (const s of state.galaxy.systems) {
    const sx = s.x - camX, sy = s.y - camY;
    if (sx < -60 || sx > W + 60 || sy < -60 || sy > H + 60) continue;
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, s.size * 2.4);
    g.addColorStop(0, s.color + 'cc');
    g.addColorStop(0.35, s.color + '44');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(sx, sy, s.size * 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = s.color;
    ctx.beginPath(); ctx.arc(sx, sy, s.size * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(sx - s.size * 0.15, sy - s.size * 0.15, s.size * 0.2, 0, Math.PI * 2); ctx.fill();
    if (s.belt) {
      ctx.strokeStyle = 'rgba(200,200,210,0.35)';
      ctx.setLineDash([2, 7]);
      ctx.beginPath(); ctx.arc(sx, sy, s.size + 22, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    text(ctx, s.name.toUpperCase(), sx, sy + s.size + 18, FONT(12, true), s.discovered ? '#e8f2ff' : 'rgba(200,210,225,0.6)', 'center');
    text(ctx, s.discovered ? `${s.planets.length} worlds · charted` : 'uncharted', sx, sy + s.size + 33, FONT(10), s.discovered ? '#7dff9a' : 'rgba(200,210,225,0.45)', 'center');
    if (s.station) text(ctx, `⌂ ${s.station}`, sx, sy + s.size + 48, FONT(10, true), '#ffd27f', 'center');
    if (state.target && state.target.kind === 'system' && state.target.id === s.id) {
      ctx.strokeStyle = '#ffd27f';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx, sy, s.size + 12, 0, Math.PI * 2); ctx.stroke();
    }
  }
  drawShip(ctx, ship.x - camX, ship.y - camY, ship.angle, ship.thrusting, state.time < state.invulnUntil, state.time);
  drawHUD(ctx, state);
  drawLog(ctx, state);
  drawObjectives(ctx, state);
  drawMinimap(ctx, state);
  drawBottomBar(ctx, state);
}

function drawSystem(ctx, state) {
  const system = findSystem(state.galaxy, state.view.systemId);
  const cx = 600, cy = 400;
  drawStarfield(ctx, 0, 0, state.time);
  const scale = 0.85;
  const toScreen = (lx, ly) => ({ x: cx + lx * scale, y: cy + ly * scale });
  // Star.
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, system.size * 4);
  g.addColorStop(0, system.color);
  g.addColorStop(0.4, system.color + '55');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, system.size * 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = system.color;
  ctx.beginPath(); ctx.arc(cx, cy, system.size, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath(); ctx.arc(cx - 6, cy - 6, system.size * 0.25, 0, Math.PI * 2); ctx.fill();
  text(ctx, system.name.toUpperCase(), cx, cy + system.size + 20, FONT(13, true), '#e8f2ff', 'center');
  // Orbits + planets.
  for (const p of system.planets) {
    ctx.strokeStyle = 'rgba(160,190,255,0.18)';
    ctx.beginPath(); ctx.arc(cx, cy, p.orbitR * scale, 0, Math.PI * 2); ctx.stroke();
  }
  for (const p of system.planets) {
    const lp = planetLocalPos(p, state.time);
    const sp = toScreen(lp.x, lp.y);
    const biome = BIOMES[p.biome];
    const pg = ctx.createRadialGradient(sp.x - p.size * 0.3, sp.y - p.size * 0.3, 1, sp.x, sp.y, p.size);
    pg.addColorStop(0, biome.accent);
    pg.addColorStop(1, biome.ground);
    ctx.fillStyle = pg;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, p.size, 0, Math.PI * 2); ctx.fill();
    if (p.biome === 'ringed' || p.biome === 'gas') {
      ctx.strokeStyle = 'rgba(240,220,160,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(sp.x, sp.y, p.size * 1.7, p.size * 0.45, -0.4, 0, Math.PI * 2); ctx.stroke();
    }
    const surveyed = state.surveyedPlanets.has(p.id);
    const scanned = state.scannedPlanets.has(p.id);
    text(ctx, p.name, sp.x, sp.y + p.size + 16, FONT(11, true), surveyed ? '#7dff9a' : '#e8f2ff', 'center');
    text(ctx, `${BIOMES[p.biome].name}${surveyed ? ' · surveyed ✓' : scanned ? ' · scanned' : ''}`, sp.x, sp.y + p.size + 30, FONT(9), surveyed ? '#7dff9a' : 'rgba(200,220,255,0.6)', 'center');
    if (scanned && !surveyed) {
      const resLine = p.resources.filter((r) => RESOURCES[r.res]).map((r) => RESOURCES[r.res].short).join(' · ');
      text(ctx, resLine, sp.x, sp.y + p.size + 43, MONO(9, true), '#ffd27f', 'center');
    }
    if (state.target && state.target.kind === 'planet' && state.target.id === p.id) {
      ctx.strokeStyle = '#ffd27f';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, p.size + 8, 0, Math.PI * 2); ctx.stroke();
    }
  }
  // Asteroid belt.
  if (system.belt) {
    for (const rock of beltAsteroids(system)) {
      const sp = toScreen(rock.x, rock.y);
      ctx.fillStyle = '#8a7f72';
      ctx.beginPath(); ctx.arc(sp.x, sp.y, rock.r * scale, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#5a5348';
      ctx.beginPath(); ctx.arc(sp.x - rock.r * 0.3, sp.y - rock.r * 0.3, rock.r * 0.4 * scale, 0, Math.PI * 2); ctx.fill();
    }
    text(ctx, 'ASTEROID BELT — hull damage on impact', cx, 66, FONT(11, true), '#ffb09a', 'center');
  }
  // Station.
  if (system.station) {
    const st = stationLocalPos(system);
    const sp = toScreen(st.x, st.y);
    ctx.fillStyle = '#ffd27f';
    ctx.strokeStyle = '#8a6b1e';
    ctx.lineWidth = 1.5;
    rr(ctx, sp.x - 16, sp.y - 10, 32, 20, 4);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1a1206';
    ctx.font = FONT(9, true);
    ctx.textAlign = 'center';
    ctx.fillText('DOCK', sp.x, sp.y + 3);
    text(ctx, system.station, sp.x, sp.y + 28, FONT(11, true), '#ffd27f', 'center');
  }
  // Ship (local coords -> screen).
  const shipSp = toScreen(state.ship.x, state.ship.y);
  drawShip(ctx, shipSp.x, shipSp.y, state.ship.angle, state.ship.thrusting, state.time < state.invulnUntil, state.time);
  // Scan range ring (faint).
  const range = [260, 420, 650, 900][state.upgrades.scanner] * scale;
  ctx.strokeStyle = 'rgba(127,231,255,0.12)';
  ctx.beginPath(); ctx.arc(shipSp.x, shipSp.y, range, 0, Math.PI * 2); ctx.stroke();
  drawHUD(ctx, state);
  drawLog(ctx, state);
  drawObjectives(ctx, state);
  drawBottomBar(ctx, state);
}

function drawSurface(ctx, state) {
  const surf = state.surface;
  const found = findPlanet(state.galaxy, surf.planetId);
  const planet = found.planet;
  const biome = BIOMES[planet.biome];
  // Sky.
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, biome.sky[0]);
  sky.addColorStop(0.6, biome.sky[1]);
  sky.addColorStop(1, biome.ground);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // Stars + a big sun.
  const rng = mulberry32(555);
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.2 + rng() * 0.6})`;
    ctx.fillRect(rng() * W, rng() * 260, 1.6, 1.6);
  }
  const sg = ctx.createRadialGradient(200, 90, 0, 200, 90, 90);
  sg.addColorStop(0, 'rgba(255,240,200,0.95)');
  sg.addColorStop(0.25, 'rgba(255,210,120,0.4)');
  sg.addColorStop(1, 'rgba(255,210,120,0)');
  ctx.fillStyle = sg;
  ctx.beginPath(); ctx.arc(200, 90, 90, 0, Math.PI * 2); ctx.fill();
  // Terrain ridges (seeded sine hills).
  const ridge = (baseY, amp, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 16) {
      const y = baseY + Math.sin(x * 0.008 + planet.id.length) * amp + Math.sin(x * 0.021) * amp * 0.4;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  };
  ridge(520, 20, biome.ground + '88');
  ridge(560, 26, biome.ground + 'cc');
  ridge(620, 34, biome.ground);
  // Scattered rocks and craters on the foreground ridge.
  const rockRng = mulberry32(900 + planet.id.length * 17);
  for (let i = 0; i < 14; i++) {
    const rx = 40 + rockRng() * 1200;
    const ry = 610 + rockRng() * 70;
    const rr2 = 3 + rockRng() * 9;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.arc(rx, ry, rr2, 0, Math.PI * 2); ctx.fill();
  }
  // The lander that brought the surveyor down, parked on the ridge.
  drawShip(ctx, 88, 598, -Math.PI / 2, false, false, state.time);
  ctx.strokeStyle = 'rgba(223,232,245,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(76, 608); ctx.lineTo(66, 626);
  ctx.moveTo(100, 608); ctx.lineTo(110, 626);
  ctx.stroke();
  // Deposit nodes: glowing crystals / rocks.
  const revealed = state.upgrades.scanner >= 1 || state.scannedPlanets.has(planet.id);
  for (const node of surf.nodes) {
    if (node.harvested) continue;
    const res = RESOURCES[node.res];
    if (!res) continue;
    const bob = Math.sin(state.time * 2 + node.x) * 3;
    const gx = ctx.createRadialGradient(node.x, node.y + bob, 0, node.x, node.y + bob, 34);
    gx.addColorStop(0, res.color);
    gx.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gx;
    ctx.globalAlpha = 0.5;
    ctx.beginPath(); ctx.arc(node.x, node.y + bob, 34, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = res.color;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(node.x, node.y + bob - 14);
    ctx.lineTo(node.x + 10, node.y + bob);
    ctx.lineTo(node.x, node.y + bob + 14);
    ctx.lineTo(node.x - 10, node.y + bob);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    if (node.active) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(node.x, node.y + bob, 20 + 6 * (1 - node.progress), -Math.PI / 2, -Math.PI / 2 + node.progress * Math.PI * 2); ctx.stroke();
      text(ctx, 'HARVESTING…', node.x, node.y + bob - 26, FONT(10, true), '#ffffff', 'center');
    } else {
      text(ctx, revealed ? `${res.name} · ${node.amount}` : '??? deposit', node.x, node.y + bob + 30, FONT(10, true), revealed ? '#ffffff' : 'rgba(255,255,255,0.6)', 'center');
    }
  }
  // Header + planet info.
  panel(ctx, 0, 0, W, 46, 'rgba(6,10,20,0.92)', 'rgba(120,180,255,0.25)');
  text(ctx, `SURFACE — ${planet.name.toUpperCase()} · ${biome.name.toUpperCase()} · ${found.system.name.toUpperCase()} SYSTEM`, 14, 29, FONT(14, true), '#e8f2ff');
  text(ctx, `SOL ${state.sol}`, 1225, 29, MONO(13, true), '#e8f2ff', 'right');
  // Right info panel.
  panel(ctx, 1006, 56, 262, 250);
  text(ctx, 'SURVEY REPORT', 1018, 78, FONT(11, true), '#9fd0ff');
  ctx.strokeStyle = 'rgba(120,180,255,0.25)';
  ctx.beginPath(); ctx.moveTo(1018, 86); ctx.lineTo(1256, 86); ctx.stroke();
  ctx.font = FONT(11);
  let y = 106;
  for (const r of planet.resources) {
    const res = RESOURCES[r.res];
    if (!res) continue;
    ctx.fillStyle = res.color;
    ctx.fillRect(1018, y - 9, 10, 10);
    ctx.fillStyle = '#dbe9ff';
    ctx.fillText(`${res.name} — ${r.amount} units here`, 1034, y);
    ctx.fillStyle = 'rgba(200,220,255,0.6)';
    ctx.fillText(`${res.price} cr each`, 1034, y + 14);
    y += 34;
  }
  ctx.fillStyle = '#dbe9ff';
  const remaining = surf.nodes.filter((n) => !n.harvested).length;
  ctx.fillText(`Deposits left: ${remaining} / ${surf.nodes.length}`, 1018, y + 8);
  ctx.fillText(`Cargo: ${cargoUsed(state)}/${CARGO_CAPS[state.upgrades.cargo]}`, 1018, y + 26);
  const harvested = surf.nodes.filter((n) => n.harvested).length;
  if (harvested > 0) {
    ctx.fillStyle = '#7dff9a';
    ctx.fillText(`✓ ${harvested} deposit${harvested > 1 ? 's' : ''} harvested — planet surveyed`, 1018, y + 48);
  }
  // Return button.
  panel(ctx, W / 2 - 130, H - 76, 260, 34, 'rgba(20,32,56,0.95)', 'rgba(255,210,127,0.6)');
  text(ctx, '↩ RETURN TO ORBIT  [Esc]', W / 2, H - 54, FONT(13, true), '#ffd27f', 'center');
  drawBottomBar(ctx, state);
}

/* ------------------------------------------------------------------ panels */

function drawStation(ctx, state) {
  // Dim the game behind the modal.
  ctx.fillStyle = 'rgba(2,4,10,0.72)';
  ctx.fillRect(0, 0, W, H);
  const x = 240, y = 56, w = 800, h = 600;
  panel(ctx, x, y, w, h, 'rgba(10,16,30,0.97)', 'rgba(255,210,127,0.5)');
  const system = findSystem(state.galaxy, state.view.systemId);
  text(ctx, `${(system && system.station ? system.station : 'STATION').toUpperCase()} — SUPPLY & CONTRACTS`, x + 28, y + 38, FONT(16, true), '#ffd27f');
  text(ctx, `Credits: ${state.credits} cr   ·   Fuel ${Math.floor(state.fuel)}/${FUEL_CAPS[state.upgrades.tank]}   ·   Hull ${Math.floor(state.hull)}/${HULL_CAPS[state.upgrades.hull]}   ·   Cargo ${cargoUsed(state)}/${CARGO_CAPS[state.upgrades.cargo]}`, x + 28, y + 62, MONO(12), '#cfe6ff');
  const tabs = [
    ['refuel', '⛽ REFUEL & REPAIR'],
    ['sell', '◈ SELL CARGO'],
    ['upgrades', '⬆ UPGRADES'],
    ['contracts', '☰ CONTRACTS'],
  ];
  tabs.forEach(([id, label], i) => {
    const tx = x + 28 + i * 185, ty = y + 80, tw = 175, th = 34;
    const active = state.stationTab === id;
    panel(ctx, tx, ty, tw, th, active ? 'rgba(255,210,127,0.22)' : 'rgba(255,255,255,0.05)', active ? '#ffd27f' : 'rgba(120,180,255,0.3)');
    text(ctx, label, tx + tw / 2, ty + 22, FONT(11, true), active ? '#ffd27f' : '#cfe6ff', 'center');
  });
  const cy = y + 140;
  ctx.font = FONT(12);
  if (state.stationTab === 'refuel') {
    text(ctx, 'Fuel — 1 cr per unit. Repairs — 2 cr per hull point.', x + 28, cy + 16, FONT(12), '#dbe9ff');
    const cap = FUEL_CAPS[state.upgrades.tank];
    const need = Math.floor(cap - state.fuel);
    panel(ctx, x + 28, cy + 36, 340, 52, 'rgba(255,255,255,0.05)');
    text(ctx, `Fill tank (+${need} fuel) — ${need} cr`, x + 44, cy + 68, FONT(13, true), need > 0 ? '#ffd27f' : '#7dff9a');
    panel(ctx, x + 392, cy + 36, 340, 52, 'rgba(255,255,255,0.05)');
    const hneed = Math.floor(HULL_CAPS[state.upgrades.hull] - state.hull);
    text(ctx, `Full repair (+${hneed} hull) — ${hneed * 2} cr`, x + 408, cy + 68, FONT(13, true), hneed > 0 ? '#ffd27f' : '#7dff9a');
    text(ctx, 'Click a box to buy. Fuel and hull are capped by your upgrades.', x + 28, cy + 120, FONT(11), 'rgba(200,220,255,0.6)');
  } else if (state.stationTab === 'sell') {
    let ty2 = cy + 16;
    const entries = Object.entries(state.cargo);
    if (entries.length === 0) text(ctx, 'Cargo hold is empty — harvest deposits on planet surfaces.', x + 28, ty2, FONT(12), '#dbe9ff');
    for (const [res, qty] of entries) {
      const r = RESOURCES[res];
      text(ctx, `${r.name} × ${qty}`, x + 28, ty2, FONT(13, true), r.color);
      text(ctx, `${r.price} cr each  →  ${qty * r.price} cr`, x + 320, ty2, MONO(12), '#cfe6ff');
      ty2 += 28;
    }
    const total = entries.reduce((a, [res, qty]) => a + qty * RESOURCES[res].price, 0);
    if (total > 0) {
      panel(ctx, x + 28, ty2 + 12, 340, 46, 'rgba(255,210,127,0.14)', '#ffd27f');
      text(ctx, `SELL ALL — ${total} cr`, x + 198, ty2 + 41, FONT(13, true), '#ffd27f', 'center');
    }
  } else if (state.stationTab === 'upgrades') {
    let ty2 = cy + 8;
    for (const key of Object.keys(UPGRADES)) {
      const up = UPGRADES[key];
      const lvl = state.upgrades[key];
      text(ctx, `${up.name}  Mk ${lvl}/3`, x + 28, ty2 + 14, FONT(13, true), '#e8f2ff');
      text(ctx, up.desc, x + 300, ty2 + 14, FONT(11), 'rgba(200,220,255,0.7)');
      if (lvl < 3) {
        panel(ctx, x + 560, ty2 - 4, 170, 30, state.credits >= up.costs[lvl] ? 'rgba(255,210,127,0.16)' : 'rgba(255,255,255,0.04)', state.credits >= up.costs[lvl] ? '#ffd27f' : 'rgba(120,180,255,0.25)');
        text(ctx, `BUY — ${up.costs[lvl]} cr`, x + 645, ty2 + 15, FONT(11, true), state.credits >= up.costs[lvl] ? '#ffd27f' : 'rgba(200,220,255,0.5)', 'center');
      } else {
        text(ctx, 'MAXED', x + 645, ty2 + 15, FONT(11, true), '#7dff9a', 'center');
      }
      ty2 += 44;
    }
  } else if (state.stationTab === 'contracts') {
    let ty2 = cy + 8;
    for (const c of state.contracts) {
      const def = CONTRACTS.find((d) => d.id === c.id);
      const statusColor = c.status === 'done' ? '#7dff9a' : c.status === 'active' ? '#ffd27f' : '#cfe6ff';
      text(ctx, `${c.status === 'done' ? '✓' : c.status === 'active' ? '▶' : '○'} ${def.name}`, x + 28, ty2 + 12, FONT(13, true), statusColor);
      text(ctx, def.text, x + 28, ty2 + 30, FONT(11), 'rgba(200,220,255,0.7)');
      const prog = c.status === 'done' ? def.goal : c.progress;
      text(ctx, `${Math.min(prog, def.goal)}/${def.goal} · ${def.reward} cr`, x + 560, ty2 + 12, MONO(11), '#cfe6ff');
      if (c.status === 'open') {
        panel(ctx, x + 560, ty2 + 22, 170, 26, 'rgba(255,210,127,0.14)', '#ffd27f');
        text(ctx, 'ACCEPT', x + 645, ty2 + 40, FONT(11, true), '#ffd27f', 'center');
      } else if (c.status === 'active' && def.kind === 'deliver' && (state.cargo[def.res] || 0) >= def.goal) {
        panel(ctx, x + 560, ty2 + 22, 170, 26, 'rgba(125,255,154,0.16)', '#7dff9a');
        text(ctx, 'DELIVER — CLAIM', x + 645, ty2 + 40, FONT(11, true), '#7dff9a', 'center');
      }
      ty2 += 48;
    }
  }
  panel(ctx, x + w - 158, y + h - 52, 130, 34, 'rgba(255,255,255,0.06)', 'rgba(120,180,255,0.4)');
  text(ctx, '✕ CLOSE  [Esc]', x + w - 93, y + h - 30, FONT(11, true), '#cfe6ff', 'center');
}

function drawTitle(ctx, state, canContinue) {
  drawStarfield(ctx, 0, 0, state.time);
  // Big planet on the right.
  const pg = ctx.createRadialGradient(1010, 300, 10, 1010, 300, 190);
  pg.addColorStop(0, '#8a6bb0');
  pg.addColorStop(0.6, '#4a2a6b');
  pg.addColorStop(1, '#1a1030');
  ctx.fillStyle = pg;
  ctx.beginPath(); ctx.arc(1010, 300, 190, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(240,220,160,0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(1010, 300, 260, 62, -0.35, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath(); ctx.arc(950, 240, 26, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(1080, 360, 16, 0, Math.PI * 2); ctx.fill();
  drawShip(ctx, 760, 430, -0.5, true, false, state.time);
  text(ctx, 'STELLAR', 90, 190, FONT(64, true), '#e8f2ff');
  text(ctx, 'CARTOGRAPHER', 90, 256, FONT(64, true), '#7fe7ff');
  text(ctx, 'Chart 12 star systems · 48 planets · 6 resources · 8 contracts', 92, 296, FONT(15), '#ffd27f');
  text(ctx, 'Fly the surveyor Lumen. Scan, land, harvest, trade, upgrade —', 92, 326, FONT(13), '#cfe6ff');
  text(ctx, 'and map a frontier no one has charted before.', 92, 348, FONT(13), '#cfe6ff');
  const buttons = [
    ['start-campaign', '▶  CAMPAIGN — 8 contracts, chart the frontier', true],
    ['start-free', '✦  FREE EXPLORE — no contracts, just the stars', true],
  ];
  if (canContinue) buttons.push(['continue', '↻  CONTINUE SAVED RUN', true]);
  buttons.push(['help', '?  HOW TO PLAY', false]);
  let by = 400;
  for (const [action, label] of buttons) {
    panel(ctx, 90, by, 520, 46, 'rgba(20,32,56,0.9)', 'rgba(255,210,127,0.55)');
    text(ctx, label, 110, by + 29, FONT(14, true), '#ffd27f');
    by += 58;
  }
  text(ctx, 'An original game: original art, names, sounds and code. No network, no files beyond this folder.', 90, 676, FONT(11), 'rgba(200,220,255,0.55)');
  text(ctx, 'Keyboard + mouse · progress saves to this browser', 90, 696, FONT(11), 'rgba(200,220,255,0.55)');
}

function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(2,4,10,0.78)';
  ctx.fillRect(0, 0, W, H);
  const x = 290, y = 90, w = 700, h = 540;
  panel(ctx, x, y, w, h, 'rgba(10,16,30,0.97)', 'rgba(127,231,255,0.5)');
  text(ctx, 'HOW TO PLAY', x + 30, y + 44, FONT(18, true), '#7fe7ff');
  const lines = [
    ['FLY', 'W thrust · A/D steer · S brake. Fuel burns while thrusting — refuel at stations.'],
    ['CHART', 'Fly into a star system to chart it. Fly out past the rim to return to the galaxy.'],
    ['SCAN', 'Press F near a planet to scan it: scanner range grows with the Deep Scanner upgrade.'],
    ['LAND', 'Fly close to a planet and press E to land. Click glowing deposits to harvest them.'],
    ['TRADE', 'Dock at a station (E) to refuel, repair, sell cargo, buy upgrades and take contracts.'],
    ['HAZARDS', 'Asteroid belts damage your hull. Radiation storms drain it. Hull 0 = ship lost.'],
    ['WIN', 'Campaign: complete all 8 contracts. Free Explore: chart, harvest and fly forever.'],
    ['SAVE', 'Progress autosaves. Continue from the title screen.'],
  ];
  let ly = y + 84;
  ctx.font = FONT(12);
  for (const [head, body] of lines) {
    text(ctx, head, x + 30, ly, FONT(12, true), '#ffd27f');
    const wrapped = wrapText(ctx, body, 520);
    ctx.fillStyle = '#dbe9ff';
    wrapped.forEach((ln, i) => ctx.fillText(ln, x + 130, ly + i * 16));
    ly += Math.max(16, wrapped.length * 16) + 14;
  }
  panel(ctx, x + w / 2 - 80, y + h - 56, 160, 36, 'rgba(255,255,255,0.06)', 'rgba(120,180,255,0.4)');
  text(ctx, 'CLOSE  [Esc]', x + w / 2, y + h - 32, FONT(12, true), '#cfe6ff', 'center');
}

function drawEndScreen(ctx, state, victory) {
  ctx.fillStyle = victory ? 'rgba(4,16,8,0.82)' : 'rgba(16,4,4,0.82)';
  ctx.fillRect(0, 0, W, H);
  const x = 340, y = 150, w = 600, h = 420;
  panel(ctx, x, y, w, h, 'rgba(10,16,30,0.97)', victory ? '#7dff9a' : '#ff8a7a');
  text(ctx, victory ? '★ FRONTIER CHARTED ★' : '✕ SHIP LOST', x + w / 2, y + 64, FONT(28, true), victory ? '#7dff9a' : '#ff8a7a', 'center');
  text(ctx, victory ? 'All eight contracts fulfilled. The galaxy has a map now — yours.' : 'Hull integrity lost. The Lumen drifts silent among the stars.', x + w / 2, y + 96, FONT(13), '#dbe9ff', 'center');
  const rows = [
    ['Systems charted', `${state.stats.systemsCharted} / 12`],
    ['Planets surveyed', `${state.stats.planetsSurveyed} / 48`],
    ['Resources mined', `${state.stats.resourcesMined} units`],
    ['Contracts done', `${state.stats.contractsDone} / 8`],
    ['Credits earned', `${state.credits} cr`],
    ['Distance flown', `${Math.round(state.stats.distance / 100)}u`],
    ['Sols flown', `${state.sol}`],
  ];
  let ry = y + 140;
  for (const [k, v] of rows) {
    text(ctx, k, x + 60, ry, FONT(13), '#cfe6ff');
    text(ctx, v, x + w - 60, ry, MONO(13, true), '#ffd27f', 'right');
    ry += 28;
  }
  panel(ctx, x + w / 2 - 110, y + h - 66, 220, 40, 'rgba(255,210,127,0.16)', '#ffd27f');
  text(ctx, '↻  FLY AGAIN', x + w / 2, y + h - 40, FONT(14, true), '#ffd27f', 'center');
}

/* ------------------------------------------------------------------ main */

export function render(ctx, state, canContinue) {
  ctx.clearRect(0, 0, W, H);
  if (state.screen === 'title') drawTitle(ctx, state, canContinue);
  else if (state.screen === 'help') { drawTitle(ctx, state, canContinue); drawHelp(ctx); }
  else if (state.screen === 'galaxy') drawGalaxy(ctx, state);
  else if (state.screen === 'system') drawSystem(ctx, state);
  else if (state.screen === 'surface') drawSurface(ctx, state);
  else if (state.screen === 'station') {
    // Behind the station modal, keep the system view visible.
    drawSystem(ctx, state);
    drawStation(ctx, state);
  } else if (state.screen === 'gameover') drawEndScreen(ctx, state, false);
  else if (state.screen === 'victory') drawEndScreen(ctx, state, true);
}

/* ------------------------------------------------------- clickable regions */

export function clickTargets(state) {
  const t = [];
  const add = (x, y, w, h, action, data) => t.push({ x, y, w, h, action, data });
  if (state.screen === 'title') {
    let by = 400;
    add(90, by, 520, 46, 'start-campaign'); by += 58;
    add(90, by, 520, 46, 'start-free'); by += 58;
    if (state._canContinue) { add(90, by, 520, 46, 'continue'); by += 58; }
    add(90, by, 520, 46, 'help');
    return t;
  }
  if (state.screen === 'help') {
    add(290 + 350 - 80, 90 + 540 - 56, 160, 36, 'help-close');
    return t;
  }
  if (state.screen === 'gameover' || state.screen === 'victory') {
    add(340 + 300 - 110, 150 + 420 - 66, 220, 40, 'restart');
    return t;
  }
  if (state.screen === 'surface') {
    const surf = state.surface;
    if (surf) for (const node of surf.nodes) if (!node.harvested) add(node.x - 22, node.y - 22, 44, 44, 'surface-node', node);
    add(W / 2 - 130, H - 76, 260, 34, 'surface-return');
    return t;
  }
  if (state.screen === 'station') {
    const x = 240, y = 56, w = 800, h = 600;
    const tabs = ['refuel', 'sell', 'upgrades', 'contracts'];
    tabs.forEach((id, i) => add(x + 28 + i * 185, y + 80, 175, 34, 'station-tab', id));
    const cy = y + 140;
    if (state.stationTab === 'refuel') {
      add(x + 28, cy + 36, 340, 52, 'buy-fuel');
      add(x + 392, cy + 36, 340, 52, 'repair');
    } else if (state.stationTab === 'sell') {
      const total = Object.entries(state.cargo).reduce((a, [res, qty]) => a + qty * RESOURCES[res].price, 0);
      if (total > 0) {
        let ty2 = cy + 16 + Object.keys(state.cargo).length * 28;
        add(x + 28, ty2 + 12, 340, 46, 'sell');
      }
    } else if (state.stationTab === 'upgrades') {
      let ty2 = cy + 8;
      for (const key of Object.keys(UPGRADES)) {
        const lvl = state.upgrades[key];
        if (lvl < 3) add(x + 560, ty2 - 4, 170, 30, 'buy-upgrade', key);
        ty2 += 44;
      }
    } else if (state.stationTab === 'contracts') {
      let ty2 = cy + 8;
      for (const c of state.contracts) {
        const def = CONTRACTS.find((d) => d.id === c.id);
        if (c.status === 'open') add(x + 560, ty2 + 22, 170, 26, 'accept-contract', c.id);
        else if (c.status === 'active' && def.kind === 'deliver' && (state.cargo[def.res] || 0) >= def.goal) add(x + 560, ty2 + 22, 170, 26, 'deliver-contract', c.id);
        ty2 += 48;
      }
    }
    add(x + w - 158, y + h - 52, 130, 34, 'close-station');
    return t;
  }
  if (state.screen === 'galaxy') {
    const ship = state.ship;
    const camX = Math.max(0, Math.min(GALAXY_W - W, ship.x - W / 2));
    const camY = Math.max(0, Math.min(GALAXY_H - H, ship.y - H / 2));
    for (const s of state.galaxy.systems) {
      add(s.x - camX - 34, s.y - camY - 34, 68, 68, 'target-system', s.id);
    }
    return t;
  }
  if (state.screen === 'system') {
    const system = findSystem(state.galaxy, state.view.systemId);
    if (!system) return t;
    const cx = 600, cy = 400, scale = 0.85;
    for (const p of system.planets) {
      const lp = planetLocalPos(p, state.time);
      const sx = cx + lp.x * scale, sy = cy + lp.y * scale;
      add(sx - p.size - 8, sy - p.size - 8, (p.size + 8) * 2, (p.size + 8) * 2, 'target-planet', p.id);
    }
    return t;
  }
  return t;
}
