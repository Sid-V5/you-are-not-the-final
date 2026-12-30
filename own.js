// A visitor's own folder. It all happens in this browser, with the same engine the agent uses.
import { familiesOf } from './engine/family.js';
import { guessLines } from './engine/lines.js';
import { questionsFor, writeShow } from './engine/script.js';
import { readWord } from './engine/word.js';
import { unzip, zip } from './engine/zip.js';

const MOST = 60; // files, the same as the agent
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const utf8 = (text) => new TextEncoder().encode(text);
const escXml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Builds a genuine 4-file messy Word folder in-browser (using a real .docx as the OOXML shell) so
 * visitors without .docx files handy can still try the uploaded-folder show + verified mechanical gossip.
 */
export async function sampleMessyCopies(templateBytes) {
  const baseParts = await unzip(templateBytes);
  const makeDoc = (spec) => {
    const parts = new Map(baseParts);
    const body = spec.paragraphs.map(([rsid, text]) => `<w:p w:rsidR="${rsid}" w:rsidRDefault="${rsid}" w:rsidP="${rsid}"><w:r w:rsidR="${rsid}"><w:t xml:space="preserve">${escXml(text)}</w:t></w:r></w:p>`).join('');
    parts.set('word/document.xml', utf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr/></w:body></w:document>`));
    const rsids = spec.sessions.map((id) => `<w:rsid w:val="${id}"/>`).join('');
    parts.set('word/settings.xml', utf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:rsids><w:rsidRoot w:val="${spec.sessions[0]}"/>${rsids}</w:rsids></w:settings>`));
    parts.set('docProps/core.xml', utf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>${escXml(spec.by)}</dc:creator><cp:lastModifiedBy>${escXml(spec.by)}</cp:lastModifiedBy><cp:revision>${spec.saves}</cp:revision><dcterms:created xsi:type="dcterms:W3CDTF">2026-12-20T09:00:00Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${spec.saved}</dcterms:modified></cp:coreProperties>`));
    return zip(parts);
  };
  const shared = [
    ['00A10001', 'We are delighted to submit our proposal for the Autumn Community Festival audio and lighting setup.'],
    ['00A10001', 'The full stage catering and crew budget is £1,200 for the whole weekend event.'],
    ['00A10001', 'Sound check begins at nine in the morning on Saturday beside the main marquee.'],
    ['00A10001', 'Backup generators and rain covers will be stored in the lockup behind the hall.'],
    ['00A10001', 'Please confirm vehicle access passes with the parish clerk before Thursday evening.'],
  ];
  const specs = [
    { id: 'sample-0', name: 'Festival_Proposal_v1.docx', by: 'Priya', saved: '2026-12-20T10:15:00Z', saves: 3, sessions: ['00A10001'], paragraphs: shared },
    {
      id: 'sample-1', name: 'Festival_Proposal_FINAL.docx', by: 'Sam', saved: '2026-12-22T14:30:00Z', saves: 8, sessions: ['00A10001', '00B20002'],
      paragraphs: [
        shared[0],
        ['00B20002', 'The full stage catering and crew budget is £1,850 for the whole weekend event.'],
        shared[2],
        ['00B20002', 'Remember that the council noise curfew is strictly ten thirty at night or they pull the plug.'],
        shared[3],
        shared[4],
      ],
    },
    {
      id: 'sample-2', name: 'Festival_Proposal_FINAL_USE_THIS.docx', by: 'Tom', saved: '2026-12-26T23:45:00Z', saves: 4, sessions: ['00A10001', '00C30003'],
      paragraphs: [
        ['00C30003', 'We are delighted to submit our proposal for the Autumn Community Festival audio & lighting setup.'],
        shared[1],
        shared[2],
        shared[3],
        shared[4],
      ],
    },
    {
      id: 'sample-3', name: 'Document2 (1).docx', by: 'Priya', saved: '2026-12-25T18:00:00Z', saves: 19, sessions: ['00A10001', '00D40004', '00E50005'],
      paragraphs: [
        shared[0],
        ['00D40004', 'The full stage catering and crew budget is £1,850 for the whole weekend event.'],
        shared[2],
        shared[3],
        shared[4],
        ['00D40004', 'All crew members must sign in at the volunteer desk to collect high-visibility wristbands.'],
        ['00E50005', 'Final equipment pack-down finishes by nine on Sunday evening with waste sorted into three bins.'],
      ],
    },
  ];
  return Promise.all(specs.map(async (spec) => {
    const bytes = await makeDoc(spec);
    return { id: spec.id, name: spec.name, date: spec.saved, bytes, ...await readWord(bytes) };
  }));
}

/** Files, and the files inside any folder that was dropped. */
export async function filesFrom(transfer) {
  const found = [];
  async function open(entry) {
    if (entry.isFile) return found.push(await new Promise((done, fail) => entry.file(done, fail)));
    const reader = entry.createReader();
    for (;;) { // a folder comes in pieces of a hundred or so
      const some = await new Promise((done, fail) => reader.readEntries(done, fail));
      if (!some.length) return undefined;
      for (const one of some) await open(one);
    }
  }
  const entries = [...transfer.items].map((item) => item.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return [...transfer.files];
  for (const entry of entries) await open(entry);
  return found;
}

/** Reads Word files: { copies, refused: [{ name, why }] }. Each copy keeps its bytes, to be rescued later. */
export async function readFiles(files) {
  const wanted = [...files].filter(({ name }) => /\.docx?$/i.test(name) && !/^(~\$|\.)/.test(name));
  const refused = wanted.slice(MOST).map(({ name }) => ({ name, why: `Only ${MOST} files fit in the studio.` }));
  const copies = [];
  for (const [i, file] of wanted.slice(0, MOST).entries()) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      copies.push({ id: `file-${i}`, name: file.name, date: new Date(file.lastModified).toISOString(), bytes, ...await readWord(bytes) });
    } catch (error) {
      refused.push({ name: file.name, why: error.message });
    }
  }
  return { copies, refused };
}

/** The Word files behind a recorded show. `read` gives the bytes of one of them. */
export const filesOf = ({ family, strangers, originals }, read) => Promise.all([...family.copies, ...strangers].map(async ({ id, name, gone }) => {
  const bytes = await read(originals[id]);
  return { id, name, gone, bytes, ...await readWord(bytes) };
}));

/** What the engine makes of some copies: { families, strangers, texts }, the biggest family first. */
export function sortOut(copies, final) {
  const { families, strangers: odd } = familiesOf(copies, { final });
  const texts = Object.fromEntries(copies.map(({ id, paragraphs }) => [id, paragraphs.map(({ text }) => text)]));
  const strangers = odd.map((id) => copies.find((copy) => copy.id === id)).filter(({ id }) => texts[id].length).map(({ id, name, by }) => ({ id, name, by }));
  return { families, strangers, texts };
}

/** One show for each family among the copies. `final` is the copy you say it is, if you've overruled us. */
export function showsFrom(copies, final) {
  const { families, strangers, texts } = sortOut(copies, final);
  return families.map((family) => {
    const lines = guessLines(questionsFor({ family, strangers }), texts);
    return { kind: 'yours', family, strangers, texts, zone, voices: {}, speakHere: true, cues: writeShow({ family, strangers, texts, lines, zone, own: true }) };
  });
}

/** The same files with their names dealt out again, so nobody has the one it came with. */
export function shuffled(copies) {
  const names = copies.filter(({ gone }) => !gone).map(({ name }) => name);
  let next = 1 + Math.floor(Math.random() * (names.length - 1));
  return copies.map((copy) => (copy.gone ? copy : { ...copy, name: names[next++ % names.length] }));
}
