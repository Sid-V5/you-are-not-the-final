// A visitor's own line: it goes into a Word copy of the speech, Tom's copy goes on top of it, and the engine has to find it.

import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import test from 'node:test';
import { bigShow } from '../tools/say-toast.mjs';
import { rescue } from '../web/engine/rescue.js';
import { readWord } from '../web/engine/word.js';
import { unzip } from '../web/engine/zip.js';
import { sortOut } from '../web/own.js';
import { loseLine, placeIn } from '../web/toast.js';

const { demo, copies } = await bigShow();
const WEB = new URL('../web/', import.meta.url);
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
    const show = await loseLine(line, demo, copies);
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
  const { texts } = await loseLine('Something with quite enough words in it.', demo, copies);
  assert.equal(texts.yours[after + 1], 'Something with quite enough words in it.');
  assert.equal(placeIn({ ...demo, family: { ...demo.family, copies: demo.family.copies.filter(({ gone }) => !gone) } }), null, 'and there is no such place if nothing was saved over');
});

test('a line that nobody could lose is refused', async () => {
  for (const short of ['', 'Five words are not enough', '. , ! ? ; : -']) await assert.rejects(loseLine(short, demo, copies), /Six words at least/);
  for (const old of ['We met on the first day of school, when he ate my sandwich and blamed a seagull.', 'on their third date he told her he could cook']) {
    await assert.rejects(loseLine(old, demo, copies), /in the speech already/);
  }
});

test('all of it but your own line has been recorded', async () => {
  const { cues, voices } = await loseLine(LONG.slice(0, 160), demo, copies);
  const spoken = cues.filter(({ cue }) => cue === 'say');
  assert.deepEqual(spoken.map(({ n }) => n), spoken.map((_, i) => i + 1));
  for (const { n, key, who, text } of spoken) {
    assert.equal(!voices[n], Boolean(key), text);
    if (key) assert.equal(who, 'yours');
    else await access(new URL(voices[n].file, WEB)).catch(() => assert.fail(`Nobody has recorded "${text}". Run tools/say-toast.mjs.`));
  }
  assert.doesNotMatch(JSON.stringify(cues), /undefined|null|NaN|\[object/);
});
