#!/usr/bin/env node
// Knits the page's background: web/knit.svg is one stitch to repeat, and web/band.svg a strip of pattern.
// Each letter in the chart is one stitch.
import { writeFile } from 'node:fs/promises';

const [W, H] = [13, 11];
const WOOL = { '.': '#fff3df', r: '#c2143b', g: '#157a45', p: '#ff5fa2', y: '#f4b41a', k: '#2a0f45' };
const shade = (hex, by) => `#${[1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * by)).toString(16).padStart(2, '0')).join('')}`;
const leg = (x, y, way, fill) => `<path d="M${x + W / 2} ${y + H * 1.02}q${way * 1.3}-4.6 ${way * 5.7}-8.1q${way} 4.4 ${way * -0.3} 6.8t${way * -5.4} 5.5z" fill="${fill}"/>`;
const stitch = (x, y, colour) => leg(x, y, 1, shade(colour, 0.93)) + leg(x, y, -1, shade(colour, 1.06));

const LETTERS = {
  N: ['k...k', 'kk..k', 'k.k.k', 'k..kk', 'k...k'], O: ['.kkk.', 'k...k', 'k...k', 'k...k', '.kkk.'], T: ['kkkkk', '..k..', '..k..', '..k..', '..k..'],
  H: ['k...k', 'k...k', 'kkkkk', 'k...k', 'k...k'], E: ['kkkkk', 'k....', 'kkkk.', 'k....', 'kkkkk'], F: ['kkkkk', 'k....', 'kkkk.', 'k....', 'k....'],
  I: ['kkk', '.k.', '.k.', '.k.', 'kkk'], A: ['.kkk.', 'k...k', 'kkkkk', 'k...k', 'k...k'], L: ['k....', 'k....', 'k....', 'k....', 'kkkkk'], ' ': ['...', '...', '...', '...', '...'],
};
const words = [0, 1, 2, 3, 4].map((r) => [...'NOT THE FINAL'].map((letter) => LETTERS[letter][r]).join('.'));
const STAPLE = ['ggggg', 'g...g', 'g...g', '.....', '.....'];
const TREE = ['..g..', '.ggg.', 'ggggg', '..r..', '.....'];
const words2 = words.map((row, r) => `${row}...${TREE[r]}..${STAPLE[r].replaceAll('g', 'r')}..${TREE[r]}...`);
const width = words2[0].length + (words2[0].length % 2);
const row = (pattern) => pattern.repeat(width).slice(0, width);
const chart = [row('r'), row('rp'), row('p.'), row('.'), ...words2.map((one) => one.replaceAll('k', 'r').padEnd(width, '.')), row('.'), row('.y'), row('yg'), row('g'), row('r')];

const tile = (chartRows, ground) => {
  const [w, h] = [chartRows[0].length * W, chartRows.length * H];
  const colours = chartRows.map((one) => [...one].map((letter) => WOOL[letter]));
  const under = colours.map((line, y) => line.map((colour, x) => `<path d="M${x * W} ${y * H}h${W}v${H}h-${W}z" fill="${shade(colour, 0.76)}"/>`).join('')).join('');
  // Every stitch hangs a little over the one below, so rows are drawn from just above the edge.
  const over = [-1, ...colours.keys()].map((y) => colours[(y + colours.length) % colours.length].map((colour, x) => stitch(x * W, y * H, colour)).join('')).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="M0 0h${w}v${h}H0z" fill="${ground}"/>${under}${over}</svg>\n`;
};

const web = new URL('../web/', import.meta.url);
await writeFile(new URL('knit.svg', web), tile(['rr', 'rr'], WOOL.r));
await writeFile(new URL('band.svg', web), tile(chart, WOOL['.']));
