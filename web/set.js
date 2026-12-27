// The studio. The world is 1600 by 900 with plenty painted outside it, so a tall phone can look up and down.
import { CROWD, dice, ink, line, path, put, shape } from './cast.js';

export const SEATS = { 1: 668, 2: 1010, 3: 1352 };
export const SEAT_Y = 430;
export const HOST = { x: 262, y: 452 };
export const BACK_ROW = { x: 830, y: 1250 };

const many = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join('');
const COLOURS = ['#ffcf3a', '#ff5fa2', '#7be0d6', '#ff8b3d', '#c79bff'];

function confetti() {
  const random = dice('confetti');
  return many(170, () => {
    const [x, y] = [-300 + random() * 2200, -480 + random() * 1060];
    const colour = COLOURS[Math.floor(random() * 5)];
    const kind = Math.floor(random() * 4);
    const piece = [
      line('M-30 0q10-22 20 0t20 0 20 0', 8, colour),
      path('M0-16L15 11H-15z', `fill="${colour}"`),
      `<circle r="11" fill="none" stroke="${colour}" stroke-width="7"/>`,
      line('M-14-12L14 12M-14 12L14-12', 8, colour),
    ][kind];
    return put(x.toFixed(0), y.toFixed(0), piece, { turn: (random() * 180).toFixed(0), size: (0.7 + random() * 0.7).toFixed(2) });
  });
}

/** A column of glass blocks with a light behind it that changes colour. */
const blocks = (x) => `<rect class="glow" x="${x - 6}" y="-470" width="132" height="1070" rx="10"/>`
  + many(16, (j) => many(2, (i) => `<rect x="${x + i * 62}" y="${-460 + j * 66}" width="56" height="60" rx="8" fill="#e9fbff" opacity=".42" stroke="#fff" stroke-width="4"/>${line(`M${x + i * 62 + 13} ${-460 + j * 66 + 44}l28-30`, 6, '#ffffffcc')}`));

/** Tinsel hung between two points, with baubles. */
function tinsel(x1, x2, y, drop, colour, light) {
  const random = dice(`${x1}${colour}`);
  const count = Math.round((x2 - x1) / 7);
  const at = (t) => [x1 + (x2 - x1) * t, y + drop * 4 * t * (1 - t)];
  return many(count, (i) => {
    const [x, h] = at(i / count);
    const lean = (random() * 44 - 22).toFixed(0);
    return `<path d="M${x.toFixed(0)} ${(h - 15).toFixed(0)}l${lean} ${(26 + random() * 12).toFixed(0)}" stroke="${random() < 0.3 ? light : colour}" stroke-width="4.5" stroke-linecap="round"/>`;
  }) + many(3, (i) => {
    const [x, h] = at((i + 1) / 4);
    const fill = COLOURS[(i * 2 + Math.round(x1)) % 5 | 0] ?? COLOURS[i];
    return put(x.toFixed(0), (h + 40).toFixed(0), line('M0-30v14', 4, '#ffe9a8') + `<circle r="20" fill="${fill}" stroke="${ink}" stroke-width="4.5"/>${line('M-10-6q4-8 11-8', 5, '#ffffffcc')}`);
  });
}

/** Fairy lights along a wire. The stage makes them blink. */
const lights = (x1, x2, y, drop, count) => path(`M${x1} ${y}Q${(x1 + x2) / 2} ${y + drop * 2} ${x2} ${y}`, 'fill="none" stroke="#1d5c3a" stroke-width="5"')
  + many(count, (i) => {
    const t = (i + 0.5) / count;
    return put((x1 + (x2 - x1) * t).toFixed(0), (y + drop * 4 * t * (1 - t) + 9).toFixed(0), `<path class="bulb b${i % 3}" d="M0-9q10 8 0 24q-10-16 0-24z" fill="${COLOURS[i % 5]}" stroke="${ink}" stroke-width="2.5"/>`, { turn: (i % 2 ? 8 : -8) });
  });

const plant = (x, y, size) => put(x, y, many(11, (i) => `<path transform="rotate(${-75 + i * 15})" d="M0 0Q-16-70 0-136Q16-70 0 0z" fill="${i % 2 ? '#1f8a4c' : '#2fb565'}" stroke="${ink}" stroke-width="4"/>`)
  + many(9, (i) => put((Math.sin(-1.2 + i * 0.3) * 96).toFixed(0), (-Math.cos(-1.2 + i * 0.3) * (i % 2 ? 60 : 104)).toFixed(0), `<circle class="bulb b${i % 3}" r="7" fill="${COLOURS[i % 5]}" stroke="${ink}" stroke-width="2.5"/>`))
  + shape('M-44-8h88l-12 76h-64z', '#e9e1f5') + line('M-40 14h80', 8, '#e0246f'), { size });

/** A white tinsel tree, as sold in 1987. */
const tree = (x, y, size) => put(x, y, line('M0 0v-40', 16, '#8a5a2e') + many(6, (j) => {
  const width = 118 - j * 18;
  return many(17, (i) => `<path d="M${(-width + (i * 2 * width) / 16).toFixed(0)} ${-36 - j * 46}l${((i - 8) * 1.6).toFixed(0)} -40" stroke="${i % 3 ? '#f4f0ff' : '#c9bfe8'}" stroke-width="13" stroke-linecap="round"/>`);
}) + many(10, (i) => put(((i * 53) % 150) - 75 + (i > 6 ? 20 : 0), -52 - ((i * 37) % 200), `<circle class="bulb b${i % 3}" r="11" fill="${COLOURS[i % 5]}" stroke="${ink}" stroke-width="3.5"/>`))
  + put(0, -330, shape('M-24 20v-34q0-10 10-10h28q10 0 10 10v34h-12v-30h-24v30z', '#dfe4ea', 4)), { size });

const extrude = (text, x, y, size, name, fill, side, depth, turn = 0) => `<g transform="translate(${x} ${y}) rotate(${turn})" class="${name}" font-size="${size}" text-anchor="middle">`
  + many(depth, (i) => `<text x="${(depth - i) * 0.9}" y="${depth - i}" fill="${side}" stroke="${side}" stroke-width="7" stroke-linejoin="round">${text}</text>`)
  + `<text fill="${fill}" stroke="#fff" stroke-width="9" paint-order="stroke" stroke-linejoin="round">${text}</text><text fill="${fill}">${text}</text></g>`;

/** The sign over the stage, with bulbs round it. */
export function sign() {
  const around = many(34, (i) => {
    const t = i / 34;
    const [w, h] = [980, 188];
    const run = t * 2 * (w + h);
    const [x, y] = run < w ? [run, 0] : run < w + h ? [w, run - w] : run < 2 * w + h ? [2 * w + h - run, h] : [0, 2 * (w + h) - run];
    return `<circle class="bulb b${i % 3}" cx="${(520 + x).toFixed(0)}" cy="${(18 + y).toFixed(0)}" r="9" fill="#ffe45c" stroke="${ink}" stroke-width="3"/>`;
  });
  return `<g class="sign">${line('M700-480V20M1320-480V20', 6, '#8a7bb0')}<rect x="520" y="18" width="980" height="188" rx="26" fill="#3b1670" stroke="${ink}" stroke-width="7"/>
    <rect x="538" y="36" width="944" height="152" rx="16" fill="none" stroke="#ff3d8f" stroke-width="5"/>${around}
    ${extrude('Who’s the', 760, 142, 96, 'script', '#ff3d8f', '#2a0f45', 9, -5)}${extrude('FINAL?', 1196, 160, 124, 'block', 'url(#gold)', '#7a1230', 12)}</g>`;
}

export const defs = () => `<defs>
  <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff39a"/><stop offset=".48" stop-color="#ffc21f"/><stop offset=".52" stop-color="#ff8a00"/><stop offset="1" stop-color="#ffe45c"/></linearGradient>
  <radialGradient id="spot"><stop offset="0" stop-color="#fff" stop-opacity=".62"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <pattern id="leopard" width="150" height="96" patternUnits="userSpaceOnUse" patternTransform="skewX(-18)"><rect width="150" height="96" fill="#f3a93c"/>
    ${[[22, 20, 0], [78, 34, 40], [128, 14, 80], [48, 70, 120], [108, 76, 10], [6, 62, 60]].map(([x, y, turn]) => put(x, y, line('M-13-3q4-11 14-9M12-4q5 9-3 13M4 11q-13 4-17-7', 6, '#5b2a10') + '<ellipse rx="7" ry="5" fill="#c9701d"/>', { turn, size: 0.9 })).join('')}</pattern>
</defs>`;

export const back = () => `<rect x="-900" y="-1200" width="3400" height="1820" fill="#5b2aa8"/>${confetti()}
  ${blocks(-250)}${blocks(20)}${blocks(1460)}${blocks(1730)}
  ${tinsel(-120, 380, -30, 46, '#e8b923', '#fff3b0')}${tinsel(1180, 1720, -40, 40, '#e8b923', '#fff3b0')}${lights(-300, 700, 236, 44, 17)}${lights(1320, 1900, 236, 40, 11)}
  <path d="M-900 600h3400v900h-3400z" fill="#ff7fb0"/><path d="M-900 600h3400v26h-3400z" fill="#ffcf3a"/><path d="M-900 626h3400v10h-3400z" fill="${ink}" opacity=".35"/>
  <g class="rug"><path d="M470 566h1130l60 140H400z" fill="url(#leopard)" stroke="${ink}" stroke-width="6" stroke-linejoin="round"/><path d="M400 706h1260v36H400z" fill="#e0246f" stroke="${ink}" stroke-width="6"/>${many(42, (i) => `<circle class="bulb b${i % 3}" cx="${418 + i * 30}" cy="724" r="7" fill="#ffe45c" stroke="${ink}" stroke-width="2.5"/>`)}</g>
  ${tree(1560, 640, 0.92)}`;

export const plants = () => plant(470, 580, 0.86);

// Who sits where in the dark, as [x, kind, height]. The last row is the one nearest to us.
const FIRST = [[-240, 'pen', 86], [-120, 'scissors', 80], [0, 'pencil', 92], [130, 'clip', 84], [262, 'pen', 78], [390, 'scissors', 82], [520, 'pencil', 86], [1080, 'pen', 88], [1200, 'pencil', 80], [1330, 'scissors', 84], [1460, 'clip', 88], [1590, 'pencil', 90], [1720, 'pen', 80]];
const LAST = [[-160, 'scissors', 110], [40, 'pen', 120], [230, 'pencil', 112], [620, 'clip', 116], [1070, 'pencil', 118], [1260, 'pen', 108], [1470, 'scissors', 114], [1680, 'clip', 110]];

const row = (people, y, size) => people.map(([x, kind, height], i) => put(x, y, `<g class="fan f${i % 4}">${CROWD[kind](height)}</g>`, { size })).join('');
const seats = (y, height) => `<path d="M-900 ${y}h3400v${height}h-3400z" fill="#1d0a33"/>` + many(26, (i) => `<rect x="${-900 + i * 130 + 6}" y="${y - 26}" width="118" height="60" rx="22" fill="#3a1562" stroke="#1d0a33" stroke-width="5"/>`);

/** quiet is drawn into the last row by the stage: the copies that never asked to be on. */
export const audience = (quietFirst, quietLast) => `<g class="audience"><g>${row(FIRST, 930, 0.95)}${quietFirst}</g>${seats(930, 190)}<g>${row(LAST, BACK_ROW.y, 1.35)}${quietLast}</g>${seats(BACK_ROW.y, 1800)}</g>`;

/** The dark, with one round hole in it. */
export const spotlight = () => `<g class="dark"><path fill-rule="evenodd" d="M-4000-4000H4000V4000H-4000zM-190 0a190 200 0 1 0 380 0a190 200 0 1 0-380 0z" fill="#12041f"/><ellipse rx="190" ry="200" fill="url(#spot)" opacity=".5"/></g>`;

export const hook = () => `<g class="hook">${line('M0 0H1500', 22, '#8a5a2e')}${line('M0 0H1500', 12, '#d99a52')}${line('M4 0q-86 6-92-64q0-58 62-58q50 0 50 44', 22, '#8a5a2e')}${line('M4 0q-86 6-92-64q0-58 62-58q50 0 50 44', 12, '#d99a52')}</g>`;
