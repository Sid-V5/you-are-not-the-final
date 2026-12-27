#!/usr/bin/env node
// The whole thing with no accounts: the made-up folder goes into a pretend Box, the agent looks at
// it once, puts the lost paragraphs back, and the episode can be saved for the public page.
//
//   node tools/rehearse.mjs                 rehearse, and say what happened
//   node tools/rehearse.mjs --out DIR       also save the episode, its voices and its Word files
//   node tools/rehearse.mjs --stay          keep the two pages up afterwards, until Ctrl-C
//   GEMINI_BASE=... GEMINI_API_KEY=... node tools/rehearse.mjs        the real line picker
//   DEEPGRAM_BASE=... DEEPGRAM_API_KEY=... node tools/rehearse.mjs    real voices
//
// Whatever is behind it, the episode is marked as a rehearsal. With no real line picker, the simple
// rule in web/engine/lines.js picks. With no real voices, a saved episode is read out by the browser.
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createDeskServer } from '../desk.mjs';
import { connect, look, putBack, realEngine } from '../lib/agent.mjs';
import { episodeDir, paths as diskPaths, readEpisode, writeJson, ZONE } from '../lib/store.mjs';
import { createPublicServer, fileList } from '../server.mjs';
import { startPretend } from './pretend/gateway.mjs';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const FOLDER = "Dan's wedding";
const { GEMINI_API_KEY: picker, DEEPGRAM_API_KEY: speaker } = process.env;
const { values: options } = parseArgs({ options: { out: { type: 'string' }, stay: { type: 'boolean' } } });
const say = (text) => console.log(text);

/** Puts the made-up folder into the pretend Box, each file dated as the date saved inside it. */
async function fill(box, engine) {
  const from = join(HERE, 'demo', 'folder');
  const names = (await readdir(from).catch(() => [])).filter((name) => !name.startsWith('.')).sort();
  if (!names.length) throw new Error('demo/folder is empty. Run: node tools/make-demo.mjs');
  const folder = box.addFolder(FOLDER);
  for (const name of names) {
    const bytes = await readFile(join(from, name));
    const saved = await engine.readWord(bytes).then((word) => word.saved, () => null);
    box.put(folder, name, bytes, saved ?? undefined);
  }
  return folder;
}

/**
 * The episode as plain files, for the public page: episode.json, voices/, the Word files it was made
 * from (under plain numbers, because odd names aren't served) and the rescued one.
 */
async function keep(to, paths, number, box, folder, rescued) {
  await mkdir(join(to, 'files'), { recursive: true });
  for (const old of ['voices', 'files']) await rm(join(to, old), { recursive: true, force: true });
  await cp(episodeDir(paths, number), to, { recursive: true });
  await mkdir(join(to, 'files'));
  const episode = await readEpisode(paths, number);
  episode.originals = {};
  for (const [i, { id, name }] of [...episode.family.copies, ...episode.strangers].entries()) {
    episode.originals[id] = `files/${String(i + 1).padStart(2, '0')}.docx`;
    await writeFile(join(to, episode.originals[id]), box.find(folder, name).bytes);
  }
  if (!speaker) {
    // The stand-in's voices are silence.
    await rm(join(to, 'voices'), { recursive: true, force: true });
    Object.assign(episode, { voices: {}, speakHere: true });
  }
  await writeFile(join(to, 'episode.json'), `${JSON.stringify(episode)}\n`);
  if (rescued) await writeFile(join(to, 'THE-ACTUAL-FINAL.docx'), rescued);
}

async function stayUp(paths, gateway, engine) {
  const web = await fileList(join(HERE, 'web'));
  const pages = [
    [createPublicServer({ files: web, paths }), Number(process.env.PORT) || 8080, 'The public page'],
    [
      createDeskServer({
        files: new Map([...web, ...await fileList(join(HERE, 'desk'))]),
        paths, engine, connect: () => connect({ gateway }),
      }),
      Number(process.env.DESK_PORT) || 8081, 'Your desk',
    ],
  ];
  for (const [server, port, name] of pages) {
    await new Promise((done, fail) => server.once('error', fail).listen(port, '127.0.0.1', done));
    say(`${name} is at http://127.0.0.1:${port}/`);
  }
  say('Press Ctrl-C to finish.');
  await new Promise((done) => process.once('SIGINT', done).once('SIGTERM', done));
  for (const [server] of pages) {
    server.closeAllConnections();
    server.close();
  }
}

const pretend = await startPretend();
const root = await mkdtemp(join(tmpdir(), 'rehearsal-'));
try {
  const engine = await realEngine();
  const paths = diskPaths(root);
  const folder = await fill(pretend.box, engine);
  await writeJson(paths.settings, { folder, name: FOLDER, zone: ZONE });
  const kit = await connect({ gateway: pretend.url });
  if (!picker) kit.think = null;

  const emit = (event) => {
    if (event.type === 'listed') say(`Looking at ${event.files} files`);
    if (event.why) say(`  left out ${event.name}: ${event.why}`);
    if (event.type === 'made') say(`Made episode ${event.number}${event.missing.map((line) => `\n  ${line}`).join('')}`);
  };
  const result = await look({ paths, ...kit, engine, emit });
  if (!result.looked) throw new Error(result.why);
  const [number] = result.news;
  if (!number) throw new Error('There was no show to make.');

  const { family } = await readEpisode(paths, number);
  const final = family.copies.find(({ id }) => id === family.final).name;
  say(`The final is ${final}. Lost paragraphs: ${family.lost.length}`);
  const picks = family.lost.map(({ key }) => key);
  const { name } = await putBack({ paths, ...kit, engine, episode: number, picks });
  if (name) say(`Put them back in ${name}`);

  if (options.out) {
    const rescued = name ? pretend.box.find(folder, name).bytes : null;
    await keep(resolve(options.out), paths, number, pretend.box, folder, rescued);
    say(`Saved to ${resolve(options.out)}`);
  }
  if (options.stay) await stayUp(paths, pretend.url, engine);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pretend.stop();
  await rm(root, { recursive: true, force: true });
}
