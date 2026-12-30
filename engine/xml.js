// A small XML reader that remembers where everything was in the source,
// so a change can be spliced in and every other character left alone.

const DEEPEST = 1000; // Word's own files go a few dozen deep
const damaged = () => new Error("It's damaged.");

// A Word file may call its elements <w:p>, <ns0:p> or just <p>. Here they are always w:p.
const FAMILIAR = [
  [/wordprocessingml(\/2006)?\/main$/, 'w'],
  [/markup-compatibility\/2006$/, 'mc'],
  [/officeDocument(\/2006)?\/math$/, 'm'],
];

/**
 * Turns XML into a tree. In the source, an element runs from `start` to `end`, and what is inside it from `open` to `close`.
 * `tag` is its name as written, `name` the one we know it by, and `raw` its attributes.
 * It goes through the source once, so no file can keep it busy for long.
 */
export function readXml(source) {
  const root = { name: '', kids: [], start: 0, open: 0, close: source.length, end: source.length, prefixes: Object.create(null) };
  let here = root, deep = 0;
  for (let start = source.indexOf('<'), open; start >= 0; start = source.indexOf('<', open)) {
    open = endOf(source, start);
    const first = source[start + 1];
    if (first === '!' || first === '?') continue; // a comment, or something else with no text in it
    const all = source.slice(start + (first === '/' ? 2 : 1), open - 1);
    const [tag] = all.match(/^[^\s\/]*/);
    const raw = all.slice(tag.length);
    if (first === '/') {
      if (here.tag !== tag) throw damaged();
      Object.assign(here, { close: start, end: open });
      here = here.up;
      deep--;
    } else {
      if (!tag || raw.includes('<')) throw damaged();
      const prefixes = raw.includes('xmlns') ? Object.assign(Object.create(here.prefixes), declared(raw)) : here.prefixes;
      const node = { name: familiar(tag, prefixes), tag, raw, prefixes, up: here, kids: [], start, open, close: open, end: open };
      here.kids.push(node);
      if (raw.endsWith('/')) continue;
      here = node;
      if (++deep > DEEPEST) throw damaged();
    }
  }
  if (here !== root) throw damaged();
  return root;
}

/** Just past the end of the tag, or the comment, that starts here. A > inside quotes doesn't end a tag. */
function endOf(source, start) {
  const past = (mark, from) => {
    const at = source.indexOf(mark, from);
    if (at < 0) throw damaged();
    return at + mark.length;
  };
  for (const [opens, closes] of [['<!--', '-->'], ['<![CDATA[', ']]>'], ['<?', '?>'], ['<!', '>']]) {
    if (source.startsWith(opens, start)) return past(closes, start + opens.length);
  }
  const mark = /[>"']/g;
  mark.lastIndex = start;
  for (let found; (found = mark.exec(source)); mark.lastIndex = past(found[0], mark.lastIndex)) {
    if (found[0] === '>') return mark.lastIndex;
  }
  throw damaged();
}

function* attributesOf(raw) {
  const next = /\s*([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;
  for (let found; (found = next.exec(raw));) yield [found[1], found[2] ?? found[3]];
}

function declared(raw) {
  const found = {};
  for (const [name, address] of attributesOf(raw)) {
    if (/^xmlns(:|$)/.test(name)) found[name.slice(6)] = FAMILIAR.find(([pattern]) => pattern.test(address))?.[1];
  }
  return found;
}

function familiar(tag, prefixes) {
  const colon = tag.indexOf(':');
  const prefix = prefixes[tag.slice(0, Math.max(colon, 0))];
  return prefix ? `${prefix}:${tag.slice(colon + 1)}` : tag;
}

export const kid = (node, name) => node?.kids.find((one) => one.name === name);

/** Everything called `name`, however deep, in the order it was written. */
export function* every(node, name) {
  const waiting = node.kids.toReversed();
  for (let one; (one = waiting.pop());) {
    if (one.name === name) yield one;
    for (let i = one.kids.length - 1; i >= 0; i--) waiting.push(one.kids[i]);
  }
}

/** An attribute, whatever its prefix. */
export function attribute(node, name) {
  for (const [called, value] of attributesOf(node?.raw ?? '')) {
    if (called === name || called.endsWith(`:${name}`)) return unescape(value);
  }
  return null;
}

/** The text of an element that has nothing in it but text. */
export const inside = (source, node) => (node.kids.length ? '' : unescape(source.slice(node.open, node.close)));

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function unescape(text) {
  return text.replace(/<!--[^]*?-->|<!\[CDATA\[([^]*?)\]\]>|&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, plain, hex, number, name) => {
    if (all.startsWith('<')) return plain ?? ''; // a comment says nothing
    if (name) return NAMED[name] ?? all;
    const code = parseInt(hex ?? number, hex ? 16 : 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}

/** Safe to put in a file: XML has no room for most control characters, even escaped. */
export function escape(text) {
  return String(text).replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
