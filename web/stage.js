// Plays a show: puts the cast on the set, points the camera and works through the cues.
import * as cast from './cast.js';
import { jumper, mark } from './jumper.js';
import * as set from './set.js';
import * as sound from './sound.js';
import { tagsFor } from './engine/script.js';

const { put, safe } = cast;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const PACE = 3.2; // words a second, for reading along without sound

// Where people can be: [x, y, size]. (x, y) is the middle of their page.
const PLACES = {
  twin: [set.SEATS[1] + 62, set.SEAT_Y - 196, 0.9],
  1: [set.SEATS[1], set.SEAT_Y, 0.92], 2: [set.SEATS[2], set.SEAT_Y - 8, 1], 3: [set.SEATS[3], set.SEAT_Y, 0.92],
  front: [650, 540, 1.04], back: [set.BACK_ROW.x, set.BACK_ROW.y - 190, 1.1],
};
const CHAIRS = { 1: ['#ff8b3d', '#7be0d6'], 2: ['#17b3a6', '#ffcf3a'], 3: ['#b05cff', '#ffe45c'] };
const EVIDENCE = [1010, -104];

// What the camera can be pointed at: [x, y, width, height] that has to be in the picture.
const SHOTS = {
  wide: [70, 6, 1500, 734],
  sign: [510, -40, 1000, 300],
  host: [92, 232, 400, 390],
  guests: [510, 236, 1010, 470],
  evidence: [508, 26, 900, 500],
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
      ${put(set.HOST.x, set.HOST.y, '<g data-layer="host"></g>', { size: 1.12 })}<g data-layer="evidence"></g><g data-layer="front"></g>
      <g data-layer="audience"></g><g data-layer="dark"></g></svg><canvas class="confetti" aria-hidden="true"></canvas></div>
    <p class="cue-sign" aria-hidden="true"></p>
    <div class="credits" hidden></div>
    <div class="lower"><p class="strip" hidden><b></b><span></span></p>
      <p class="line" hidden aria-live="polite"><b></b><span></span><small></small></p></div>`;
  const $ = (selector) => root.querySelector(selector);
  const studio = $('.studio');
  const layer = (name) => $(`[data-layer="${name}"]`);

  let show; // the episode
  let run; // this playing of it: { fast, over, hurry }
  let people = new Map();
  let tags = {};
  let babies = [];
  let listener; // who the host is talking to
  let staying; // the camera stays where it is for the next answer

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

  function aim() {
    const { clientWidth: across, clientHeight: down } = root;
    if (!across || !down) return;
    const room = down * (down > across ? 0.7 : 0.74); // the rest is for the words
    const [x, y, w, h] = box;
    const scale = Math.min((across * 0.97) / w, (room * 0.97) / h);
    const view = [x + w / 2 - across / scale / 2, y + h / 2 - room / scale / 2, across / scale, down / scale];
    studio.setAttribute('viewBox', view.map((n) => n.toFixed(1)).join(' '));
  }

  /** Cuts to a new shot, and starts leaning in. */
  function look(shot, push = 1.045) {
    box = SHOTS[shot] ?? shot;
    // The knitting only hangs in front of the guests, and it's only dark, while we are looking at that.
    layer('evidence').classList.toggle('away', !(shot === 'evidence' || shot.knit));
    layer('dark').classList.toggle('away', !(shot === 'crowd' || shot.dark));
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

  function draw(person) {
    const { id, mood, holding, el } = person;
    const lap = holding.map((key, i) => put(holding.length > 1 ? i * 88 - 46 : -2, 92 + i * 4, cast.baby(key, { blanket: i ? '#ffb3d1' : '#8fd3ff' }), { turn: i ? 10 : -10, size: 0.72 })).join('');
    el.innerHTML = cast.guest({
      id: known(id).twinOf ?? id, tag: tags[id], mood, outfit: person.outfit,
      arms: holding.length ? 'hold' : POSE[mood], extra: lap, tagAt: holding.length ? 42 : 118, legs: person.at !== 'back' && person.at !== 'twin',
    });
  }

  function bring(id, at, mood, holding = []) {
    const el = $(`[data-place="${at}"]`);
    const person = { id, at, mood, holding, el, place: PLACES[at], outfit: outfitFor(known(known(id).twinOf ?? id), show.family, show.zone) };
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

  function dressHost(pose = 'mic', wearing = '') {
    layer('host').innerHTML = cast.host({ jumper: wearing });
    layer('host').querySelector('.arms').innerHTML = cast.hostArms(pose);
  }

  const chair = (at) => put(...PLACES[at].slice(0, 2), `<g class="tip"><g class="chair">${cast.chair(...CHAIRS[at])}</g><g data-place="${at}"></g></g>`, { size: PLACES[at][2] });
  const spot = (at) => put(...PLACES[at].slice(0, 2), `<g data-place="${at}"></g>`, { size: PLACES[at][2] });

  /** An empty studio, ready for this show. */
  function dress() {
    people = new Map();
    babies = [];
    listener = null;
    tags = tagsFor(show.family.copies, show.strangers);
    const all = (name) => show.cues.filter(({ cue }) => cue === name);
    // The final sits down in the end, so there has to be a chair next to whoever gives the paragraphs back.
    const seats = [...new Set([...all('enter').map(({ seat }) => seat).filter(Boolean), 2, ...all('reunion').map(() => 3)])];
    const seen = new Set([show.family.final, ...all('enter').map(({ id }) => id), ...all('twin').map(({ id }) => id)]);
    const quiet = show.family.copies.filter(({ id }) => !seen.has(id)).slice(0, 4);
    layer('twin').innerHTML = spot('twin');
    layer('seats').innerHTML = seats.map(chair).join('');
    layer('front').innerHTML = `${spot('front')}<g class="hook-at"></g><g class="babies"></g>`;
    layer('audience').innerHTML = set.audience(quiet.map((_, i) => put(632 + i * 112, 930, cast.CROWD.page(84))).join(''), spot('back'));
    layer('evidence').innerHTML = put(...EVIDENCE, `<g class="hang">${jumper({ knit: show.family.knit, tags, final: show.family.final })}</g>`);
    layer('evidence').classList.add('away');
    layer('dark').innerHTML = '';
    dressHost();
    for (const name of ['.strip', '.line', '.credits']) $(name).hidden = true;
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
    if (voice) {
      live = true;
      live = await sound.speak(show.base + voice.file, run.hurry);
    } else if (show.speakHere) {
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

  /** The camera goes to the knitting: all of it, one copy's row, or some stitches of that row. */
  function inspect({ id, columns = [] }) {
    const knitting = layer('evidence');
    knitting.classList.remove('away'); // it can't be measured while it's put away
    const row = id && knitting.querySelector(`[data-row="${CSS.escape(id)}"]`);
    const stitches = columns.map((c) => row?.querySelector(`[data-column="${c}"]`)).filter(Boolean);
    mark(knitting, stitches.length ? stitches : row ? [row.querySelector('.stitches')] : []);
    if (!row) return look('evidence');
    // A row needs its name in the picture. Stitches need a close-up, with the holes round them.
    const { x, y, width, height } = stitches.length ? around(stitches) : row.getBBox();
    const across = stitches.length ? Math.max(380, width + 200) : width + 40;
    return look(Object.assign([EVIDENCE[0] + x + width / 2 - across / 2, EVIDENCE[1] + y + height / 2 - 100, across, 200], { knit: true }), 1.09);
  }

  function around(elements) {
    const boxes = elements.map((one) => one.getBBox());
    const [left, top] = [Math.min(...boxes.map(({ x }) => x)), Math.min(...boxes.map(({ y }) => y))];
    return { x: left, y: top, width: Math.max(...boxes.map(({ x, width }) => x + width)) - left, height: Math.max(...boxes.map(({ y, height }) => y + height)) - top };
  }

  // -------------------------------------------------------------- the cues

  const cues = {
    async titles() {
      look('sign', 1.16);
      sound.sounds.theme();
      root.classList.add('titles');
      await wait(1500);
      setTimeout(() => { root.classList.remove('titles'); if (box === SHOTS.sign) look('wide'); }, 1300);
    },

    async say(cue, before) {
      const { who, text, mood, key, knit } = cue;
      const guest = who !== 'host' && who !== 'announcer' && !key;
      const voiceOver = people.get(listener)?.at === 'back'; // the light stays on the final
      let reaction;
      if (knit) inspect(knit);
      else if (key) look('reunion');
      else if (who === 'host' && !voiceOver) look('host');
      else if (guest && !staying) watch(who);
      if (who === 'host') {
        dressHost(mood === 'shout' ? 'point' : /results/.test(text) ? 'envelope' : listener ? 'point' : 'open');
        // A long question gets a look at whoever has to answer it.
        if (listener && !knit && !voiceOver && text.length > 40) reaction = setTimeout(() => watch(listener), 1500);
      }
      if (guest) {
        feel(who, mood);
        if (before?.cue !== 'caption') strip();
      }
      await talk(cue);
      clearTimeout(reaction);
      if (guest) {
        staying = false;
        crowd({ cry: 'aww', shy: 'aww' }[mood] ?? 'laugh');
        await wait(450);
      }
      await wait(80);
    },

    async enter({ id, seat, mood, holding = [] }) {
      const person = bring(id, seat || 'front', mood, holding);
      listener = id;
      strip();
      $('.line').hidden = true;
      watch(id);
      sound.sounds.whoosh();
      await move(person.el, seat
        ? [{ transform: 'translate(520px, -30px) rotate(24deg)' }, { transform: 'translate(120px, -190px) rotate(8deg)', offset: 0.6 }, { transform: 'none' }]
        : [{ transform: 'translate(560px, 0)' }, { transform: 'translate(300px, -46px) rotate(5deg)', offset: 0.33 }, { transform: 'translate(130px, 0) rotate(-4deg)', offset: 0.66 }, { transform: 'none' }], 520, 'ease-in');
      sound.sounds.land();
      await move(person.el, [{ transform: 'none' }, { transform: 'translate(0, 16px) scale(1.09, .88)' }, { transform: 'none' }], 210);
      if (holding.length) crowd('aww');
    },

    async caption({ big, small, knit }) {
      if (knit) {
        inspect(knit);
        $('.line').hidden = true;
      }
      strip(big, small, knit);
      await wait(knit ? 2300 : 300);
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

    async jumper() {
      look('evidence', 1.02);
      listener = null;
      strip();
      sound.sounds.winch();
      const hanger = layer('evidence').querySelector('.hang');
      await move(hanger, [{ transform: 'translate(0, -680px)' }, { transform: 'translate(0, 24px) rotate(1.6deg)', offset: 0.75 }, { transform: 'none' }], 1050, 'cubic-bezier(.3,.1,.3,1)');
      crowd('gasp');
      await wait(400);
    },

    async off({ id }) {
      const { el, place } = people.get(id);
      watch(id);
      const crook = $('.hook-at');
      crook.innerHTML = put(place[0] + 70, place[1] - 10, set.hook());
      strip();
      $('.line').hidden = true;
      sound.sounds.whoosh();
      await move(crook, [{ transform: 'translate(900px, 0)' }, { transform: 'none' }], 300);
      feel(id, 'shock');
      sound.sounds.whistle();
      const yank = [{ transform: 'none' }, { transform: 'translate(1100px, -60px) rotate(26deg)' }];
      await Promise.all([move(el, yank, 520, 'ease-in'), move(crook, [yank[0], { transform: 'translate(1100px, 0)' }], 520, 'ease-in')]);
      crook.innerHTML = '';
      el.innerHTML = '';
      people.delete(id);
      listener = null;
      crowd('applause');
      await wait(300);
    },

    async roll({ knit }) {
      listener = null;
      $('.line').hidden = true;
      inspect(knit);
      crowd('roll');
      await wait(700);
    },

    async verdict({ id, final }) {
      const person = people.get(id);
      if (!person) return;
      if (!final) {
        watch(id);
        feel(id, 'shock');
        stamp(id, ['NOT THE', 'FINAL'], '#d7192a');
        sound.sounds.stamp();
        shake();
        sound.sounds.sting();
        await wait(700);
        crowd('gasp');
        await wait(500);
      } else {
        stamp(id, ['THE FINAL'], '#0b8f4d');
        sound.sounds.stamp();
        shake();
        confetti();
        crowd('fanfare');
        await wait(1300);
      }
    },

    async faint({ id }) {
      const person = people.get(id);
      if (!person) return;
      strip();
      $('.line').hidden = true;
      look('guests', 1);
      await wait(250);
      sound.sounds.whistle();
      await move(person.el.closest('.tip'), [{ transform: 'none' }, { transform: 'translate(20px, -20px) rotate(-12deg)', offset: 0.35 }, { transform: 'translate(-90px, 176px) rotate(-101deg)' }], 640, 'ease-in');
      sound.sounds.crash();
      shake();
      crowd('laugh');
      await wait(1000);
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
      await move(light, [[380, 900], [1230, 880], [1090, 1080], [500, 1070], [x, 1070]].map(at), 2000, 'ease-in-out');
      await wait(250);
      watch(id);
      await move(person.el, [{ transform: 'none' }, { transform: 'scale(.02, 1)' }], 150, 'ease-in');
      draw(person);
      sound.sounds.pop();
      await move(person.el, [{ transform: 'scale(.02, 1)' }, { transform: 'scale(1.06, 1)', offset: 0.7 }, { transform: 'none' }], 230);
      listener = id;
      await wait(350);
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
      crowd('violin');
      sound.sounds.steps();
      await Promise.all(babies.map((el, i) => move(el, hops((startX + i * 90 - spots[i]) / small, 5), 1250 + i * 200, 'linear')));
      listener = id;
      await wait(300);
    },

    async ask({ keys }) {
      run.fast = false; // this is the one thing nobody can skip
      look('reunion', 1);
      strip();
      $('.line').hidden = true;
      const lost = show.family.lost.filter(({ key }) => keys.includes(key));
      const picks = await onAsk?.({ lost, show }) ?? { in: keys, out: [] };
      if (run.over) return;
      const final = people.get(show.family.final);
      babies.forEach((el, i) => { if (!picks.in.includes(el.querySelector('.baby').dataset.key)) move(el, hops(560, 5).reverse(), 1100, 'linear').then(() => el.remove()); else if (final) { sound.sounds.pop(); move(el, [{ transform: 'none' }, { transform: `translate(${-150 - i * 70}px, -190px) scale(1.1)`, opacity: 1, offset: 0.8 }, { transform: `translate(${-190 - i * 74}px, -140px)`, opacity: 0 }], 420); } });
      await wait(420);
      const held = babies.map((el) => el.querySelector('.baby').dataset.key).filter((key) => picks.in.includes(key));
      if (final && held.length) {
        final.holding = held;
        final.mood = 'happy';
        draw(final);
        confetti(2400);
        crowd('fanfare');
        await wait(1200);
      }
      listener = null;
    },

    async credits({ lines }) {
      strip();
      $('.line').hidden = true;
      sound.sounds.hush();
      look('wide', 1.03);
      dressHost('open', WEARING);
      const el = $('.credits');
      el.innerHTML = `<ol>${lines.map((one) => `<li>${safe(one)}</li>`).join('')}</ol>`;
      el.hidden = false;
      if (!run.fast) sound.sounds.theme();
      confetti(4200);
      await wait(1200 + lines.length * 1100);
      el.hidden = true;
    },
  };

  /** Little steps towards 0, from this far away. */
  const hops = (far, count) => Array.from({ length: count * 2 + 1 }, (_, i) => ({ transform: `translate(${(far * (1 - i / (count * 2))).toFixed(0)}px, ${i % 2 ? -34 : 0}px) rotate(${i % 2 ? (i % 4 === 1 ? 6 : -6) : 0}deg)` }));

  // -------------------------------------------------------------- lights

  let phase = 0;
  const lights = setInterval(() => { if (!calm.matches) document.documentElement.dataset.phase = phase = (phase + 1) % 3; }, 420);

  dressHost();
  aim();

  return {
    /** Everybody in their seats, as it looks before the show starts. */
    pose(episode) {
      if (run) run.over = true;
      show = episode;
      run = { fast: true, over: false, hurry: Promise.resolve() };
      dress();
      for (const { cue, id, seat, mood, holding } of episode.cues) if (cue === 'enter' && seat) bring(id, seat, mood, holding);
      look('wide', 1);
    },

    /** `from` starts part of the way in: the cues before it go by at once. */
    async play(episode, { from = 0 } = {}) {
      this.stop();
      show = episode;
      let hurryUp;
      const mine = run = { fast: from > 0, over: false, hurry: new Promise((done) => { hurryUp = done; }) };
      mine.skip = () => { mine.fast = true; hurryUp(); };
      dress();
      Object.values(show.voices ?? {}).slice(0, 4).forEach(({ file }) => sound.prepare(show.base + file));
      let before;
      for (const [i, cue] of show.cues.entries()) {
        if (mine.over) return;
        if (i === from) mine.fast = false;
        if (cue.cue === 'ask' && mine.fast) mine.hurry = new Promise((done) => { hurryUp = done; });
        await cues[cue.cue]?.(cue, before);
        before = cue;
        const next = show.voices?.[(cue.n ?? 0) + 3];
        if (next) sound.prepare(show.base + next.file);
      }
      if (!mine.over) onEnd?.(show);
    },

    skip() { run?.skip?.(); },
    stop() { if (run) { run.over = true; run.skip?.(); } falling++; sound.sounds.hush(); },
    leave() { this.stop(); clearInterval(lights); resized.disconnect(); },
  };
}

// The host's Christmas jumper, for the credits. It has a staple on it.
const WEARING = `<path d="M-66 0q-10 72-5 136h144q8-66-5-136l-42-4q-26 34-52 0z" fill="#157a45" stroke="${cast.ink}" stroke-width="5"/>
  <path d="M-68 44h142M-70 104h144" stroke="#fff3df" stroke-width="9" stroke-dasharray="7 6"/><path d="M-22 92v-24q0-8 8-8h36q8 0 8 8v24" fill="none" stroke="#ffcf3a" stroke-width="9" stroke-linecap="round"/>
  <circle class="blink" cx="-46" cy="74" r="8" fill="#ff3d8f" stroke="${cast.ink}" stroke-width="3"/><circle class="blink late" cx="52" cy="74" r="8" fill="#ff3d8f" stroke="${cast.ink}" stroke-width="3"/>`;
