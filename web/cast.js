// Everyone on the show: paper people, a stapler and their furniture. Plain SVG, drawn from numbers.
import { every, stitches, wool } from './wool.js';

export const ink = '#1d1024';
const paper = '#fff8e4';

export const path = (d, more = '') => `<path d="${d}" ${more}/>`;
export const line = (d, width = 9, colour = ink) => path(d, `fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"`);
export const shape = (d, fill, width = 5, more = '') => path(d, `fill="${fill}" stroke="${ink}" stroke-width="${width}" stroke-linejoin="round" ${more}`);
export const put = (x, y, inner, { turn = 0, size = 1, name = '' } = {}) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${size})"${name && ` class="${name}"`}>${inner}</g>`;
export const safe = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Numbers that look random and are always the same for the same words. */
export function dice(words) {
  let n = 7;
  for (const letter of String(words)) n = (n * 31 + letter.codePointAt(0)) % 2147483647;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

// ---------------------------------------------------------------- trimmings

/** Tinsel, sewn on along a curve. at(t) gives [x, y] for t from 0 to 1. */
export function tinsel(name, at, count, long = 20) {
  const random = dice(name);
  return Array.from({ length: count }, (_, i) => {
    const [x, y] = at(i / (count - 1));
    const [dx, dy] = [(random() - 0.5) * 1.7 * long, long * (0.5 + random())];
    return `<path d="M${(x - dx / 2).toFixed(0)} ${(y - dy / 2).toFixed(0)}l${dx.toFixed(0)} ${dy.toFixed(0)}" stroke="${['#ffd23f', '#ffe98a', '#d99a1c'][Math.floor(random() * 3)]}" stroke-width="4" stroke-linecap="round"/>`;
  }).join('');
}

export function pompom(x, y, size, colour) {
  const random = dice(`${x}${colour}`);
  const wisps = Array.from({ length: 26 }, (_, i) => {
    const turn = (i / 26) * Math.PI * 2;
    const reach = size * (0.86 + random() * 0.28);
    return `L${(Math.cos(turn) * reach).toFixed(1)} ${(Math.sin(turn) * reach).toFixed(1)}`;
  }).join('').replace('L', 'M');
  return put(x, y, shape(`${wisps}z`, colour, 4) + line(`M${-size * 0.4} ${-size * 0.3}l${size * 0.3} ${-size * 0.2}M${size * 0.1} ${size * 0.4}l${size * 0.4} ${-size * 0.2}M${-size * 0.5} ${size * 0.3}l${size * 0.3} ${size * 0.2}`, 3, '#ffffff99'));
}

/** The wool that everybody's sweater is knitted from. It goes in the studio's <defs>, once. */
export const yarn = () => Array.from({ length: every }, (_, n) => stitches(`wool${n}`, wool(n), 11, 9)).join('') + stitches('rib', '#fff3df', 7, 9) + stitches('host', '#157a45', 11, 9);

/** An arm in a striped sleeve. */
const sleeve = (d, [one, other], wide = 13) => line(d, wide + 7) + line(d, wide, one) + path(d, `fill="none" stroke="${other}" stroke-width="${wide}" stroke-dasharray="9 10" stroke-linejoin="round"`);

/**
 * A guest's sweater is its own row of the results, worn as stripes: one for each paragraph. Where it hasn't got the paragraph,
 * somebody dropped a stitch.
 */
function pullover(stripes) {
  const [left, top, width, height] = [-97, 32, 194, 84];
  const wide = width / stripes.length;
  const ladder = Array.from({ length: 8 }, (_, i) => `M0 ${6 + i * 10}q5.5 5 11 0`).join('');
  return `<g class="pullover">${stripes.map((n, i) => `<g data-stripe="${i}" transform="translate(${(left + i * wide).toFixed(1)} ${top}) scale(${(wide / 11).toFixed(3)} 1)">${n === null
    ? `<path d="M0 0h11v${height}h-11z" fill="#2a0713"/><path d="${ladder}" stroke="#e0245a" stroke-width="2" fill="none"/>`
    : `<path d="M0 0h11.4v${height}h-11.4z" fill="url(#wool${n % every})"/>`}</g>`).join('')}
    ${shape(`M${left} ${top}h${width}v${height}h${-width}z`, 'none')}${shape(`M${left} ${top - 8}h${width}v15h${-width}z`, 'url(#rib)', 4)}${shape(`M${left - 3} ${top + height - 4}h${width + 6}v17h${-width - 6}z`, 'url(#rib)', 4)}</g>`;
}

const glove = (x, y, turn = 0) => put(x, y, `<circle r="12" fill="#fff" stroke="${ink}" stroke-width="3.5"/>${shape('M-3-10q-6-10 1-14q7-1 5 11', '#fff', 3.5)}`, { turn });
const shoe = (x, y, way = 1, colour = '#fff') => put(x, y, `<g transform="scale(${way} 1)">${shape('M-10-9h16q18 4 20 15h-36z', colour, 3.5)}${line('M-10 6h36', 5)}</g>`);

// ---------------------------------------------------------------- faces

const eye = (x, lookX = 0, lookY = 0, over = '') => `<g class="eye"><ellipse cx="${x}" rx="16" ry="19" fill="#fff" stroke="${ink}" stroke-width="3.5"/><circle cx="${x + lookX}" cy="${lookY}" r="7" fill="${ink}"/><circle cx="${x + lookX + 2}" cy="${lookY - 3}" r="2.2" fill="#fff"/></g>${over}`;
const lid = (x, turn) => put(x, -9, path('M-19 6q19-14 38 0v-20h-38z', `fill="${paper}"`) + line('M-18 6q18-12 36 0', 4), { turn });
const tears = path('M-30 20q-8 30-5 72h11q-3-40 3-70z', 'class="tear" fill="#39b7e8"') + path('M30 20q8 30 5 72h-11q3-40-3-70z', 'class="tear" fill="#39b7e8"');
const shades = path('M-46-15h92v11q-5 22-25 22q-17 0-19-17h-4q-2 17-19 17q-20 0-25-22z', `fill="${ink}"`) + path('M-34-9h13l-9 16z', 'fill="#7a6a8a"') + path('M11-9h13l-9 16z', 'fill="#7a6a8a"');

// Each mood is [what is round the eyes, the resting mouth].
const MOODS = {
  smug: [shades, line('M-14 42q16 13 32-5', 5.5) + line('M17 37q4-5 3-9', 5.5)],
  proud: [eye(-21, 4, -4, lid(-21, 8)) + eye(21, 4, -4, lid(21, -8)) + line('M-40-30q16-8 30-1', 6) + line('M10-31q14-7 30 1', 6), line('M-17 40q17 15 34 0', 5.5)],
  shock: [eye(-22, 0, 1) + eye(22, 0, 1) + line('M-40-36q14-12 28-5', 6) + line('M12-41q14-7 28 5', 6), shape('M-14 46q0-18 14-18t14 18q0 14-14 14t-14-14z', '#7b1230', 4) + path('M-8 52q8-8 16 0q-3 6-8 6t-8-6z', 'fill="#ef6f8d"')],
  cry: [eye(-21, -2, 5, lid(-21, -14)) + eye(21, -2, 5, lid(21, 14)) + line('M-42-24q16-2 25-16', 6) + line('M42-24q-16-2-25-16', 6) + tears, line('M-17 50q17-18 34 0', 5.5)],
  soft: [eye(-21, 0, 5, lid(-21, -7)) + eye(21, 0, 5, lid(21, 7)) + line('M-38-30q14-6 26-4', 6) + line('M12-34q14-2 26 4', 6), line('M-13 42q13 10 26 0', 5.5)],
  shy: [eye(-20, -7, 5, lid(-20, -5)) + eye(20, -7, 5, lid(20, 5)) + path('M-50 26a11 7 0 1 0 22 0a11 7 0 1 0-22 0zM28 26a11 7 0 1 0 22 0a11 7 0 1 0-22 0z', 'fill="#ff9db4" opacity=".8"'), line('M-9 42q5-5 9 0t9 0', 5)],
  happy: [line('M-36 4q15-24 30 0', 7) + line('M6 4q15-24 30 0', 7) + path('M-52 24a11 7 0 1 0 22 0a11 7 0 1 0-22 0zM30 24a11 7 0 1 0 22 0a11 7 0 1 0-22 0z', 'fill="#ff9db4" opacity=".8"'), shape('M-21 34h42q-3 25-21 25t-21-25z', '#7b1230', 4)],
  cross: [eye(-21, 3, 2, lid(-21, 18)) + eye(21, -3, 2, lid(21, -18)) + line('M-42-30l30 14', 8) + line('M42-30l-30 14', 8), line('M-16 48q8-9 16-4t16-4', 5.5)],
};

/** A face with a mouth that can talk: the stage sets --open from the sound. */
export const face = (mood = 'proud') => {
  const [eyes, mouth] = MOODS[mood] ?? MOODS.proud;
  return `${eyes}<g class="mouth"><g class="shut">${mouth}</g><g class="open">${shape('M-17 34q17-7 34 0q2 28-17 28t-17-28z', '#7b1230', 4)}${path('M-9 54q9-8 18 0q-4 6-9 6t-9-6z', 'fill="#ef6f8d"')}</g></g>`;
};

// ---------------------------------------------------------------- a page that is a person

const print = (random, top, count, width, left) => Array.from({ length: count }, (_, i) => `<rect x="${left}" y="${top + i * 14}" width="${(width * (0.55 + 0.45 * random())).toFixed(0)}" height="5" rx="2.5" fill="#b9ad98"/>`).join('');

export const PAGE = { w: 184, h: 246 };

function sheet(random, { w, h, fold = 38 }, gone = false) {
  const [x, y] = [w / 2, h / 2];
  // What's left of a page that somebody saved over: it has no bottom edge, and nothing to stand on.
  const hem = gone ? `v${h - fold + 26}${Array.from({ length: 5 }, (_, i) => `q${-w / 20} ${i % 2 ? -30 : 34} ${-w / 10} 0t${-w / 10} 0`).join('')}z` : `v${h - fold}h${-w}z`;
  return (gone ? '' : path(`M${-x + 9} ${-y + 11}h${w - fold}l${fold} ${fold}v${h - fold}h${-w}z`, `fill="${ink}" opacity=".25"`))
    + shape(`M${-x} ${-y}h${w - fold}l${fold} ${fold}${hem}`, gone ? '#dff3ff' : paper)
    + shape(`M${x - fold} ${-y}v${fold}h${fold}z`, gone ? '#b7dcf2' : '#e6d7b4')
    + print(random, -y + 20, 2, w * 0.56, -x + 18);
}

/** The biggest letters that fit, for a name of this length. */
const fit = (text, width, most, least = 9) => Math.max(least, Math.min(most, width / (text.length * 0.66)));

/** Long names go on two lines, broken where the name has a gap. */
function twoLines(text) {
  if (text.length <= 15) return [text];
  const middle = text.length / 2;
  const gaps = [...text.matchAll(/[\s_-]/g)].map(({ index }) => index + 1);
  const at = gaps.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0] ?? Math.ceil(middle);
  return [text.slice(0, at).trimEnd(), text.slice(at)];
}

export function badge(name, { y = 118, width = 150, turn = -3 } = {}) {
  const lines = twoLines(name);
  const size = Math.min(...lines.map((text) => fit(text, width - 14, 21)));
  const height = 20 + lines.length * (size + 3);
  return put(0, y, `<rect x="${-width / 2}" y="${-height / 2}" width="${width}" height="${height}" rx="5" fill="#fff" stroke="${ink}" stroke-width="4"/>
    <path d="M${-width / 2 + 2} ${-height / 2 + 6}q0-4 4-4h${width - 12}q4 0 4 4v5h${-width + 4}z" fill="#e0246f"/>`
    + lines.map((text, i) => `<text y="${-height / 2 + 12 + (i + 1) * (size + 2)}" text-anchor="middle" class="marker" font-size="${size.toFixed(1)}" fill="${ink}">${safe(text)}</text>`).join(''), { turn, name: 'badge' });
}

// What a guest wears says something true about the file. See outfitFor in stage.js.
const OUTFITS = {
  tie: () => shape('M-15 58l15 12 15-12v26l-15-12-15 12z', '#e0246f', 4),
  chain: () => line('M-44 40q44 60 88 0', 7, '#ffc21f') + put(0, 74, `<circle r="15" fill="#ffc21f" stroke="${ink}" stroke-width="4"/><text y="7" text-anchor="middle" class="block" font-size="17" fill="${ink}">F</text>`),
  coffee: () => `<circle cx="44" cy="-88" r="25" fill="none" stroke="#8a5a2e" stroke-width="6" opacity=".5"/><circle cx="50" cy="-92" r="25" fill="none" stroke="#8a5a2e" stroke-width="2.5" opacity=".5"/>`,
  nightcap: () => put(-20, -118, shape('M-58 18q8-62 66-74q44-6 62 40q-20-12-34 0l22 34z', '#3f7fe0', 5) + shape('M-66 12h122v22h-122z', '#fff', 5, 'rx="8"') + `<circle cx="74" cy="-14" r="14" fill="#fff" stroke="${ink}" stroke-width="4"/>`, { turn: -8 }),
  none: () => '',
};

// Where the arms go, as [left, right], each with [the line of it, the hand].
const ARMS = {
  rest: [['M-90 46q-46 20-34 58', [-122, 112, 20]], ['M90 40q48 18 30 58', [118, 106, -20]]],
  up: [['M-90 46q-66-52-30-134', [-120, -100, -10]], ['M90 46q66-52 30-134', [120, -100, 10]]],
  hips: [['M-90 42q-66 24-14 66', [-96, 112, 60]], ['M90 42q66 24 14 66', [96, 112, -60]]],
  hold: [['M-90 42q-44 30 20 60', [-62, 106, 40]], ['M90 42q44 36-32 64', [50, 110, -40]]],
  shy: [['M-90 42q-30 50 54 46', [-30, 88, 70]], ['M90 42q34 54-50 52', [34, 94, -70]]],
  out: [['M-90 44q-60-8-88-54', [-184, -22, -50]], ['M90 44q60-8 88-54', [184, -22, 50]]],
};
const bothArms = ([[left, a], [right, b]], colours, wide) => sleeve(left, colours, wide) + glove(...a) + sleeve(right, colours, wide) + glove(...b);

/** A guest. (0,0) is the middle of the page. `stripes` are its stitches in the results, and `gone` means somebody saved over it. */
export function guest({ id, tag, mood = 'proud', outfit = 'none', arms = 'rest', legs = true, extra = '', tagAt = 128, stripes = [], gone = false }) {
  const random = dice(id);
  const own = [...new Set(stripes.filter((n) => n !== null))];
  const colours = own.length > 1 ? [wool(own.at(-1)), wool(own.at(-2))] : [wool(own[0] ?? 5), '#fff3df'];
  return `<g class="person${gone ? ' ghost' : ''}" data-id="${safe(id)}">
    ${legs && !gone ? `<g class="legs">${line('M-36 118q-10 48-36 62t-8 70', 12)}${line('M36 118q10 48 36 62t8 70', 12)}${shoe(-86, 254, -1)}${shoe(86, 254, 1)}</g>` : ''}
    <g class="body">${sheet(random, PAGE, gone)}${stripes.length ? pullover(stripes) : print(random, 44, 5, 140, -74)}${OUTFITS[outfit]?.() ?? ''}
      <g class="face" transform="translate(-4 -44)">${face(mood)}</g>${badge(tag, { y: tagAt })}${extra}
      <g class="arms">${bothArms(ARMS[arms] ?? ARMS.rest, colours, 13)}</g></g></g>`;
}

/** A lost paragraph: a small sheet in a blanket. (0,0) is the middle of its face. */
export function baby(key, { blanket = '#8fd3ff', walking = false, gone = false } = {}) {
  const dot = (x) => `<g class="eye"><circle cx="${x}" cy="-2" r="8.5" fill="${ink}"/><circle cx="${x + 3}" cy="-5.5" r="3" fill="#fff"/></g>`;
  const cheeks = '<circle cx="-31" cy="13" r="8" fill="#ff9db4" opacity=".8"/><circle cx="31" cy="13" r="8" fill="#ff9db4" opacity=".8"/>';
  return `<g class="baby${gone ? ' ghost' : ''}" data-key="${safe(key)}">${walking ? line('M-18 62v30', 8) + line('M18 62v30', 8) + shoe(-20, 98, -1) + shoe(20, 98, 1) : ''}
    <g class="body">${sheet(dice(key), { w: 112, h: 132, fold: 24 })}${dot(-17)}${dot(17)}${cheeks}${line('M-9 14q9 9 18 0', 4.5)}
    ${walking ? '' : shape('M-72 26q-4 70 72 72 76-2 72-72-72 40-144 0z', blanket, 5) + path('M-50 62q50 26 100 0', 'fill="none" stroke="#fff" stroke-width="7" stroke-dasharray="2 15" stroke-linecap="round"')}</g></g>`;
}

// ---------------------------------------------------------------- the host

// Knitted by his mother. The tree is made of staples, and it lights up.
const HOST_SWEATER = shape('M-70 0q-14 72-8 138h154q8-66-8-138z', 'url(#host)')
  + path('M-77 88q76 8 154 0v-11q-78 8-154 0z', 'fill="#fff3df"') + path('M-77 112q76 8 154 0v-11q-78 8-154 0z', 'fill="#e0246f"')
  + [[60, 22], [44, 38], [28, 54]].map(([w, y]) => line(`M${-w / 2} ${y + 17}v-13h${w}v13`, 7, '#fff3df')).join('') + path('M0-1l5 10 11 1-8 8 2 11-10-6-10 6 2-11-8-8 11-1z', `fill="#ffcf3a" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"`)
  + [[-14, 34, 0], [14, 34, 1], [-22, 50, 2], [22, 50, 0], [-30, 66, 1], [30, 66, 2], [0, 50, 1]].map(([x, y, n]) => `<circle class="bulb b${n}" cx="${x}" cy="${y}" r="6" fill="${['#ff3d8f', '#ffcf3a', '#7be0d6'][n]}" stroke="${ink}" stroke-width="2.5"/>`).join('')
  + shape('M-80 126h160v16h-160z', 'url(#rib)', 4) + tinsel('monty', (t) => [-66 + 132 * t, 2 + 40 * t * (1 - t)], 40, 22);

/** Monty Clinch, a stapler. (0,0) is his waist. The stage sets --open to work his jaw. */
export function host() {
  const [red, dark] = ['#e2262f', '#a3121c'];
  const eyes = put(98, -28, eye(-20, 4, 3) + eye(20, 4, 3), { size: 0.92, name: 'eyes' });
  const jaw = shape('M-20 8q-8-58 32-66h122q28 4 28 42l-2 24z', red) + path('M0-34q8-14 24-14h76', 'fill="none" stroke="#ff8d86" stroke-width="8" stroke-linecap="round"') + shape('M12 6h142v10h-142z', '#dfe4ea', 3.5) + eyes + line('M64-64q14-10 28 0M100-66q14-8 26 4', 7);
  return `<g class="person host" data-id="host">
    ${line('M-30 134q-6 60-10 112', 14)}${line('M28 134q8 60 12 112', 14)}${shoe(-44, 252, -1, '#3a2a55')}${shoe(42, 252, 1, '#3a2a55')}
    <g class="body">${HOST_SWEATER}
      <g class="arms">${HOST_ARMS.mic}</g>
      <g class="head" transform="translate(-8 -56)">
        ${shape('M-84 42q-6-28 16-32h152q22 0 22 18v14z', dark)}${path('M-56 12h144v11h-144z', 'fill="#c9cfd8"')}
        <g transform="translate(-62 6)"><g class="jaw">${jaw}</g></g>
      </g></g></g>`;
}

const microphone = put(0, 0, line('M0 4v58', 8, '#3d3350') + `<circle r="15" fill="#c9cfd8" stroke="${ink}" stroke-width="4"/>` + line('M-10-4h20M-10 4h20', 2.5), {});
const needle = line('M0 0l92-66', 9, '#ffcf3a') + `<circle cx="-4" cy="3" r="12" fill="#e0246f" stroke="${ink}" stroke-width="4"/>`;

const cuffs = (d) => sleeve(d, ['#157a45', '#fff3df'], 15);
const resting = cuffs('M-64 24q-50 40-20 80') + glove(-82, 108, 30);
const HOST_ARMS = {
  mic: resting + cuffs('M66 20q46 40 40 6') + put(112, -30, microphone, { turn: -14 }) + glove(110, 16, -20),
  open: cuffs('M-64 24q-70 0-86-40') + glove(-152, -20, -40) + cuffs('M66 20q60 10 88-34') + put(170, -58, microphone, { turn: 18 }) + glove(158, -18, 30),
  point: resting + cuffs('M66 20q56 8 96-26') + put(168, -12, needle) + glove(164, -8, -40),
};
export const hostArms = (pose) => HOST_ARMS[pose] ?? HOST_ARMS.mic;

// ---------------------------------------------------------------- furniture

export const chair = (colour, trim) => shape('M-112 36q-16-164 36-188h152q52 24 36 188z', colour)
  + line('M-88-128q22-14 88-14t88 14', 7, trim) + [-60, 0, 60].map((x) => `<circle cx="${x}" cy="-80" r="6" fill="${trim}" stroke="${ink}" stroke-width="3"/>`).join('')
  + shape('M-134 42q-6-48 22-48t24 48v50h-46zM134 42q6-48-22-48t-24 48v50h46z', colour)
  + shape('M-102 56h204v44h-204z', colour) + path('M-102 100h204v18h-204z', `fill="${ink}" opacity=".5"`)
  + Array.from({ length: 13 }, (_, i) => line(`M${-96 + i * 16} 100v${14 + (i % 2) * 6}`, 5, trim)).join('');

const dark = '#2a0f45';
/** The audience: backs of stationery. */
export const CROWD = {
  pencil: (h) => path(`M-34 0V${-h}q0-34 34-34t34 34V0z`, `fill="${dark}"`) + path(`M-38 ${-h + 8}h76v14h-76z`, 'fill="#4a1d78"'),
  pen: (h) => path(`M-27 0V${-h - 18}q27-30 54 0V0z`, `fill="${dark}"`) + path(`M16 ${-h - 10}h12v78h-12z`, 'fill="#4a1d78"'),
  clip: (h) => path(`M-28 0V${-h}q0-30 29-30t29 30V-20M-8 0V${-h + 16}q0-10 9-10t9 10V0`, `stroke="${dark}" stroke-width="15" fill="none"`),
  scissors: (h) => line(`M0 0L-44 ${-h + 8}M0 0L44 ${-h + 8}`, 22, dark) + `<circle cx="-50" cy="${-h - 10}" r="24" fill="none" stroke="${dark}" stroke-width="16"/><circle cx="50" cy="${-h - 10}" r="24" fill="none" stroke="${dark}" stroke-width="16"/>`,
  page: (h) => path(`M-46 0V${-h - 24}h92V0z`, `fill="${dark}"`) + path(`M-46 ${-h - 24}h30l-30 30z`, 'fill="#4a1d78"'),
};
