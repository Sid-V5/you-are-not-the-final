// Puts the made-up wedding into a Box folder, one day at a time, in the order the four of them saved it. Only for a demo:
//
//   sudo -u show /opt/show/bin/node /opt/show/tools/fill-box.mjs monday     then thursday, then saturday
//
// Thursday saves Tom's copy on top of Nadia's, so let the agent look in between. It uses the folder you chose on your
// desk, and leaves it alone if there is anything in there that isn't part of the wedding.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { copies, days } from '../demo/speech.mjs';
import { connect } from '../lib/agent.mjs';
import { paths as diskPaths, readSettings, sha1 } from '../lib/store.mjs';
import { callOf, placeOf } from './make-demo.mjs';

const DAYS = Object.keys(days);
const fileFor = (called) => copies.find((one) => callOf(one) === called);

/** Saves that day's files into the folder: a new file, or a new version of the one with the same name. */
export async function bring(day, { box, folder }) {
  const sofar = DAYS.slice(0, DAYS.indexOf(day) + 1).flatMap((one) => days[one]).map((called) => fileFor(called).file);
  const there = await box.list(folder);
  const odd = there.find(({ type, name }) => type !== 'file' || !(sofar.includes(name) || /^THE ACTUAL FINAL/.test(name)));
  if (odd) throw new Error(`"${odd.name}" shouldn't be in that folder on ${day}, so nothing was put there.`);

  for (const copy of days[day].map(fileFor)) {
    const bytes = await readFile(placeOf(copy));
    const now = there.find(({ name }) => name === copy.file);
    if (!now) await box.create(folder, copy.file, bytes);
    else if (now.sha1 !== sha1(bytes)) await box.replace(now.id, now.name, bytes, now.etag);
  }
}

async function main(day) {
  if (!DAYS.includes(day)) throw new Error(`Which day? ${DAYS.join(', ')}`);
  const [{ box }, { folder, name }] = [await connect(), await readSettings(diskPaths())];
  if (!box) throw new Error('Box is not connected.');
  if (!folder) throw new Error('Choose a folder on your desk first.');
  await bring(day, { box, folder });
  console.log(`${name} now has everything up to ${day}.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main(process.argv[2]).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
