// What the guests can say. They may only answer in sentences that are really in them.

const LONGEST = 22; // words. Anything longer isn't an answer, it's a speech

const split = typeof Intl.Segmenter === 'function'
  ? (text) => [...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text)].map(({ segment }) => segment)
  : (text) => text.match(/[^.!?]+(?:[.!?]+["”’')\]]*|$)/g) ?? [];

const words = (text) => text.split(/\s+/).filter(Boolean).length;

/**
 * Every sentence of a copy, numbered from 0. `texts` is the text of its paragraphs. A very short sentence
 * keeps the one after it: "I'm not crying. It's the lighting in here." only works as a pair.
 */
export function sentencesOf(texts) {
  const all = [];
  texts.forEach((text, paragraph) => {
    let open = null; // a short sentence waiting for the next one
    for (const part of split(text)) {
      const sentence = part.replace(/\s+/g, ' ').trim();
      if (!/\p{L}/u.test(sentence)) {
        if (sentence) open = null; // something was said in between, such as a price
        continue;
      }
      if (open && words(sentence) <= 8) {
        open.text += ` ${sentence}`;
        open = null;
        continue;
      }
      const one = { n: all.length, text: sentence, paragraph };
      all.push(one);
      open = words(sentence) <= 4 ? one : null;
    }
  });
  return all;
}

export const canBeSaid = ({ text }) => words(text) >= 2 && words(text) <= LONGEST;

// With no model to choose, look for a sentence that sounds like an answer.
const SOUNDS_LIKE = {
  claim: /\b(best|everyone|always|clearly|certain|of course|yes|proud|successful|important|invitation|says so|I am|I'm)\b/gi,
  twin: /\b(apart|same|both|nobody|never|again|similar|copy|identical|duplicate|sorry)\b/gi,
  children: /\b(tell|told|anyone|anybody|nobody|knew|know|never|secret|found|remember|put this)\b/gi,
  stranger: /\b(due|balance|invoice|please|contract|regards|total|payment|terms|responsib\w+)\b/gi,
  not: /\b(not|never|fine|police|wrong|sorry|unfortunately|however|despite|reject\w*|fail\w*|understanding)\b/gi,
  found: /\b(told|keep|short|quiet|hello|brief\w*|small|limited|nobody|asked)\b/gi,
  feel: /\b(cry\w*|tears|love\w*|heart|sorry|thank\w*|happy|grateful|moved|lighting)\b/gi,
};

function score({ text }, kind) {
  const count = words(text);
  const signs = new Set(text.toLowerCase().match(SOUNDS_LIKE[kind])).size;
  let points = 6 - Math.abs(count - 8) * 0.5;
  if (signs) points += 5 + signs * 3;
  if (/\b(I|I'm|I've|we|us|my)\b/i.test(text)) points += 2;
  if (/\d|https?:|@|:$/.test(text)) points -= 4;
  return points;
}

/** lines: { QUESTION: { id, n } }, picked by rule. No sentence is used twice. */
export function guessLines(questions, texts) {
  const lines = {};
  const used = new Set();
  for (const { q, kind, id } of questions) {
    const best = sentencesOf(texts[id] ?? [])
      .filter((one) => canBeSaid(one) && !used.has(one.text))
      .map((one) => ({ ...one, points: score(one, kind) }))
      .sort((a, b) => b.points - a.points || a.n - b.n)[0];
    if (!best) continue;
    used.add(best.text);
    lines[q] = { id, n: best.n };
  }
  return lines;
}
