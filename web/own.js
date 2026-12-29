// A visitor's own folder. It all happens in this browser, with the same engine the agent uses.
import { familiesOf } from './engine/family.js';
import { guessLines } from './engine/lines.js';
import { questionsFor, writeShow } from './engine/script.js';
import { readWord } from './engine/word.js';

const MOST = 60; // files, the same as the agent
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Files, and the files inside any folder that was dropped. */
export async function filesFrom(transfer) {
  const found = [];
  async function open(entry) {
    if (entry.isFile) return found.push(await new Promise((done, fail) => entry.file(done, fail)));
    const reader = entry.createReader();
    for (;;) { // a folder comes in pieces of a hundred or so
      const some = await new Promise((done, fail) => reader.readEntries(done, fail));
      if (!some.length) return undefined;
      for (const one of some) await open(one);
    }
  }
  const entries = [...transfer.items].map((item) => item.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return [...transfer.files];
  for (const entry of entries) await open(entry);
  return found;
}

/** Reads Word files: { copies, refused: [{ name, why }] }. Each copy keeps its bytes, to be rescued later. */
export async function readFiles(files) {
  const wanted = [...files].filter(({ name }) => /\.docx?$/i.test(name) && !/^(~\$|\.)/.test(name));
  const refused = wanted.slice(MOST).map(({ name }) => ({ name, why: `Only ${MOST} files fit in the studio.` }));
  const copies = [];
  for (const [i, file] of wanted.slice(0, MOST).entries()) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      copies.push({ id: `file-${i}`, name: file.name, date: new Date(file.lastModified).toISOString(), bytes, ...await readWord(bytes) });
    } catch (error) {
      refused.push({ name: file.name, why: error.message });
    }
  }
  return { copies, refused };
}

/** The Word files behind a recorded show. `read` gives the bytes of one of them. */
export const filesOf = ({ family, strangers, originals }, read) => Promise.all([...family.copies, ...strangers].map(async ({ id, name, gone }) => {
  const bytes = await read(originals[id]);
  return { id, name, gone, bytes, ...await readWord(bytes) };
}));

/** What the engine makes of some copies: { families, strangers, texts }, the biggest family first. */
export function sortOut(copies, final) {
  const { families, strangers: odd } = familiesOf(copies, { final });
  const texts = Object.fromEntries(copies.map(({ id, paragraphs }) => [id, paragraphs.map(({ text }) => text)]));
  const strangers = odd.map((id) => copies.find((copy) => copy.id === id)).filter(({ id }) => texts[id].length).map(({ id, name, by }) => ({ id, name, by }));
  return { families, strangers, texts };
}

/** One show for each family among the copies. `final` is the copy you say it is, if you've overruled us. */
export function showsFrom(copies, final) {
  const { families, strangers, texts } = sortOut(copies, final);
  return families.map((family) => {
    const lines = guessLines(questionsFor({ family, strangers }), texts);
    return { kind: 'yours', family, strangers, texts, zone, voices: {}, speakHere: true, cues: writeShow({ family, strangers, texts, lines, zone, own: true }) };
  });
}

/** The same files with their names dealt out again, so nobody has the one it came with. */
export function shuffled(copies) {
  const names = copies.filter(({ gone }) => !gone).map(({ name }) => name);
  let next = 1 + Math.floor(Math.random() * (names.length - 1));
  return copies.map((copy) => (copy.gone ? copy : { ...copy, name: names[next++ % names.length] }));
}
