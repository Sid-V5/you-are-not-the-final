// Plays a show: puts the cast on the set, points the camera and works through the cues.
import * as cast from './cast.js';
import * as set from './set.js';
import * as sound from './sound.js';
import { choose, mark, saying, sweater } from './sweater.js';
import { tagsFor } from './engine/script.js';

const { put, safe } = cast;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const PACE = 3.2; // words a second, for reading along without sound

// Where people can be: [x, y, size]. (x, y) is the middle of their page.
const PLACES = {
  twin: [set.SEATS[1] + 62, set.SEAT_Y - 196, 0.9],
  1: [set.SEATS[1], set.SEAT_Y, 0.92], 2: [set.SEATS[2], set.SEAT_Y - 8, 1], 3: [set.SEATS[3], set.SEAT_Y, 0.92],
  back: [set.BACK_ROW.x, set.BACK_ROW.y - 190, 1.1],
};
const CHAIRS = { 1: ['#ff8b3d', '#7be0d6'], 2: ['#17b3a6', '#ffcf3a'], 3: ['#b05cff', '#ffe45c'] };
const HANGER = [1010, -104]; // where the sweaters hang
const STRIPES = 17; // more than this and nobody could count them
const IN_FOLDER = 10; // names that fit on the folder

// What the camera can be pointed at: [x, y, width, height] that has to be in the picture.
const SHOTS = {
  wide: [70, 6, 1500, 734],
  sign: [510, -40, 1000, 300],
  host: [92, 232, 400, 390],
  guests: [510, 236, 1010, 470],
  evidence: [508, 26, 900, 500],
  word: [690, 20, 640, 440],
  folder: Object.assign([92, 196, 1220, 420], { tall: [92, -190, 400, 810] }), // the host, with room for the card beside him or over him
  crowd: [330, 800, 1010, 440],
  reunion: [800, 232, 500, 430],
};
/** Close enough to see their face, with room for a hat. */
function shotOf({ place: [x, y, size], at, outfit }) {
  const top = outfit === 'nightcap' ? 208 : 150;
  return Object.assign([x - 180 * size, y - top * size, 360 * size, (156 + top) * size], { dark: at === 'back' });
}

// How somebody holds themselves in each mood, unless their arms are full.
const POSE = { smug: 'out', proud: 'hips', shock: 'up', cry: 'rest', shy: 'shy', soft: 'rest', happy: 'up', cross: 'hips' };
const CROWD_SAYS = { applause: 'Applause', laugh: 'Laugh', gasp: 'Gasp', aww: 'Aww', roll: 'Drum roll', violin: 'Violin', fanfare: 'Applause' };

/** What a guest wears is something true about the file. */
function outfitFor(copy, family, zone) {
  if (!copy) return 'none';
  const hour = copy.saved && Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: zone }).format(new Date(copy.saved)));
  if (copy.id === family.loudest) return 'chain'; // it has the most to say for itself
  if (copy.saved && hour < 5) return 'nightcap'; // it was up late
  if (/final/i.test(copy.name)) return 'tie'; // it's dressed for the part
  return copy.saves > 20 ? 'coffee' : 'none'; // it has been worked on a lot
}

export function createStage(root, { onAsk, onEnd } = {}) {
  root.innerHTML = `<div class="picture"><svg class="studio" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${set.defs()}
      ${set.back()}${set.sign()}<g data-layer="twin"></g><g data-layer="seats"></g>${set.plants()}
      ${put(set.HOST.x, set.HOST.y, '<g data-layer="host"></g>', { size: 1.12 })}<g data-layer="evidence"></g><g data-layer="word"></g><g data-layer="front"></g>
      <g data-layer="audience"></g><g data-layer="dark"></g></svg><canvas class="confetti" aria-hidden="true"></canvas></div>
    <div class="listing" hidden></div>
    <p class="cue-sign" aria-hidden="true"></p>
    <div class="credits" hidden></div>
    <div class="lower"><p class="strip" hidden><b></b><span></span></p>
      <p class="line" hidden aria-live="polite"><b></b><span></span><small></small></p></div>`;
  const $ = (selector) => root.querySelector(selector);
  const studio = $('.studio');
  const layer = (name) => $(`[data-layer="${name}"]`);

  let show; // the episode
  let run; // this playing of it: { fast, over, hurry, back }, where back is the lost paragraphs that were put back
  let people = new Map();
  let tags = {};
  let babies = [];
  let listener; // who the host is talking to
  let staying; // the camera stays where it is for the next answer
  let teaser; // somebody we've had a look at, but who hasn't come on yet

  // -------------------------------------------------------------- time

  /** Everything waits through here, so "skip" can hurry it all up. */
  const wait = (ms) => (run.fast ? undefined : Promise.race([new Promise((done) => setTimeout(done, ms)), run.hurry]));

  /** Moves something and leaves it there. */
  async function move(el, frames, ms, easing = 'ease-out') {
    if (!el) return;
    const animation = el.animate(frames, { duration: run.fast || calm.matches ? 1 : ms, easing, fill: 'forwards' });
    await Promise.race([animation.finished, run.hurry]).catch(() => {});
    animation.finish();
    try { animation.commitStyles(); } catch { /* It was drawn again or put away meanwhile, so there's nothing to leave there. */ }
    animation.cancel();
  }
  const reset = (el) => el?.removeAttribute('style');

  // -------------------------------------------------------------- the camera

  let box = SHOTS.wide;
  let slow; // the slow push in
  let pane = null; // the part of the stage that can be seen, while it's on the television: { x, y, width, height }

  /** Points the camera, and gives where the middle of the shot is on the screen, and how big. */
  function aim() {
    const { clientWidth: across, clientHeight: down } = root;
    if (!across || !down) return null;
    const [x, y, w, h] = (down > across && box.tall) || box;
    // Everything has to be in the picture, and the bottom of the picture is for the words.
    const frame = pane ?? { x: 0, y: 0, width: across, height: down * (down > across ? 0.7 : 0.74) };
    const scale = Math.min(frame.width / w, frame.height / h) * 0.97;
    const middle = [frame.x + frame.width / 2, frame.y + frame.height / 2];
    studio.setAttribute('viewBox', [x + w / 2 - middle[0] / scale, y + h / 2 - middle[1] / scale, across / scale, down / scale].map((n) => n.toFixed(1)).join(' '));
    return { middle, scale };
  }

  /** Cuts to a new shot, and starts leaning in. */
  function look(shot, push = 1.045) {
    box = SHOTS[shot] ?? shot;
    // The sweaters only hang in front of the guests, and it's only dark, while we are looking at that.
    layer('evidence').classList.toggle('away', !(shot === 'evidence' || shot.knit));
    layer('word').classList.toggle('away', shot !== 'word');
    layer('dark').classList.toggle('away', !(shot === 'crowd' || shot.dark));
    $('.listing').hidden = true;
    inspected = null;
    if (aboutKnitting && shot !== 'evidence' && !shot.knit) strip();
    aim();
    slow?.cancel();
    if (!calm.matches && push !== 1) slow = studio.animate([{ transform: 'none' }, { transform: `scale(${push})` }], { duration: 6500, fill: 'forwards', easing: 'linear' });
  }
  const watch = (id) => { if (people.has(id)) look(shotOf(people.get(id))); };
  const resized = new ResizeObserver(aim);
  resized.observe(root);

  const shake = () => { if (!calm.matches && !run.fast) $('.picture').animate([[0, 0], [-9, 7], [8, -6], [-6, -4], [4, 5], [0, 0]].map(([x, y]) => ({ transform: `translate(${x}px, ${y}px)` })), 330); };

  // -------------------------------------------------------------- people

  const known = (id) => show.family.copies.find((copy) => copy.id === id) ?? show.strangers.find((one) => one.id === id) ?? { id, name: id };

  /** A guest's stitches in the results. What goes back in is knitted back in. */
  function stripesOf(id, mended) {
    const { knit, lost } = show.family;
    const row = (one) => knit.rows.find((other) => other.id === one)?.stitches;
    const back = new Map(lost.filter(({ key }) => mended.includes(key)).map(({ column, from }) => [column, row(from)[column]]));
    return row(id) ? choose(knit, STRIPES).map((c) => row(id)[c] ?? back.get(c) ?? null) : [];
  }

  function draw(person) {
    const { id, mood, holding, mended, el } = person;
    const { twinOf, gone } = known(id);
    const lap = holding.map((key, i) => put(holding.length > 1 ? i * 88 - 46 : -2, 96 + i * 4, cast.baby(key, { blanket: i ? '#ffb3d1' : '#8fd3ff', gone }), { turn: i ? 10 : -10, size: 0.72 })).join('');
    el.innerHTML = cast.guest({
      id: twinOf ?? id, tag: tags[id], mood, gone, outfit: person.outfit, stripes: stripesOf(id, mended),
      arms: holding.length ? 'hold' : POSE[mood], extra: lap, ...(holding.length && { tagAt: -112 }), legs: person.at !== 'back' && person.at !== 'twin',
    });
  }

  function bring(id, at, mood, holding = []) {
    const el = $(`[data-place="${at}"]`);
    const person = { id, at, mood, holding, mended: [], el, place: PLACES[at], outfit: outfitFor(known(known(id).twinOf ?? id), show.family, show.zone) };
    reset(el);
    people.set(id, person);
    draw(person);
    return person;
  }

  function feel(id, mood) {
    const person = people.get(id);
    if (!person || !mood || person.mood === mood) return;
    person.mood = mood;
    draw(person);
  }

  layer('host').innerHTML = cast.host();
  const point = (pose) => { layer('host').querySelector('.arms').innerHTML = cast.hostArms(pose); };

  const chair = (at) => put(...PLACES[at].slice(0, 2), `<g class="tip"><g class="chair">${cast.chair(...CHAIRS[at])}</g><g data-place="${at}"></g></g>`, { size: PLACES[at][2] });
  const spot = (at) => put(...PLACES[at].slice(0, 2), `<g data-place="${at}"></g>`, { size: PLACES[at][2] });

  /** An empty studio, ready for this show. */
  function dress() {
    people = new Map();
    babies = [];
    listener = teaser = null;
    tags = tagsFor(show.family.copies, show.strangers);
    const all = (name) => show.cues.filter(({ cue }) => cue === name);
    // The final sits down in the end, so there has to be a chair next to whoever gives the paragraphs back.
    const seats = [...new Set([...all('enter').map(({ seat }) => seat).filter(Boolean), 2, ...all('reunion').map(() => 3)])];
    const seen = new Set([show.family.final, ...all('enter').map(({ id }) => id), ...all('twin').map(({ id }) => id)]);
    const hovers = all('enter').filter(({ id }) => known(id).gone).map(({ seat }) => seat); // a ghost needs no chair
    const quiet = show.family.copies.filter(({ id, gone }) => !gone && !seen.has(id)).slice(0, 4);
    const verdict = show.cues.find(({ reads }) => reads)?.reads;
    const hang = (what) => `<path d="M-4000-4000H4000V4000H-4000z" fill="${cast.ink}" opacity=".5"/>${put(...HANGER, `<g class="hang">${what}</g>`)}`;
    knitting?.();
    layer('twin').innerHTML = spot('twin');
    layer('seats').innerHTML = seats.map((seat) => (hovers.includes(seat) ? spot(seat) : chair(seat))).join('');
    layer('front').innerHTML = '<g class="babies"></g>';
    layer('audience').innerHTML = set.audience(quiet.map((_, i) => put(632 + i * 112, 930, cast.CROWD.page(84))).join(''), spot('back'));
    layer('evidence').innerHTML = hang(sweater({ name: 'results', knit: show.family.knit, tags }));
    layer('word').innerHTML = verdict ? hang(saying({ name: 'verdict', words: verdict })) : '';
    for (const name of ['evidence', 'word']) layer(name).classList.add('away');
    layer('dark').innerHTML = '';
    point('mic');
    for (const name of ['.strip', '.line', '.credits', '.listing']) $(name).hidden = true;
    sound.sounds.hush();
  }

  // -------------------------------------------------------------- words on the screen

  let aboutKnitting = false; // then the strip goes when the camera does
  function strip(big, small, knit) {
    const el = $('.strip');
    aboutKnitting = Boolean(big && knit);
    el.hidden = !big;
    if (!big) return;
    el.querySelector('b').textContent = big;
    el.querySelector('span').textContent = small ?? '';
    if (!calm.matches && !run.fast) el.animate([{ transform: 'translateX(-105%)' }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,1.2,.4,1)' });
  }

  let signOff;
  /** The studio sign that tells the audience what to do. It also says what you'd hear, for anyone who can't. */
  function crowd(what) {
    if (run.fast) return;
    sound.sounds[what]();
    const el = $('.cue-sign');
    el.textContent = CROWD_SAYS[what];
    el.classList.add('lit');
    clearTimeout(signOff);
    signOff = setTimeout(() => el.classList.remove('lit'), 1700);
  }

  /** Somebody talks: their mouth moves, their words are on the screen, and we wait until they have finished. */
  async function talk(cue) {
    if (run.fast) return;
    const { who, text, key, n, from } = cue;
    const speaker = key ? $(`.baby[data-key="${CSS.escape(key)}"]`) : who === 'host' ? layer('host') : people.get(who)?.el;
    const bar = $('.line');
    bar.hidden = false;
    bar.className = `line ${key ? 'child' : who === 'host' || who === 'announcer' ? 'host' : 'guest'}`;
    const by = key && show.family.lost.find((one) => one.key === key)?.by;
    bar.querySelector('b').textContent = key ? (by ? `By ${by}` : 'Lost paragraph') : { host: 'Monty Clinch', announcer: 'Announcer' }[who] ?? tags[who];
    bar.querySelector('span').textContent = text;
    bar.querySelector('small').textContent = from ? `Paragraph ${from.paragraph + 1}, word for word` : '';

    let talking = true;
    let live = false; // a real voice is playing, so the mouth can follow it
    const began = performance.now();
    speaker?.classList.add('talking');
    (function flap() {
      if (!talking) return;
      const t = (performance.now() - began) / 1000;
      const open = live ? sound.loudness() : Math.abs(Math.sin(t * 11) * Math.sin(t * 3.7 + 1));
      speaker?.style.setProperty('--open', open.toFixed(2));
      requestAnimationFrame(flap);
    })();

    const reading = Math.max(1300, (text.split(/\s+/).length / PACE) * 1000);
    const voice = show.voices?.[n];
    if (cue.audioBytes) {
      live = true;
      live = await sound.speakBytes(cue.audioBytes, run.hurry);
    } else if (voice) {
      live = true;
      live = await sound.speak(show.base + voice.file, run.hurry);
    }
    if (!live && show.speakHere) {
      live = await sound.speakHere(cue.aloud ?? text, { who, stopped: run.hurry });
    }
    if (!live) await wait(reading);
    talking = false;
    speaker?.classList.remove('talking');
    speaker?.style.removeProperty('--open');
  }

  // -------------------------------------------------------------- props

  function stamp(id, words, colour) {
    const body = people.get(id)?.el.querySelector('.body');
    if (!body) return;
    const wide = Math.max(...words.map((word) => word.length)) * 27 + 34;
    body.insertAdjacentHTML('beforeend', `<g class="stamp" transform="translate(0 ${words.length > 1 ? 66 : 70}) rotate(-11)"><g class="ink"><rect x="${-wide / 2}" y="${-23 * words.length - 8}" width="${wide}" height="${46 * words.length + 16}" rx="9" fill="#fff8e4" fill-opacity=".86" stroke="${colour}" stroke-width="8"/>
      ${words.map((word, i) => `<text class="block" y="${(i - words.length / 2) * 44 + 36}" text-anchor="middle" font-size="36" fill="${colour}">${word}</text>`).join('')}</g></g>`);
    move(body.querySelector('.stamp .ink'), [{ transform: 'scale(3.4)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], 170, 'ease-in');
  }

  /** The names in the folder, on a card. `added` is the one that has just been put there. */
  function folder({ place, ids, added, fresh, note }) {
    const files = ids.map((id) => ({ ...known(id), stranger: show.strangers.some((one) => one.id === id) }));
    const shown = files.length > IN_FOLDER ? files.slice(0, IN_FOLDER - 1) : files;
    const page = '<svg viewBox="0 0 24 28" aria-hidden="true"><path d="M2 2h14l6 6v18H2z" fill="#fff8e4" stroke="#1d1024" stroke-width="2.5" stroke-linejoin="round"/><path d="M6 12h12M6 17h12M6 22h8" stroke="#b9ad98" stroke-width="2.5"/></svg>';
    const put = added ? show.family.lost.filter(({ key }) => run.back?.includes(key)).length : 0;
    const el = $('.listing');
    el.innerHTML = `<p>${safe(place ? `Your ${place} folder` : 'Your folder')}</p><ul>
      ${added ? `<li class="added">${page}<span><b>${safe(added)}</b><small>${put === 1 ? 'With the lost paragraph put back, as a tracked change' : `With ${put} lost paragraphs put back, as tracked changes`}</small></span></li>` : ''}
      ${shown.map(({ id, name, stranger }) => `<li class="${stranger ? 'stranger' : (note ? id === fresh : /final/i.test(name) && !added) ? 'says' : ''}">${page}<span>${safe(name)}</span>${id === fresh ? `<em>${safe(note ?? 'new')}</em>` : ''}</li>`).join('')}
      ${files.length > shown.length ? `<li><span>and ${files.length - shown.length} more</span></li>` : ''}</ul>`;
    el.style.setProperty('--rows', Math.max(7, el.querySelectorAll('li').length + (added ? 1.6 : 0)));
    el.hidden = false;
  }

  let falling = 0;
  /** Hole-punch confetti. */
  function confetti(ms = 3800) {
    if (calm.matches || run.fast) return;
    const canvas = $('.confetti');
    const pen = canvas.getContext('2d');
    const [w, h] = [canvas.width = root.clientWidth, canvas.height = root.clientHeight];
    const dots = Array.from({ length: 190 }, () => ({ x: Math.random() * w, y: -Math.random() * h, size: 3 + Math.random() * 6, fall: h * (0.24 + Math.random() * 0.3), sway: Math.random() * 6, colour: ['#fff', '#fff8e4', '#ffcf3a', '#ff5fa2', '#7be0d6'][Math.floor(Math.random() * 5)] }));
    const mine = ++falling;
    const began = performance.now();
    (function drop() {
      const t = performance.now() - began;
      pen.clearRect(0, 0, w, h);
      if (mine !== falling || t > ms + 2600) return;
      for (const dot of dots) {
        const y = dot.y + (dot.fall * t) / 1000;
        if (t > ms && y < 0) continue;
        pen.fillStyle = dot.colour;
        pen.beginPath();
        pen.ellipse(dot.x + Math.sin(t / 400 + dot.sway) * 16, y > h && t < ms ? y % h : y, dot.size, dot.size * Math.abs(Math.cos(t / 240 + dot.sway)), 0.4, 0, 7);
        pen.fill();
      }
      requestAnimationFrame(drop);
    })();
  }

  let knitting; // finishes the sweater that's on the needles
  /** A plain sweater comes down on its hanger, and needles work their way through it, one stitch after another. */
  async function knitUp(name, ms) {
    knitting?.();
    const hanging = layer(name).querySelector('.hang');
    const needles = hanging.querySelector('.needles');
    const all = [...hanging.querySelectorAll('.tag, .cell')];
    let done = 0;
    const until = (count) => { for (; done < count; done++) all[done].removeAttribute('visibility'); };
    let finished;
    const ready = new Promise((yes) => { finished = yes; });
    knitting = () => {
      until(all.length);
      needles.setAttribute('visibility', 'hidden');
      knitting = null;
      finished();
    };
    const mine = run;
    if (mine.fast || calm.matches) knitting();
    else for (const one of all) one.setAttribute('visibility', 'hidden');

    sound.sounds.winch();
    await move(hanging, [{ transform: 'translate(0, -680px)' }, { transform: 'translate(0, 24px) rotate(1.6deg)', offset: 0.75 }, { transform: 'none' }], 950, 'cubic-bezier(.3,.1,.3,1)');
    if (!knitting) return { ready };
    needles.removeAttribute('visibility');
    const began = performance.now();
    let clicked = 0;
    (function stitch() {
      if (done === all.length) return;
      const spent = performance.now() - began;
      if (spent >= ms || mine.fast) return void knitting();
      until(Math.floor((spent / ms) * all.length));
      if (all[done].matches('.cell')) {
        const { x, y } = all[done].getBBox();
        needles.setAttribute('transform', `translate(${x} ${y})`);
      }
      if (spent > clicked) { clicked += 90; sound.sounds.needle(); }
      requestAnimationFrame(stitch);
    })();
    return { ready };
  }

  let inspected; // what the camera is looking at in the results, so it doesn't go there twice
  /** The camera goes to the results: all of them, one copy's row, or some stitches of that row. */
  function inspect({ id, columns = [] }) {
    const wanted = JSON.stringify([id, columns]);
    if (wanted === inspected) return;
    const results = layer('evidence');
    results.classList.remove('away'); // it can't be measured while it's put away
    if (id) knitting?.();
    const row = id && results.querySelector(`[data-row="${CSS.escape(id)}"]`);
    const stitches = columns.map((c) => row?.querySelector(`[data-column="${c}"]`)).filter(Boolean);
    mark(results, stitches.length ? stitches : row ? [row.querySelector('.stitches')] : []);
    if (!row) look('evidence', 1.03);
    else {
      // A row needs its name in the picture. Stitches need a close-up, with the holes round them.
      const { x, y, width, height } = stitches.length ? around(stitches) : row.getBBox();
      const across = stitches.length ? Math.max(380, width + 200) : width + 40;
      look(Object.assign([HANGER[0] + x + width / 2 - across / 2, HANGER[1] + y + height / 2 - 100, across, 200], { knit: true }), 1.09);
    }
    inspected = wanted;
  }

  function around(elements) {
    const boxes = elements.map((one) => one.getBBox());
    const [left, top] = [Math.min(...boxes.map(({ x }) => x)), Math.min(...boxes.map(({ y }) => y))];
    return { x: left, y: top, width: Math.max(...boxes.map(({ x, width }) => x + width)) - left, height: Math.max(...boxes.map(({ y, height }) => y + height)) - top };
  }

  // -------------------------------------------------------------- the cues

  const cues = {
    async titles() {
      $('.line').hidden = true;
      look('sign', 1.16);
      sound.sounds.theme();
      root.classList.add('titles');
      await wait(600);
      setTimeout(() => { root.classList.remove('titles'); if (box === SHOTS.sign) look('wide'); }, 1700);
    },

    async say(cue, before, next) {
      const { who, text, mood, key, knit, reads, aside } = cue;
      const guest = who !== 'host' && who !== 'announcer' && !key;
      const voiceOver = people.get(listener)?.at === 'back' || !$('.listing').hidden; // the picture stays where it is
      let reaction;
      if (reads) {
        look('word', 1.08);
        const [{ ready }] = await Promise.all([knitUp('word', 1500), talk(cue)]);
        crowd('roll');
        await Promise.race([ready, run.hurry]);
        return wait(550);
      }
      if (knit) inspect(knit);
      else if (key) look('reunion');
      else if (aside) { /* We want to see their face. */ }
      else if (who === 'host' && !voiceOver) look('host');
      else if (guest && !staying) watch(who);
      if (who === 'host') {
        point(listener || mood === 'shout' ? 'point' : 'open');
        // A long question gets a look at whoever has to answer it.
        if (listener && !knit && !aside && !voiceOver && text.length > 40) reaction = setTimeout(() => watch(listener), 1500);
      }
      if (guest) {
        feel(who, mood);
        if (before?.cue !== 'caption') strip();
      }
      await talk(cue);
      clearTimeout(reaction);
      if (guest) {
        staying = false;
        // If the host has something to say about that, he gets the laugh.
        const sound = { cry: 'aww', shy: 'aww' }[mood] ?? (next?.aside ? null : 'laugh');
        if (sound) crowd(sound);
        await wait(next?.aside ? 120 : 420);
      } else if (cue.laugh || (aside && before?.cue === 'say')) {
        crowd('laugh');
        await wait(260);
      }
      await wait(key ? 700 : 70); // nobody talks over the end of that one
    },

    /** A look at somebody who comes on later. */
    async tease({ id, seat, holding }) {
      teaser = bring(id, seat, 'cry', holding);
      watch(id);
      strip('Coming up');
      crowd('aww');
      await wait(200);
    },

    async enter({ id, seat, mood, holding = [], already }) {
      if (teaser) {
        teaser.el.innerHTML = '';
        people.delete(teaser.id);
        teaser = null;
      }
      const person = bring(id, seat, mood, holding);
      const { gone } = known(id);
      listener = id;
      strip();
      $('.line').hidden = true;
      if (already) {
        look('wide', 1.1);
        crowd('applause');
        await wait(450);
        watch(id);
        return wait(100);
      }
      watch(id);
      if (gone) {
        // Somebody saved over this one, so it comes through the wall.
        sound.sounds.spook();
        await move(person.el, [{ transform: 'translate(150px, -120px) scale(.86)', opacity: 0 }, { transform: 'translate(-34px, -46px)', opacity: 0.4, offset: 0.4 }, { transform: 'translate(22px, -14px)', opacity: 0.7, offset: 0.72 }, { transform: 'none', opacity: 1 }], 1000, 'ease-in-out');
      } else {
        sound.sounds.whoosh();
        await move(person.el, [{ transform: 'translate(520px, -30px) rotate(24deg)' }, { transform: 'translate(120px, -190px) rotate(8deg)', offset: 0.6 }, { transform: 'none' }], 520, 'ease-in');
        sound.sounds.land();
        await move(person.el, [{ transform: 'none' }, { transform: 'translate(0, 16px) scale(1.09, .88)' }, { transform: 'none' }], 210);
      }
      if (holding.length) crowd(gone ? 'gasp' : 'aww');
    },

    async caption({ big, small, knit }) {
      if (knit) {
        inspect(knit);
        $('.line').hidden = true;
      }
      strip(big, small, knit);
      await wait(knit ? 450 : 250);
    },

    async folder(cue) {
      const { added } = cue;
      listener = null;
      strip();
      $('.line').hidden = true;
      point('open');
      look('folder', 1);
      folder(cue);
      sound.sounds[added ? 'fanfare' : 'pop']();
      const rows = [...$('.listing').querySelectorAll('li')];
      if (added) await move(rows[0], [{ transform: 'translateY(-90px) scale(1.25) rotate(-4deg)', opacity: 0 }, { transform: 'translateY(6px)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], 620);
      else {
        for (const one of rows) {
          sound.sounds.click();
          await move(one, [{ transform: 'translateX(60px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 45);
        }
      }
      await wait(added ? 500 : 200);
    },

    /** Somebody saves a file on top of the one with the note on it. */
    async over({ by }) {
      const note = $('.listing em');
      note.textContent = by;
      note.classList.add('over');
      sound.sounds.stamp();
      shake();
      await move(note, [{ transform: 'rotate(9deg) scale(5)', opacity: 0 }, { transform: 'rotate(-4deg)', opacity: 1 }], 190, 'ease-in');
      crowd('gasp');
      await wait(350);
    },

    async twin({ id, of }) {
      const person = bring(id, 'twin', 'proud');
      look([set.SEATS[1] - 200, 96, 470, 490]);
      sound.sounds.pop();
      await move(person.el, [{ transform: 'translate(0, 250px)' }, { transform: 'translate(0, -26px) rotate(12deg)', offset: 0.7 }, { transform: 'rotate(8deg)' }], 380);
      feel(of, 'shock');
      crowd('gasp');
      staying = true;
      await wait(500);
    },

    /** The results come down, and knit themselves while he explains. */
    async sweater() {
      look('evidence', 1.03);
      listener = null;
      strip();
      $('.line').hidden = true;
      await knitUp('evidence', 4600);
    },

    async verdict({ id, final }) {
      const person = people.get(id);
      if (!person) return;
      if (!final) {
        watch(id);
        feel(id, 'shock');
        stamp(id, show.family.sure ? ['NOT THE', 'FINAL'] : ['PROBABLY', 'NOT'], '#d7192a');
        sound.sounds.stamp();
        shake();
        sound.sounds.sting();
        await wait(600);
        crowd('gasp');
        await wait(450);
      } else {
        stamp(id, show.family.sure ? ['THE FINAL'] : ['PROBABLY', 'THE FINAL'], '#0b8f4d');
        sound.sounds.stamp();
        shake();
        confetti();
        crowd('fanfare');
        await wait(1100);
      }
    },

    async faint({ id }) {
      const person = people.get(id);
      if (!person) return;
      listener = null;
      strip();
      $('.line').hidden = true;
      look('guests', 1);
      await wait(250);
      sound.sounds.whistle();
      await move(person.el.closest('.tip'), [{ transform: 'none' }, { transform: 'translate(20px, -20px) rotate(-12deg)', offset: 0.35 }, { transform: 'translate(-90px, 176px) rotate(-101deg)' }], 640, 'ease-in');
      sound.sounds.crash();
      shake();
      crowd('laugh');
      await wait(750);
    },

    async find({ id }) {
      strip();
      $('.line').hidden = true;
      look('crowd', 1);
      layer('dark').innerHTML = set.spotlight();
      const light = layer('dark').firstElementChild;
      sound.sounds.roll();
      const at = ([x, y]) => ({ transform: `translate(${x}px, ${y}px)` });
      const { x } = set.BACK_ROW;
      const person = bring(id, 'back', 'shy');
      // Until the light gets there it's one more dark shape in the back row.
      person.el.innerHTML = put(0, 84, cast.CROWD.page(96));
      await move(light, [[380, 900], [1230, 880], [1090, 1080], [500, 1070], [x, 1070]].map(at), 1700, 'ease-in-out');
      await wait(150);
      watch(id);
      await move(person.el, [{ transform: 'none' }, { transform: 'scale(.02, 1)' }], 150, 'ease-in');
      draw(person);
      sound.sounds.pop();
      await move(person.el, [{ transform: 'scale(.02, 1)' }, { transform: 'scale(1.06, 1)', offset: 0.7 }, { transform: 'none' }], 230);
      listener = id;
      await wait(200);
    },

    async reunion({ id, from, keys }) {
      const giver = people.get(from);
      const seat = giver?.at === 2 ? 3 : 2;
      layer('dark').innerHTML = '';
      reset($(`[data-place="${seat}"]`)?.closest('.tip'));
      for (const [other, { at, el }] of people) if (at === seat || at === 'back') { el.innerHTML = ''; people.delete(other); }
      bring(id, seat, 'shy');
      if (giver) { reset(giver.el.closest('.tip')); giver.holding = []; feel(from, 'soft'); draw(giver); }
      const [x, y] = PLACES[seat];
      const [startX] = giver ? giver.place : [1720];
      const small = 0.88;
      const spots = keys.map((_, i) => x + 138 + i * 104);
      $('.babies').innerHTML = keys.map((key, i) => put(spots[i], y + 176, `<g class="walk">${cast.baby(key, { walking: true })}</g>`, { size: small })).join('');
      babies = [...root.querySelectorAll('.babies .walk')];
      strip();
      $('.line').hidden = true;
      look([Math.min(x, startX) - 190, 268, Math.abs(startX - x) + 380, 430], 1.03);
      sound.sounds.steps();
      await Promise.all(babies.map((el, i) => move(el, hops((startX + i * 90 - spots[i]) / small, 5), 1250 + i * 200, 'linear')));
      listener = id;
      await wait(300);
    },

    async ask({ keys }) {
      const skipped = run.fast;
      run.fast = false; // this is the one thing nobody can skip
      look('reunion', 1);
      strip();
      $('.line').hidden = true;
      const lost = show.family.lost.filter(({ key }) => keys.includes(key));
      const picks = await onAsk?.({ lost, show, skipped }) ?? { in: keys, out: [] };
      if (run.over) return;
      run.back = picks.in;
      const final = people.get(show.family.final);
      const giver = people.get(lost[0].from);
      const small = babies.map((el) => [el, picks.in.includes(el.querySelector('.baby').dataset.key)]);
      for (const [el, stays] of small) if (!stays) move(el, hops(560, 5).reverse(), 1100, 'linear').then(() => el.remove());
      if (final && picks.in.length) {
        // They jump into the holes in its sweater, and the holes are gone.
        look([final.place[0] - 210, 236, 600, 440], 1);
        await Promise.all(small.filter(([, stays]) => stays).map(([el], i) => move(el, [{ transform: 'none' }, { transform: `translate(${-110 - i * 90}px, -210px) rotate(-14deg)`, offset: 0.55 }, { transform: `translate(${-150 - i * 118}px, -118px) scale(.2)`, opacity: 0 }], 620 + i * 120, 'ease-in')));
        final.mended = picks.in;
        final.mood = 'happy';
        draw(final);
        sound.sounds.pop();
        confetti(2400);
        crowd('fanfare');
        await wait(1300);
      }
      if (giver && known(giver.id).gone && picks.in.length) {
        // That was all it came back for.
        feel(giver.id, 'happy');
        look([final.place[0] - 200, 150, 740, 520], 1);
        sound.sounds.spook();
        await move(giver.el, [{ transform: 'none', opacity: 1 }, { transform: 'translate(-26px, -130px)', opacity: 0.8, offset: 0.4 }, { transform: 'translate(20px, -420px) scale(.8)', opacity: 0 }], 1700, 'ease-in');
        giver.el.innerHTML = '';
      }
      listener = null;
    },

    async credits({ lines }) {
      strip();
      $('.line').hidden = true;
      sound.sounds.hush();
      look('wide', 1.03);
      point('open');
      const el = $('.credits');
      // Only what really took part.
      const crew = [
        show.model && 'Casting: Google Gemini', Object.keys(show.voices ?? {}).length > 0 && 'Voices: Deepgram',
        show.kind === 'real' && 'Filing: Box', show.kind === 'real' && 'Night watch: one Fly.io Sprite, asleep nearly all the time',
      ].filter(Boolean);
      const all = [...lines, ...crew];
      el.innerHTML = `<ol>${all.map((one) => `<li>${safe(one)}</li>`).join('')}</ol>`;
      el.hidden = false;
      if (!run.fast) sound.sounds.theme();
      confetti(4200);
      await wait(1200 + all.length * 950);
      el.hidden = true;
    },
  };

  /** Little steps towards 0, from this far away. */
  const hops = (far, count) => Array.from({ length: count * 2 + 1 }, (_, i) => ({ transform: `translate(${(far * (1 - i / (count * 2))).toFixed(0)}px, ${i % 2 ? -34 : 0}px) rotate(${i % 2 ? (i % 4 === 1 ? 6 : -6) : 0}deg)` }));

  // -------------------------------------------------------------- lights

  let phase = 0;
  const lights = setInterval(() => { if (!calm.matches) document.documentElement.dataset.phase = phase = (phase + 1) % 3; }, 420);

  aim();

  return {
    /** As it looks before the show starts. `on` is the part of the stage that can be seen, if it isn't all of it. */
    pose(episode, on = null) {
      if (run) run.over = true;
      show = episode;
      pane = on;
      run = { fast: true, over: false, hurry: Promise.resolve() };
      dress();
      for (const { id, seat, mood, already } of episode.cues) if (already) bring(id, seat, mood);
      look(pane && pane.width < pane.height * 1.2 ? 'guests' : 'wide', 1);
    },

    /** The part of the stage that can be seen has moved. */
    frame(on) {
      if (pane) pane = on;
      aim();
    },

    /** The television fills the window. */
    async open(ms) {
      const small = pane && aim();
      pane = null;
      const { middle: [x, y], scale } = aim();
      if (!small || calm.matches) return;
      const as = `translate(${small.middle[0] - x}px, ${small.middle[1] - y}px) scale(${small.scale / scale})`;
      Object.assign(studio.style, { transformOrigin: `${x}px ${y}px`, overflow: 'visible' }); // there's more studio than fits
      await studio.animate([{ transform: as }, { transform: 'none' }], { duration: ms, easing: 'cubic-bezier(.6,0,.9,.6)' }).finished;
      Object.assign(studio.style, { transformOrigin: '', overflow: '' });
    },

    /** `from` starts part of the way in: the cues before it go by at once. */
    async play(episode, { from = 0 } = {}) {
      this.stop();
      show = episode;
      pane = null;
      let hurryUp;
      const mine = run = { fast: from > 0, over: false, hurry: new Promise((done) => { hurryUp = done; }) };
      mine.skip = () => { mine.fast = true; hurryUp(); };
      dress();
      Object.values(show.voices ?? {}).slice(0, 4).forEach(({ file }) => sound.prepare(show.base + file));
      let before;
      let liveRoastChecked = false;
      for (const [i, cue] of show.cues.entries()) {
        if (mine.over) return;
        if (i === from) mine.fast = false;
        if (cue.when && cue.when !== (mine.back?.length === 0 ? 'out' : 'in')) continue;
        // If a live Sprite roast was started when the visitor pressed the button, swap it in seamlessly before Monty's joke.
        if (cue.roast && show.pendingRoast && !liveRoastChecked && !mine.fast) {
          liveRoastChecked = true;
          let settled = false;
          const suspense = setTimeout(() => {
            if (settled || mine.over || mine.fast) return;
            look('host');
            point('open');
            strip('Reading your line…', 'Monty has thoughts');
            sound.sounds.roll();
          }, 420);
          const live = await Promise.race([
            show.pendingRoast.finally(() => { settled = true; clearTimeout(suspense); }),
            new Promise((done) => setTimeout(() => done(null), 4600)),
            mine.hurry.then(() => null),
          ]);
          settled = true;
          clearTimeout(suspense);
          if (live && !mine.over) {
            show.roastUsed = live;
            for (const target of show.cues) {
              if (!target.roast) continue;
              if (target.cue === 'caption') { target.big = live.big; target.small = live.small; }
              if (target.cue === 'say') {
                target.text = live.line;
                delete target.aloud;
                if (live.audioBytes) target.audioBytes = live.audioBytes;
                else if (show.voices) delete show.voices[target.n];
              }
            }
            show.onLiveRoast?.(live);
          } else if (!mine.over) {
            show.onLiveFallback?.();
          }
        }
        if (cue.cue === 'ask' && mine.fast) mine.hurry = new Promise((done) => { hurryUp = done; });
        await cues[cue.cue]?.(cue, before, show.cues[i + 1]);
        before = cue;
        const next = show.voices?.[(cue.n ?? 0) + 3];
        if (next) sound.prepare(show.base + next.file);
      }
      if (mine.over) return;
      // Nobody is talking any more, so that you can see everybody.
      strip();
      $('.line').hidden = true;
      look('wide', 1.03);
      onEnd?.(show);
    },

    skip() { run?.skip?.(); },
    stop() { if (run) { run.over = true; run.skip?.(); } falling++; sound.sounds.hush(); },
    leave() { this.stop(); clearInterval(lights); resized.disconnect(); },
  };
}
