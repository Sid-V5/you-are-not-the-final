// What the agent's tests stand on: real Word files, the pretend gateway and a folder for the disk.
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, look, overrule, putBack } from '../lib/agent.mjs';
import { paths as diskPaths, readDiary, readEpisode, sha1, writeJson } from '../lib/store.mjs';
import { wordFile } from '../tools/make-demo.mjs';
import { createPretendBox } from '../tools/pretend/box.mjs';
import { startPretend } from '../tools/pretend/gateway.mjs';
import * as family from '../web/engine/family.js';
import * as lines from '../web/engine/lines.js';
import * as script from '../web/engine/script.js';
import * as word from '../web/engine/word.js';

const rescuer = new URL('../web/engine/rescue.js', import.meta.url);

/** A stand-in until the engine has its own: the picks are simply added at the end. */
async function standInRescue(finalBytes, picks) {
  const { paragraphs } = await word.readWord(finalBytes);
  return docx([...paragraphs.map(({ text }) => text), ...picks.map(({ text }) => text)], { by: 'Rescue' });
}

export const engine = {
  ...word, ...family, ...script, ...lines,
  rescue: existsSync(rescuer) ? (await import(rescuer.href)).rescue : standInRescue,
};

/** A real Word file with these paragraphs, saved by somebody on a day in May. `sat` numbers the sittings it has been through. */
export async function docx(texts, { by = 'Sam', day = 1, saves = day, sat } = {}) {
  const saved = `2026-05-${String(day).padStart(2, '0')}T10:00:00Z`;
  const sessions = sat?.map((n) => `00${String(n).repeat(6).slice(0, 6)}`) ?? [`00${sha1(`${by} ${day} ${texts.join()}`).slice(0, 6).toUpperCase()}`];
  return Buffer.from(await wordFile({
    paragraphs: texts.map((text) => ({ text, session: BASE.includes(text) ? sessions[0] : sessions.at(-1) })),
    sessions, by, saved, born: '2026-05-01T09:00:00Z', saves, minutes: day * 10,
  }));
}

export const BASE = [
  'The village hall is booked for the whole of the second weekend in June.',
  'Everybody who is bringing a cake should write their name on the list by the door.',
  'The raffle prizes are in the cupboard under the stairs next to the old kettle.',
  'Parking is behind the church and nobody may block the gate to the allotments.',
  'We will need four strong people to carry the trestle tables across the green.',
  'The brass band arrives at two and would like somewhere dry to leave their cases.',
];
export const MAIN = [
  'Margaret has agreed to judge the vegetables provided nobody mentions last year and the marrow.',
  'The tombola opens straight after lunch and closes when the last bottle of squash has been won.',
  'If it rains we move everything into the hall and the dog show goes in the small back room.',
];
export const LOST = 'I have hidden the spare key to the tea urn inside the blue flowerpot.';

/** Three copies of one notice: the line of writing that goes furthest, and a side branch with news. */
export async function notice() {
  return {
    'Fete.docx': await docx(BASE, { day: 2 }),
    'Fete_final_REAL.docx': await docx([...BASE, LOST], { by: 'Nadia', day: 4 }),
    'Fete v2.docx': await docx([...BASE, ...MAIN], { by: 'Tom', day: 3 }),
  };
}

/** A pretend Box holding `files`, a disk in a temporary folder, and the agent connected to both. `keeps`: Box keeps older versions. */
export async function home(t, files = {}, { connected, keeps } = {}) {
  const pretend = await startPretend({ box: createPretendBox({ keeps }) });
  const root = await mkdtemp(join(tmpdir(), 'show-'));
  t.after(async () => {
    await pretend.stop();
    await rm(root, { recursive: true, force: true });
  });
  const folder = pretend.box.addFolder('Fete');
  const put = (name, bytes, modified) => pretend.box.put(folder, name, bytes, modified);
  for (const [name, bytes] of Object.entries(files)) put(name, bytes);
  if (connected) {
    pretend.connected.clear();
    for (const name of connected) pretend.connected.add(name);
  }
  const paths = diskPaths(root);
  await writeJson(paths.settings, { folder, name: 'Fete', zone: 'Europe/London' });
  const kit = await connect({ gateway: pretend.url, gap: 0 });
  const tools = () => ({ paths, engine, ...kit });
  return {
    pretend, paths, kit, folder, put, root,
    look: (more) => look({ ...tools(), ...more }),
    putBack: (episode, picks, more) => putBack({ ...tools(), episode, picks, ...more }),
    overrule: (episode, id, more) => overrule({ ...tools(), episode, id, ...more }),
    episode: (number) => readEpisode(paths, number),
    diary: () => readDiary(paths, 50),
    file: (name) => pretend.box.find(folder, name),
    names: () => pretend.box.names(folder).sort(),
    /** How many requests so far were for this: a piece of the address. */
    asked: (part) => pretend.seen.filter(({ path }) => path.includes(part)).length,
  };
}

export const nameOf = (show, id) => [...show.family.copies, ...show.strangers].find((one) => one.id === id)?.name;
export const textsIn = async (bytes) => (await engine.readWord(bytes)).paragraphs.map(({ text }) => text);
