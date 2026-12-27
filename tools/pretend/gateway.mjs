// The pretend gateway: the list of connectors, and what answers behind each. Every reply carries
// x-pretend, so nothing made against it can ever pass for real.
//
// Set GEMINI_BASE and GEMINI_API_KEY, or DEEPGRAM_BASE and DEEPGRAM_API_KEY, to have the real
// service behind that connector. Everything else stays pretend, and so does the word on the show.
import { createServer } from 'node:http';
import { createPretendBox } from './box.mjs';
import { reply as scripted } from './model.mjs';

const CONNECTORS = [
  { id: 'conn_box', provider: 'box', name: 'Box' },
  { id: 'conn_gemini', provider: 'gemini', name: 'Google Gemini' },
  { id: 'conn_deepgram', provider: 'deepgram', name: 'Deepgram' },
];

const json = (status, value) => ({ status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) });

/** Passes a request on to a real service, with its key. */
async function forward(base, path, body, key) {
  const reply = await fetch(base.replace(/\/+$/, '') + path, {
    method: 'POST', body, headers: { 'content-type': 'application/json', ...key },
  });
  return {
    status: reply.status,
    headers: { 'content-type': reply.headers.get('content-type') ?? 'application/octet-stream' },
    body: Buffer.from(await reply.arrayBuffer()),
  };
}

/** The scripted picker, or the real one when the environment gives its address and key. */
function gemini({ path, body }) {
  const { GEMINI_BASE: base, GEMINI_API_KEY: key } = process.env;
  if (base && key) return forward(base, path, body, { 'x-goog-api-key': key });
  return json(200, scripted(JSON.parse(body)));
}

/** Silence, as long as the words would take to say. */
function silence(text) {
  const frame = Buffer.alloc(417); // MPEG-1 layer III, 128 kbit/s, 44.1 kHz: 26 ms
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  const frames = Math.ceil((text.split(/\s+/).length / 2.5) * (44100 / 1152));
  return Buffer.concat(Array(frames).fill(frame));
}

function deepgram({ path, body }) {
  const { DEEPGRAM_BASE: base, DEEPGRAM_API_KEY: key } = process.env;
  if (base && key) return forward(base, path, body, { authorization: `Token ${key}` });
  return { status: 200, headers: { 'content-type': 'audio/mpeg' }, body: silence(JSON.parse(body).text) };
}

/**
 * Starts it on 127.0.0.1. Gives { url, box, seen, connected, trouble, stop }.
 *   seen       every request that arrived, for tests to look at
 *   connected  which connectors are on; take a name out to switch one off
 *   trouble    for tests: (request) => a status to answer with, 'cut' to drop the line half way
 *              through the answer, or nothing to carry on as usual
 */
export async function startPretend({ port = 0, box = createPretendBox() } = {}) {
  const connected = new Set(CONNECTORS.map(({ provider }) => provider));
  const pretend = { box, seen: [], connected, trouble: () => undefined };
  const behind = { box: (request) => box.answer(request), gemini, deepgram };

  function list() {
    const of = (on) => CONNECTORS.filter(({ provider }) => connected.has(provider) === on);
    return {
      connections: of(true).map((one) => ({ ...one, gateway_base_url: `${pretend.url}/${one.provider}/${one.id}` })),
      restricted: [],
      available: of(false),
    };
  }

  async function answer(request) {
    if (request.path === '/v1/gateway/list') return json(200, list());
    const [, ticket] = /^\/dl\/(\w+)$/.exec(request.path) ?? [];
    if (ticket) return box.download(ticket, request.headers);
    const [, provider, rest] = /^\/v1\/gateway\/(\w+)\/\w+(\/.*)$/.exec(request.path) ?? [];
    if (!connected.has(provider)) return json(404, { code: 'not_found' });
    return behind[provider]({ ...request, path: rest });
  }

  async function handle(req, res) {
    res.setHeader('x-pretend', 'yes');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const request = {
      method: req.method, path: req.url, headers: req.headers, body: Buffer.concat(chunks),
      origin: new URL(pretend.url).origin,
    };
    pretend.seen.push(request);
    const trouble = await pretend.trouble(request);
    if (typeof trouble === 'number') {
      res.writeHead(trouble, { 'content-type': 'application/json', 'retry-after': '0' });
      return res.end('{"code":"trouble"}');
    }
    const { status, headers, body } = await answer(request);
    res.writeHead(status, { ...headers, 'content-length': Buffer.byteLength(body) });
    if (trouble === 'cut') return res.write(body.slice(0, body.length >> 1), () => res.destroy());
    res.end(body);
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((error) => {
      console.error(`The pretend gateway tripped: ${error.message}`);
      if (res.headersSent) return res.destroy();
      res.writeHead(500);
      res.end();
    });
  });
  await new Promise((done, fail) => server.once('error', fail).listen(port, '127.0.0.1', done));
  pretend.url = `http://127.0.0.1:${server.address().port}/v1/gateway`;
  pretend.stop = () => new Promise((done) => {
    server.closeAllConnections();
    server.close(done);
  });
  return pretend;
}
