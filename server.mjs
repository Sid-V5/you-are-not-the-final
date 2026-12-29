// The public page: the files in web/, and one small status. It is open to anyone, so of everything
// in /home/show it says only when it last looked, and the diary's plain words.
import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WORD_TYPE } from './lib/box.mjs';
import { createLimits, visitorOf } from './lib/limits.mjs';
import { connectRoast, liveRoast } from './lib/roast-live.mjs';
import { briefly, paths as diskPaths, readDiary, readRecord } from './lib/store.mjs';
import { FEWEST, wordCount } from './web/engine/roast.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVERY = 15 * 60_000; // the automation's quarter of an hour

export const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.docx': WORD_TYPE,
};

export const HEADERS = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; "
    + "media-src 'self'; font-src 'self'; connect-src 'self'; manifest-src 'self'; "
    + "base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'strict-transport-security': 'max-age=31536000',
};

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'content-type': TYPES['.json'], 'content-length': Buffer.byteLength(body), 'cache-control': 'no-store',
  });
  res.end(body);
}

/** A small JSON object from the request, or an HttpError. Nothing at all counts as {}. */
export async function readBody(req, limit = 4096) {
  // Insisting on this type also stops another site's plain form from posting here.
  if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) throw new HttpError(415, 'Send JSON.');
  const tooBig = new HttpError(413, 'That is too long.');
  if (Number(req.headers['content-length']) > limit) throw tooBig;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw tooBig;
    chunks.push(chunk);
  }
  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw new HttpError(400, 'That was not JSON.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'Send an object.');
  return value;
}

/**
 * The list of files that may be served, made once: URL path to file. A request is only ever looked
 * up in it, so no part of what a visitor sends is turned into a file name. Links are left out.
 */
export async function fileList(dir, prefix = '/', list = new Map()) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(entry.name)) continue;
    const file = join(dir, entry.name);
    if (entry.isDirectory()) await fileList(file, `${prefix}${entry.name}/`, list);
    else if (entry.isFile() && TYPES[extname(entry.name)]) {
      list.set(`${prefix}${entry.name}`, { file, type: TYPES[extname(entry.name)] });
    }
  }
  if (list.has(`${prefix}index.html`)) list.set(prefix, list.get(`${prefix}index.html`));
  return list;
}

/** Sends one file, or the part of it asked for (some browsers only play sound that way). */
export async function sendFile(req, res, { file, type }) {
  const size = await stat(file).then((s) => s.size, () => null);
  if (size === null) return sendJson(res, 404, { error: 'Not found.' });
  const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-cache' };
  let start = 0;
  let end = size - 1;
  let status = 200;
  const range = /^bytes=(\d{0,12})-(\d{0,12})$/.exec(req.headers.range ?? '');
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      end = range[2] ? Math.min(Number(range[2]), end) : end;
    } else start = Math.max(0, size - Number(range[2]));
    if (start > end) {
      res.writeHead(416, { 'content-range': `bytes */${size}` });
      return res.end();
    }
    status = 206;
    headers['content-range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['content-length'] = end - start + 1;
  res.writeHead(status, headers);
  if (req.method === 'HEAD' || !size) return res.end();
  createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
}

/** An HTTP server with the headers, timeouts and error handling both pages need. */
export function makeServer(handle) {
  const server = createServer({ connectionsCheckingInterval: 2000 }, async (req, res) => {
    for (const [name, value] of Object.entries(HEADERS)) res.setHeader(name, value);
    try {
      await handle(req, res, (req.url ?? '/').split('?')[0]);
    } catch (error) {
      if (res.headersSent) return res.destroy();
      const known = error instanceof HttpError;
      if (!known) console.error(`A request failed: ${error?.name}`); // never what was sent
      if (!req.complete) res.setHeader('connection', 'close');
      sendJson(res, known ? error.status : 500, { error: known ? error.message : 'Something went wrong.' });
    }
  });
  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  server.keepAliveTimeout = 5_000;
  server.maxConnections = 500;
  return server;
}

/** Only these parts of a diary entry are shown to strangers. All of them are words written by us. */
const inPublic = ({ at, did, number, files, count, times, took, over, note, why, missing }) => ({
  at, did, number, files, count, times, took, over, note, why, missing,
});

/** What anyone may know: when it last looked, and what it did. No names of files or folders. */
export async function status(paths, now = Date.now()) {
  const { looked } = await readRecord(paths);
  return {
    looked,
    next: new Date((Math.floor(now / EVERY) + 1) * EVERY).toISOString(),
    diary: briefly(await readDiary(paths, 2000)).slice(-20).map(inPublic),
  };
}

/** Looks up connectors at most every 30s so a live roast never spams the gateway. */
function remembering(connect, fresh = 30_000) {
  let kit = null;
  let looked = 0;
  return () => {
    if (Date.now() - looked > fresh) {
      looked = Date.now();
      kit = connect();
      kit.catch(() => { looked = 0; });
    }
    return kit;
  };
}

/** Visitor's address, honouring Fly.io's proxy header when present (never spoofable X-Forwarded-For). */
const visitorFrom = (req) => visitorOf(req.headers['fly-client-ip'] || req.socket?.remoteAddress);

const MOST_ROASTING = 3;

/** files comes from fileList, and paths says where /home/show is. `connect` enables live Gemini + Deepgram roasts. */
export function createPublicServer({ files, paths, connect = null, limits = null }) {
  const kit = connect ? remembering(connect) : null;
  const meter = limits ?? (connect ? createLimits({ file: join(paths.home, 'limits.json') }) : null);
  let roasting = 0;

  return makeServer(async (req, res, path) => {
    if (path === '/api/roast' && kit) {
      const visitor = visitorFrom(req);
      if (req.method === 'GET' || req.method === 'HEAD') {
        const { think } = await kit().catch(() => ({}));
        const body = JSON.stringify({ left: think ? meter.left('roast', visitor) : 0 });
        res.writeHead(200, { 'content-type': TYPES['.json'], 'content-length': Buffer.byteLength(body), 'cache-control': 'no-store' });
        return res.end(req.method === 'HEAD' ? undefined : body);
      }
      if (req.method !== 'POST') throw new HttpError(405, 'Not like that.');
      const site = req.headers['sec-fetch-site'];
      if (site && site !== 'same-origin' && site !== 'none') throw new HttpError(403, 'Not from there.');
      const { line } = await readBody(req, 1024);
      const text = typeof line === 'string' ? line.replace(/[\s\p{Cc}]+/gu, ' ').trim() : '';
      if (!text || text.length > 160 || wordCount(text) < FEWEST) throw new HttpError(400, 'Six words at least, up to 160 characters.');
      const { think, voice } = await kit().catch(() => ({}));
      if (!think) throw new HttpError(503, 'Live roasts are offline just now.');
      if (roasting >= MOST_ROASTING) throw new HttpError(503, 'Monty is roasting someone else right now. Try again in a moment.');
      if (!meter.take('roast', visitor)) throw new HttpError(429, 'Monty needs a breather. Try again tomorrow.');
      roasting++;
      try {
        const result = await liveRoast({ text, think, voice });
        if (!result) throw new HttpError(502, 'Monty had nothing printable to say.');
        return sendJson(res, 200, result);
      } catch (error) {
        if (error instanceof HttpError) throw error;
        throw new HttpError(503, 'Live roast timed out.');
      } finally {
        roasting--;
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Not like that.');
    if (path === '/api/status') return sendJson(res, 200, await status(paths));
    const entry = files.get(path);
    if (!entry) throw new HttpError(404, 'Not found.');
    return sendFile(req, res, entry);
  });
}

async function main() {
  const paths = diskPaths();
  const server = createPublicServer({ files: await fileList(join(HERE, 'web')), paths, connect: () => connectRoast() });
  const port = Number(process.env.PORT) || 8080;
  server.listen(port, () => console.log(`The public page is on port ${port}.`));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
