// The public page: the files in web/, and one small status. It is open to anyone, so of everything
// in /home/show it says only the folder's name, how many copies, when, and the diary's plain words.
import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { paths as diskPaths, readDiary, readRecord, readSettings } from './lib/store.mjs';
import { WORD_TYPE } from './lib/box.mjs';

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
const inPublic = ({ at, did, number, files, count, note, why, missing }) => ({
  at, did, number, files, count, note, why, missing,
});

/** What anyone may know about the folder: no file names and nothing from inside a file. */
export async function status(paths, now = Date.now()) {
  const { name } = await readSettings(paths);
  const { looked, files } = await readRecord(paths);
  return {
    folder: name || null,
    copies: Object.values(files).filter((file) => /\.docx$/i.test(file.name)).length,
    looked,
    next: new Date((Math.floor(now / EVERY) + 1) * EVERY).toISOString(),
    diary: (await readDiary(paths, 20)).map(inPublic),
  };
}

/** files comes from fileList, and paths says where /home/show is. */
export function createPublicServer({ files, paths }) {
  return makeServer(async (req, res, path) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Not like that.');
    if (path === '/api/status') return sendJson(res, 200, await status(paths));
    const entry = files.get(path);
    if (!entry) throw new HttpError(404, 'Not found.');
    return sendFile(req, res, entry);
  });
}

async function main() {
  const server = createPublicServer({ files: await fileList(join(HERE, 'web')), paths: diskPaths() });
  const port = Number(process.env.PORT) || 8080;
  server.listen(port, () => console.log(`The public page is on port ${port}.`));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
