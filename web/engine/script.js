// The running order of a show. Every word the host says is written here and filled in with facts the
// engine worked out. The guests' words come from their own files: see lines.js.
import { canBeSaid, sentencesOf } from './lines.js';

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const inWords = (n) => NUMBERS[n] ?? String(n);
const capital = (text) => text[0].toUpperCase() + text.slice(1);
const some = (n, thing) => `${inWords(n)} ${thing}${n === 1 ? '' : 's'}`;

// ---------------------------------------------------------------- names

const bare = (name) => name.replace(/\.docx$/i, '');

/** The words most of the names start with: "Best man speech", or null. It stops before "final", "v2" and the like. */
function commonStart(copies) {
  const names = copies.map(({ name }) => bare(name));
  const starts = names.flatMap((name) => {
    const words = [...name.matchAll(/[^\s_-]+/g)];
    const stop = words.findIndex(([word]) => /final|^v?\d+$|^\(|^(copy|draft|real|new|old|latest)$/i.test(word));
    return words.slice(0, stop < 0 ? undefined : stop).map(({ 0: word, index }) => name.slice(0, index + word.length));
  });
  const count = (start) => names.filter((name) => name.toLowerCase().startsWith(start.toLowerCase())).length;
  return starts.filter((start) => count(start) > 1 && count(start) * 2 >= copies.length).sort((a, b) => b.length - a.length)[0] ?? null;
}

/** What goes on the name tags: { ID: "FINAL_REAL_USE_THIS" }, without the word they all share. */
export function tagsFor(copies, strangers = []) {
  const start = commonStart(copies);
  const tag = (name) => {
    const [, copy, own] = bare(name).match(/^(Copy of )?(.*)$/i);
    const rest = start && own.toLowerCase().startsWith(start.toLowerCase()) ? own.slice(start.length).replace(/^[\s_-]+/, '') : '';
    return rest ? (copy ?? '') + rest : bare(name);
  };
  return Object.fromEntries([...copies, ...strangers].map(({ id, name }) => [id, tag(name)]));
}

/** How a voice should read text with file names in it: "FINAL_v2 (1)" is "final version 2". */
const aloud = (text) => text
  .replace(/\s*\(\d+\)/g, '')
  .replace(/_+/g, ' ')
  .replace(/\bv(\d+)\b/gi, 'version $1')
  .replace(/([a-z])(\d)/gi, '$1 $2')
  .replace(/\b(USE|[A-Z]{4,})\b/g, (word) => word.toLowerCase());

// ---------------------------------------------------------------- times

const read = (iso, zone, options) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, ...options }).format(new Date(iso));

/** "1:47 in the morning" */
function clock(iso, zone) {
  const [hour, minute] = read(iso, zone, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).split(':');
  const part = hour < 12 ? 'in the morning' : hour < 18 ? 'in the afternoon' : 'at night';
  return `${hour % 12 || 12}:${minute} ${part}`;
}

const weekday = (iso, zone) => read(iso, zone, { weekday: 'long' });

// ---------------------------------------------------------------- who does what

const INSISTS = [
  [/final/i, 'FINAL'], [/real/i, 'REAL'], [/actual/i, 'ACTUAL'], [/use[\s_-]*this/i, 'USE THIS'], [/latest|newest/i, 'LATEST'],
  [/last/i, 'LAST'], [/submit/i, 'SUBMIT'], [/definitive|definitely/i, 'DEFINITELY'], [/ok|good|best/i, 'GOOD'],
];

/** Casts the show: who sits where, and what there is to tell. */
export function castShow({ family, strangers = [] }) {
  const copies = family.copies.filter(({ twinOf }) => !twinOf);
  const of = (id) => family.copies.find((copy) => copy.id === id);
  const parent = (id) => of(family.tree.find((branch) => branch.id === id)?.from);
  const final = of(family.final);
  const others = copies.filter(({ id }) => id !== final.id).sort((a, b) => b.loud - a.loud);

  // The star is the one everybody would have picked: the newest, or else the loudest name.
  const star = others.find(({ id }) => id === family.newest) ?? others[0];
  const lost = family.lost.slice(0, 2);
  const keeper = others.find(({ id }) => id !== star.id && id === lost[0]?.from);
  const second = others.find(({ id }) => id !== star.id && id !== keeper?.id);
  const twin = family.copies.find(({ twinOf }) => twinOf && twinOf === second?.id);
  const cut = family.cut.filter(({ stillIn }) => stillIn.includes(star.id)).sort((a, b) => b.text.length - a.text.length)[0];

  // What the host calls a copy: "FINAL_FINAL" sounds like a name, but "new" on its own doesn't.
  const tags = tagsFor(family.copies, strangers);
  const called = ({ id, name }) => (/final/i.test(tags[id]) ? tags[id] : bare(name));

  return {
    final, star, second, keeper, twin, cut, lost, of, parent, called,
    stranger: strangers[0],
    start: commonStart(family.copies),
    saysFinal: family.copies.filter(({ name }) => /final/i.test(name)).length,
  };
}

// ---------------------------------------------------------------- the host's questions

function claim({ star, called }, family) {
  const words = INSISTS.filter(([pattern]) => pattern.test(star.name)).map(([, word]) => word).slice(0, 3);
  if (words.length > 1) return `${words.join('. ')}. So. Are you the final?`;
  if (star.id === family.newest) return 'You were saved last. So. Are you the final?';
  return `You're called ${called(star)}. So. Are you the final?`;
}

const small = (lost) => (lost.length > 1 ? 'And who are these little ones?' : 'And who is this little one?');

/** Everything the host asks a guest: [{ q, kind, asks, id }]. */
export function questionsFor({ family, strangers = [] }) {
  const show = castShow({ family, strangers });
  const { star, second, twin, keeper, stranger, final, lost, cut, called } = show;
  const on = [
    star && { q: 'claim', kind: 'claim', id: star.id, asks: claim(show, family) },
    second && (twin
      ? { q: 'second', kind: 'twin', id: second.id, asks: `And you're ${called(second)}. Then who's this?` }
      : { q: 'second', kind: 'claim', id: second.id, asks: `And you're ${called(second)}. So you're the final as well?` }),
    stranger && { q: 'stranger', kind: 'stranger', id: stranger.id, asks: "You don't share one sentence with anybody here. What are you?" },
    keeper && { q: 'children', kind: 'children', id: keeper.id, asks: small(lost) },
    star && !cut && { q: 'not', kind: 'not', id: star.id, asks: 'You are NOT the final!' },
    { q: 'found', kind: 'found', id: final.id, asks: `${called(final)}. Why didn't you say something?` },
    lost.length > 0 && { q: 'feel', kind: 'feel', id: final.id, asks: 'How do you feel?' },
  ];
  return on.filter(Boolean);
}

// ---------------------------------------------------------------- the show

/**
 * texts is { ID: [paragraph text] }, lines is { QUESTION: { id, n } } from the model or from guessLines.
 * Gives the cues the stage plays, in order.
 */
export function writeShow({ family, strangers = [], texts, lines = {}, zone }) {
  const show = castShow({ family, strangers });
  const { final, star, second, twin, keeper, stranger, cut, lost, of, parent, called } = show;
  const asks = Object.fromEntries(questionsFor({ family, strangers }).map((one) => [one.q, one]));
  const cues = [];
  let n = 0;

  const cue = (name, fields = {}) => cues.push({ cue: name, ...fields });
  function say(who, text, more = {}) {
    const read = who === 'host' || who === 'announcer' ? aloud(text) : text;
    cue('say', { n: ++n, who, text, ...(read !== text && { aloud: read }), ...more });
  }
  const host = (text, mood) => say('host', text, mood && { mood });

  /** The guest answers with one of its own sentences, or says nothing. */
  function answer(q, mood) {
    const { id } = asks[q];
    const line = lines[q]?.id === id && sentencesOf(texts[id])[lines[q].n];
    if (line) say(id, line.text, { mood, from: { id, paragraph: line.paragraph } });
  }

  /** A paragraph as this copy has it. Copies can differ by a typo, and nobody says a word that isn't in them. */
  function ownWords(id, { column, text }) {
    const paragraph = family.knit.rows.find((row) => row.id === id)?.at[column] ?? texts[id].indexOf(text);
    return { id, paragraph, text: texts[id][paragraph] ?? text };
  }

  const saved = ({ saved: at, by }) => [by && `by ${by}`, at && `at ${clock(at, zone)}`].filter(Boolean).join(', ');
  const share = ({ id }) => `Carries ${family.carries[id]} of the family's ${family.changes} changes`;

  // ---- hello
  cue('titles');
  say('announcer', "It's Who's the Final? The Christmas special!");
  host(`${capital(inWords(family.copies.length))} copies of ${show.start ? `“${show.start}”` : 'one document'}. ${{
    0: 'Not one of them will say which is the final.',
    1: "One of them says it's the final. We'll see about that.",
  }[show.saysFinal] ?? `${capital(inWords(show.saysFinal))} of them say they're the final.`}`);

  // ---- the guests
  if (star) {
    cue('enter', { id: star.id, seat: 2, mood: 'smug' });
    cue('caption', { big: star.name, small: `${star.id === family.newest ? 'Saved last' : 'Saved'} ${saved(star)}`.trim() });
    host(asks.claim.asks);
    answer('claim', 'smug');
  }
  if (second) {
    cue('enter', { id: second.id, seat: 1, mood: 'proud' });
    cue('caption', { big: second.name, small: `Saved ${saved(second)}` });
    host(asks.second.asks);
    if (twin) {
      cue('twin', { id: twin.id, of: second.id });
      cue('caption', { big: twin.name, small: 'Identical. Every word.' });
    }
    answer('second', twin ? 'shock' : 'proud');
  }
  if (stranger) {
    cue('enter', { id: stranger.id, seat: 0, mood: 'proud' });
    cue('caption', { big: stranger.name, small: [stranger.by && `By ${stranger.by}`, 'Related to nobody'].filter(Boolean).join('. ') });
    host(asks.stranger.asks);
    answer('stranger', 'smug');
    cue('off', { id: stranger.id });
  }
  if (keeper) {
    cue('enter', { id: keeper.id, seat: 3, mood: 'cry', holding: lost.map(({ key }) => key) });
    cue('caption', { big: keeper.name, small: lost[0].kind === 'paragraph'
      ? `Has ${some(lost.length, 'paragraph')} nobody else has ever seen`
      : 'Rewrote a paragraph, and nobody told the others' });
    host(asks.children.asks);
    answer('children', 'cry');
  }

  // ---- the results
  host('We tested every paragraph. The results are in.');
  cue('jumper');
  cue('caption', { big: 'The results', small: "One row for each copy. One stitch for each paragraph. A hole is one it hasn't got.", knit: {} });
  say('host', 'My mother knitted them.', { mood: 'proud', knit: {} });

  if (star) {
    host(`${called(star)}. ${star.id === family.newest ? "You were saved last. Everybody thinks it's you." : "You've got the loudest name in the building."}`);
    cue('roll', { knit: { id: star.id } });
    say('host', 'The knitwear says...', { knit: { id: star.id } });
    host('You are NOT the final!', 'shout');
    cue('verdict', { id: star.id, final: false });
    cue('caption', { big: 'NOT the final', small: [parent(star.id) && `Grew out of ${bare(parent(star.id).name)}`, share(star)].filter(Boolean).join('. ') });
    if (!cut) {
      answer('not', 'shock');
      cue('faint', { id: star.id });
    } else {
      const { by, saved: when } = of(cut.by);
      const { paragraph, text } = ownWords(star.id, cut);
      say('host', `${by ?? 'Somebody'} took something out${when ? ` on ${weekday(when, zone)}` : ''}. You've still got it in you.`, { knit: { id: star.id, columns: [cut.column] } });
      cue('caption', { big: 'Cut on purpose', small: `Still in ${bare(star.name)}` });
      // The whole paragraph if it isn't long, because that's the moment. Otherwise how it ends.
      const says = text.split(/\s+/).length <= 30 ? text : sentencesOf([text]).filter(canBeSaid).at(-1)?.text;
      if (says) say(star.id, says, { mood: 'shock', from: { id: star.id, paragraph } });
      host('And you were nearly the one they used.');
      cue('faint', { id: star.id });
    }
  }

  // ---- the final
  if (!family.sure) {
    host("I'll be honest. I'm not certain.");
    cue('caption', family.rival
      ? { big: 'Too close to call', small: `It could be ${bare(of(family.rival).name)}. If I've got it wrong, tell me.` }
      : { big: 'My best guess', small: "These files don't all say when they were saved. If I've got it wrong, tell me." });
  }
  host('The final is in the room tonight.');
  cue('find', { id: final.id });
  cue('verdict', { id: final.id, final: true });
  cue('caption', { big: final.name, small: `${family.sure ? 'The final' : 'Probably the final'}. ${share(final)}` });
  host(asks.found.asks);
  answer('found', 'shy');

  // ---- the paragraphs it never met
  if (lost.length) {
    const more = family.lost.length;
    say('host', lost[0].kind === 'paragraph'
      ? `You have ${some(more, 'paragraph')} you've never met.`
      : `${lost[0].by ?? 'Somebody'} rewrote one of your paragraphs. Nobody told you.`, { knit: { id: lost[0].from, columns: lost.map(({ column }) => column) } });
    cue('reunion', { id: final.id, from: lost[0].from, keys: lost.map(({ key }) => key) });
    // One is read out. The others get their moment on the card, where you decide.
    const { text, ...from } = ownWords(lost[0].from, lost[0]);
    say(from.id, text, { mood: 'soft', key: lost[0].key, from });
    host(asks.feel.asks);
    answer('feel', 'cry');
    cue('ask', { keys: family.lost.map(({ key }) => key) });
    host('Go home. Be one document.');
  } else {
    host('And nobody lost a word. That never happens. Get off my stage.');
  }

  cue('credits', { lines: credits({ family, final, zone }) });
  return cues;
}

function credits({ family, final, zone }) {
  const kept = family.cut.length;
  const by = [...new Set(family.lost.map((one) => one.by).filter(Boolean))];
  return [
    `${family.sure ? 'The final' : 'Probably the final'}: ${final.name}${final.by ? `, by ${final.by}` : ''}${final.saved ? `, saved at ${clock(final.saved, zone)}` : ''}`,
    family.lost.length && `Lost and found: ${some(family.lost.length, 'paragraph')}${by.length ? `, by ${by.join(' and ')}` : ''}`,
    kept && `Cut on purpose, and staying cut: ${some(kept, 'paragraph')}`,
    'Everything the guests said is written in them',
    'No file was changed, renamed or deleted in the making of this show',
  ].filter(Boolean);
}
