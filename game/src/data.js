// data.js — the frontier itself: every star system, planet, resource, contract and
// upgrade of Stellar Cartographer. All names, biomes and yields are original and are
// generated from one fixed seed, so the galaxy is identical on every load.

/** Deterministic PRNG (mulberry32): same seed, same galaxy, every run. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Six resources the surveyor can harvest, haul and sell. */
export const RESOURCES = {
  helium3: { id: 'helium3', name: 'Helium-3', short: 'He-3', color: '#7fe7ff', price: 45, blurb: 'Fusion fuel skimmed from gas giants.' },
  titanium: { id: 'titanium', name: 'Titanium Ore', short: 'Ti', color: '#c8ccd4', price: 60, blurb: 'Hull-grade ore from barren rock.' },
  xeno: { id: 'xeno', name: 'Xenocrystal', short: 'Xe', color: '#c77dff', price: 120, blurb: 'Resonant crystals, priceless to labs.' },
  ice: { id: 'ice', name: 'Water Ice', short: 'H2O', color: '#9fd8ff', price: 25, blurb: 'Life support and reaction mass.' },
  bio: { id: 'bio', name: 'Bio Spores', short: 'Bio', color: '#7dff9a', price: 90, blurb: 'Adaptive spores from living worlds.' },
  voidshard: { id: 'voidshard', name: 'Void Shards', short: 'Void', color: '#ff7ad9', price: 200, blurb: 'Shards that hum in the dark.' },
};
export const RESOURCE_LIST = Object.values(RESOURCES);

/** Planet biomes with their palette and the resources they can hold. */
export const BIOMES = {
  lava: { name: 'Lava World', sky: ['#2a0a12', '#571b12'], ground: '#3a1512', accent: '#ff5a2a', resources: ['titanium', 'voidshard'] },
  ocean: { name: 'Ocean World', sky: ['#04121f', '#0a2e4a'], ground: '#0a2e4a', accent: '#38bdf8', resources: ['ice', 'bio'] },
  desert: { name: 'Desert World', sky: ['#241505', '#6b4a1a'], ground: '#7a5a28', accent: '#f2c14e', resources: ['titanium', 'helium3'] },
  ice: { name: 'Ice World', sky: ['#0a1420', '#1d3a52'], ground: '#cfe8f5', accent: '#aee6ff', resources: ['ice', 'helium3'] },
  jungle: { name: 'Jungle World', sky: ['#06140a', '#12351c'], ground: '#1d4a26', accent: '#5ee87a', resources: ['bio', 'xeno'] },
  gas: { name: 'Gas Giant', sky: ['#1a1030', '#4a2a6b'], ground: '#8a6bb0', accent: '#e0aaff', resources: ['helium3', 'xeno'] },
  barren: { name: 'Barren Rock', sky: ['#120f0c', '#33291d'], ground: '#6b6258', accent: '#d8cbb0', resources: ['titanium', 'ice'] },
  crystal: { name: 'Crystal World', sky: ['#160a26', '#3a1a5e'], ground: '#5b2d8e', accent: '#d8b4fe', resources: ['xeno', 'voidshard'] },
  toxic: { name: 'Toxic World', sky: ['#121a05', '#3a4a12'], ground: '#5a6b1e', accent: '#c6f24e', resources: ['bio', 'titanium'] },
  tundra: { name: 'Tundra World', sky: ['#0c1418', '#24404a'], ground: '#8fb0b8', accent: '#cfeef5', resources: ['ice', 'bio'] },
  ringed: { name: 'Ringed Giant', sky: ['#141021', '#3d2a55'], ground: '#7a5a9a', accent: '#f2d16b', resources: ['helium3', 'voidshard'] },
  volcanic: { name: 'Volcanic World', sky: ['#1c0805', '#4a1408'], ground: '#2e0f08', accent: '#ff7a3c', resources: ['titanium', 'voidshard'] },
};
export const BIOME_KEYS = Object.keys(BIOMES);

const PLANET_NAMES = [
  'Astra', 'Boreas', 'Caelum', 'Durna', 'Eos', 'Fenris', 'Galya', 'Hesper', 'Ivo', 'Juno',
  'Kael', 'Lyra', 'Mira', 'Nyx', 'Orin', 'Pellin', 'Quorra', 'Rhea', 'Sable', 'Tethys',
  'Ursa', 'Vela', 'Wren', 'Xan', 'Yara', 'Zephyr', 'Alder', 'Brume', 'Cinder', 'Dusk',
  'Ember', 'Fable', 'Grove', 'Hollow', 'Iris', 'Jade', 'Kite', 'Lumen', 'Mistral', 'Nadir',
  'Onyx', 'Pyre', 'Quartz', 'Rune', 'Solace', 'Thorne', 'Umbra', 'Vesper',
];

// Hand-placed galaxy: 12 systems on a 2600 x 1800 chart. Aurelia is home.
const SYSTEM_DEFS = [
  { id: 'aurelia', name: 'Aurelia', x: 300, y: 300, color: '#ffd27f', size: 26, station: 'Port Meridian' },
  { id: 'veyra', name: 'Veyra', x: 820, y: 250, color: '#7fe7ff', size: 22, belt: true },
  { id: 'nolani', name: 'Nolani', x: 1300, y: 300, color: '#ff9a7a', size: 20 },
  { id: 'keth', name: 'Keth', x: 1820, y: 280, color: '#c77dff', size: 24, station: 'Relay Keth' },
  { id: 'sorrel', name: 'Sorrel', x: 2220, y: 470, color: '#7dff9a', size: 22, station: 'Outpost Sorrel' },
  { id: 'umbra', name: 'Umbra', x: 360, y: 820, color: '#9aa7ff', size: 20 },
  { id: 'tessara', name: 'Tessara', x: 920, y: 860, color: '#ffd27f', size: 24 },
  { id: 'ilyra', name: 'Ilyra', x: 1420, y: 800, color: '#7fe7ff', size: 22 },
  { id: 'drex', name: 'Drex', x: 1920, y: 760, color: '#ff7a5a', size: 22, belt: true },
  { id: 'halcyon', name: 'Halcyon', x: 2260, y: 980, color: '#ffe9a8', size: 26, station: 'Deep Anchorage' },
  { id: 'zorath', name: 'Zorath', x: 720, y: 1360, color: '#ff7ad9', size: 22, belt: true },
  { id: 'pell', name: 'Pell', x: 1620, y: 1420, color: '#8affd8', size: 24 },
];

export const GALAXY_W = 2600;
export const GALAXY_H = 1800;

/** Build the full galaxy: 12 systems, 4 planets each = 48 named worlds. */
export function buildGalaxy() {
  const rng = mulberry32(20261204);
  const namePool = [...PLANET_NAMES];
  const systems = SYSTEM_DEFS.map((def, si) => {
    const planets = [];
    for (let p = 0; p < 4; p++) {
      const biome = BIOME_KEYS[Math.floor(rng() * BIOME_KEYS.length)];
      const name = namePool.splice(Math.floor(rng() * namePool.length), 1)[0];
      const resPool = [...BIOMES[biome].resources];
      const nRes = Math.min(resPool.length, 2 + (rng() < 0.4 ? 1 : 0));
      const resources = [];
      for (let r = 0; r < nRes; r++) {
        const resId = resPool.splice(Math.floor(rng() * resPool.length), 1)[0];
        resources.push({ res: resId, amount: 20 + Math.floor(rng() * 60) });
      }
      planets.push({
        id: `${def.id}-${p}`,
        name: `${name} ${['I', 'II', 'III', 'IV'][p]}`,
        biome,
        orbitR: 130 + p * 95 + Math.floor(rng() * 30),
        orbitSpeed: (0.05 + rng() * 0.06) * (rng() < 0.5 ? 1 : -1),
        orbitPhase: rng() * Math.PI * 2,
        size: 14 + Math.floor(rng() * 16),
        resources,
      });
    }
    return { ...def, planets, discovered: false };
  });
  // Radiation storms drift across the chart; asteroid belts ring three systems.
  const storms = [
    { x: 1100, y: 600, r: 130, vx: 14, vy: 9 },
    { x: 1900, y: 1200, r: 150, vx: -11, vy: 7 },
  ];
  return { systems, storms, seed: 20261204 };
}

/** Eight contracts: the campaign spine. Progress is checked live in world.js. */
export const CONTRACTS = [
  { id: 'c1', name: 'First Light', text: 'Chart 3 star systems (fly into them).', goal: 3, kind: 'chart', reward: 150 },
  { id: 'c2', name: 'Titanium Run', text: 'Deliver 40 Titanium Ore to any station.', goal: 40, kind: 'deliver', res: 'titanium', reward: 220 },
  { id: 'c3', name: 'Ice Haul', text: 'Deliver 30 Water Ice to any station.', goal: 30, kind: 'deliver', res: 'ice', reward: 140 },
  { id: 'c4', name: 'Crystal Hunt', text: 'Survey 3 planets rich in Xenocrystal.', goal: 3, kind: 'surveyRes', res: 'xeno', reward: 260 },
  { id: 'c5', name: 'Deep Frontier', text: 'Reach the Pell system at the far rim.', goal: 1, kind: 'reach', system: 'pell', reward: 200 },
  { id: 'c6', name: 'Bio Harvest', text: 'Deliver 25 Bio Spores to any station.', goal: 25, kind: 'deliver', res: 'bio', reward: 300 },
  { id: 'c7', name: 'Master Cartographer', text: 'Survey 8 different planets.', goal: 8, kind: 'survey', reward: 350 },
  { id: 'c8', name: 'Void Touch', text: 'Deliver 10 Void Shards to any station.', goal: 10, kind: 'deliver', res: 'voidshard', reward: 500 },
];

/** Ship upgrades: three levels each, bought at any station. */
export const UPGRADES = {
  engine: { name: 'Ion Engine', desc: '+35% thrust per level', costs: [200, 400, 700] },
  tank: { name: 'Fuel Tank', desc: '+50 / +70 / +80 max fuel', costs: [150, 300, 550] },
  scanner: { name: 'Deep Scanner', desc: 'Reveals deposits & longer scan range', costs: [180, 350, 600] },
  cargo: { name: 'Cargo Hold', desc: '40 / 80 / 140 / 220 capacity', costs: [150, 300, 500] },
  hull: { name: 'Hull Plating', desc: '+40 / +50 / +60 max hull', costs: [200, 400, 650] },
};
export const UPGRADE_KEYS = Object.keys(UPGRADES);
export const FUEL_CAPS = [100, 150, 220, 300];
export const CARGO_CAPS = [40, 80, 140, 220];
export const HULL_CAPS = [100, 140, 190, 250];
export const SCAN_RANGES = [260, 420, 650, 900];

/** Find a system or planet by id inside the built galaxy. */
export function findSystem(galaxy, id) { return galaxy.systems.find((s) => s.id === id); }
export function findPlanet(galaxy, id) {
  for (const s of galaxy.systems) {
    const p = s.planets.find((pl) => pl.id === id);
    if (p) return { system: s, planet: p };
  }
  return null;
}

/** Planet position on its orbit at time t (seconds). */
export function planetPos(system, planet, t) {
  const a = planet.orbitPhase + planet.orbitSpeed * t;
  return { x: system.x + Math.cos(a) * planet.orbitR, y: system.y + Math.sin(a) * planet.orbitR };
}
/** Same, in a system's local frame (star at 0,0) for the system view. */
export function planetLocalPos(planet, t) {
  const a = planet.orbitPhase + planet.orbitSpeed * t;
  return { x: Math.cos(a) * planet.orbitR, y: Math.sin(a) * planet.orbitR };
}
