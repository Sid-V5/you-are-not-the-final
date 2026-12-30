// The band, the crowd and the voices. Everything but the voices is made here, on the spot.
let audio;
let out;
let voices; // spoken lines go through here, so a mouth can follow them
let on = true;

/** Browsers only allow sound after a press, so this is called from the buttons. */
export function wake() {
  if (!audio) {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    out = audio.createDynamicsCompressor();
    const volume = audio.createGain();
    out.connect(volume).connect(audio.destination);
    out.volume = volume.gain;
    out.volume.value = on ? 0.9 : 0;
    voices = audio.createAnalyser();
    voices.fftSize = 512;
    voices.connect(out);
    window.speechSynthesis?.getVoices(); // the first time anybody asks, there are none yet
  }
  if (audio.state !== 'running') audio.resume().catch(() => {});
}

export function setSound(value) {
  on = value;
  if (out) out.volume.value = on ? 0.9 : 0;
  if (!on) window.speechSynthesis?.cancel();
}

// ---------------------------------------------------------------- instruments

function swell(node, start, length, loud, attack = 0.012) {
  const volume = audio.createGain();
  volume.gain.setValueAtTime(0.0001, start);
  volume.gain.exponentialRampToValueAtTime(loud, start + attack);
  volume.gain.exponentialRampToValueAtTime(0.0001, start + length);
  node.connect(volume);
  return volume;
}

function tone(pitch, length, { type = 'sine', loud = 0.2, slide, at = 0, attack, dark } = {}) {
  if (!audio) return;
  const start = audio.currentTime + at;
  const note = audio.createOscillator();
  note.type = type;
  note.frequency.setValueAtTime(pitch, start);
  if (slide) note.frequency.exponentialRampToValueAtTime(slide, start + length);
  let last = swell(note, start, length, loud, attack);
  if (dark) {
    const filter = audio.createBiquadFilter();
    filter.frequency.setValueAtTime(dark, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, dark / 6), start + length);
    last = last.connect(filter);
  }
  last.connect(out);
  note.start(start);
  note.stop(start + length + 0.05);
}

let whiteNoise;
function hiss(length, { from = 2000, to = from, loud = 0.2, at = 0, narrow = 1, attack = 0.004, type = 'bandpass' } = {}) {
  if (!audio) return;
  whiteNoise ??= (() => {
    const buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  })();
  const start = audio.currentTime + at;
  const noise = audio.createBufferSource();
  noise.buffer = whiteNoise;
  noise.loop = true;
  const filter = audio.createBiquadFilter();
  filter.type = type;
  filter.Q.value = narrow;
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + length);
  swell(noise.connect(filter), start, length, loud, attack).connect(out);
  noise.start(start, Math.random());
  noise.stop(start + length + 0.05);
}

const note = (steps) => 220 * 2 ** (steps / 12); // steps from A
const brass = (chord, length, at, loud = 0.05) => chord.forEach((step) => [-6, 5].forEach((cents) => tone(note(step) * 2 ** (cents / 1200), length, { type: 'sawtooth', loud, at, dark: 3800, attack: 0.02 })));
const bass = (step, length, at) => tone(note(step) / 4, length, { type: 'sawtooth', loud: 0.34, at, dark: 1100 });
const kick = (at) => tone(150, 0.22, { loud: 0.5, slide: 42, at });
const snare = (at, loud = 0.22) => { hiss(0.16, { from: 2100, loud, at, narrow: 0.6 }); tone(210, 0.09, { type: 'triangle', loud: loud * 0.7, slide: 130, at }); };
const sleigh = (at, loud = 0.05) => hiss(0.07, { from: 7800, loud, at, narrow: 2.5 });
const cymbal = (at, loud = 0.16) => hiss(1.5, { from: 7000, to: 5200, loud, at, narrow: 0.4 });

/** A crowd singing one vowel: "ooh", "aww" or "ha". */
function crowd({ length, vowel, from, to, loud = 0.05, at = 0, people = 12, chop = 0 }) {
  if (!audio) return;
  const start = audio.currentTime + at;
  const mix = audio.createGain();
  mix.gain.value = 1;
  if (chop) {
    mix.gain.setValueAtTime(0, start);
    for (let t = 0; t < length; t += chop) {
      mix.gain.setTargetAtTime(1 - t / length * 0.7, start + t, 0.015);
      mix.gain.setTargetAtTime(0.05, start + t + chop * 0.5, 0.03);
    }
  }
  for (const [pitch, width] of vowel) {
    const mouth = audio.createBiquadFilter();
    mouth.type = 'bandpass';
    mouth.frequency.value = pitch;
    mouth.Q.value = width;
    mix.connect(mouth).connect(out);
  }
  for (let i = 0; i < people; i++) {
    const one = audio.createOscillator();
    const late = Math.random() * 0.12;
    const own = 0.8 + Math.random() * 0.9;
    one.type = 'sawtooth';
    one.frequency.setValueAtTime(from * own, start + late);
    one.frequency.linearRampToValueAtTime(to * own, start + length);
    swell(one, start + late, length - late, loud, 0.09).connect(mix);
    one.start(start + late);
    one.stop(start + length + 0.05);
  }
}

let claps;
function clapping(length, loud = 0.55, at = 0) {
  if (!audio) return;
  claps ??= (() => { // four seconds of a hundred people, made once
    const rate = audio.sampleRate;
    const buffer = audio.createBuffer(2, rate * 4, rate);
    for (let side = 0; side < 2; side++) {
      const data = buffer.getChannelData(side);
      for (let c = 0; c < 1500; c++) {
        const begin = Math.floor(Math.random() * (data.length - 700));
        const strength = 0.05 + Math.random() * 0.16;
        let last = 0;
        for (let i = 0; i < 620; i++) {
          last = last * 0.45 + (Math.random() * 2 - 1) * 0.55;
          data[begin + i] += last * strength * Math.exp(-i / 90);
        }
      }
    }
    return buffer;
  })();
  const start = audio.currentTime + at;
  const hands = audio.createBufferSource();
  hands.buffer = claps;
  hands.loop = true;
  swell(hands, start, length, loud, 0.25).connect(out);
  hands.start(start, Math.random() * 2);
  hands.stop(start + length + 0.1);
}

const OO = [[320, 5], [850, 7]];
const AW = [[590, 5], [900, 7]];
const AH = [[760, 4], [1250, 6]];

/** The violin, playing the opening of Silent Night. */
function violin() {
  const tune = [[10, 1.5], [12, 0.5], [10, 1], [7, 3], [10, 1.5], [12, 0.5], [10, 1], [7, 3], [17, 2], [17, 1], [14, 3], [15, 2], [15, 1], [10, 3]];
  let at = 0;
  for (const [step, beats] of tune) {
    const length = beats * 0.62;
    if (audio) {
      const start = audio.currentTime + at;
      const string = audio.createOscillator();
      const wobble = audio.createOscillator();
      const depth = audio.createGain();
      string.type = 'sawtooth';
      string.frequency.setValueAtTime(note(step + 12) * 0.985, start);
      string.frequency.linearRampToValueAtTime(note(step + 12), start + 0.12);
      wobble.frequency.value = 5.6;
      depth.gain.value = 9;
      wobble.connect(depth).connect(string.frequency);
      const body = audio.createBiquadFilter();
      body.type = 'lowpass';
      body.frequency.value = 2600;
      swell(string, start, length + 0.12, 0.045, 0.13).connect(body).connect(violinOut());
      for (const one of [string, wobble]) { one.start(start); one.stop(start + length + 0.2); }
    }
    at += length;
  }
}
let strings;
const violinOut = () => {
  strings ??= audio.createGain();
  strings.gain.cancelScheduledValues(audio.currentTime);
  strings.gain.value = 1;
  strings.connect(out);
  return strings;
};

export const sounds = {
  /** Four bars of the sort of tune that costs forty pounds. */
  theme() {
    const beat = 60 / 132;
    [[0, 0], [0, 0.75], [7, 1.5], [10, 2], [12, 2.5], [5, 4], [5, 4.75], [12, 5.5], [15, 6], [17, 6.5]].forEach(([step, b]) => bass(step + 3, beat * 0.6, b * beat));
    [[[3, 7, 10], 0], [[3, 7, 10], 1.5], [[5, 8, 12], 3.5], [[8, 12, 15], 4], [[8, 12, 15], 5.5], [[10, 14, 17], 7]].forEach(([chord, b]) => brass(chord, b === 7 ? 0.5 : 0.17, b * beat));
    brass([3, 10, 15, 19, 22], 1.1, 8 * beat, 0.055);
    for (let b = 0; b < 8; b += 0.5) sleigh(b * beat, b % 1 ? 0.035 : 0.07);
    for (let b = 0; b < 8; b += 2) { kick(b * beat); snare((b + 1) * beat); }
    kick(8 * beat);
    cymbal(8 * beat);
    clapping(4.4, 0.4, 5 * beat);
  },
  applause() { clapping(3, 0.6); },
  gasp() { crowd({ length: 1.5, vowel: OO, from: 170, to: 250, loud: 0.09 }); },
  aww() { crowd({ length: 1.7, vowel: AW, from: 260, to: 170, loud: 0.07 }); },
  laugh() { crowd({ length: 1.5, vowel: AH, from: 230, to: 170, loud: 0.1, chop: 0.19 }); clapping(1.3, 0.14, 0.4); },
  roll() { for (let i = 0; i < 40; i++) hiss(0.06, { from: 1900, loud: 0.03 + i * 0.0035, at: i * 0.042, narrow: 0.7 }); },
  sting() { [[-9, 0], [-9, 0.22], [-14, 0.44]].forEach(([step, at], i) => brass([step, step + 7, step + 12], i === 2 ? 1 : 0.18, at, 0.09)); kick(0.44); cymbal(0.44, 0.2); },
  fanfare() { [[[3, 7], 0], [[3, 7], 0.13], [[7, 10], 0.26], [[10, 15, 19, 22], 0.42]].forEach(([chord, at], i) => brass(chord, i === 3 ? 1.3 : 0.12, at, 0.075)); cymbal(0.42, 0.2); clapping(4, 0.7, 0.35); },
  whoosh() { hiss(0.28, { from: 500, to: 3600, loud: 0.16, narrow: 1.4, attack: 0.09 }); },
  pop() { tone(320, 0.11, { loud: 0.22, slide: 900 }); },
  land() { tone(140, 0.2, { loud: 0.4, slide: 46 }); hiss(0.1, { from: 500, loud: 0.18 }); },
  winch() { for (let i = 0; i < 11; i++) hiss(0.03, { from: 2600, loud: 0.1, at: i * 0.075, narrow: 5 }); tone(95, 0.35, { loud: 0.35, slide: 50, at: 0.85 }); },
  whistle() { tone(1500, 0.75, { loud: 0.13, slide: 320 }); hiss(0.75, { from: 1500, to: 320, loud: 0.02, narrow: 10 }); },
  staple() { hiss(0.035, { from: 3200, loud: 0.2 }); tone(620, 0.04, { type: 'square', loud: 0.05, slide: 260, at: 0.02 }); hiss(0.04, { from: 1500, loud: 0.16, at: 0.07 }); },
  crash() { hiss(0.5, { from: 2600, to: 700, loud: 0.34, narrow: 0.5 }); tone(100, 0.3, { loud: 0.4, slide: 40 }); [0.12, 0.2, 0.33].forEach((at) => hiss(0.05, { from: 1300, loud: 0.2, at })); },
  steps() { for (let i = 0; i < 7; i++) hiss(0.045, { from: i % 2 ? 900 : 1200, loud: 0.13, at: i * 0.09 }); },
  stamp() { tone(120, 0.2, { loud: 0.55, slide: 48 }); hiss(0.09, { from: 700, loud: 0.28 }); },
  needle() { tone(2100 + Math.random() * 500, 0.03, { type: 'triangle', loud: 0.07, slide: 1500 }); hiss(0.02, { from: 4200, loud: 0.05 }); },
  /** Somebody waving their hands at a theremin. */
  spook() {
    if (!audio) return;
    const start = audio.currentTime;
    const [saw, wobble, depth] = [audio.createOscillator(), audio.createOscillator(), audio.createGain()];
    saw.frequency.setValueAtTime(note(19), start);
    [[27, 0.55], [22, 1.05], [31, 1.7]].forEach(([step, at]) => saw.frequency.exponentialRampToValueAtTime(note(step), start + at));
    wobble.frequency.value = 6.4;
    depth.gain.value = 22;
    wobble.connect(depth).connect(saw.frequency);
    swell(saw, start, 2, 0.13, 0.2).connect(out);
    for (const one of [saw, wobble]) { one.start(start); one.stop(start + 2.1); }
  },
  /** The little speaker that's sewn into every sweater like this. */
  jingle() {
    [[0, 0], [0, 1], [0, 2], [0, 4], [0, 5], [0, 6], [0, 8], [3, 9], [-4, 10], [-2, 11.5], [0, 12]].forEach(([step, beat]) => tone(note(step + 31) * (0.99 + Math.random() * 0.02), beat === 12 ? 0.4 : 0.1, { type: 'square', loud: 0.05, at: 0.16 + beat * 0.105 }));
    tone(233, 0.16, { type: 'sawtooth', loud: 0.16, slide: 196, dark: 2400 });
  },
  click() { tone(900, 0.05, { type: 'square', loud: 0.05, slide: 500 }); },
  violin,
  hush() { if (strings) strings.gain.setTargetAtTime(0, audio.currentTime, 0.35); },
};

// ---------------------------------------------------------------- voices

const recordings = new Map();
/** Fetches a line early, so nobody waits for a cue. */
export function prepare(file) {
  if (!recordings.has(file)) {
    recordings.set(file, fetch(file)
      .then((answer) => (answer.ok ? answer.arrayBuffer() : Promise.reject(new Error('missing'))))
      .then((data) => audio.decodeAudioData(data)).catch(() => null));
  }
  return recordings.get(file);
}

const level = new Uint8Array(512);
/** How far a mouth should be open, 0 to 1. */
export function loudness() {
  if (!voices) return 0;
  voices.getByteTimeDomainData(level);
  let sum = 0;
  for (const one of level) sum += (one - 128) ** 2;
  return Math.min(1, Math.sqrt(sum / level.length) / 26);
}

/** Plays an MP3 already in memory (e.g. a live Sprite roast). Gives false if sound is off or decoding fails. */
export async function speakBytes(bytes, stopped) {
  if (!bytes || !on || !audio || audio.state !== 'running') return false;
  let recording;
  try {
    const buf = bytes instanceof ArrayBuffer ? bytes.slice(0) : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    recording = await audio.decodeAudioData(buf);
  } catch {
    return false;
  }
  const line = audio.createBufferSource();
  line.buffer = recording;
  line.connect(voices);
  await new Promise((done) => {
    line.onended = done;
    stopped.then(() => { try { line.stop(); } catch { /* it had ended */ } done(); });
    line.start();
  });
  return true;
}

/** Plays a recorded line. Gives false if it can't, so the stage can carry on without a voice. */
export async function speak(file, stopped) {
  const recording = await Promise.race([prepare(file), new Promise((done) => setTimeout(done, 2500))]);
  if (!recording || !on || audio.state !== 'running') return false;
  const line = audio.createBufferSource();
  line.buffer = recording;
  line.connect(voices);
  await new Promise((done) => {
    line.onended = done;
    stopped.then(() => { try { line.stop(); } catch { /* it had ended */ } done(); });
    line.start();
  });
  return true;
}

/** A voice that lives on this computer, for a visitor's own files. Nothing is sent anywhere to speak. */
const ownVoices = () => (window.speechSynthesis?.getVoices() ?? []).filter(({ localService, lang }) => localService && /^en/i.test(lang));
export function speakHere(text, { who, stopped }) {
  const choice = ownVoices();
  if (!choice.length || !on) return Promise.resolve(false);
  return new Promise((done) => {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(startGuard);
      clearTimeout(endGuard);
      done(ok);
    };
    const line = new SpeechSynthesisUtterance(text);
    const n = [...who].reduce((sum, letter) => sum + letter.codePointAt(0), 0);
    line.voice = choice[n % choice.length];
    line.pitch = who === 'host' ? 1.2 : 0.7 + (n % 8) / 10;
    line.rate = 1.12;
    // Some browsers silently drop or stall speechSynthesis without firing onend; never hang the stage.
    const maxMs = Math.max(4500, text.split(/\s+/).length * 650);
    const startGuard = setTimeout(() => { try { speechSynthesis.cancel(); } catch {} finish(false); }, 1400);
    const endGuard = setTimeout(() => { try { speechSynthesis.cancel(); } catch {} finish(true); }, maxMs);
    line.onstart = () => clearTimeout(startGuard);
    line.onend = () => finish(true);
    line.onerror = () => finish(false);
    stopped.then(() => { try { speechSynthesis.cancel(); } catch {} finish(true); });
    speechSynthesis.speak(line);
  });
}
