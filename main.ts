// main.ts — hand-in program for "When the Mountain Calls: The ASCII Roguelike".
//
// What it does, in order:
//   1. Copies the sibling game/ tree into the output directory.
//   2. Copies the sibling screenshots/ tree into <out>/screenshots when one sits
//      beside this file.
//   3. Asks make.fun's vendored library to write the dossier from those two
//      directories, and saves it as <out>/dossier.json.
//
// The output directory comes from MAKEFUN_OUTPUT_DIR, falling back to /output.
// Node 22, standard library only; the only outside code is the vendored
// makefun-game.ts library, imported below.

import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

// ------------------------------------------------------------------ setup

/** The directory this file lives in, resolved from its own URL. */
const HERE = dirname(fileURLToPath(import.meta.url));

/** Where the hand-in goes: the environment's choice, else the platform default. */
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** The bounty gate's caps, as the competition's gate.json states them. */
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: Math.min(4, DOSSIER_MAX_IMAGES), max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: GAME_PATH_MAX_BYTES,
};

// ------------------------------------------------------------------ refusal report

/** A screenshot file name the gate accepts: 1-128 chars, never starting with . or -. */
const SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** The first bytes of a PNG file. */
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
/** The first bytes of a JPEG file. */
const JPEG_HEAD = [0xff, 0xd8, 0xff] as const;

/** Whether `bytes` opens with every byte of `head`. */
function startsWithHead(bytes: Uint8Array, head: readonly number[]): boolean {
  if (bytes.length < head.length) return false;
  return head.every((b, i) => bytes[i] === b);
}

/**
 * Every refusal the entry would hit, found by walking the copied game/ and
 * screenshots/ trees ourselves. buildDossier stops at the first problem it
 * meets; this walk lists them all, each naming the path and the cap it breaks,
 * so a fix can address everything in one pass.
 */
function collectRefusals(outDir: string): string[] {
  const problems: string[] = [];
  const gameDir = join(outDir, 'game');
  const shotsDir = join(outDir, 'screenshots');

  // ---- game/ tree -------------------------------------------------------
  let gameRoot;
  try {
    gameRoot = lstatSync(gameDir);
  } catch {
    problems.push('game/: no such directory (the entry needs a game/ directory)');
  }
  if (gameRoot !== undefined && !gameRoot.isDirectory()) {
    problems.push('game/: not a directory (the entry needs a game/ directory)');
  } else if (gameRoot !== undefined) {
    let entries = 0;
    let bytesTotal = 0;
    const pending: string[] = [''];
    let indexSeen = false;
    while (pending.length > 0) {
      const rel = pending.pop()!;
      const dirPath = rel === '' ? gameDir : join(gameDir, rel);
      let names: string[];
      try {
        names = readdirSync(dirPath);
      } catch (err) {
        problems.push(`game/${rel === '' ? '' : `${rel}/`}: cannot be read (${(err as Error).message})`);
        continue;
      }
      for (const name of names) {
        const relPath = rel === '' ? name : `${rel}/${name}`;
        if (Buffer.byteLength(relPath, 'utf8') > GAME_PATH_MAX_BYTES) {
          problems.push(
            `game/${relPath}: path of ${Buffer.byteLength(relPath, 'utf8')} bytes, over the ${GAME_PATH_MAX_BYTES} allowed (game_path_max_bytes)`,
          );
        }
        let st;
        try {
          st = lstatSync(join(gameDir, relPath));
        } catch {
          problems.push(`game/${relPath}: cannot be read`);
          continue;
        }
        entries++;
        if (entries === CAPS.game_max_files! + 1) {
          // Report the over-cap refusal once, not once per extra entry.
          problems.push(`game/: holds more than the ${CAPS.game_max_files} files and directories allowed (game_max_files)`);
        }
        if (st.isDirectory()) {
          pending.push(relPath);
        } else if (st.isFile()) {
          const wasOver = bytesTotal > CAPS.game_max_bytes!;
          bytesTotal += st.size;
          if (!wasOver && bytesTotal > CAPS.game_max_bytes!) {
            // Report the over-cap refusal once, not once per extra file.
            problems.push(`game/: its files come to more than the ${CAPS.game_max_bytes} bytes allowed (game_max_bytes)`);
          }
          if (relPath === 'index.html') indexSeen = true;
        } else {
          problems.push(`game/${relPath}: a symbolic link or special file (game/ holds plain files and directories only)`);
        }
      }
    }
    if (!indexSeen) {
      problems.push('game/index.html: no such file (a game needs its index.html at the root)');
    } else {
      const indexPath = join(gameDir, 'index.html');
      let indexStat;
      try {
        indexStat = statSync(indexPath);
      } catch {
        indexStat = undefined;
      }
      if (indexStat !== undefined && !indexStat.isFile()) {
        problems.push('game/index.html: not a regular file');
      } else if (indexStat !== undefined && indexStat.size > INDEX_HTML_MAX_BYTES) {
        problems.push(`game/index.html: ${indexStat.size} bytes, over the ${INDEX_HTML_MAX_BYTES} a page may be`);
      }
    }
  }

  // ---- screenshots/ tree -------------------------------------------------
  let shotsRoot;
  try {
    shotsRoot = lstatSync(shotsDir);
  } catch {
    problems.push('screenshots/: no such directory (the entry needs screenshots)');
  }
  if (shotsRoot !== undefined && !shotsRoot.isDirectory()) {
    problems.push('screenshots/: not a directory');
  } else if (shotsRoot !== undefined) {
    let names: string[];
    try {
      names = readdirSync(shotsDir).filter((n) => !n.startsWith('.'));
    } catch (err) {
      problems.push(`screenshots/: cannot be read (${(err as Error).message})`);
      names = [];
    }
    if (names.length === 0) {
      problems.push('screenshots/: holds no image (the entry needs 1 to 4 screenshots)');
    }
    if (names.length > CAPS.screenshots!.max) {
      problems.push(`screenshots/: holds ${names.length} images, over the ${CAPS.screenshots!.max} allowed (screenshots.max)`);
    }
    for (const name of names) {
      const shotPath = join(shotsDir, name);
      if (!SHOT_NAME.test(name)) {
        problems.push(`screenshots/${name}: name does not match the screenshot name rule (screenshots)`);
      }
      let st;
      try {
        st = lstatSync(shotPath);
      } catch {
        problems.push(`screenshots/${name}: cannot be read`);
        continue;
      }
      if (!st.isFile()) {
        problems.push(`screenshots/${name}: not a plain file (screenshots hold plain image files only)`);
        continue;
      }
      if (st.size > CAPS.screenshots!.max_bytes) {
        problems.push(`screenshots/${name}: ${st.size} bytes, over the ${CAPS.screenshots!.max_bytes} allowed (screenshots.max_bytes)`);
      }
      let head: Uint8Array;
      try {
        head = new Uint8Array(readFileSync(shotPath).subarray(0, 8));
      } catch {
        problems.push(`screenshots/${name}: cannot be read`);
        continue;
      }
      if (!startsWithHead(head, PNG_HEAD) && !startsWithHead(head, JPEG_HEAD)) {
        problems.push(`screenshots/${name}: neither a PNG nor a JPEG by its first bytes (screenshots)`);
      }
    }
  }

  return problems;
}

// ------------------------------------------------------------------ hand-in

/** Copy the game and its screenshots into the output directory. */
function stageOutput(): void {
  mkdirSync(OUT_DIR, { recursive: true });
  cpSync(join(HERE, 'game'), join(OUT_DIR, 'game'), { recursive: true });
  mkdirSync(join(OUT_DIR, 'screenshots'), { recursive: true });
  const shots = join(HERE, 'screenshots');
  if (existsSync(shots)) {
    cpSync(shots, join(OUT_DIR, 'screenshots'), { recursive: true });
  }
}

/** Run the hand-in: stage the files, then write the dossier. */
function main(): void {
  stageOutput();

  let dossier: Uint8Array;
  try {
    dossier = buildDossier(OUT_DIR, CAPS);
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    const refusals = collectRefusals(OUT_DIR);
    console.error('dossier refused: the entry would not pass the gate.');
    if (refusals.length === 0) {
      console.error(` - ${err.message}${err.limit === null ? '' : ` (${err.limit})`}`);
    } else {
      for (const refusal of refusals) console.error(` - ${refusal}`);
    }
    process.exitCode = 1;
    return;
  }

  if (dossier.length > DOSSIER_MAX_BYTES) {
    console.error('dossier refused: the entry would not pass the gate.');
    console.error(` - dossier.json: ${dossier.length} bytes, over the ${DOSSIER_MAX_BYTES} a dossier may hold`);
    process.exitCode = 1;
    return;
  }

  writeFileSync(join(OUT_DIR, 'dossier.json'), dossier);
}

main();
