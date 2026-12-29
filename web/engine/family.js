// Works out which copy grew out of which, which one is really the final, and what never reached it.
// SPEC.md has the rules in words, in the same order as they come here.

import { align, covered, INSIDE, keyOf, notebook, runSet } from './compare.js';
import { knit, threadsOf } from './knit.js';

const FEW = 6; // under six words is nothing
const MOSTLY = 0.65; // reworded, but still mostly there

/**
 * Put `final` in to overrule us: that copy is then taken to be the final.
 *
 * A copy with `gone` is a ghost: a version somebody saved over, that is no longer in the folder. It can't be the
 * final, but it can still give back what only it had.
 */
export function familiesOf(copies, { final = null } = {}) {
  const book = notebook();
  const everyone = copies.map((copy) => {
    const wordings = copy.paragraphs.map((one) => book.wording(one.text));
    const words = wordings.flatMap((one) => one.words);
    const marks = new Set((copy.marks ?? []).filter((one) => !TEMPLATE.has(one)));
    const sat = copy.paragraphs.map((one) => (marks.has(one.sat) ? one.sat : null));
    return { copy, id: copy.id, wordings, distinct: new Set(wordings), words, runs: runSet(words), marks, sat };
  });
  // A ghost whose every word is still in the folder has nothing to say, and nor has a ghost with no living relatives.
  const all = everyone.filter((one) => here(one) || !everyone.some((other) => here(other) && sameText(one, other)));
  const groups = related(all).filter((group) => group.some(here));
  return {
    families: groups.filter((one) => one.length > 1).sort((a, b) => b.length - a.length || byAge(a[0], b[0])).map((one) => familyOf(one, book, final)),
    strangers: groups.filter((one) => one.length === 1).map(([one]) => one.id),
  };
}

const here = ({ copy }) => !copy.gone;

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

/**
 * Do two copies' numbers have anything to say about each other? They have to share some. And most of the text they share has to
 * have numbers they share too, or somebody pasted it from one into the other, and then the numbers know nothing about it.
 */
function onTerms(a, b) {
  if (![...a.marks].some((one) => b.marks.has(one))) return false;
  const shared = a.wordings.map((one, at) => (one.words.length >= FEW && b.distinct.has(one) ? a.sat[at] : null)).filter(Boolean);
  return shared.filter((one) => b.marks.has(one)).length * 2 >= shared.length;
}

/**
 * Was paragraph `at` of copy `one` ever in the other copy? The number on it says when it was typed. A copy that has been through that
 * sitting had it once, and one that hasn't never did. Gives null if there's no telling.
 */
const everHad = (other, one, at) => (one.sat[at] && onTerms(one, other) ? other.marks.has(one.sat[at]) : null);

const time = (date) => Date.parse(date ?? '') || 0;
const when = ({ copy }) => time(copy.saved ?? copy.date);
const text = ({ words }) => words.join(' ');

/** What tells two copies' ages apart, best first. Less than nothing means a is older. What they're called is not among it. */
const CLUES = [
  ['saved', (a, b) => (a.copy.saved && b.copy.saved ? when(a) - when(b) : 0)],
  ['date', (a, b) => (when(a) && when(b) && when(a) - when(b)) || (a.copy.date && b.copy.date ? time(a.copy.date) - time(b.copy.date) : 0)],
  ['marks', (a, b) => (b.marks.size > 0) - (a.marks.size > 0)], // the one without any has been through another program since
  ['guess', (a, b) => a.words.length - b.words.length || text(a).localeCompare(text(b), 'en') || (a.id < b.id ? -1 : 1)],
];
const clue = (a, b) => CLUES.find(([, compare]) => compare(a, b));
const byAge = (a, b) => clue(a, b)?.[1](a, b) ?? 0;
const why = (older, newer) => (outgrown(older, newer) ? 'marks' : clue(older, newer)?.[0] ?? 'guess');

/** Dates on files less than an hour apart may only be the order they were downloaded in. */
const isGuess = (older, newer) => {
  const how = why(older, newer);
  return how === 'guess' || (how === 'date' && Math.abs(time(older.copy.date) - time(newer.copy.date)) < 3600e3);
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
    // The nearest one here, but not what this grew out of: both came from something that's gone, and went their own ways.
    one.apart = !nearest && one.marks.size > 0 && one.parent.marks.size > 0 && onTerms(one.parent, one);
    if (one.apart) onlySince(one);
  });
}

/** Between two copies that went their own ways, only what each did since then counts as a change. */
function onlySince(one) {
  const { parent, change } = one;
  const mine = (at) => everHad(parent, one, at) !== true, theirs = (at) => everHad(one, parent, at) !== true;
  change.added = change.added.filter(mine);
  change.cut = change.cut.filter((at) => !theirs(at));
  change.wrote = writtenSince(one, parent);
  change.dropped = change.cut.reduce((sum, at) => sum + parent.wordings[at].words.length, 0);
  if (!parent.parent) parent.change.added = parent.wordings.flatMap((_, at) => (everHad(one, parent, at) === false ? [at] : []));
}

/** How many words of this copy were written after it and the other one went their own ways. */
const writtenSince = (one, other) => one.wordings.reduce((sum, { words }, at) => sum + (everHad(other, one, at) === false ? words.length - covered(words, other.runs) : 0), 0);

/** From the first copy to this one. */
const lineTo = (one) => (one ? [...lineTo(one.parent), one] : []);

/** The copies this one really grew out of, and itself. */
const ancestry = (one) => (one.parent && !one.apart ? [...ancestry(one.parent), one] : [one]);

// ---- 4. Which is the final

const BEATS = 3; // an older line wins if it has three times the work of any newer one in it
const CLEAR = 2; // the newest line only has to have twice the work of the others for us to be sure
const LITTLE = 10; // about a sentence: less than this is a touch-up

/** Somebody's short version may be the last one saved and still not be the one that's meant. */
const isShort = ({ change, parent }) => change.dropped > parent.words.length / 3 && change.wrote < change.dropped / 4;

/** A ghost only leads somewhere if something still here grew out of it. */
const leadsOn = (one) => here(one) || one.kids.some(leadsOn);

/** Follows the longest line of work below a copy to its end. Cutting and moving count too, but making a short version doesn't. */
function longest(from) {
  const kids = from.kids.filter(leadsOn), strays = kids.filter(({ apart }) => apart);
  const own = Math.max(0, ...strays.map((kid) => writtenSince(from, kid)));
  const lines = kids.map((kid) => {
    const line = longest(kid);
    return { ...line, work: line.work + (isShort(kid) ? kid.change.wrote : difference(kid.change)) + (kid.apart ? 0 : own) };
  });
  // If nothing here grew out of this copy, it's the end of a line itself.
  if (here(from) && strays.length && strays.length === kids.length) lines.push({ end: from, work: own, sure: true, rival: null, close: 0 });
  if (!lines.length) return { end: from, work: 0, sure: true, rival: null, close: 0 };
  lines.sort((a, b) => byAge(a.end, b.end));

  const most = Math.max(...lines.map(({ work }) => work));
  const best = lines.findLast(({ work }) => work * BEATS > most || most - work < LITTLE);
  for (const other of lines) {
    if (other === best) continue;
    // An older line has to be far behind. A newer one has to be no more than a touch-up.
    const newer = lines.indexOf(other) > lines.indexOf(best);
    if (newer ? other.work >= LITTLE : other.work * CLEAR > best.work) best.sure = false;
    const close = (other.work + 1) / (best.work + 1);
    if (close > best.close) Object.assign(best, { rival: other.end, close });
  }
  return best;
}

function chooseFinal(order) {
  const { end, sure, rival } = longest(order[0]);
  const shortened = end.parent && !end.apart && isShort(end);
  const guessed = lineTo(end).some((one) => one.parent && isGuess(one.parent, one));
  return { final: end, sure: sure && !shortened && !guessed, rival: rival ?? (shortened ? end.parent : null) };
}

// ---- 5. What got lost

/** Is this writing in there, whether as it was, split up, or reworded inside a longer paragraph? */
const isIn = (one, { runs, distinct }, { common, relatives }) => covered(one.words, runs) >= INSIDE * one.words.length
  || [...relatives(one)].some((other) => distinct.has(other) && common(one, other, MOSTLY * one.words.length) >= MOSTLY * one.words.length);

/** Six words or more of this rewording are something else in the other copy, so it isn't only a rewording. */
const mixedUp = (one, before, text, common) => covered(one.words, text.runs) - common(one, before) >= FEW;

function findLost(order, final, { threads, byRow }, book) {
  const { common } = book;
  const line = ancestry(final).map((one) => one.row);
  const cells = (thread) => line.map((r) => thread.in[r]).filter(Boolean);
  const everSeen = { distinct: new Set(line.flatMap((r) => order[r].wordings)), runs: new Set(line.flatMap((r) => [...order[r].runs])) };
  const grewInto = (one) => one.kids.some((kid) => !kid.apart && (here(kid) || !here(one))); // a ghost takes nothing away from a copy that's still here
  const ends = order.filter((one) => !one.twinOf && !grewInto(one) && !line.includes(one.row)).sort(byAge).reverse();
  const lost = new Map();

  for (const end of ends) {
    const split = lineTo(end).filter((one) => line.includes(one.row)).at(-1); // none, if they came from something that's gone
    for (const thread of byRow[end.row]) {
      const { at, wording } = thread.in[end.row];
      const now = thread.in[final.row], before = split && thread.in[split.row];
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
        const had = everHad(final, end, at);
        if (had || (had === null && !split)) continue; // it was there once, or there's no telling
        lost.set(thread, { kind: 'paragraph', ...about, after: placeFor(at, byRow[end.row], final) });
      }
    }
  }
  const column = (thread) => threads.indexOf(thread);
  // Scope approvals to this document family, so approving boilerplate in one document never carries to an unrelated one.
  const scope = keyOf(order[0].copy.root || order[0].wordings.slice(0, 3).map(({ text }) => text).join('\n'));
  return new Map([...lost].sort(([s, a], [t, b]) => a.after - b.after || column(s) - column(t))
    .map(([thread, one]) => [thread, { key: `${scope}:${keyOf(one.text)}`, column: column(thread), ...one }]));
}

/** The first copy with this wording wrote it. We get it from one that's still here, if there is one. */
function whoWrote(order, thread, wording) {
  const holders = order.filter((one) => thread.in[one.row]?.wording === wording);
  const { copy } = holders[0];
  const from = holders.find(here) ?? holders[0];
  return { from: from.id, ...(from.copy.gone && { gone: true }), alsoIn: holders.filter((one) => one !== from).map((one) => one.id), by: copy.by ?? null, saved: copy.saved ?? copy.date ?? null };
}

/** After the nearest paragraph above it that the final still has. */
function placeFor(at, threads, final) {
  const places = threads.map((one) => one.in[final.row]?.at);
  const above = places.slice(0, at).findLast((one) => one !== undefined);
  return above ?? (places.slice(at).find((one) => one !== undefined) ?? 0) - 1;
}

function findCut(order, final, threads, book) {
  const line = ancestry(final);
  const cut = new Map();
  for (const [column, thread] of threads.entries()) {
    const holders = order.filter((one) => thread.in[one.row]);
    let last = line.findLast((one) => holders.includes(one)), by = line[line.indexOf(last) + 1];
    if (!last) { // the copy that had it is gone, but the number on it says the final's line did have it
      const had = (one) => holders.findLast((other) => everHad(one, other, thread.in[other.row].at));
      by = line.find(had);
      last = by && had(by);
    }
    if (!by) continue;
    const { wording } = thread.in[last.row];
    if (wording.words.length < FEW || isIn(wording, final, book)) continue;
    cut.set(thread, { key: keyOf(wording.text), column, text: wording.text, by: by.id, stillIn: holders.map((one) => one.id) });
  }
  return cut;
}

// ---- All together

function familyOf(group, book, overruled) {
  const order = inOrder(group);
  growTree(order, book);
  const chosen = order.find((one) => one.id === overruled);
  const { final, sure, rival } = chosen ? { final: chosen, sure: true, rival: null } : chooseFinal(order);

  const threaded = threadsOf(order.map(({ wordings, parent, change }) => ({ wordings, parent: parent?.row, was: change.was })), book);
  const lost = findLost(order, final, threaded, book);
  const cut = findCut(order, final, threaded.threads, book);
  const present = order.filter(here);
  const steps = ({ change }) => change.added.length + change.cut.length + change.changed.length;
  const total = (list) => list.reduce((sum, one) => sum + steps(one), 0);

  return {
    copies: order.map(({ id, copy, words, twinOf }) => ({
      id, name: copy.name, saved: copy.saved ?? copy.date ?? null, by: copy.by ?? null, saves: copy.saves ?? null, minutes: copy.minutes ?? null,
      words: words.length, paragraphs: copy.paragraphs.length, loud: loudness(copy.name), twinOf: twinOf?.id ?? null, gone: copy.gone ?? null,
    })),
    tree: order.map((one) => ({
      id: one.id, from: one.parent?.id ?? null, added: one.change.added.length, cut: one.change.cut.length, changed: one.change.changed.length,
      wrote: one.change.wrote, why: one.parent ? why(one.parent, one) : why(one, order[1]), ...(one.apart && { apart: true }),
    })),
    final: final.id, sure, rival: rival?.id ?? null,
    newest: [...present].sort(byAge).at(-1).id,
    loudest: present.reduce((a, b) => (loudness(b.copy.name) >= loudness(a.copy.name) ? b : a)).id,
    carries: Object.fromEntries(order.map((one) => [one.id, total(ancestry(one))])), changes: total(order),
    lost: [...lost.values()], cut: [...cut.values()],
    knit: knit(order.map((one) => one.id), threaded.threads, (thread) => lost.get(thread)?.kind === 'paragraph', (thread) => cut.has(thread)),
  };
}

/** How hard a name insists. */
export function loudness(name) {
  const bare = name.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ');
  const count = (pattern) => bare.match(pattern)?.length ?? 0;
  return count(/final|real|actual|use this|last|latest|submit|definit|proper/gi) + count(/\bv ?\d+|\(\d+\)/gi) + count(/\b[A-Z]{3,}\b/g) + count(/!/g);
}
