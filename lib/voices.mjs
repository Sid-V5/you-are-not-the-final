// Who speaks with which voice, and making the voices for one show.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sha1, writeSafely } from './store.mjs';
import { mp3Seconds } from './voice.mjs';

/** Every voice in the show, in one place. */
export const VOICES = {
  host: 'aura-2-apollo-en',
  announcer: 'aura-2-zeus-en',
  guests: [
    'aura-2-thalia-en', 'aura-2-orion-en', 'aura-2-andromeda-en',
    'aura-2-helios-en', 'aura-2-luna-en', 'aura-2-draco-en',
  ],
};

const AT_ONCE = 3;
const GIVE_UP_AFTER = 3; // failures in a row: the service is not there today

/** A guest's voice comes from its file name, so it always sounds the same. */
export function voiceFor(who, name = who) {
  if (who === 'host' || who === 'announcer') return VOICES[who];
  return VOICES.guests[Number.parseInt(sha1(String(name)).slice(0, 8), 16) % VOICES.guests.length];
}

/** Says each thing once: what has been said before is kept in `cache` and costs nothing. */
function speaker(speak, cache) {
  const asked = new Map(); // the same line twice in one show is one request
  async function make(text, voice) {
    const file = join(cache, `${sha1(`${voice}\n${text}`)}.mp3`);
    const kept = await readFile(file).catch(() => null);
    if (kept && mp3Seconds(kept)) return { mp3: kept, seconds: mp3Seconds(kept) };
    const made = await speak(text, voice);
    await writeSafely(file, made.mp3);
    return made;
  }
  return (text, voice) => {
    const key = `${voice}\n${text}`;
    if (!asked.has(key)) asked.set(key, make(text, voice));
    return asked.get(key);
  };
}

/**
 * Makes the sound for every `say` cue. names is { ID: file name }, speak comes from createVoice and
 * dir is the episode being built. Gives { voices: { n: { file, seconds } }, missing: how many failed }.
 */
export async function makeVoices({ cues, names, speak, cache, dir }) {
  const waiting = cues.filter((cue) => cue.cue === 'say');
  const say = speaker(speak, cache);
  const voices = {};
  let missing = 0;
  let inARow = 0;

  async function one({ n, who, text, aloud }) {
    if (inARow >= GIVE_UP_AFTER) return void missing++;
    try {
      const { mp3, seconds } = await say(aloud ?? text, voiceFor(who, names[who]));
      const file = `voices/${String(Number(n)).padStart(2, '0')}.mp3`;
      await writeSafely(join(dir, file), mp3);
      voices[n] = { file, seconds };
      inARow = 0;
    } catch {
      missing++;
      inARow++;
    }
  }

  const worker = async () => {
    while (waiting.length) await one(waiting.shift());
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return { voices, missing };
}
