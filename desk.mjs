// Your private desk: your own folder's shows, and the buttons. Fly.io keeps this address to you.
// The checks here stop other websites open in your browser from pressing those buttons.
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { connect as connectNow, latestShows, look, newerThan, overrule, putBack } from './lib/agent.mjs';
import {
  briefly, episodeDir, episodeNumbers, paths as diskPaths, PlainError, readAnswers, readDiary, readEpisode,
  readSettings, writeJson,
} from './lib/store.mjs';
import { fileList, HttpError, makeServer, readBody, sendFile, sendJson, TYPES } from './server.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const BOX_ID = /^\d{1,20}$/;
const EPISODE = /^\/api\/episodes\/([1-9]\d{0,6})\/(episode\.json|voices\/\d{2,3}\.mp3|put-back|overrule)$/;
const WAIT = 90_000;

/** Looks up the connectors at most every half minute. */
function remembering(connect, fresh = 30_000) {
  let kit = null;
  let looked = 0;
  return () => {
    if (Date.now() - looked > fresh) {
      looked = Date.now();
      kit = connect();
      kit.catch(() => { looked = 0; });
    }
    return kit;
  };
}

const must = (ok) => {
  if (!ok) throw new HttpError(400, 'That request was not understood.');
};

const keys = (value) => Array.isArray(value) && value.length <= 500 && value.every((key) => typeof key === 'string');

/** One line about each episode, newest first. */
async function episodeList(paths) {
  const answers = await readAnswers(paths);
  const latest = await latestShows(paths);
  const list = [];
  for (const number of (await episodeNumbers(paths)).reverse()) {
    const show = await readEpisode(paths, number);
    if (!show) continue;
    const { copies, final, lost } = show.family;
    list.push({
      number,
      made: show.made,
      family: copies.filter(({ gone }) => !gone).length,
      final: copies.find(({ id }) => id === final)?.name ?? null,
      lost: lost.length,
      answered: lost.filter(({ key }) => answers[key]).length,
      newer: newerThan(latest, show),
    });
  }
  return list;
}

/** An episode, with what you have already decided about its lost paragraphs, and the number of a newer one if there is one. */
async function episodeWithAnswers(paths, show) {
  const answers = await readAnswers(paths);
  const mine = show.family.lost.filter(({ key }) => answers[key]).map(({ key }) => [key, answers[key]]);
  return { ...show, answers: Object.fromEntries(mine), newer: newerThan(await latestShows(paths), show) };
}

/** files come from fileList, connect() is the agent's, and engine is only passed by tests. */
export function createDeskServer({ files, paths, connect, engine, wait = WAIT }) {
  const kit = remembering(connect);

  /** A refusal written for a person is shown to them. */
  const plainly = (work) => work.catch((error) => {
    throw error instanceof PlainError ? new HttpError(409, error.message) : error;
  });

  async function state() {
    const { state: box } = await kit();
    const { name } = await readSettings(paths);
    return { box, folder: name || null, episodes: await episodeList(paths), diary: briefly(await readDiary(paths, 2000)).slice(-20) };
  }

  async function folders(url) {
    const within = new URL(url, 'http://desk').searchParams.get('in') || '0';
    must(BOX_ID.test(within));
    const { box } = await kit();
    if (!box) throw new HttpError(409, 'Box is not connected.');
    const entries = await box.list(within).catch(() => {
      throw new HttpError(502, 'Box did not answer. Try again in a minute.');
    });
    return { folders: entries.filter(({ type }) => type === 'folder').map(({ id, name }) => ({ id, name })) };
  }

  async function chooseFolder({ id, name }) {
    must(typeof id === 'string' && BOX_ID.test(id) && id !== '0');
    must(typeof name === 'string' && name.trim() && name.length <= 200);
    const { zone } = await readSettings(paths);
    await writeJson(paths.settings, { folder: id, name: name.trim(), zone });
    return { folder: name.trim() };
  }

  /** news is every episode that appeared while you waited, whoever was looking. */
  async function lookNow() {
    const before = await episodeNumbers(paths);
    const result = await look({ paths, engine, wait, ...await kit() });
    const news = (await episodeNumbers(paths)).filter((number) => !before.includes(number));
    if (result.busy) throw new HttpError(409, 'I am still looking in the folder. Try again in a minute.');
    if (!result.looked && !news.length) throw new HttpError(502, result.why);
    return { news };
  }

  async function episode(req, res, number, what) {
    const show = await readEpisode(paths, number);
    if (!show) throw new HttpError(404, 'There is no show with that number.');

    if (req.method === 'POST') {
      must(what === 'put-back' || what === 'overrule');
      const body = await readBody(req, 32_768);
      const tools = { paths, engine, wait, episode: number, ...await kit() };
      if (what === 'put-back') {
        const { in: picks = [], out = [] } = body;
        must(keys(picks) && keys(out));
        return sendJson(res, 200, await plainly(putBack({ ...tools, picks, out })));
      }
      must(typeof body.id === 'string');
      return sendJson(res, 200, await plainly(overrule({ ...tools, id: body.id })));
    }
    if (what === 'episode.json') return sendJson(res, 200, await episodeWithAnswers(paths, show));
    if (!what.startsWith('voices/')) throw new HttpError(405, 'Not like that.');
    return sendFile(req, res, { file: join(episodeDir(paths, number), what), type: TYPES['.mp3'] });
  }

  const posts = { '/api/folder': chooseFolder, '/api/look': lookNow };

  return makeServer(async (req, res, path) => {
    const reading = req.method === 'GET' || req.method === 'HEAD';
    if (!reading && req.method !== 'POST') throw new HttpError(405, 'Not like that.');
    // Every current browser says where a request comes from. Only this page may press buttons.
    const site = req.headers['sec-fetch-site'];
    if (!reading && site && site !== 'same-origin' && site !== 'none') throw new HttpError(403, 'Not from there.');

    const show = EPISODE.exec(path);
    if (show) return episode(req, res, Number(show[1]), show[2]);
    if (!reading) {
      if (!Object.hasOwn(posts, path)) throw new HttpError(404, 'Not found.');
      return sendJson(res, 200, await posts[path](await readBody(req, 4096)));
    }
    if (path === '/api/desk') return sendJson(res, 200, await state());
    if (path === '/api/folders') return sendJson(res, 200, await folders(req.url));
    const entry = files.get(path);
    if (!entry) throw new HttpError(404, 'Not found.');
    return sendFile(req, res, entry);
  });
}

async function main() {
  // The desk borrows the public page's stage, and puts its own page in front.
  const files = new Map([...await fileList(join(HERE, 'web')), ...await fileList(join(HERE, 'desk'))]);
  const server = createDeskServer({ files, paths: diskPaths(), connect: () => connectNow() });
  const port = Number(process.env.DESK_PORT) || 8081;
  server.listen(port, () => console.log(`Your desk is on port ${port}.`));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
