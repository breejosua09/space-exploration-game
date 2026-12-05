// Stellar Cartographer — the entry program (Node 22, standard library only).
//
// The game is plain static files under game/ (game/index.html and its ES modules,
// no library, no network request) plus 4 screenshots under screenshots/. This program
// hands them in: it empties /output entry by entry (never removing /output itself),
// copies game/ and screenshots/ in, makes every copied file writable again so the
// next run can overwrite it, and writes /output/dossier.json with buildDossier from
// the kit's vendored library. Outside the grader, MAKEFUN_OUTPUT_DIR stands in for
// /output:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Serve the game locally with `node serve.ts`, then open http://localhost:8080.

import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Remove every entry inside `dir`, one by one, leaving the directory itself. */
function emptyDir(dir: string): void {
  mkdirSync(dir, { recursive: true });
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

/** Walk a copied tree and make every file and directory writable (0600/0700 bits on). */
function makeWritable(root: string): void {
  const stack = [root];
  while (stack.length > 0) {
    const path = stack.pop()!;
    const st = lstatSync(path);
    if (st.isDirectory()) {
      chmodSync(path, st.mode | 0o200);
      for (const entry of readdirSync(path)) stack.push(join(path, entry));
    } else if (st.isFile()) {
      chmodSync(path, st.mode | 0o200);
    }
  }
}

/** The caps the scorer enforces on this entry (see the competition's gate). */
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

emptyDir(out);
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
makeWritable(join(out, 'game'));
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  makeWritable(join(out, 'screenshots'));
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  console.error(checkEntry(out));
  process.exitCode = 1;
}

/**
 * A short self-check of the handed-in tree, printed only when buildDossier refuses:
 * counts the files and bytes under game/, checks the screenshots' names, kinds and
 * sizes, and reports anything over a cap. It reads directory listings and file sizes
 * only, and never decides validity by itself — buildDossier's refusal above does.
 */
function checkEntry(dir: string): string {
  const lines: string[] = [];
  const gameDir = join(dir, 'game');
  let files = 0;
  let bytes = 0;
  const walk = (path: string): void => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const full = join(path, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        files++;
        bytes += statSync(full).size;
      } else {
        lines.push(`  game/${full.slice(gameDir.length + 1)} is not a plain file`);
      }
    }
  };
  try {
    walk(gameDir);
  } catch {
    lines.push('  game/ cannot be read');
  }
  lines.push(`  game/: ${files} files, ${bytes.toLocaleString('en-US')} bytes (max 993 files, 48 MiB)`);
  const shotsDir = join(dir, 'screenshots');
  try {
    for (const name of readdirSync(shotsDir).sort()) {
      if (name.startsWith('.')) continue;
      const size = statSync(join(shotsDir, name)).size;
      const ok = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name) && size <= 262144;
      lines.push(`  screenshots/${name}: ${size.toLocaleString('en-US')} bytes${ok ? '' : ' — OVER A CAP OR BAD NAME'}`);
    }
  } catch {
    lines.push('  screenshots/ cannot be read');
  }
  return ['main.ts: entry check:', ...lines].join('\n');
}
