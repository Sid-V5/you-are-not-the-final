// A visitor's own line: it goes into a Word copy of the speech, Tom's copy goes on top of it,
// Monty roasts the writing within ten seconds, and the engine puts it back into Word as a tracked change.

import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';
import { bigShow } from '../tools/say-toast.mjs';
import { rescue } from '../web/engine/rescue.js';
import { READY_LINES, ROAST_LINES, roastLine, wordCount } from '../web/engine/roast.js';
import { readWord } from '../web/engine/word.js';
import { unzip } from '../web/engine/zip.js';
import { sortOut } from '../web/own.js';
import { loseLine, placeIn } from '../web/toast.js';

const { demo, copies } = await bigShow();
const WEB = new URL('../web/', import.meta.url);
const knownToast = new Set(JSON.parse(await readFile(new URL('toast/index.json', WEB), 'utf8')));
const final = copies.find(({ id }) => id === demo.family.final);
const wordsOf = ({ paragraphs }) => paragraphs.map(({ text }) => text);
const LONG = 'Dan once drove to Leeds, to the wrong Leeds, for a birthday that was the week before, and he still brought a cake and sang for people he had never met in his life';

for (const line of [
  'I have seen Dan cry at three adverts and one sandwich.',
  'He said “never again”, and it’s Tuesday, so that\'s a record & a half.',
  '<img src=x onerror=alert(1)> is what Dan types when he is happy </w:p>',
  'Priya, you deserve a medal 🏅 and a long lie down 🎄',
  'ダンは子犬の写真を見て三回泣いた。',
  'डैन ने शादी से पहले तीन बार अपनी अंगूठी खो दी थी।',
  LONG.slice(0, 160),
  '   too    many   spaces  in  this   one   ',
]) {
  test(`found again: ${line.trim().slice(0, 50)}`, async () => {
    const text = line.trim().replace(/\s+/g, ' ');
    const show = await loseLine(line, demo, copies, { knownToast });
    const { family: { lost: [lost, ...more] }, cues, copies: all } = show;
    assert.deepEqual(more, []);
    assert.deepEqual([lost.text, lost.by, lost.gone, lost.from], [text, 'You', true, 'yours']);
    assert.equal(show.family.final, demo.family.final, 'the same final as in the big show');

    // It really is in none of the files, and with only those to go by nobody would know.
    const today = all.filter(({ gone }) => !gone);
    assert.equal(today.length, 9);
    assert.ok(today.every((copy) => !wordsOf(copy).join('\n').includes(text)));
    assert.deepEqual(sortOut(today).families[0].lost, []);
    assert.ok(cues.some(({ big }) => big === 'Your line is in 0 of these 9 files'));

    // Monty roasts their line by his second spoken line (well inside ten seconds).
    const spoken = cues.filter(({ cue }) => cue === 'say');
    assert.ok(spoken[1].roast, 'second spoken cue is Monty roasting the line');
    assert.equal(spoken[1].who, 'host');
    assert.equal(spoken[1].laugh, true);

    // And in the end it's back, as a change of yours that Word can still take out.
    const mended = await rescue(final.bytes, [lost]);
    const after = wordsOf(await readWord(mended));
    assert.ok(after.includes(text));
    assert.deepEqual(after.filter((one) => one !== text), wordsOf(final));
    const xml = new TextDecoder().decode((await unzip(mended)).get('word/document.xml'));
    assert.equal(xml.match(/<w:ins [^>]*w:author="You" w:date="2026-05-18T/g).length, 2, 'its words, and the end of the paragraph');
  });
}

test('it goes in where Nadia wrote, and the page shows what is above and below', async () => {
  const { over, after, above, below } = placeIn(demo);
  assert.equal(over, demo.family.copies.find(({ name, gone }) => name === 'Best man speech_final.docx' && !gone).id);
  assert.deepEqual([above, below], demo.texts[over].slice(after, after + 2));
  const { texts } = await loseLine('Something with quite enough words in it.', demo, copies, { knownToast });
  assert.equal(texts.yours[after + 1], 'Something with quite enough words in it.');
  assert.equal(placeIn({ ...demo, family: { ...demo.family, copies: demo.family.copies.filter(({ gone }) => !gone) } }), null, 'and there is no such place if nothing was saved over');
});

test('a line that nobody could lose is refused', async () => {
  for (const short of ['', 'Five words are not enough', '. , ! ? ; : -']) await assert.rejects(loseLine(short, demo, copies), /Six words at least/);
  for (const old of ['We met on the first day of school, when he ate my sandwich and blamed a seagull.', 'on their third date he told her he could cook']) {
    await assert.rejects(loseLine(old, demo, copies), /in the speech already/);
  }
});

test('Monty picks the rarest writing joke that fits, across all counted rules', () => {
  const cases = [
    ['DAN NEVER FINAL READS HIS OWN SPEECH', 'caps'],
    ['He literally cooked pasta in a kettle before church.', 'literally'],
    ['Dan forgot the rings twice!! Unbelievable scenes!', 'bangs'],
    ['We thought he learned his lesson after Leeds...', 'ellipsis'],
    ['I do not know him at all', 'shorter-than-name'],
    ['Dan is very brave and keeps turning up late.', 'very'],
    ['Dan drove to Leeds and found the wrong Leeds.', 'repeated'],
    ['Does anybody here know where Dan parked his van?', 'question'],
    ['Congratulations to the happy couple on surviving his cooking.', 'long-word'],
    ['I have seen Dan cry at three adverts and one sandwich.', 'numbers'],
    ['Dan dropped the cake straight onto the patio!', 'bang'],
    ['He said "never again" on Friday morning before lunch.', 'quotes'],
    ['Dan brought forks to soup night.', 'bare-minimum'],
    ['Dan drove all the way across town on a rainy Sunday afternoon because he thought the wedding rehearsal dinner had started an hour earlier.', 'marathon'],
    ['Dan arrived, sat down, dropped his fork, and smiled at the band.', 'clauses'],
    ['Dan wore bright green socks to church.', 'short-punch'],
    ['Dan once tried to iron his shirt while still wearing it on Sunday.', 'tidy'],
  ];
  assert.ok(ROAST_LINES.length >= 15, `expected at least 15 roast jokes, got ${ROAST_LINES.length}`);
  const seen = new Set();
  for (const [text, expected] of cases) {
    const got = roastLine(text, 'Best man speech_final.docx');
    assert.equal(got.id, expected, `expected ${expected} for "${text}", got ${got.id}`);
    assert.ok(got.big && got.small && got.line);
    seen.add(got.id);
  }
  assert.equal(seen.size, cases.length);
  for (const sample of READY_LINES) assert.ok(wordCount(sample) >= 6, sample);
});

test('all recorded toast cues exist on disk and cues contain no broken placeholders', async () => {
  const { cues, voices } = await loseLine(LONG.slice(0, 160), demo, copies, { knownToast });
  const spoken = cues.filter(({ cue }) => cue === 'say');
  assert.deepEqual(spoken.map(({ n }) => n), spoken.map((_, i) => i + 1));
  for (const { n, key, who, text, roast } of spoken) {
    if (key) {
      assert.equal(who, 'yours');
      assert.equal(voices[n], undefined);
    } else if (voices[n]) {
      await access(new URL(voices[n].file, WEB)).catch(() => assert.fail(`Nobody has recorded "${text}". Run tools/say-toast.mjs.`));
    } else {
      assert.ok(roast, `Only unrecorded roast lines may fall back to speakHere: "${text}"`);
    }
  }
  assert.doesNotMatch(JSON.stringify(cues), /undefined|null|NaN|\[object/);
});
