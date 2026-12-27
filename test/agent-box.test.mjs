// The Box folder and the gateway's list, asked the way the real ones are.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBox, WORD_TYPE } from '../lib/box.mjs';
import { find, readList } from '../lib/connectors.mjs';
import { createVoice } from '../lib/voice.mjs';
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
  assert.match(pretend.seen.at(-1).path, /fields=name,size,sha1,etag,modified_at,content_modified_at&limit=1000&offset=1000/);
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
