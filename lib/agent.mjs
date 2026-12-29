// The agent: look in the Box folder, work out which copies belong together, make a show about each
// family that has news, and, when you ask, put the lost paragraphs back.
//
// Run on its own (bin/look does this) it looks once and stops.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { BoxError, createBox, MOST_BYTES } from './box.mjs';
import { cast } from './casting.mjs';
import { find, GATEWAY } from './connectors.mjs';
import {
  addToDiary, clearLeftovers, copyFile, episodeNumbers, ghostOf, keepEpisode, newEpisodeDir, NOTHING_NEW,
  paths as diskPaths, PlainError, readAnswers, readDiary, readEpisode, readRecord, readSettings, sha1, withLock,
  writeJson, writeRecord, writeSafely,
} from './store.mjs';
import { createThinker, MODEL } from './think.mjs';
import { createVoice } from './voice.mjs';
import { isSpoken, makeVoices } from './voices.mjs';

const MOST_DOCS = 60;
const MOST_PAST = 20; // versions remembered of one file
const MOST_FETCHED = 60; // older versions downloaded in one look
const OUR_NAME = /^THE ACTUAL FINAL( \(\d+\))?\.docx$/i;
const ourName = (k) => (k === 1 ? 'THE ACTUAL FINAL.docx' : `THE ACTUAL FINAL (${k}).docx`);
const WAIT = 90_000; // how long a button waits for a look that is already running

/** The engine is the same code the page runs. Tests may pass their own. */
export async function realEngine() {
  const files = ['word', 'family', 'rescue', 'script', 'lines'];
  const parts = await Promise.all(files.map((name) => import(`../web/engine/${name}.js`)));
  return Object.assign({}, ...parts);
}

// ---------------------------------------------------------------- what is connected

const thinkers = new Map(); // one for each address, so every call keeps to the same pace

/** The services this Sprite can reach just now. Anything not connected is null. */
export async function connect({ gateway = process.env.SHOW_GATEWAY || GATEWAY, gap } = {}) {
  const [box, gemini, deepgram] = await Promise.all(['box', 'gemini', 'deepgram'].map((name) => find(name, { gateway })));
  const up = (found) => found.state === 'connected';
  if (up(gemini) && !thinkers.has(gemini.base)) {
    thinkers.set(gemini.base, createThinker({ base: gemini.base, model: process.env.SHOW_MODEL || MODEL, gap }));
  }
  return {
    state: box.state,
    why: box.why,
    pretend: gateway !== GATEWAY || [box, gemini, deepgram].some((found) => found.pretend),
    box: up(box) ? createBox({ base: box.base }) : null,
    think: up(gemini) ? thinkers.get(gemini.base) : null,
    voice: up(deepgram) ? createVoice({ base: deepgram.base }) : null,
  };
}

// ---------------------------------------------------------------- plain words for what went wrong

function reason(error) {
  if (error instanceof PlainError) return error.message;
  if (error instanceof BoxError) {
    if (error.status === 401 || error.status === 403) return 'Box would not let me in.';
    if (error.status === 404) return "Box can't find that folder or file.";
    return 'Box stopped answering part way through.';
  }
  // Where it happened, for whoever has to mend it. Never the message: it could quote a document.
  console.error(error?.name, String(error?.stack).split('\n').filter((line) => /^\s+at /.test(line)).slice(0, 4).join('\n'));
  return 'Something went wrong part way through.';
}

// ---------------------------------------------------------------- looking

/**
 * Looks once. Gives { looked, news: [episode numbers] }, with `why` if it could not look and `busy`
 * if somebody else was already looking. `wait` is how long to wait for them, in milliseconds.
 */
export async function look({ paths, box, think, voice, emit = () => {}, engine, pretend = false, wait = 0 }) {
  const tools = { paths, box, think, voice, emit, engine, pretend };
  const result = await withLock(paths, async () => {
    const news = [];
    try {
      await clearLeftovers(paths);
      tools.engine ??= await realEngine();
      await lookOnce(tools, news);
      return { looked: true, news };
    } catch (error) {
      const why = reason(error);
      await addToDiary(paths, { did: 'slept badly', why });
      return { looked: false, news, why };
    }
  }, { wait });
  return result.busy ? { looked: false, news: [], busy: true } : result;
}

const isWord = (file) => file.type === 'file' && /\.docx?$/i.test(file.name) && !/^(~\$|\.)/.test(file.name);

/** Box's version id for a file (or etag when no file_version object is returned). */
const versionOf = (file) => (file?.file_version?.id ? String(file.file_version.id)
  : file?.version ? String(file.version)
    : file?.etag != null ? String(file.etag) : null);

/** True only when `file` is still the exact bytes and version we wrote last. */
function sameOurs(kept, file) {
  if (!kept || kept.sha1 !== file.sha1) return false;
  if (kept.etag && file.etag != null && String(kept.etag) !== String(file.etag)) return false;
  const nowVer = versionOf(file);
  if (kept.version && nowVer && kept.version !== nowVer) return false;
  return true;
}

/**
 * If we wrote this file and it is still the exact version we left, the copies it was made from. Otherwise null:
 * once somebody has worked on it or restored an older version, it is theirs.
 */
function ownerOf(record, file) {
  const kept = record.ours[file.id];
  if (kept) return sameOurs(kept, file) ? kept.family : null;
  // Sent, but we stopped before we could write down which file it became.
  if (!OUR_NAME.test(file.name)) return null;
  return record.sent.findLast((one) => !one.id && one.sha1 === file.sha1)?.family ?? null;
}

/** Did this file change contents OR Box version id since the last look? */
const fileChanged = (old, file) => !old || old.sha1 !== file.sha1
  || Boolean(versionOf(file) && old.version && old.version !== versionOf(file));

/** Is any file new, changed (bytes or version id) or gone since last time? */
function changed(before, files) {
  return files.length !== Object.keys(before).length || files.some((file) => fileChanged(before[file.id], file));
}

/**
 * The versions we have read that something else has been saved over: { ID: [{ sha1, name, date, gone }] }.
 * A file that leaves the folder takes its old versions with it.
 */
function pastOf(past, before, files) {
  return Object.fromEntries(files.flatMap((file) => {
    const id = String(file.id);
    const kept = (past[id] ?? []).filter((one) => one.sha1 !== file.sha1);
    const old = before[id];
    if (old?.sha1 && old.sha1 !== file.sha1) kept.push({ sha1: old.sha1, name: old.name, date: old.date, gone: isoDate(file.modified_at) ?? new Date().toISOString() });
    return kept.length ? [[id, kept.slice(-MOST_PAST)]] : [];
  }));
}

/**
 * And the versions Box itself still has, of the files that are new or different (including a file changed and changed back).
 * We may never have seen those, but Box can hand them over, so each has a `version`. A free account keeps none.
 */
async function pastInBox({ box }, past, before, files) {
  const all = { ...past };
  for (const file of files) {
    const id = String(file.id);
    if (!fileChanged(before[id], file) || !/\.docx$/i.test(file.name)) continue;
    const inBox = (await box.versions(id)).filter((one) => /^[0-9a-f]{40}$/i.test(one?.sha1)).reverse() // they come newest first
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    const kept = new Map((past[id] ?? []).map((one) => [one.sha1, one]));
    inBox.forEach(({ id: version, sha1: hash, name, created_at: date, trashed_at: thrownAway }, i) => {
      if (thrownAway || hash === file.sha1) return;
      const gone = isoDate(inBox[i + 1]?.created_at ?? file.modified_at) ?? new Date().toISOString();
      kept.set(hash, { sha1: hash, name: String(name ?? file.name), date: isoDate(date), gone, ...kept.get(hash), version: String(version) });
    });
    if (kept.size) all[id] = [...kept.values()].sort((a, b) => Date.parse(a.gone) - Date.parse(b.gone)).slice(-MOST_PAST);
  }
  return all;
}

/** How it was before this look: how many looks in a row found nothing, and which files are new or different now. */
async function wokenBy({ paths }, before, files) {
  if (!Object.keys(before).length) return null; // the first look of all
  const looks = (await readDiary(paths, 4000)).filter(({ did }) => did === 'looked');
  const quiet = looks.slice(looks.findLastIndex(({ note }) => note !== NOTHING_NEW) + 1);
  const isNews = (file) => fileChanged(before[file.id], file);
  return {
    quiet: quiet.length, since: quiet[0]?.at ?? null,
    changed: files.filter(isNews).map((file) => ({ id: String(file.id), isNew: !before[file.id] })),
  };
}

async function lookOnce(tools, news, { force = null } = {}) {
  const { paths, box, emit } = tools;
  const began = Date.now();
  const settings = await readSettings(paths);
  if (!box) throw new PlainError('Box is not connected.');
  if (!settings.folder) throw new PlainError('No folder has been chosen yet.');

  const record = await readRecord(paths);
  const listing = await box.list(settings.folder);
  const theirs = listing.filter((file) => isWord(file) && !ownerOf(record, file));
  const sameFolder = record.folder === settings.folder;
  const before = sameFolder ? record.files : {};
  let past = sameFolder ? pastOf(record.past, before, theirs) : {};
  emit({ type: 'listed', files: theirs.length });

  const looked = new Date().toISOString();
  const done = async (files, note, over) => {
    await writeRecord(paths, { ...record, folder: settings.folder, looked, files, past });
    await addToDiary(paths, { did: 'looked', files: theirs.length, note, took: Date.now() - began, ...(over && { over }) });
  };
  if (!force && !changed(before, theirs)) return done(before, NOTHING_NEW);

  const read = await readCopies(tools, theirs);
  past = await pastInBox(tools, past, before, theirs);
  const ghosts = await readGhosts(tools, past, read);
  const families = await makeShows(tools, { ...read, ghosts, settings, news, force, woke: await wokenBy(tools, before, theirs) });
  let note = news.length ? 'There is news.' : 'Nothing that changes a verdict.';
  if (!families) note = 'No two of these are copies of each other.';
  // How many of them something else has been saved over since the last look.
  const justNow = theirs.filter(({ id }) => before[id]?.sha1).map(({ id }) => ghostOf(id, before[id].sha1));
  return done(read.files, note, ghosts.filter(({ id }) => justNow.includes(id)).length);
}

/** The bytes of one file in the folder, from the copy kept here or else from Box. */
async function bytesOf({ paths, box }, file) {
  if (file.sha1) {
    const kept = await readFile(copyFile(paths, String(file.id), file.sha1)).catch(() => null);
    if (kept && sha1(kept) === file.sha1) return kept;
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    const bytes = await box.read(file.id).catch((error) => {
      if (error.status === 'half') return null;
      throw error;
    });
    // Box says what the whole file adds up to, so half a file is never taken for a file.
    if (bytes && (!file.sha1 || sha1(bytes) === file.sha1)) {
      await writeSafely(copyFile(paths, String(file.id), sha1(bytes)), bytes);
      return bytes;
    }
  }
  throw new BoxError('half');
}

/** Why one file can't be read, in words, or the error again if the whole look should stop. */
function whyRefused(error) {
  if (error.status === 'too big') return "It's bigger than 15 MB.";
  if (error.status === 403 || error.status === 404) return 'Box would not hand it over.';
  throw error;
}

async function wordIn(engine, bytes) {
  try {
    return { word: await engine.readWord(bytes) };
  } catch (error) {
    // The engine's own errors are already plain. Anything else is a fault in the file.
    return { why: error?.constructor === Error ? error.message : "It's damaged." };
  }
}

const isoDate = (value) => (Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : undefined);

async function readCopies(tools, theirs) {
  const copies = [];
  const refused = [];
  const files = {};
  const hashes = {};
  const versions = {};
  const newestFirst = theirs.toSorted((a, b) => (Date.parse(b.content_modified_at) || 0) - (Date.parse(a.content_modified_at) || 0));
  let docs = 0;

  for (const file of newestFirst) {
    const id = String(file.id);
    const name = String(file.name);
    const date = isoDate(file.content_modified_at);
    const version = versionOf(file);
    files[id] = { name, sha1: file.sha1, version, size: file.size, modified: file.modified_at, date };
    let why = null;
    if (/\.doc$/i.test(name)) why = "It's an old .doc file.";
    else if (file.size > MOST_BYTES) why = "It's bigger than 15 MB.";
    else if (++docs > MOST_DOCS) why = `There are more than ${MOST_DOCS} Word files, and this is one of the oldest.`;
    else {
      let bytes;
      try {
        bytes = await bytesOf(tools, file);
      } catch (error) {
        why = whyRefused(error);
      }
      if (bytes) {
        const read = await wordIn(tools.engine, bytes);
        why = read.why ?? null;
        if (read.word) {
          copies.push({ id, name, date, ...read.word });
          hashes[id] = sha1(bytes);
          if (version) versions[id] = version;
        }
      }
    }
    if (why) refused.push({ name, why });
    tools.emit({ type: 'read', name, ...(why && { why }) });
  }
  return { copies, refused, files, hashes, versions };
}

/**
 * Word gives every sitting a hidden number, and a file keeps the numbers of all it has been through. So if the
 * old version has a number that what's there now has not, somebody saved another copy over it. With no numbers in one
 * of them there is no telling, and then we say nothing.
 */
const savedOver = (old, now) => old.marks.length > 0 && now.marks.length > 0 && !old.marks.every((mark) => now.marks.includes(mark));

/** The bytes of an older version: from this disk or else from Box, if Box still has it. */
async function oldBytes({ paths, box }, id, { sha1: hash, version }, mayFetch) {
  const place = copyFile(paths, id, hash);
  const kept = await readFile(place).catch(() => null);
  if (kept) return kept;
  if (!version || !mayFetch()) return null;
  try {
    const bytes = await box.read(id, MOST_BYTES, version);
    if (sha1(bytes) !== hash) throw new BoxError('half');
    await writeSafely(place, bytes);
    return bytes;
  } catch (error) {
    whyRefused(error);
    return null;
  }
}

/** The versions that somebody saved over. The newest first, as many as there is room for. */
async function readGhosts(tools, past, { copies, hashes }) {
  let fetched = 0;
  const mayFetch = () => ++fetched <= MOST_FETCHED;
  const old = copies.flatMap((now) => (past[now.id] ?? []).map((version) => ({ now, ...version })))
    .sort((a, b) => Date.parse(b.gone) - Date.parse(a.gone));
  const ghosts = [];
  for (const { now, name, date, gone, ...version } of old) {
    if (copies.length + ghosts.length >= MOST_DOCS) break;
    const { sha1: hash } = version;
    const bytes = await oldBytes(tools, now.id, version, mayFetch);
    const { word } = bytes ? await wordIn(tools.engine, bytes) : {};
    if (!word || !savedOver(word, now)) continue;
    const id = ghostOf(now.id, hash);
    ghosts.push({ id, name, date, gone, ...word });
    hashes[id] = hash;
  }
  return ghosts;
}

// ---------------------------------------------------------------- families and shows

/** The families in the folder. A version that was saved over only joins in if it has something no other copy has. */
function familiesOf(engine, copies, ghosts, options) {
  const everyone = engine.familiesOf([...copies, ...ghosts], options);
  if (!ghosts.length) return everyone;
  const wanted = new Set(everyone.families.flatMap(({ lost }) => lost.map(({ from }) => from)));
  return engine.familiesOf([...copies, ...ghosts.filter(({ id }) => wanted.has(id))], options);
}

const overlaps = (a, b) => a.copies.some(({ id }) => b.copies.some((other) => other.id === id));

/** The last show about each family, newest first. */
export async function latestShows(paths) {
  const shows = [];
  for (const number of (await episodeNumbers(paths)).reverse()) {
    const show = await readEpisode(paths, number);
    if (show && !shows.some((later) => overlaps(later.family, show.family))) shows.push(show);
  }
  return shows;
}

/** The number of a later show about any of these copies, or null. A show that has one is only for watching. */
export function newerThan(latest, { number, family }) {
  const last = latest.find((one) => overlaps(one.family, family));
  return last?.number > number ? last.number : null;
}

/**
 * What you overruled stays overruled, until that file changes or somebody's new or changed copy
 * grows out of it. The engine takes one overruled copy at a time, so each is asked for in turn.
 */
function familiesWith(engine, { copies, ghosts, hashes }, shows) {
  const result = familiesOf(engine, copies, ghosts);
  for (const show of shows) {
    const id = show.overruled;
    if (!id || hashes[id] !== show.files?.[id]) continue;
    const family = familiesOf(engine, copies, ghosts, { final: id }).families.find((one) => one.final === id);
    const outgrown = family?.tree.some((branch) => (
      branch.from === id && hashes[branch.id] !== show.files[branch.id]
      && family.copies.find((copy) => copy.id === branch.id)?.twinOf !== id
    ));
    if (family && !outgrown) {
      result.families = result.families.map((one) => (one.copies.some((copy) => copy.id === id) ? family : one));
    }
  }
  return result;
}

/** Is there more to tell than the last show about this family did? Either may be { family, texts }. */
function isNews(before, now, answers) {
  if (!before) return true;
  const verdict = ({ family, texts }) => JSON.stringify([
    texts[family.final], family.lost.map(({ key }) => key).filter((key) => answers[key] !== 'out').sort(),
  ]);
  // Somebody saved a copy that looks newer than the final and isn't it: that's what people pick by mistake.
  const newest = ({ family, texts }) => texts[family.newest].join('\n');
  const trap = newest(now) !== now.texts[now.family.final].join('\n');
  return verdict(before) !== verdict(now) || (trap && newest(before) !== newest(now));
}

const textsOf = (ids, copies) => Object.fromEntries(
  copies.filter(({ id }) => ids.includes(id)).map(({ id, paragraphs }) => [id, paragraphs.map(({ text }) => text)]),
);

const named = (ids, copies) => ids.map((id) => {
  const copy = copies.find((one) => one.id === id);
  return { id, name: copy.name, by: copy.by ?? null };
});

/** Everything one show is made from, plus every non-ours Word file seen in the folder when it was made. */
function material(family, strangers, copies, hashes, versions = {}, folderFiles = null) {
  const ids = [...family.copies.map(({ id }) => id), ...strangers.map(({ id }) => id)];
  const living = ids.filter((id) => !id.includes('@') && versions[id]);
  return {
    family, strangers, texts: textsOf(ids, copies),
    files: Object.fromEntries(ids.map((id) => [id, hashes[id]])),
    ...(living.length && { versions: Object.fromEntries(living.map((id) => [id, versions[id]])) }),
    ...(folderFiles && { folderFiles }),
  };
}

/** Makes a show for each family with news, and says how many families there are. */
async function makeShows(tools, { copies, ghosts, refused, files, hashes, versions, settings, news, force, woke }) {
  const shows = await latestShows(tools.paths);
  const answers = await readAnswers(tools.paths);
  const result = familiesWith(tools.engine, { copies, ghosts, hashes }, shows);
  const families = result.families.filter((family) => family.copies.length > 1);
  const strangers = named(result.strangers, copies);
  const folderFiles = Object.fromEntries(Object.entries(files ?? {}).map(([id, one]) => [id, { sha1: one.sha1, version: one.version ?? null }]));

  for (const family of families) {
    const show = material(family, strangers, [...copies, ...ghosts], hashes, versions, folderFiles);
    const before = shows.find((one) => overlaps(one.family, family));
    const forced = force && family.copies.some(({ id }) => force.includes(id));
    if (!forced && !isNews(before, show, answers)) continue;
    const overruled = before?.overruled === family.final ? family.final : undefined;
    news.push(await makeShow(tools, { ...show, refused, settings, folder: settings.name, overruled, woke }));
  }
  return families.length;
}

function whatWasMissing({ think, voice }, { picked, silent, lines, why }) {
  const missing = [];
  if (!think) missing.push('No line picker is connected, so a simple rule picked the lines.');
  else if (!picked) missing.push('The line picker did not answer, so a simple rule picked the lines.');
  if (!voice) missing.push('No voice service is connected, so the show has no voices.');
  else if (silent && silent === lines) missing.push('The voice service did not answer, so the show has no voices.');
  else if (silent) missing.push(`${silent} of ${lines} lines have no voice. ${why}.`);
  return missing;
}

/** Picks the lines, writes the running order, makes the voices and saves it all as one episode. */
async function makeShow(tools, { family, strangers, texts, files, versions, folderFiles, refused, settings, folder, overruled, rehearsed, woke = null }) {
  const { paths, think, voice, engine, emit, box } = tools;
  const callsBefore = think?.calls ?? 0;
  const { lines, same, picked } = await cast({ family, strangers, texts, engine, think });
  for (const lost of family.lost) {
    if (Object.hasOwn(same, lost.key)) lost.same = same[lost.key];
  }
  const cues = engine.writeShow({ family, strangers, texts, lines, zone: settings.zone, woke, place: 'Box' });

  const dir = await newEpisodeDir(paths);
  const spoken = cues.filter(isSpoken).length;
  const { voices, missing: silent, why } = voice
    ? await makeVoices({ cues, speak: voice, cache: paths.spoken, dir })
    : { voices: {}, missing: spoken };

  const pretend = rehearsed || tools.pretend || box?.pretend || think?.pretend || voice?.pretend;
  const number = await keepEpisode(paths, dir, {
    kind: pretend ? 'rehearsal' : 'real',
    made: new Date().toISOString(),
    folder,
    zone: settings.zone,
    model: picked ? think.model ?? null : null,
    asked: (think?.calls ?? 0) - callsBefore,
    family, strangers, refused, texts, files, ...(versions && { versions }), ...(folderFiles && { folderFiles }), overruled, woke, cues, voices,
  });
  const missing = whatWasMissing(tools, { picked, silent, lines: spoken, why });
  await addToDiary(paths, { did: 'made', number, ...(missing.length && { missing }) });
  emit({ type: 'made', number, missing });
  return number;
}

// ---------------------------------------------------------------- what you can ask for

/** Runs one of the desk's buttons while nothing else is running. Its errors are plain ones. */
async function pressed(paths, wait, work) {
  const result = await withLock(paths, async () => {
    try {
      await clearLeftovers(paths);
      return { value: await work() };
    } catch (error) {
      const why = reason(error);
      if (!(error instanceof PlainError)) await addToDiary(paths, { did: 'slept badly', why });
      throw new PlainError(why);
    }
  }, { wait });
  if (result.busy) throw new PlainError('I am still looking in the folder. Try again in a minute.');
  return result.value;
}

async function showNumbered(paths, number) {
  const show = await readEpisode(paths, number);
  if (!show) throw new PlainError('There is no show with that number.');
  return show;
}

/** "No, it's this one": a new episode with the copy you point at as the final. Gives { number }. */
export async function overrule({ paths, think, voice, episode, id, engine, emit = () => {}, pretend = false, wait = WAIT }) {
  return pressed(paths, wait, async () => {
    const tools = { paths, think, voice, emit, pretend, engine: engine ?? await realEngine() };
    const old = await showNumbered(paths, episode);
    if (newerThan(await latestShows(paths), old)) throw new PlainError("There's a newer show about these copies. Tell me there.");
    const pointedAt = old.family.copies.find((copy) => copy.id === id);
    if (!pointedAt) throw new PlainError('That copy is not in this show.');
    if (pointedAt.gone) throw new PlainError('Somebody saved over that one, so it can only give its paragraphs back.');

    // The copies as they were for that show, from the ones kept here.
    const { files } = await readRecord(paths);
    const copies = [];
    for (const [file, hash] of Object.entries(old.files)) {
      const bytes = await readFile(copyFile(paths, file, hash)).catch(() => null);
      const was = [...old.family.copies, ...old.strangers].find((one) => one.id === file);
      const read = bytes && await wordIn(tools.engine, bytes);
      if (!read?.word) throw new PlainError('The copies from that show are no longer here.');
      copies.push({ id: file, name: was.name, date: files[file]?.date, ...(was.gone && { gone: was.gone }), ...read.word });
    }
    const result = familiesOf(tools.engine, copies.filter(({ gone }) => !gone), copies.filter(({ gone }) => gone), { final: id });
    const family = result.families.find((one) => one.final === id);
    if (!family) throw new PlainError("That one can't be made the final.");

    const number = await makeShow(tools, {
      ...material(family, named(result.strangers, copies), copies, old.files, old.versions, old.folderFiles),
      refused: old.refused, settings: await readSettings(paths), folder: old.folder, overruled: id,
      rehearsed: old.kind === 'rehearsal',
    });
    return { number };
  });
}

/**
 * What this file was made from, if we know that we made it and it's still the exact version we wrote last.
 * Only then may it get a new version from us: a copy somebody made of our file, or an older version they restored, is theirs.
 */
function madeFrom(record, listing, file) {
  const { id, name, sha1: hash } = file;
  const kept = record.ours[id];
  if (kept) return sameOurs(kept, file) ? kept.family : null;
  const sent = record.sent.filter((one) => one.sha1 === hash);
  if (!sent.length) return null;
  // Sent, but we stopped before we heard which file it became. If two files could be the one, we leave them both alone.
  const likely = listing.filter((one) => one.sha1 === hash && OUR_NAME.test(one.name));
  return OUR_NAME.test(name) && likely.length === 1 && sent.every((one) => !one.id) ? sent.at(-1).family : null;
}

const sameFamily = (a, b) => !!a && a.some((id) => b.includes(id));

/** What we made for this family before, where it is still the exact version we wrote last. */
const madeBefore = (record, listing, family) => listing.filter((entry) => entry.type === 'file' && sameFamily(madeFrom(record, listing, entry), family));

/** A new version of the file we made for this family before. Null if there isn't one that we may write over. */
async function newVersion(box, record, listing, bytes, family) {
  for (const entry of madeBefore(record, listing, family)) {
    // Ask again right before writing, so a change or restored version made a moment ago is seen.
    const now = await box.info(entry.id).catch((error) => {
      if (error.status === 404) return null;
      throw error;
    });
    if (!now || !sameFamily(madeFrom(record, listing, now), family)) continue;
    try {
      const file = await box.replace(now.id, now.name, bytes, now.etag);
      return { id: file.id, name: now.name, etag: file.etag ?? null, version: versionOf(file) };
    } catch (error) {
      if (error.status !== 409 && error.status !== 412) throw error; // changed under our feet: leave it
    }
  }
  return null;
}

/** Our file under the first name nobody else has. */
async function newFile(box, folder, listing, bytes) {
  const taken = new Set(listing.map((entry) => String(entry.name).toLowerCase()));
  for (let k = 1; k <= 30; k++) {
    if (taken.has(ourName(k).toLowerCase())) continue;
    try {
      const file = await box.create(folder, ourName(k), bytes);
      return { id: file.id, name: ourName(k), etag: file.etag ?? null, version: versionOf(file) };
    } catch (error) {
      if (error.status !== 409) throw error;
    }
  }
  throw new PlainError('There are already too many files called THE ACTUAL FINAL.');
}

async function deliver({ paths, box }, { folder, listing, bytes, family }) {
  const record = await readRecord(paths);
  // Written down before the upload: if we stop half way, we still know the file is ours.
  const sent = { sha1: sha1(bytes), family };
  record.sent = [...record.sent.slice(-50), sent];
  await writeRecord(paths, record);
  const file = await newVersion(box, record, listing, bytes, family) ?? await newFile(box, folder, listing, bytes);
  sent.id = file.id;
  record.ours[file.id] = { sha1: sent.sha1, etag: file.etag, version: file.version, family };
  await writeRecord(paths, record);
  return file.name;
}

function checkKeys(lost, picks, out) {
  const known = new Set(lost.map(({ key }) => key));
  const good = (keys) => Array.isArray(keys) && keys.every((key) => known.has(key));
  if (!good(picks) || !good(out) || picks.some((key) => out.includes(key))) {
    throw new PlainError('Those paragraphs are not in that show.');
  }
}

/**
 * Checks every Word file in the folder against what the show was made from.
 * If any file was added, removed, or changed in checksum or version id, returns a plain reason; otherwise null.
 */
function staleFolder(record, show, listing) {
  const theirs = listing.filter((file) => isWord(file) && !ownerOf(record, file));
  const byId = new Map(theirs.map((file) => [String(file.id), file]));
  const living = [...show.family.copies.filter(({ gone }) => !gone), ...(show.strangers ?? [])];
  for (const copy of living) {
    const now = byId.get(copy.id);
    if (!now) return `${copy.name} has gone from the folder since that show.`;
    if (now.sha1 && show.files[copy.id] && now.sha1 !== show.files[copy.id]) {
      return `Somebody has worked on ${copy.name} since that show.`;
    }
    const ver = versionOf(now);
    if (show.versions?.[copy.id] && ver && ver !== show.versions[copy.id]) {
      return `Somebody has worked on ${copy.name} since that show.`;
    }
  }
  const refused = new Set((show.refused ?? []).map(({ name }) => name));
  const seen = show.folderFiles ?? {};
  const added = theirs.find((file) => {
    const id = String(file.id);
    if (show.files[id] || refused.has(file.name)) return false;
    if (seen[id]) {
      const ver = versionOf(file);
      return (file.sha1 && seen[id].sha1 && file.sha1 !== seen[id].sha1)
        || Boolean(seen[id].version && ver && ver !== seen[id].version);
    }
    return true;
  });
  if (added) return `${added.name} turned up in the folder since that show.`;
  return null;
}

/** The final's bytes from Box or local cache, verified against the show's exact checksum. */
async function finalNow(tools, { family, files }, listing) {
  const { name } = family.copies.find(({ id }) => id === family.final);
  const file = listing.find(({ id }) => String(id) === family.final);
  if (!file) throw new PlainError(`${name} has gone from the folder since that show. Let me look again first.`);
  const bytes = await bytesOf(tools, file);
  if (sha1(bytes) !== files[family.final]) throw new PlainError(`Somebody has worked on ${name} since that show. Let me look again first.`);
  return bytes;
}

/**
 * picks are the keys to put back and `out` the keys to leave out. Your answers are remembered, and
 * the picks go into our own file in Box as tracked changes. Gives { name }, or { name: null } if there was nothing to
 * put back. `left` is then the file from last time, if there is one: we can't delete anything.
 */
export async function putBack({ paths, box, think = null, voice = null, episode, picks = [], out = [], engine, pretend = false, wait = WAIT }) {
  return pressed(paths, wait, async () => {
    const show = await showNumbered(paths, episode);
    const { family } = show;
    checkKeys(family.lost, picks, out);
    if (newerThan(await latestShows(paths), show)) throw new PlainError("There's a newer show about these copies. Answer that one.");
    const chosen = family.lost.filter(({ key }) => picks.includes(key));
    const ids = family.copies.map(({ id }) => id);
    const { folder } = await readSettings(paths);
    let name = null, left;

    if (chosen.length) {
      if (!box) throw new PlainError('Box is not connected.');
      const tools = { paths, box, think, voice, emit: () => {}, pretend, engine: engine ?? await realEngine() };
      const listing = folder ? await box.list(folder) : [];
      if (!listing.some((file) => ids.includes(String(file.id)))) {
        throw new PlainError("That show is about a folder that isn't being watched now.");
      }
      const record = await readRecord(paths);
      const stale = staleFolder(record, show, listing);
      if (stale) {
        const news = [];
        await lookOnce(tools, news, { force: ids }).catch(() => {});
        throw new PlainError(news.length ? `${stale} I've made show ${news.at(-1)} instead.` : `${stale} Let me look again first.`);
      }
      const bytes = Buffer.from(await tools.engine.rescue(await finalNow(tools, show, listing), chosen));
      name = await deliver(tools, { folder, listing, bytes, family: ids });
    } else if (box && folder) {
      left = madeBefore(await readRecord(paths), await box.list(folder).catch(() => []), ids)[0]?.name;
    }

    const answers = await readAnswers(paths);
    for (const key of picks) answers[key] = 'in';
    for (const key of out) answers[key] = 'out';
    await writeJson(paths.answers, answers);
    await addToDiary(paths, { did: 'put back', number: episode, count: chosen.length });
    return { name, ...(left && { left }) };
  });
}

// ---------------------------------------------------------------- one look from a command line

async function main() {
  const paths = diskPaths();
  const result = await look({ paths, ...await connect() });
  if (result.busy) console.log('A look is already running.');
  else if (!result.looked) {
    console.log(`Slept badly. ${result.why}`);
    process.exitCode = 1;
  } else console.log(result.news.length ? `New episode: ${result.news.join(', ')}.` : 'Looked. No new episode.');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
