// Works out which copy grew out of which, which one is really the final, and what never reached it.
// SPEC.md has the rules in words, in the same order as they come here.

import { align, covered, INSIDE, keyOf, notebook, runSet } from './compare.js';
import { knit, threadsOf } from './knit.js';

const FEW = 6; // under six words is nothing
const MOSTLY = 0.65; // reworded, but still mostly there

/** Put `final` in to overrule us: that copy is then taken to be the final. */
export function familiesOf(copies, { final = null } = {}) {
  const book = notebook();
  const all = copies.map((copy) => {
    const wordings = copy.paragraphs.map((one) => book.wording(one.text));
    const words = wordings.flatMap((one) => one.words);
    return { copy, id: copy.id, wordings, distinct: new Set(wordings), words, runs: runSet(words), marks: new Set((copy.marks ?? []).filter((one) => !TEMPLATE.has(one))) };
  });
  const groups = related(all);
  return {
    families: groups.filter((one) => one.length > 1).sort((a, b) => b.length - a.length || byAge(a[0], b[0])).map((one) => familyOf(one, book, final)),
    strangers: groups.filter((one) => one.length === 1).map(([one]) => one.id),
  };
}

// ---- 1. Who is related

/** Two texts are related if over half the shorter one is in the longer, in stretches of eight words, and it isn't just a letterhead. */
function sameDocument(a, b) {
  if (a.words.length > b.words.length) [a, b] = [b, a];
  if (!a.words.length) return false;
  return covered(a.words, b.runs, 8) >= 0.55 * a.words.length && covered(b.words, a.runs, 8) >= 0.1 * b.words.length;
}

function related(all) {
  const groups = [];
  for (const one of all) {
    const mine = groups.filter((group) => group.some((other) => sameText(one, other) || sameDocument(one, other)));
    for (const group of mine) groups.splice(groups.indexOf(group), 1);
    groups.push([...mine.flat(), one]);
  }
  return groups;
}

const sameText = (a, b) => a.words.length > 0 && a.wordings.length === b.wordings.length && a.wordings.every((one, i) => one === b.wordings[i]);

// ---- 2. Who is older

/** The numbers python-docx puts in every file it makes. They say nothing about who is related to whom. */
const TEMPLATE = new Set(['00B47730', '00034616', '0006063C', '0015074B', '0029639D', '00326F90', '00AA1D8D', '00CB0664', '00FC693F']);

/** All of a's numbers are in b, so b has been through everything a has. If b has more, a is older. */
const heldBy = (a, b) => a.marks.size > 0 && a.marks.size <= b.marks.size && [...a.marks].every((one) => b.marks.has(one));
const outgrown = (a, b) => a.marks.size < b.marks.size && heldBy(a, b);

const time = (date) => Date.parse(date ?? '') || 0;
const when = ({ copy }) => time(copy.saved ?? copy.date);
const numberIn = ({ copy }) => Number(copy.name.match(/\d+(?=\D*$)/)?.[0] ?? 0);

/** What tells two copies' ages apart, best first. Less than nothing means a is older. */
const CLUES = [
  ['saved', (a, b) => (a.copy.saved && b.copy.saved ? when(a) - when(b) : 0)],
  ['date', (a, b) => (when(a) && when(b) && when(a) - when(b)) || (a.copy.date && b.copy.date ? time(a.copy.date) - time(b.copy.date) : 0)],
  ['marks', (a, b) => (b.marks.size > 0) - (a.marks.size > 0)], // the one without any has been through another program since
  ['name', (a, b) => numberIn(a) - numberIn(b)],
  ['guess', (a, b) => a.words.length - b.words.length || a.copy.name.length - b.copy.name.length || (a.copy.name < b.copy.name ? -1 : 1)],
];
const clue = (a, b) => CLUES.find(([, compare]) => compare(a, b));
const byAge = (a, b) => clue(a, b)?.[1](a, b) ?? 0;
const why = (older, newer) => (outgrown(older, newer) ? 'marks' : clue(older, newer)?.[0] ?? 'guess');

/** Dates on files less than an hour apart may only be the order they were downloaded in. */
const isGuess = (older, newer) => {
  const how = why(older, newer);
  return how === 'name' || how === 'guess' || (how === 'date' && Math.abs(time(older.copy.date) - time(newer.copy.date)) < 3600e3);
};

/** Oldest first. The numbers have the first word, then the dates. */
function inOrder(group) {
  const left = [...group].sort(byAge), order = [];
  while (left.length) {
    const next = left.findIndex((one) => !left.some((other) => outgrown(other, one)));
    order.push(...left.splice(next, 1));
  }
  return order;
}

// ---- 3. Who came from whom

/**
 * How unlikely it is that one copy grew straight out of another, in words. Writing the same thing twice by accident is hard
 * and losing something is easy, so words dropped count for less. Every place touched or moved counts a little too.
 */
const difference = ({ wrote, dropped, changed, breaks }) => wrote + dropped / 3 + 3 * (changed.length + breaks);

const WORTH_A_LOOK = 8;

function growTree(order, book) {
  order.forEach((one, r) => {
    one.row = r;
    one.kids = [];
    one.change = { was: [], added: [], cut: [], changed: [], wrote: 0, dropped: 0, breaks: 0 };
    const older = order.slice(0, r);
    one.twinOf = older.find((other) => !other.twinOf && sameText(one, other)) ?? null;
    one.parent = one.twinOf;
    if (one.twinOf) one.change.was = one.wordings.map((_, i) => i);
    if (one.twinOf || !r) return;

    // Of the copies whose numbers are all in this one, the one with the most is its nearest ancestor.
    // Only copies with no numbers at all, from other programs, can still be nearer.
    const single = older.filter((other) => !other.twinOf);
    const nearest = Math.max(0, ...single.filter((other) => heldBy(other, one)).map((other) => other.marks.size));
    const from = nearest ? single.filter((other) => !other.marks.size || (other.marks.size === nearest && heldBy(other, one))) : single;
    // Comparing every word takes a while, so only the copies with the most whole paragraphs in common get it.
    const apart = new Map(from.map((other) => [other, one.distinct.size + other.distinct.size - 2 * [...one.distinct].filter((w) => other.distinct.has(w)).length]));
    const closest = [...from].sort((a, b) => apart.get(a) - apart.get(b)).slice(0, WORTH_A_LOOK);
    let best = Infinity;
    for (const other of from.filter((one) => closest.includes(one))) {
      const change = align(other, one, book);
      if (difference(change) <= best) { // of two that fit equally well, the newer
        best = difference(change);
        one.parent = other;
        one.change = change;
      }
    }
    one.parent.kids.push(one);
  });
}

/** From the first copy to this one. */
const lineTo = (one) => (one ? [...lineTo(one.parent), one] : []);

// ---- 4. Which is the final

const BEATS = 3; // an older line wins if it has three times the words of any newer one
const CLEAR = 2; // the newest line only has to have twice the words of the others for us to be sure
const LITTLE = 10; // words, about a sentence: less than this is a touch-up

/** Follows the longest line of writing below a copy to its end. */
function longest(from) {
  const lines = from.kids.map((kid) => {
    const line = longest(kid);
    return { ...line, wrote: line.wrote + kid.change.wrote, worked: line.worked + difference(kid.change) };
  });
  if (!lines.length) return { end: from, wrote: 0, worked: 0, sure: true, rival: null, close: 0 };
  lines.sort((a, b) => byAge(a.end, b.end));

  const most = Math.max(...lines.map((one) => one.wrote));
  const best = lines.findLast((one) => one.wrote * BEATS > most || most - one.wrote < LITTLE);
  for (const other of lines) {
    if (other === best) continue;
    // An older line has to be far behind. A newer one has to be no more than a touch-up.
    const newer = lines.indexOf(other) > lines.indexOf(best);
    if (newer ? other.worked >= LITTLE : other.wrote * CLEAR > best.wrote) best.sure = false;
    const close = (other.wrote + 1) / (best.wrote + 1);
    if (close > best.close) Object.assign(best, { rival: other.end, close });
  }
  return best;
}

function chooseFinal(order) {
  const { end, sure, rival } = longest(order[0]);
  const { change, parent } = end;
  // Somebody's short version may be the last one written and still not be the one that's meant.
  const shortened = parent && change.dropped > parent.words.length / 3 && change.wrote < change.dropped / 4;
  const guessed = lineTo(end).some((one) => one.parent && isGuess(one.parent, one));
  return { final: end, sure: sure && !shortened && !guessed, rival: rival ?? (shortened ? parent : null) };
}

// ---- 5. What got lost

/** Is this writing in there, whether as it was, split up, or reworded inside a longer paragraph? */
const isIn = (one, { runs, distinct }, { common, relatives }) => covered(one.words, runs) >= INSIDE * one.words.length
  || [...relatives(one)].some((other) => distinct.has(other) && common(one, other, MOSTLY * one.words.length) >= MOSTLY * one.words.length);

/** Six words or more of this rewording are something else in the other copy, so it isn't only a rewording. */
const mixedUp = (one, before, text, common) => covered(one.words, text.runs) - common(one, before) >= FEW;

function findLost(order, final, { threads, byRow }, book) {
  const { common } = book;
  const line = lineTo(final).map((one) => one.row);
  const cells = (thread) => line.map((r) => thread.in[r]).filter(Boolean);
  const everSeen = { distinct: new Set(line.flatMap((r) => order[r].wordings)), runs: new Set(line.flatMap((r) => [...order[r].runs])) };
  const ends = order.filter((one) => !one.twinOf && !one.kids.length && !line.includes(one.row)).sort(byAge).reverse();
  const lost = new Map();

  for (const end of ends) {
    const split = lineTo(end).filter((one) => line.includes(one.row)).at(-1);
    for (const thread of byRow[end.row]) {
      const { at, wording } = thread.in[end.row];
      const now = thread.in[final.row], before = thread.in[split.row];
      if (lost.has(thread) || wording.words.length < FEW) continue;
      if (cells(thread).some((one) => one.wording === wording)) continue; // the final's own line had it, just like this

      const about = { text: wording.text, ...whoWrote(order, thread, wording) };
      if (now && before) {
        const kind = now.wording === before.wording ? 'change' : 'two takes';
        const wrote = wording.words.length - common(wording, before.wording);
        const missing = wording.words.length - Math.max(common(wording, now.wording), covered(wording.words, final.runs));
        if (!missing || wrote < (kind === 'change' ? 1 : FEW)) continue; // a typo put right counts, but not against a newer rewording
        if (mixedUp(wording, before.wording, final, common) || mixedUp(wording, now.wording, final, common) || mixedUp(now.wording, before.wording, split, common)) continue;
        lost.set(thread, { kind, was: now.wording.text, ...about, after: now.at - 1, at: now.at });
      } else if (!cells(thread).length && !isIn(wording, everSeen, book)) {
        lost.set(thread, { kind: 'paragraph', ...about, after: placeFor(at, byRow[end.row], final) });
      }
    }
  }
  const column = (thread) => threads.indexOf(thread);
  return new Map([...lost].sort(([s, a], [t, b]) => a.after - b.after || column(s) - column(t))
    .map(([thread, one]) => [thread, { key: keyOf(one.text), column: column(thread), ...one }]));
}

function whoWrote(order, thread, wording) {
  const [first, ...others] = order.filter((one) => thread.in[one.row]?.wording === wording);
  return { from: first.id, alsoIn: others.map((one) => one.id), by: first.copy.by ?? null, saved: first.copy.saved ?? first.copy.date ?? null };
}

/** After the nearest paragraph above it that the final still has. */
function placeFor(at, threads, final) {
  const places = threads.map((one) => one.in[final.row]?.at);
  const above = places.slice(0, at).findLast((one) => one !== undefined);
  return above ?? (places.slice(at).find((one) => one !== undefined) ?? 0) - 1;
}

function findCut(order, final, threads, book) {
  const line = lineTo(final);
  const cut = new Map();
  for (const [column, thread] of threads.entries()) {
    const last = line.findLastIndex((one) => thread.in[one.row]);
    if (last < 0 || last === line.length - 1) continue;
    const { wording } = thread.in[line[last].row];
    if (wording.words.length < FEW || isIn(wording, final, book)) continue;
    const stillIn = order.filter((one) => thread.in[one.row]).map((one) => one.id);
    cut.set(thread, { key: keyOf(wording.text), column, text: wording.text, by: line[last + 1].id, stillIn });
  }
  return cut;
}

// ---- All together

function familyOf(group, book, overruled) {
  const order = inOrder(group);
  growTree(order, book);
  const chosen = order.find((one) => one.id === overruled);
  const { final, sure, rival } = chosen ? { final: chosen, sure: true, rival: null } : chooseFinal(order);

  const jumper = threadsOf(order.map(({ wordings, parent, change }) => ({ wordings, parent: parent?.row, was: change.was })), book);
  const lost = findLost(order, final, jumper, book);
  const cut = findCut(order, final, jumper.threads, book);
  const steps = ({ change }) => change.added.length + change.cut.length + change.changed.length;
  const total = (list) => list.reduce((sum, one) => sum + steps(one), 0);

  return {
    copies: order.map(({ id, copy, words, twinOf }) => ({
      id, name: copy.name, saved: copy.saved ?? copy.date ?? null, by: copy.by ?? null, saves: copy.saves ?? null, minutes: copy.minutes ?? null,
      words: words.length, paragraphs: copy.paragraphs.length, loud: loudness(copy.name), twinOf: twinOf?.id ?? null,
    })),
    tree: order.map((one) => ({
      id: one.id, from: one.parent?.id ?? null, added: one.change.added.length, cut: one.change.cut.length, changed: one.change.changed.length,
      wrote: one.change.wrote, why: one.parent ? why(one.parent, one) : why(one, order[1]),
    })),
    final: final.id, sure, rival: rival?.id ?? null,
    newest: [...order].sort(byAge).at(-1).id,
    loudest: order.reduce((a, b) => (loudness(b.copy.name) >= loudness(a.copy.name) ? b : a)).id,
    carries: Object.fromEntries(order.map((one) => [one.id, total(lineTo(one))])), changes: total(order),
    lost: [...lost.values()], cut: [...cut.values()],
    knit: knit(order.map((one) => one.id), jumper.threads, (thread) => lost.get(thread)?.kind === 'paragraph', (thread) => cut.has(thread)),
  };
}

/** How hard a name insists. */
export function loudness(name) {
  const bare = name.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ');
  const count = (pattern) => bare.match(pattern)?.length ?? 0;
  return count(/final|real|actual|use this|last|latest|submit|definit|proper/gi) + count(/\bv ?\d+|\(\d+\)/gi) + count(/\b[A-Z]{3,}\b/g) + count(/!/g);
}
