// Where you mend the final. Its row of the results is in a hoop, with a hole for each paragraph it never got, and beside
// it is the same place in the Word file. Nothing goes back in without this.
import { badge, dice, hostHead, ink, line, path, put, safe, shape } from './cast.js';
import { diffWords } from './engine/compare.js';
import { tagsFor } from './engine/script.js';
import * as sound from './sound.js';
import { stitches, wool } from './wool.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Where something goes: between two paragraphs of the final, or, for a rewording, over one of them. */
const placeOf = ({ kind, at, after }) => (kind === 'paragraph' ? { above: after, below: after + 1 } : { above: at - 1, below: at + 1 });

// ---------------------------------------------------------------- the hoop

const [WIDE, HIGH] = [640, 540];
const [MIDDLE, CENTRE, RX, RY] = [WIDE / 2, 262, 300, 238]; // of the hoop
const [FROM, INTO] = [{ y: 96, h: 80 }, { y: 292, h: 100 }]; // the two rows
const CELL = 71; // how wide a stitch is
const FITS = 5; // stitches that can be seen from end to end. With more than that the hoop moves along

const needle = `<g class="needle">${shape('M-5 0q5-12 10 0L1.4 74h-2.8z', '#e6ecf2', 3)}<path d="M0-3v9" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/></g>`;
const knitted = (n, x, { y, h }) => `<rect x="${x}" y="${y}" width="${CELL + 0.6}" height="${h}" fill="url(#mend${n})"/>`;
const hole = (x, { y, h }) => `<rect x="${x}" y="${y}" width="${CELL}" height="${h}" fill="#2a0713"/>${path([0, 1, 2, 3].map((i) => `M${x + 8} ${(y + h * (0.16 + i * 0.24)).toFixed(1)}q27 ${h * 0.11} 54 0`).join(''), 'fill="none" stroke="#c2143b" stroke-width="3"')}`;

/** One loose thread: the giver's stitch, the wool that hangs from it, and the same with the hole filled in. */
function threadOf({ key }, n, colour, x) {
  const middle = x + CELL / 2;
  const [start, end] = [FROM.y + FROM.h - 6, INTO.y + 6];
  const sway = dice(key)() * 10 - 5;
  const strand = (d) => line(d, 11) + line(d, 6, wool(colour));
  const frame = (width, paint) => `<rect x="${x + 2}" y="${INTO.y + 2}" width="${CELL - 4}" height="${INTO.h - 4}" rx="4" fill="none" stroke="${paint}" stroke-width="${width}"/>`;
  return `<g class="thread" data-key="${safe(key)}">${knitted(colour, x, FROM)}
    <g class="filled">${knitted(colour, x, INTO)}${strand(`M${middle} ${start}V${end}`)}</g>
    <g class="loose">${strand(`M${middle} ${start}c${(sway - 16).toFixed(1)} 14 ${(sway + 17).toFixed(1)} 22 ${sway.toFixed(1)} 38`)}<g transform="translate(${(middle + sway).toFixed(1)} ${start + 38})">${needle}</g></g>
    <g class="round">${frame(9, ink)}${frame(4, '#fff')}</g>
    ${put(middle, FROM.y + 34, `<circle r="17" fill="#fffdf4" stroke="${ink}" stroke-width="4"/><text y="7.5" text-anchor="middle" class="block" font-size="20" fill="${ink}">${n + 1}</text>`)}
    <rect x="${x}" y="${FROM.y}" width="${CELL}" height="${INTO.y + INTO.h - FROM.y}" fill="#0000"/></g>`;
}

/** The hoop, and how far along each thread is: { svg, along: { KEY: x } }. */
function hoop({ family }, lost) {
  const tags = tagsFor(family.copies);
  const row = (id) => family.knit.rows.find((one) => one.id === id).stitches;
  const mine = row(family.final);
  const givers = [...new Set(lost.map(({ from }) => from))];
  const lostIn = (c) => lost.find(({ column }) => column === c);
  const theirs = (c) => row(lostIn(c)?.from ?? givers[0])[c];
  // What was taken out of the final isn't missing, so that's no hole here.
  const columns = mine.map((_, c) => c).filter((c) => mine[c] !== null || lostIn(c));
  const used = [...new Set(columns.flatMap((c) => [mine[c], theirs(c)]).filter((n) => n !== null))];
  const stitch = (n, x, at) => (n === null ? hole(x, at) : knitted(n, x, at));

  const rows = columns.map((c, i) => (lostIn(c) ? '' : `<g opacity=".34">${stitch(theirs(c), i * CELL, FROM)}</g>`) + stitch(mine[c], i * CELL, INTO)).join('');
  const threads = lost.map((one, n) => threadOf(one, n, theirs(one.column), columns.indexOf(one.column) * CELL)).join('');
  const ring = (rx, width, paint) => `<ellipse cx="${MIDDLE}" cy="${CENTRE}" rx="${rx}" ry="${rx - RX + RY}" fill="none" stroke="${paint}" stroke-width="${width}"/>`;
  const svg = `<svg viewBox="0 0 ${WIDE} ${HIGH}" aria-hidden="true"><defs>${stitches('mend-base', '#0f8a4a', 26, 20)}${used.map((n) => stitches(`mend${n}`, wool(n), CELL / 3, 20)).join('')}
      <clipPath id="mend-hoop"><ellipse cx="${MIDDLE}" cy="${CENTRE}" rx="${RX}" ry="${RY}"/></clipPath></defs>
    <g clip-path="url(#mend-hoop)"><rect width="${WIDE}" height="${HIGH}" fill="url(#mend-base)"/>
      ${[FROM, INTO].map(({ y, h }) => `<rect y="${y - 6}" width="${WIDE}" height="${h + 12}" fill="#0a3b22" opacity=".5"/>`).join('')}<g class="along">${rows}${threads}</g></g>
    ${ring(RX, 36, ink)}${ring(RX, 26, '#c98d4e')}${ring(RX + 5, 5, '#e9b97c')}
    ${put(MIDDLE, CENTRE - RY - 6, `<rect x="-26" y="-17" width="52" height="30" rx="5" fill="#ffcf3a" stroke="${ink}" stroke-width="4"/><circle r="7" cy="-2" fill="#d99a1c" stroke="${ink}" stroke-width="3"/>`)}
    ${put(MIDDLE, FROM.y - 32, badge(givers.length > 1 ? 'The other copies' : tags[givers[0]], { y: 0, width: 230, turn: -2 }))}${put(MIDDLE, INTO.y + INTO.h + 42, badge(tags[family.final], { y: 0, width: 250, turn: 2 }))}</svg>`;
  return { svg, along: Object.fromEntries(lost.map(({ key, column }) => [key, (columns.indexOf(column) + 0.5) * CELL])) };
}

// ---------------------------------------------------------------- the page

const weekday = (iso, timeZone) => (iso ? ` on ${new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone }).format(new Date(iso))}` : '');
function about({ kind, by, saved, gone, same }, zone) {
  const whole = kind === 'paragraph';
  const who = `${by ?? 'Somebody'} ${whole ? 'wrote' : 'reworded'} this${weekday(saved, zone)}`;
  return `${who}${gone ? '. Then somebody saved over it.' : whole ? ', and nobody else has it.' : ', and the final never got it.'}${(same ?? null) === null ? '' : ' It may already be there in other words.'}`;
}

/** The words of a slip, marked the way Word marks a tracked change. */
function marked({ kind, was, text }) {
  if (kind === 'paragraph') return `<ins>${safe(text)}</ins>`;
  let done = 0;
  const pieces = diffWords(was, text).map(({ from, until, text: words }) => {
    const piece = safe(was.slice(done, from)) + (until > from ? `<del>${safe(was.slice(from, until))}</del>` : '') + (words ? `<ins>${safe(words)}</ins>` : '');
    done = until;
    return piece;
  });
  return pieces.join('') + safe(was.slice(done));
}

const CONTEXT = 170; // letters of the paragraph next to a slip
const ending = (text) => (text.length > CONTEXT ? `… ${text.slice(-CONTEXT).replace(/^\S*\s/, '')}` : text);
const opening = (text) => (text.length > CONTEXT ? `${text.slice(0, CONTEXT).replace(/\s\S*$/, '')} …` : text);

/** The places in the final where something could go in, each with what is above and below it. */
function places({ family, texts, zone, answers = {} }, lost) {
  const out = [];
  const paragraph = (i, part) => { if (texts[family.final][i] !== undefined) out.push(`<p>${safe(part(texts[family.final][i]))}</p>`); };
  let next = null; // the first paragraph that hasn't been shown yet
  for (const [n, one] of lost.entries()) {
    const { above, below } = placeOf(one);
    if (next === null) paragraph(above, ending);
    else if (above === next) paragraph(above, String);
    else if (above > next) {
      paragraph(next, opening);
      out.push('<p class="gap">⋯</p>');
      paragraph(above, ending);
    }
    out.push(`<label class="slip"><input type="checkbox" value="${safe(one.key)}"${answers[one.key] === 'in' ? ' checked' : ''}><b>${n + 1}</b>
      <span class="words">${marked(one)}</span><small>${safe(about(one, zone))}</small><em></em></label>`);
    next = below;
  }
  paragraph(next, opening);
  return out.join('');
}

// ---------------------------------------------------------------- mending

const THREADS = ['No', 'One loose thread', 'Two loose threads', 'Three loose threads', 'Four loose threads', 'Five loose threads'];

/**
 * Asks which of the lost paragraphs go back in. Nothing is chosen beforehand but what you chose last time.
 * `skipped` is true if nobody has heard any of them yet. Gives { in: [key], out: [key] }.
 */
export function mend(root, { lost: any, show, skipped }) {
  const order = (one) => (placeOf(one).above + placeOf(one).below) / 2;
  const lost = [...any].sort((a, b) => order(a) - order(b)); // down the page
  const several = lost.length > 1;
  const { svg, along } = hoop(show, lost);
  const form = document.createElement('form');
  form.className = 'ask';
  form.innerHTML = `<h2>${THREADS[lost.length] ?? `${lost.length} loose threads`}. <span>${several ? 'Stitch back what belongs.' : 'Does it go back in?'}</span></h2>
    <div class="hoop">${svg}</div>
    <div class="sheet"><p class="file">${safe(show.family.copies.find(({ id }) => id === show.family.final).name)}</p><div class="writing">${places(show, lost)}</div></div>
    <div class="done">${lost.length > 3 ? '<button type="button" class="every">Stitch them all in</button>' : ''}<button class="big"></button><p>They go in as tracked changes, so you can still say no in Word.</p></div>`;
  const boxes = [...form.querySelectorAll('input')];
  const writing = form.querySelector('.writing');
  const button = form.querySelector('.done button[type="submit"], .done .big');
  const note = form.querySelector('.done p');
  const slipOf = (box) => box.closest('.slip');
  const threads = new Map([...form.querySelectorAll('.thread')].map((el) => [el.dataset.key, el]));

  function draw() {
    const count = boxes.filter(({ checked }) => checked).length;
    for (const box of boxes) {
      threads.get(box.value).classList.toggle('in', box.checked);
      slipOf(box).querySelector('em').textContent = box.checked ? 'Pull it out' : 'Stitch it in';
    }
    form.classList.toggle('none-picked', !count);
    button.className = count ? 'big' : 'quiet-btn';
    button.textContent = count ? 'Staple it' : several ? 'Leave them out' : 'Leave it out';
    note.textContent = count
      ? 'They go in as tracked changes, so you can still say no in Word.'
      : `Tap ${several ? 'a loose thread' : 'the loose thread'} (or “Stitch it in”) to add it as a Word tracked change, then staple it.`;
  }

  /** Moves the row along in the hoop until this thread is in the middle, unless they can all be seen at once. */
  function moveTo(key) {
    const all = Object.values(along);
    const [first, last] = [Math.min(...all), Math.max(...all)];
    form.querySelector('.along').style.transform = `translateX(${MIDDLE - (last - first < FITS * CELL ? (first + last) / 2 : along[key])}px)`;
  }

  // What nobody has read out in the show is read out when you stitch it in.
  const lines = new Map(show.cues.filter(({ key, n }) => key && n).map((cue) => [cue.key, cue]));
  const heard = new Set(skipped ? [] : [...lines.values()].filter(({ cue }) => cue === 'say').map(({ key }) => key));
  const recorded = (key) => show.voices?.[lines.get(key)?.n]?.file;
  for (const { key } of lost) if (!heard.has(key) && recorded(key)) sound.prepare(show.base + recorded(key));
  let quiet = () => {};
  function readOut(key) {
    if (heard.has(key)) return;
    heard.add(key);
    const stopped = new Promise((done) => { quiet = done; });
    const { from, text } = lost.find((one) => one.key === key);
    if (recorded(key)) sound.speak(show.base + recorded(key), stopped);
    else if (show.speakHere) sound.speakHere(text, { who: from, stopped });
  }

  /** The needle goes down through the hole, and the hole fills up behind it. */
  function sew(thread) {
    if (calm.matches) return;
    for (let i = 1; i < 6; i++) setTimeout(() => sound.sounds.needle(), i * 110);
    thread.querySelector('.filled').animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 640 });
    const going = thread.querySelector('.loose > g').cloneNode(true);
    thread.append(going);
    const weave = Array.from({ length: 7 }, (_, i) => ({ transform: `translate(${i % 2 ? 22 : -22}px, ${i * 24}px) rotate(${i % 2 ? -32 : 32}deg)`, opacity: i === 6 ? 0 : 1 }));
    going.firstElementChild.animate(weave, { duration: 660, fill: 'forwards' }).finished.then(() => going.remove());
  }

  form.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || !boxes.includes(event.target)) return;
    event.preventDefault(); // or the browser would staple it as it is
    event.target.click();
  });
  form.addEventListener('change', ({ target: box }) => {
    draw();
    quiet();
    moveTo(box.value);
    sound.sounds[box.checked ? 'needle' : 'pop']();
    // On a small screen it may be further down the page.
    const [slip, page] = [slipOf(box), writing].map((el) => el.getBoundingClientRect());
    if (slip.top < page.top || slip.bottom > page.bottom) writing.scrollBy({ top: slip.top - page.top - 34, behavior: calm.matches ? 'auto' : 'smooth' });
    if (!box.checked) return;
    sew(threads.get(box.value));
    readOut(box.value);
  });
  writing.onscroll = () => {
    const { top } = writing.getBoundingClientRect();
    moveTo((boxes.find((box) => slipOf(box).getBoundingClientRect().bottom > top + 60) ?? boxes.at(-1)).value);
  };
  for (const box of boxes) {
    const pair = [threads.get(box.value), slipOf(box)];
    pair[0].onclick = () => box.click();
    for (const el of pair) {
      el.onpointerenter = () => pair.forEach((one) => one.classList.add('lit'));
      el.onpointerleave = () => pair.forEach((one) => one.classList.remove('lit'));
    }
  }
  const every = form.querySelector('.every');
  if (every) every.onclick = () => {
    for (const box of boxes) box.checked = true;
    draw();
    sound.sounds.needle();
  };

  /** Monty does the stapling himself. */
  async function staple() {
    const sheet = form.querySelector('.sheet');
    sheet.insertAdjacentHTML('beforeend', `<svg class="stapler" viewBox="-150 -110 290 180" aria-hidden="true">${hostHead()}</svg>`);
    const head = sheet.querySelector('.stapler');
    const jaw = head.querySelector('.jaw');
    jaw.style.setProperty('--open', 1);
    sound.sounds.whoosh();
    await head.animate([{ transform: 'translateX(-140%) rotate(-8deg)' }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2,.9,.4,1)' }).finished;
    jaw.style.setProperty('--open', 0);
    sound.sounds.staple();
    sheet.insertAdjacentHTML('beforeend', '<i class="staple"></i>');
    await sheet.animate([{ translate: '0 0' }, { translate: '-7px 9px' }, { translate: '5px -5px' }, { translate: '0 0' }], 240).finished;
    await new Promise((done) => { setTimeout(done, 420); });
  }

  draw();
  moveTo(lost[0].key);
  root.append(form);
  boxes[0].focus({ preventScroll: true });
  return new Promise((done) => {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (form.inert) return;
      form.inert = true;
      quiet();
      const keys = (wanted) => boxes.filter(({ checked }) => checked === wanted).map(({ value }) => value);
      const answer = { in: keys(true), out: keys(false) };
      if (answer.in.length && !calm.matches) await staple();
      form.remove();
      done(answer);
    });
  });
}
