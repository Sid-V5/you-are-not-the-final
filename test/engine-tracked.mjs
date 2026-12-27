// Does what Word's "Accept All" and "Reject All" do, but only to the changes we made, so the tests can check both.

import { readWord } from '../web/engine/word.js';
import { attribute, every, kid, readXml } from '../web/engine/xml.js';
import { unzip, zip } from '../web/engine/zip.js';

const DOCUMENT = 'word/document.xml';
const CHANGES = ['w:ins', 'w:del'];
export const documentOf = async (bytes) => new TextDecoder('utf-8', { ignoreBOM: true }).decode((await unzip(bytes)).get(DOCUMENT));
export const changeIds = (source) => CHANGES.flatMap((name) => [...every(readXml(source), name)].map((one) => attribute(one, 'id')));

/** The new file with each of our changes accepted or refused. Somebody else's are left as they are. */
export async function settle(bytes, before, accept) {
  const source = await documentOf(bytes);
  const theirs = new Set(changeIds(await documentOf(before)));
  const isOurs = (node) => CHANGES.includes(node.name) && !theirs.has(attribute(node, 'id'));
  const reopened = (node) => node.name === 'w:ins' && [...theirs].length > 0 && isOurs(node) && sameChange(node);
  const originals = new Set([...every(readXml(await documentOf(before)), 'w:ins')].map((one) => `${attribute(one, 'author')} ${attribute(one, 'date')}`));
  const sameChange = (node) => originals.has(`${attribute(node, 'author')} ${attribute(node, 'date')}`); // theirs, split in two by us

  const render = (node) => {
    let text = '', at = node.open;
    for (const one of node.kids) {
      text += source.slice(at, one.start) + settled(one);
      at = one.end;
    }
    return text + source.slice(at, node.close);
  };
  const settled = (one) => {
    const whole = () => source.slice(one.start, one.open) + render(one) + source.slice(one.close, one.end);
    if (one.name === 'w:p') {
      const mark = kid(kid(kid(one, 'w:pPr'), 'w:rPr'), 'w:ins');
      if (!accept && mark && isOurs(mark) && !sameChange(mark)) return '';
    }
    if (!isOurs(one) || reopened(one)) return whole();
    if ((one.name === 'w:ins') === accept) return render(one);
    return '';
  };
  const parts = await unzip(bytes);
  const text = render(readXml(source));
  parts.set(DOCUMENT, new TextEncoder().encode(accept ? text : text.replace(/(<\/?\w+:)delText/g, '$1t')));
  return (await readWord(await zip(parts))).paragraphs.map((one) => one.text);
}

/** The source with our new paragraphs taken out, and the paragraphs we reworded left blank. */
export function outside(source, isOurs, isTouched) {
  let text = '', at = 0, n = -1;
  for (const one of outermost(readXml(source))) {
    const mark = kid(kid(kid(one, 'w:pPr'), 'w:rPr'), 'w:ins');
    const added = mark && isOurs(attribute(mark, 'id'));
    if (!added) n++;
    text += source.slice(at, one.start) + (added ? '' : isTouched(n) ? '[touched]' : source.slice(one.start, one.end));
    at = one.end;
  }
  return text + source.slice(at);
}

function* outermost(node) {
  for (const one of node.kids) if (one.name === 'w:p') yield one; else yield* outermost(one);
}
