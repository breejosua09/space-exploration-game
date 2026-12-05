// state.js — the saveable game state: ship, cargo, contracts, discovery log and the
// clock. One object, created fresh or restored from localStorage.

import { buildGalaxy, CONTRACTS, findSystem } from './data.js';

export const SAVE_KEY = 'stellar-cartographer-save-v1';

/** A brand-new run: ship docked at Port Meridian, Aurelia, full tanks, empty hold. */
export function createState(mode) {
  const galaxy = buildGalaxy();
  const home = findSystem(galaxy, 'aurelia');
  const state = {
    mode: mode || 'campaign', // 'campaign' | 'free'
    screen: 'title', // title | galaxy | system | surface | station | help | gameover | victory
    galaxy,
    time: 0, // seconds of flight, drives orbits and storms
    sol: 1,
    ship: { x: home.x + 90, y: home.y + 40, vx: 0, vy: 0, angle: -Math.PI / 2, systemId: 'aurelia', thrusting: false },
    view: { systemId: null, camX: 0, camY: 0, zoom: 1 }, // system view camera, local coords
    fuel: 100,
    hull: 100,
    credits: 120,
    cargo: {}, // resId -> units
    discoveredSystems: new Set(['aurelia']),
    surveyedPlanets: new Set(),
    scannedPlanets: new Set(),
    contracts: CONTRACTS.map((c) => ({ id: c.id, status: 'open', progress: 0 })),
    upgrades: { engine: 0, tank: 0, scanner: 0, cargo: 0, hull: 0 },
    log: [],
    target: null, // {kind:'system'|'planet'|'station', id}
    stationTab: 'refuel',
    surface: null, // {systemId, planetId, nodes:[{x,y,res,amount,harvested,progress}]}
    nearPlanet: null,
    nearStation: null,
    prompt: null,
    toast: null, // {text, until}
    stats: { systemsCharted: 1, planetsSurveyed: 0, resourcesMined: 0, contractsDone: 0, distance: 0 },
    invulnUntil: 0,
    rescueUsed: 0,
    muted: false,
    seed: 20261204,
  };
  addLog(state, 'Departed Port Meridian, Aurelia. The frontier is uncharted — chart it.');
  return state;
}

/** Append a timestamped discovery to the log (newest last, capped at 60). */
export function addLog(state, text) {
  state.log.push({ sol: state.sol, text });
  if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
}

/** Total units currently in the hold. */
export function cargoUsed(state) {
  return Object.values(state.cargo).reduce((a, b) => a + b, 0);
}

/** Persist progress (sets become arrays). Safe to call every few seconds. */
export function saveGame(state) {
  try {
    const snap = {
      ...state,
      discoveredSystems: [...state.discoveredSystems],
      surveyedPlanets: [...state.surveyedPlanets],
      scannedPlanets: [...state.scannedPlanets],
      galaxy: undefined, // rebuilt deterministically from the seed
      surface: null,
      screen: 'galaxy',
      view: { systemId: null, camX: 0, camY: 0, zoom: 1 },
      ship: { ...state.ship, vx: 0, vy: 0 },
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(snap));
    return true;
  } catch {
    return false;
  }
}

/** Restore a saved run, or null when there is none. */
export function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const snap = JSON.parse(raw);
    const state = createState(snap.mode);
    Object.assign(state, snap, {
      galaxy: buildGalaxy(),
      discoveredSystems: new Set(snap.discoveredSystems || []),
      surveyedPlanets: new Set(snap.surveyedPlanets || []),
      scannedPlanets: new Set(snap.scannedPlanets || []),
      surface: null,
      screen: 'galaxy',
      view: { systemId: null, camX: 0, camY: 0, zoom: 1 },
      prompt: null,
      toast: null,
      nearPlanet: null,
      nearStation: null,
    });
    // Re-apply discovery flags onto the rebuilt galaxy.
    for (const s of state.galaxy.systems) s.discovered = state.discoveredSystems.has(s.id);
    return state;
  } catch {
    return null;
  }
}

export function hasSave() {
  try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; }
}
