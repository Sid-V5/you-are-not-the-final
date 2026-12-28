// Makes up families whose whole history is known, and marks the engine's answers against it.
// The tests run a few. For the full marks: node test/engine-histories.mjs FIRST_SEED HOW_MANY

import { fileURLToPath } from 'node:url';
import { familiesOf } from '../web/engine/family.js';

export function dice(seed) { // the same "random" numbers every time for one seed
  const roll = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const upTo = (n) => Math.floor(roll() * n);
  return { roll, upTo, between: (a, b) => a + upTo(b - a + 1), pick: (list) => list[upTo(list.length)], chance: (p) => roll() < p };
}

const SMALL = 'the of and to a in is that it was for on he she with as his her at by I not are but had they you which be we have from or an my so there been their were if would all will one what when who more no out up into them than then some'.split(' ');
const SOUNDS = 'ba be bri co cla da den dro el fa fen gra ha hil in jo ka len lo mar men mo na nor o pa per qui ra ren sa sel sto ta ten tri un va ver wi wen yo zan'.split(' ');

/**
 * A paragraph is a list of sentences, and a sentence keeps its number however it is reworded, moved, merged or split.
 * That is how we know the truth: the numbers say where every sentence went, and the engine never sees them.
 */
function writer(random) {
  const { upTo, between, pick, chance } = random;
  const nouns = Array.from({ length: 700 }, () => Array.from({ length: between(1, 3) }, () => pick(SOUNDS)).join(''));
  const word = () => (chance(0.45) ? SMALL[Math.min(upTo(SMALL.length), upTo(SMALL.length))] : pick(nouns));
  let next = 0;
  const sentence = () => ({ n: next++, words: Array.from({ length: between(6, 18) }, word), sat: null });
  const paragraph = () => Array.from({ length: between(1, 5) }, sentence);
  const reword = (sentences, share) => sentences.map((one) => {
    const words = one.words.flatMap((w) => (chance(share) ? pick([[], [word()], [word()], [w, word()]]) : [w]));
    const kept = words.filter((w) => one.words.includes(w)).length;
    return { n: one.n, words, sat: kept * 2 > words.length ? one.sat : null };
  });
  return { sentence, paragraph, reword };
}

/** The sitting most of a paragraph was typed in. */
function mostly(sentences) {
  const words = {};
  for (const { sat, words: { length } } of sentences) words[sat] = (words[sat] ?? 0) + length;
  const [[sat]] = Object.entries(words).sort((a, b) => b[1] - a[1]);
  return sat === 'none' ? null : sat;
}

const textOf = (sentences) => sentences.map(({ words }) => { const s = words.join(' '); return s.charAt(0).toUpperCase() + s.slice(1) + '.'; }).join(' ');

/** One made-up family. `kind` says how much the files tell us about themselves: see KINDS. */
export function makeFamily(random, kind, prefix = 'f') {
  const { between, pick, chance, upTo } = random;
  const { sentence, paragraph, reword } = writer(random);
  const all = [];
  let clock = Date.UTC(2026, 0, 5, 9), number = 1 + upTo(5e6);
  const somewhere = (list) => upTo(list.length);

  function save(parent, paragraphs, role) {
    clock += between(1, 60) * 3600e3;
    const marks = [...(parent?.marks ?? [])];
    for (let i = between(1, 5); i > 0; i--) marks.push('00' + (number += between(1, 9999)).toString(16).toUpperCase().padStart(6, '0').slice(-6));
    // What was typed since the last save gets the number of this one. Another program throws all the numbers away.
    const copy = { id: `${prefix}${all.length}`, parent, role, marks: chance(0.06) ? [] : marks, saved: clock };
    copy.paragraphs = paragraphs.map((p) => p.map((s) => ({ ...s, sat: copy.marks.length ? s.sat ?? copy.marks.at(-1) : 'none' })));
    all.push(copy);
    return copy;
  }

  const edits = {
    none: () => {},
    add: (p) => p.splice(between(0, p.length), 0, paragraph()),
    addTwo: (p) => p.splice(between(0, p.length), 0, paragraph(), paragraph()),
    cut: (p) => p.length > 4 && p.splice(somewhere(p), 1),
    grow: (p) => p[somewhere(p)].push(sentence()),
    reword: (p) => { const i = somewhere(p); p[i] = reword(p[i], pick([0.08, 0.15, 0.3])); },
    rewrite: (p) => { const i = somewhere(p); p[i] = reword(p[i], 0.5); },
    move: (p) => p.splice(between(0, p.length - 1), 0, ...p.splice(somewhere(p), 1)),
    swallow: (p) => { const i = upTo(p.length - 1); p.splice(i, 2, [...p[i], ...p[i + 1]]); },
    split: (p) => { const i = somewhere(p); if (p[i].length > 1) p.splice(i, 1, p[i].slice(0, 1), p[i].slice(1)); },
  };
  const edit = (from, times, choices) => {
    const p = from.paragraphs.map((one) => [...one]);
    for (let i = 0; i < times; i++) edits[pick(choices)](p);
    return p;
  };
  const anything = ['add', 'add', 'addTwo', 'cut', 'cut', 'grow', 'reword', 'reword', 'rewrite', 'move', 'swallow', 'split'];

  // The main line, which ends in the final, with other people's copies growing off it.
  let main = save(null, Array.from({ length: between(6, 30) }, paragraph), 'main');
  const sides = [];
  for (let step = between(2, 6); step > 0; step--) {
    if (chance(0.55)) sides.push(save(main, edit(main, between(1, 3), ['add', 'add', 'addTwo', 'reword', 'grow', 'cut']), 'side'));
    if (sides.length && chance(0.2)) { const one = pick(sides); sides.push(save(one, edit(one, between(1, 2), ['add', 'reword', 'grow']), 'side')); }
    if (chance(0.12)) save(main, main.paragraphs.filter(() => chance(0.4)), 'short');
    const p = edit(main, between(2, 6), anything);
    if (sides.length && chance(0.25)) { // somebody pastes a cousin's paragraph into the main line
      const news = pick(sides).paragraphs.filter((one) => !p.flat().some((s) => s.n === one[0].n));
      const typed = (sentences) => sentences.map((one) => ({ ...one, sat: null }));
      if (news.length) p.splice(between(0, p.length), 0, typed(chance(0.5) ? pick(news) : reword(pick(news), 0.15)));
    }
    main = save(main, p, 'main');
  }
  const final = main;
  if (chance(0.5)) { // the trap: an old copy opened last, mostly for a typo
    const old = pick(all.filter((one) => one !== final && one.role === 'main'));
    const p = edit(old, 1, [pick(['none', 'none', 'none', 'reword', 'grow'])]);
    const i = somewhere(p);
    p[i] = p[i].map((s, n) => (n ? s : { ...s, words: s.words.with(0, 'typo') }));
    save(old, p, 'late');
  }
  for (const one of all.filter(() => chance(0.08))) all.push({ ...one, id: `${one.id}twin`, twin: one });

  let kept = all;
  if (kind.gaps) kept = all.filter((one) => one === final || one.twin || one.role !== 'main' || chance(0.75));
  const copies = kept.map((one) => ({
    id: one.id, name: `${random.between(1, 1e6)}.docx`,
    paragraphs: one.paragraphs.map((p) => ({ text: textOf(p), heading: false, sat: kind.marks ? mostly(p) : null })),
    saved: kind.saved ? new Date(one.saved).toISOString() : null, date: kind.dates ? new Date(one.saved).toISOString() : '2026-06-01T00:00:00Z',
    marks: kind.marks ? one.marks : [], by: null,
  }));
  return { copies, kept, final };
}

export const KINDS = {
  'everything Word writes': { saved: true, marks: true, dates: true },
  'no hidden numbers': { saved: true, dates: true },
  'numbers, some copies missing': { saved: true, marks: true, dates: true, gaps: true },
  'no numbers, some copies missing': { saved: true, dates: true, gaps: true },
  'nothing but the text': {},
};

export function markFamily({ kept, final }, family, copies) {
  const marks = { parents: 0, parentsRight: 0, finalRight: 0, sure: 0, sureRight: 0, lost: 0, lostFound: 0, offered: 0, offeredRight: 0, alreadyIn: 0, wasCut: 0, cut: 0, cutFound: 0, cutSaid: 0, cutRight: 0, changes: 0, changesRight: 0 };
  const text = (id) => copies.find((one) => one.id === id)?.paragraphs.map((one) => one.text).join('\n');
  const truth = new Map(kept.map((one) => [one.id, one]));

  for (const one of kept) {
    if (one.twin) continue;
    let parent = one.parent;
    while (parent && !truth.has(parent.id)) parent = parent.parent;
    if (!parent) continue;
    marks.parents++;
    const node = (id) => family.tree.find((other) => other.id === id);
    const original = family.copies.find((other) => other.id === one.id).twinOf; // either twin may be called the first
    const said = node(original ?? one.id);
    if (text(said.from) === text(parent.id)) marks.parentsRight++;
  }
  const right = text(family.final) === text(final.id);
  Object.assign(marks, { finalRight: +right, sure: +family.sure, sureRight: +(family.sure && right) });
  if (!right) return marks; // what got lost only means something once the final is right

  const line = [];
  for (let one = final; one; one = one.parent) line.push(one);
  const numbers = (list) => new Set(list.flatMap((one) => one.paragraphs.flat().map((s) => s.n)));
  const seen = numbers(line), inFinal = numbers([final]);
  const size = (p) => p.reduce((sum, s) => sum + s.words.length, 0);
  const grown = new Set(kept.filter((one) => !one.twin).map((one) => one.parent)), parents = new Set();
  for (const one of grown) for (let p = one; p; p = p.parent) parents.add(p);
  const ends = kept.filter((one) => !one.twin && !line.includes(one) && !parents.has(one));

  // Truly lost: a paragraph at the end of another line, none of whose sentences the final's line ever had.
  const lost = new Map();
  for (const one of ends) for (const p of one.paragraphs) if (size(p) >= 6 && p.every((s) => !seen.has(s.n))) lost.set(p[0].n, textOf(p));
  const source = new Map(kept.flatMap((one) => one.paragraphs.map((p) => [textOf(p), p])));
  const offers = family.lost.filter((one) => one.kind === 'paragraph').map((one) => source.get(one.text));
  marks.lost = lost.size;
  marks.lostFound = [...lost.keys()].filter((n) => offers.some((p) => p.some((s) => s.n === n))).length;
  marks.offered = offers.length;
  for (const p of offers) {
    const share = (set) => p.filter((s) => set.has(s.n)).length / p.length;
    if (share(seen) === 0) marks.offeredRight++;
    else if (share(inFinal) > 0) marks.alreadyIn++;
    else marks.wasCut++;
  }

  // A better wording is right if it says something the final's line never said, and nothing the final says somewhere else.
  const everSaid = new Set(line.flatMap((one) => one.paragraphs.flat().map((s) => s.words.join(' '))));
  for (const one of family.lost.filter((other) => other.kind !== 'paragraph')) {
    const p = source.get(one.text), numbers = final.paragraphs[one.at].map((s) => s.n);
    marks.changes++;
    if (p.some((s) => !everSaid.has(s.words.join(' '))) && p.every((s) => numbers.includes(s.n) || !inFinal.has(s.n)) && p.some((s) => numbers.includes(s.n))) marks.changesRight++;
  }

  // Truly cut: in the first copy of the final's line that we have, or added along it, and all gone by the end.
  const known = line.filter((one) => truth.has(one.id));
  const cut = new Map();
  for (const one of known) for (const p of one.paragraphs) if (size(p) >= 6 && p.every((s) => !inFinal.has(s.n))) for (const s of p) cut.set(s.n, p);
  const said = family.cut.map((one) => source.get(one.text));
  marks.cut = cut.size;
  marks.cutFound = [...cut.keys()].filter((n) => said.some((p) => p.some((s) => s.n === n))).length;
  marks.cutSaid = said.length;
  marks.cutRight = said.filter((p) => p.every((s) => !inFinal.has(s.n))).length;
  return marks;
}

/** What somebody would pick without us: the file that was saved last, and the one with the most words. */
const PICKS = {
  newest: ({ saved, date }) => Date.parse(saved ?? date),
  longest: ({ paragraphs }) => paragraphs.reduce((sum, { text }) => sum + text.split(' ').length, 0),
};

/**
 * Runs one kind of history over many seeds and adds up the marks. The family that counts is the biggest, because that is the one
 * the page and the agent make their show about. If the final isn't in it, that is a wrong answer like any other.
 */
export function examine(kind, first, many, onEach = () => {}) {
  const total = {};
  const add = (marks) => { for (const [name, n] of Object.entries(marks)) total[name] = (total[name] ?? 0) + n; };
  for (let seed = first; seed < first + many; seed++) {
    const random = dice(seed);
    const made = makeFamily(random, KINDS[kind]);
    const shuffled = made.copies.map((one) => [random.roll(), one]).sort((a, b) => a[0] - b[0]).map(([, one]) => one);
    const says = ({ paragraphs }) => paragraphs.map(({ text }) => text).join('\n');
    const truth = says(made.copies.find(({ id }) => id === made.final.id));
    for (const [name, size] of Object.entries(PICKS)) add({ [name]: +(says(shuffled.reduce((a, b) => (size(b) > size(a) ? b : a))) === truth) });

    const { families, strangers } = familiesOf(shuffled);
    add({ whole: +(families.length === 1 && !strangers.length) });
    const [family] = families;
    if (!family) continue;
    const have = new Set(family.copies.map((one) => one.id));
    const marks = markFamily({ ...made, kept: made.kept.filter((one) => have.has(one.id)) }, family, made.copies);
    add(marks);
    onEach({ seed, made, family, marks });
  }
  return total;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [first = 1, many = 100] = process.argv.slice(2).map(Number);
  for (const kind of Object.keys(KINDS)) {
    const t = examine(kind, first, many);
    const of = (a, b) => `${a}/${b} (${(100 * a / Math.max(1, b)).toFixed(1)}%)`;
    console.log(`${kind}, ${many} folders
  final: ${of(t.finalRight, many)}, when sure: ${of(t.sureRight, t.sure)}   taking the newest file: ${of(t.newest, many)}, the longest: ${of(t.longest, many)}
  one family: ${of(t.whole, many)}   parent: ${of(t.parentsRight, t.parents)}
  lost paragraphs found: ${of(t.lostFound, t.lost)}   offers that are right: ${of(t.offeredRight, t.offered)}, already in the final: ${t.alreadyIn}, had been cut: ${t.wasCut}
  cut sentences noticed: ${of(t.cutFound, t.cut)}   cuts that are right: ${of(t.cutRight, t.cutSaid)}   better wordings that are right: ${of(t.changesRight, t.changes)}`);
  }
}
