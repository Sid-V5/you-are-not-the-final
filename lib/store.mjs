// Where everything lives on the disk, and the few ways it is read and written.
// SHOW_ROOT moves the whole house into a folder, which is how the tests run.
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, open, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export const ZONE = 'Europe/London';

/** An error whose message is written for a person, so it is safe to show them. */
export class PlainError extends Error {}

export const sha1 = (bytes) => createHash('sha1').update(bytes).digest('hex');

export function paths(root = process.env.SHOW_ROOT || '/') {
  const home = join(root, 'home/show');
  const at = (name) => join(home, name);
  return {
    home,
    settings: at('settings.json'),
    copies: at('copies'),
    read: at('read.json'),
    answers: at('answers.json'),
    episodes: at('episodes'),
    spoken: at('spoken'),
    diary: at('diary.jsonl'),
  };
}

/** Writes beside the file and then moves it into place, so a crash never leaves half a file. */
export async function writeSafely(file, data) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const part = `${file}.${randomBytes(4).toString('hex')}.part`;
  const handle = await open(part, 'w', 0o600);
  try {
    await handle.writeFile(data);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(part, file);
}

export const writeJson = (file, value) => writeSafely(file, `${JSON.stringify(value, null, 2)}\n`);

/** What is in a JSON file. A missing or damaged one gives `fallback`; a damaged one is kept aside. */
export async function readJson(file, fallback) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
  try {
    const value = JSON.parse(text);
    if (value && typeof value === 'object') return value;
  } catch {
    // falls through to keeping it aside
  }
  await rename(file, `${file}.damaged`);
  return fallback;
}

function goodZone(zone) {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: zone });
    return typeof zone === 'string' && zone !== '';
  } catch {
    return false;
  }
}

export async function readSettings(paths) {
  const saved = await readJson(paths.settings, {});
  const text = (value) => (typeof value === 'string' ? value : '');
  return {
    folder: text(saved.folder), name: text(saved.name), zone: goodZone(saved.zone) ? saved.zone : ZONE,
  };
}

/** What was last read, what has been saved over since, and which files are ours. See "read.json" in SPEC.md. */
export async function readRecord(paths) {
  const saved = await readJson(paths.read, {});
  return { folder: null, looked: null, files: {}, past: {}, ours: {}, sent: [], ...saved };
}

export const writeRecord = (paths, record) => writeJson(paths.read, record);

export const readAnswers = (paths) => readJson(paths.answers, {});

const safeName = (part) => /^[A-Za-z0-9_-]{1,80}$/.test(part);

/** The name of an older version of a Box file, once something else has been saved over it. */
export const ghostOf = (id, hash) => `${id}@${hash.slice(0, 12)}`;

/** Where the copy of one Box file, as it was, is kept. An older version is kept beside the file it was. */
export function copyFile(paths, id, hash) {
  const file = id.split('@', 1)[0];
  if (!safeName(file) || !safeName(hash)) throw new PlainError('Box gave a file a strange name.');
  return join(paths.copies, `${file}-${hash}.docx`);
}

// ---------------------------------------------------------------- the diary

const DIARY_MOST = 4000;

export async function addToDiary(paths, entry) {
  await mkdir(paths.home, { recursive: true, mode: 0o700 });
  const before = await readFile(paths.diary, 'utf8').catch(() => '');
  const lines = before.split('\n').filter(Boolean);
  const line = JSON.stringify({ at: new Date().toISOString(), ...entry });
  const keep = lines.length >= DIARY_MOST ? lines.slice(-DIARY_MOST / 2) : lines;
  await writeSafely(paths.diary, [...keep, line, ''].join('\n'));
}

/** The last `most` entries, oldest first. A line cut short by a crash is left out. */
export async function readDiary(paths, most = 20) {
  const text = await readFile(paths.diary, 'utf8').catch(() => '');
  return text.split('\n').slice(-most - 2).flatMap((line) => {
    try {
      const entry = JSON.parse(line);
      return entry?.at ? [entry] : [];
    } catch {
      return [];
    }
  }).slice(-most);
}

export const NOTHING_NEW = 'Nothing new.';

/** The diary for reading: looks in a row that found nothing become one entry, with how many `times`, what they `took` together and the last of them's `at`. */
export function briefly(entries) {
  const short = [];
  for (const entry of entries) {
    const last = short.at(-1);
    if (last && [last, entry].every(({ did, note }) => did === 'looked' && note === NOTHING_NEW)) short.splice(-1, 1, { ...entry, times: (last.times ?? 1) + 1, took: (last.took ?? 0) + (entry.took ?? 0) });
    else short.push(entry);
  }
  return short;
}

// ---------------------------------------------------------------- episodes

export async function episodeNumbers(paths) {
  const names = await readdir(paths.episodes).catch(() => []);
  return names.filter((name) => /^[1-9]\d{0,6}$/.test(name)).map(Number).sort((a, b) => a - b);
}

export const episodeDir = (paths, number) => join(paths.episodes, String(number));

/** The episode, or null if there is none with that number. */
export function readEpisode(paths, number) {
  if (!Number.isSafeInteger(number) || number < 1) return null;
  return readFile(join(episodeDir(paths, number), 'episode.json'), 'utf8').then(JSON.parse).catch(() => null);
}

/** A folder to build the next episode in. It only becomes an episode when keepEpisode moves it. */
export async function newEpisodeDir(paths) {
  const dir = join(paths.episodes, `.new-${randomBytes(4).toString('hex')}`);
  await mkdir(join(dir, 'voices'), { recursive: true, mode: 0o700 });
  return dir;
}

/** Numbers the episode and puts it in place in one step. Only call this while holding the lock. */
export async function keepEpisode(paths, dir, episode) {
  const number = ((await episodeNumbers(paths)).at(-1) ?? 0) + 1;
  await writeJson(join(dir, 'episode.json'), { number, ...episode });
  await rename(dir, episodeDir(paths, number));
  return number;
}

/**
 * Removes what a run that stopped half way left behind. Only call this while holding the lock.
 * The settings are left alone: the desk writes those without it.
 */
export async function clearLeftovers(paths) {
  const half = (name) => name.startsWith('.new-') || (name.endsWith('.part') && !name.startsWith('settings.json'));
  for (const dir of [paths.home, paths.copies, paths.episodes, paths.spoken]) {
    for (const name of await readdir(dir).catch(() => [])) {
      if (half(name)) await rm(join(dir, name), { recursive: true, force: true });
    }
  }
}

export const exists = (file) => stat(file).then(() => true, () => false);

// ---------------------------------------------------------------- one at a time

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** A name only one process can hold. The system lets go of it when that process ends, however it ends. */
export function lockName(home, system = process.platform) {
  const name = `not-the-final-${sha1(home).slice(0, 16)}`;
  if (system === 'win32') return `\\\\.\\pipe\\${name}`; // the only kind of name Windows can listen on
  return system === 'linux' ? `\0${name}` : join(tmpdir(), `${name}.sock`);
}

function hold(name) {
  return new Promise((done, fail) => {
    const server = createServer((socket) => socket.destroy());
    server.once('error', (error) => (error.code === 'EADDRINUSE' ? done(null) : fail(error)));
    server.listen({ path: name }, () => done(server));
  });
}

/**
 * Runs `work` while nobody else is, in this process or any other. If somebody else still is after
 * `wait` milliseconds, gives { busy: true } and does nothing.
 */
export async function withLock(paths, work, { wait = 0, every = 100 } = {}) {
  const name = lockName(paths.home);
  const until = Date.now() + wait;
  let lock = await hold(name);
  while (!lock) {
    // On a Mac the name is a file, and a crash can leave it behind.
    if (name.endsWith('.sock') && !(await answers(name))) await rm(name, { force: true });
    else if (Date.now() >= until) return { busy: true };
    else await sleep(every);
    lock = await hold(name);
  }
  try {
    await mkdir(paths.home, { recursive: true, mode: 0o700 });
    return await work();
  } finally {
    await new Promise((done) => lock.close(done));
  }
}

/** Is anybody listening on this name? */
const answers = (name) => new Promise((done) => {
  const socket = connect({ path: name }, () => { socket.destroy(); done(true); });
  socket.on('error', () => done(false));
});
