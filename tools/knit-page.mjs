#!/usr/bin/env node
// Makes the pictures that the page repeats behind and between its parts. They're made of the same wool as the show:
// knit.svg is the sweater, band.svg a strip of pattern, hem.svg the bottom edge and leopard.svg what's behind it.
import { writeFile } from 'node:fs/promises';
import { path, pompom, tinsel } from '../web/cast.js';
import { leopard } from '../web/set.js';
import { chartOf, stitches } from '../web/wool.js';

const [W, H] = [13, 11];
const WOOL = { r: '#c2143b', p: '#ff5fa2', y: '#ffcf3a', g: '#157a45', c: '#fff3df', v: '#43197a' };
const save = (name, w, h, drawing) => writeFile(new URL(`../web/${name}.svg`, import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${drawing}</svg>\n`);
const wools = (w, h) => `<defs>${Object.entries(WOOL).map(([letter, colour]) => stitches(letter, colour, w, h)).join('')}</defs>`;

/** A chart, with one letter for each stitch. */
const knit = (chart) => chart.map((row, y) => [...row.matchAll(/(.)\1*/g)].map(({ 0: run, 1: letter, index }) => path(`M${index * W} ${y * H}h${run.length * W}v${H}h${-run.length * W}z`, `fill="url(#${letter})"`)).join('')).join('');

const TREE = ['...yy...', '...gg...', '..gggg..', '.gggggg.', 'gggggggg', '...pp...', '...pp...'];
const STAPLE = ['rrrrrrrr', 'rr....rr', 'rr....rr', 'rr....rr', '........', '........', '........'];
// The words are in the middle, and the two halves of a staple meet where the strip starts again.
const words = chartOf('NOT THE FINAL').map((row, r) => [STAPLE[r].slice(4), TREE[r], row.replaceAll('k', 'v'), TREE[r], STAPLE[r].slice(0, 4)].join('...'));
const width = words[0].length + (words[0].length % 2);
const all = (pattern) => pattern.repeat(width).slice(0, width);
const band = [all('r'), all('pr'), all('cp'), all('c'), ...words.map((row) => row.padEnd(width, '.').replaceAll('.', 'c')), all('c'), all('yc'), all('gy'), all('g'), all('r')];

await save('knit', 2 * W, 2 * H, wools(W, H) + knit(['rr', 'rr']));
await save('band', width * W, band.length * H, wools(W, H) + knit(band));
await save('leopard', 150, 96, leopard);
await save('hem', 336, 170, `${wools(7, 11)}<path d="M0 0h336v88H0z" fill="url(#y)"/><path d="M0 2h336M0 88h336" stroke="#1d1024" stroke-width="5"/>${tinsel('hem', (t) => [-14 + 364 * t, 96], 78, 34)}${[[84, 'p'], [252, 'g']].map(([x, letter]) => path(`M${x} 90v34`, 'stroke="#1d1024" stroke-width="6"') + pompom(x, 132, 27, { p: '#ff5fa2', g: '#7be0d6' }[letter])).join('')}`);
