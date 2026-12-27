// A small XML reader that remembers where everything was in the source,
// so a change can be spliced in and every other character left alone.

const TAG = /<(?:!--[^]*?--|!\[CDATA\[[^]*?\]\]|\?[^]*?\?|!DOCTYPE[^>]*|(\/?)([^\s\/>!?]+)([^>"']*(?:"[^"]*"[^>"']*|'[^']*'[^>"']*)*))>/g;

// A Word file may call its elements <w:p>, <ns0:p> or just <p>. Here they are always w:p.
const FAMILIAR = [
  [/wordprocessingml(\/2006)?\/main$/, 'w'],
  [/markup-compatibility\/2006$/, 'mc'],
  [/officeDocument(\/2006)?\/math$/, 'm'],
];

/**
 * Turns XML into a tree. In the source, an element runs from `start` to `end`, and what is inside it from `open` to `close`.
 * `tag` is its name as written, `name` the one we know it by, and `raw` its attributes.
 */
export function readXml(source) {
  const root = { name: '', kids: [], start: 0, open: 0, close: source.length, end: source.length, prefixes: {} };
  let here = root;
  for (const match of source.matchAll(TAG)) {
    const [all, closing, tag, raw] = match;
    const start = match.index, open = start + all.length;
    if (!tag) continue; // a comment, or something else with no text in it
    if (closing) {
      if (here.tag !== tag) throw new Error("It's damaged.");
      Object.assign(here, { close: start, end: open });
      here = here.up;
    } else {
      const prefixes = raw.includes('xmlns') ? { ...here.prefixes, ...declared(raw) } : here.prefixes;
      const node = { name: familiar(tag, prefixes), tag, raw, prefixes, up: here, kids: [], start, open, close: open, end: open };
      here.kids.push(node);
      if (!raw.endsWith('/')) here = node;
    }
  }
  if (here !== root) throw new Error("It's damaged.");
  return root;
}

function declared(raw) {
  const found = {};
  for (const [, prefix = '', , address] of raw.matchAll(/xmlns(?::([^\s=]+))?\s*=\s*(["'])(.*?)\2/g)) {
    found[prefix] = FAMILIAR.find(([pattern]) => pattern.test(address))?.[1];
  }
  return found;
}

function familiar(tag, prefixes) {
  const colon = tag.indexOf(':');
  const prefix = prefixes[tag.slice(0, Math.max(colon, 0))];
  return prefix ? `${prefix}:${tag.slice(colon + 1)}` : tag;
}

export const kid = (node, name) => node?.kids.find((one) => one.name === name);

/** Everything called `name`, however deep. */
export function* every(node, name) {
  for (const one of node.kids) {
    if (one.name === name) yield one;
    yield* every(one, name);
  }
}

/** An attribute, whatever its prefix. */
export function attribute(node, name) {
  const found = node?.raw.match(new RegExp(`(?:^|[\\s:])${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`));
  return found ? unescape(found[1] ?? found[2]) : null;
}

export const inside = (source, node) => unescape(source.slice(node.open, node.close).replace(/<!--[^]*?-->/g, ''));

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function unescape(text) {
  return text.replace(/<!\[CDATA\[([^]*?)\]\]>|&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, plain, hex, number, name) => {
    if (plain !== undefined) return plain;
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
