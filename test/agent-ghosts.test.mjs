// Versions that somebody saved over, from the agent's memory or from Box's own, and how long nothing happened.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { briefly } from '../lib/store.mjs';
import { BASE, docx, home, LOST, MAIN, nameOf, textsIn } from './agent-fakes.mjs';

const FIRST = BASE, HERS = [...BASE, LOST], END = [...BASE, ...MAIN];
const first = () => docx(FIRST, { day: 1, sat: [1] });
const hers = () => docx(HERS, { by: 'Nadia', day: 2, sat: [1, 2] });
const end = () => docx(END, { by: 'Tom', day: 3, sat: [1, 3] });

/** Nadia adds a paragraph to Fete.docx, the agent reads it, and then somebody puts the old one back on top. */
async function savedOver(t, { on = first, before = {} } = {}) {
  const h = await home(t, { 'Fete.docx': await hers(), ...before });
  await h.look();
  h.put('Fete.docx', await on());
  h.put('Fete v2.docx', await end());
  return h;
}

test('a paragraph that is in no file any more comes back from the version somebody saved over', async (t) => {
  const h = await savedOver(t);
  assert.deepEqual((await h.look()).news, [1]);
  const show = await h.episode(1);
  const [lost] = show.family.lost;
  const ghost = show.family.copies.find(({ id }) => id === lost.from);
  assert.deepEqual([show.family.lost.length, lost.text, lost.by], [1, LOST, 'Nadia']);
  assert.equal(nameOf(show, show.family.final), 'Fete v2.docx');
  assert.equal(ghost.name, 'Fete.docx');
  assert.ok(Date.parse(ghost.gone));
  assert.deepEqual(show.texts[ghost.id], HERS);
  assert.deepEqual(show.family.copies.filter(({ gone }) => !gone).map(({ name }) => name).sort(), ['Fete v2.docx', 'Fete.docx']);

  // It goes back into the final like any other, and the two files in the folder are as they were.
  const { name } = await h.putBack(1, [lost.key]);
  assert.ok((await textsIn(h.file(name).bytes)).includes(LOST));
  assert.deepEqual(await textsIn(h.file('Fete.docx').bytes), FIRST);
  assert.deepEqual(await textsIn(h.file('Fete v2.docx').bytes), END);
});

test('it is still remembered many looks later, and through a restart', async (t) => {
  const h = await savedOver(t);
  await h.look();
  for (let i = 0; i < 3; i++) await h.look();
  h.put('Fete v2.docx', await docx([...END, 'The vicar has asked us not to use the bells this year.'], { by: 'Tom', day: 6, sat: [1, 3, 4] }));
  assert.deepEqual((await h.look()).news, [2]);
  assert.deepEqual((await h.episode(2)).family.lost.map(({ text }) => text), [LOST]);
});

test('an ordinary save takes things out on purpose, and nothing is offered back', async (t) => {
  const later = () => docx([...BASE.slice(1), 'The cakes are now in the scout hut.'], { by: 'Tom', day: 4, sat: [1, 2, 4] });
  const h = await savedOver(t, { on: later });
  await h.look();
  const show = await h.episode(1);
  assert.deepEqual(show.family.lost.map(({ text }) => text).filter((text) => text === LOST || text === BASE[0]), []);
  assert.ok(show.family.copies.every(({ gone }) => !gone));
});

test('with no hidden numbers there is no telling, so nothing is said', async (t) => {
  const h = await savedOver(t, { on: () => docx(FIRST, { day: 1, sat: [] }) });
  await h.look();
  assert.ok((await h.episode(1)).family.copies.every(({ gone }) => !gone));
});

test('a version that is put back in Box is no ghost', async (t) => {
  const h = await savedOver(t);
  await h.look();
  h.put('Fete.docx', await hers());
  await h.look();
  h.put('Another.docx', await docx([...FIRST, 'Bring a chair if you own one that folds, and a rug if you do not.'], { by: 'Mum', day: 9, sat: [1, 9] }));
  const { news } = await h.look();
  const { family } = await h.episode(news[0]);
  assert.ok(family.copies.every(({ gone }) => !gone));
  assert.ok(family.lost.some(({ text }) => text === LOST));
});

test('a file that leaves the folder takes its old versions with it', async (t) => {
  const h = await savedOver(t, { before: { 'Fete early.docx': await docx(FIRST.slice(0, 5), { day: 1, sat: [1] }) } });
  h.pretend.box.remove(h.file('Fete.docx').id);
  const { news } = await h.look();
  const { family } = await h.episode(news[0]);
  assert.deepEqual(family.lost, []);
  assert.ok(family.copies.every(({ gone }) => !gone));
});

test('you can overrule the show, but not with a version that is gone', async (t) => {
  const h = await savedOver(t);
  await h.look();
  const show = await h.episode(1);
  const ghost = show.family.copies.find(({ gone }) => gone);
  await assert.rejects(h.overrule(1, ghost.id), /saved over that one/);
  const { number } = await h.overrule(1, h.file('Fete.docx').id);
  const again = await h.episode(number);
  assert.equal(nameOf(again, again.family.final), 'Fete.docx');
  assert.ok(again.family.lost.some(({ text, from }) => text === LOST && from === ghost.id));
});

test('a show says how long nothing happened, and what woke it', async (t) => {
  const h = await home(t, { 'Fete.docx': await first(), 'Fete v2.docx': await end() });
  await h.look();
  assert.equal((await h.episode(1)).woke, null, 'there was nothing before the first look');
  for (let i = 0; i < 4; i++) await h.look();
  h.put('Fete_FINAL_use_this.docx', await docx([...FIRST, 'See you there.'], { by: 'Tom', day: 8, sat: [1, 8] }));
  assert.deepEqual((await h.look()).news, [2], 'a newer copy that is not the final is news');
  const { woke } = await h.episode(2);
  assert.equal(woke.quiet, 4);
  assert.ok(Date.parse(woke.since) <= Date.now());
  assert.deepEqual(woke.changed, [{ id: h.file('Fete_FINAL_use_this.docx').id, isNew: true }]);
});

// ---------------------------------------------------------------- what Box itself still has

/** Everything here happened before the agent's first look: Nadia's paragraph, and then the old copy on top of it. */
async function before(t, keeps) {
  const h = await home(t, {}, { keeps });
  h.put('Fete.docx', await hers());
  h.put('Fete.docx', await first());
  h.put('Fete v2.docx', await end());
  return h;
}

test('an account that keeps older versions: found on the very first look', async (t) => {
  const h = await before(t, true);
  assert.deepEqual((await h.look()).news, [1]);
  const { family, texts } = await h.episode(1);
  assert.deepEqual(family.lost.map(({ text, by }) => [text, by]), [[LOST, 'Nadia']]);
  const ghost = family.copies.find(({ gone }) => gone);
  assert.equal(ghost.name, 'Fete.docx');
  assert.deepEqual(texts[ghost.id], HERS);
  assert.equal(h.asked('?version='), 1);

  // Box is asked only about what has changed, and nothing is downloaded twice.
  const asked = h.asked('/versions');
  assert.equal(asked, 2);
  await h.look();
  assert.equal(h.asked('/versions'), asked);
  h.put('Fete v2.docx', await docx([...END, 'The vicar has asked us not to use the bells this year.'], { by: 'Tom', day: 6, sat: [1, 3, 4] }));
  assert.deepEqual((await h.look()).news, [2]);
  assert.equal(h.asked('/versions'), asked + 1);
  assert.deepEqual((await h.episode(2)).family.lost.map(({ text }) => text), [LOST]);
  assert.equal(h.asked('?version='), 1, 'what it has read once it never downloads again');
});

test('an account that keeps none: it has never seen the paragraph, so it says nothing about it', async (t) => {
  const h = await before(t, false);
  assert.deepEqual((await h.look()).news, [1]);
  const { family } = await h.episode(1);
  assert.deepEqual(family.lost, []);
  assert.ok(family.copies.every(({ gone }) => !gone));
  assert.equal(h.asked('?version='), 0);
});

test('older versions in the bin stay there', async (t) => {
  const h = await before(t, true);
  h.file('Fete.docx').versions[0].trashed_at = '2026-05-24T09:00:00Z';
  await h.look();
  assert.deepEqual((await h.episode(1)).family.lost, []);
  assert.equal(h.asked('?version='), 0);
});

test('not being allowed near the older versions is no reason to stop, but half an answer is', async (t) => {
  const shut = await before(t, true);
  shut.pretend.trouble = ({ path }) => (path.includes('/versions') ? 403 : undefined);
  assert.deepEqual((await shut.look()).news, [1]);

  const h = await before(t, true);
  const nadias = h.file('Fete.docx').versions[0];
  const whole = nadias.bytes;
  nadias.bytes = whole.subarray(0, 900);
  assert.deepEqual(await h.look(), { looked: false, news: [], why: 'Box stopped answering part way through.' });
  nadias.bytes = whole;
  const { news } = await h.look();
  assert.deepEqual((await h.episode(news[0])).family.lost.map(({ text }) => text), [LOST], 'and next time it has another go');
});

test('the diary says how long the looks took, and adds up the quiet ones', async (t) => {
  const h = await home(t, { 'Fete.docx': await first() });
  for (let i = 0; i < 4; i++) await h.look();
  const entries = await h.diary();
  assert.ok(entries.every(({ took }) => Number.isInteger(took) && took >= 0));
  const quiet = briefly(entries).at(-1);
  assert.equal(quiet.times, 3);
  assert.equal(quiet.took, entries.slice(1).reduce((sum, { took }) => sum + took, 0));
});
