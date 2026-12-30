// Compares writing. Everything the family tree knows about text comes from here.

const WORD = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}]+)*/gu;

/** Curly or straight quotes, one space or two: the same wording. */
const plain = (text) => text.normalize('NFKC').replace(/[‘’]/g, "'").replace(/[“”„«»]/g, '"').replace(/\s+/g, ' ').trim();

/** A short name for a text that stays the same from one day to the next. */
export function keyOf(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const letter of plain(text)) {
    a = Math.imul(a ^ letter.codePointAt(0), 2654435761);
    b = Math.imul(b ^ letter.codePointAt(0), 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ b;
  b = Math.imul(b ^ (b >>> 16), 3266489909) ^ a;
  return ((b >>> 0) * 0x200000 + (a >>> 11)).toString(36);
}

/**
 * A notebook for one folder. It gives every wording and every word a number, so that comparing them is quick,
 * and never compares the same two wordings twice.
 */
export function notebook() {
  const wordings = new Map(), numbers = new Map(), compared = new Map(), relations = new Map();
  const number = (word) => numbers.get(word) ?? numbers.set(word, numbers.size + 1).get(word);
  let byPair = null;

  /** The same text always gives the same object. */
  function wording(text) {
    const key = plain(text);
    if (!wordings.has(key)) {
      const words = (key.toLowerCase().match(WORD) ?? []).map(number);
      wordings.set(key, { id: wordings.size, text, words, pairs: new Set(runs(words, 2)), sorted: Uint32Array.from(words).sort() });
    }
    return wordings.get(key);
  }

  /** How many words two wordings have in common, in the same order. Says 0, without counting, if it can't be `least`. */
  function common(p, q, least = 0) {
    if (p === q) return p.words.length;
    if (least && inBoth(p.sorted, q.sorted) < least) return 0;
    if (p.id > q.id) [p, q] = [q, p];
    const key = p.id * 2 ** 26 + q.id;
    if (!compared.has(key)) compared.set(key, inCommon(p.words, q.words));
    return compared.get(key);
  }

  /** Whether half the words of two paragraphs, or some other share, are the same and in the same order. */
  function alike(p, q, share = SAME) {
    const enough = (share * (p.words.length + q.words.length)) / 2;
    return common(p, q, enough) >= enough;
  }

  /**
   * Every wording in the folder that could be alike, because it has two words together in common with this one.
   * Ask only when all the wordings are in.
   */
  function relatives(one) {
    byPair ??= gather(wordings.values());
    if (!relations.has(one)) relations.set(one, new Set([...one.pairs].flatMap((pair) => byPair.get(pair) ?? [])));
    return relations.get(one);
  }

  return { wording, common, alike, relatives };
}

const EVERYWHERE = 100; // "of the" is in every other paragraph, and says nothing

function gather(wordings) {
  const byPair = new Map();
  for (const one of wordings) {
    for (const pair of one.pairs) byPair.has(pair) ? byPair.get(pair).push(one) : byPair.set(pair, [one]);
  }
  for (const [pair, list] of byPair) if (list.length > EVERYWHERE) byPair.delete(pair);
  return byPair;
}

/** How many words are in both of two sorted lists. */
function inBoth(a, b) {
  let n = 0;
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) { n++; i++; j++; } else if (a[i] < b[j]) i++; else j++;
  }
  return n;
}

function inCommon(a, b) {
  let start = 0, end = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  while (end < a.length - start && end < b.length - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  a = a.slice(start, a.length - end);
  b = b.slice(start, b.length - end);
  if (a.length * b.length > 4e6) return start + end + covered(a, runSet(b)); // enormous paragraphs: near enough
  let row = new Uint32Array(b.length + 1);
  for (const word of a) {
    const next = new Uint32Array(b.length + 1);
    for (let j = 0; j < b.length; j++) next[j + 1] = word === b[j] ? row[j] + 1 : Math.max(row[j + 1], next[j]);
    row = next;
  }
  return start + end + row[b.length];
}

/** Every run of `size` words, each as one number. */
function* runs(words, size) {
  for (let i = 0; i + size <= words.length; i++) {
    let run = 0;
    for (let j = i; j < i + size; j++) run = run * 2 ** 17 + words[j];
    yield run;
  }
}

export const runSet = (words) => new Set(runs(words, 3));

/** How many of these words are in a text, counting only stretches of at least `least` words together. */
export function covered(words, text, least = 3) {
  const found = new Uint8Array(words.length + 1);
  let i = 0;
  for (const run of runs(words, 3)) {
    if (text.has(run)) found.fill(1, i, i + 3);
    i++;
  }
  let total = 0, stretch = 0;
  for (const yes of found) {
    if (yes) stretch++;
    else { if (stretch >= least) total += stretch; stretch = 0; }
  }
  return total;
}

const SAME = 0.5; // half the words the same, in the same order
const HINT = 0.25; // only a quarter, or the same first two words, but in the same place
export const INSIDE = 0.75; // three quarters of a paragraph found inside other paragraphs

/**
 * What happened between an older text and a newer one. Both are { wordings, runs }.
 * `was[j]` is the old paragraph that new paragraph j used to be, or undefined if somebody added it.
 */
export function align(older, newer, { common, alike, relatives }) {
  const was = new Array(newer.wordings.length), now = new Array(older.wordings.length);
  const pair = (i, j) => { was[j] = i; now[i] = j; };

  // The same wording, wherever it has moved to.
  const places = new Map();
  older.wordings.forEach((one, i) => places.has(one) ? places.get(one).push(i) : places.set(one, [i]));
  newer.wordings.forEach((one, j) => { if (places.get(one)?.length) pair(places.get(one).shift(), j); });

  // Reworded: the closest pairs first.
  const close = [];
  places.clear();
  older.wordings.forEach((one, i) => { if (now[i] === undefined) places.set(one, i); });
  newer.wordings.forEach((one, j) => {
    if (was[j] !== undefined) return;
    for (const other of relatives(one)) {
      const i = places.get(other);
      if (i === undefined) continue;
      const half = (SAME * (one.words.length + other.words.length)) / 2;
      const nearlyAll = Math.max(5, 0.9 * Math.min(one.words.length, other.words.length)); // it only grew, or was only trimmed
      const least = Math.min(half, nearlyAll);
      const same = common(one, other, least);
      if (same >= least) close.push({ i, j, score: same / half, far: Math.abs(i - j) });
    }
  });
  close.sort((a, b) => b.score - a.score || a.far - b.far || a.j - b.j);
  for (const { i, j } of close) if (now[i] === undefined && was[j] === undefined) pair(i, j);

  // Rewritten almost from scratch, but the only new thing between the same two neighbours as before.
  const hint = (one, other) => alike(one, other, HINT) || (one.words.length > 1 && one.words[0] === other.words[0] && one.words[1] === other.words[1]);
  for (let j = 0; j < was.length; j++) {
    if (was[j] !== undefined) continue;
    const i = j ? was[j - 1] + 1 : 0;
    const next = j + 1 < was.length ? was[j + 1] : now.length;
    if (next === i + 1 && now[i] === undefined && hint(older.wordings[i], newer.wordings[j])) pair(i, j);
  }

  const change = { was, added: [], cut: [], changed: [], wrote: 0, dropped: 0, breaks: 0 };
  newer.wordings.forEach((one, j) => {
    const before = older.wordings[was[j]];
    if (j && was[j] !== was[j - 1] + 1) change.breaks++;
    if (before === one) return;
    const fresh = one.words.length - Math.max(before ? common(one, before) : 0, covered(one.words, older.runs));
    change.wrote += fresh;
    if (before) change.changed.push(j);
    else if (fresh > (1 - INSIDE) * one.words.length) change.added.push(j); // otherwise it was split off another paragraph
  });
  older.wordings.forEach((one, i) => {
    if (newer.wordings[now[i]] === one) return;
    const gone = one.words.length - covered(one.words, newer.runs);
    change.dropped += gone;
    if (now[i] === undefined && gone > (1 - INSIDE) * one.words.length) change.cut.push(i); // otherwise a longer paragraph swallowed it
  });
  return change;
}

/** The changes that turn one text into another, a word at a time: [{ from, until, text }], in places of the old text. */
export function diffWords(before, after) {
  const [a, b] = [before, after].map((text) => text.match(/\s*\S+|\s+$/g) ?? []);
  let start = 0, end = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  while (end < a.length - start && end < b.length - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  const old = a.slice(start, a.length - end), fresh = b.slice(start, b.length - end);
  const small = old.length * fresh.length < 1e6; // for an enormous rewrite, one big change will do

  // left[i][j]: how many words the rests of the two texts still have in common
  const left = [];
  if (small) {
    left.push(...Array.from({ length: old.length + 1 }, () => new Uint16Array(fresh.length + 1)));
    for (let i = old.length - 1; i >= 0; i--) {
      for (let j = fresh.length - 1; j >= 0; j--) left[i][j] = old[i] === fresh[j] ? left[i + 1][j + 1] + 1 : Math.max(left[i + 1][j], left[i][j + 1]);
    }
  }

  const changes = [];
  let at = a.slice(0, start).join('').length, change = null;
  const open = () => { if (!change) changes.push(change = { from: at, until: at, text: '' }); };
  for (let i = 0, j = 0; i < old.length || j < fresh.length;) {
    if (small && i < old.length && j < fresh.length && old[i] === fresh[j]) {
      change = null;
      at += old[i++].length;
      j++;
    } else if (i < old.length && (!small || j === fresh.length || left[i + 1][j] >= left[i][j + 1])) {
      open();
      at += old[i++].length;
      change.until = at;
    } else {
      open();
      change.text += fresh[j++];
    }
  }
  return changes;
}
