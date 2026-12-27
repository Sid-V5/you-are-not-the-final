// Turns a line into an MP3 with Deepgram, and measures it from the file itself.
// Who speaks with which voice is in voices.mjs.

const KBPS = {
  1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], // MPEG-1 layer III
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160], // MPEG-2 and 2.5 layer III
};
const RATES = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

/** One MPEG layer III frame starting at this byte, or null. */
function frameAt(mp3, at) {
  if (at + 4 > mp3.length || mp3[at] !== 0xff || (mp3[at + 1] & 0xe0) !== 0xe0) return null;
  const version = (mp3[at + 1] >> 3) & 3; // 3 is MPEG-1, 2 is MPEG-2, 0 is MPEG-2.5
  const layer = (mp3[at + 1] >> 1) & 3; // 1 is layer III
  const table = KBPS[version === 3 ? 1 : 2];
  const bitrate = table[mp3[at + 2] >> 4] * 1000;
  const rate = RATES[version]?.[(mp3[at + 2] >> 2) & 3];
  if (layer !== 1 || !bitrate || !rate) return null;
  const samples = version === 3 ? 1152 : 576;
  const size = Math.floor((samples / 8) * bitrate / rate) + ((mp3[at + 2] >> 1) & 1);
  return { size, seconds: samples / rate };
}

/** Length in seconds, to one decimal place. 0 means no sound was found. */
export function mp3Seconds(mp3) {
  let at = 0;
  if (mp3.length > 10 && mp3.toString('latin1', 0, 3) === 'ID3') {
    at = 10 + ((mp3[6] << 21) | (mp3[7] << 14) | (mp3[8] << 7) | mp3[9]);
  }
  let seconds = 0;
  let frames = 0;
  while (at + 4 <= mp3.length) {
    const frame = frameAt(mp3, at);
    if (!frame) {
      at++;
      continue;
    }
    // A leading Xing or Info frame holds facts about the file and no sound.
    const header = frames === 0 && /Xing|Info/.test(mp3.toString('latin1', at, at + Math.min(frame.size, 48)));
    if (!header) seconds += frame.seconds;
    frames++;
    at += frame.size;
  }
  return Math.round(seconds * 10) / 10;
}

// Now and then a clip breaks off after a word or two. Nobody says a word in less than this, in seconds.
const QUICKEST = 0.18;

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * base is the Deepgram connector's address. speak(text, voice, speed) → { mp3, seconds }. 1 is an ordinary speed.
 * speak.pretend is true once a reply has come from the stand-in in tools/pretend.
 */
export function createVoice({ base, headers = {}, tries = 5, timeout = 30000, backoff = 1000 }) {
  const root = base.replace(/\/+$/, '');

  async function speak(text, voice, speed = 1) {
    const url = `${root}/v1/speak?model=${encodeURIComponent(voice)}&encoding=mp3${speed === 1 ? '' : `&speed=${speed}`}`;
    const body = JSON.stringify({ text: String(text).slice(0, 1900) }); // the service takes 2000 at most
    for (let attempt = 0; ; attempt++) {
      const reply = await fetch(url, {
        method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(timeout),
        headers: { ...headers, 'content-type': 'application/json' },
      }).catch(() => null);
      speak.pretend ||= !!reply?.headers.has('x-pretend');
      if (reply?.ok) {
        const mp3 = Buffer.from(await reply.arrayBuffer());
        const seconds = mp3Seconds(mp3);
        if (!seconds) throw new Error('The voice service sent something that is not an MP3');
        const whole = seconds * speed >= String(text).split(/\s+/).length * QUICKEST;
        if (whole || attempt + 1 >= tries) return { mp3, seconds };
        continue;
      }
      const passing = !reply || reply.status === 429 || reply.status >= 500;
      if (!passing || attempt + 1 >= tries) {
        throw new Error(`The voice service did not answer (${reply?.status ?? 'no reply'})`);
      }
      await sleep(backoff * 2 ** attempt);
    }
  }
  speak.pretend = false;
  return speak;
}
