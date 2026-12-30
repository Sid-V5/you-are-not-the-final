// For anybody without a messy folder. A line of yours goes into the made-up speech, Tom saves his copy on top of it, and
// the show has to find it again. The Word files are real ones, and so is the engine. All of it happens in this browser.
import { keyOf } from './engine/compare.js';
import { rescue } from './engine/rescue.js';
import { FEWEST, READY_LINES, ROAST_LINES, roastLine, wordCount } from './engine/roast.js';
import { writeLoss } from './engine/script.js';
import { readWord } from './engine/word.js';
import { sortOut } from './own.js';

export { FEWEST, READY_LINES, ROAST_LINES, roastLine, wordCount };

/** Where your line goes: into the version that was saved over in the big show, in the place of what Nadia wrote. Null if there's none. */
export function placeIn({ family, texts }) {
  const taken = family.copies.find(({ gone }) => gone);
  if (!taken) return null;
  const over = family.copies.find(({ name, gone }) => !gone && name === taken.name);
  const after = texts[taken.id].findIndex((text) => !texts[over.id].includes(text)) - 1;
  return { name: over.name, taken: taken.id, over: over.id, after, above: texts[over.id][after], below: texts[over.id][after + 1] };
}

/**
 * `demo` is the big show and `copies` are its Word files. `knownToast` is an optional Set of pre-recorded `toast/` keys;
 * if omitted, all fixed lines map to `toast/KEY.mp3` (and stage.js falls back to browser speech if an MP3 isn't there yet).
 */
export async function loseLine(line, demo, copies, { knownToast = null } = {}) {
  const text = line.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  if (wordCount(text) < FEWEST) throw new Error('Six words at least, please. Nobody misses a short one.');
  const place = placeIn(demo);
  const [taken, over] = [place.taken, place.over].map((id) => copies.find((one) => one.id === id));
  const about = { by: 'You', saved: taken.saved };
  const bytes = await rescue(over.bytes, [{ kind: 'paragraph', text, after: place.after, ...about }]);
  const mine = { ...await readWord(bytes), ...about, id: 'yours', name: taken.name, gone: taken.gone, bytes };

  const all = [...copies.filter((one) => one !== taken), mine];
  const { families: [family], strangers, texts } = sortOut(all);
  if (family.lost.length !== 1 || family.lost[0].kind !== 'paragraph' || family.lost[0].text !== text) throw new Error('That’s in the speech already. Write something only you would.');

  const { text: feels, from } = demo.cues.find(({ who, mood }) => who === demo.family.final && mood === 'cry');
  const cues = writeLoss({ family, strangers, texts, zone: demo.zone, mine: mine.id, over: over.id, feels: { text: feels, paragraph: from.paragraph } });
  // Recorded lines from the big show or web/toast/ use Deepgram voices; anything unrecorded falls back cleanly to speakHere.
  const recorded = new Map(demo.cues.filter(({ n }) => demo.voices[n]).map((cue) => [cue.text, demo.base + demo.voices[cue.n].file]));
  const voices = Object.fromEntries(cues.filter(({ n, key }) => n && !key).flatMap((cue) => {
    const big = recorded.get(cue.text);
    if (big) return [[cue.n, { file: big }]];
    const hash = keyOf(cue.text);
    if (!knownToast || knownToast.has(hash)) return [[cue.n, { file: `toast/${hash}.mp3` }]];
    return [];
  }));
  return { kind: 'toast', base: '', family, strangers, texts, zone: demo.zone, voices, speakHere: true, cues, copies: all };
}
