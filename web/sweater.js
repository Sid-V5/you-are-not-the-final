// The ugly sweaters that hang in the studio: the one with the results in it, and the one with the verdict.
// In the results there is one row for each copy, one stitch for each paragraph and one colour for each copy that first
// wrote it. A hole is a paragraph that copy hasn't got.
import { ink, line, path, pompom, put, safe, shape, tinsel } from './cast.js';
import { chartOf, stitches, wool } from './wool.js';

/** Long documents: keep the columns where the copies differ, and thin out the rest. */
export function choose(knit, most) {
  const differs = (c) => new Set(knit.rows.map(({ stitches: row }) => row[c])).size > 1;
  const all = Array.from({ length: knit.columns }, (_, c) => c);
  if (all.length <= most) return all;
  const telling = all.filter(differs);
  const must = [...knit.lost, ...knit.cut].filter((c) => telling.includes(c));
  const wanted = new Set([...must, ...telling, ...all].slice(0, most + must.length));
  return all.filter((c) => wanted.has(c)).slice(0, most);
}

// ---------------------------------------------------------------- what makes it ugly

const LIGHTS = ['#ffcf3a', '#ff5fa2', '#7be0d6', '#ff8b3d', '#c79bff'];

/** Fairy lights round a box, on a wire. */
export function lights(x, y, w, h, { gap = 47, clear = 78 } = {}) {
  const spots = [];
  const [n, m] = [Math.round(w / gap), Math.round(h / gap)];
  for (let i = 0; i <= n; i++) {
    const along = x + (w * i) / n;
    if (Math.abs(along) > clear) spots.push([along, y, 0]); // not over the reindeer's mouth
    spots.push([along, y + h, 180]);
  }
  for (let i = 1; i < m; i++) spots.push([x, y + (h * i) / m, -90], [x + w, y + (h * i) / m, 90]);
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="none" stroke="#0a3b22" stroke-width="5"/>`
    + spots.map(([bx, by, turn], i) => put(bx.toFixed(0), by.toFixed(0), `<path class="bulb b${i % 3}" d="M0 2q-11-10 0-25q11 15 0 25z" fill="${LIGHTS[i % 5]}" stroke="${ink}" stroke-width="3"/>`, { turn })).join('');
}

/** A stapler with antlers and a red nose, because it's that kind of sweater. */
const reindeer = (x, y) => put(x, y,
  line('M-34-30q-6-24-30-26M-46-48q-2-14 8-24M34-30q6-24 30-26M46-48q2-14-8-24', 7, '#8a5a2e')
  + shape('M-70 26q-6-46 34-54h72q40 8 34 54z', '#d7192a') + shape('M-66 32h132v13h-132z', '#e6ecf2', 4)
  + ['-26', '24'].map((ex, i) => `<circle cx="${ex}" cy="-6" r="15" fill="#fff" stroke="${ink}" stroke-width="4"/><circle cx="${Number(ex) + (i ? -4 : 7)}" cy="${i ? -2 : 1}" r="6.5" fill="${ink}"/>`).join('')
  + pompom(0, 22, 15, '#ff2436'));

/** Two needles and the end of the wool. The stage moves them along while it knits. */
const needles = `<g class="needles" visibility="hidden">${line('M0 0C-40 90-150 60-190 190S-60 330 20 420', 5, '#ff3d8f')}
  ${line('M-6 10L118-92', 15) + line('M-6 10L118-92', 9, '#ffcf3a') + line('M6 10L-104-100', 15) + line('M6 10L-104-100', 9, '#ffcf3a')}
  <circle cx="122" cy="-95" r="13" fill="#e0246f" stroke="${ink}" stroke-width="4"/><circle cx="-108" cy="-103" r="13" fill="#e0246f" stroke="${ink}" stroke-width="4"/></g>`;

// ---------------------------------------------------------------- a sweater with something knitted into its belly

const TOP = 262; // where the belly starts

/** (0,0) is the hook of the hanger, and the body is about 700 wide. `name` keeps its patterns apart from other sweaters'. */
function garment({ name, width, height, patterns, belly, hanger, base = '#0f8a4a', candy = '#ff3d8f' }) {
  const left = -width / 2;
  const side = Math.max(width / 2 + 46, 262);
  const hem = TOP + height + 44;
  const knitted = (part) => `url(#${name}-${part})`;

  // Sleeves in stripes, neither of them the right length.
  const sleeve = (way, long) => {
    const [x, y] = [side + 150 * long, hem - 60 + 60 * long];
    const edge = `M${way * (side - 14)} 150L${way * x} ${y}L${way * (x - 86)} ${y + 36}L${way * (side - 14)} 316z`;
    const stripes = Array.from({ length: 7 }, (_, i) => {
      const t = 0.1 + i * 0.13;
      const [ox, oy] = [side - 14 + (x - side + 14) * t, 150 + (y - 150) * t];
      const [ix, iy] = [side - 14 + (x - 86 - side + 14) * t, 316 + (y + 36 - 316) * t];
      return path(`M${way * ox} ${oy}L${way * ix} ${iy}`, `stroke="${knitted('rib')}" stroke-width="18"`);
    }).join('');
    return shape(edge, knitted('candy'), 6) + stripes + path(edge, `fill="none" stroke="${ink}" stroke-width="6" stroke-linejoin="round"`)
      + tinsel(`cuff${way}`, (t) => [way * (x + 4 - 96 * t), y + 6 + 38 * t], 34, 26)
      + pompom(way * (x - 40), y + 62, 17, way > 0 ? '#ff5fa2' : '#7be0d6');
  };

  const body = `M${-side} 152Q-124 98-72 92q72 48 144 0Q124 98 ${side} 152L${side} ${hem}H${-side}z`;
  const trees = [-216, -150, 150, 216].map((x) => put(x, 178 - Math.abs(x) * 0.05, path('M0-24l17 23h-8l13 20h-44l13-20h-8z', 'fill="#fff3df" stroke="#0a3b22" stroke-width="3"') + `<circle class="bulb b${Math.abs(x / 6) % 3 | 0}" cy="-24" r="7" fill="#ffcf3a" stroke="${ink}" stroke-width="3"/>`)).join('');
  const bobbles = Array.from({ length: 9 }, (_, i) => {
    const x = -side + 30 + (i * (side * 2 - 60)) / 8;
    return line(`M${x} ${hem + 34}v18`, 4, '#fff3df') + pompom(x, hem + 62 + (i % 2) * 10, 16, LIGHTS[i % 5]);
  }).join('');

  return `<g class="sweater"><defs>${stitches(`${name}-base`, base)}${stitches(`${name}-rib`, '#fff3df')}${stitches(`${name}-candy`, candy)}${stitches(`${name}-inside`, '#5a1030')}${patterns}</defs>
    ${hanger ? line('M0-1100V-6', 8, '#8a7bb0') + line('M0-4q0-26 20-26t20 20q0 16-20 24t-20 34', 9, '#dfe4ea') + line('M0 48L-190 116M0 48L190 116', 13, '#8a5a2e') : ''}
    ${sleeve(1, 1.12)}${sleeve(-1, 0.8)}${shape('M-72 92q72-34 144 0q-72 60-144 0z', knitted('inside'))}${shape(body, knitted('base'), 6)}${trees}${reindeer(0, 188)}
    ${shape(`M${-side} ${hem}h${side * 2}v34q${-side} 14${-side * 2} 0z`, knitted('rib'))}${bobbles}
    ${tinsel('collar', (t) => [-74 + 148 * t, 94 + 108 * t * (1 - t)], 62, 30)}
    <rect x="${left - 8}" y="${TOP - 8}" width="${width + 16}" height="${height + 16}" rx="6" fill="#fff3df" stroke="${ink}" stroke-width="4"/>
    ${lights(left - 20, TOP - 20, width + 40, height + 40)}${belly({ left, side })}<g class="marks"></g>${hanger ? needles : ''}</g>`;
}

const at = (n) => n.toFixed(1);

/** What there's room for: the newest copies, and the paragraphs that aren't the same everywhere. */
export const ROOM = { copies: 14, paragraphs: 34 };

/** The results. */
export function sweater({ name, knit, tags, hanger = true }) {
  const columns = choose(knit, ROOM.paragraphs);
  const rows = knit.rows.slice(-ROOM.copies);
  const [cell, tall] = [Math.min(27, 560 / columns.length), Math.min(36, 320 / rows.length)];
  const used = [...new Set(rows.flatMap((row) => columns.map((c) => row.stitches[c])).filter((n) => n !== null))];

  const hole = (c, x, y) => `<g class="cell" data-column="${c}"><rect x="${at(x)}" y="${at(y)}" width="${at(cell)}" height="${at(tall)}" fill="#2a0713"/><path d="M${at(x + cell * 0.2)} ${at(y)}q${at(cell * 0.3)} ${at(tall * 0.5)} ${at(cell * 0.1)} ${at(tall * 0.8)}" stroke="#c2143b" stroke-width="2" fill="none"/></g>`;
  const stitch = (c, n, x, y) => `<rect class="cell" data-column="${c}" x="${at(x)}" y="${at(y)}" width="${at(cell + 0.5)}" height="${at(tall + 0.5)}" fill="url(#${name}-wool${n})"/>`;

  const row = ({ id, stitches: mine }, r, { left, side }) => {
    const y = TOP + r * tall;
    // Long names go in the narrow letters, so they can still be read.
    const tag = tags[id] ?? '';
    const narrow = tag.length > 15;
    const size = Math.min(tall * (narrow ? 0.7 : 0.62), 21, 184 / (tag.length * (narrow ? 0.43 : 0.66)));
    return `<g data-row="${safe(id)}"><g class="tag" transform="translate(${-side - 4} ${y + tall / 2}) rotate(-1.5)"><rect x="-200" y="${-tall * 0.43}" width="212" height="${tall * 0.86}" rx="4" fill="#fffdf4" stroke="${ink}" stroke-width="3"/><path d="M-194 ${-tall * 0.43}v${tall * 0.86}M6 ${-tall * 0.43}v${tall * 0.86}" stroke="#e0246f" stroke-width="2.5" stroke-dasharray="4 4"/>
      <text x="-94" y="${at(size * 0.34)}" text-anchor="middle" class="${narrow ? 'narrow' : 'marker'}" font-size="${at(size)}" fill="${ink}">${safe(tag)}</text></g>
      <g class="stitches">${columns.map((c, i) => (mine[c] === null ? hole(c, left + i * cell, y) : stitch(c, mine[c], left + i * cell, y))).join('')}</g></g>`;
  };

  return garment({
    name, hanger, width: columns.length * cell, height: rows.length * tall,
    patterns: used.map((n) => stitches(`${name}-wool${n}`, wool(n), cell / 2, tall / Math.max(2, Math.round(tall / 11)))).join(''),
    belly: (edges) => rows.map((one, r) => row(one, r, edges)).join(''),
  });
}

/** The verdict, one stitch for each stitch of the letters. It is knitted a letter at a time. */
export function saying({ name, words }) {
  const chart = chartOf(words);
  const letters = ['', ...chart, ''].map((row) => `.${row.padEnd(chart[0].length, '.')}.`);
  const across = letters[0].length;
  const [cell, tall] = [Math.min(24, 560 / across), 30];
  return garment({
    name, hanger: true, width: across * cell, height: letters.length * tall, base: '#c2143b', candy: '#157a45',
    patterns: stitches(`${name}-word`, '#fff3df', cell, tall / 2) + stitches(`${name}-ground`, '#5b2aa8', cell, tall / 2),
    belly: ({ left }) => Array.from({ length: across }, (_, c) => letters.map((row, r) => `<rect class="cell" x="${at(left + c * cell)}" y="${at(TOP + r * tall)}" width="${at(cell + 0.5)}" height="${tall + 0.5}" fill="url(#${name}-${row[c] === 'k' ? 'word' : 'ground'})"/>`).join('')).join(''),
  });
}

/** Draws a bright frame round some stitches or a row, on top of everything. */
export function mark(root, elements) {
  const spots = elements.map((el) => el.getBBox());
  const frames = (width, colour) => spots.map(({ x, y, width: w, height: h }) => `<rect x="${x - 2}" y="${y - 2}" width="${w + 4}" height="${h + 4}" rx="5" fill="none" stroke="${colour}" stroke-width="${width}"/>`).join('');
  root.querySelector('.marks').innerHTML = `${frames(13, ink)}<g class="lit">${frames(6, '#fff')}</g>`;
}
