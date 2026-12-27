// A scripted stand-in for the line picker, so a rehearsal needs no key. It reads the same prompt the
// real one gets and answers with numbers, by rules much dimmer than a model's.

const words = (text) => String(text).toLowerCase().match(/[\p{L}']+/gu) ?? [];

/** The guests' numbered sentences, the questions, the final and the lost paragraphs. */
function readPrompt(prompt) {
  const guests = {};
  const questions = [];
  const final = [];
  const lost = [];
  let guest = null;
  for (const line of prompt.split('\n')) {
    let found;
    if ((found = /^GUEST (\d+)$/.exec(line))) guest = guests[found[1]] = [];
    else if ((found = /^\[(\d+)\] (.*)$/.exec(line))) guest?.push({ n: Number(found[1]), text: found[2] });
    else if ((found = /^question (\d+), for guest (\d+)\. The host has just said: "(.*)"$/.exec(line))) {
      questions.push({ question: Number(found[1]), guest: found[2], asks: found[3] });
    } else if ((found = /^paragraph (\d+): (.*)$/.exec(line))) final[found[1]] = found[2];
    else if ((found = /^lost (\d+): (.*)$/.exec(line))) lost.push({ lost: Number(found[1]), text: found[2] });
  }
  return { guests, questions, final, lost };
}

/** Short, about oneself, and sharing a word with the question, if it can. */
function score(text, asks) {
  const said = words(text);
  const asked = new Set(words(asks).filter((word) => word.length > 3));
  return said.filter((word) => asked.has(word)).length * 3
    + (said.some((word) => /^(i|i'm|i've|my|we)$/.test(word)) ? 4 : 0)
    - Math.abs(said.length - 8) * 0.5;
}

/** How much two paragraphs share, from 0 to 1. */
function alike(a, b) {
  const one = new Set(words(a));
  const two = new Set(words(b));
  const shared = [...one].filter((word) => two.has(word)).length;
  return shared / Math.max(one.size + two.size - shared, 1);
}

export function pick(prompt) {
  const { guests, questions, final, lost } = readPrompt(prompt);
  const used = new Set();
  const answers = questions.flatMap(({ question, guest, asks }) => {
    const best = (guests[guest] ?? [])
      .filter(({ text }) => !used.has(text))
      .sort((a, b) => score(b.text, asks) - score(a.text, asks) || a.n - b.n)[0];
    if (!best) return [];
    used.add(best.text);
    return [{ question, sentence: best.n }];
  });
  const same = lost.map(({ lost: number, text }) => {
    const at = final.findIndex((paragraph) => alike(paragraph, text) >= 0.6);
    return { lost: number, paragraph: at < 0 ? null : at };
  });
  return { answers, same };
}

/** One generateContent reply. */
export function reply({ contents }) {
  const text = JSON.stringify(pick(contents[0].parts[0].text));
  return { candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ text }] } }] };
}
