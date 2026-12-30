// Lines up every copy's paragraphs, so that each one can be followed from copy to copy like a thread.
// The family's lost and cut paragraphs are read off this, and the show draws it as a sweater.

/**
 * One thread per paragraph, in reading order. `thread.in[r]` is where the paragraph is in row r: { at, wording }.
 * Each row is a copy, oldest first: { wordings, parent: row number or null, was: from align() }.
 */
export function threadsOf(rows, { alike, relatives }) {
  const threads = [];
  const byRow = rows.map(() => []); // which thread each paragraph of each row belongs to
  const holding = new Map(); // which threads have had a wording

  rows.forEach((row, r) => {
    const mine = byRow[r];
    row.wordings.forEach((_, at) => { if (row.was[at] !== undefined) mine[at] = byRow[row.parent][row.was[at]]; });
    const taken = new Set(mine);
    const free = (wording) => holding.get(wording)?.find((one) => !taken.has(one));

    row.wordings.forEach((wording, at) => {
      // New to this copy, but maybe pasted in from a cousin, or brought back after a cut.
      if (!mine[at] && wording.words.length >= 4) {
        const before = free(wording) ? wording : [...relatives(wording)].find((other) => free(other) && alike(wording, other));
        mine[at] = before && free(before);
      }
      if (!mine[at]) {
        mine[at] = { in: [] };
        threads.splice(at ? threads.indexOf(mine[at - 1]) + 1 : 0, 0, mine[at]);
      }
      taken.add(mine[at]);
      mine[at].in[r] = { at, wording };
      if (!holding.has(wording)) holding.set(wording, []);
      if (!holding.get(wording).includes(mine[at])) holding.get(wording).push(mine[at]);
    });
  });
  return { threads, byRow };
}

/**
 * The sweater: a row for each copy and a column for each paragraph. A stitch's colour is the number of the row
 * where that wording first appeared, and null is a hole. `at` is the number of the paragraph behind each stitch.
 */
export function knit(ids, threads, isLost, isCut) {
  const columns = (wanted) => threads.flatMap((thread, column) => (wanted(thread) ? [column] : []));
  const first = threads.map((thread) => {
    const seen = new Map();
    thread.in.forEach((stitch, r) => { if (!seen.has(stitch.wording)) seen.set(stitch.wording, r); });
    return seen;
  });
  return {
    columns: threads.length,
    rows: ids.map((id, r) => ({
      id,
      stitches: threads.map((thread, c) => (thread.in[r] ? first[c].get(thread.in[r].wording) : null)),
      at: threads.map((thread) => thread.in[r]?.at ?? null),
    })),
    lost: columns(isLost),
    cut: columns(isCut),
  };
}
