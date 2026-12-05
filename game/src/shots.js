// shots.js — deterministic screenshot scenes. Each shot sets up a fixed, seeded game
// state (no randomness, no live input, frozen clock) and renders exactly one frame,
// so two runs of the same shot hash identically. The game itself never reads this in
// normal play; main.js only calls applyShot when the URL carries ?shot=.

import { RESOURCES, findSystem, findPlanet, planetLocalPos } from './data.js';
import { createState, addLog } from './state.js';
import { surfaceNodes } from './world.js';

/** Fill the log with a fixed discovery history, identical for every shot. */
function seedLog(state) {
  state.log = [];
  const lines = [
    'Departed Port Meridian, Aurelia. The frontier is uncharted — chart it.',
    'Charted the Veyra system — 4 worlds on the scope.',
    'Scan: Kael I (Veyra) holds Titanium Ore ~58, Water Ice ~41.',
    'Touchdown on Kael I — survey the deposits.',
    'Harvested 18 Titanium Ore on Kael I.',
    'Survey logged: Kael I — deposits mapped, samples secured.',
    'Charted the Nolani system — 4 worlds on the scope.',
    'Scan: Yara II (Nolani) holds Xenocrystal ~47, Bio Spores ~33.',
    'Contract complete: First Light — +150 cr.',
    'Sold cargo for 412 cr.',
  ];
  lines.forEach((text, i) => { state.log.push({ sol: 1 + Math.floor(i / 4), text }); });
  state.sol = 3;
}

/** Rich mid-game state shared by all shots: fuel, hull, cargo, upgrades, contracts. */
function seedProgress(state) {
  state.credits = 1240;
  state.fuel = 78;
  state.hull = 92;
  state.cargo = { titanium: 18, ice: 12, xeno: 6, bio: 4 };
  state.upgrades = { engine: 1, tank: 1, scanner: 1, cargo: 1, hull: 0 };
  state.discoveredSystems = new Set(['aurelia', 'veyra', 'nolani']);
  for (const s of state.galaxy.systems) s.discovered = state.discoveredSystems.has(s.id);
  state.surveyedPlanets = new Set(['veyra-0']);
  state.scannedPlanets = new Set(['veyra-0', 'nolani-1']);
  state.stats = { systemsCharted: 3, planetsSurveyed: 1, resourcesMined: 46, contractsDone: 1, distance: 4820 };
  state.contracts = state.contracts.map((c) => {
    if (c.id === 'c1') return { id: 'c1', status: 'done', progress: 3 };
    if (c.id === 'c2') return { id: 'c2', status: 'active', progress: 18 };
    if (c.id === 'c4') return { id: 'c4', status: 'active', progress: 0 };
    if (c.id === 'c7') return { id: 'c7', status: 'active', progress: 1 };
    return c;
  });
  seedLog(state);
}

/**
 * Set up `state` for a named shot. Returns false for an unknown shot name.
 * The clock is frozen (time fixed), so orbits, storms and flames never move.
 */
export function applyShot(state, name) {
  state.mode = 'campaign';
  state.time = 42; // frozen clock: orbits and storms sit still
  seedProgress(state);
  if (name === 'cover') {
    // Richest view: galaxy chart, ship mid-flight, HUD full, log filled.
    state.screen = 'galaxy';
    state.ship.x = 1020; state.ship.y = 480;
    state.ship.vx = 90; state.ship.vy = -40;
    state.ship.angle = -0.45;
    state.ship.thrusting = true;
    state.target = { kind: 'system', id: 'nolani' };
    return true;
  }
  if (name === 'flight') {
    // Inside the Veyra system: ship near a planet, belt in view, land prompt up.
    const system = findSystem(state.galaxy, 'veyra');
    state.screen = 'system';
    state.view.systemId = 'veyra';
    const p = system.planets[1];
    const pos = planetLocalPos(p, state.time);
    state.ship.x = pos.x - 120; state.ship.y = pos.y + 60;
    state.ship.vx = 60; state.ship.vy = -20;
    state.ship.angle = 0.5;
    state.ship.thrusting = true;
    state.nearPlanet = p.id;
    state.prompt = `E — Land on ${p.name} (${p.biome} world)`;
    state.target = { kind: 'planet', id: p.id };
    return true;
  }
  if (name === 'planet') {
    // On a crystal world's surface: deposits revealed, one harvested, report open.
    const found = findPlanet(state.galaxy, 'nolani-1');
    const planet = found.planet;
    state.screen = 'surface';
    state.view.systemId = 'nolani';
    const nodes = surfaceNodes(planet);
    nodes[0].harvested = true;
    nodes[1].active = true;
    nodes[1].progress = 0.62;
    state.surface = { systemId: 'nolani', planetId: 'nolani-1', nodes };
    state.scannedPlanets.add('nolani-1');
    return true;
  }
  if (name === 'missions') {
    // Station modal over the galaxy: contracts tab with accept/deliver states.
    state.screen = 'station';
    state.view.systemId = 'keth';
    state.stationTab = 'contracts';
    state.ship.x = 1820; state.ship.y = 280;
    return true;
  }
  return false;
}

/** The four shots, in the order they are published (first by name is the cover). */
export const SHOTS = [
  { name: '1-cover.jpg', shot: 'cover' },
  { name: '2-flight.jpg', shot: 'flight' },
  { name: '3-planet.jpg', shot: 'planet' },
  { name: '4-missions.jpg', shot: 'missions' },
];

/** A fresh state prepared for a shot (used by main.js in shot mode). */
export function shotState(name) {
  const state = createState('campaign');
  applyShot(state, name);
  return state;
}
