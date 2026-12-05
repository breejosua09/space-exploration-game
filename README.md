# Stellar Cartographer — 12 star systems, 48 planets, 6 resources, scanner+trade+upgrade: chart the unvisited frontier

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/breejosua09/space-exploration-game/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/breejosua09/space-exploration-game/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

An original space exploration game for the [make.fun bounty](https://make.fun/bounty/best-space-exploration-game-20261204-1200). Referral: `dt03mapj`.

## The game

Fly the surveyor **Lumen** across a hand-placed galaxy of **12 star systems** and **48 named planets** in 12 biomes (lava, ocean, crystal, gas giant, ringed giant, jungle, ice, desert, toxic, tundra, volcanic, barren). Chart unvisited systems, scan planets, land on their surfaces, harvest **6 resources** (Helium-3, Titanium Ore, Xenocrystal, Water Ice, Bio Spores, Void Shards), sell them at 4 stations, buy 5 upgrade lines (engine, tank, scanner, cargo, hull) and complete **8 contracts** in Campaign mode — or just fly free in Free Explore.

Every run is a route decision: thrust burns fuel, asteroid belts and drifting radiation storms eat your hull, and the farther systems pay better. The discovery log records every chart, scan, harvest and contract; progress autosaves to the browser.

## How to play

| Key / mouse | Action |
| --- | --- |
| W / ↑ | Thrust (burns fuel) |
| A D / ← → | Steer |
| S / ↓ | Brake |
| F | Scan nearest planet (range grows with Deep Scanner) |
| E | Land on a nearby planet / dock at a nearby station |
| Click | Target a star or planet · harvest a deposit · use station buttons |
| R | Rescue beacon when fuel is empty |
| H | How to play · M mute · Esc back / close |

## Run it

Static files only — no build step, no network, no external assets. All sound is synthesised live with WebAudio.

```sh
node serve.ts
# open http://localhost:8080
```

## Layout

- `game/index.html` — the page (canvas 1280×720)
- `game/src/data.js` — the galaxy: 12 systems, 48 planets, resources, contracts, upgrades
- `game/src/state.js` — saveable game state + discovery log
- `game/src/world.js` — simulation: flight, hazards, scanning, harvesting, trade
- `game/src/render.js` — all canvas drawing + clickable regions
- `game/src/audio.js` — WebAudio synth SFX (no audio files)
- `game/src/shots.js` — deterministic screenshot scenes (`?shot=cover|flight|planet|missions`)
- `game/src/main.js` — bootstrap, input and game loop
- `main.ts` — the entry program: copies `game/` + `screenshots/` to `/output` and writes `dossier.json`
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

## Entry

Built for the make.fun competition **best-space-exploration-game-20261204-1200** ($175, 50 paid places). Screenshots under `screenshots/` are real renders of this game's own code, taken headless at 1280×720.
