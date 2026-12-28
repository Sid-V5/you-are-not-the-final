// The family tree on histories that are made up, so that the right answer is known.

import assert from 'node:assert/strict';
import test from 'node:test';
import { familiesOf } from '../web/engine/family.js';
import { dice, examine, KINDS, makeFamily } from './engine-histories.mjs';

const share = (a, b) => a / Math.max(1, b);

for (const [kind, least] of Object.entries({
  'everything Word writes': { parent: 0.97, sure: 0.93, found: 0.97, offers: 0.98 },
  'no hidden numbers': { parent: 0.93, sure: 0.93, found: 0.92, offers: 0.98 },
  'numbers, some copies missing': { parent: 0.93, sure: 0.9, found: 0.85, offers: 0.98 },
})) {
  test(`60 made-up families: ${kind}`, () => {
    const t = examine(kind, 5000, 60);
    assert.ok(share(t.parentsRight, t.parents) >= least.parent, `parents ${t.parentsRight}/${t.parents}`);
    assert.ok(share(t.sureRight, t.sure) >= least.sure, `sure ${t.sureRight}/${t.sure}`);
    assert.ok(share(t.lostFound, t.lost) >= least.found, `lost ${t.lostFound}/${t.lost}`);
    assert.ok(share(t.offeredRight, t.offered) >= least.offers, `offers ${t.offeredRight}/${t.offered}`);
    assert.equal(t.alreadyIn, 0, 'something offered back was in the final all along');
  });
}

test('with nothing to go on but the text, it is never sure', () => {
  assert.equal(examine('nothing but the text', 5000, 40).sure, 0);
});

test('whatever the copies are called, the verdict is the same', () => {
  const said = (copies) => {
    const { copies: order, tree, final, sure, lost, cut } = familiesOf(copies).families[0];
    return JSON.stringify([order.map(({ id }) => id), tree, final, sure, lost, cut]);
  };
  for (const kind of Object.values(KINDS)) {
    for (let seed = 1; seed <= 25; seed++) {
      const { copies } = makeFamily(dice(seed), kind);
      const names = ['v9.docx', 'Speech (12).docx', ...copies.keys().map((n) => `${'final '.repeat(n)}${n * 7}.docx`)];
      assert.equal(said(copies.map((one, i) => ({ ...one, name: names[i] }))), said(copies.map((one, i) => ({ ...one, name: names[copies.length - 1 - i] }))), `seed ${seed}`);
    }
  }
});

test('two families in one folder stay apart', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const random = dice(seed);
    const [a, b] = ['a', 'b'].map((name) => makeFamily(random, KINDS['everything Word writes'], name));
    const { families } = familiesOf([...a.copies, ...b.copies].map((one) => [random.roll(), one]).sort((x, y) => x[0] - y[0]).map(([, one]) => one));
    for (const family of families) assert.equal(new Set(family.copies.map((one) => one.id[0])).size, 1, `seed ${seed}`);
  }
});

const copy = (id, saved, paragraphs, more = {}) => ({ id, name: `${id}.docx`, saved, marks: [], paragraphs: paragraphs.map((text) => ({ text, heading: false })), ...more });
const PARAGRAPHS = [
  'The boiler makes a noise like a horse, and the landlord says that this is normal.',
  'We have asked for a new boiler four times now, twice by letter and twice in person.',
  'The kitchen window has not closed since the storm in November, so we tape it up.',
  'There is a smell on the stairs that nobody in the building will take the blame for.',
  'We would be glad of a visit before the end of the month, at any time that suits you.',
];

test('hidden numbers alone never make a family', () => {
  const marks = ['00111111', '00222222', '00333333'];
  const others = ['Two eggs, half a pound of flour and a pinch of salt, beaten until your arm gives up.', 'Rest it in the fridge for an hour, and yourself on the sofa.'];
  assert.deepEqual(familiesOf([copy('a', null, PARAGRAPHS, { marks }), copy('b', null, others, { marks })]).families, []);
});

test('empty files and lone files are strangers', () => {
  assert.deepEqual(familiesOf([]), { families: [], strangers: [] });
  assert.deepEqual(familiesOf([copy('a', null, []), copy('b', null, []), copy('c', null, PARAGRAPHS)]).strangers.length, 3);
});

const three = (a, b) => familiesOf([copy('old', '2026-01-01T10:00:00Z', PARAGRAPHS), copy('side', '2026-01-02T10:00:00Z', a), copy('end', '2026-01-03T10:00:00Z', [...b, 'Yours in hope and two jumpers, from everybody on the third floor, including the cat and the new baby.'])], { final: 'end' }).families[0];

test('a better wording is offered as a change, and only while the final has the old one', () => {
  const better = PARAGRAPHS[2].replace('tape it up', 'hold it shut with string');
  const [change, ...rest] = three(PARAGRAPHS.with(2, better), PARAGRAPHS).lost;
  assert.deepEqual([change.kind, change.text, change.was, change.at, rest.length], ['change', better, PARAGRAPHS[2], 2, 0]);
  assert.deepEqual(three(PARAGRAPHS.with(2, better), PARAGRAPHS.toSpliced(2, 1)).lost, []);
});

test('two people changing the same paragraph gives two takes', () => {
  const a = PARAGRAPHS[2].replace('so we tape it up', 'and the snow comes in on the toaster');
  const b = PARAGRAPHS[2].replace('since the storm in November', 'for as long as we have lived here');
  const [one, ...rest] = three(PARAGRAPHS.with(2, a), PARAGRAPHS.with(2, b)).lost;
  assert.deepEqual([one.kind, one.text, one.was, one.at, rest.length], ['two takes', a, b, 2, 0]);
});

test('a paragraph the final has swallowed, split or moved is not lost', () => {
  const fresh = 'The lift has been out of order for so long that a family of pigeons now has the third floor.';
  const second = 'They seem very happy there and pay as much attention to the notices as anybody.';
  const side = PARAGRAPHS.toSpliced(2, 0, `${fresh} ${second}`);
  for (const final of [[...PARAGRAPHS.slice(0, 4), `${PARAGRAPHS[4]} ${fresh} ${second}`], [...PARAGRAPHS, fresh, second], [`${fresh} ${second}`, ...PARAGRAPHS]]) {
    assert.deepEqual(three(side, final).lost, []);
  }
  assert.equal(three(side, PARAGRAPHS).lost.length, 1);
});

test('forty copies of a 1,500 paragraph document take a few seconds', () => {
  const { between, chance, upTo, pick } = dice(5);
  const words = Array.from({ length: 4000 }, (_, i) => `w${i.toString(36)}`), small = 'the of and to a in is that it was for on he she with'.split(' ');
  const paragraph = () => Array.from({ length: between(15, 60) }, () => (chance(0.45) ? pick(small) : pick(words))).join(' ');
  const copies = [];
  let text = Array.from({ length: 1500 }, paragraph);
  for (let n = 0; n < 40; n++) {
    text = [...(n && chance(0.4) ? pick(copies).paragraphs.map((one) => one.text) : text)];
    for (let i = 0; i < 30; i++) {
      const at = upTo(text.length);
      if (chance(0.3)) text.splice(at, 0, paragraph()); else if (chance(0.3)) text.splice(at, 1); else text[at] = text[at].replace(/ \S+ /, ' changed ');
    }
    copies.push(copy(`c${n}`, new Date(Date.UTC(2026, 0, n + 1)).toISOString(), text));
  }
  const start = performance.now();
  assert.equal(familiesOf(copies).families[0].copies.length, 40);
  const seconds = (performance.now() - start) / 1000;
  assert.ok(seconds < 15, `${seconds.toFixed(1)} seconds`); // about 3 on a quiet machine
});

// ---- versions somebody saved over

const sat = (...numbers) => ({ marks: numbers.map((n) => `00${String(n).repeat(6)}`) }); // the sittings a file remembers
const HERS = ['The landlord came on Monday while you were out, and he has promised us a new boiler in writing.', 'I did not like to say so in front of the others, but he was very nearly charming.'];

test('a file that was saved over gives back what only the old version had', () => {
  const ghost = copy('ghost', '2026-01-02T10:00:00Z', [...PARAGRAPHS, ...HERS], { ...sat(1, 2), gone: true, by: 'Nadia' });
  const now = copy('now', '2026-01-03T10:00:00Z', [...PARAGRAPHS, 'The bins are Tuesday.'], sat(1, 3));
  const { families: [family], strangers } = familiesOf([copy('first', '2026-01-01T10:00:00Z', PARAGRAPHS, sat(1)), ghost, now]);
  assert.deepEqual([family.final, family.newest, family.loudest, strangers], ['now', 'now', 'now', []]);
  assert.deepEqual(family.lost.map(({ text, from, by }) => [text, from, by]), HERS.map((text) => [text, 'ghost', 'Nadia']));
  assert.deepEqual(family.copies.filter(({ gone }) => gone).map(({ id }) => id), ['ghost']);
});

test('the only file in the folder can be missing something too', () => {
  const ghost = copy('ghost', '2026-01-02T10:00:00Z', [...PARAGRAPHS, ...HERS], { ...sat(1, 2), gone: true });
  const { families: [family] } = familiesOf([copy('now', '2026-01-01T10:00:00Z', PARAGRAPHS, sat(1)), ghost]);
  assert.equal(family.final, 'now', 'however much was written in it, a ghost is never the final');
  assert.equal(family.lost.length, 2);
});

test('what the file itself took out later is cut, not lost', () => {
  const ghost = copy('ghost', '2026-01-02T10:00:00Z', [...PARAGRAPHS, ...HERS], { ...sat(1, 2), gone: true });
  const { families: [family] } = familiesOf([copy('first', '2026-01-01T10:00:00Z', PARAGRAPHS, sat(1)), ghost, copy('now', '2026-01-03T10:00:00Z', [...PARAGRAPHS, HERS[0]], sat(1, 2, 3))]);
  assert.deepEqual([family.lost, family.cut.map(({ text }) => text)], [[], [HERS[1]]]);
});

test('a copy that is still here is asked before a ghost', () => {
  const list = [
    copy('first', '2026-01-01T10:00:00Z', PARAGRAPHS, sat(1)),
    copy('ghost', '2026-01-02T10:00:00Z', [...PARAGRAPHS, HERS[0]], { ...sat(1, 2), gone: true, by: 'Nadia' }),
    copy('side', '2026-01-03T10:00:00Z', [...PARAGRAPHS, HERS[0], HERS[1]], { ...sat(1, 2, 3), by: 'Sam' }),
    copy('later ghost', '2026-01-04T10:00:00Z', PARAGRAPHS, { ...sat(1, 2, 3, 4), gone: true }), // threw it all out, and was saved over
    copy('end', '2026-01-05T10:00:00Z', [...PARAGRAPHS, ...Array.from({ length: 5 }, (_, i) => `Reason number ${i} for a new boiler is that the old one frightens the cat on floor ${i}.`)], sat(1, 5)),
  ];
  const { families: [family] } = familiesOf(list);
  assert.equal(family.final, 'end');
  assert.deepEqual(family.lost.map(({ text, from, by }) => [text, from, by]), [[HERS[0], 'side', 'Nadia'], [HERS[1], 'side', 'Sam']]);
});

test('a ghost with nothing to say is not mentioned', () => {
  const ghost = copy('ghost', '2026-01-02T10:00:00Z', PARAGRAPHS, { gone: true });
  assert.deepEqual(familiesOf([copy('now', '2026-01-03T10:00:00Z', PARAGRAPHS), ghost]), { families: [], strangers: ['now'] });
  assert.deepEqual(familiesOf([ghost]), { families: [], strangers: [] });
});

// ---- the version they both came from is gone

const typed = (id, saved, paragraphs, marks) => ({ ...copy(id, saved, paragraphs.map(([text]) => text), { marks: marks.map((n) => `00${String(n).repeat(6)}`) }),
  paragraphs: paragraphs.map(([text, n]) => ({ text, heading: false, sat: n && `00${String(n).repeat(6)}` })) });
const both = PARAGRAPHS.map((text) => [text, 1]);
const REASONS = Array.from({ length: 4 }, (_, i) => `Reason number ${i} for a new boiler is that the old one frightens the cat on floor ${i}.`);

test('two copies of something that is gone: what the other never had is lost, and what it once had was cut', () => {
  const hers = typed('hers', '2026-01-02T10:00:00Z', [...both, [HERS[0], 2]], [1, 2]);
  const his = typed('his', '2026-01-03T10:00:00Z', [...both.slice(1), ...REASONS.map((text) => [text, 3])], [1, 3]);
  const { families: [family] } = familiesOf([hers, his]);
  assert.equal(family.final, 'his');
  assert.deepEqual(family.lost.map(({ text, from }) => [text, from]), [[HERS[0], 'hers']], 'he never saw it');
  assert.deepEqual(family.cut.map(({ text, by }) => [text, by]), [[PARAGRAPHS[0], 'his']], 'he took it out');
  assert.equal(family.tree.find(({ id }) => id === 'his').apart, true);
});

test('an old copy opened last does not win, even when the one it came from is gone', () => {
  const real = typed('real', '2026-01-02T10:00:00Z', [...both, ...REASONS.map((text) => [text, 2])], [1, 2]);
  const trap = typed('trap', '2026-01-03T10:00:00Z', [...both.slice(0, 4), [PARAGRAPHS[4].replace('visit', 'vist'), 1]], [1, 3]);
  const { families: [family] } = familiesOf([trap, real]);
  assert.deepEqual([family.final, family.sure, family.newest, family.cut], ['real', true, 'trap', []]);
  assert.equal(family.carries.real, 4, 'four paragraphs since they went their own ways');
});

test('numbers say nothing about text that was pasted over', () => {
  const old = typed('old', '2026-01-02T10:00:00Z', [...both, [HERS[0], 2]], [1, 2]);
  const pasted = typed('pasted', '2026-01-03T10:00:00Z', PARAGRAPHS.map((text) => [text, 3]), [9, 3]);
  const marked = { ...old, marks: [...old.marks, '00999999'] }; // both were made from the same letterhead
  assert.deepEqual(familiesOf([marked, pasted]).families[0].lost, []);
});

test('a paragraph the final has been through is not offered back, whatever the tree looks like', () => {
  const first = typed('first', '2026-01-01T10:00:00Z', both, [1]);
  const side = typed('side', '2026-01-03T10:00:00Z', [...both, [HERS[0], 2], [HERS[1], 4]], [1, 2, 4]);
  const end = typed('end', '2026-01-04T10:00:00Z', [...both, ...REASONS.map((text) => [text, 3])], [1, 2, 3]);
  const { families: [family] } = familiesOf([first, side, end]);
  assert.deepEqual([family.final, family.lost.map(({ text }) => text), family.cut.map(({ text, by }) => [text, by])], ['end', [HERS[1]], [[HERS[0], 'end']]]);
});
