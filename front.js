// The first thing you see: an ugly sweater, with the studio on the television in its belly. It's drawn to fit the window.
import { badge, dice, ink, line, path, pompom, put, shape, tinsel } from './cast.js';
import { lights } from './set.js';
import { chartOf, stitches } from './wool.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const LOUD = ['#ffcf3a', '#ff7fb6', '#7be0d6', '#ff9a3d', '#b7e35a', '#fff3df'];

const defs = (stitch, row) => `<defs>${stitches('front-body', '#c2143b')}${stitches('front-arm', '#157a45')}${stitches('front-cream', '#fff3df')}${stitches('front-rib', '#ffcf3a', 7, 11)}${stitches('front-inside', '#5a1030')}
  ${stitches('front-yoke', '#43197a', stitch, row)}${LOUD.map((colour, i) => stitches(`front-loud${i}`, colour, stitch, row)).join('')}</defs>`;

/** Some words, one stitch for each stitch of the letters, and every letter in another colour. */
function knitted(words, stitch, row, from) {
  let column = 0;
  return [...words].map((letter, i) => {
    const chart = chartOf(letter);
    const cells = chart.flatMap((one, r) => [...one.matchAll(/k+/g)].map(({ 0: run, index }) => `M${((column + index) * stitch).toFixed(2)} ${(r * row).toFixed(2)}h${(run.length * stitch).toFixed(2)}v${(row + 0.4).toFixed(2)}h${(-run.length * stitch).toFixed(2)}z`)).join('');
    column += chart[0].length + 1;
    return letter === ' ' ? '' : path(cells, `fill="url(#front-loud${(from + i) % LOUD.length})"`);
  }).join('');
}

const box = (x, y, w, h, r) => `M${x + r} ${y}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - 2 * r}q0 ${r} ${-r} ${r}h${2 * r - w}q${-r} 0 ${-r} ${-r}v${2 * r - h}q0 ${-r} ${r} ${-r}z`;

// ---------------------------------------------------------------- what's sewn on to it

/** An aerial that thinks it's antlers. */
const antlers = [-1, 1].map((way) => `<g transform="scale(${way} 1)">${[[ink, 19], ['#a8703a', 11]].map(([colour, wide]) => line('M44 8C64-26 118-6 158-38M88-10q-8-18 2-32M124-18q14 6 30 2', wide, colour)).join('')}${pompom(162, -40, 13, way > 0 ? '#ff5fa2' : '#7be0d6')}</g>`).join('');
const ear = (way) => `<g transform="scale(${way} 1)">${shape('M0 8q24-44 74-34q-6 44-62 58z', '#a8703a')}${path('M14 10q20-22 42-20q-8 22-38 32z', 'fill="#ff9db4"')}</g>`;
const eye = (x) => `<g transform="translate(${x} 0)"><circle r="33" fill="#fff" stroke="${ink}" stroke-width="6"/><g class="pupil"><circle r="17" fill="${ink}"/><circle cx="6" cy="-7" r="5" fill="#fff"/></g></g>`;
/** The nose: a pom-pom you can press. */
function fluff() {
  const random = dice('nose');
  const strands = Array.from({ length: 170 }, () => {
    const turn = random() * Math.PI * 2;
    const [from, to] = [10 + random() * 26, 46 + random() * 12];
    return `M${(Math.cos(turn) * from).toFixed(1)} ${(Math.sin(turn) * from).toFixed(1)}L${(Math.cos(turn + 0.12) * to).toFixed(1)} ${(Math.sin(turn + 0.12) * to).toFixed(1)}`;
  });
  const some = (n) => strands.filter((_, i) => i % 4 === n).join('');
  return `<circle r="46" fill="#c10d20"/>${line(strands.join(''), 13)}${['#c10d20', '#ff2436', '#e3142a', '#ff5563'].map((red, n) => line(some(n), 6.5, red)).join('')}<circle r="33" fill="#e3142a"/>${line(some(2).replace(/L[-.\d]+ [-.\d]+/g, 'q5-3 9 1'), 5, '#ff4a59')}`;
}
/** The tree his mother always knits: it's made of staples. */
const tree = [[118, 84], [90, 50], [62, 16], [34, -18]].map(([w, y]) => line(`M${-w / 2} ${y + 26}v-20h${w}v20`, 17) + line(`M${-w / 2} ${y + 26}v-20h${w}v20`, 9, '#dfe4ea')).join('')
  + path('M0-52l8 16 17 2-12 13 3 18-16-9-16 9 3-18-12-13 17-2z', `fill="#ffcf3a" stroke="${ink}" stroke-width="4" stroke-linejoin="round"`)
  + [[-46, 98, 0], [0, 100, 1], [46, 98, 2], [-32, 64, 1], [32, 64, 0], [0, 66, 2], [-18, 30, 2], [18, 30, 1]].map(([x, y, n]) => `<circle class="bulb b${n}" cx="${x}" cy="${y}" r="10" fill="${LOUD[n + (y % 3)]}" stroke="${ink}" stroke-width="3.5"/>`).join('');
/** The names, on safety pins. */
const names = [['final', -8, 0, -7], ['final_v2', 10, 62, 5], ['FINAL_REAL_USE_THIS', -4, 134, -4]].map(([name, x, y, turn]) => put(x, y, badge(name, { y: 0, turn }))).join('');

// ---------------------------------------------------------------- putting it together

/** `seen` is told which part of the window the television is: { x, y, width, height }. */
export function createFront(root, seen) {
  const svg = root.querySelector('.knit');
  const patch = root.querySelector('.patch');
  const nose = root.querySelector('.nose');
  let screen;

  function draw() {
    const { clientWidth: W, clientHeight: H } = root;
    if (!W || !H) return;
    const tall = H > W;
    const u = tall ? Math.min(W / 390, H / 780) : Math.min(W / 1280, H / 720);
    const middle = W / 2;

    // The words go across the chest, between the sleeves.
    const arm = (tall ? 14 : 190) * u;
    const lines = tall ? ['YOU ARE NOT', 'THE FINAL'] : ['YOU ARE NOT THE FINAL'];
    const widths = lines.map((words) => chartOf(words)[0].length);
    const stitch = Math.min((W - 2 * arm) / (Math.max(...widths) + 4), 9 * u);
    const row = stitch * 1.08;
    const top = (tall ? 64 : 82) * u;
    const yoke = (lines.length * 9 + 3) * row; // two rows of trimming, and a plain one round every line
    const title = lines.map((words, i) => put((middle - (widths[i] * stitch) / 2).toFixed(1), (top + (2.5 + i * 9) * row).toFixed(1), knitted(words, stitch, row, i * 3))).join('');
    const trimming = [top, top + yoke - row].map((y) => put(middle % (stitch * 4), y.toFixed(1), path(Array.from({ length: Math.ceil(W / stitch / 4) + 2 }, (_, i) => `M${((i - 1) * 4 * stitch).toFixed(1)} 0h${(2 * stitch).toFixed(1)}v${row.toFixed(1)}h${(-2 * stitch).toFixed(1)}z`).join(''), 'fill="url(#front-loud5)"'))).join('');

    // The television takes whatever room is left between the words and the label, leaving clear room for the nose.
    const round = Math.max(tall ? 30 : 38, (tall ? 34 : 44) * u); // the nose
    const edge = 20 * u;
    const corner = 30 * u;
    const labelTop = H - patch.offsetHeight - Math.max(12, 16 * u);
    const from = top + yoke + (tall ? 48 : 58) * u;
    const noseClear = tall ? 10 : round * 1.48 + edge * 0.5;
    const height = Math.max(70 * u, labelTop - noseClear - from); // before the page has its styles, there's no room at all
    const width = Math.min(height * 1.86, W - 2 * arm - (tall ? 36 : 60) * u);
    screen = { x: middle - width / 2, y: from, width, height };
    const hole = box(screen.x, from, width, height, corner);
    const frame = box(screen.x - edge, from - edge, width + 2 * edge, height + 2 * edge, corner + edge * 0.8);

    // The shoulders slope down to the sleeves, and the sleeves hang down the sides of the window.
    const [neck, low, pit] = [(tall ? 92 : 172) * u, (tall ? 60 : 104) * u, (tall ? 20 : 212) * u];
    const [out, under] = tall ? [low, ''] : [low + 64 * u, 'L']; // where the shoulders leave the window
    const tip = (x) => (under ? `L${x} ${low}` : '');
    const body = `M${middle - neck} -9${tip(118 * u)}L-9 ${out}V${H + 9}H${W + 9}V${out}${tip(W - 118 * u)}L${middle + neck} -9z`;
    const sleeve = (way) => {
      const long = way > 0 ? 1 : 0.86; // neither of them is the right length
      const bottom = (way > 0 ? 612 : 540) * u;
      const outline = `M118 ${low / u}C40 ${low / u + 30} -30 250 -60 ${bottom / u}L${104 * long + 6} ${bottom / u}L212 ${low / u + 150}z`;
      const stripes = Array.from({ length: 11 }, (_, i) => {
        const y = low / u + 74 + i * 44;
        return y < bottom / u - 20 ? path(`M-80 ${y - 34}L240 ${y + 26}`, 'stroke="url(#front-cream)" stroke-width="20"') : '';
      }).join('');
      return `<g transform="translate(${way > 0 ? W : 0} 0) scale(${-way * u} ${u})"><clipPath id="arm${way}"><path d="${outline}"/></clipPath>${path(outline, 'fill="url(#front-arm)"')}<g clip-path="url(#arm${way})">${stripes}</g>${path(outline, `fill="none" stroke="${ink}" stroke-width="7" stroke-linejoin="round"`)}
        ${shape(`M-70 ${bottom / u - 8}h${104 * long + 86}v46h${-104 * long - 90}z`, 'url(#front-rib)', 6)}${tinsel(`arm${way}`, (t) => [-40 + t * (104 * long + 56), bottom / u + 44], 40, 30)}${pompom(60, bottom / u + 72, 20, way > 0 ? '#ff5fa2' : '#7be0d6')}</g>`;
    };

    const collar = `${path(`M${middle - neck} -4Q${middle} ${top * 1.5} ${middle + neck} -4z`, 'fill="url(#front-inside)"')}
      ${path(`M${middle - neck} -10Q${middle} ${top * 1.5} ${middle + neck} -10`, `fill="none" stroke="${ink}" stroke-width="${36 * u}"`)}${path(`M${middle - neck} -10Q${middle} ${top * 1.5} ${middle + neck} -10`, `fill="none" stroke="url(#front-rib)" stroke-width="${25 * u}"`)}
      ${tinsel('front', (t) => [middle - neck - 8 + (2 * neck + 16) * t, -6 + top * 3.1 * t * (1 - t) + 14 * u], tall ? 44 : 84, 30 * u)}`;
    // There's room beside the television, under its ears.
    const gap = screen.x - edge - 156 * u;
    const beside = gap < 100 * u ? '' : put(156 * u + gap / 2, from + height * 0.42, names, { size: Math.min(1.2 * u, gap / 172), turn: -3 }) + put(W - 156 * u - gap / 2, from + height * 0.62, tree, { size: Math.min(1.35 * u, gap / 150) });
    const [first, count] = tall ? [-12, 2] : [146 * u, 5];
    const hung = Array.from({ length: count }, (_, i) => put(first + (i * (W - 2 * first)) / count, top + yoke + 5 * u, lights(0, (W - 2 * first) / count / u, 0, 13, tall ? 4 : 6), { size: u })).join('');

    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = `${defs(stitch, row)}<path d="${box(0, 0, W, H, 0)}${hole}" fill="url(#leopard)" fill-rule="evenodd"/>
      <path d="${body}${hole}" fill="url(#front-body)" fill-rule="evenodd" stroke="${ink}" stroke-width="${7 * u}"/>
      <clipPath id="front-chest"><path d="${body}"/></clipPath><g clip-path="url(#front-chest)"><rect y="${top}" width="${W}" height="${yoke}" fill="url(#front-yoke)"/>${trimming}</g>${title}
      ${hung}${tall ? '' : sleeve(-1) + sleeve(1)}${collar}${beside}
      ${put(screen.x - edge + 6 * u, from + 34 * u, ear(-1), { size: u })}${put(screen.x + width + edge - 6 * u, from + 34 * u, ear(1), { size: u })}${put(middle, from - edge, antlers, { size: u })}
      <path d="${frame}${hole}" fill="#8a5a2e" fill-rule="evenodd" stroke="${ink}" stroke-width="${7 * u}"/>
      <path d="M${screen.x + width * 0.1} ${from}h${width * 0.13}L${screen.x + width * 0.06} ${from + height}h${-width * 0.05}v${-height * 0.4}z" fill="#fff" opacity=".13"/>
      ${put(middle, from - edge * 0.8, eye(-40) + eye(40), { size: u })}`;
    const noseTop = Math.min(from + height + edge * 0.5 - round * 0.72, labelTop - 2 * round - 6);
    Object.assign(nose.style, { left: `${middle - round}px`, top: `${Math.max(top + yoke, noseTop)}px`, width: `${2 * round}px`, height: `${2 * round}px`, fontSize: `${Math.max(15, round * 0.31)}px` });
    seen(screen);
  }

  nose.insertAdjacentHTML('afterbegin', `<svg viewBox="-64 -64 128 128" aria-hidden="true">${fluff()}</svg>`);
  const ro = new ResizeObserver(draw);
  ro.observe(root);
  ro.observe(patch);
  addEventListener('resize', draw);
  document.fonts?.ready.then(draw); // the label is taller or shorter in its own letters
  draw();

  /** The eyes follow you about. */
  addEventListener('pointermove', ({ clientX, clientY }) => {
    if (root.hidden) return;
    for (const pupil of svg.querySelectorAll('.pupil')) {
      const { x, y, width, height } = pupil.parentNode.getBoundingClientRect();
      const [dx, dy] = [clientX - x - width / 2, clientY - y - height / 2];
      const far = Math.min(1, Math.hypot(dx, dy) / 90) * 13;
      const turn = Math.atan2(dy, dx);
      pupil.setAttribute('transform', `translate(${(Math.cos(turn) * far).toFixed(1)} ${(Math.sin(turn) * far).toFixed(1)})`);
    }
  });

  return {
    /** Into the television. */
    async leave(ms) {
      if (root.hidden) return;
      const { x, y, width, height } = screen;
      root.classList.add('leaving');
      if (!calm.matches) {
        const size = Math.max(root.clientWidth / width, root.clientHeight / height) * 1.12;
        svg.style.transformOrigin = `${x + width / 2}px ${y + height / 2}px`;
        await svg.animate([{ transform: 'none' }, { transform: `scale(${size})` }], { duration: ms, easing: 'cubic-bezier(.6,0,.9,.6)', fill: 'forwards' }).finished;
      }
      root.hidden = true;
    },
  };
}
