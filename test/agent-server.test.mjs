// The two pages: the public one that says almost nothing, and the private one that only you press.
import assert from 'node:assert/strict';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDeskServer } from '../desk.mjs';
import { addToDiary, readSettings, withLock } from '../lib/store.mjs';
import { createPublicServer, fileList } from '../server.mjs';
import { engine, home, LOST, notice } from './agent-fakes.mjs';

async function listen(t, server) {
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${server.address().port}`;
}

/** A small web folder, with things in it that must never be served. */
async function web(h) {
  const dir = join(h.root, 'web');
  await mkdir(join(dir, 'recorded'), { recursive: true });
  await writeFile(join(dir, 'index.html'), '<!doctype html><title>stage</title>');
  await writeFile(join(dir, 'recorded', 'episode.json'), '{"number":1}');
  await writeFile(join(dir, '.secret'), 'hidden');
  await writeFile(join(dir, 'notes.bak'), 'hidden');
  await symlink(h.paths.settings, join(dir, 'link.json')).catch(() => {}); // there already
  return fileList(dir);
}

/** A request with the path sent exactly as written: fetch would tidy it first. */
const raw = (url, path, method = 'GET', headers = {}) => new Promise((done, fail) => {
  const { hostname, port } = new URL(url);
  httpRequest({ hostname, port, path, method, headers }, (res) => {
    let body = '';
    res.on('data', (chunk) => { body += chunk; });
    res.on('end', () => done({ status: res.statusCode, body, headers: res.headers }));
  }).on('error', fail).end();
});

const PRIVATE = ['flowerpot', 'Fete', 'Nadia', 'settings.json', 'episodes', 'THE ACTUAL'];

test('the public page serves its files and one small status, and nothing private', async (t) => {
  const h = await home(t, await notice());
  await h.look();
  await h.putBack(1, (await h.episode(1)).family.lost.map(({ key }) => key));
  await addToDiary(h.paths, { did: 'looked', secret: LOST });
  const url = await listen(t, createPublicServer({ files: await web(h), paths: h.paths }));

  const status = await (await fetch(`${url}/api/status`)).json();
  assert.deepEqual(Object.keys(status), ['looked', 'next', 'diary']);
  assert.ok(Date.parse(status.next) > Date.now() && new Date(status.next).getUTCMinutes() % 15 === 0);
  assert.ok(status.diary.length >= 4);
  for (const word of PRIVATE) assert.ok(!JSON.stringify(status).includes(word), word);

  const page = await fetch(url);
  assert.equal(await page.text(), '<!doctype html><title>stage</title>');
  assert.match(page.headers.get('content-security-policy'), /default-src 'none'; script-src 'self';/);
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await fetch(`${url}/recorded/episode.json`)).status, 200);

  for (const path of [
    '/.secret', '/notes.bak', '/link.json', '/../home/show/settings.json', '/..%2fhome%2fshow%2fsettings.json',
    '/home/show/settings.json', '/episodes/1/episode.json', '/api/episodes/1/episode.json', '/api/desk', '/%00', '//etc/passwd',
  ]) assert.equal((await raw(url, path)).status, 404, path);
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) assert.equal((await raw(url, '/api/status', method)).status, 405);
});

test('a public page with no folder yet says so quietly', async (t) => {
  const h = await home(t);
  await writeFile(h.paths.settings, 'not json');
  const url = await listen(t, createPublicServer({ files: new Map(), paths: h.paths }));
  const status = await (await fetch(`${url}/api/status`)).json();
  assert.deepEqual([status.looked, status.diary], [null, []]);
});

async function desk(t, h, more = {}) {
  const server = createDeskServer({ files: await web(h), paths: h.paths, engine, connect: async () => h.kit, ...more });
  const url = await listen(t, server);
  const get = (path) => fetch(url + path);
  const post = (path, body = {}, headers = {}) => fetch(url + path, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const json = async (reply) => [reply.status, await reply.json()];
  return { url, get, post, json };
}

test('the desk: choose a folder, look, read the episode, put back, overrule', async (t) => {
  const h = await home(t, await notice());
  const d = await desk(t, h);
  assert.deepEqual(await (await d.get('/api/folders')).json(), { folders: [{ id: h.folder, name: 'Fete' }] });
  assert.deepEqual(await (await d.get(`/api/folders?in=${h.folder}`)).json(), { folders: [] });
  assert.deepEqual(await d.json(await d.post('/api/folder', { id: h.folder, name: 'The Fete' })), [200, { folder: 'The Fete' }]);
  assert.equal((await readSettings(h.paths)).name, 'The Fete');

  assert.deepEqual(await d.json(await d.post('/api/look')), [200, { news: [1] }]);
  assert.deepEqual(await d.json(await fetch(`${d.url}/api/look`, { method: 'POST', headers: { 'content-type': 'application/json' } })), [200, { news: [] }]);

  let state = await (await d.get('/api/desk')).json();
  assert.equal(state.box, 'connected');
  assert.equal(state.folder, 'The Fete');
  assert.deepEqual(state.episodes.map(({ made, ...one }) => one), [
    { number: 1, family: 3, final: 'Fete v2.docx', lost: 1, answered: 0, newer: null },
  ]);
  assert.equal(state.diary.at(-1).did, 'looked');

  const show = await (await d.get('/api/episodes/1/episode.json')).json();
  assert.deepEqual([show.answers, show.newer], [{}, null]);
  const [cue, voice] = Object.entries(show.voices)[0];
  assert.ok(cue);
  const sound = await d.get(`/api/episodes/1/${voice.file}`);
  assert.equal(sound.headers.get('content-type'), 'audio/mpeg');
  assert.ok((await sound.arrayBuffer()).byteLength > 400);
  const part = await fetch(`${d.url}/api/episodes/1/${voice.file}`, { headers: { range: 'bytes=0-9' } });
  assert.equal(part.status, 206);

  const key = show.family.lost[0].key;
  assert.deepEqual(await d.json(await d.post('/api/episodes/1/put-back', { in: [key], out: [] })), [200, { name: 'THE ACTUAL FINAL.docx' }]);
  assert.deepEqual((await (await d.get('/api/episodes/1/episode.json')).json()).answers, { [key]: 'in' });
  state = await (await d.get('/api/desk')).json();
  assert.equal(state.episodes[0].answered, 1);

  assert.deepEqual(await d.json(await d.post('/api/episodes/1/overrule', { id: show.family.copies[0].id })), [200, { number: 2 }]);

  // Now the first show is only for watching: it doesn't ask you anything, and the desk doesn't say it's waiting for you.
  assert.equal((await (await d.get('/api/episodes/1/episode.json')).json()).newer, 2);
  state = await (await d.get('/api/desk')).json();
  assert.deepEqual(state.episodes.map(({ number, newer }) => [number, newer]), [[2, null], [1, 2]]);
  for (const [what, body] of [['put-back', { in: [key], out: [] }], ['overrule', { id: show.family.copies[1].id }]]) {
    const [status, { error }] = await d.json(await d.post(`/api/episodes/1/${what}`, body));
    assert.deepEqual([status, /newer show/.test(error)], [409, true], what);
  }
});

test('the desk refuses other sites, odd requests and things that are not there', async (t) => {
  const h = await home(t, await notice());
  await h.look();
  const d = await desk(t, h);
  const paths = ['/api/look', '/api/folder', '/api/episodes/1/put-back', '/api/episodes/1/overrule'];
  for (const path of paths) {
    for (const site of ['cross-site', 'same-site']) {
      assert.equal((await d.post(path, {}, { 'sec-fetch-site': site })).status, 403, `${path} from ${site}`);
    }
    // A plain form on another page can't send this type.
    assert.equal((await d.post(path, {}, { 'content-type': 'text/plain' })).status, 415, path);
    assert.equal((await d.post(path, '{broken')).status, 400, path);
    assert.equal((await d.post(path, '[1]')).status, 400, path);
    assert.equal((await d.post(path, JSON.stringify({ a: 'x'.repeat(40000) }))).status, 413, path);
  }
  for (const body of [{}, { id: '../..', name: 'x' }, { id: 7, name: 'x' }, { id: '0', name: 'x' }, { id: '5', name: '' }, { id: '5', name: 'x'.repeat(300) }]) {
    assert.equal((await d.post('/api/folder', body)).status, 400);
  }
  for (const body of [{ in: 'all' }, { in: [1] }, { out: {} }]) assert.equal((await d.post('/api/episodes/1/put-back', body)).status, 400);
  assert.equal((await d.post('/api/episodes/1/overrule', {})).status, 400);
  assert.deepEqual(await d.json(await d.post('/api/episodes/1/put-back', { in: ['nope'] })), [409, { error: 'Those paragraphs are not in that show.' }]);
  assert.equal((await d.post('/api/episodes/1/overrule', { id: 'nope' })).status, 409);
  assert.equal((await d.post('/api/episodes/9/put-back', {})).status, 404);
  assert.equal((await d.post('/api/nothing')).status, 404);
  assert.equal((await d.post('/api/episodes/1/episode.json')).status, 400);
  assert.equal((await d.get('/api/episodes/1/put-back')).status, 405);
  assert.equal((await d.get('/api/folders?in=../x')).status, 400);
  assert.equal((await d.get('/api/folders?in=424242')).status, 502);
  for (const path of [
    '/api/episodes/9/episode.json', '/api/episodes/0/episode.json', '/api/episodes/1/voices/99.mp3', '/api/episodes/1/voices/..%2fepisode.json',
    '/api/episodes/1/../1/episode.json', '/settings.json', '/api/episodes/..%2f..%2fsettings.json',
  ]) assert.equal((await raw(d.url, path)).status, 404, path);
  assert.equal((await raw(d.url, '/api/look', 'DELETE')).status, 405);
  // Following a link to the desk from somewhere else is fine: it only shows.
  assert.equal((await raw(d.url, '/', 'GET', { 'sec-fetch-site': 'cross-site' })).status, 200);
  assert.equal((await d.post('/api/look', {}, { 'sec-fetch-site': 'same-origin' })).status, 200);
});

test('the desk says when it cannot, and counts what appeared while it waited', async (t) => {
  const h = await home(t, await notice());
  const off = await desk(t, h, { connect: async () => ({ state: 'none', box: null, think: null, voice: null }) });
  assert.deepEqual(await off.json(await off.post('/api/look')), [502, { error: 'Box is not connected.' }]);
  assert.equal((await off.get('/api/folders')).status, 409);
  assert.equal((await (await off.get('/api/desk')).json()).box, 'none');

  const impatient = await desk(t, h, { wait: 0 });
  await withLock(h.paths, async () => {
    assert.equal((await impatient.post('/api/look')).status, 409);
  });

  // The automation is looking already: the button waits, and still hears the news.
  const patient = await desk(t, h);
  h.pretend.trouble = async ({ path }) => {
    if (path.startsWith('/dl/')) await new Promise((done) => setTimeout(done, 100));
  };
  const automation = h.look();
  await new Promise((done) => setTimeout(done, 50));
  assert.deepEqual(await (await patient.post('/api/look')).json(), { news: [1] });
  assert.deepEqual((await automation).news, [1]);
});
