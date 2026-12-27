// The running order of a show. Every word the host says is written here and filled in with facts the
// engine worked out. The guests' words come from their own files: see lines.js.
import { canBeSaid, sentencesOf } from './lines.js';

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const inWords = (n) => NUMBERS[n] ?? String(n);
const capital = (text) => text[0].toUpperCase() + text.slice(1);
const some = (n, thing) => `${inWords(n)} ${thing === 'cop' ? (n === 1 ? 'copy' : 'copies') : `${thing}${n === 1 ? '' : 's'}`}`;

// ---------------------------------------------------------------- names

const bare = (name) => name.replace(/\.docx$/i, '');
const here = ({ gone }) => !gone; // the rest are versions that somebody saved over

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

/** What goes on the name tags: { ID: "FINAL_REAL_USE_THIS" }, without the words they all share. */
export function tagsFor(copies, strangers = []) {
  const start = commonStart(copies.filter(here));
  const tag = (name) => {
    const [, copy, own] = bare(name).match(/^(Copy of )?(.*)$/i);
    const rest = start && own.toLowerCase().startsWith(start.toLowerCase()) ? own.slice(start.length).replace(/^[\s_-]+/, '') : '';
    return rest ? (copy ?? '') + rest : bare(name);
  };
  // A version that was saved over has the same name as whatever is there now.
  return Object.fromEntries([...copies, ...strangers].map(({ id, name, gone }) => [id, gone ? `${tag(name)} (saved over)` : tag(name)]));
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

/** Casts the show: who is who, and what there is to tell. */
export function castShow({ family }) {
  const of = (id) => family.copies.find((copy) => copy.id === id);
  const copies = family.copies.filter(here);
  const final = of(family.final);
  const twin = (one) => copies.find(({ twinOf }) => twinOf && twinOf === one?.id);
  // The loudest first, and of two as loud as each other, the newer.
  const others = [...copies].reverse().filter(({ id, twinOf }) => !twinOf && id !== final.id).sort((a, b) => b.loud - a.loud);

  // The star is the one everybody would have picked: the newest, or else the loudest name.
  const newest = of(family.newest).twinOf ?? family.newest;
  const star = others.find(({ id }) => id === newest) ?? others[0];
  const cut = family.cut.filter(({ stillIn }) => stillIn.includes(star?.id)).sort((a, b) => b.text.length - a.text.length)[0];

  // Whoever has the lost paragraphs brings them on. Best of all is somebody who isn't in the folder any more.
  const worth = ({ from, kind }) => 2 * !here(of(from)) + (kind === 'paragraph');
  const [first] = [...family.lost].sort((a, b) => worth(b) - worth(a));
  const lost = family.lost.filter(({ from, kind }) => from === first.from && kind === first.kind).slice(0, 2);
  const keeper = first && first.from !== star?.id ? of(first.from) : undefined;

  const rest = others.filter(({ id }) => id !== star.id && id !== keeper?.id);
  const second = rest.find(twin) ?? rest[0];

  // What the host calls a copy: "FINAL_FINAL" sounds like a name, but "new" on its own doesn't.
  const tags = tagsFor(family.copies);
  const called = ({ id, name }) => (/final/i.test(tags[id]) ? tags[id] : bare(name));

  return {
    copies, final, star, cut, second, twin: twin(second), keeper, lost, of, called, newest,
    start: commonStart(copies),
    saysFinal: copies.filter(({ name }) => /final/i.test(name)).length,
  };
}

/** How much two copies wrote after they went their own ways: [words, words]. Null if one grew out of the other, or there's no telling. */
function sinceSplit({ tree }, a, b) {
  const branch = (id) => tree.find((one) => one.id === id);
  const lineTo = (id) => (id ? [...lineTo(branch(id).from), id] : []);
  const [mine, theirs] = [lineTo(a), lineTo(b)];
  const alone = (line, other) => line.filter((id) => !other.includes(id)).map(branch);
  const [left, right] = [alone(mine, theirs), alone(theirs, mine)];
  if (!left.length || !right.length || [...left, ...right].some(({ apart }) => apart)) return null;
  return [left, right].map((line) => line.reduce((sum, { wrote }) => sum + wrote, 0));
}

// ---------------------------------------------------------------- the host's questions

function claim({ star, called, newest }) {
  const words = INSISTS.filter(([pattern]) => pattern.test(star.name)).map(([, word]) => word).slice(0, 3);
  if (words.length > 1) return `${words.join('. ')}. So. Are you the final?`;
  if (star.id === newest) return 'You were saved last. So. Are you the final?';
  return `You're called ${called(star)}. So. Are you the final?`;
}

/** Why it isn't the star: what the host says about it. */
function reason({ star, final, newest, copies }, family) {
  const since = sinceSplit(family, star.id, final.id);
  const wrote = since && (since[0] ? `You wrote ${some(since[0], 'word')}.` : "You didn't write a word.");
  if (star.id === newest) return `You were saved last. ${wrote ?? "That's all."}`;
  if (star.id === family.loudest) return `You've got the loudest name in the building. ${wrote ?? "That's all."}`;
  return `You had your chance. ${wrote ?? `The other${copies.length > 2 ? 's' : ' one'} went on without you.`}`;
}

const littleOnes = ({ keeper, lost }) => (here(keeper) ? 'And' : 'Somebody saved over you! So') + (lost.length > 1 ? ' who are these little ones?' : ' who is this little one?');

/** Everything the host asks a guest: [{ q, kind, asks, id }]. */
export function questionsFor({ family }) {
  const show = castShow({ family });
  const { star, second, twin, keeper, final, lost, cut, called } = show;
  const on = [
    star && { q: 'claim', kind: 'claim', id: star.id, asks: claim(show) },
    star && !cut && { q: 'not', kind: 'not', id: star.id, asks: reason(show, family) },
    second && (twin
      ? { q: 'second', kind: 'twin', id: second.id, asks: `And you're ${called(second)}. Then who's this?` }
      : { q: 'second', kind: 'claim', id: second.id, asks: `And you're ${called(second)}. So you're the final as well?` }),
    keeper && { q: 'children', kind: 'children', id: keeper.id, asks: littleOnes(show) },
    { q: 'found', kind: 'found', id: final.id, asks: `${called(final)}. Why didn't you say something?` },
    lost.length > 0 && { q: 'feel', kind: 'feel', id: final.id, asks: 'How do you feel?' },
  ];
  return on.filter(Boolean);
}

// ---------------------------------------------------------------- the show

const RESCUED = 'THE ACTUAL FINAL.docx';
const WORTH_SAYING = 3; // looks that found nothing

/**
 * texts is { ID: [paragraph text] }, lines is { QUESTION: { id, n } } from the model or from guessLines. `place` is where
 * the folder is, if it's somewhere we can put a file, and `woke` is how long nothing happened there before this.
 * Gives the cues the stage plays, in order.
 */
export function writeShow({ family, strangers = [], texts, lines = {}, zone, place = null, woke = null }) {
  const show = castShow({ family });
  const { copies, final, star, second, twin, keeper, cut, lost, of, called, newest } = show;
  const asks = Object.fromEntries(questionsFor({ family }).map((one) => [one.q, one.asks]));
  const asked = Object.fromEntries(questionsFor({ family }).map((one) => [one.q, one.id]));
  const cues = [];
  let n = 0;

  const cue = (name, fields = {}) => cues.push({ cue: name, ...fields });
  function say(who, text, more = {}) {
    const read = who === 'host' || who === 'announcer' ? aloud(text) : text;
    cue('say', { n: ++n, who, text, ...(read !== text && { aloud: read }), ...more });
  }
  const host = (text, more) => say('host', text, more);

  /** The guest answers with one of its own sentences, or says nothing. */
  function answer(q, mood) {
    const id = asked[q];
    const line = lines[q]?.id === id && sentencesOf(texts[id])[lines[q].n];
    if (line) say(id, line.text, { mood, from: { id, paragraph: line.paragraph } });
  }

  /** A paragraph as this copy has it. Copies can differ by a typo, and nobody says a word that isn't in them. */
  function ownWords(id, { column, text }) {
    const paragraph = family.knit.rows.find((row) => row.id === id)?.at[column] ?? texts[id].indexOf(text);
    return { id, paragraph, text: texts[id][paragraph] ?? text };
  }

  const saved = ({ id, saved: at, by }) => {
    const how = [by && `by ${by}`, at && `at ${clock(at, zone)}`].filter(Boolean).join(', ');
    return how && `Saved ${id === newest ? 'last ' : ''}${how}`;
  };
  const inFolder = [...copies, ...strangers].map(({ id }) => id);

  // ---- before the titles: the one everybody would have picked
  if (star) {
    cue('enter', { id: star.id, seat: 2, mood: 'smug', already: true });
    cue('caption', { big: star.name, small: saved(star) });
    host(asks.claim);
    answer('claim', 'smug');
    host('The sweater says...', { reads: family.sure ? 'NOT' : 'NOT?' });
    host(`You are ${family.sure ? 'NOT' : 'PROBABLY not'} the final!`, { mood: 'shout' });
    cue('verdict', { id: star.id, final: false });
  }

  // ---- the folder
  cue('titles');
  say('announcer', "It's Who's the Final? The ugly sweater special!");
  cue('folder', { place, ids: inFolder });
  host(`Your ${place ? `${place} ` : ''}folder has ${some(copies.length, 'cop')} of ${show.start ? `“${show.start}”` : 'the same thing'}. ${howMany(copies.length, show.saysFinal)}`.trim());
  if (star && woke?.quiet >= WORTH_SAYING && woke.changed.some(({ id, isNew }) => isNew && id === star.id)) {
    host(`I looked ${inWords(woke.quiet)} times. Nothing. Then somebody saved that one.`);
  }

  // ---- the results
  cue('sweater');
  cue('caption', { big: 'The sweater', small: "One row for each copy. One stitch for each paragraph. A hole is one it hasn't got.", knit: {}, quick: true });
  host('We compared every paragraph. My mother knitted the results.', { mood: 'proud', knit: {} });

  if (star) {
    const since = sinceSplit(family, star.id, final.id);
    if (since) cue('caption', { big: called(star), small: `Wrote ${some(since[0], 'word')} after the split. The final’s side wrote ${since[1]}.`, knit: { id: star.id }, quick: true });
    host(reason(show, family), { knit: { id: star.id } });
    if (cut) {
      const { by, saved: when } = of(cut.by);
      const { paragraph, text } = ownWords(star.id, cut);
      host(`${by ?? 'Somebody'} took something out${when ? ` on ${weekday(when, zone)}` : ''}. You've still got it in you.`, { knit: { id: star.id, columns: [cut.column] } });
      cue('caption', { big: 'Cut on purpose', small: `Still in ${bare(star.name)}` });
      // The whole paragraph if it isn't long, because that's the moment. Otherwise how it ends.
      const says = text.split(/\s+/).length <= 30 ? text : sentencesOf([text]).filter(canBeSaid).at(-1)?.text;
      if (says) say(star.id, says, { mood: 'shock', from: { id: star.id, paragraph } });
      host([newest, family.loudest].includes(star.id) ? 'And you were nearly the one they used.' : 'Let it go. They did.');
    } else {
      answer('not', 'shock');
    }
    cue('faint', { id: star.id });
  }

  // ---- the others
  if (second) {
    cue('enter', { id: second.id, seat: 1, mood: 'proud' });
    cue('caption', { big: second.name, small: saved(second) });
    host(asks.second);
    if (twin) {
      cue('twin', { id: twin.id, of: second.id });
      cue('caption', { big: twin.name, small: 'Identical. Every word.' });
    }
    answer('second', twin ? 'shock' : 'proud');
    if (!twin) cue('verdict', { id: second.id, final: false });
  }
  if (keeper) {
    const gone = !here(keeper);
    cue('enter', { id: keeper.id, seat: 3, mood: 'cry', holding: lost.map(({ key }) => key) });
    if (gone) cue('caption', { big: `${keeper.name}${keeper.saved ? `, as it was on ${weekday(keeper.saved, zone)}` : ''}`, small: `Saved over. Has ${some(lost.length, 'paragraph')} that ${lost.length > 1 ? 'are' : 'is'} in no file any more` });
    else cue('caption', { big: keeper.name, small: lost[0].kind === 'paragraph' ? `Has ${some(lost.length, 'paragraph')} the final has never seen` : 'Rewrote a paragraph, and nobody told the final' });
    host(asks.children);
    answer('children', 'cry');
  }

  // ---- the final
  if (!family.sure) {
    cue('caption', family.rival
      ? { big: 'Too close to call', small: `It could be ${bare(of(family.rival).name)}. If I've got it wrong, tell me.` }
      : { big: 'My best guess', small: "These files don't all say when they were saved. If I've got it wrong, tell me." });
  }
  host(`The final is in the room tonight.${family.sure ? '' : ' Probably.'}`);
  cue('find', { id: final.id });
  cue('verdict', { id: final.id, final: true });
  const has = family.changes ? `Has ${family.carries[final.id]} of the family's ${family.changes} changes in it` : 'All the copies say the same';
  cue('caption', { big: final.name, small: `${family.sure ? 'The final' : 'Probably the final'}. ${has}` });
  host(asks.found);
  answer('found', 'shy');

  // ---- the paragraphs it never met
  if (lost.length) {
    const more = family.lost.filter(({ kind }) => kind === 'paragraph').length;
    host(lost[0].kind === 'paragraph'
      ? `You have ${some(more, 'paragraph')} you've never met.`
      : `${lost[0].by ?? 'Somebody'} rewrote one of your paragraphs. Nobody told you.`, { knit: { id: lost[0].from, columns: lost.map(({ column }) => column) } });
    cue('reunion', { id: final.id, from: lost[0].from, keys: lost.map(({ key }) => key) });
    // One is read out. The others get their moment on the card, where you decide.
    const { text, ...from } = ownWords(lost[0].from, lost[0]);
    say(from.id, text, { mood: 'soft', key: lost[0].key, from });
    host(asks.feel);
    answer('feel', 'cry');
    cue('ask', { keys: family.lost.map(({ key }) => key) });
    if (place) cue('folder', { place, ids: inFolder, added: RESCUED, when: 'in' });
    host('Go home. Be one document.', { when: 'in' });
    host('Cold. Very cold. Go home.', { when: 'out' });
  } else {
    host('And nobody lost a word. That never happens. Get off my stage.');
  }

  cue('credits', { lines: credits({ family, final, zone }) });
  return cues;
}

function howMany(copies, saysFinal) {
  if (copies < 2) return '';
  if (!saysFinal) return 'Not one of them says which is the final.';
  if (saysFinal === 1) return "One of them says it's the final. We'll see about that.";
  return `${saysFinal === copies ? 'All' : capital(inWords(saysFinal))} of them say they're the final.`;
}

function credits({ family, final, zone }) {
  const kept = family.cut.length;
  const by = [...new Set(family.lost.map((one) => one.by).filter(Boolean))];
  return [
    `${family.sure ? 'The final' : 'Probably the final'}: ${final.name}${final.by ? `, by ${final.by}` : ''}${final.saved ? `, saved at ${clock(final.saved, zone)}` : ''}`,
    family.lost.length && `Lost and found: ${some(family.lost.length, 'paragraph')}${by.length ? `, by ${by.join(' and ')}` : ''}`,
    kept && `Cut on purpose, and staying cut: ${some(kept, 'paragraph')}`,
    'Sweaters: Monty’s mother',
    'Everything the guests said is written in them',
    'No file was changed, renamed or deleted in the making of this show',
  ].filter(Boolean);
}
