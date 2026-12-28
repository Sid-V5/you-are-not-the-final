// The running order of a show. Every word the host says is written here or in backchat.js, and filled in with facts
// the engine worked out. The guests' words come from their own files: see lines.js.
import { backchat } from './backchat.js';
import { diffWords } from './compare.js';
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

/** How a voice should read text with file names in it: "FINAL_v2 (1)" is "final version 2". It rests at every full stop, so some of them are commas. */
const aloud = (text) => text
  .replace(/\b([A-Z]{4,})\. (?=[A-Z]{2})/g, '$1, ')
  .replace(/\bSo\. A/, 'So, a')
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

const WEEK = 6.5 * 24 * 3600e3;
/** "on Tuesday", or "on 3 March" if it's more than a week before `now`. Nothing, if we don't know. */
export const onDay = (iso, zone, now = iso) => (iso ? ` on ${read(iso, zone, Math.abs(Date.parse(now) - Date.parse(iso)) > WEEK ? { day: 'numeric', month: 'long' } : { weekday: 'long' })}` : '');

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

  // Another guest, if nobody else is coming on. With somebody's lost paragraphs in the building, the rest can wait.
  const rest = others.filter(({ id }) => id !== star.id);
  const second = keeper ? undefined : rest.find(twin) ?? rest[0];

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

const wordsIn = (text) => text.match(/[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu) ?? [];

/** Whether two words are a letter apart: one changed, put in or left out. */
function letterApart(a, b) {
  if (a.length > b.length) return letterApart(b, a);
  if (a === b || b.length - a.length > 1 || !/^\p{L}+$/u.test(a + b)) return false;
  const i = [...a].findIndex((letter, at) => letter !== b[at]);
  return i < 0 || a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1);
}

/** The very words, if a copy has only had one or two since it was opened: { words, letter }. `letter` is there if it was all one letter. */
function newWords({ tree }, texts, id, count) {
  const { from, wrote } = tree.find((one) => one.id === id);
  if (!from || wrote !== count || !count || count > 2) return null;
  const before = texts[from].join('\n');
  const changes = diffWords(before, texts[id].join('\n'));
  const words = changes.flatMap(({ text }) => wordsIn(text));
  if (words.length !== count) return null;
  const old = before.slice(changes[0].from, changes[0].until);
  const [was] = wordsIn(old);
  const letter = changes.length === 1 && count === 1 && was && letterApart(was, words[0]) && old.replace(was, words[0]) === changes[0].text;
  return { words, ...(letter && { letter: { was, now: words[0], paragraph: texts[id].findIndex((text) => !texts[from].includes(text)) } }) };
}

/** Why it isn't the star: what the host says about it. With `texts`, he can say which word it was. */
function reason({ star, final, newest, copies }, family, texts) {
  const since = sinceSplit(family, star.id, final.id);
  const which = since && texts && newWords(family, texts, star.id, since[0]);
  const wrote = since && (which?.letter ? 'You changed one letter.'
    : since[0] ? `You wrote ${some(since[0], 'word')}${which ? `: ${which.words.map((word) => `“${word}”`).join(' and ')}` : ''}.` : "You didn't write a word.");
  if (star.id === newest) return wrote ?? "You were saved last. That's all.";
  if (star.id === family.loudest) return `You've got the loudest name in the building. ${wrote ?? "That's all."}`;
  return `You had your chance. ${wrote ?? `The other${copies.length > 2 ? 's' : ' one'} went on without you.`}`;
}

const NAMELESS = /^(document|doc|untitled|new( microsoft)?( word)? document)[\s_-]*\d*( ?\(\d+\))?$/i; // what Word and Windows call them
const NEARLY = 0.75;

/** Why it's this one, in a few words, if there is something to say. */
function praise({ name, id }, { carries, changes }) {
  const share = changes ? carries[id] / changes : 0;
  const all = share === 1 ? 'everything they did is in you' : share >= NEARLY && 'nearly everything they did is in you';
  const said = [NAMELESS.test(bare(name)) && 'nobody even gave you a name', all].filter(Boolean).join(', and ');
  return said && ` ${capital(said)}.`;
}

const littleOnes = ({ keeper, lost }) => `${here(keeper) ? 'And' : 'Somebody saved over you! So'} ${lost.length > 1 ? 'who are these little ones' : 'who is this little one'}?`;

/**
 * Everything the host asks a guest: [{ q, kind, asks, id, skip }]. `skip` is that guest's paragraphs that were cut or lost.
 * Those have their own moment later on, so nobody says them before.
 */
export function questionsFor({ family }) {
  const show = castShow({ family });
  const { star, second, twin, keeper, final, lost, cut, called } = show;
  const later = [...family.lost, ...family.cut].map(({ column }) => column);
  const on = [
    star && { q: 'claim', kind: 'claim', id: star.id, asks: claim(show) },
    star && !cut && { q: 'not', kind: 'not', id: star.id, asks: reason(show, family) },
    second && (twin
      ? { q: 'second', kind: 'twin', id: second.id, asks: `And you're ${called(second)}. Then who's this?` }
      : { q: 'second', kind: 'claim', id: second.id, asks: `And you're ${called(second)}. So you're the final as well?` }),
    keeper && { q: 'children', kind: 'children', id: keeper.id, asks: littleOnes(show) },
    lost.length
      ? { q: 'feel', kind: 'feel', id: final.id, asks: 'How do you feel?' }
      : { q: 'found', kind: 'found', id: final.id, asks: "So why didn't you say something?" },
  ];
  return on.filter(Boolean).map((one) => {
    const { at } = family.knit.rows.find(({ id }) => id === one.id);
    return { ...one, skip: later.map((column) => at[column]).filter((paragraph) => paragraph !== null) };
  });
}

// ---------------------------------------------------------------- the show

const RESCUED = 'THE ACTUAL FINAL.docx';
const WORTH_SAYING = 3; // looks that found nothing
const READ_OUT = 6; // lost paragraphs, while you put them back

/**
 * texts is { ID: [paragraph text] }, lines is { QUESTION: { id, n } } from the model or from guessLines. `place` is where
 * the folder is, if it's somewhere we can put a file, and `woke` is how long nothing happened there before this.
 * Gives the cues the stage plays, in order.
 */
export function writeShow({ family, strangers = [], texts, lines = {}, zone, place = null, woke = null }) {
  const show = castShow({ family });
  const { copies, final, star, second, twin, keeper, cut, lost, of, called, newest } = show;
  const questions = questionsFor({ family });
  const asks = Object.fromEntries(questions.map((one) => [one.q, one.asks]));
  const latest = of(newest).saved;
  const cues = [];
  const said = new Set(); // what the host has said back
  let asked = []; // the lost paragraphs that nobody reads out before you're asked
  let n = 0;

  const cue = (name, fields = {}) => cues.push({ cue: name, ...fields });
  function say(who, text, more = {}) {
    const read = who === 'host' || who === 'announcer' ? aloud(text) : text;
    cue('say', { n: ++n, who, text, ...(read !== text && { aloud: read }), ...more });
  }
  const host = (text, more) => say('host', text, more);

  /** The guest answers with one of its own sentences, and the host has something to say about that. Or it says nothing. */
  function answer(q, mood) {
    const { id, kind, skip } = questions.find((one) => one.q === q);
    const line = lines[q]?.id === id && sentencesOf(texts[id])[lines[q].n];
    if (!line || skip.includes(line.paragraph)) return;
    say(id, line.text, { mood, from: { id, paragraph: line.paragraph } });
    const reply = kind !== 'feel' && backchat(kind, line.text, said);
    if (reply) host(reply, { aside: true });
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
  const whole = lost[0]?.kind === 'paragraph';

  // ---- what's coming
  if (keeper) {
    cue('tease', { id: keeper.id, seat: 3, holding: lost.map(({ key }) => key) });
    say('announcer', `Tonight: ${whole ? some(lost.length, 'lost paragraph') : 'a paragraph with a secret'}!`);
  }

  // ---- before the titles: the one everybody would have picked
  if (star) {
    cue('enter', { id: star.id, seat: 2, mood: 'smug', already: true });
    if (keeper) say('announcer', `And a file that ${/final/i.test(star.name) ? 'swears' : 'thinks'} it's the final.`);
    cue('caption', { big: star.name, small: saved(star) });
    host(asks.claim);
    answer('claim', 'smug');
    host('The sweater says...', { reads: family.sure ? 'NOT' : 'NOT?' });
    host(`You are ${family.sure ? 'NOT' : 'PROBABLY not'} the final!`, { mood: 'shout' });
    cue('verdict', { id: star.id, final: false });
  }

  // ---- the folder
  cue('titles');
  say('announcer', "Who's the Final? The ugly sweater special!");
  const justCame = woke?.changed.some(({ id, isNew }) => isNew && id === star?.id);
  cue('folder', { place, ids: inFolder, ...(justCame && { fresh: star.id }) });
  if (justCame && woke.quiet >= WORTH_SAYING) cue('caption', { big: `The agent looked ${inWords(woke.quiet)} times. Nothing new.`, small: `Then somebody saved ${called(star)}` });
  host(`${capital(some(copies.length, 'cop'))} of ${show.start ? `“${show.start}”` : 'the same thing'} in your ${place ? `${place} ` : ''}folder. ${howMany(copies.length, show.saysFinal)}`.trim());

  // ---- the results
  cue('sweater');
  cue('caption', { big: 'Each stitch is a paragraph', small: "Follow one down. A hole means that copy hasn't got it", knit: {} });
  host('My mother knitted the evidence. A row for each copy.', { mood: 'proud', knit: {} });

  if (star) {
    const row = { id: star.id };
    const since = sinceSplit(family, star.id, final.id);
    const letter = since && newWords(family, texts, star.id, since[0])?.letter;
    if (since) {
      cue('caption', {
        big: letter ? `${letter.was} → ${letter.now}` : since[0] ? capital(some(since[0], 'new word')) : 'Not one new word',
        small: `${letter ? 'One letter. ' : ''}Another copy has had ${since[1]} ${letter ? `new word${since[1] === 1 ? '' : 's'} ` : ''}since`,
        knit: row,
      });
    }
    host(`This row is you. ${reason(show, family, texts)}`, { knit: row });
    if (cut) {
      const stitch = { ...row, columns: [cut.column] };
      const by = of(cut.by).by ?? 'Somebody', day = onDay(of(cut.by).saved, zone, latest);
      const { paragraph, text } = ownWords(star.id, cut);
      cue('caption', { big: `Cut by ${by === 'Somebody' ? 'somebody' : by}${day}`, small: `Still in ${bare(star.name)}`, knit: stitch });
      // Better still if that's where its only letter went.
      const already = letter?.paragraph === paragraph && of(cut.by).saved < star.saved;
      host(already ? `In a bit that ${by === 'Somebody' ? 'somebody' : by} had already cut!` : `${by} cut this bit${day}, and you've still got it.`, { knit: stitch });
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
    cue('enter', { id: keeper.id, seat: 3, mood: 'cry', holding: lost.map(({ key }) => key) });
    if (here(keeper)) cue('caption', { big: keeper.name, small: whole ? `Has ${some(lost.length, 'paragraph')} the final has never seen` : 'Rewrote a paragraph, and nobody told the final' });
    else cue('caption', { big: `${keeper.name}${keeper.saved ? `, as it was${onDay(keeper.saved, zone, latest)}` : ''}`, small: `Saved over. Has ${some(lost.length, 'paragraph')} that ${lost.length > 1 ? 'are' : 'is'} in no file any more` });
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
  host(`${called(final)}!${praise(final, family)}`);

  // ---- the paragraphs it never met
  if (lost.length) {
    const more = family.lost.filter(({ kind }) => kind === 'paragraph').length;
    host(whole ? `But there ${more > 1 ? 'are' : 'is'} ${some(more, 'paragraph')} you've never met.` : `But ${lost[0].by ?? 'somebody'} rewrote one of your paragraphs, and nobody told you.`);
    cue('reunion', { id: final.id, from: lost[0].from, keys: lost.map(({ key }) => key) });
    // One is read out. The others are read when you stitch them in.
    const { text, ...from } = ownWords(lost[0].from, lost[0]);
    say(from.id, text, { mood: 'soft', key: lost[0].key, from });
    host(asks.feel);
    answer('feel', 'cry');
    host(family.lost.length > 1 ? 'Do they go back in?' : 'Does it go back in?', { aside: true });
    cue('ask', { keys: family.lost.map(({ key }) => key) });
    asked = family.lost.filter(({ key }) => key !== lost[0].key).slice(0, READ_OUT);
    if (place) cue('folder', { place, ids: inFolder, added: RESCUED, when: 'in' });
    host('Go home. Be one document.', { when: 'in' });
    host('Cold. Very cold. Go home.', { when: 'out' });
  } else {
    host(asks.found);
    answer('found', 'shy');
    host('And nobody lost a word. That never happens. Get off my stage.');
  }

  cue('credits', { lines: credits({ family, final, zone }) });
  for (const one of asked) cue('thread', { n: ++n, who: one.from, text: ownWords(one.from, one).text, key: one.key }); // the stage has nothing to do for these
  return cues;
}

/**
 * The short show about a line that a visitor put into the speech. `mine` is the version it was in, `over` is the file that has
 * been saved on top of it, and `feels` is what the final has to say, as in the big show: { text, paragraph }.
 */
export function writeLoss({ family, strangers = [], texts, zone, mine, over, feels }) {
  const { copies, final, of, called } = castShow({ family });
  const [lost] = family.lost;
  const files = [...copies, ...strangers].map(({ id }) => id);
  const holding = files.filter((id) => texts[id].some((text) => text.includes(lost.text))).length;
  const [{ name, saved }, { by }] = [of(mine), of(over)];
  let n = 0;
  const say = (who, text, more = {}) => {
    const read = who === 'host' ? aloud(text) : text;
    return { cue: 'say', n: ++n, who, text, ...(read !== text && { aloud: read }), ...more };
  };
  return [
    { cue: 'folder', ids: files, fresh: over, note: 'yours' },
    { cue: 'caption', big: `${read(saved, zone, { weekday: 'long' })}, ${clock(saved, zone)}`, small: `You save your line in ${name}` },
    say('host', `${capital(onDay(saved, zone).trim())} you put your line in the speech.`),
    { cue: 'over', by },
    { cue: 'caption', big: `Then ${by} saves over it`, small: 'Same name, older copy, no questions asked' },
    say('host', `Then ${by} saved his old copy on top of you. Classic ${by}.`),
    { cue: 'caption', big: `Your line is in ${holding} of these ${files.length} files`, small: 'Every word of them looked through, just now' },
    say('host', `${capital(inWords(files.length))} files, and your line is in ${holding ? inWords(holding) : 'none'} of them.`),
    { cue: 'enter', id: mine, seat: 3, mood: 'cry', holding: [lost.key] },
    { cue: 'caption', big: `${name}, as it was${onDay(saved, zone)}`, small: 'Saved over. Has one paragraph that is in no file any more' },
    say('host', 'Somebody saved over you! So who is this little one?'),
    { cue: 'reunion', id: final.id, from: mine, keys: [lost.key] },
    { cue: 'caption', big: final.name, small: `${family.sure ? 'The real final' : 'Probably the final'}. It never got your line` },
    say('host', `${called(final)}. Here's a paragraph you've never met.`),
    say(mine, lost.text, { mood: 'soft', key: lost.key, from: { id: mine, paragraph: texts[mine].indexOf(lost.text) } }),
    say('host', 'How do you feel?'),
    say(final.id, feels.text, { mood: 'cry', from: { id: final.id, paragraph: feels.paragraph } }),
    say('host', 'Does it go back in?', { aside: true }),
    { cue: 'ask', keys: [lost.key] },
    say('host', 'Go home. Be one document.', { when: 'in' }),
    say('host', 'Cold. Very cold. Go home.', { when: 'out' }),
  ];
}

function howMany(copies, saysFinal) {
  if (copies < 2) return '';
  if (!saysFinal) return 'Not one of them says which is the final.';
  if (saysFinal === 1) return "One of them says it's the final. We'll see about that.";
  return `${saysFinal === copies ? 'All of them' : capital(inWords(saysFinal))} say they're the final.`;
}

function credits({ family, final, zone }) {
  const kept = family.cut.length;
  const by = [...new Set(family.lost.map((one) => one.by).filter(Boolean))];
  return [
    `${family.sure ? 'The final' : 'Probably the final'}: ${final.name}${final.by ? `, by ${final.by}` : ''}${final.saved ? `, saved at ${clock(final.saved, zone)}` : ''}`,
    family.lost.length && `Lost and found: ${some(family.lost.length, 'paragraph')}${by.length ? `, by ${by.join(' and ')}` : ''}`,
    kept && `Cut before, and staying cut: ${some(kept, 'paragraph')}`,
    'Sweaters: Monty’s mother',
    'Everything the guests said is written in them',
    'No file was changed, renamed or deleted in the making of this show',
  ].filter(Boolean);
}
