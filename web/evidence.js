// The knitting, laid out flat so you can check it. Point at a stitch and the label says what it is.
import { safe } from './cast.js';
import { mark, ROOM, sweater } from './sweater.js';
import { tagsFor } from './engine/script.js';

const WASHING = `<p class="wash"><svg viewBox="0 0 208 48" aria-hidden="true"><path d="M4 12l6 28h32l6-28M2 14q6 6 12 0t12 0t12 0t12 0M80 8L56 42h48zM114 40q0-18 18-18h24v18zM132 22q0-10 10-10h14v10M170 8h34v34h-34zM187 25m-12 0a12 12 0 1 0 24 0a12 12 0 1 0-24 0"/>
  <path class="no" d="M4 44L48 4M58 46L102 4M112 46L160 6M168 44L206 6"/></svg>100% paragraphs. Do not tumble dry. Do not rename.</p>`;

const weekday = (iso, zone) => (iso ? ` on ${new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: zone }).format(new Date(iso))}` : '');

/** Fills the drawing, the care label beside it and the family tree. `room` says so if the sweater is too small for it all. */
export function layOut({ svg, care, tree, room }, show) {
  const { family, texts, zone } = show;
  const tags = tagsFor(family.copies);
  const over = [
    family.knit.rows.length > ROOM.copies && `the newest ${ROOM.copies} of these ${family.knit.rows.length} copies`,
    family.knit.columns > ROOM.paragraphs && `${ROOM.paragraphs} of these ${family.knit.columns} paragraphs, mostly the ones that differ`,
  ].filter(Boolean);
  room.hidden = !over.length;
  room.textContent = over.length ? `There was only wool for ${over.join(', and for ')}. The maths uses them all.` : '';
  svg.innerHTML = sweater({ name: 'flat', knit: family.knit, tags, hanger: false });
  const { x, y, width, height } = svg.getBBox();
  svg.setAttribute('viewBox', [x - 8, y - 8, width + 16, height + 16].map((n) => n.toFixed(0)).join(' '));

  const copy = (id) => family.copies.find((one) => one.id === id);
  const at = (id, column) => family.knit.rows.find((row) => row.id === id)?.at[column] ?? null;

  /** What a stitch is, or why there's a hole. */
  function describe(id, column) {
    const n = at(id, column);
    const lost = family.lost.find((one) => one.column === column);
    const cut = family.cut.find((one) => one.column === column);
    const owner = family.knit.rows.findLast((row) => row.at[column] !== null);
    const text = n === null ? texts[owner.id][owner.at[column]] : texts[id][n];
    let note = '';
    if (lost?.kind === 'paragraph') note = `Lost. ${lost.by ?? 'Somebody'} wrote it${weekday(lost.saved, zone)}, and the final never saw it.${lost.gone ? ' Then somebody saved over it.' : ''}`;
    else if (cut) note = `Cut${copy(cut.by)?.by ? ` by ${copy(cut.by).by}` : ''}${weekday(copy(cut.by)?.saved, zone)}. It stays cut.`;
    else if (lost) note = `${lost.by ?? 'Somebody'} rewrote it${weekday(lost.saved, zone)}, and the final never saw that.`;
    return { where: n === null ? `${tags[id]} hasn’t got this one` : `${tags[id]}, paragraph ${n + 1}`, text, note, hole: n === null };
  }

  care.innerHTML = `<div aria-live="polite"></div>${WASHING}`;
  const label = care.firstElementChild;
  let here;
  function tell(stitch) {
    if (!stitch || stitch === here) return;
    here = stitch;
    mark(svg, [stitch]);
    const { where, text, note, hole } = describe(rowOf(stitch), Number(stitch.dataset.column));
    label.innerHTML = `<p class="fibre">${safe(where)}</p><blockquote${hole ? ' class="missing"' : ''}>${safe(text)}</blockquote>${note && `<p>${safe(note)}</p>`}`;
  }

  // Row names are escaped in the drawing, so they're looked up by place, not by text.
  const rows = [...svg.querySelectorAll('[data-row]')];
  const shown = family.knit.rows.slice(-rows.length);
  const rowOf = (stitch) => shown[rows.indexOf(stitch.closest('[data-row]'))].id;
  const point = (event) => tell(event.target.closest?.('[data-column]'));
  svg.onpointermove = point;
  svg.onpointerdown = point;
  svg.onkeydown = (event) => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key];
    if (!step) return;
    event.preventDefault();
    const grid = rows.map((row) => [...row.querySelectorAll('[data-column]')]);
    const r = here ? rows.indexOf(here.closest('[data-row]')) : -step[0];
    const c = here ? grid[r].indexOf(here) : -step[1];
    tell(grid[(r + step[0] + grid.length) % grid.length][(c + step[1] + grid[0].length) % grid[0].length]);
  };

  // It opens on the best thing in there: a paragraph nobody but its writer has ever seen.
  const [find] = [...family.lost, ...family.cut];
  const row = find && rows[shown.findIndex(({ id }) => id === (find.from ?? find.stillIn[0]))];
  tell(row?.querySelector(`[data-column="${find.column}"]`) ?? svg.querySelector('[data-column]'));

  // The tree. Twins are the same page twice, so they get no branch of their own.
  const words = ({ wrote, cut, changed, added, apart }) => [
    apart && 'grew out of something that isn’t here any more',
    wrote > 0 && `wrote ${wrote} word${wrote === 1 ? '' : 's'}`,
    cut > 0 && `cut ${cut} paragraph${cut === 1 ? '' : 's'}`,
    !wrote && !cut && !apart && (changed || added) && 'moved things about',
  ].filter(Boolean).join(', ');
  const branch = (from) => {
    const kids = family.tree.filter((one) => one.from === from && !copy(one.id).twinOf);
    if (!kids.length) return '';
    return `<ul>${kids.map((one) => {
      const twins = family.copies.filter(({ twinOf }) => twinOf === one.id).length;
      const does = [copy(one.id).by, from !== null && words(one), twins && (twins === 1 ? 'has a twin' : `has ${twins} twins`)].filter(Boolean).join(', ');
      return `<li${one.id === family.final ? ' class="final"' : ''}><b>${safe(tags[one.id])}</b> <span>${safe(does)}</span>${branch(one.id)}</li>`;
    }).join('')}</ul>`;
  };
  tree.innerHTML = branch(null);
}
