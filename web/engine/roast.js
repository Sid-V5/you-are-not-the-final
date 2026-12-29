// Monty makes fun of the visitor's own line, only from things code can count.
// Every joke teases the writing, never the person. Rarest rule that fits wins.
import { notebook } from './compare.js';

export const FEWEST = 6;

const WORD_TEXT = /[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu;
const NUMBER_WORDS = /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|first|second|third|twice|once)\b/gi;
const BORING = new Set([
  'that', 'this', 'with', 'from', 'they', 'them', 'their', 'there', 'have', 'been', 'were', 'what', 'when',
  'where', 'which', 'about', 'would', 'could', 'should', 'into', 'just', 'like', 'some', 'more', 'very',
  'than', 'then', 'only', 'also', 'will', 'your', 'ours', 'mine', 'still', 'here', 'even', 'much', 'most',
]);

/** "a 9-word" or "an 11-word" (and 8, 18, 80-89). */
const aWord = (n) => `${n === 8 || n === 11 || n === 18 || (n >= 80 && n <= 89) ? 'an' : 'a'} ${n}-word`;

/** Words counted the exact way the engine counts them. */
export const wordCount = (text) => notebook().wording(String(text ?? '')).words.length;

/** Ready-made lines for one-click play, each written to trigger a different joke. */
export const READY_LINES = [
  'I have seen Dan cry at three adverts and one sandwich.',
  'Dan literally tried to microwave a whole foil tray of lasagne twice.',
  'Congratulations on surviving eleven years of Dan singing in the shower!',
  'He said "never again" on Friday, then did the exact same thing on Sunday.',
  'Dan is very loyal, very stubborn, and still owes me forty pounds.',
  'Does anybody here actually remember why Dan was banned from bowling?',
];

const RULES = [
  {
    id: 'caps',
    line: "All capitals. Shouting doesn't make it the final either.",
    match({ tokens }) {
      const loud = tokens.filter((word) => word.length >= 3 && /^[A-Z]+$/.test(word) && word !== word.toLowerCase());
      return loud.length >= 2 && {
        big: `ALL CAPS: “${loud.slice(0, 2).join('”, “')}”`,
        small: 'Shouting inside a Word document',
      };
    },
  },
  {
    id: 'literally',
    line: 'Literally? Literally nobody in that church is going to believe you.',
    match({ text, count }) {
      return /\bliterally\b/i.test(text) && {
        big: 'Spotted: “literally”',
        small: `${count} words, and one of them is doing heavy lifting`,
      };
    },
  },
  {
    id: 'bangs',
    line: "More than one exclamation mark! Calm down, it's a speech, not a fire alarm.",
    match({ text, count }) {
      const bangs = (text.match(/!/g) ?? []).length;
      return bangs >= 2 && {
        big: `${bangs} exclamation marks`,
        small: `Packed into one ${count}-word sentence`,
      };
    },
  },
  {
    id: 'ellipsis',
    line: 'Dot, dot, dot. Even your sentence gave up halfway through.',
    match({ text, count }) {
      return /\.{3}|…/.test(text) && {
        big: 'Trailing off with “…”',
        small: `${count} words, and a dramatic pause`,
      };
    },
  },
  {
    id: 'shorter-than-name',
    line: 'Your whole line is shorter than the name of the file it got lost in.',
    match({ text, filename }) {
      return filename && text.length < filename.length && {
        big: `${text.length} letters long`,
        small: `Shorter than “${filename}” (${filename.length} letters)`,
      };
    },
  },
  {
    id: 'very',
    line: "You put 'very' in there. Your old English teacher is watching this.",
    match({ text, count }) {
      const times = (text.match(/\bvery\b/gi) ?? []).length;
      return times > 0 && {
        big: times > 1 ? `Spotted “very” ${times} times` : 'Spotted: “very”',
        small: `${count} words, and an adverb working overtime`,
      };
    },
  },
  {
    id: 'repeated',
    line: 'You used the same word twice in one sentence. Really committed to it.',
    match({ tokens, count }) {
      const seen = new Map();
      for (const raw of tokens) {
        const key = raw.toLowerCase().replace(/^'+|'+$/g, '');
        if (key.length < 4 || BORING.has(key)) continue;
        const entry = seen.get(key) ?? { word: raw, times: 0 };
        entry.times++;
        seen.set(key, entry);
      }
      const dup = [...seen.values()].filter(({ times }) => times >= 2).sort((a, b) => b.times - a.times || b.word.length - a.word.length)[0];
      return dup && {
        big: `“${dup.word}” — used ${dup.times} times`,
        small: `In one sentence of ${count} words`,
      };
    },
  },
  {
    id: 'question',
    line: "A question in a wedding speech? Bold. Nobody's putting their hand up.",
    match({ text, count }) {
      return text.includes('?') && {
        big: 'A question in a wedding speech',
        small: `${count} words, zero hands raised`,
      };
    },
  },
  {
    id: 'long-word',
    line: "A big fancy word in a best man's speech. Showing off for the vicar.",
    match({ longest, count }) {
      return longest && longest.length >= 11 && {
        big: `“${longest}” — ${longest.length} letters`,
        small: `Longest word in your ${count}-word line`,
      };
    },
  },
  {
    id: 'numbers',
    line: 'Exact numbers. Always the sign of a completely true story.',
    match({ text, count }) {
      const digits = text.match(/\d+(?:[.,]\d+)?/g) ?? [];
      const words = text.match(NUMBER_WORDS) ?? [];
      const found = [...digits, ...words];
      return (digits.length >= 1 || words.length >= 2) && {
        big: `Exact number${found.length === 1 ? '' : 's'}: ${found.slice(0, 3).join(', ')}`,
        small: `Suspiciously specific for ${aWord(count)} line`,
      };
    },
  },
  {
    id: 'bang',
    line: 'An exclamation mark! You really wanted that one read out loud.',
    match({ text, count }) {
      return text.includes('!') && {
        big: 'One exclamation mark!',
        small: `${count} words, delivered at full volume`,
      };
    },
  },
  {
    id: 'quotes',
    line: 'Quotation marks. Bringing receipts to a wedding toast.',
    match({ text, count }) {
      return /["“”]/.test(text) && {
        big: 'Direct quote inside a speech',
        small: `${count} words, with witnesses`,
      };
    },
  },
  {
    id: 'bare-minimum',
    line: 'Six words. You stepped right over the line and put the pen down.',
    match({ count }) {
      return count === FEWEST && {
        big: `Exactly ${FEWEST} words`,
        small: `The minimum was ${FEWEST}`,
      };
    },
  },
  {
    id: 'marathon',
    line: "That's a lot of words for one line. Somebody get the best man a chair.",
    match({ count, longest }) {
      return count >= 22 && {
        big: `${count} words in one breath`,
        small: longest ? `Longest word: “${longest}” (${longest.length} letters)` : 'Hope the microphone holds up',
      };
    },
  },
  {
    id: 'clauses',
    line: 'All those clauses. Even the stapler had to stop for breath.',
    match({ text, count }) {
      const commas = (text.match(/,/g) ?? []).length;
      return (commas >= 3 || /[;—]|\s-\s/.test(text)) && {
        big: 'Punctuation workout',
        small: `${count} words, taking the scenic route`,
      };
    },
  },
  {
    id: 'short-punch',
    line: 'Short, punchy, and Tom still managed to flatten it.',
    match({ count, longest, filename }) {
      return count <= 9 && {
        big: longest ? `${count} words · longest: “${longest}”` : `${count} words`,
        small: filename ? `Lost in ${filename}, found by code` : 'Found by code, not by luck',
      };
    },
  },
  {
    id: 'tidy',
    line: 'Nice tidy sentence. Almost too tidy for this folder.',
    match({ count, longest, filename }) {
      return {
        big: longest ? `${count} words · longest: “${longest}”` : `${count} words`,
        small: filename ? `Lost in ${filename}, found by code` : 'Found by code, not by luck',
      };
    },
  },
];

/** Every fixed roast line Monty can say, so tools/say-toast.mjs can record them all. */
export const ROAST_LINES = RULES.map(({ line }) => line);

/** Picks the rarest writing joke that fits `text`. Gives { id, big, small, line }. */
export function roastLine(raw, filename = '') {
  const text = String(raw ?? '').replace(/[\s\p{Cc}]+/gu, ' ').trim();
  const tokens = text.match(WORD_TEXT) ?? [];
  const count = wordCount(text);
  const longest = [...tokens].sort((a, b) => b.length - a.length)[0] ?? '';
  const info = { text, tokens, count, longest, filename };
  for (const rule of RULES) {
    const hit = rule.match(info);
    if (hit) return { id: rule.id, line: rule.line, ...hit };
  }
  const last = RULES.at(-1);
  return { id: last.id, line: last.line, ...last.match(info) };
}
