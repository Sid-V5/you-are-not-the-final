// Reads a Word file: its paragraphs, and what it says about itself.

import { unzip } from './zip.js';
import { attribute, every, inside, kid, readXml } from './xml.js';

const MOST = 20 * 1024 * 1024; // of text and markup in one part. War and Peace needs about 6
const MOST_PARAGRAPHS = 50_000;
const reason = (text) => new Error(text);
const REASONS = ['It has a password.', "It's an old .doc file.", "It isn't a Word file.", "It's damaged.", "It's far too big."];

/** See SPEC.md for what comes back. Throws one of the five REASONS. */
export async function readWord(bytes) {
  try {
    const { source, body, styles, about } = await openWord(bytes);
    return {
      paragraphs: paragraphsOf(source, body, styles).map(({ text, heading, bits }) => ({ text, heading, sat: writtenIn(bits) })),
      ...about,
    };
  } catch (error) {
    throw REASONS.includes(error.message) ? error : reason("It's damaged.");
  }
}

/** The pieces that both reading and rescuing need. `everything` also unpacks the pictures and the rest. */
export async function openWord(bytes, everything = false) {
  checkKind(bytes);
  const parts = await unzip(bytes, everything ? undefined : (name) => /\.(xml|rels)$/i.test(name) && !/^(customXml|word\/(theme|media|embeddings))\//.test(name));
  const main = mainPart(parts);
  const folder = main.replace(/[^/]*$/, '');
  const xml = (name) => { const source = decode(parts.get(name)); return { source, tree: readXml(source) }; };
  const { source, tree } = xml(main);
  const body = kid(kid(tree, 'w:document'), 'w:body');
  if (!body) throw reason("It isn't a Word file.");
  return { parts, main, source, tree, body, styles: readStyles(xml(folder + 'styles.xml').tree), about: readAbout(xml, folder) };
}

function checkKind(bytes) {
  const starts = (...start) => start.every((byte, i) => bytes[i] === byte);
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) { // the box Office kept things in before 2007, and still keeps locked files in
    const text = new TextDecoder('utf-16le').decode(bytes.subarray(0, bytes.length & ~1));
    if (text.includes('EncryptedPackage')) throw reason('It has a password.');
    throw reason(text.includes('WordDocument') ? "It's an old .doc file." : "It isn't a Word file.");
  }
  if (!bytes.length) throw reason("It's damaged.");
  if (!starts(0x50, 0x4b)) throw reason("It isn't a Word file.");
}

/** Word nearly always calls it word/document.xml, but the file itself says where it is. */
function mainPart(parts) {
  const links = parts.has('_rels/.rels') ? [...every(readXml(decode(parts.get('_rels/.rels'))), 'Relationship')] : [];
  const link = links.find((one) => /\/officeDocument$/.test(attribute(one, 'Type')));
  const main = attribute(link, 'Target')?.replace(/^\//, '') ?? 'word/document.xml';
  if (!parts.has(main)) throw reason("It isn't a Word file.");
  return main;
}

function decode(bytes = new Uint8Array()) {
  if (bytes.length > MOST) throw reason("It's far too big.");
  const wide = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(wide, { ignoreBOM: true }).decode(bytes);
}

/** What each style is really called. Its short id is in the language of whoever's Word made it. */
function readStyles(tree) {
  const styles = new Map();
  for (const style of every(tree, 'w:style')) {
    styles.set(attribute(style, 'styleId'), {
      name: (attribute(kid(style, 'w:name'), 'val') ?? '').toLowerCase(),
      basedOn: attribute(kid(style, 'w:basedOn'), 'val'),
      ...look(kid(style, 'w:pPr')),
    });
  }
  return styles;
}

const look = (pPr) => ({
  level: attribute(kid(pPr, 'w:outlineLvl'), 'val'),
  list: attribute(kid(kid(pPr, 'w:numPr'), 'w:numId'), 'val'),
});

/** What kind of paragraph this is, asking its style, then the style that one is based on, and so on. */
function kindOf(pPr, styles) {
  let { level, list } = look(pPr);
  let contents = false, title = false;
  let style = styles.get(attribute(kid(pPr, 'w:pStyle'), 'val'));
  for (let deep = 0; style && deep < 10; deep++, style = styles.get(style.basedOn)) {
    level ??= style.level;
    list ??= style.list;
    contents ||= /^toc \d/.test(style.name);
    title ||= /^(title|subtitle|heading \d)$/.test(style.name);
  }
  return { heading: title || (level !== null && Number(level) < 9), list: Boolean(list) && list !== '0', contents };
}

// Deleted text, the second telling of a text box for older programs, and the small print over Chinese and Japanese characters.
const SKIP = new Set(['w:del', 'w:moveFrom', 'mc:Fallback', 'w:rt', 'w:pPr', 'w:rPr']);
const SAME_AS = { 'w:tab': '\t', 'w:br': '\n', 'w:cr': '\n', 'w:noBreakHyphen': '-' };

/** Is this one of Word's numbers for a sitting? Some programs write nothing but noughts. */
const isNumber = (mark) => /^[0-9A-F]{8}$/i.test(mark) && Number.parseInt(mark, 16) > 0;

/** Word numbers every sitting and writes the number on what was typed in it. This is the one most of a paragraph was typed in. */
function writtenIn(bits) {
  const letters = new Map();
  for (const { sat, text } of bits) if (isNumber(sat)) letters.set(sat, (letters.get(sat) ?? 0) + text.length);
  return [...letters].sort((a, b) => b[1] - a[1])[0]?.[0].toUpperCase() ?? null;
}

/** Every paragraph with something in it, in reading order, with the elements it came from. */
export function paragraphsOf(source, body, styles) {
  const found = [];
  let waiting = null; // a paragraph whose end was deleted runs on into the next one

  function walk(node, paragraph, sat = null) {
    for (const one of node.kids) {
      if (SKIP.has(one.name)) continue;
      if (one.name === 'w:p') {
        const pPr = kid(one, 'w:pPr');
        const mine = waiting ?? { text: '', bits: [] };
        waiting = null;
        Object.assign(mine, { node: one, pPr, ...kindOf(pPr, styles) });
        const place = found.push(mine) - 1;
        if (place >= MOST_PARAGRAPHS) throw reason("It's far too big.");
        walk(one, mine, attribute(one, 'rsidRDefault'));
        if (kid(kid(pPr, 'w:rPr'), 'w:del')) waiting = found.splice(place, 1)[0];
      } else {
        const text = one.name === 'w:t' || one.name === 'm:t' ? inside(source, one) : SAME_AS[one.name];
        if (paragraph && text) {
          paragraph.bits.push({ node: one, from: paragraph.text.length, text, sat });
          paragraph.text += text;
        }
        walk(one, paragraph, (one.name === 'w:r' && attribute(one, 'rsidR')) || sat);
      }
    }
  }
  walk(body, null);
  if (waiting) found.push(waiting);

  // A table of contents is only the headings again, so it doesn't count as writing.
  return found.filter((one) => one.text.trim() && !one.contents);
}

function readAbout(xml, folder) {
  const [core, app, settings] = ['docProps/core.xml', 'docProps/app.xml', folder + 'settings.xml'].map(xml);
  const read = ({ source, tree }, name) => {
    const [found] = every(tree, name);
    return found ? inside(source, found).trim() || null : null;
  };
  const count = (part, name) => { const n = parseInt(read(part, name), 10); return Number.isFinite(n) ? n : null; };
  const born = date(read(core, 'dcterms:created'));
  const mark = (node) => (attribute(node, 'val') ?? '').toUpperCase();
  return {
    saved: date(read(core, 'dcterms:modified')),
    born,
    by: read(core, 'cp:lastModifiedBy') ?? read(core, 'dc:creator'),
    saves: count(core, 'cp:revision'),
    minutes: count(app, 'TotalTime'),
    marks: [...new Set([...every(settings.tree, 'w:rsid')].map(mark))].filter(isNumber),
    root: mark([...every(settings.tree, 'w:rsidRoot')][0]) || null,
  };
}

/** python-docx puts this date on every file it makes. It means nothing. */
const NOBODY = '2013-12-23T23:15:00.000Z';

function date(text) {
  const time = new Date(text ?? NaN);
  if (Number.isNaN(+time) || time.getFullYear() < 1990) return null;
  const iso = time.toISOString();
  return iso === NOBODY ? null : iso.replace('.000Z', 'Z');
}
