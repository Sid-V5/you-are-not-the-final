// Who speaks with which voice, and making the voices for one show.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sha1, writeSafely } from './store.mjs';
import { mp3Seconds } from './voice.mjs';

/** Every voice in the show, in one place. */
export const VOICES = {
  host: 'aura-2-aries-en',
  announcer: 'aura-2-zeus-en',
  // In the order they come on: the one who's sure it's the final, the one with the little ones, the one from the back row.
  guests: ['aura-2-draco-en', 'aura-2-pandora-en', 'aura-2-orion-en', 'aura-2-luna-en'],
};

const AT_ONCE = 3;
const GIVE_UP_AFTER = 3; // failures in a row: the service is not there today

/** The host is always in a hurry, and the guests are on television. Nobody hurries a lost paragraph. */
const speedOf = ({ who, key }) => (who === 'host' || who === 'announcer' ? 1.2 : key ? 1 : 1.1);

/** A line of the show, or a lost paragraph that's read out when you put it back. */
export const isSpoken = ({ cue }) => cue === 'say' || cue === 'thread';

/** Everybody in one show, each with a voice of their own: { WHO: voice }. */
export function castVoices(cues) {
  const guests = [...new Set(cues.filter(isSpoken).map(({ who }) => who))].filter((who) => who !== 'host' && who !== 'announcer');
  return { host: VOICES.host, announcer: VOICES.announcer, ...Object.fromEntries(guests.map((who, i) => [who, VOICES.guests[i % VOICES.guests.length]])) };
}

/** Says each thing once: what has been said before is kept in `cache` and costs nothing. */
function speaker(speak, cache) {
  const asked = new Map(); // the same line twice in one show is one request
  async function make(key, text, voice, speed) {
    const file = join(cache, `${sha1(key)}.mp3`);
    const kept = await readFile(file).catch(() => null);
    if (kept && mp3Seconds(kept)) return { mp3: kept, seconds: mp3Seconds(kept) };
    const made = await speak(text, voice, speed);
    await writeSafely(file, made.mp3);
    return made;
  }
  return (text, voice, speed) => {
    const key = `${voice} ${speed}\n${text}`;
    if (!asked.has(key)) asked.set(key, make(key, text, voice, speed));
    return asked.get(key);
  };
}

/**
 * Makes the sound for everything that is spoken. speak comes from createVoice and dir is the episode being built.
 * Gives { voices: { n: { file, seconds } }, missing: how many failed, why: what the last of them said }.
 */
export async function makeVoices({ cues, speak, cache, dir }) {
  const waiting = cues.filter(isSpoken);
  const say = speaker(speak, cache);
  const cast = castVoices(cues);
  const voices = {};
  let missing = 0;
  let why;
  let inARow = 0;

  async function one(cue) {
    const { n, who, text, aloud } = cue;
    if (inARow >= GIVE_UP_AFTER) return void missing++;
    try {
      const { mp3, seconds } = await say(aloud ?? text, cast[who], speedOf(cue));
      const file = `voices/${String(Number(n)).padStart(2, '0')}.mp3`;
      await writeSafely(join(dir, file), mp3);
      voices[n] = { file, seconds };
      inARow = 0;
    } catch (error) {
      missing++;
      inARow++;
      why = error.message;
    }
  }

  const worker = async () => {
    while (waiting.length) await one(waiting.shift());
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return { voices, missing, why };
}
