// The public page: the made-up folder's show, and yours if you drop one on it.
import { ask } from './ask.js';
import { filesFrom, readFiles, showsFrom, shuffled } from './own.js';
import { createPlayer, finish, writeDiary } from './player.js';
import { rescue } from './engine/rescue.js';
import { readWord } from './engine/word.js';

const $ = (selector) => document.querySelector(selector);
const RECORDED = 'recorded/';
const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const RESCUED = 'THE ACTUAL FINAL.docx';

let picks = []; // the lost paragraphs that are going back in

const player = createPlayer({
  async onAsk({ lost }) {
    const answer = await ask($('.show'), lost);
    picks = lost.filter(({ key }) => answer.in.includes(key));
    return answer;
  },
  onEnd: afterwards,
  bug({ kind, made }) {
    if (kind === 'yours') return 'Your files. Nothing leaves this browser.';
    if (kind === 'swapped') return 'The same files, with the names swapped round.';
    const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' }).format(new Date(made));
    return `${kind === 'rehearsal' ? 'Rehearsal, recorded' : 'Recorded on the Sprite'} ${day}. The folder is made up.`;
  },
});

function play(show) {
  picks = [];
  player.play(show);
}

// ---------------------------------------------------------------- afterwards

/** The Word files behind a show: a visitor's are in memory, and the made-up ones are fetched when they're needed. */
async function copiesOf({ copies, family, strangers, originals }) {
  if (copies) return copies;
  return Promise.all([...family.copies, ...strangers].map(async ({ id, name }) => {
    const bytes = new Uint8Array(await (await fetch(RECORDED + originals[id])).arrayBuffer());
    return { id, name, bytes, ...await readWord(bytes) };
  }));
}

function afterwards(show) {
  const { family, kind } = show;
  const chosen = picks;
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
    const copies = shuffled(await copiesOf(show));
    play({ ...showsFrom(copies)[0], kind: 'swapped', copies });
  }

  finish({
    heading: chosen.length ? RESCUED : 'The final has left the building',
    what: chosen.length
      ? `${final}, with ${chosen.length > 1 ? `${chosen.length} paragraphs put back as tracked changes` : 'one paragraph put back as a tracked change'}. Nothing else in it was touched.`
      : `It’s ${final}. Nothing was put back into it.`,
    buttons: [
      chosen.length && ['Download it', download],
      ['Watch it again', () => play(show)],
      ['Swap all the names round', swap],
      ['Put your own folder on', '#yours'],
    ],
    aside: {
      yours: 'Made in your browser, from your own file.',
      swapped: 'It’s the same document as last time. Names don’t count.',
    }[kind] ?? 'With a real folder this lands back in your Box, next to the others. Names don’t count, so swap them round and see who wins.',
  });
}

// ---------------------------------------------------------------- your own folder

function said(text) {
  $('.said').hidden = !text;
  $('.said').textContent = text;
}

async function take(files) {
  said('Reading them…');
  const { copies, refused } = await readFiles(files);
  const left = refused.map(({ name, why }) => `${name}: ${why}`).join(' ');
  const shows = copies.length > 1 ? showsFrom(copies) : [];
  if (!shows.length) {
    said([copies.length > 1 ? 'No two of these are versions of the same thing, so there’s nobody to argue.' : 'That needs at least two Word files.', left].filter(Boolean).join(' '));
    return;
  }
  said(left && `Left out. ${left}`);
  play({ ...shows[0], copies });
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
player.pose(demo);
$('#start').onclick = () => play(demo);
$('#start').disabled = false;

const status = await fetch('api/status').catch(() => null);
// There may be no agent behind this copy of the page.
if (status?.ok && status.headers.get('content-type')?.includes('json')) writeDiary((await status.json()).diary);
