// A Word file is a zip of small XML files. This opens one and closes it again, in Node or in a browser.

const MOST = 200 * 1024 * 1024;
const damaged = () => new Error("It's damaged.");
const tooBig = () => new Error("It's far too big.");

/** Runs bytes through one of the browser's own (de)compressors, giving up past `most` bytes. */
async function pour(bytes, machine, most = Infinity) {
  const parts = [];
  let size = 0;
  for await (const part of readAll(new Blob([bytes]).stream().pipeThrough(machine))) {
    size += part.length;
    if (size > most) throw tooBig();
    parts.push(part);
  }
  return join(parts, size);
}

async function* readAll(stream) { // Safari can't loop over a stream directly
  const reader = stream.getReader();
  try {
    for (let next; !(next = await reader.read().catch(() => { throw damaged(); })).done;) yield next.value;
  } finally {
    reader.cancel().catch(() => {});
  }
}

function join(parts, size) {
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { all.set(part, at); at += part.length; }
  return all;
}

/** The zip's list of contents sits at the end of the file. A file cut short has lost it. */
function contents(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw damaged();
  const files = [];
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw damaged();
    const [nameSize, extraSize, noteSize] = [28, 30, 32].map((n) => view.getUint16(at + n, true));
    const local = view.getUint32(at + 42, true);
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    files.push({
      name: new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameSize)).replace(/\\/g, '/').replace(/^\//, ''),
      squashed: view.getUint16(at + 10, true),
      packed: bytes.subarray(start, start + view.getUint32(at + 20, true)),
      size: view.getUint32(at + 24, true),
      sum: view.getUint32(at + 16, true),
    });
    at += 46 + nameSize + extraSize + noteSize;
  }
  return files;
}

/** `wanted(name)` can leave out parts nobody will read, such as pictures. */
export async function unzip(bytes, wanted = () => true) {
  let files;
  try { files = contents(bytes); } catch { throw damaged(); }
  let room = MOST;
  if (files.reduce((sum, file) => sum + file.size, 0) > room) throw tooBig();

  const parts = new Map();
  for (const { name, squashed, packed, sum } of files) {
    if (name.endsWith('/') || !wanted(name)) continue;
    if (squashed !== 0 && squashed !== 8) throw damaged();
    // The size a zip claims can be a lie, so count what really comes out.
    const part = squashed ? await pour(packed, new DecompressionStream('deflate-raw'), room) : packed.slice();
    room -= part.length;
    if (room < 0) throw tooBig();
    if (checksum(part) !== sum) throw damaged();
    parts.set(name, part);
  }
  return parts;
}

export async function zip(parts) {
  const bodies = [], index = [];
  let at = 0;
  for (const [name, part] of parts) {
    const title = new TextEncoder().encode(name);
    const packed = await pour(part, new CompressionStream('deflate-raw'));
    // Everything the two headers have in common. 0x21 is 1 January 1980, a zip's way of saying "no date".
    const shared = [[20, 2], [0x0800, 2], [8, 2], [0, 2], [0x21, 2], [checksum(part), 4], [packed.length, 4], [part.length, 4], [title.length, 2], [0, 2]];
    const local = numbers([[0x04034b50, 4], ...shared]);
    bodies.push(local, title, packed);
    index.push(numbers([[0x02014b50, 4], [20, 2], ...shared, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]]), title);
    at += local.length + title.length + packed.length;
  }
  const indexSize = index.reduce((sum, part) => sum + part.length, 0);
  const end = numbers([[0x06054b50, 4], [0, 2], [0, 2], [parts.size, 2], [parts.size, 2], [indexSize, 4], [at, 4], [0, 2]]);
  return join([...bodies, ...index, end], at + indexSize + end.length);
}

/** Little-endian numbers, each with its size in bytes. */
function numbers(list) {
  return new Uint8Array(list.flatMap(([n, size]) => Array.from({ length: size }, (_, i) => (n >>> (8 * i)) & 255)));
}

const table = Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});

function checksum(bytes) { // CRC-32, which every zip carries
  let sum = -1;
  for (const byte of bytes) sum = table[(sum ^ byte) & 255] ^ (sum >>> 8);
  return (sum ^ -1) >>> 0;
}
