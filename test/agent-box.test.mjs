// The Box folder and the gateway's list, asked the way the real ones are.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createBox, WORD_TYPE } from '../lib/box.mjs';
import { find, readList } from '../lib/connectors.mjs';
import { createVoice } from '../lib/voice.mjs';
import { createPretendBox } from '../tools/pretend/box.mjs';
import { startPretend } from '../tools/pretend/gateway.mjs';

async function pretendBox(t, headers) {
  const pretend = await startPretend();
  t.after(() => pretend.stop());
  const { base } = await find('box', { gateway: pretend.url });
  return { pretend, box: createBox({ base, headers, backoff: 1 }), folder: pretend.box.addFolder('F') };
}

test('a download is followed to its other address with nothing of ours', async (t) => {
  const { pretend, box, folder } = await pretendBox(t, { authorization: 'Bearer not-for-strangers', 'x-ours': 'yes' });
  const bytes = Buffer.from([0, 1, 2, 255, 254, 80, 75]);
  const id = pretend.box.put(folder, 'a.docx', bytes);
  assert.deepEqual(await box.read(id), bytes);
  const away = pretend.seen.find(({ path }) => path.startsWith('/dl/'));
  assert.equal(away.headers.authorization, undefined);
  assert.equal(away.headers['x-ours'], undefined);
  assert.equal(away.headers.cookie, undefined);
  assert.equal(box.pretend, true);
});

test('list asks for the dates and sha1, page by page', async (t) => {
  const { pretend, box, folder } = await pretendBox(t);
  for (let i = 0; i < 1100; i++) pretend.box.put(folder, `${i}.docx`, Buffer.from(`${i}`), '2026-05-01T00:00:00Z');
  const all = await box.list(folder);
  assert.equal(all.length, 1100);
  for (const field of ['id', 'name', 'sha1', 'size', 'modified_at', 'content_modified_at']) assert.ok(field in all[0], field);
  assert.match(pretend.seen.at(-1).path, /fields=name,size,sha1,etag,file_version,modified_at,content_modified_at&limit=1000&offset=1000/);
});

test('a new file and a new version carry the Word type, and a clash is a 409', async (t) => {
  const { pretend, box, folder } = await pretendBox(t);
  const made = await box.create(folder, 'x.docx', Buffer.from('one'));
  assert.match(pretend.seen.at(-1).body.toString(), new RegExp(`Content-Type: ${WORD_TYPE}`));
  await assert.rejects(box.create(folder, 'X.docx', Buffer.from('two')), (error) => error.status === 409);
  const before = await box.info(made.id);
  await box.replace(made.id, 'x.docx', Buffer.from('two'), before.etag);
  assert.equal((await box.info(made.id)).size, 3);
  await assert.rejects(box.replace(made.id, 'x.docx', Buffer.from('three'), before.etag), (error) => error.status === 412);
});

test('202 and 429 are waited out; what stays broken is thrown with its number', async (t) => {
  const { pretend, box, folder } = await pretendBox(t);
  const id = pretend.box.put(folder, 'a.docx', Buffer.from('abc'));
  let waits = [202, 429, 503];
  pretend.trouble = () => waits.shift();
  assert.equal((await box.read(id)).toString(), 'abc');
  pretend.trouble = () => 503;
  await assert.rejects(box.list(folder), (error) => error.status === 503);
  pretend.trouble = () => undefined;
  await assert.rejects(box.read('999'), (error) => error.status === 404);
  await assert.rejects(box.read(id, 2), (error) => error.status === 'too big');
  await assert.rejects(box.info('999'), (error) => error.status === 404);
  await assert.rejects(createBox({ base: 'http://127.0.0.1:1', tries: 2, backoff: 1 }).list('0'), (error) => error.status === 0);
});

test('the gateway list is read, and a gateway that is not there is only "none"', async (t) => {
  const { pretend } = await pretendBox(t);
  assert.deepEqual((await find('gemini', { gateway: pretend.url })).state, 'connected');
  pretend.connected.delete('deepgram');
  assert.equal((await find('deepgram', { gateway: pretend.url })).state, 'available');
  assert.equal((await find('slack', { gateway: pretend.url })).state, 'none');
  assert.equal((await find('box', { gateway: 'http://127.0.0.1:1' })).state, 'none');
  assert.deepEqual(readList(null), []);
  assert.deepEqual(readList({ connections: 'x', restricted: [null] }), []);
  assert.equal(readList({ connections: [{ provider: 'box', id: 'c1' }] }, 'http://g')[0].base, 'http://g/box/c1');
});

test('older versions: the newest first, without the one that is there now, and only if the account keeps them', async (t) => {
  for (const keeps of [true, false]) {
    const pretend = await startPretend({ box: createPretendBox({ keeps }) });
    t.after(() => pretend.stop());
    const box = createBox({ base: (await find('box', { gateway: pretend.url })).base, backoff: 1 });
    const folder = pretend.box.addFolder('F');
    for (const text of ['one', 'two', 'three']) pretend.box.put(folder, 'a.docx', Buffer.from(text));
    const { id } = pretend.box.find(folder, 'a.docx');
    const older = await box.versions(id);
    assert.deepEqual(await Promise.all(older.map(async (one) => String(await box.read(id, 100, one.id)))), keeps ? ['two', 'one'] : []);
    assert.equal(String(await box.read(id)), 'three');
    pretend.trouble = () => 403;
    assert.deepEqual(await box.versions(id), [], 'not let near them');
    pretend.trouble = () => 500;
    await assert.rejects(box.versions(id), (error) => error.status === 500);
  }
});

test('a voice service that sends no sound is not believed', async (t) => {
  const { pretend } = await pretendBox(t);
  const { base } = await find('deepgram', { gateway: pretend.url });
  const speak = createVoice({ base, backoff: 1 });
  assert.ok((await speak('Hello there everybody.', 'aura-2-zeus-en')).seconds > 0);
  assert.match(pretend.seen.at(-1).path, /\/v1\/speak\?model=aura-2-zeus-en&encoding=mp3$/);
  pretend.trouble = () => 200;
  await assert.rejects(speak('Hello.', 'aura-2-zeus-en'), /not an MP3/);
  pretend.trouble = () => 500;
  await assert.rejects(speak('Hello.', 'aura-2-zeus-en'), /did not answer \(500\)/);
});

test('an upload only counts if Box ends up with what was sent', async (t) => {
  const server = createServer((req, res) => req.resume().on('end', () => {
    res.writeHead(201, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ entries: [{ id: '7', name: 'x.docx', sha1: 'fe05bcdcdc4928012781a5f1a2a77cbb5398e106' }] })); // of "one"
  }));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const box = createBox({ base: `http://127.0.0.1:${server.address().port}`, backoff: 1 });
  assert.equal((await box.create('0', 'x.docx', Buffer.from('one'))).id, '7');
  await assert.rejects(box.create('0', 'x.docx', Buffer.from('one more')), (error) => error.status === 'half');
  await assert.rejects(box.replace('7', 'x.docx', Buffer.from('on'), '1'), (error) => error.status === 'half');

  // Missing sha1 from Box also means the upload cannot be trusted.
  const noHash = createServer((req, res) => req.resume().on('end', () => {
    res.writeHead(201, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ entries: [{ id: '8', name: 'x.docx' }] }));
  }));
  await new Promise((done) => noHash.listen(0, '127.0.0.1', done));
  t.after(() => noHash.close());
  const box2 = createBox({ base: `http://127.0.0.1:${noHash.address().port}`, backoff: 1 });
  await assert.rejects(box2.create('0', 'x.docx', Buffer.from('one')), (error) => error.status === 'half');
});

test('a clip that breaks off after a word is asked for again, and an ordinary one is not', async (t) => {
  const frame = Buffer.alloc(417); // 26 ms of MP3
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  const clips = [20, 20, 120]; // frames: half a second, twice, and then all of it
  let asked = 0;
  const server = createServer((req, res) => {
    asked++;
    res.writeHead(200, { 'content-type': 'audio/mpeg' });
    res.end(Buffer.concat(Array(clips.shift() ?? 8).fill(frame)));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const speak = createVoice({ base: `http://127.0.0.1:${server.address().port}`, backoff: 1 });
  assert.equal((await speak('Final, real, use this. So, are you the final?', 'aura-2-apollo-en', 1.2)).seconds, 3.1);
  assert.equal(asked, 3);
  assert.equal((await speak('Hello.', 'aura-2-apollo-en')).seconds, 0.2);
  assert.equal(asked, 4);
});
