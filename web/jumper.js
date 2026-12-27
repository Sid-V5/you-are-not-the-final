// The evidence, knitted. One row for each copy, one stitch for each paragraph, one colour for each copy that
// first wrote it. A hole is a paragraph that copy hasn't got.
import { dice, ink, line, path, put, safe, shape } from './cast.js';

const WOOL = ['#f0762b', '#1f9d55', '#f4b41a', '#ff6fae', '#1fa7b8', '#f2ede1', '#9ccc3c', '#7c4dce', '#8b5a2b', '#2f5fd0', '#d8a7f0', '#5b6b7a'];
const wool = (n) => WOOL[n % WOOL.length];

const darker = (hex, by) => `#${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * by))).toString(16).padStart(2, '0')).join('')}`;

/** Knitting: rows of little Vs. */
function stitchPattern(id, colour, width, height) {
  const [w, h] = [width, height];
  const leg = (way) => {
    const x = (part) => (way * w * part).toFixed(2);
    const y = (part) => (h * part).toFixed(2);
    return `<path d="M${w / 2} ${y(1.02)}q${x(0.1)} ${y(-0.42)} ${x(0.44)} ${y(-0.74)}q${x(0.08)} ${y(0.4)} ${x(-0.02)} ${y(0.62)}t${x(-0.42)} ${y(0.5)}z" fill="${darker(colour, way > 0 ? 0.93 : 1.06)}"/>`;
  };
  return `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse"><rect width="${w}" height="${h}" fill="${darker(colour, 0.74)}"/>${[-h, 0, h].map((y) => `<g transform="translate(0 ${y})">${leg(1)}${leg(-1)}</g>`).join('')}</pattern>`;
}

/** Long documents: keep the columns where the copies differ, and thin out the rest. */
function choose(knit, most) {
  const differs = (c) => new Set(knit.rows.map(({ stitches }) => stitches[c])).size > 1;
  const all = Array.from({ length: knit.columns }, (_, c) => c);
  if (all.length <= most) return all;
  const telling = all.filter(differs);
  const must = [...knit.lost, ...knit.cut].filter((c) => telling.includes(c));
  const wanted = new Set([...must, ...telling, ...all].slice(0, most + must.length));
  return all.filter((c) => wanted.has(c)).slice(0, most);
}

// ---------------------------------------------------------------- what makes it ugly

const LIGHTS = ['#ffcf3a', '#ff5fa2', '#7be0d6', '#ff8b3d', '#c79bff'];

/** Tinsel, sewn on along a curve. at(t) gives [x, y] for t from 0 to 1. */
function tinsel(name, at, count, long = 20) {
  const random = dice(name);
  return Array.from({ length: count }, (_, i) => {
    const [x, y] = at(i / (count - 1));
    const [dx, dy] = [(random() - 0.5) * 34, long * (0.5 + random())];
    return `<path d="M${(x - dx / 2).toFixed(0)} ${(y - dy / 2).toFixed(0)}l${dx.toFixed(0)} ${dy.toFixed(0)}" stroke="${['#ffd23f', '#ffe98a', '#d99a1c'][Math.floor(random() * 3)]}" stroke-width="4" stroke-linecap="round"/>`;
  }).join('');
}

function pompom(x, y, size, colour) {
  const random = dice(`${x}${colour}`);
  const wisps = Array.from({ length: 26 }, (_, i) => {
    const turn = (i / 26) * Math.PI * 2;
    const reach = size * (0.86 + random() * 0.28);
    return `L${(Math.cos(turn) * reach).toFixed(1)} ${(Math.sin(turn) * reach).toFixed(1)}`;
  }).join('').replace('L', 'M');
  return put(x, y, shape(`${wisps}z`, colour, 4) + line(`M${-size * 0.4} ${-size * 0.3}l${size * 0.3} ${-size * 0.2}M${size * 0.1} ${size * 0.4}l${size * 0.4} ${-size * 0.2}M${-size * 0.5} ${size * 0.3}l${size * 0.3} ${size * 0.2}`, 3, '#ffffff99'));
}

/** Fairy lights round a box, on a wire. */
function lights(x, y, w, h) {
  const spots = [];
  const gap = 47;
  const [n, m] = [Math.round(w / gap), Math.round(h / gap)];
  for (let i = 0; i <= n; i++) {
    const along = x + (w * i) / n;
    if (Math.abs(along) > 78) spots.push([along, y, 0]); // not over the reindeer's mouth
    spots.push([along, y + h, 180]);
  }
  for (let i = 1; i < m; i++) spots.push([x, y + (h * i) / m, -90], [x + w, y + (h * i) / m, 90]);
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="none" stroke="#0a3b22" stroke-width="5"/>`
    + spots.map(([bx, by, turn], i) => put(bx.toFixed(0), by.toFixed(0), `<path class="bulb b${i % 3}" d="M0 2q-11-10 0-25q11 15 0 25z" fill="${LIGHTS[i % 5]}" stroke="${ink}" stroke-width="3"/>`, { turn })).join('');
}

/** A stapler with antlers and a red nose, because it's that kind of jumper. */
const reindeer = (x, y) => put(x, y,
  line('M-34-30q-6-24-30-26M-46-48q-2-14 8-24M34-30q6-24 30-26M46-48q2-14-8-24', 7, '#8a5a2e')
  + shape('M-70 26q-6-46 34-54h72q40 8 34 54z', '#d7192a') + shape('M-66 32h132v13h-132z', '#e6ecf2', 4)
  + ['-26', '24'].map((ex, i) => `<circle cx="${ex}" cy="-6" r="15" fill="#fff" stroke="${ink}" stroke-width="4"/><circle cx="${Number(ex) + (i ? -4 : 7)}" cy="${i ? -2 : 1}" r="6.5" fill="${ink}"/>`).join('')
  + pompom(0, 22, 15, '#ff2436'));

/** (0,0) is the hook of the hanger. The body is about 700 wide. */
export function jumper({ knit, tags, final, hanger = true }) {
  const columns = choose(knit, 34);
  const rows = knit.rows.slice(-14);
  const cell = Math.min(27, 560 / columns.length);
  const tall = Math.min(36, 320 / rows.length);
  const [width, height] = [columns.length * cell, rows.length * tall];
  const [left, top] = [-width / 2, TOP];
  const across = cell / 2;
  const down = tall / Math.max(2, Math.round(tall / 11));
  const used = [...new Set(rows.flatMap(({ stitches }) => columns.map((c) => stitches[c])).filter((n) => n !== null))];

  const patterns = [
    stitchPattern('base', '#0f8a4a', 13, 11), stitchPattern('rib', '#fff3df', 13, 11), stitchPattern('candy', '#ff3d8f', 13, 11), stitchPattern('inside', '#0a5c33', 13, 11),
    ...used.map((n) => stitchPattern(`wool${n}`, wool(n), across, down)),
  ].join('');
  const side = Math.max(width / 2 + 46, 262);
  const hem = top + height + 44;

  // Sleeves in stripes, neither of them the right length.
  const sleeve = (way, long) => {
    const [x, y] = [side + 150 * long, hem - 60 + 60 * long];
    const edge = `M${way * (side - 14)} 150L${way * x} ${y}L${way * (x - 86)} ${y + 36}L${way * (side - 14)} 316z`;
    const stripes = Array.from({ length: 7 }, (_, i) => {
      const t = 0.1 + i * 0.13;
      const [ox, oy] = [side - 14 + (x - side + 14) * t, 150 + (y - 150) * t];
      const [ix, iy] = [side - 14 + (x - 86 - side + 14) * t, 316 + (y + 36 - 316) * t];
      return path(`M${way * ox} ${oy}L${way * ix} ${iy}`, 'stroke="url(#rib)" stroke-width="18"');
    }).join('');
    return shape(edge, 'url(#candy)', 6) + stripes + path(edge, `fill="none" stroke="${ink}" stroke-width="6" stroke-linejoin="round"`)
      + tinsel(`cuff${way}`, (t) => [way * (x + 4 - 96 * t), y + 6 + 38 * t], 34, 26)
      + pompom(way * (x - 40), y + 62, 17, way > 0 ? '#ff5fa2' : '#7be0d6');
  };

  const body = `M${-side} 152Q-124 98-72 92q72 48 144 0Q124 98 ${side} 152L${side} ${hem}H${-side}z`;
  const trees = [-216, -150, 150, 216].map((x) => put(x, 178 - Math.abs(x) * 0.05, path('M0-24l17 23h-8l13 20h-44l13-20h-8z', 'fill="#fff3df" stroke="#0a3b22" stroke-width="3"') + `<circle class="bulb b${Math.abs(x / 6) % 3 | 0}" cy="-24" r="7" fill="#ffcf3a" stroke="${ink}" stroke-width="3"/>`)).join('');
  const bobbles = Array.from({ length: 9 }, (_, i) => {
    const x = -side + 30 + (i * (side * 2 - 60)) / 8;
    return line(`M${x} ${hem + 34}v18`, 4, '#fff3df') + pompom(x, hem + 62 + (i % 2) * 10, 16, LIGHTS[i % 5]);
  }).join('');

  const stitches = rows.map(({ id, stitches: row }, r) => {
    const y = top + r * tall;
    const cells = columns.map((c, i) => {
      const x = left + i * cell;
      if (row[c] === null) return `<g data-column="${c}"><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cell.toFixed(1)}" height="${tall.toFixed(1)}" fill="#2a0713"/><path d="M${(x + cell * 0.2).toFixed(1)} ${y.toFixed(1)}q${(cell * 0.3).toFixed(1)} ${(tall * 0.5).toFixed(1)} ${(cell * 0.1).toFixed(1)} ${(tall * 0.8).toFixed(1)}" stroke="#c2143b" stroke-width="2" fill="none"/></g>`;
      return `<rect data-column="${c}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(cell + 0.5).toFixed(1)}" height="${(tall + 0.5).toFixed(1)}" fill="url(#wool${row[c]})"/>`;
    }).join('');
    // Long names go in the narrow letters, so they can still be read.
    const name = tags[id] ?? '';
    const narrow = name.length > 15;
    const size = Math.min(tall * (narrow ? 0.7 : 0.62), 21, 184 / (name.length * (narrow ? 0.43 : 0.66)));
    return `<g data-row="${safe(id)}"><g class="tag" transform="translate(${-side - 4} ${y + tall / 2}) rotate(-1.5)"><rect x="-200" y="${-tall * 0.43}" width="212" height="${tall * 0.86}" rx="4" fill="#fffdf4" stroke="${ink}" stroke-width="3"/><path d="M-194 ${-tall * 0.43}v${tall * 0.86}M6 ${-tall * 0.43}v${tall * 0.86}" stroke="#e0246f" stroke-width="2.5" stroke-dasharray="4 4"/>
      <text x="-94" y="${(size * 0.34).toFixed(1)}" text-anchor="middle" class="${narrow ? 'narrow' : 'marker'}" font-size="${size.toFixed(1)}" fill="${ink}">${safe(name)}</text></g>
      <g class="stitches">${cells}</g></g>`;
  }).join('');

  return `<g class="jumper"><defs>${patterns}</defs>
    ${hanger ? line('M0-1100V-6', 8, '#8a7bb0') + line('M0-4q0-26 20-26t20 20q0 16-20 24t-20 34', 9, '#dfe4ea') + line('M0 48L-190 116M0 48L190 116', 13, '#8a5a2e') : ''}
    ${sleeve(1, 1.12)}${sleeve(-1, 0.8)}${shape('M-72 92q72-34 144 0q-72 60-144 0z', 'url(#inside)')}${shape(body, 'url(#base)', 6)}${trees}${reindeer(0, 188)}
    ${shape(`M${-side} ${hem}h${side * 2}v34q${-side} 14${-side * 2} 0z`, 'url(#rib)')}${bobbles}
    ${tinsel('collar', (t) => [-74 + 148 * t, 94 + 108 * t * (1 - t)], 62, 30)}
    <rect x="${left - 8}" y="${top - 8}" width="${width + 16}" height="${height + 16}" rx="6" fill="#fff3df" stroke="${ink}" stroke-width="4"/>
    ${lights(left - 20, top - 20, width + 40, height + 40)}${stitches}<g class="marks"></g></g>`;
}

const TOP = 262; // where the results start

/** Draws a bright frame round some stitches or a row, on top of everything. */
export function mark(root, elements) {
  const spots = elements.map((el) => el.getBBox());
  const frames = (width, colour) => spots.map(({ x, y, width: w, height: h }) => `<rect x="${x - 2}" y="${y - 2}" width="${w + 4}" height="${h + 4}" rx="5" fill="none" stroke="${colour}" stroke-width="${width}"/>`).join('');
  root.querySelector('.marks').innerHTML = `${frames(13, ink)}<g class="lit">${frames(6, '#fff')}</g>`;
}
