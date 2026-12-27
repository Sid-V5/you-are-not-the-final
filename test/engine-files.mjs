// Small Word files for the tests, made from whatever is inside <w:body>.

import { unzip, zip } from '../web/engine/zip.js';
import { wordFile } from '../tools/make-demo.mjs';

const utf8 = (text) => new TextEncoder().encode(text);
const blank = { paragraphs: [], sessions: ['00123456'], by: 'Tom', saved: '2026-05-21T00:47:00Z', born: '2026-05-03T20:14:00Z', saves: 14, minutes: 95 };

export const document = (body) => `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><w:body>${body}</w:body></w:document>`;

/** `parts` adds or replaces files inside it. Null takes one away. */
export async function docx(body, parts = {}) {
  const all = await unzip(await wordFile(blank));
  for (const [name, text] of Object.entries({ 'word/document.xml': document(body), ...parts })) {
    if (text === null) all.delete(name); else all.set(name, utf8(text));
  }
  return zip(all);
}

export const p = (text, look = '', run = '') => `<w:p>${look && `<w:pPr>${look}</w:pPr>`}<w:r>${run && `<w:rPr>${run}</w:rPr>`}<w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
