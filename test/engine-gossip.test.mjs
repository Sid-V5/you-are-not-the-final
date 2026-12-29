// Mechanically verified gossip for visitors' own uploaded folders: zero hallucination, never alters recorded demos.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { familiesOf } from '../web/engine/family.js';
import { findGossip } from '../web/engine/gossip.js';
import { guessLines } from '../web/engine/lines.js';
import { questionsFor, writeShow } from '../web/engine/script.js';
import { sampleMessyCopies, showsFrom } from '../web/own.js';

const copy = (id, name, saved, paragraphs) => ({
  id,
  name,
  saved,
  date: saved,
  paragraphs: paragraphs.map((text) => ({ text })),
});

function build(copies) {
  const { families: [family] } = familiesOf(copies);
  const texts = Object.fromEntries(copies.map(({ id, paragraphs }) => [id, paragraphs.map(({ text }) => text)]));
  return { family, texts };
}

test('findGossip spots a shifting number (including currency and percentages) in the same paragraph', () => {
  const { family, texts } = build([
    copy('a', 'Budget_v1.docx', '2026-05-01T10:00:00Z', [
      'The village hall catering budget is £1,200 for the whole evening reception.',
      'Please send any dietary notes to Priya before Friday afternoon.',
      'Parking behind the hall is free after six in the evening.',
    ]),
    copy('b', 'Budget_FINAL.docx', '2026-05-02T10:00:00Z', [
      'The village hall catering budget is £1,850 for the whole evening reception.',
      'Please send any dietary notes to Priya before Friday afternoon.',
      'Parking behind the hall is free after six in the evening.',
      'The band starts playing at eight sharp.',
    ]),
  ]);

  const gossip = findGossip(family, texts);
  assert.equal(gossip?.id, 'number-drift');
  assert.equal(gossip.big, '£1,200 vs £1,850');
  assert.match(gossip.line, /£1,200.*£1,850/);

  const pct = build([
    copy('p1', 'Split_v1.docx', '2026-05-01T10:00:00Z', [
      'Our proposal puts 15% of the travel allowance towards train tickets for the speakers.',
      'All hotel receipts must be uploaded to the shared folder within seven days.',
      'Thank you everyone for helping get the schedule sorted out early.',
    ]),
    copy('p2', 'Split_v2.docx', '2026-05-02T10:00:00Z', [
      'Our proposal puts 40% of the travel allowance towards train tickets for the speakers.',
      'All hotel receipts must be uploaded to the shared folder within seven days.',
      'Thank you everyone for helping get the schedule sorted out early.',
      'We have also reserved a quiet room upstairs.',
    ]),
  ]);
  assert.equal(findGossip(pct.family, pct.texts)?.big, '15% vs 40%');
});

test('findGossip spots a boomerang word cut in one draft and restored in the next', () => {
  const { family, texts } = build([
    copy('a', 'Notes_v1.docx', '2026-05-01T10:00:00Z', [
      'We agreed to invite the accordionist for the garden welcome drinks.',
      'Chairs will be set out beside the greenhouse before noon.',
      'Rain jackets stay in the hallway cupboard.',
    ]),
    copy('b', 'Notes_v2.docx', '2026-05-02T10:00:00Z', [
      'We agreed to invite a small trio for the garden welcome drinks.',
      'Chairs will be set out beside the greenhouse before noon.',
      'Rain jackets stay in the hallway cupboard.',
      'Extra lanterns are hanging along the fence.',
    ]),
    copy('c', 'Notes_v3.docx', '2026-05-03T10:00:00Z', [
      'We agreed to invite the accordionist for the garden welcome drinks.',
      'Chairs will be set out beside the greenhouse before noon.',
      'Rain jackets stay in the hallway cupboard.',
      'Extra lanterns are hanging along the fence.',
      'Tea and cake will be served on the terrace.',
    ]),
  ]);

  const gossip = findGossip(family, texts);
  assert.equal(gossip?.id, 'boomerang');
  assert.match(gossip.big, /accordionist/);
  assert.match(gossip.line, /accordionist/);
});

test('findGossip spots the most-cut word across drafts when no number drifts or boomerangs', () => {
  const { family, texts } = build([
    copy('a', 'Pitch_v1.docx', '2026-05-01T10:00:00Z', [
      'Our synergy plan brings real synergy to every regional office team.',
      'Quarterly meetings start on Monday morning in the main conference room.',
      'Lunch is ordered from the bakery down the street.',
    ]),
    copy('b', 'Pitch_v2.docx', '2026-05-02T10:00:00Z', [
      'Our plan brings clear work to every regional office team.',
      'Quarterly meetings start on Monday morning in the main conference room.',
      'Lunch is ordered from the bakery down the street.',
      'Slides should be ready by Friday afternoon.',
    ]),
  ]);

  const gossip = findGossip(family, texts);
  assert.equal(gossip?.id, 'most-cut');
  assert.match(gossip.big, /synergy/);
  assert.match(gossip.line, /synergy/);
});

test('writeShow weaves gossip into visitor-uploaded shows (own: true) without altering recorded shows', () => {
  const { family, texts } = build([
    copy('a', 'Budget_v1.docx', '2026-05-01T10:00:00Z', [
      'The village hall catering budget is £1,200 for the whole evening reception.',
      'Please send any dietary notes to Priya before Friday afternoon.',
      'Parking behind the hall is free after six in the evening.',
    ]),
    copy('b', 'Budget_FINAL.docx', '2026-05-02T10:00:00Z', [
      'The village hall catering budget is £1,850 for the whole evening reception.',
      'Please send any dietary notes to Priya before Friday afternoon.',
      'Parking behind the hall is free after six in the evening.',
      'The band starts playing at eight sharp.',
    ]),
  ]);

  const questions = questionsFor({ family });
  const lines = guessLines(questions, texts);
  const recordedCues = writeShow({ family, texts, lines, zone: 'Europe/London' });
  const ownCues = writeShow({ family, texts, lines, zone: 'Europe/London', own: true });

  assert.ok(!recordedCues.some(({ big }) => big === '£1,200 vs £1,850'));
  assert.ok(ownCues.some(({ cue, big }) => cue === 'caption' && big === '£1,200 vs £1,850'));
  assert.ok(ownCues.some(({ cue, who, text, laugh }) => cue === 'say' && who === 'host' && laugh && text.includes('£1,850')));
});

test('sampleMessyCopies builds 4 valid .docx files in-browser with verified gossip and a lost paragraph', async () => {
  const demo = JSON.parse(await readFile(new URL('../web/recorded/episode.json', import.meta.url), 'utf8'));
  const firstOriginal = Object.values(demo.originals)[0];
  const templateBytes = new Uint8Array(await readFile(new URL(`../web/recorded/${firstOriginal}`, import.meta.url)));

  const copies = await sampleMessyCopies(templateBytes);
  assert.equal(copies.length, 4);
  const [show] = showsFrom(copies);
  assert.ok(show, 'produces a family show');
  assert.equal(show.family.copies.find(({ id }) => id === show.family.final).name, 'Document2 (1).docx');
  assert.ok(show.family.lost.some(({ text }) => /council noise curfew/i.test(text)));
  assert.ok(show.cues.some(({ cue, big }) => cue === 'caption' && big === '£1,200 vs £1,850'));
});
