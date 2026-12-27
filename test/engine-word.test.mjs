// Reading Word files, and saying plainly why when we can't.

import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { unzip, zip } from '../web/engine/zip.js';
import { readWord } from '../web/engine/word.js';
import { document, docx, p } from './engine-files.mjs';

const texts = async (bytes) => (await readWord(bytes)).paragraphs.map((one) => one.text);
const utf8 = (text) => new TextEncoder().encode(text);

test('a zip comes back as it went in', async () => {
  const parts = new Map([['a.txt', utf8('hello')], ['b/ü.bin', new Uint8Array(100000).map((_, i) => i * 7)], ['empty', new Uint8Array(0)]]);
  assert.deepEqual(await unzip(await zip(parts)), parts);
});

test('what a file says about itself', async () => {
  const word = await readWord(await docx(p('Hello')));
  assert.deepEqual(word, {
    paragraphs: [{ text: 'Hello', heading: false, sat: null }], saved: '2026-05-21T00:47:00Z', born: '2026-05-03T20:14:00Z',
    by: 'Tom', saves: 14, minutes: 95, marks: ['00123456'], root: '00123456',
  });
  const bare = await readWord(await docx(p('Hello'), { 'docProps/core.xml': null, 'docProps/app.xml': null, 'word/settings.xml': null, 'word/styles.xml': null }));
  assert.deepEqual(bare, { paragraphs: [{ text: 'Hello', heading: false, sat: null }], saved: null, born: null, by: null, saves: null, minutes: null, marks: [], root: null });
});

test('headings are known by what their style is based on, in any language', async () => {
  const styles = '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:styleId="berschrift1"><w:name w:val="heading 1"/></w:style>'
    + '<w:style w:styleId="Mine"><w:name w:val="Mine"/><w:basedOn w:val="berschrift1"/></w:style><w:style w:styleId="Verzeichnis1"><w:name w:val="toc 1"/></w:style></w:styles>';
  const word = await readWord(await docx(p('Contents line', '<w:pStyle w:val="Verzeichnis1"/>') + p('A heading', '<w:pStyle w:val="Mine"/>') + p('Not one'), { 'word/styles.xml': styles }));
  assert.deepEqual(word.paragraphs.map(({ text, heading }) => [text, heading]), [['A heading', true], ['Not one', false]]);
});

test('which sitting most of a paragraph was typed in', async () => {
  const run = (text, number) => `<w:r${number ? ` w:rsidR="${number}"` : ''}><w:t xml:space="preserve">${text}</w:t></w:r>`;
  const { paragraphs } = await readWord(await docx([
    `<w:p w:rsidR="00AAAAAA" w:rsidRDefault="00bbbbbb">${run('The number on a paragraph is for its end, and the other one is for its text.')}</w:p>`,
    `<w:p w:rsidR="00AAAAAA" w:rsidRDefault="00BBBBBB">${run('Most of this is old, ')}${run('but not this', '00CCCCCC')}${run(' and it stays old.')}</w:p>`,
    `<w:p w:rsidR="00AAAAAA" w:rsidRDefault="00BBBBBB">${run('Old. ')}${run('Nearly all of it was typed later.', '00CCCCCC')}</w:p>`,
    `<w:p>${run('Nobody knows.')}</w:p>`,
    `<w:p w:rsidR="00000000" w:rsidRDefault="00000000">${run('Another program filled this in with noughts.')}</w:p>`,
  ].join('')));
  assert.deepEqual(paragraphs.map(({ sat }) => sat), ['00BBBBBB', '00BBBBBB', '00CCCCCC', null, null]);
});

test('tracked changes, tables, text boxes, fields and odd characters', async () => {
  const run = (text) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
  const box = (inside) => `<w:p><w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:txbxContent>${inside}</w:txbxContent></mc:Choice><mc:Fallback><w:txbxContent>${inside}</w:txbxContent></mc:Fallback></mc:AlternateContent></w:r></w:p>`;
  assert.deepEqual(await texts(await docx([
    `<w:p>${run('Keep ')}<w:del w:id="1" w:author="A"><w:r><w:delText>gone </w:delText></w:r></w:del><w:ins w:id="2" w:author="A">${run('new')}</w:ins></w:p>`,
    `<w:p><w:pPr><w:rPr><w:del w:id="3" w:author="A"/></w:rPr></w:pPr>${run('One paragraph ')}</w:p><w:p>${run('that used to be two')}</w:p>`,
    `<w:tbl><w:tr><w:tc>${p('left')}</w:tc><w:tc>${p('right')}</w:tc></w:tr></w:tbl>`,
    box(p('in a box')),
    `<w:p>${run('Page ')}<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>PAGE</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${run('3')}</w:p>`,
    p('Fish &amp; chips &lt;3 &#233;&#x1F600;<!-- psst -->'),
    '<w:p><w:r><w:t>a</w:t><w:tab/><w:t>b</w:t><w:br/><w:t>c</w:t></w:r></w:p>', '<w:p/>', p('   '),
  ].join(''))), ['Keep new', 'One paragraph that used to be two', 'left', 'right', 'in a box', 'Page 3', 'Fish & chips <3 é😀', 'a\tb\nc']);
});

test('any prefix will do, or none, and so will the stricter kind of Word file', async () => {
  const other = document(p('Hello')).replaceAll('w:p>', 'ns0:p>').replaceAll('w:r>', 'ns0:r>').replaceAll('w:t', 'ns0:t').replaceAll('w:body', 'ns0:body').replaceAll('w:document', 'ns0:document').replace('xmlns:w', 'xmlns:ns0');
  const none = '<document xmlns="http://purl.oclc.org/ooxml/wordprocessingml/main"><body><p><r><t>Hello</t></r></p></body></document>';
  for (const xml of [other, none]) assert.deepEqual(await texts(await docx('', { 'word/document.xml': xml })), ['Hello'], xml);
});

test('the main part can be called something else', async () => {
  const parts = await unzip(await docx(p('Hello')));
  parts.set('word/document2.xml', parts.get('word/document.xml'));
  parts.delete('word/document.xml');
  parts.set('_rels/.rels', utf8(new TextDecoder().decode(parts.get('_rels/.rels')).replace('word/document.xml', '/word/document2.xml')));
  assert.deepEqual(await texts(await zip(parts)), ['Hello']);
});

test('an empty document has no paragraphs', async () => assert.deepEqual(await texts(await docx('')), []));

test('every bad file gets a plain reason', async () => {
  const good = await docx(p('Hello'));
  const box = (name) => new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Uint8Array(504), ...[...name].flatMap((one) => [one.charCodeAt(0), 0]), 0, 0]);
  const cases = {
    'It has a password.': [box('EncryptedPackage')],
    "It's an old .doc file.": [box('WordDocument')],
    "It isn't a Word file.": [utf8('%PDF-1.7 and so on'), box('Workbook'), utf8('{\\rtf1 hello}'), await zip(new Map([['a.txt', utf8('hi')]])), await docx('', { 'word/document.xml': '<html/>' })],
    "It's damaged.": [new Uint8Array(0), good.slice(0, good.length >> 1), good.slice(0, -10), good.map((byte, i) => (i > 100 && i < 160 ? 0 : byte)), await docx('<w:p><w:r></w:p>')],
  };
  for (const [reason, files] of Object.entries(cases)) for (const file of files) await assert.rejects(readWord(file), { message: reason });
});

test('a zip bomb is refused, even one that lies about its size', async () => {
  const packed = deflateRawSync(new Uint8Array(210 * 1024 * 1024)), name = utf8('word/document.xml');
  for (const claimed of [210 * 1024 * 1024, 1000]) {
    const header = Buffer.alloc(30), entry = Buffer.alloc(46), end = Buffer.alloc(22);
    header.writeUInt32LE(0x04034b50); header.writeUInt16LE(name.length, 26);
    entry.writeUInt32LE(0x02014b50); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(packed.length, 20); entry.writeUInt32LE(claimed, 24); entry.writeUInt16LE(name.length, 28);
    end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 10); end.writeUInt32LE(30 + name.length + packed.length, 16);
    await assert.rejects(readWord(new Uint8Array(Buffer.concat([header, name, packed, entry, name, end]))), { message: "It's far too big." });
  }
});

test('no file can keep it busy for long, however it was made', async () => {
  const many = 100_000;
  const inText = (text) => document(`<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`);
  const cases = {
    'quotes that never end': `<w:document ${'<a "'.repeat(many)}`,
    'tags that never end': '<'.repeat(many * 2),
    'comments that never end': `<w:document>${'<!--'.repeat(many)}`,
    'comments that only look like comments': inText(`<![CDATA[${'<!--'.repeat(many)}]]>`),
    'one very long name': `<w:document><${'a'.repeat(many * 3)}`,
    'names for everything': document(`<w:p ${Array.from({ length: many / 2 }, (_, i) => `xmlns:a${i}="b"`).join(' ')}>${'<w:r xmlns:c="d"/>'.repeat(many / 2)}</w:p>`),
    'very deep': document('<w:p>'.repeat(many) + '</w:p>'.repeat(many)),
    'far too many paragraphs': document(p('a').repeat(many)),
    'far too much of everything': inText('a '.repeat(12 * 1024 * 1024)),
  };
  for (const [name, xml] of Object.entries(cases)) {
    const file = await docx('', { 'word/document.xml': xml });
    const began = performance.now();
    await readWord(file).catch((error) => assert.match(error.message, /^It's (damaged|far too big)\.$/, name));
    const took = performance.now() - began;
    assert.ok(took < 3000, `${name}: ${Math.round(took)} ms`);
  }
});
