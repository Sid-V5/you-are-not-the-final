// What the demo folder has to show, and that it doesn't lean on names, dates or hidden numbers to show it.

import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import { copies as written, days } from '../demo/speech.mjs';
import { callOf, history, placeOf, wordFile } from '../tools/make-demo.mjs';
import { familiesOf } from '../web/engine/family.js';
import { readWord } from '../web/engine/word.js';
import { dice } from './engine-histories.mjs';

// What the agent knows on the last day: the files in the folder, and one version that somebody has saved over since.
const copies = await Promise.all(written.map(async (one) => ({
  id: callOf(one), name: one.file, date: '2026-05-23T09:00:00Z', ...(one.version && { gone: '2026-05-23T09:00:00Z' }), ...await readWord(await readFile(placeOf(one))),
})));
const named = (pattern) => copies.find((one) => pattern.test(one.id)).id;
const FINAL = 'Document1 (3).docx', LOUD = named(/REAL_USE_THIS/), NADIA = named(/Nadia/), MUM = named(/mum's edits/);

/** Everything a visitor would call the verdict, with text in place of names. */
function verdict(list) {
  const { families, strangers } = familiesOf(list);
  const text = (id) => list.find((one) => one.id === id)?.paragraphs.map((one) => one.text).join('\n') ?? null;
  return families.map((one) => ({
    tree: one.tree.map((node) => [text(node.id), text(node.from), node.wrote]),
    final: text(one.final), sure: one.sure, newest: text(one.newest),
    lost: one.lost.map((it) => [it.text, it.kind, it.after, text(it.from)]),
    cut: one.cut.map((it) => [it.text, text(it.by)]),
    strangers: strangers.map(text),
  }));
}

test('the Word files are the ones the tool makes from demo/speech.mjs', async () => {
  const inside = async (name) => (await readdir(new URL(`../demo/${name}/`, import.meta.url))).length;
  assert.deepEqual([await inside('folder'), await inside('saved-over')], [9, 1]);
  for (const copy of history(written)) assert.deepEqual(new Uint8Array(await readFile(placeOf(copy))), await wordFile(copy), callOf(copy));
});

test("the three days bring every copy once, and Tom's version of Nadia's file goes on top of hers", () => {
  assert.deepEqual(Object.values(days).flat().sort(), written.map(callOf).sort());
  const hers = written.find((one) => callOf(one) === NADIA);
  assert.ok(days.monday.includes(NADIA));
  assert.ok(days.thursday.includes(hers.file));
});

test('one family of nine, one of them saved over, and one stranger', () => {
  const { families, strangers } = familiesOf(copies);
  assert.equal(families.length, 1);
  assert.equal(families[0].copies.length, 9);
  assert.deepEqual(families[0].copies.filter(({ gone }) => gone).map(({ id }) => id), [NADIA]);
  assert.deepEqual(strangers, ['final_invoice_marquee.docx']);
});

test('the quiet one is the final, and the newest and loudest is not', () => {
  const [family] = familiesOf(copies).families;
  assert.equal(family.final, FINAL);
  assert.equal(family.sure, true);
  assert.equal(family.newest, LOUD);
  assert.equal(family.loudest, LOUD);
});

test('everyone has the right parent', () => {
  const [family] = familiesOf(copies).families;
  for (const one of written.filter(({ from, sameAs }) => from || sameAs)) {
    assert.equal(family.tree.find(({ id }) => id === callOf(one)).from, one.from ?? one.sameAs, callOf(one));
    assert.equal(family.copies.find(({ id }) => id === callOf(one)).twinOf, one.sameAs ?? null, callOf(one));
  }
});

test("Nadia's two paragraphs are lost, and nothing else is", () => {
  const [family] = familiesOf(copies).families;
  const wrote = written.find((one) => callOf(one) === NADIA).edits.map((one) => one.add);
  assert.deepEqual(family.lost.map((one) => one.text), wrote);
  const final = copies.find((one) => one.id === FINAL).paragraphs;
  for (const one of family.lost) {
    assert.deepEqual([one.kind, one.from, one.by, one.gone], ['paragraph', NADIA, 'Nadia', true]);
    assert.match(final[one.after].text, /^On their third date/);
  }
});

test('only somebody who was watching could know that: what is in the folder now has no trace of them', () => {
  const [family] = familiesOf(copies.filter(({ gone }) => !gone)).families;
  assert.equal(family.final, FINAL);
  assert.deepEqual(family.lost, []);
});

test('Amsterdam was cut by mum, and the two from the first draft were cut too', () => {
  const [family] = familiesOf(copies).families;
  assert.equal(family.cut.length, 3);
  const amsterdam = family.cut.find((one) => /Amsterdam/.test(one.text));
  assert.equal(amsterdam.by, MUM);
  assert.ok(amsterdam.stillIn.includes(LOUD));
  for (const start of written[1].edits.flatMap((one) => one.cut ?? [])) assert.ok(family.cut.some((one) => one.text.startsWith(start)), start);
});

test('the sweater points at the right stitches', () => {
  const { knit, lost, cut } = familiesOf(copies).families[0];
  assert.deepEqual(lost.map((one) => one.column), knit.lost);
  assert.deepEqual(new Set(cut.map((one) => one.column)), new Set(knit.cut));
  const row = (id) => knit.rows.find((one) => one.id === id);
  for (const one of lost) {
    assert.equal(row(FINAL).stitches[one.column], null);
    assert.equal(copies.find((copy) => copy.id === one.from).paragraphs[row(one.from).at[one.column]].text, one.text);
  }
  for (const { id, at, stitches } of knit.rows) {
    assert.equal(at.length, knit.columns);
    assert.deepEqual(at.map((n) => n === null), stitches.map((one) => one === null));
    assert.deepEqual(at.filter((n) => n !== null).sort((a, b) => a - b), copies.find((copy) => copy.id === id).paragraphs.map((_, n) => n));
  }
});

test('the verdict is the same whatever the files are called, whenever they are dated, and in any order', () => {
  const right = verdict(copies);
  const { roll, between } = dice(7);
  const mixed = (list) => list.map((one) => [roll(), one]).sort((a, b) => a[0] - b[0]).map(([, one]) => one);
  const renamed = () => copies.map((one) => ({ ...one, id: `x${roll()}`, name: `${between(1, 1e6).toString(36)} ${between(1, 99)}.docx` }));
  const stripped = (list) => list.map((one) => ({ ...one, marks: [], root: null }));
  for (let i = 0; i < 25; i++) {
    assert.deepEqual(verdict(mixed(copies)), right, 'another order');
    assert.deepEqual(verdict(renamed()), right, 'other names');
    assert.deepEqual(verdict(mixed(copies.map((one) => ({ ...one, date: null })))), right, 'no dates on the files');
    assert.deepEqual(verdict(mixed(stripped(copies))), right, 'no hidden numbers');
    assert.deepEqual(verdict(mixed(stripped(renamed()))), right, 'none of them');
  }
});

test('overruled, it says what never reached the copy you chose', () => {
  const [family] = familiesOf(copies, { final: LOUD }).families;
  assert.equal(family.final, LOUD);
  assert.ok(family.lost.some((one) => one.from === FINAL));
  assert.ok(!family.lost.some((one) => /Amsterdam/.test(one.text)));
});
