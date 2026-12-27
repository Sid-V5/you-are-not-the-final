// The scripts on the Sprite, and the rehearsal from start to finish.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { home, notice, textsIn } from './agent-fakes.mjs';

const run = promisify(execFile);
const HERE = fileURLToPath(new URL('..', import.meta.url));
const at = (path) => join(HERE, path);
const needsEngine = !existsSync(at('web/engine/rescue.js')) && 'the engine has no rescue.js yet';

test('the three scripts are sound bash, and refuse what they do not know', async () => {
  for (const name of ['look', 'start', 'install']) await run('bash', ['-n', at(`bin/${name}`)]);
  await assert.rejects(run('bash', [at('bin/start'), '/bin/sh']), /Usage/);
  await assert.rejects(run('bash', [at('bin/install'), '--what']), /Usage/);
});

test('bin/look looks once and says what happened', { skip: needsEngine }, async (t) => {
  const h = await home(t, await notice());
  const env = { ...process.env, SHOW_ROOT: h.root, SHOW_GATEWAY: h.pretend.url };
  assert.match((await run(at('bin/look'), { env })).stdout, /New episode: 1\./);
  assert.match((await run(at('bin/look'), { env })).stdout, /Looked\. No new episode\./);
  assert.equal((await h.episode(1)).kind, 'rehearsal');
  h.pretend.connected.delete('box');
  await assert.rejects(run(at('bin/look'), { env }), (error) => /Slept badly\. Box is not connected/.test(error.stdout));
});

test('the rehearsal runs the whole thing and saves what the public page shows', { skip: needsEngine }, async (t) => {
  const out = await mkdtemp(join(tmpdir(), 'recorded-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  const env = { ...process.env, GEMINI_API_KEY: '', DEEPGRAM_API_KEY: '' };
  const { stdout } = await run(process.execPath, [at('tools/rehearse.mjs'), '--out', out], { env, timeout: 40_000 });
  assert.match(stdout, /The final is Document1 \(3\)\.docx\. Lost paragraphs: 2/);
  const show = JSON.parse(await readFile(join(out, 'episode.json'), 'utf8'));
  assert.equal(show.kind, 'rehearsal');
  assert.equal(show.strangers[0].name, 'final_invoice_marquee.docx');
  assert.equal((await readdir(join(out, 'voices'))).length, Object.keys(show.voices).length);
  assert.equal(Object.keys(show.voices).length, show.cues.filter(({ cue }) => cue === 'say').length);

  const rescued = await textsIn(await readFile(join(out, 'THE-ACTUAL-FINAL.docx')));
  for (const { text } of show.family.lost) assert.ok(rescued.includes(text), text);
  assert.ok(!rescued.some((text) => text.includes('understading')), 'what was cut stays cut');
});
