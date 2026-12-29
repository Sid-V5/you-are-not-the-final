// The Box folder: list it, read a file, and write one file. base is the Box connector's address,
// so ordinary calls go to 2.0/... and uploads to upload/files/..., as the gateway has them.
import { createHash } from 'node:crypto';

export const WORD_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const MOST_BYTES = 15 * 1024 * 1024;

const FIELDS = 'name,size,sha1,etag,file_version,modified_at,content_modified_at';
const MOST_ENTRIES = 5000;

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const id = (value) => encodeURIComponent(String(value));

export class BoxError extends Error {
  /** status is Box's, 0 for no reply, or 'too big' | 'half' */
  constructor(status, body) {
    super(`Box did not do that (${status || 'no reply'})`);
    this.status = status;
    this.body = body;
  }
}

/** All of a reply's body, but no more than `most` bytes of it. */
async function bytesOf(reply, most) {
  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of reply.body ?? []) {
      size += chunk.length;
      if (size > most) throw new BoxError('too big');
      chunks.push(chunk);
    }
  } catch (error) {
    throw error instanceof BoxError ? error : new BoxError('half');
  }
  return Buffer.concat(chunks);
}

/** A web address to follow a redirect to, or null. */
function address(location, from) {
  try {
    const to = new URL(location ?? '', from);
    return location && /^https?:$/.test(to.protocol) ? to : null;
  } catch {
    return null;
  }
}

/** box.pretend is true once a reply has come from the stand-in in tools/pretend. */
export function createBox({ base, headers = {}, tries = 4, timeout = 30000, backoff = 1000 }) {
  const root = base.replace(/\/+$/, '');

  /** One request, tried again while Box is busy. A redirect is handed back, not followed. */
  async function call(path, { method = 'GET', form, more } = {}) {
    for (let attempt = 0; ; attempt++) {
      const reply = await fetch(`${root}/${path}`, {
        method, body: form, redirect: 'manual', headers: { ...headers, ...more },
        signal: AbortSignal.timeout(timeout),
      }).catch(() => null);
      api.pretend ||= !!reply?.headers.has('x-pretend');
      // 202 with no file yet means Box is still preparing the download.
      const later = reply?.status === 202;
      if (reply && !later && (reply.ok || (reply.status >= 300 && reply.status < 400))) return reply;
      const passing = later || reply?.status === 429 || (method === 'GET' && (!reply || reply.status >= 500));
      if (!passing || attempt + 1 >= tries) {
        throw new BoxError(reply?.status ?? 0, await reply?.json().catch(() => null));
      }
      const asked = Number.parseFloat(reply?.headers.get('retry-after'));
      await sleep(Number.isFinite(asked) ? Math.min(asked, 20) * 1000 : backoff * 2 ** attempt);
    }
  }

  const json = async (reply) => reply.json().catch(() => { throw new BoxError('half'); });

  /** Everything in a folder: [{ id, type, name, size, sha1, etag, modified_at, content_modified_at }]. */
  async function list(folder) {
    const all = [];
    for (;;) {
      const page = await json(await call(`2.0/folders/${id(folder)}/items?fields=${FIELDS}&limit=1000&offset=${all.length}`));
      if (!Array.isArray(page.entries)) throw new BoxError('half');
      all.push(...page.entries);
      const done = !page.entries.length || all.length >= (page.total_count ?? all.length);
      if (done || all.length >= MOST_ENTRIES) return all;
    }
  }

  /** What Box says about one file right now. */
  const info = async (file) => json(await call(`2.0/files/${id(file)}?fields=${FIELDS}`));

  /**
   * Box sends a download from another address. That one is asked plainly: no headers of ours,
   * so nothing that was meant for the gateway goes anywhere else.
   */
  async function elsewhere(reply, from) {
    for (let hop = 0; reply.status >= 300 && reply.status < 400; hop++) {
      const to = address(reply.headers.get('location'), from);
      if (hop === 3 || !to) throw new BoxError(reply.status);
      from = to;
      reply = await fetch(to, { redirect: 'manual', signal: AbortSignal.timeout(timeout) }).catch(() => null);
      if (!reply) throw new BoxError(0);
    }
    if (!reply.ok) throw new BoxError(reply.status);
    return reply;
  }

  /**
   * What Box still has of a file from before somebody saved over it: [{ id, sha1, name, created_at, trashed_at }].
   * Only paid accounts keep older versions. With any other, or if we aren't let near them, there are none.
   */
  async function versions(file) {
    const reply = await call(`2.0/files/${id(file)}/versions?fields=sha1,name,created_at,trashed_at&limit=100`).catch((error) => {
      if ([400, 403, 404, 405].includes(error.status)) return null;
      throw error;
    });
    const { entries } = reply ? await json(reply) : {};
    return Array.isArray(entries) ? entries : [];
  }

  /** The bytes of one file, or of an older version of it. */
  async function read(file, most = MOST_BYTES, version) {
    const path = `2.0/files/${id(file)}/content${version ? `?version=${id(version)}` : ''}`;
    const reply = await elsewhere(await call(path), `${root}/${path}`);
    return bytesOf(reply, most);
  }

  // Box wants the description of the file before the file itself.
  async function upload(path, attributes, bytes, more) {
    const form = new FormData();
    form.append('attributes', JSON.stringify(attributes));
    form.append('file', new Blob([bytes], { type: WORD_TYPE }), attributes.name);
    const reply = await json(await call(path, { method: 'POST', form, more }));
    const file = reply.entries?.[0];
    // Box says what it has now. Missing or mismatched sha1 means the upload cannot be trusted.
    if (!file?.id || !file.sha1 || file.sha1 !== createHash('sha1').update(bytes).digest('hex')) throw new BoxError('half');
    return file;
  }

  /** A new file. Fails with status 409 if something there already has the name. */
  const create = (folder, name, bytes) => upload('upload/files/content', { name, parent: { id: String(folder) } }, bytes);

  /** A new version of a file, refused with 412 if it has changed since `etag` was read. */
  const replace = (file, name, bytes, etag) => upload(
    `upload/files/${id(file)}/content`, { name }, bytes, etag ? { 'if-match': String(etag) } : {},
  );

  const api = { list, info, versions, read, create, replace, pretend: false };
  return api;
}
