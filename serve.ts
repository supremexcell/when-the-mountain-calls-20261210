// serve.ts — tiny static dev server for the game.
//
// Serves the sibling game/ directory over HTTP on localhost so the game can be
// played in a desktop browser while it is being built. Nothing is listed and
// nothing outside game/ is reachable.
//
//   node serve.ts            serves on port 8080
//   node serve.ts --port 9000
//   node serve.ts --port=9000
//
// Node 22, standard library only.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { statSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The directory this file lives in, resolved from its own URL. */
const HERE = dirname(fileURLToPath(import.meta.url));

/** The game tree being served. */
const GAME_DIR = join(HERE, 'game');

/** Fallback port when no --port flag is given. */
const DEFAULT_PORT = 8080;

/** Content type by file extension; anything else is served as bytes. */
const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
};

/**
 * The port to listen on: --port N or --port=N on the command line, else the
 * default. A flag value that is not a whole port number falls back to the
 * default rather than failing the server.
 */
function portFromArgs(argv: string[]): number {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--port' && i + 1 < argv.length) {
      const n = Number(argv[i + 1]);
      if (Number.isInteger(n) && n > 0 && n < 65536) return n;
      return DEFAULT_PORT;
    }
    if (arg.startsWith('--port=')) {
      const n = Number(arg.slice('--port='.length));
      if (Number.isInteger(n) && n > 0 && n < 65536) return n;
      return DEFAULT_PORT;
    }
  }
  return DEFAULT_PORT;
}

/**
 * The file inside game/ a request path names, or null when the path names
 * nothing servable: a request for / serves index.html, a path that climbs out
 * of game/ is refused, and a directory is never served (no listing).
 */
function fileForPath(requestPath: string): string | null {
  const rel = requestPath === '/' ? '/index.html' : requestPath;
  let decoded: string;
  try {
    decoded = decodeURIComponent(rel);
  } catch {
    // A malformed % escape names no file; answer 404, not a server error.
    return null;
  }
  const target = resolve(join(GAME_DIR, decoded));
  if (target !== GAME_DIR && !target.startsWith(GAME_DIR + sep)) return null;
  let st;
  try {
    st = statSync(target);
  } catch {
    return null;
  }
  return st.isFile() ? target : null;
}

const PORT = portFromArgs(process.argv.slice(2));

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const file = fileForPath(url.pathname);
    if (file === null) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('404 not found\n');
      return;
    }
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch (err) {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(`500 server error: ${(err as Error).message}\n`);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Serving game/ at http://localhost:${PORT}/`);
});
