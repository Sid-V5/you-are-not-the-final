#!/usr/bin/env node
// Records what Monty says in the show about a visitor's own line, including all fixed writing roasts, for web/toast/.
// Run locally with a Deepgram key OR on the Sprite through the gateway connector (set DEEPGRAM_BASE from the gateway):
//
//   DEEPGRAM_BASE=https://api.deepgram.com DEEPGRAM_API_KEY=... node tools/say-toast.mjs
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createVoice } from '../lib/voice.mjs';
import { VOICES } from '../lib/voices.mjs';
import { keyOf } from '../web/engine/compare.js';
import { ROAST_LINES } from '../web/engine/roast.js';
import { filesOf } from '../web/own.js';
import { loseLine } from '../web/toast.js';

const WEB = new URL('../web/', import.meta.url);
const { DEEPGRAM_BASE: base, DEEPGRAM_API_KEY: key, TOAST_OUT: outDir } = process.env;

/** The big show as the page has it, and its Word files. */
export async function bigShow() {
  const demo = { base: 'recorded/', ...JSON.parse(await readFile(new URL('recorded/episode.json', WEB))) };
  return { demo, copies: await filesOf(demo, async (file) => new Uint8Array(await readFile(new URL(`recorded/${file}`, WEB)))) };
}

if (process.argv[1]?.endsWith('say-toast.mjs')) {
  const { demo, copies } = await bigShow();
  const { cues, voices } = await loseLine('I have seen Dan cry at three adverts and one sandwich.', demo, copies);
  const headers = key ? { authorization: `Token ${key}` } : {};
  const speak = createVoice({ base, headers });

  const wanted = new Map();
  for (const cue of cues) {
    if (voices[cue.n]?.file.startsWith('toast/')) {
      if (cue.who !== 'host') throw new Error(`Nobody has recorded this for ${cue.who}: ${cue.text}`);
      wanted.set(keyOf(cue.text), { text: cue.text, aloud: cue.aloud ?? cue.text });
    }
  }
  for (const line of ROAST_LINES) wanted.set(keyOf(line), { text: line, aloud: line });

  const made = await Promise.all([...wanted.entries()].map(async ([hash, { text, aloud }]) => ({
    hash, file: `toast/${hash}.mp3`, text, ...await speak(aloud, VOICES.host, 1.2),
  })));
  const target = outDir ? new URL(`file://${outDir.replace(/\/+$/, '')}/`) : new URL('toast/', WEB);
  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  for (const { hash, mp3, seconds, text } of made) {
    await writeFile(new URL(`${hash}.mp3`, target), mp3);
    console.log(`toast/${hash}.mp3  ${seconds}s  ${text}`);
  }
  await writeFile(new URL('index.json', target), `${JSON.stringify(made.map(({ hash }) => hash).sort(), null, 2)}\n`);
}
