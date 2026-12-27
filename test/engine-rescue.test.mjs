// Putting things back: refuse it all and nothing has changed, accept it all and everything is where it belongs.

import assert from 'node:assert/strict';
import test from 'node:test';
import { rescue } from '../web/engine/rescue.js';
import { readWord } from '../web/engine/word.js';
import { attribute, every, readXml } from '../web/engine/xml.js';
import { unzip } from '../web/engine/zip.js';
import { docx, p } from './engine-files.mjs';
import { changeIds, documentOf, outside, settle } from './engine-tracked.mjs';

const texts = async (bytes) => (await readWord(bytes)).paragraphs.map((one) => one.text);
const lost = (text, after) => ({ kind: 'paragraph', text, after, by: 'Nadia', saved: '2026-05-18T18:05:00Z' });
const change = (was, text, at) => ({ kind: 'change', was, text, at, after: at - 1, by: 'Carol', saved: '2026-05-19T08:30:00.000Z' });

const BODY = p('A title', '<w:pStyle w:val="Heading1"/>') + p('First things first.', '<w:jc w:val="both"/>', '<w:b/><w:sz w:val="22"/>') + '<w:p/>'
  + '<w:p><w:r><w:t>Some </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>bold</w:t></w:r><w:r><w:t xml:space="preserve"> words and a</w:t><w:tab/><w:t>tab.</w:t></w:r></w:p>'
  + p('A list item', '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>')
  + `<w:tbl><w:tr><w:tc>${p('left')}</w:tc><w:tc>${p('right')}</w:tc></w:tr></w:tbl>` + p('The end.') + '<w:sectPr/>';

async function check(body, picks, expected) {
  const before = await docx(body), after = await rescue(before, picks);
  assert.deepEqual(await settle(after, before, false), await texts(before), 'refusing it all');
  assert.deepEqual(await settle(after, before, true), expected, 'accepting it all');

  const [was, is] = [await documentOf(before), await documentOf(after)];
  const old = new Set(changeIds(was));
  const touched = new Set(picks.map((one) => one.at));
  let n = -1; // our numbers leave out empty paragraphs
  const number = [...every(readXml(was), 'w:p')].map((one) => (/<w:t[ >]/.test(was.slice(one.start, one.end)) ? ++n : null));
  const isTouched = (i) => number[i] !== null && touched.has(number[i]);
  assert.equal(outside(is, (id) => !old.has(id), isTouched), outside(was, () => false, isTouched), 'the rest of the page');

  const [a, b] = [await unzip(before), await unzip(after)];
  assert.deepEqual([...a.keys()], [...b.keys()]);
  for (const [name, part] of a) if (name !== 'word/document.xml') assert.deepEqual(b.get(name), part, name);
  assert.equal(new Set(changeIds(is)).size, changeIds(is).length, 'every change has its own number');
  return is;
}

test('paragraphs go in where they belong, in the order they were picked', async () => {
  const xml = await check(BODY, [lost('Two', 1), lost('Three', 1), lost('Zero', -1), lost('Four', 5), lost('Five', 6)],
    ['Zero', 'A title', 'First things first.', 'Two', 'Three', 'Some bold words and a\ttab.', 'A list item', 'left', 'right', 'Four', 'The end.', 'Five']);
  assert.match(xml, /<\/w:tbl><w:p><w:pPr>.*?Four/, 'after the table, not in its last cell');
  assert.equal(xml.match(/w:author="Nadia" w:date="2026-05-18T18:05:00Z"/g).length, 10);
});

test('a paragraph looks like the one above it, but never like a heading, a list or somebody shouting', async () => {
  const look = async (after) => (await check(BODY, [lost('New', after)], (await texts(await docx(BODY))).toSpliced(after + 1, 0, 'New'))).match(/<w:p><w:pPr>(?:(?!<w:p>).)*?New/)[0];
  for (const after of [0, 1]) {
    const xml = await look(after);
    assert.match(xml, /<w:jc w:val="both"\/>.*<w:rPr><w:sz w:val="22"\/><\/w:rPr>/);
    assert.doesNotMatch(xml, /Heading1|<w:b\/>/);
  }
  assert.doesNotMatch(await look(3), /numPr/);
});

test('a better wording changes only the words that differ', async () => {
  const xml = await check(BODY, [change('Some bold words and a\ttab.', 'Some very bold words and no tab. None.', 2)],
    ['A title', 'First things first.', 'Some very bold words and no tab. None.', 'A list item', 'left', 'right', 'The end.']);
  assert.match(xml, /<w:rPr><w:b\/><\/w:rPr><w:t(?: xml:space="preserve")?>bold</, 'bold stays bold');
  assert.doesNotMatch(xml, /<w:delText[^>]*>[^<]*words/);
});

test('if the final has moved on, or two people want the same paragraph, the new wording goes underneath', async () => {
  await check(p('One.') + p('Two is here.'), [change('Something else.', 'A new one.', 0)], ['One.', 'A new one.', 'Two is here.']);
  await check(p('One.') + p('Two is here.'), [change('Two is here.', 'Two is there.', 1), change('Two is here.', 'Two was here.', 1)], ['One.', 'Two is there.', 'Two was here.']);
});

test("somebody else's tracked changes stay theirs", async () => {
  const theirs = '<w:p><w:r><w:t xml:space="preserve">It was </w:t></w:r><w:del w:id="1" w:author="Tom" w:date="2026-01-01T00:00:00Z"><w:r><w:delText>very </w:delText></w:r></w:del>'
    + '<w:ins w:id="2" w:author="Tom" w:date="2026-01-01T00:00:00Z"><w:r><w:t>good and long</w:t></w:r></w:ins><w:bookmarkStart w:id="3" w:name="x"/><w:bookmarkEnd w:id="3"/></w:p>';
  const xml = await check(theirs + p('The end.'), [change('It was good and long', 'It was good and never long', 0), lost('New', 0)], ['It was good and never long', 'New', 'The end.']);
  const nested = [...every(readXml(xml), 'w:ins')].filter((one) => one.up.name === 'w:ins');
  assert.deepEqual(nested, []);
  const ids = [...every(readXml(xml), 'w:bookmarkStart')].map((one) => attribute(one, 'id'));
  assert.ok(!changeIds(xml).includes(ids[0]));
});

test('an empty final, an awkward name and awkward characters', async () => {
  await check('', [lost('Alone', -1)], ['Alone']);
  await check('', [lost('Alone', 7)], ['Alone']);
  const odd = { ...lost('Fish & "chips" <3\nand\tpeas \u0007é😀', 0), by: '"A" & <B>', saved: null };
  assert.match(await check(p('One.'), [odd], ['One.', 'Fish & "chips" <3\nand\tpeas é😀']), /w:author="&quot;A&quot; &amp; &lt;B&gt;"\/>/);
  assert.match(await check(p('One.'), [{ ...odd, by: null }], ['One.', 'Fish & "chips" <3\nand\tpeas é😀']), /w:author="Somebody"/);
});

test('nothing goes in between two paragraphs that share a frame', async () => {
  const framed = (text) => p(text, '<w:framePr w:w="3000" w:hRule="exact"/>');
  await check(framed('Street') + framed('Town') + p('Dear all,'), [lost('New', 0)], ['Street', 'Town', 'New', 'Dear all,']);
});
