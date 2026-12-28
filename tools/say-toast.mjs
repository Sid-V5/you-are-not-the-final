#!/usr/bin/env node
// Records what Monty says in the show about a visitor's own line, for web/toast/. It's the same for every line, and
// what he also says in the big show is taken from there. Run it again after a new recording of that one:
//
//   DEEPGRAM_BASE=https://api.deepgram.com DEEPGRAM_API_KEY=... node tools/say-toast.mjs
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createVoice } from '../lib/voice.mjs';
import { VOICES } from '../lib/voices.mjs';
import { filesOf } from '../web/own.js';
import { loseLine } from '../web/toast.js';

const WEB = new URL('../web/', import.meta.url);
const { DEEPGRAM_BASE: base, DEEPGRAM_API_KEY: key } = process.env;

/** The big show as the page has it, and its Word files. */
export async function bigShow() {
  const demo = { base: 'recorded/', ...JSON.parse(await readFile(new URL('recorded/episode.json', WEB))) };
  return { demo, copies: await filesOf(demo, async (file) => new Uint8Array(await readFile(new URL(`recorded/${file}`, WEB)))) };
}

if (process.argv[1]?.endsWith('say-toast.mjs')) {
  const { demo, copies } = await bigShow();
  const { cues, voices } = await loseLine('I have seen Dan cry at three adverts and one sandwich.', demo, copies);
  const speak = createVoice({ base, headers: { authorization: `Token ${key}` } });
  const made = await Promise.all(cues.filter(({ n }) => voices[n]?.file.startsWith('toast/')).map(async (cue) => {
    if (cue.who !== 'host') throw new Error(`Nobody has recorded this for ${cue.who}: ${cue.text}`);
    return { ...cue, file: voices[cue.n].file, ...await speak(cue.aloud ?? cue.text, VOICES.host, 1.2) };
  }));
  await rm(new URL('toast/', WEB), { recursive: true, force: true });
  await mkdir(new URL('toast/', WEB));
  for (const { file, mp3, seconds, text } of made) {
    await writeFile(new URL(file, WEB), mp3);
    console.log(`${file}  ${seconds}s  ${text}`);
  }
}
