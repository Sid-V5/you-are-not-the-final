// A pretend Box, kept in memory: folders, listings, downloads by way of a redirect, uploads,
// versions and sha1, answering the same calls as the real one.
import { createHash, randomBytes } from 'node:crypto';

const sha1 = (bytes) => createHash('sha1').update(bytes).digest('hex');
const json = (status, value) => ({ status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) });
const no = (status, code, more) => json(status, { type: 'error', status, code, ...more });

/** `keeps`: does this account keep older versions? The paid ones do. */
export function createPretendBox({ keeps = false } = {}) {
  const folders = new Map([['0', { id: '0', name: 'All Files', parent: null }]]);
  const files = new Map();
  const downloads = new Map(); // ticket → the bytes
  let next = 1000;

  const childrenOf = (folder) => [
    ...[...folders.values()].filter((one) => one.parent === folder),
    ...[...files.values()].filter((one) => one.parent === folder),
  ];

  const view = (entry) => (entry.bytes === undefined
    ? { type: 'folder', id: entry.id, name: entry.name }
    : {
      type: 'file', id: entry.id, name: entry.name, size: entry.bytes.length, sha1: entry.sha1,
      etag: String(entry.versions.length - 1),
      file_version: { type: 'file_version', id: entry.versions.at(-1).id },
      modified_at: entry.modified_at, content_modified_at: entry.content_modified_at,
    });

  const named = (folder, name) => childrenOf(folder).find((one) => one.name.toLowerCase() === name.toLowerCase());

  function save(file, bytes, modified) {
    file.bytes = Buffer.from(bytes);
    file.sha1 = sha1(file.bytes);
    file.modified_at = new Date().toISOString();
    file.content_modified_at = modified ?? file.modified_at;
    file.versions.push({ id: String(next++), sha1: file.sha1, name: file.name, bytes: file.bytes, created_at: file.modified_at, trashed_at: null });
    return file;
  }

  function addFolder(name, parent = '0') {
    const id = String(next++);
    folders.set(id, { id, name, parent });
    return id;
  }

  /** A person saving a file: a new one, or a new version of the one with that name. */
  function put(folder, name, bytes, modified) {
    let file = named(folder, name);
    if (!file) {
      file = { id: String(next++), name, parent: folder, versions: [] };
      files.set(file.id, file);
    }
    return save(file, bytes, modified).id;
  }

  async function upload(request, id) {
    const form = await new Response(request.body, { headers: { 'content-type': request.headers['content-type'] } }).formData();
    const attributes = JSON.parse(form.get('attributes') ?? '{}');
    const bytes = Buffer.from(await form.get('file').arrayBuffer());
    let file = id && files.get(id);
    if (id && !file) return no(404, 'not_found');
    if (!id) {
      const folder = String(attributes.parent?.id);
      if (!folders.has(folder) || !attributes.name) return no(404, 'not_found');
      const clash = named(folder, attributes.name);
      if (clash) return no(409, 'item_name_in_use', { context_info: { conflicts: view(clash) } });
      file = { id: String(next++), name: attributes.name, parent: folder, versions: [] };
      files.set(file.id, file);
    } else if (request.headers['if-match'] && request.headers['if-match'] !== String(file.versions.length - 1)) {
      return no(412, 'precondition_failed');
    }
    save(file, bytes);
    return json(201, { total_count: 1, entries: [view(file)] });
  }

  /** request is { method, path, headers, body, origin }; path starts at /2.0 or /upload. */
  async function answer(request) {
    const url = new URL(request.path, 'http://pretend');
    const route = `${request.method} ${url.pathname.replace(/\/\d+(?=\/|$)/, '/:id')}`;
    const id = url.pathname.match(/\/(\d+)(?=\/|$)/)?.[1];
    if (route === 'GET /2.0/folders/:id/items') {
      if (!folders.has(id)) return no(404, 'not_found');
      const all = childrenOf(id).map(view);
      const offset = Number(url.searchParams.get('offset') ?? 0);
      const limit = Number(url.searchParams.get('limit') ?? 100);
      return json(200, { total_count: all.length, offset, entries: all.slice(offset, offset + limit) });
    }
    if (route === 'GET /2.0/files/:id') return files.has(id) ? json(200, view(files.get(id))) : no(404, 'not_found');
    if (route === 'GET /2.0/files/:id/versions') {
      if (!files.has(id)) return no(404, 'not_found');
      // All but the one that's there now, and the newest first.
      const entries = keeps ? files.get(id).versions.slice(0, -1).reverse().map(({ bytes, ...one }) => ({ type: 'file_version', ...one, size: bytes.length })) : [];
      return json(200, { total_count: entries.length, entries });
    }
    if (route === 'GET /2.0/files/:id/content') {
      if (!files.has(id)) return no(404, 'not_found');
      const version = url.searchParams.get('version');
      const wanted = version ? keeps && files.get(id).versions.find((one) => one.id === version) : files.get(id);
      if (!wanted) return no(404, 'not_found');
      const ticket = randomBytes(12).toString('hex');
      downloads.set(ticket, wanted.bytes);
      return { status: 302, headers: { location: `${request.origin}/dl/${ticket}` }, body: '' };
    }
    if (route === 'POST /upload/files/content') return upload(request);
    if (route === 'POST /upload/files/:id/content') return upload(request, id);
    return no(404, 'not_found');
  }

  /** The other address a download comes from. Anything that belongs to the gateway is turned away. */
  function download(ticket, headers) {
    if (headers.authorization || headers.cookie) return no(400, 'extra_headers');
    const bytes = downloads.get(ticket);
    if (!bytes) return no(404, 'not_found');
    return { status: 200, headers: { 'content-type': 'application/octet-stream' }, body: bytes };
  }

  return {
    answer,
    download,
    addFolder,
    put,
    files,
    remove: (id) => files.delete(id),
    find: (folder, name) => named(folder, name),
    names: (folder) => childrenOf(folder).map((one) => one.name),
  };
}
