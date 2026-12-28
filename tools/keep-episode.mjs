// Saves the newest episode as plain files, the way the public page plays it. Only for the made-up wedding, once the
// lost paragraphs have been put back:
//
//   sudo -u show /opt/show/bin/node /opt/show/tools/keep-episode.mjs DIR
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { copies } from '../demo/speech.mjs';
import { connect } from '../lib/agent.mjs';
import { briefly, copyFile, episodeDir, episodeNumbers, paths as diskPaths, readDiary, readEpisode, readSettings } from '../lib/store.mjs';

const RESCUED = /^THE ACTUAL FINAL.*\.docx$/;

/**
 * episode.json, diary.json, voices/, the Word files it was made from (under plain numbers, because odd names aren't
 * served) and the rescued one. Without voices, the page's own browser reads it out.
 */
export async function keep(to, { paths, number, rescued, voices = true }) {
  for (const old of ['voices', 'files']) await rm(join(to, old), { recursive: true, force: true });
  await mkdir(join(to, 'files'), { recursive: true });
  await cp(episodeDir(paths, number), to, { recursive: true });
  const episode = await readEpisode(paths, number);
  episode.originals = {};
  // The copies kept on the agent's own disk: one of them is in no folder any more.
  for (const [i, [id, hash]] of Object.entries(episode.files).entries()) {
    episode.originals[id] = `files/${String(i + 1).padStart(2, '0')}.docx`;
    await cp(copyFile(paths, id, hash), join(to, episode.originals[id]));
  }
  if (!voices) {
    // The stand-in's voices are silence.
    await rm(join(to, 'voices'), { recursive: true, force: true });
    Object.assign(episode, { voices: {}, speakHere: true });
  }
  await writeFile(join(to, 'episode.json'), `${JSON.stringify(episode)}\n`);
  await writeFile(join(to, 'diary.json'), `${JSON.stringify(briefly(await readDiary(paths, 2000)))}\n`);
  if (rescued) await writeFile(join(to, 'THE-ACTUAL-FINAL.docx'), rescued);
}

async function main(dir) {
  if (!dir) throw new Error('Where to? keep-episode.mjs DIR');
  const paths = diskPaths();
  const [{ box }, { folder }] = [await connect(), await readSettings(paths)];
  if (!box || !folder) throw new Error('Box is not connected, or no folder has been chosen.');
  const number = (await episodeNumbers(paths)).at(-1);
  if (!number) throw new Error('There has been no show yet.');
  const { family } = await readEpisode(paths, number);
  const made = new Set(copies.map(({ file }) => file));
  const odd = family.copies.find(({ name }) => !made.has(name));
  if (odd) throw new Error(`"${odd.name}" isn't part of the made-up wedding, so nothing here is for the public page.`);
  const back = (await box.list(folder)).find(({ name }) => RESCUED.test(name));
  if (!back) throw new Error('Put the lost paragraphs back first, on your desk.');
  await keep(resolve(dir), { paths, number, rescued: await box.read(back.id) });
  console.log(`Show ${number} is in ${resolve(dir)}.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main(process.argv[2]).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
