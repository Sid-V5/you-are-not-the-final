// Turns demo/speech.mjs into Word files: demo/folder/ is what's in the folder at the end, and demo/saved-over/ is
// what somebody saved over. Run it with: node tools/make-demo.mjs
// The files are made up. The dates, names and session numbers are laid out in them the way Word does it.

import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copies } from '../demo/speech.mjs';
import { diffWords } from '../web/engine/compare.js';
import { escape } from '../web/engine/xml.js';
import { zip } from '../web/engine/zip.js';

const DEMO = fileURLToPath(new URL('../demo/', import.meta.url));

/** What demo/speech.mjs calls a copy, and where its Word file is. */
export const callOf = ({ file, version }) => version ?? file;
export const placeOf = ({ file, version }) => join(DEMO, version ? 'saved-over' : 'folder', file);

/** Eight hex digits starting 00, like Word's, and the same every time we run. */
const sessionNumber = (name, n) => '00' + createHash('sha1').update(`${name} ${n}`).digest('hex').slice(0, 6).toUpperCase();

/** The runs of a paragraph after somebody changed its text: like Word, only the new words get the new number. */
function retyped(runs, text, session) {
  const letters = runs.flatMap((run) => [...run.text].map((letter) => ({ letter, session: run.session })));
  for (const change of diffWords(letters.map((one) => one.letter).join(''), text).reverse()) {
    letters.splice(change.from, change.until - change.from, ...[...change.text].map((letter) => ({ letter, session })));
  }
  const after = [];
  for (const one of letters) {
    if (after.at(-1)?.session === one.session) after.at(-1).text += one.letter;
    else after.push({ text: one.letter, session: one.session });
  }
  return after;
}

/** Plays the edits, so that every copy has its paragraphs, its session numbers and who its parent was. */
export function history(list) {
  const done = new Map();
  for (const copy of list) {
    if (copy.sameAs) { done.set(callOf(copy), { ...done.get(copy.sameAs), file: copy.file }); continue; }
    const parent = done.get(copy.from);
    const sessions = [...(parent?.sessions ?? [])];
    while (sessions.length < copy.saves) sessions.push(sessionNumber(callOf(copy), sessions.length));
    const now = sessions.at(-1);
    let paragraphs = parent ? parent.paragraphs.map((one) => ({ ...one })) : copy.text.map((text) => ({ text, session: now }));
    for (const edit of copy.edits ?? []) {
      const at = paragraphs.findIndex((one) => one.text.startsWith(edit.cut ?? edit.change ?? edit.after));
      if (at < 0) throw new Error(`${callOf(copy)} has no paragraph for ${JSON.stringify(edit)}`);
      if (edit.cut) paragraphs.splice(at, 1);
      if (edit.change) {
        const { text, session, runs = [{ text, session }] } = paragraphs[at];
        paragraphs[at] = { text: edit.text, session, runs: retyped(runs, edit.text, now) };
      }
      if (edit.add) paragraphs.splice(at + 1, 0, { text: edit.add, session: now });
    }
    done.set(callOf(copy), { ...copy, paragraphs, sessions, born: parent?.born ?? before(copy.saved, copy.minutes) });
  }
  return [...done.values()];
}

const before = (time, minutes) => new Date(Date.parse(time) - minutes * 60000).toISOString().replace('.000Z', 'Z');

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006';
const KIND = 'application/vnd.openxmlformats-officedocument';

/** A small but complete Word file. */
export function wordFile({ paragraphs, sessions, by, saved, born, saves, minutes }) {
  const body = paragraphs.map(({ text, session, runs = [{ text, session }], heading }) =>
    `<w:p w:rsidR="${session}" w:rsidRDefault="${session}">${heading ? '<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>' : ''}`
    + runs.map((run) => `<w:r${run.session === session ? '' : ` w:rsidR="${run.session}"`}><w:t xml:space="preserve">${escape(run.text)}</w:t></w:r>`).join('')
    + '</w:p>').join('');
  const parts = {
    '[Content_Types].xml': `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`
      + ['document.main', 'styles', 'settings'].map((one) => `<Override PartName="/word/${one.split('.')[0]}.xml" ContentType="${KIND}.wordprocessingml.${one}+xml"/>`).join('')
      + `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="${KIND}.extended-properties+xml"/></Types>`,
    '_rels/.rels': `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/relationships/officeDocument" Target="word/document.xml"/>`
      + `<Relationship Id="rId2" Type="${PACKAGE}/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${OFFICE}/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`,
    'word/document.xml': `<w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    'word/_rels/document.xml.rels': `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${OFFICE}/relationships/settings" Target="settings.xml"/></Relationships>`,
    'word/styles.xml': `<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="24"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
      + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style></w:styles>',
    'word/settings.xml': `<w:settings ${W}><w:defaultTabStop w:val="720"/><w:rsids><w:rsidRoot w:val="${sessions[0]}"/>${[...sessions].sort().map((one) => `<w:rsid w:val="${one}"/>`).join('')}</w:rsids></w:settings>`,
    'docProps/core.xml': `<cp:coreProperties xmlns:cp="${PACKAGE}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`
      + `<dc:creator>${escape(by)}</dc:creator><cp:lastModifiedBy>${escape(by)}</cp:lastModifiedBy><cp:revision>${saves}</cp:revision><dcterms:created xsi:type="dcterms:W3CDTF">${born}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${saved}</dcterms:modified></cp:coreProperties>`,
    'docProps/app.xml': `<Properties xmlns="${OFFICE}/extended-properties"><TotalTime>${minutes}</TotalTime></Properties>`,
  };
  return zip(new Map(Object.entries(parts).map(([name, xml]) => [name, new TextEncoder().encode(HEAD + xml)])));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const copy of history(copies)) {
    await mkdir(dirname(placeOf(copy)), { recursive: true });
    await writeFile(placeOf(copy), await wordFile(copy));
  }
  console.log(`${copies.length} Word files in ${DEMO}`);
}
