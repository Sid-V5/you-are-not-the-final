// Monty answers back. What he says depends on the sort of sentence he was given, so it fits whatever is in your
// files. No model writes this: it's the first rule that fits, and that he hasn't used tonight.

const words = (text) => text.split(/\s+/).filter(Boolean).length;

const RULES = [
  [/\?["”’)]*$/, 'I ask the questions.'],
  [/\b(shall|hereby|herein|hereto|thereof|pursuant|notwithstanding|liab(le|ility)|indemni\w+|warrant(y|ies)|responsib\w+ for)\b/i, 'Did your lawyer write that?'],
  [/\b(strateg\w+|stakeholders?|leverag\w+|synerg\w+|deliverables?|robust|optimi[sz]\w+|frameworks?|innovat\w+|going forward|implement\w*|objectives?|facilitat\w+)\b/i, 'And in English?'],
  [/\b(was|were|been|is|are|am) never \w+(ed|en|ld)\b/i, 'Nobody ever is.'],
  [/\b(sorry|apolog\w+|regret|unfortunately)\b/i, "Sorry isn't a version number."],
  [/\bthank/i, "Don't thank me yet."],
  [/\b(short|brief|briefly|quick|quickly)\b/i, 'You managed that.', 12],
  [/^(I'm|I’m|I am|we're|we’re|we are)\b/i, 'Of course you are.'],
  [/^(please|do not|don't|don’t|make sure|ensure|remember|note that|you must|you should|you will need)\b/i, "Don't tell me what to do."],
  [/^(however|but|although|even so|nevertheless|on the other hand)\b/i, "There's always a but."],
  [/\b(everyone|everybody|many people|most people)\b/i, 'Name one.'],
  [/\b(I think|I believe|I feel|we believe|we think|in my opinion|in my view)\b/i, 'Nobody asked.'],
  [/[£$€¥]\s?\d|\d\s?%|\b(per ?cent|pounds|dollars|euros|budget|invoice)\b/i, "I didn't ask how much."],
  [/\b((mon|tues|wednes|thurs|fri|satur|sun)day|january|february|april|june|july|august|september|october|november|december|(19|20)\d\d)\b/i, "I didn't ask when."],
  [/\bnever\b/i, 'Never say never.'],
  [/\b(cry|cried|crying|tears|loved?|heart)\b/i, 'Somebody get it a tissue.'],
  [/!["”’)]*$/, 'No need to shout.'],
];

// When none of them fits, it depends on what he had asked.
const OTHERWISE = {
  claim: "That's not a yes.", twin: 'Family resemblance.', children: 'There, there.', not: 'Tell it to the recycle bin.', found: 'Next time, shout.',
};
const LONG = 15, SHORT = 3; // words

/** What Monty says to this answer, or null. `kind` is the sort of question it was, and `said` is what he has said already. */
export function backchat(kind, answer, said = new Set()) {
  const long = words(answer);
  const fits = RULES.filter(([pattern, , most = Infinity]) => long <= most && pattern.test(answer)).map(([, reply]) => reply);
  if (long >= LONG) fits.push(kind === 'claim' ? 'I asked for a yes or a no.' : 'And breathe.');
  if (long <= SHORT) fits.push('Chatty.');
  const reply = [...fits, OTHERWISE[kind]].find((one) => one && !said.has(one)) ?? null;
  said.add(reply);
  return reply;
}
