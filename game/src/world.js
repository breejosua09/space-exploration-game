// world.js — the simulation: thrust physics, system transitions, hazards, scanning,
// surface harvesting, station trade and the contract spine. No drawing here.

import {
  RESOURCES, CONTRACTS, UPGRADES, FUEL_CAPS, CARGO_CAPS, HULL_CAPS, SCAN_RANGES,
  findSystem, findPlanet, planetPos, planetLocalPos, mulberry32, GALAXY_W, GALAXY_H,
} from './data.js';
import { addLog, cargoUsed, saveGame } from './state.js';
import { sfxScan, sfxPickup, sfxDiscovery, sfxContract, sfxAlarm, sfxDamage, sfxDock, sfxThrust, stopThrust } from './audio.js';

const SHIP_R = 13;
const SYSTEM_ENTER_R = 470;
const SYSTEM_EXIT_R = 560;

/** Asteroids for a belt system, generated once per system id (deterministic). */
const beltCache = new Map();
export function beltAsteroids(system) {
  if (beltCache.has(system.id)) return beltCache.get(system.id);
  const rng = mulberry32(777 + system.id.length * 131 + system.x);
  const rocks = [];
  for (let i = 0; i < 26; i++) {
    const a = rng() * Math.PI * 2;
    const r = 300 + rng() * 230;
    rocks.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, r: 7 + rng() * 12, spin: rng() * 2, vx: (rng() - 0.5) * 8, vy: (rng() - 0.5) * 8 });
  }
  beltCache.set(system.id, rocks);
  return rocks;
}

/** Deposit nodes for a planet's surface, laid out from the planet's own seed. */
export function surfaceNodes(planet) {
  let seed = 4242;
  for (const ch of planet.id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rng = mulberry32(seed);
  const nodes = [];
  for (const res of planet.resources) {
    const chunks = 2;
    for (let i = 0; i < chunks; i++) {
      nodes.push({
        x: 120 + rng() * 1040, y: 300 + rng() * 300,
        res: res.res, amount: Math.max(4, Math.round(res.amount / chunks)),
        harvested: false, progress: 0, active: false,
      });
    }
  }
  return nodes;
}

function contractDef(id) { return CONTRACTS.find((c) => c.id === id); }
function contractState(state, id) { return state.contracts.find((c) => c.id === id); }

function markDone(state, c) {
  c.status = 'done';
  state.stats.contractsDone++;
  state.credits += contractDef(c.id).reward;
  addLog(state, `Contract complete: ${contractDef(c.id).name} — +${contractDef(c.id).reward} cr.`);
  sfxContract();
  if (state.mode === 'campaign' && state.contracts.every((x) => x.status === 'done')) {
    state.screen = 'victory';
    addLog(state, 'All eight contracts fulfilled. The frontier is charted — the Cartographer stands complete.');
  }
}

/** Recompute live progress for chart / survey / reach contracts. */
export function refreshContracts(state) {
  for (const c of state.contracts) {
    if (c.status !== 'active') continue;
    const def = contractDef(c.id);
    if (def.kind === 'chart') c.progress = state.discoveredSystems.size;
    if (def.kind === 'survey') c.progress = state.surveyedPlanets.size;
    if (def.kind === 'surveyRes') {
      let n = 0;
      for (const pid of state.surveyedPlanets) {
        const found = findPlanet(state.galaxy, pid);
        if (found && found.planet.resources.some((r) => r.res === def.res)) n++;
      }
      c.progress = n;
    }
    if (def.kind === 'reach') c.progress = state.discoveredSystems.has(def.system) ? 1 : 0;
    if (c.progress >= def.goal) markDone(state, c);
  }
}

export function acceptContract(state, id) {
  const c = contractState(state, id);
  if (!c || c.status !== 'open') return;
  c.status = 'active';
  addLog(state, `Contract accepted: ${contractDef(id).name}.`);
}

export function deliverContract(state, id) {
  const c = contractState(state, id);
  const def = contractDef(id);
  if (!c || c.status !== 'active' || def.kind !== 'deliver') return false;
  const have = state.cargo[def.res] || 0;
  if (have < def.goal) return false;
  state.cargo[def.res] = have - def.goal;
  if (state.cargo[def.res] === 0) delete state.cargo[def.res];
  c.progress = def.goal;
  markDone(state, c);
  return true;
}

/** Station trade. Prices are the resource table's; fuel 1 cr/unit, repairs 2 cr/hull. */
export function buyFuel(state, units) {
  const cap = FUEL_CAPS[state.upgrades.tank];
  const want = Math.min(Math.floor(units), Math.floor(cap - state.fuel));
  const cost = Math.min(want, Math.floor(state.credits));
  if (cost <= 0) return;
  state.fuel += cost;
  state.credits -= cost;
  addLog(state, `Bought ${cost} fuel at the station.`);
}
export function repairHull(state) {
  const cap = HULL_CAPS[state.upgrades.hull];
  const need = cap - state.hull;
  const cost = Math.min(need * 2, state.credits);
  const fixed = Math.floor(cost / 2);
  if (fixed <= 0) return;
  state.hull += fixed;
  state.credits -= fixed * 2;
  addLog(state, `Hull patched +${fixed} at the station.`);
}
export function sellAll(state) {
  let total = 0;
  for (const [res, qty] of Object.entries(state.cargo)) total += qty * RESOURCES[res].price;
  if (total <= 0) return 0;
  state.cargo = {};
  state.credits += total;
  addLog(state, `Sold cargo for ${total} cr.`);
  return total;
}
export function buyUpgrade(state, key) {
  const level = state.upgrades[key];
  if (level >= 3) return false;
  const cost = UPGRADES[key].costs[level];
  if (state.credits < cost) return false;
  state.credits -= cost;
  state.upgrades[key]++;
  if (key === 'tank') state.fuel = FUEL_CAPS[state.upgrades.tank];
  if (key === 'hull') state.hull = HULL_CAPS[state.upgrades.hull];
  addLog(state, `Installed ${UPGRADES[key].name} Mk ${state.upgrades[key]}.`);
  sfxDiscovery();
  return true;
}

/** Scan the nearest planet inside scanner range: reveals its resources in the log. */
export function scanNearest(state) {
  if (state.screen !== 'system' || !state.view.systemId) return;
  const system = findSystem(state.galaxy, state.view.systemId);
  const range = SCAN_RANGES[state.upgrades.scanner];
  let best = null; let bestD = Infinity;
  for (const p of system.planets) {
    const pos = planetLocalPos(p, state.time);
    const d = Math.hypot(pos.x - state.ship.x, pos.y - state.ship.y);
    if (d < bestD) { bestD = d; best = { planet: p, d }; }
  }
  if (!best || best.d > range) {
    state.toast = { text: 'No planet in scanner range — fly closer.', until: state.time + 2.5 };
    return;
  }
  const p = best.planet;
  state.scannedPlanets.add(p.id);
  const resText = p.resources.map((r) => `${RESOURCES[r.res].name} ~${r.amount}`).join(', ');
  addLog(state, `Scan: ${p.name} (${system.name}) holds ${resText}.`);
  sfxScan();
}

/** Enter a planet's surface to harvest its deposits. */
export function landOnPlanet(state, planetId) {
  const found = findPlanet(state.galaxy, planetId);
  if (!found) return;
  state.surface = { systemId: found.system.id, planetId, nodes: surfaceNodes(found.planet) };
  state.screen = 'surface';
  addLog(state, `Touchdown on ${found.planet.name} — survey the deposits.`);
  sfxDock();
}

/** Leave the surface; a planet counts as surveyed once anything was harvested. */
export function leaveSurface(state) {
  if (!state.surface) return;
  const harvested = state.surface.nodes.some((n) => n.harvested);
  if (harvested && !state.surveyedPlanets.has(state.surface.planetId)) {
    state.surveyedPlanets.add(state.surface.planetId);
    state.stats.planetsSurveyed++;
    const found = findPlanet(state.galaxy, state.surface.planetId);
    addLog(state, `Survey logged: ${found.planet.name} — deposits mapped, samples secured.`);
    sfxDiscovery();
  }
  state.surface = null;
  state.screen = 'system';
  refreshContracts(state);
}

/** Dock at the station of the current system. */
export function dockStation(state) {
  state.screen = 'station';
  state.stationTab = 'refuel';
  sfxDock();
}

/** Emergency rescue when the tanks run dry: 50 cr for a quarter tank. */
export function rescue(state) {
  if (state.fuel > 0) return;
  const cap = FUEL_CAPS[state.upgrades.tank];
  if (state.credits >= 50) {
    state.credits -= 50;
    state.fuel = Math.floor(cap * 0.25);
    addLog(state, 'Rescue beacon answered: +fuel for 50 cr.');
  } else {
    state.fuel = Math.floor(cap * 0.1);
    addLog(state, 'Distress call answered on credit — a passing hauler spares a little fuel.');
  }
  state.rescueUsed++;
}

/** Fly the ship: rotate with A/D, thrust with W, brake with S. */
function flyShip(state, input, dt, bounds) {
  const ship = state.ship;
  const engineMult = 1 + 0.35 * state.upgrades.engine;
  let thrusting = false;
  if (input.keys.has('KeyA') || input.keys.has('ArrowLeft')) ship.angle -= 3.4 * dt;
  if (input.keys.has('KeyD') || input.keys.has('ArrowRight')) ship.angle += 3.4 * dt;
  if ((input.keys.has('KeyW') || input.keys.has('ArrowUp')) && state.fuel > 0) {
    const accel = 300 * engineMult;
    ship.vx += Math.cos(ship.angle) * accel * dt;
    ship.vy += Math.sin(ship.angle) * accel * dt;
    state.fuel = Math.max(0, state.fuel - 2.4 * dt);
    thrusting = true;
  }
  if (input.keys.has('KeyS') || input.keys.has('ArrowDown')) {
    ship.vx *= Math.max(0, 1 - 2.2 * dt);
    ship.vy *= Math.max(0, 1 - 2.2 * dt);
  }
  // Gentle drag so the ship settles; speed cap keeps the chart readable.
  ship.vx *= Math.max(0, 1 - 0.25 * dt);
  ship.vy *= Math.max(0, 1 - 0.25 * dt);
  const speed = Math.hypot(ship.vx, ship.vy);
  const maxSpeed = 340 + 60 * state.upgrades.engine;
  if (speed > maxSpeed) { ship.vx *= maxSpeed / speed; ship.vy *= maxSpeed / speed; }
  const ox = ship.x, oy = ship.y;
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  state.stats.distance += Math.hypot(ship.x - ox, ship.y - oy);
  if (bounds) {
    if (ship.x < 40) { ship.x = 40; ship.vx = Math.abs(ship.vx) * 0.5; }
    if (ship.x > bounds.w - 40) { ship.x = bounds.w - 40; ship.vx = -Math.abs(ship.vx) * 0.5; }
    if (ship.y < 40) { ship.y = 40; ship.vy = Math.abs(ship.vy) * 0.5; }
    if (ship.y > bounds.h - 40) { ship.y = bounds.h - 40; ship.vy = -Math.abs(ship.vy) * 0.5; }
  }
  ship.thrusting = thrusting;
  sfxThrust(thrusting);
}

/** Galaxy view: fly between systems, drift storms, enter a system on approach. */
function updateGalaxy(state, input, dt) {
  flyShip(state, input, dt, { w: GALAXY_W, h: GALAXY_H });
  // Storms drift and wrap; sitting inside one eats the hull.
  for (const st of state.galaxy.storms) {
    st.x += st.vx * dt; st.y += st.vy * dt;
    if (st.x < -160) st.x = GALAXY_W + 160;
    if (st.x > GALAXY_W + 160) st.x = -160;
    if (st.y < -160) st.y = GALAXY_H + 160;
    if (st.y > GALAXY_H + 160) st.y = -160;
    const d = Math.hypot(state.ship.x - st.x, state.ship.y - st.y);
    if (d < st.r && state.time > state.invulnUntil) {
      state.hull = Math.max(0, state.hull - 6 * dt);
      if (Math.random() < dt * 0.5) sfxAlarm();
    }
  }
  state.nearPlanet = null;
  state.nearStation = null;
  state.prompt = null;
  for (const sys of state.galaxy.systems) {
    const d = Math.hypot(state.ship.x - sys.x, state.ship.y - sys.y);
    if (d < SYSTEM_ENTER_R) {
      // Enter the system: ship appears at the rim, heading in.
      const ang = Math.atan2(state.ship.y - sys.y, state.ship.x - sys.x);
      state.view.systemId = sys.id;
      state.ship.x = Math.cos(ang) * (SYSTEM_ENTER_R - 10);
      state.ship.y = Math.sin(ang) * (SYSTEM_ENTER_R - 10);
      state.ship.systemId = sys.id;
      state.screen = 'system';
      if (!sys.discovered) {
        sys.discovered = true;
        state.discoveredSystems.add(sys.id);
        state.stats.systemsCharted = state.discoveredSystems.size;
        addLog(state, `Charted the ${sys.name} system — ${sys.planets.length} worlds on the scope.`);
        sfxDiscovery();
      }
      refreshContracts(state);
      return;
    }
  }
}

/** System view: orbit a star, dodge its belt, approach planets and the station. */
function updateSystem(state, input, dt) {
  const system = findSystem(state.galaxy, state.view.systemId);
  if (!system) { state.screen = 'galaxy'; return; }
  flyShip(state, input, dt, null);
  const r = Math.hypot(state.ship.x, state.ship.y);
  if (r > SYSTEM_EXIT_R) {
    // Back out to the galaxy chart at the system's position.
    const ang = Math.atan2(state.ship.y, state.ship.x);
    state.ship.x = system.x + Math.cos(ang) * (SYSTEM_ENTER_R + 30);
    state.ship.y = system.y + Math.sin(ang) * (SYSTEM_ENTER_R + 30);
    state.ship.vx = Math.cos(ang) * 120;
    state.ship.vy = Math.sin(ang) * 120;
    state.view.systemId = null;
    state.screen = 'galaxy';
    return;
  }
  // Asteroid belt: rocks drift; a hit costs hull and knocks the ship away.
  if (system.belt && state.time > state.invulnUntil) {
    for (const rock of beltAsteroids(system)) {
      rock.x += rock.vx * dt; rock.y += rock.vy * dt;
      const d = Math.hypot(state.ship.x - rock.x, state.ship.y - rock.y);
      if (d < SHIP_R + rock.r) {
        state.hull = Math.max(0, state.hull - 12);
        state.invulnUntil = state.time + 1.5;
        const ang = Math.atan2(state.ship.y - rock.y, state.ship.x - rock.x);
        state.ship.vx += Math.cos(ang) * 220;
        state.ship.vy += Math.sin(ang) * 220;
        addLog(state, `Hull strike in the ${system.name} belt — plating held, barely.`);
        sfxDamage();
        break;
      }
    }
  }
  // Nearest planet / station prompts.
  state.nearPlanet = null;
  state.nearStation = null;
  state.prompt = null;
  for (const p of system.planets) {
    const pos = planetLocalPos(p, state.time);
    const d = Math.hypot(state.ship.x - pos.x, state.ship.y - pos.y);
    if (d < p.size + 46) {
      state.nearPlanet = p.id;
      state.prompt = `E — Land on ${p.name} (${BIOME_NAME(p)})`;
      break;
    }
  }
  if (system.station) {
    const st = stationLocalPos(system);
    const d = Math.hypot(state.ship.x - st.x, state.ship.y - st.y);
    if (d < 80) {
      state.nearStation = system.id;
      state.prompt = `E — Dock at ${system.station}`;
    }
  }
  // E (land / dock) and F (scan) are handled in main.js's keydown listener, so a
  // single press acts once instead of twice.
}

/** Station position inside its system (local frame). */
export function stationLocalPos(system) {
  let seed = 99;
  for (const ch of system.id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rng = mulberry32(seed);
  const a = rng() * Math.PI * 2;
  return { x: Math.cos(a) * 380, y: Math.sin(a) * 380 };
}

function BIOME_NAME(p) {
  return p.biome.charAt(0).toUpperCase() + p.biome.slice(1) + ' world';
}

/** Surface view: click a deposit to harvest it; Esc returns to orbit. */
function updateSurface(state, input, dt) {
  const surf = state.surface;
  if (!surf) { state.screen = 'system'; return; }
  const cap = CARGO_CAPS[state.upgrades.cargo];
  for (const node of surf.nodes) {
    if (node.active && !node.harvested) {
      node.progress += dt / 1.1;
      if (node.progress >= 1) {
        node.harvested = true;
        node.active = false;
        const room = cap - cargoUsed(state);
        const gained = Math.min(node.amount, room);
        if (gained > 0) {
          state.cargo[node.res] = (state.cargo[node.res] || 0) + gained;
          state.stats.resourcesMined += gained;
          addLog(state, `Harvested ${gained} ${RESOURCES[node.res].name} on ${findPlanet(state.galaxy, surf.planetId).planet.name}.`);
          sfxPickup();
        } else {
          state.toast = { text: 'Cargo hold full — sell at a station first.', until: state.time + 3 };
        }
      }
    }
  }
  if (input.pressed.has('Escape')) leaveSurface(state);
}

/** One simulation step. `input.pressed` is cleared by main.js after each step. */
export function update(state, input, dt) {
  if (state.screen === 'title' || state.screen === 'help' || state.screen === 'gameover' || state.screen === 'victory') {
    stopThrust();
    return;
  }
  state.time += dt;
  state.sol = 1 + Math.floor(state.time / 75);
  if (state.screen === 'galaxy') updateGalaxy(state, input, dt);
  else if (state.screen === 'system') updateSystem(state, input, dt);
  else if (state.screen === 'surface') updateSurface(state, input, dt);
  // Station screen is a pause: no flight, no time pressure.
  if (state.hull <= 0 && state.screen !== 'gameover') {
    stopThrust();
    state.screen = 'gameover';
    addLog(state, 'Hull integrity lost. The Lumen drifts silent among the stars.');
  }
  if (input.pressed.has('KeyR') && state.fuel <= 0) rescue(state);
  // Autosave every ~20 s of flight.
  if (Math.floor(state.time) % 20 === 0 && Math.floor(state.time - dt) % 20 !== 0) saveGame(state);
}
