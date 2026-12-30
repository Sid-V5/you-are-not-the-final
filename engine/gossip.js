// Mechanically verified drama for a visitor's own uploaded folder:
// finds real contradictions or repeated edits across their drafts, with zero hallucination.
import { diffWords, notebook } from './compare.js';

const WORD = /[a-z][a-z'’-]{4,}/gi;
const NUMBER = /(?:[£$€¥]\s?)?\b\d+(?:[.,]\d+)?(?:%|\b)/g;
const BORING = new Set([
  'about', 'after', 'again', 'could', 'every', 'first', 'found', 'great', 'house', 'never',
  'other', 'place', 'right', 'shall', 'should', 'since', 'small', 'still', 'their', 'there',
  'these', 'thing', 'think', 'those', 'three', 'under', 'until', 'using', 'where', 'which',
  'while', 'without', 'would', 'years', 'draft', 'final', 'document', 'please', 'section',
]);

const tokenBag = (paragraphs) => {
  const counts = new Map();
  for (const text of paragraphs) {
    for (const raw of text.match(WORD) ?? []) {
      const w = raw.toLowerCase();
      if (BORING.has(w)) continue;
      counts.set(w, (counts.get(w) ?? 0) + 1);
    }
  }
  return counts;
};

/**
 * Looks for one funny, mechanically verified contradiction across a family's copies:
 * 1) A number that disagrees between two versions of the same paragraph.
 * 2) A word somebody cut and somebody else brought right back.
 * 3) The word cut most often across the drafts.
 * Returns { id, big, small, line } or null if nothing stands out.
 */
export function findGossip(family, texts) {
  const copies = family.copies.filter(({ gone, twinOf }) => !gone && !twinOf);
  if (copies.length < 2) return null;
  const final = copies.find(({ id }) => id === family.final) ?? copies.at(-1);
  const finalParas = texts[final.id] ?? [];

  // 1. A shifting number in the same paragraph between the final and another copy.
  const book = notebook();
  const finalWordings = finalParas.map((t) => book.wording(t));
  for (const other of [...copies].reverse()) {
    if (other.id === final.id) continue;
    for (const text of texts[other.id] ?? []) {
      const w = book.wording(text);
      if (w.words.length < 6) continue;
      const match = finalWordings.find((fw) => fw.text !== text && book.alike(w, fw, 0.65));
      if (!match) continue;
      const changes = diffWords(text, match.text);
      for (const { from, until, text: added } of changes) {
        const oldNum = text.slice(from, until).match(NUMBER)?.[0];
        const newNum = added.match(NUMBER)?.[0];
        if (oldNum && newNum && oldNum !== newNum) {
          return {
            id: 'number-drift',
            big: `${oldNum} vs ${newNum}`,
            small: `Two drafts can't agree on the same number`,
            line: `One draft says ${oldNum}, and another says ${newNum}. Make your minds up.`,
          };
        }
      }
    }
  }

  // 2. A boomerang word: present in an ancestor, dropped in a child, back again in another copy.
  const bags = new Map(copies.map(({ id }) => [id, tokenBag(texts[id] ?? [])]));
  const byId = new Map(family.tree.map((b) => [b.id, b]));
  for (const branch of family.tree) {
    if (!branch.from || !bags.has(branch.id) || !bags.has(branch.from)) continue;
    const parentBag = bags.get(branch.from);
    const childBag = bags.get(branch.id);
    for (const [word, before] of parentBag) {
      if ((childBag.get(word) ?? 0) >= before) continue;
      const returned = copies.some(({ id }) => id !== branch.from && id !== branch.id && byId.get(id)?.from === branch.id && (bags.get(id)?.get(word) ?? 0) > (childBag.get(word) ?? 0));
      if (returned) {
        return {
          id: 'boomerang',
          big: `“${word}” came back`,
          small: 'Cut in one draft, snuck straight back into the next',
          line: `Somebody took the word “${word}” out, and the next draft put it right back.`,
        };
      }
    }
  }

  // 3. The word cut most often along the tree.
  const cutCounts = new Map();
  for (const branch of family.tree) {
    if (!branch.from || !bags.has(branch.id) || !bags.has(branch.from)) continue;
    const parentBag = bags.get(branch.from);
    const childBag = bags.get(branch.id);
    for (const [word, before] of parentBag) {
      const drop = before - (childBag.get(word) ?? 0);
      if (drop > 0) cutCounts.set(word, (cutCounts.get(word) ?? 0) + drop);
    }
  }
  const top = [...cutCounts.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0];
  if (top) {
    const [word, times] = top;
    return {
      id: 'most-cut',
      big: `Cut ${times} times: “${word}”`,
      small: 'Your most deleted word across these drafts',
      line: `You cut the word “${word}” ${times} times across these drafts. Somebody finally listened.`,
    };
  }

  return null;
}
