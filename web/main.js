// The public page: the made-up folder's show, and yours if you drop one on it.
import { layOut } from './evidence.js';
import { createFront } from './front.js';
import { mend } from './mend.js';
import { filesFrom, filesOf, readFiles, showsFrom, shuffled } from './own.js';
import { createPlayer, finish, orIsIt, putBackIn, writeDiary } from './player.js';
import * as sound from './sound.js';
import { loseLine, placeIn } from './toast.js';
import { familiesOf } from './engine/family.js';
import { rescue } from './engine/rescue.js';

const $ = (selector) => document.querySelector(selector);
const RECORDED = 'recorded/';
const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const RESCUED = 'THE ACTUAL FINAL.docx';

let picks = []; // the lost paragraphs that are going back in

const player = createPlayer({
  uncover: (ms) => front.leave(ms),
  async onAsk(asked) {
    const answer = await mend($('.show'), asked);
    picks = asked.lost.filter(({ key }) => answer.in.includes(key));
    return answer;
  },
  onEnd: afterwards,
  bug({ kind, made }) {
    if (kind === 'yours') return 'Your files. Nothing leaves this browser.';
    if (kind === 'swapped') return 'Same files, names swapped round';
    if (kind === 'toast') return 'Your line. Nothing leaves this browser.';
    const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(made));
    return `${kind === 'rehearsal' ? 'Rehearsal' : 'Recorded on the Sprite'}, ${day}. Made-up folder.`;
  },
});

function play(show) {
  picks = [];
  $('.wrong').hidden = true;
  offerToForget(show);
  if (show.kind === 'yours') orIsIt(show, (id) => play(yours(show.copies, show.family, id)));
  player.play(show);
}

/** The show about one family of a visitor's files: the biggest, or the one that was on just now. */
const yours = (copies, last, final) => {
  const shows = showsFrom(copies, final);
  const show = shows.find(({ family }) => family.copies.some(({ id }) => id === last?.final)) ?? shows[0];
  return show && { ...show, copies };
};

// ---------------------------------------------------------------- afterwards

/** The Word files behind a show: a visitor's are in memory, and the made-up ones are fetched when they're needed. */
let fetched;
async function copiesOf(show) {
  return show.copies ?? (fetched ??= filesOf(show, async (file) => new Uint8Array(await (await fetch(RECORDED + file)).arrayBuffer())).catch((error) => {
    fetched = null; // so that it can be tried again
    throw error;
  }));
}

/** The evidence without the copies that only the Sprite has. Everything is worked out again each time, from the Word files. */
function offerToForget(show) {
  const form = $('.memory');
  form.hidden = !show.family.copies.some(({ gone }) => gone);
  form.reset();
  const keeper = show.kind === 'toast' ? 'this page' : 'the Sprite';
  form.querySelector('[value=kept] + span').textContent = `With what ${keeper} kept`;
  const tell = ({ copies, lost }, took) => {
    const kept = copies.filter(({ gone }) => gone).length;
    form.querySelector('b').textContent = lost.length;
    form.querySelector('[role=status] span').textContent = [
      `paragraph${lost.length === 1 ? '' : 's'} missing.`,
      kept ? `${lost.length === 1 ? 'It was' : 'They were'} in a copy that somebody saved over. Only ${keeper} still has it.` : 'Nobody would ever have known.',
      took && `(Worked out again just now, in your browser, in ${took} ms.)`,
    ].filter(Boolean).join(' ');
  };
  tell(show.family);
  // Every copy keeps its colour, so that all you see change is what the Sprite remembered.
  const colours = show.family.knit.rows.map(({ id }) => id);
  const inTheirColours = ({ rows, ...knit }) => ({ ...knit, rows: rows.map((row) => ({ ...row, stitches: row.stitches.map((n) => (n === null ? null : colours.indexOf(rows[n].id))) })) });
  form.onchange = async () => {
    const all = await copiesOf(show);
    const began = performance.now();
    const { families: [family] } = familiesOf(form.elements.memory.value === 'kept' ? all : all.filter(({ gone }) => !gone));
    tell(family, Math.max(1, Math.round(performance.now() - began)));
    layOut({ svg: $('.pullover'), care: $('.care'), tree: $('.branches'), room: $('.room') }, { ...show, family: { ...family, knit: inTheirColours(family.knit) } });
  };
}
function forget() {
  $('.memory').scrollIntoView();
  $('.memory [value=today]').click();
}

function afterwards(show) {
  const { family, kind, before } = show;
  const chosen = picks;
  const mine = kind === 'toast';
  const final = family.copies.find(({ id }) => id === family.final).name;

  async function download() {
    const { bytes } = (await copiesOf(show)).find(({ id }) => id === family.final);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([await rescue(bytes, chosen)], { type: WORD }));
    link.download = RESCUED;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  }
  async function swap() {
    play({ ...yours(shuffled(await copiesOf(show)), family), kind: 'swapped', before: family.final });
  }

  finish({
    heading: chosen.length ? RESCUED : 'The final has left the building',
    what: chosen.length
      ? `${putBackIn(final, chosen.length)}. Nothing else in it was touched.`
      : `It’s ${family.sure ? '' : 'probably '}${final}. Nothing was put back into it.`,
    buttons: [
      chosen.length && ['Download it', download],
      show === demo && !$('#toast').hidden && ['Lose a line of your own', '#toast'],
      !$('.memory').hidden && ['Take its memory away', forget],
      !mine && ['Swap all the names round', swap],
      mine && ['Lose another line', '#toast'],
      kind === 'yours' ? ['Did I get it wrong?', '#wrong'] : ['Put your own folder on', '#yours'],
      mine ? ['Watch the big show', () => play(demo)] : ['Watch it again', () => play(show)],
    ],
    aside: {
      yours: family.sure ? 'All of this happened in your browser.' : 'I wasn’t certain it’s this one. If I got it wrong, tell me which it is and I’ll do the show again.',
      toast: 'This page kept the copy that Tom saved over. In your Box folder, that’s the Sprite’s job.',
      swapped: before === family.final ? 'It’s the same document as last time. Names don’t count.'
        : 'It’s not the same document as last time. These files don’t all say when they were saved, so I was guessing.',
    }[kind] ?? 'With a real folder this lands back in your Box, next to the others.',
  });
}

// ---------------------------------------------------------------- a line of your own

function invite() {
  const place = placeIn(demo);
  const form = $('.invite');
  const [line, button, trouble] = ['textarea', 'button', '.said'].map((one) => form.querySelector(one));
  $('#toast').hidden = !place;
  if (!place) return;
  for (const part of ['name', 'above', 'below']) form.querySelector(`.${part}`).textContent = place[part];
  line.onkeydown = (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault(); // one line is all you get
    form.requestSubmit();
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    sound.wake(); // while it's still your press
    button.disabled = true;
    await copiesOf(demo).then((copies) => loseLine(line.value.trim() || line.placeholder, demo, copies))
      .then((show) => { trouble.hidden = true; return play(show); })
      .catch((error) => { trouble.hidden = false; trouble.textContent = error.message; });
    button.disabled = false;
  };
}

// ---------------------------------------------------------------- your own folder

function said(text) {
  $('#yours .said').hidden = !text;
  $('#yours .said').textContent = text;
}

async function take(files) {
  said('Reading them…');
  const { copies, refused } = await readFiles(files);
  const left = refused.map(({ name, why }) => `${name}: ${why}`).join(' ');
  const show = copies.length > 1 && yours(copies);
  if (!show) {
    said([copies.length > 1 ? 'No two of these are versions of the same thing, so there’s nobody to argue.' : 'That needs at least two Word files.', left].filter(Boolean).join(' '));
    return;
  }
  said(left && `Left out. ${left}`);
  play(show);
}

$('#files').onchange = ({ target }) => {
  if (target.files.length) take([...target.files]);
  target.value = '';
};
for (const kind of ['dragenter', 'dragover', 'dragleave', 'drop']) {
  addEventListener(kind, (event) => {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    $('.drop').classList.toggle('over', kind === 'dragenter' || kind === 'dragover');
    if (kind === 'drop') filesFrom(event.dataTransfer).then(take);
  });
}

// ---------------------------------------------------------------- opening up

const demo = { base: RECORDED, ...await (await fetch(`${RECORDED}episode.json`)).json() };
let screen;
const front = createFront($('.front'), (seen) => {
  screen = seen;
  player.frame(screen);
});
player.pose(demo, screen);
offerToForget(demo);
invite();
$('#start').onclick = () => {
  sound.wake();
  sound.sounds.jingle();
  play(demo);
};
$('#start').disabled = false;

// There may be no agent behind this copy of the page. Then it's the diary that was recorded with the show.
const status = await fetch('api/status').catch(() => null);
const live = status?.ok && status.headers.get('content-type')?.includes('json');
writeDiary(live ? (await status.json()).diary : await (await fetch(`${RECORDED}diary.json`)).json());
