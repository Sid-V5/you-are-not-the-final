// Puts lost paragraphs back into the final as tracked changes, so that you say yes or no to each one in Word.
// New pieces are spliced into the source, and every other character stays as it was.

import { diffWords } from './compare.js';
import { openWord, paragraphsOf } from './word.js';
import { attribute, escape, every, kid } from './xml.js';
import { zip } from './zip.js';

/** `picks` are entries from a family's `lost` list. Gives back a new Word file and leaves the old one alone. */
export async function rescue(finalBytes, picks) {
  const { parts, main, source, body, styles } = await openWord(finalBytes, true);
  const paragraphs = paragraphsOf(source, body, styles);
  const original = new TextEncoder().encode(source);
  let prefix; // the file's own name for Word's elements, nearly always w
  for (const one in body.prefixes) if (one && body.prefixes[one] === 'w') prefix ??= one;
  if (!prefix || !same(original, parts.get(main))) throw new Error("It's saved in an unusual way, so nothing can be added to it.");
  const w = `${prefix}:`;
  const stamp = stamper(parts, w);
  const splices = []; // { at, until, text }: put text in place of what is between

  const taken = new Set();
  for (const pick of picks) {
    const target = paragraphs[pick.at];
    const reworded = target && target.text === pick.was && !taken.has(pick.at) && rewordingOf(source, target, pick, w, stamp);
    taken.add(pick.at);
    // Where the old words can't be touched one by one, the new wording goes underneath as a paragraph of its own.
    const after = Math.min(pick.at ?? pick.after, paragraphs.length - 1);
    splices.push(...(reworded || [insertionOf(source, body, paragraphs, after, pick, w, stamp)]));
  }

  const bytes = new TextEncoder().encode(spliced(source, splices));
  return zip(new Map([...parts].map(([name, part]) => [name, name === main ? bytes : part])));
}

const same = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);

function spliced(source, splices) {
  let text = '', done = 0;
  // Two paragraphs going into the same gap stay in the order they were picked.
  for (const one of splices.sort((a, b) => a.at - b.at)) {
    text += source.slice(done, one.at) + one.text;
    done = one.until;
  }
  return text + source.slice(done);
}

/** Who and when, on every change, with a number no other change or bookmark in the file has. */
function stamper(parts, w) {
  const used = new Set();
  for (const [name, part] of parts) {
    if (!/^word\/.*\.xml$/.test(name)) continue;
    for (const [, id] of new TextDecoder().decode(part).matchAll(/[\s:]id\s*=\s*["'](\d+)["']/g)) used.add(Number(id));
  }
  let next = 1;
  return ({ by, saved }) => {
    while (used.has(next)) next++;
    const date = saved ? ` ${w}date="${escape(new Date(saved).toISOString().replace(/\.\d+Z$/, 'Z'))}"` : '';
    return `${w}id="${next++}" ${w}author="${escape(by || 'Somebody')}"${date}`;
  };
}

// ---- A whole paragraph

function insertionOf(source, body, paragraphs, after, pick, w, stamp) {
  const { pPr, rPr } = lookFor(source, paragraphs, after, w);
  const text = `<${w}p><${w}pPr>${pPr}<${w}rPr><${w}ins ${stamp(pick)}/>${rPr}</${w}rPr></${w}pPr>`
    + `<${w}ins ${stamp(pick)}>${runOf(pick.text, rPr, w)}</${w}ins></${w}p>`;
  const at = placeFor(body, paragraphs, after);
  return { at, until: at, text };
}

/** Straight after the paragraph above, but outside a box, table or form that ends there. */
function placeFor(body, paragraphs, after) {
  if (after < 0) {
    let first = paragraphs[0]?.node;
    while (first && first.up !== body) first = first.up;
    return first ? first.start : body.open;
  }
  let node = paragraphs[after].node, last = node;
  const next = paragraphs[after + 1]?.node;
  const holds = (one, other) => other && other.start >= one.start && other.end <= one.end;
  for (let up = node.up; up !== body; up = up.up) {
    if (['w:tbl', 'w:sdt', 'w:p'].includes(up.name) && (up.name === 'w:p' || !holds(up, next))) last = up;
  }
  // Neighbours with a frame around them share it, and anything put in between would break it in two.
  const framed = (one) => one?.name === 'w:p' && kid(kid(one, 'w:pPr'), 'w:framePr');
  const following = (one) => one.up.kids[one.up.kids.indexOf(one) + 1];
  while (framed(last) && framed(following(last))) last = following(last);
  return last.end;
}

const NOT_COPIED = new Set(['w:sectPr', 'w:pPrChange', 'w:rPr', 'w:numPr', 'w:framePr', 'w:pageBreakBefore', 'w:outlineLvl']);

/** The look of the paragraph above it, or of the nearest plain one if that is a heading or part of a list. */
function lookFor(source, paragraphs, after, w) {
  const plain = (one) => one && !one.heading && !one.list;
  const distance = (i) => (i <= after ? after - i : i - after + 0.5);
  const near = paragraphs.map((_, i) => i).filter((i) => plain(paragraphs[i])).sort((a, b) => distance(a) - distance(b))[0];
  const model = paragraphs[near];
  if (!model) return { pPr: '', rPr: '' };
  const pPr = (model.pPr?.kids ?? []).filter((one) => !NOT_COPIED.has(one.name)).map((one) => source.slice(one.start, one.end)).join('');
  return { pPr, rPr: runLook(source, model.bits[0].node.up) };
}

/** How a run of text looks, without any emphasis or changes of its own. */
function runLook(source, run) {
  const skip = new Set(['w:b', 'w:bCs', 'w:i', 'w:iCs', 'w:u', 'w:strike', 'w:highlight', 'w:vanish', 'w:vertAlign', 'w:ins', 'w:del', 'w:moveFrom', 'w:moveTo', 'w:rPrChange']);
  return (kid(run, 'w:rPr')?.kids ?? []).filter((one) => !skip.has(one.name)).map((one) => source.slice(one.start, one.end)).join('');
}

function runOf(text, rPr, w, tag = 't') {
  const pieces = text.split(/([\t\n])/).filter(Boolean).map((one) =>
    (one === '\t' ? `<${w}tab/>` : one === '\n' ? `<${w}br/>` : `<${w}${tag} xml:space="preserve">${escape(one)}</${w}${tag}>`));
  return `<${w}r>${rPr && `<${w}rPr>${rPr}</${w}rPr>`}${pieces.join('')}</${w}r>`;
}

// ---- A few words inside a paragraph

/** Splits the runs that the changes touch, and leaves the others alone. False if there is something in the way. */
function rewordingOf(source, { bits }, pick, w, stamp) {
  const changes = diffWords(pick.was, pick.text);
  const touched = new Map(); // run -> bit -> its changes
  for (const change of changes) {
    const within = bits.filter((bit) => bit.from < change.until && bit.from + bit.text.length > change.from);
    if (!within.length) within.push(bits.findLast((bit) => bit.from < change.from) ?? bits[0]);
    within.forEach((bit, i) => {
      const run = bit.node.up;
      if (!touched.has(run)) touched.set(run, new Map());
      const mine = touched.get(run);
      if (!mine.has(bit)) mine.set(bit, []);
      const end = bit.from + bit.text.length;
      mine.get(bit).push({
        from: Math.max(change.from, bit.from) - bit.from,
        until: Math.min(change.until, end) - bit.from,
        text: i === within.length - 1 ? change.text : '', // the new words go in after the last of the old ones
      });
    });
  }
  const awkward = (run) => run.name !== 'w:r' || run.up.name === 'w:moveTo' || !every(run, 'w:p').next().done; // sums, moves and text boxes
  if ([...touched.keys()].some(awkward)) return false;
  return [...touched].map(([run, mine]) => ({ at: run.start, until: run.end, text: splitRun(source, run, mine, pick, w, stamp) }));
}

function splitRun(source, run, touched, pick, w, stamp) {
  const rPr = kid(run, 'w:rPr');
  const look = rPr ? source.slice(rPr.start, rPr.end) : '';
  const words = (text, tag) => (text ? `<${w}${tag} xml:space="preserve">${escape(text)}</${w}${tag}>` : '');
  const wrap = (inside) => (inside ? `<${run.tag}${run.raw}>${look}${inside}</${run.tag}>` : '');

  let out = '', kept = '', gone = '';
  const flush = () => {
    out += wrap(kept) + (gone && `<${w}del ${stamp(pick)}>${wrap(gone)}</${w}del>`);
    kept = gone = '';
  };
  const keep = (inside) => { if (inside) { if (gone) flush(); kept += inside; } };
  const remove = (inside) => { gone += inside; };
  const insert = (text) => { if (text) { flush(); out += inserted(source, run, runOf(text, bare(source, rPr), w), pick, w, stamp); } };

  for (const one of run.kids) {
    if (one === rPr) continue;
    const xml = source.slice(one.start, one.end);
    const [bit, changes] = [...touched].find(([other]) => other.node === one) ?? [];
    if (!bit) { keep(xml); continue; }
    if (one.name !== 'w:t') { // a tab or a new line, which goes or stays whole
      const goes = changes.some((change) => change.until > change.from);
      if (goes) remove(xml); else keep(xml);
      changes.forEach((change) => insert(change.text));
      continue;
    }
    let at = 0;
    for (const { from, until, text } of changes) {
      keep(words(bit.text.slice(at, from), 't'));
      remove(words(bit.text.slice(from, until), 'delText'));
      insert(text);
      at = until;
    }
    keep(words(bit.text.slice(at), 't'));
  }
  flush();
  return out;
}

/** The look of a run, emphasis and all, without the record of how it used to look. */
const bare = (source, rPr) => (rPr?.kids ?? []).filter((one) => !['w:ins', 'w:del', 'w:rPrChange'].includes(one.name)).map((one) => source.slice(one.start, one.end)).join('');

/** Words added in the middle of somebody else's tracked addition step outside it, so that refusing theirs doesn't refuse ours. */
function inserted(source, run, xml, pick, w, stamp) {
  const ours = `<${w}ins ${stamp(pick)}>${xml}</${w}ins>`;
  const { up } = run;
  if (up.name !== 'w:ins') return ours;
  const by = attribute(up, 'author'), saved = attribute(up, 'date');
  return `</${up.tag}>${ours}<${up.tag} ${stamp({ by, saved })}>`;
}
