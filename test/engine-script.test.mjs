// The running order: who says what. Guests speak only their own words, and nobody says anything twice.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { copies as written } from '../demo/speech.mjs';
import { callOf, placeOf } from '../tools/make-demo.mjs';
import { backchat } from '../web/engine/backchat.js';
import { familiesOf } from '../web/engine/family.js';
import { answersOf, canBeSaid, guessLines, sentencesOf } from '../web/engine/lines.js';
import { questionsFor, writeShow } from '../web/engine/script.js';
import { readWord } from '../web/engine/word.js';
import { dice, KINDS, makeFamily } from './engine-histories.mjs';

const demo = await Promise.all(written.map(async (one) => ({
  id: callOf(one), name: one.file, date: '2026-05-23T09:00:00Z', ...(one.version && { gone: '2026-05-23T09:00:00Z' }), ...await readWord(await readFile(placeOf(one))),
})));

/** The shows about these copies: [{ family, texts, cues, questions }]. */
function shows(copies, more = {}) {
  const texts = Object.fromEntries(copies.map(({ id, paragraphs }) => [id, paragraphs.map(({ text }) => text)]));
  return familiesOf(copies).families.map((family) => {
    const questions = questionsFor({ family });
    return { family, texts, questions, cues: writeShow({ family, texts, lines: guessLines(questions, texts), zone: 'Europe/London', ...more }) };
  });
}
const saying = (cues) => cues.filter(({ cue }) => cue === 'say');
const words = (text) => text.split(/\s+/).length;

/** What has to be true of any show. */
function check({ family, texts, questions, cues }, about) {
  const spoken = saying(cues);
  assert.deepEqual(spoken.map(({ n }) => n), spoken.map((_, i) => i + 1), `${about}: the lines are numbered`);
  const later = [...family.lost, ...family.cut].map(({ column }) => column);
  const rows = Object.fromEntries(family.knit.rows.map(({ id, at }) => [id, at]));
  const heard = new Set();
  for (const { who, text, from, key, when } of spoken) {
    assert.doesNotMatch(text, /undefined|null|NaN|\[object/, about);
    if (!when) assert.ok(!heard.has(text), `${about}: said twice: ${text}`);
    heard.add(text);
    if (who === 'host' || who === 'announcer') continue;
    assert.ok(texts[from.id][from.paragraph].replace(/\s+/g, ' ').includes(text.replace(/\s+/g, ' ')), `${about}: not in the file: ${text}`);
    if (key) assert.ok(later.includes(family.lost.find((one) => one.key === key).column), about);
  }
  // The lost paragraphs that nobody reads out are read when you put them back, as the copy that has them wrote them.
  const threads = cues.filter(({ cue }) => cue === 'thread');
  const aloud = spoken.find(({ key }) => key)?.key;
  assert.deepEqual(threads.map(({ key }) => key), family.lost.map(({ key }) => key).filter((key) => key !== aloud).slice(0, 6), about);
  assert.deepEqual(threads.map(({ n }) => n), threads.map((_, i) => spoken.length + i + 1), `${about}: and those are numbered after the lines`);
  for (const { who, text } of threads) assert.ok(texts[who].includes(text), `${about}: not in the file: ${text}`);
  for (const { id, skip } of questions) assert.deepEqual(skip, later.map((column) => rows[id][column]).filter((one) => one !== null), about);
  return spoken;
}

test("the made-up folder's show: what's coming, the wrong one, the evidence, the ghost, the final, the lost paragraph", () => {
  const [show] = shows(demo, { place: 'Box', woke: { quiet: 6, changed: [{ id: demo.find(({ name }) => /REAL/.test(name)).id, isNew: true }] } });
  const spoken = check(show, 'the demo');
  assert.deepEqual(show.cues.map(({ cue }) => cue).filter((cue) => !['say', 'caption'].includes(cue)),
    ['tease', 'enter', 'verdict', 'titles', 'folder', 'sweater', 'faint', 'enter', 'find', 'verdict', 'reunion', 'ask', 'folder', 'credits', 'thread']);

  const [first] = spoken;
  assert.equal(first.text, 'Tonight: two lost paragraphs!');
  const about = spoken.findIndex(({ text }) => text === 'This row is you. You changed one letter.');
  assert.ok(about > 0, 'he knows how little it was');
  assert.equal(spoken[about + 1].text, 'In a bit that Carol had already cut!');
  assert.ok(show.cues.some(({ cue, big }) => cue === 'caption' && big === 'understading → understanding'));
  assert.ok(show.cues.some(({ cue, big }) => cue === 'caption' && /looked six times/.test(big)));
  assert.ok(show.cues.some(({ cue, fresh }) => cue === 'folder' && fresh));

  // And why it's this one, before anything else about it.
  assert.ok(spoken.some(({ text }) => text === 'Document1 (3)! Nobody even gave you a name, and nearly everything they did is in you.'));

  // The one moment with some feeling in it. Nobody answers back, and it comes before anybody has had enough.
  const read = spoken.findIndex(({ key }) => key);
  assert.match(spoken[read].text, /^Dan, your dad would have loved today/);
  assert.equal(spoken[read + 1].text, 'How do you feel?');
  assert.ok(spoken.slice(0, read).reduce((sum, { text }) => sum + words(text), 0) < 170, 'it takes too long to get there');
  // And nobody has said it, or the other one, before.
  for (const { column } of show.family.lost) {
    for (const { from } of spoken.slice(0, read)) if (from) assert.notEqual(show.family.knit.rows.find(({ id }) => id === from.id).at[column], from.paragraph);
  }
});

test('Monty knows how much the star wrote', () => {
  const says = (word) => {
    const copies = demo.map((one) => ({ ...one, paragraphs: one.paragraphs.map((part) => ({ ...part, text: /REAL/.test(one.name) ? part.text.replace('understanding', word) : part.text })) }));
    return saying(shows(copies)[0].cues).find(({ text }) => text.startsWith('This row is you.')).text.slice(17);
  };
  assert.equal(says('understanding'), 'You changed one letter.');
  assert.equal(says('understaring'), 'You changed one letter.', 'another letter in its place');
  assert.equal(says('undertading'), 'You changed one letter.', 'or one less');
  assert.equal(says('understood'), 'You wrote one word: “understood”.');
  assert.equal(says('quiet understading'), 'You wrote one word: “quiet”.');
  assert.equal(says('patience and love'), 'You wrote three words.');
});

test('with nothing lost there is another guest, and no card', () => {
  const [show] = shows(demo.filter(({ gone }) => !gone), { place: 'Box' });
  const spoken = check(show, 'nothing lost');
  const kinds = show.cues.map(({ cue }) => cue);
  assert.ok(kinds.includes('twin') && !kinds.includes('tease') && !kinds.includes('ask') && !kinds.includes('reunion'));
  assert.match(spoken.at(-1).text, /nobody lost a word/);
});

test('any folder at all: nobody repeats a sentence, and the guests only say what is in them', () => {
  let seed = 9000;
  let count = 0;
  for (const kind of Object.keys(KINDS)) {
    for (let i = 0; i < 12; i++) {
      const random = dice(seed++);
      const { copies } = makeFamily(random, KINDS[kind]);
      const some = i % 3 ? copies.slice(0, 2 + random.upTo(4)) : copies;
      for (const show of shows(some.map((one, n) => ({ ...one, name: random.pick(['report final', 'report_v2', 'Copy of report', 'x', 'FINAL']) + (n || '') + '.docx' })))) {
        check(show, `${kind} ${seed - 1}`);
        count++;
      }
    }
  }
  assert.ok(count > 40, `only ${count} shows`);
});

test('Monty answers what was said', () => {
  const said = [
    ['claim', "I'm the best man, and it says so on the invitation.", 'Of course you are.'],
    ['claim', 'Who should attend?', 'I ask the questions.'],
    ['claim', 'The tenant shall be liable for any damage to the carpet.', 'Did your lawyer write that?'],
    ['claim', 'We leverage a robust framework.', 'And in English?'],
    ['children', 'I was never consulted about the ferret.', 'Nobody ever is.'],
    ['found', 'I have been told to keep this short.', 'You managed that.'],
    ['claim', 'The deposit is £400 and a signed form.', "I didn't ask how much."],
    ['claim', 'The office is closed on Monday.', "I didn't ask when."],
    ['not', 'Results were better than expected!', 'No need to shout.'],
    ['not', 'Unfortunately the pandas were late.', "Sorry isn't a version number."],
    ['claim', 'The method was applied to both of the groups in the same way and in the same order as before.', 'I asked for a yes or a no.'],
    ['twin', 'The method was applied to both of the groups in the same way and in the same order as before.', 'And breathe.'],
    ['claim', 'Table of contents', 'Chatty.'],
    ['claim', 'The shed is behind the house.', "That's not a yes."],
    ['twin', 'The shed is behind the house.', 'Family resemblance.'],
    ['children', 'The shed is behind the house.', 'There, there.'],
    ['not', 'The shed is behind the house.', 'Tell it to the recycle bin.'],
    ['found', 'The shed is behind the house.', 'Next time, shout.'],
  ];
  for (const [kind, answer, reply] of said) assert.equal(backchat(kind, answer), reply, answer);
});

test('he never uses the same one twice in a night, and would sooner say nothing', () => {
  const tonight = new Set();
  const replies = Array.from({ length: 4 }, () => backchat('claim', 'Table of contents?', tonight));
  assert.deepEqual(replies, ['I ask the questions.', 'Chatty.', "That's not a yes.", null]);
});

test('some sentences are not for laughing at', () => {
  const sad = ['My father died in March.', 'The funeral is on Friday.', 'She was diagnosed last year.', 'The victims were never named.', 'He passed away at home.'];
  for (const text of sad) assert.equal(canBeSaid({ text }), false, text);
  assert.equal(canBeSaid({ text: 'The buffet is nearly dead on time.' }), false, 'better safe than sorry');
  assert.equal(canBeSaid({ text: 'The skills section is two pages.' }), true);
  const texts = { a: ['My father died in March. I always knew this was the one.'] };
  assert.deepEqual(answersOf({ id: 'a' }, texts).map(({ text }) => text), ['I always knew this was the one.']);
  assert.equal(guessLines([{ q: 'claim', kind: 'claim', id: 'a' }], texts).claim.n, 1);
});

test('a paragraph with its own moment later on is kept for that moment', () => {
  const texts = { a: ['I kept a secret from everyone.', 'The shed is behind the house.'] };
  const question = { q: 'children', kind: 'children', id: 'a' };
  assert.equal(guessLines([question], texts).children.n, 0);
  assert.equal(guessLines([{ ...question, skip: [0] }], texts).children.n, sentencesOf(texts.a).find(({ paragraph }) => paragraph === 1).n);
});
