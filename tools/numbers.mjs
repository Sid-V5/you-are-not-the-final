#!/usr/bin/env node
// Do the numbers Word hides in its files do what the show relies on? Count them in Word files of your own:
//
//   node tools/numbers.mjs FOLDER
//
// It sends nothing anywhere, writes nothing down, and prints only counts.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { familiesOf } from '../web/engine/family.js';
import { readWord } from '../web/engine/word.js';

const [folder] = process.argv.slice(2);
if (!folder) {
  console.error('Which folder? node tools/numbers.mjs FOLDER');
  process.exit(1);
}
const files = (await readdir(folder, { recursive: true })).filter((name) => /\.docx$/i.test(name)).sort();
const copies = [];
for (const name of files) {
  const word = await readWord(new Uint8Array(await readFile(join(folder, name)))).catch(() => null);
  if (word) copies.push({ id: name, name, ...word });
}
const listed = new Map(copies.filter(({ marks }) => marks.length).map((one) => [one.id, one]));
const paragraphs = [...listed.values()].flatMap(({ marks, paragraphs: all }) => all.map(({ sat }) => ({ sat, own: marks.includes(sat) })));
console.log(`${files.length} Word files, and ${copies.length} of them can be read. ${listed.size} have a list of sittings.`);
console.log(`Their ${paragraphs.length} paragraphs: ${paragraphs.filter(({ sat }) => sat).length} have a number, and for ${paragraphs.filter(({ own }) => own).length} it's in the file's own list.`);

// Now copies of one thing. When the same paragraph is in both, does the one's list have the other's number for it?
const pairs = [];
for (const { copies: family } of familiesOf(copies).families) {
  const related = family.map(({ id }) => listed.get(id)).filter(Boolean);
  for (const a of related) {
    for (const b of related.filter((one) => one !== a)) {
      const texts = new Set(b.paragraphs.map(({ text }) => text));
      const both = a.paragraphs.filter(({ text, sat }) => sat && text.split(/\s+/).length >= 6 && texts.has(text));
      if (both.length) pairs.push({ both: both.length, known: both.filter(({ sat }) => b.marks.includes(sat)).length });
    }
  }
}
const sum = (rows, what) => rows.reduce((so, row) => so + row[what], 0);
const asked = pairs.filter(({ both, known }) => known * 2 >= both); // otherwise somebody pasted it across, and the show doesn't ask
if (pairs.length) {
  console.log(`Copies of one thing, taken two at a time and both ways round: ${pairs.length}. In ${pairs.length - asked.length} the text was mostly pasted across, so the numbers aren't asked.`);
  console.log(`In the other ${asked.length}, ${sum(asked, 'known')} of the ${sum(asked, 'both')} paragraphs they share have a number that both know.`);
}
