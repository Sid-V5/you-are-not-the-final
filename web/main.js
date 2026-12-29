// The public page: the visitor's own line comes first, then the made-up folder's show, and yours if you drop one on it.
import { layOut } from './evidence.js';
import { createFront } from './front.js';
import { mend } from './mend.js';
import { filesFrom, filesOf, readFiles, sampleMessyCopies, showsFrom, shuffled } from './own.js';
import { createPlayer, finish, orIsIt, putBackIn, writeDiary } from './player.js';
import * as sound from './sound.js';
import { FEWEST, loseLine, placeIn, READY_LINES, wordCount } from './toast.js';
import { familiesOf } from './engine/family.js';
import { rescue } from './engine/rescue.js';

const $ = (selector) => document.querySelector(selector);
const RECORDED = 'recorded/';
const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const RESCUED = 'THE ACTUAL FINAL.docx';

let picks = []; // the lost paragraphs that are going back in
let diaryEntries = []; // the diary as shown, updated with what you really put back on this page
let knownToast = null; // hashes of pre-recorded toast MP3s, from web/toast/index.json
let liveRoastLeft = 0; // remaining live Gemini + Deepgram roasts on the Sprite today
let readyAt = 0;

/** Decodes a base64 MP3 from /api/roast into raw bytes for Web Audio playback. */
function decodeBase64(text) {
  if (!text) return null;
  const bin = atob(text);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

let liveSprite = false; // true when /api/status answered from the live Sprite (never overwrite real Box diary)

function setPrivacyCopy(live) {
  const copy = live
    ? 'Live on Fly.io Sprite · Gemini & Deepgram roast your line (nothing stored)'
    : 'Nothing you write leaves this browser.';
  for (const el of document.querySelectorAll('[data-privacy]')) {
    el.textContent = copy;
    el.classList.toggle('live', live);
  }
}

/** Asks the Sprite for a bespoke Monty roast (Gemini + Deepgram). Gives null if slow (>12.5s) or unavailable. */
async function requestLiveRoast(line) {
  if (liveRoastLeft <= 0) return null;
  try {
    const reply = await fetch('api/roast', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ line }),
      signal: AbortSignal.timeout(12500),
    });
    if (!reply.ok) {
      if (reply.status === 429) {
        liveRoastLeft = 0;
        setPrivacyCopy(false);
      }
      return null;
    }
    const data = await reply.json();
    liveRoastLeft = Math.max(0, liveRoastLeft - 1);
    if (liveRoastLeft === 0) setPrivacyCopy(false);
    return { ...data, audioBytes: decodeBase64(data.audio) };
  } catch {
    return null;
  }
}

const player = createPlayer({
  uncover: (ms) => front.leave(ms),
  async onAsk(asked) {
    const answer = await mend($('.show'), asked);
    picks = asked.lost.filter(({ key }) => answer.in.includes(key));
    return answer;
  },
  onEnd: afterwards,
  bug({ kind, made, liveSent }) {
    if (kind === 'yours') return 'Your files. Nothing leaves this browser.';
    if (kind === 'swapped') return 'Same files, names swapped round';
    if (kind === 'toast') return liveSent ? 'Your line · live Sprite roast (nothing is stored).' : 'Your line. Nothing leaves this browser.';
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

/** A Word-like tracked-change preview of what was put back into the final. */
function trackedPreview(finalName, chosen) {
  const wrap = document.createDocumentFragment();
  const bar = document.createElement('p');
  bar.className = 'doc-bar';
  const left = document.createElement('span');
  left.textContent = RESCUED;
  const right = document.createElement('span');
  right.textContent = `Tracked change in ${finalName}`;
  bar.append(left, right);

  const body = document.createElement('div');
  body.className = 'doc-body';
  for (const one of chosen.slice(0, 2)) {
    const p = document.createElement('p');
    p.className = 'doc-ins';
    const ins = document.createElement('ins');
    ins.textContent = one.text;
    const meta = document.createElement('span');
    meta.className = 'doc-meta';
    meta.textContent = `Inserted by ${one.by || 'You'} · Word tracked change (w:ins)`;
    p.append(ins, meta);
    body.append(p);
  }
  wrap.append(bar, body);
  return wrap;
}

/** Keeps the public diary honest about how many paragraphs were really put back in this session. */
function recordPutBack(count) {
  const base = diaryEntries.filter(({ did }) => did !== 'put back');
  diaryEntries = [...base, { at: new Date().toISOString(), did: 'put back', count }];
  writeDiary(diaryEntries);
}

function afterwards(show) {
  const { family, kind, before } = show;
  const chosen = picks;
  const mine = kind === 'toast';
  const final = family.copies.find(({ id }) => id === family.final).name;

  if (!liveSprite && show === demo && family.lost.length) recordPutBack(chosen.length);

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
  const roastCue = mine && show.cues.find((c) => c.roast && c.cue === 'say');
  async function copyRoast() {
    if (!roastCue) return;
    const quote = `Monty Clinch on my speech line: “${roastCue.text}” — You Are Not the Final`;
    await navigator.clipboard?.writeText(quote);
    $('.after .aside').textContent = 'Copied Monty’s roast to your clipboard.';
  }

  finish({
    heading: chosen.length ? RESCUED : 'The final has left the building',
    what: chosen.length
      ? `${putBackIn(final, chosen.length)}. Nothing else in it was touched.`
      : `It’s ${family.sure ? '' : 'probably '}${final}. Nothing was put back into it.`,
    preview: chosen.length ? trackedPreview(final, chosen) : null,
    buttons: [
      chosen.length && [`Download ${RESCUED}`, download],
      mine && roastCue && navigator.clipboard && ['Copy Monty’s roast', copyRoast],
      show === demo && !$('#toast').hidden && ['Lose a line of your own', '#toast'],
      !$('.memory').hidden && ['Take its memory away', forget],
      ['Swap all the names round', swap],
      mine && ['Lose another line', '#toast'],
      kind === 'yours' ? ['Did I get it wrong?', '#wrong'] : ['Put your own folder on', '#yours'],
      mine ? ['Watch the full show', () => play(demo)] : ['Watch it again', () => play(show)],
    ],
    aside: {
      yours: family.sure ? 'All of this happened in your browser.' : 'I wasn’t certain it’s this one. If I got it wrong, tell me which it is and I’ll do the show again.',
      toast: 'Your line is inside the downloaded Word file as a real tracked change (w:ins). On your own Box folder, the Sprite uploads THE ACTUAL FINAL.docx straight to Box via Fly.io’s keyless connector.',
      swapped: before === family.final ? 'It’s the same document as last time. Names don’t count.'
        : 'It’s not the same document as last time. These files don’t all say when they were saved, so I was guessing.',
    }[kind] ?? 'With a real folder this lands back in your Box, next to the others.',
  });
}

// ---------------------------------------------------------------- a line of your own (first screen + #toast)

function wireToastForm(form, { fillButton, submitButton }) {
  const line = form.querySelector('textarea');
  const meter = form.querySelector('.meter');
  const trouble = form.querySelector('.said');

  const updateMeter = () => {
    const n = wordCount(line.value);
    if (!n) {
      meter.textContent = `0 of ${FEWEST} words minimum`;
      meter.className = 'meter';
    } else if (n < FEWEST) {
      meter.textContent = `${n} of ${FEWEST} words — ${FEWEST - n} more to go`;
      meter.className = 'meter short';
    } else {
      meter.textContent = `${n} words — ready for Tom`;
      meter.className = 'meter ready';
    }
  };
  updateMeter();

  line.oninput = () => {
    trouble.hidden = true;
    updateMeter();
  };
  line.onkeydown = (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault(); // one line is all you get
    form.requestSubmit();
  };
  if (fillButton) {
    fillButton.onclick = () => {
      line.value = READY_LINES[readyAt++ % READY_LINES.length];
      trouble.hidden = true;
      updateMeter();
      submitButton.focus({ preventScroll: true });
    };
  }
  for (const chip of form.querySelectorAll('.dare-chip')) {
    chip.onclick = () => {
      line.value = chip.dataset.dare;
      trouble.hidden = true;
      updateMeter();
      form.requestSubmit();
    };
  }
  form.onsubmit = async (event) => {
    event.preventDefault();
    sound.wake(); // while it's still your press
    const raw = line.value.trim();
    if (!raw) {
      line.value = READY_LINES[readyAt++ % READY_LINES.length];
      updateMeter();
    }
    const text = line.value.trim();
    // Validate BEFORE hitting /api/roast so invalid or duplicate lines never cause 400s or waste quota.
    if (wordCount(text) < FEWEST) {
      trouble.hidden = false;
      trouble.textContent = 'Six words at least, please. Nobody misses a short one.';
      return;
    }
    submitButton.disabled = true;
    await copiesOf(demo).then((copies) => loseLine(text, demo, copies, { knownToast }))
      .then((show) => {
        trouble.hidden = true;
        const pendingRoast = liveRoastLeft > 0 && text.length <= 160 ? requestLiveRoast(text) : null;
        if (pendingRoast) {
          show.liveSent = true;
          show.pendingRoast = pendingRoast;
          show.onLiveRoast = (live) => {
            $('.bug').textContent = live.audioBytes
              ? 'Your line · roasted live by Gemini + Deepgram (nothing stored).'
              : 'Your line · roasted live by Gemini (nothing stored).';
          };
          show.onLiveFallback = () => {
            $('.bug').textContent = 'Your line · local counted joke (live roast fell back).';
          };
        }
        return play(show);
      })
      .catch((error) => { trouble.hidden = false; trouble.textContent = error.message; });
    submitButton.disabled = false;
  };
}

function invite() {
  const place = placeIn(demo);
  $('#toast').hidden = !place;
  if (!place) return;
  const sectionForm = $('#toast .invite');
  for (const part of ['name', 'above', 'below']) sectionForm.querySelector(`.${part}`).textContent = place[part];
  wireToastForm(sectionForm, {
    fillButton: sectionForm.querySelector('.fill-ready'),
    submitButton: sectionForm.querySelector('button[type="submit"]'),
  });
  const heroForm = $('#hero-toast');
  if (heroForm) {
    wireToastForm(heroForm, {
      fillButton: $('#fill-hero'),
      submitButton: $('#lose-hero'),
    });
    $('#lose-hero').disabled = false;
  }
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

$('#sample-folder').onclick = async ({ currentTarget: btn }) => {
  sound.wake();
  btn.disabled = true;
  said('Building 4 messy drafts in your browser…');
  try {
    const base = (await copiesOf(demo))[0].bytes;
    const copies = await sampleMessyCopies(base);
    const show = yours(copies);
    said('');
    if (show) play(show);
  } catch (error) {
    said(error.message);
  } finally {
    btn.disabled = false;
  }
};

// Hide any unfilled placeholder repo link until make-public.sh sets the real repository URL.
for (const link of document.querySelectorAll('a[href*="CODE-ADDRESS"]')) link.hidden = true;

// ---------------------------------------------------------------- opening up

const [demoJson, toastIndex] = await Promise.all([
  fetch(`${RECORDED}episode.json`).then((r) => r.json()),
  fetch('toast/index.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
]);
if (Array.isArray(toastIndex)) knownToast = new Set(toastIndex);
const demo = { base: RECORDED, ...demoJson };
let screen;
const front = createFront($('.front'), (seen) => {
  screen = seen;
  player.frame(screen);
});
player.pose(demo, screen);
offerToForget(demo);
invite();

const watchBigShow = () => {
  sound.wake();
  sound.sounds.jingle();
  play(demo);
};
$('#start').onclick = watchBigShow;
$('#start').disabled = false;
if ($('#watch-hero')) {
  $('#watch-hero').onclick = watchBigShow;
  $('#watch-hero').disabled = false;
}

// There may be no agent behind this copy of the page. Then it's the diary that was recorded with the show.
const [status, roastInfo] = await Promise.all([
  fetch('api/status').catch(() => null),
  fetch('api/roast').catch(() => null),
]);
const live = Boolean(status?.ok && status.headers.get('content-type')?.includes('json'));
liveSprite = live;
diaryEntries = live ? (await status.json()).diary : await (await fetch(`${RECORDED}diary.json`)).json();
writeDiary(diaryEntries);
if (roastInfo?.ok && roastInfo.headers.get('content-type')?.includes('json')) {
  const { left = 0 } = await roastInfo.json().catch(() => ({}));
  liveRoastLeft = left;
  if (left > 0) setPrivacyCopy(true);
}
