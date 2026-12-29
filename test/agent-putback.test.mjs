// Putting lost paragraphs back, and overruling the verdict. Nobody else's file is ever written over.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { test } from 'node:test';
import { putBack } from '../lib/agent.mjs';
import { copyFile, readAnswers, readRecord, sha1, withLock, writeJson } from '../lib/store.mjs';
import { BASE, docx, engine, home, LOST, MAIN, nameOf, notice, textsIn } from './agent-fakes.mjs';

const OURS = 'THE ACTUAL FINAL.docx';

/** A home that has had its first look, with the keys of its lost paragraphs. */
async function looked(t, more = {}) {
  const h = await home(t, { ...await notice(), ...more });
  assert.deepEqual((await h.look()).news, [1]);
  const show = await h.episode(1);
  return { ...h, show, keys: show.family.lost.map(({ key }) => key) };
}

const versions = (h, name) => h.file(name).versions.length;
const snapshot = (h) => Object.fromEntries(h.names().map((name) => [name, `${sha1(h.file(name).bytes)} v${versions(h, name)}`]));

test('the lost paragraphs go into a file of our own, and yours are not touched', async (t) => {
  const h = await looked(t);
  const before = snapshot(h);
  assert.deepEqual(await h.putBack(1, h.keys), { name: OURS });
  const after = snapshot(h);
  delete after[OURS];
  assert.deepEqual(after, before);
  const text = await textsIn(h.file(OURS).bytes);
  for (const line of [...BASE, ...MAIN, LOST]) assert.ok(text.includes(line), line);
  assert.deepEqual(await readAnswers(h.paths), { [h.keys[0]]: 'in' });
  assert.equal((await h.diary()).at(-1).did, 'put back');

  // Our own file is not one of yours: nothing is new.
  assert.deepEqual((await h.look()).news, []);
  assert.equal((await h.diary()).at(-1).note, 'Nothing new.');
});

test('a second go is a new version of our file, even after a new look', async (t) => {
  const h = await looked(t);
  await h.putBack(1, h.keys);
  await h.look();
  assert.deepEqual(await h.putBack(1, h.keys), { name: OURS });
  assert.equal(versions(h, OURS), 2);
  assert.equal(h.names().length, 4);
});

test('somebody else has the name: ours becomes (2), then (3)', async (t) => {
  const mine = await docx(['This one is entirely my own work and nobody should write over it ever.']);
  const other = await docx(['A completely different note about the bins that go out on a Tuesday.']);
  const h = await looked(t, { [OURS]: mine, 'the actual final (2).docx': other });
  assert.deepEqual(await h.putBack(1, h.keys), { name: 'THE ACTUAL FINAL (3).docx' });
  assert.equal(sha1(h.file(OURS).bytes), sha1(mine));
  assert.equal(versions(h, OURS), 1);
  assert.equal(versions(h, 'the actual final (2).docx'), 1);
});

test('once you have worked on our file it is yours: read like any other, never written over', async (t) => {
  const h = await looked(t);
  await h.putBack(1, h.keys);
  const worked = await docx([...BASE, ...MAIN, LOST, 'I have now been through this and it is finally finished, I promise you.'], { day: 20 });
  h.put(OURS, worked);
  assert.deepEqual((await h.look()).news, [2]);
  const show = await h.episode(2);
  assert.equal(nameOf(show, show.family.final), OURS);

  const more = await docx([...BASE, 'Somebody has to bring a ladder for the bunting on the Friday night.'], { by: 'Al', day: 25 });
  h.put('Ladder.docx', more);
  await h.look();
  const third = await h.episode(3);
  const { name } = await h.putBack(3, third.family.lost.map(({ key }) => key));
  assert.equal(name, 'THE ACTUAL FINAL (2).docx');
  assert.equal(sha1(h.file(OURS).bytes), sha1(worked));
});

test('a change made between our check and our upload is not written over', async (t) => {
  const h = await looked(t);
  await h.putBack(1, h.keys);
  const theirs = await docx(['Typed in while the agent was busy uploading its own new version of this.']);
  let done = false;
  h.pretend.trouble = ({ method, path }) => {
    if (method === 'POST' && /\/upload\/files\/\d+\/content/.test(path) && !done) {
      done = true;
      h.put(OURS, theirs);
    }
  };
  assert.deepEqual(await h.putBack(1, h.keys), { name: 'THE ACTUAL FINAL (2).docx' });
  assert.equal(sha1(h.file(OURS).bytes), sha1(theirs));
});

test('if we stop between uploading and writing it down, the file is still known to be ours', async (t) => {
  const h = await looked(t);
  h.pretend.trouble = ({ method, path }) => (method === 'POST' && path.includes('/upload/') ? 'cut' : undefined);
  await assert.rejects(h.putBack(1, h.keys), /Box stopped answering/);
  assert.ok(h.file(OURS), 'the upload itself arrived');
  assert.deepEqual(await readAnswers(h.paths), {}, 'and nothing is claimed');
  assert.deepEqual((await readRecord(h.paths)).ours, {});

  h.pretend.trouble = () => undefined;
  assert.deepEqual((await h.look()).news, [], 'it is not mistaken for one of yours');
  assert.deepEqual(await h.putBack(1, h.keys), { name: OURS });
  assert.equal(h.names().length, 4);
});

test('an answer to an old show cannot undo a newer one', async (t) => {
  const h = await looked(t);
  await h.putBack(1, h.keys);
  const added = 'The mayor is now coming after all, so somebody has to find the good chair for the front row.';
  h.put('Fete v2.docx', await docx([...BASE, ...MAIN, added], { by: 'Tom', day: 9 }));
  assert.deepEqual((await h.look()).news, [2]);
  assert.deepEqual(await h.putBack(2, h.keys), { name: OURS });
  const before = snapshot(h);
  await assert.rejects(h.putBack(1, h.keys), /newer show about these copies/);
  assert.deepEqual(snapshot(h), before);
  const text = await textsIn(h.file(OURS).bytes);
  for (const line of [added, LOST]) assert.ok(text.includes(line), line);
});

test('nothing goes into a final that somebody has worked on since the show, and a new show is held', async (t) => {
  const h = await looked(t);
  const added = 'The mayor is now coming after all, so somebody has to find the good chair for the front row.';
  h.put('Fete v2.docx', await docx([...BASE, ...MAIN, added], { by: 'Tom', day: 9 }));
  const before = snapshot(h);
  await assert.rejects(h.putBack(1, h.keys), /worked on Fete v2\.docx since that show.*made show 2/);
  assert.deepEqual(snapshot(h), before);
  assert.deepEqual(await readAnswers(h.paths), {}, 'and nothing is claimed');

  // Show 2 was already held from the updated folder, and approving it includes the newer work.
  const show2 = await h.episode(2);
  await h.putBack(2, show2.family.lost.map(({ key }) => key));
  assert.ok((await textsIn(h.file(OURS).bytes)).includes(added));

  h.pretend.box.remove(h.file('Fete v2.docx').id);
  await assert.rejects(h.putBack(2, show2.family.lost.map(({ key }) => key)), /Fete v2\.docx has gone from the folder/);
});

test('adding a newer draft or re-saving a copy before approving writes nothing and holds a new show', async (t) => {
  const h = await looked(t);
  const newer = 'The village brass band has requested four extra chairs near the cider stall.';
  h.put('Fete v3.docx', await docx([...BASE, ...MAIN, newer], { by: 'Vera', day: 8 }));
  const before = snapshot(h);
  await assert.rejects(h.putBack(1, h.keys), /Fete v3\.docx turned up in the folder.*made show 2/);
  assert.deepEqual(snapshot(h), before);
  const show2 = await h.episode(2);
  await h.putBack(2, show2.family.lost.map(({ key }) => key));
  const text = await textsIn(h.file(OURS).bytes);
  assert.ok(text.includes(newer));
  assert.ok(text.includes(LOST));
});

test('restoring an older version of THE ACTUAL FINAL.docx is never overwritten', async (t) => {
  const h = await looked(t);
  await h.putBack(1, h.keys);
  const v1 = Buffer.from(h.file(OURS).bytes);
  // Put back again -> version 2 of our file
  await h.putBack(1, h.keys);
  assert.equal(versions(h, OURS), 2);
  // User restores version 1 bytes (creates Box version 3 with a new etag/version id)
  h.put(OURS, v1);
  assert.equal(versions(h, OURS), 3);
  // Approving show 1 must NOT overwrite the user's restored file: refuses stale folder and holds show 2.
  await assert.rejects(h.putBack(1, h.keys), /THE ACTUAL FINAL\.docx turned up.*made show 2/);
  assert.equal(versions(h, OURS), 3, 'restored file stays untouched');
  // Even after a new lost paragraph arrives and show 3 is approved, our restored file is STILL never overwritten.
  h.put('Extra.docx', await docx([...BASE, 'Bring a spare umbrella because the weather forecast is looking grim.'], { by: 'Al', day: 15 }));
  assert.deepEqual((await h.look()).news, [3]);
  const s3 = await h.episode(3);
  assert.deepEqual(await h.putBack(3, s3.family.lost.map(({ key }) => key)), { name: 'THE ACTUAL FINAL (2).docx' });
  assert.equal(versions(h, OURS), 3);
});

test('a file edited and changed back between looks is noticed by Box version id', async (t) => {
  const orig = await docx([...BASE, ...MAIN], { by: 'Tom', day: 3, sat: [1, 2] });
  const middle = await docx([...BASE, ...MAIN, 'Nadia typed this extra paragraph before someone restored the old file.'], { by: 'Nadia', day: 4, sat: [1, 2, 3] });
  const h = await home(t, {
    'Fete.docx': await docx(BASE, { day: 2, sat: [1] }),
    'Fete v2.docx': orig,
  }, { keeps: true });
  assert.deepEqual((await h.look()).news, [1]);
  // Between polls: edited to `middle`, then reverted back to identical `orig` bytes.
  h.put('Fete v2.docx', middle);
  h.put('Fete v2.docx', orig);
  const res = await h.look();
  assert.deepEqual(res.news, [2], 'version id change was noticed despite identical sha1');
  const show2 = await h.episode(2);
  assert.ok(show2.family.lost.some(({ text }) => text.includes('Nadia typed this extra paragraph')));
});

test('approving identical boilerplate in one family does not carry into an unrelated family', async (t) => {
  const shared = 'Please bring your own folding chair because the hall is short this year.';
  const menu = ['Soup of the day is leek and potato with a warm roll from the bakery.', 'The pie is steak and ale and comes with mash and a great deal of gravy.'];
  const h = await home(t, {
    ...await notice(),
    'Fete_side.docx': await docx([...BASE, shared], { by: 'Al', day: 5 }),
    'Menu.docx': await docx(menu, { day: 2 }),
    'Menu a.docx': await docx([...menu, shared], { by: 'Bea', day: 3 }),
    'Menu b.docx': await docx([...menu, 'We are very sorry but the fish has been taken off until further notice.', 'Coffee is served in the lounge and the mints are on the house tonight.'], { day: 4 }),
  });
  assert.deepEqual((await h.look()).news, [1, 2]);
  const s1 = await h.episode(1);
  const s2 = await h.episode(2);
  const k1 = s1.family.lost.find(({ text }) => text === shared).key;
  const k2 = s2.family.lost.find(({ text }) => text === shared).key;
  assert.notEqual(k1, k2, 'keys are scoped to their family');
  await h.putBack(1, [k1]);
  const answers = await readAnswers(h.paths);
  assert.equal(answers[k1], 'in');
  assert.equal(answers[k2], undefined);
});

test('a copy that somebody made of our file is theirs, whatever it is called', async (t) => {
  const h = await looked(t);
  await h.putBack(1, h.keys);
  const theirs = 'THE ACTUAL FINAL (4).docx';
  h.put(theirs, h.file(OURS).bytes);
  h.pretend.box.remove(h.file(OURS).id);
  // Dropping a copy before approving rejects stale show 1 without touching theirs.
  await assert.rejects(h.putBack(1, h.keys), /THE ACTUAL FINAL \(4\)\.docx turned up/);
  assert.equal(versions(h, theirs), 1);
  // After a new branch turns up and a fresh show is approved, theirs is still never overwritten.
  h.put('Extra.docx', await docx([...BASE, 'Remember to lock the back gate once the catering van has left.'], { by: 'Bea', day: 18 }));
  await h.look();
  const latest = await h.episode((await h.diary()).findLast(({ did }) => did === 'made').number);
  assert.deepEqual(await h.putBack(latest.number, latest.family.lost.map(({ key }) => key)), { name: OURS });
  assert.equal(versions(h, theirs), 1);
});

test('two files that could be the one we lost track of: both are left alone', async (t) => {
  const h = await looked(t);
  h.pretend.trouble = ({ method, path }) => (method === 'POST' && path.includes('/upload/') ? 'cut' : undefined);
  await assert.rejects(h.putBack(1, h.keys), /Box stopped answering/);
  h.pretend.trouble = () => undefined;
  h.put('THE ACTUAL FINAL (2).docx', h.file(OURS).bytes);
  assert.deepEqual(await h.putBack(1, h.keys), { name: 'THE ACTUAL FINAL (3).docx' });
  assert.deepEqual([OURS, 'THE ACTUAL FINAL (2).docx'].map((name) => versions(h, name)), [1, 1]);
});

test('another family gets another file', async (t) => {
  const menu = ['Soup of the day is leek and potato with a warm roll from the bakery.', 'The pie is steak and ale and comes with mash and a great deal of gravy.'];
  const h = await home(t, {
    ...await notice(),
    'Menu.docx': await docx(menu, { day: 2 }),
    'Menu a.docx': await docx([...menu, 'Pudding is a treacle sponge and there is custard for anybody who asks.'], { day: 3 }),
    'Menu b.docx': await docx([...menu, 'We are very sorry but the fish has been taken off until further notice.', 'Coffee is served in the lounge and the mints are on the house tonight.'], { day: 4 }),
  });
  await h.look();
  const keys = async (n) => (await h.episode(n)).family.lost.map(({ key }) => key);
  assert.equal((await h.putBack(1, await keys(1))).name, OURS);
  assert.equal((await h.putBack(2, await keys(2))).name, 'THE ACTUAL FINAL (2).docx');
  assert.equal((await h.putBack(1, await keys(1))).name, OURS);
  assert.equal(versions(h, OURS), 2);
});

test('leaving a paragraph out is remembered, writes nothing and makes no new show', async (t) => {
  const h = await looked(t);
  assert.deepEqual(await h.putBack(1, [], { out: h.keys }), { name: null });
  assert.equal(h.file(OURS), undefined);
  assert.deepEqual(await readAnswers(h.paths), { [h.keys[0]]: 'out' });

  // The copy that had it goes away: with the paragraph refused, that changes nothing worth a show.
  h.pretend.box.remove(h.file('Fete_final_REAL.docx').id);
  assert.deepEqual((await h.look()).news, []);
});

test('changing your mind about all of it: the file from last time is still there, and you are told', async (t) => {
  const h = await looked(t);
  await h.putBack(1, h.keys);
  const before = snapshot(h);
  assert.deepEqual(await h.putBack(1, [], { out: h.keys }), { name: null, left: OURS });
  assert.deepEqual(snapshot(h), before);
  h.pretend.box.remove(h.file(OURS).id);
  assert.deepEqual(await h.putBack(1, [], { out: h.keys }), { name: null });
});

test('bad requests are refused plainly', async (t) => {
  const h = await looked(t);
  await assert.rejects(h.putBack(9, h.keys), /no show with that number/);
  await assert.rejects(h.putBack('1', h.keys), /no show with that number/);
  await assert.rejects(h.putBack(1, ['nonsense']), /not in that show/);
  await assert.rejects(h.putBack(1, h.keys, { out: h.keys }), /not in that show/);
  await assert.rejects(h.putBack(1, 'all'), /not in that show/);
  await assert.rejects(h.putBack(1, h.keys, { out: [{}] }), /not in that show/);
  await assert.rejects(h.putBack(1, h.keys, { box: null }), /Box is not connected/);
  await assert.rejects(putBack({ paths: h.paths, episode: 1, picks: h.keys, box: h.kit.box, engine: { ...engine, rescue: () => { throw new Error('x'); } } }), /Something went wrong/);

  await writeJson(h.paths.settings, { folder: h.pretend.box.addFolder('Other'), name: 'Other' });
  await assert.rejects(h.putBack(1, h.keys), /isn't being watched now/);
  assert.deepEqual(await readAnswers(h.paths), {});

});

test('a copy that got damaged here is fetched from Box again', async (t) => {
  const h = await looked(t);
  await writeFile(copyFile(h.paths, h.show.family.final, h.show.files[h.show.family.final]), 'half of it');
  await h.putBack(1, h.keys);
  assert.ok((await textsIn(h.file(OURS).bytes)).includes(LOST));
});

test('a button waits its turn, and gives up with a plain word', async (t) => {
  const h = await looked(t);
  await withLock(h.paths, async () => {
    await assert.rejects(h.putBack(1, h.keys, { wait: 0 }), /still looking/);
    await assert.rejects(h.overrule(1, h.show.family.copies[0].id, { wait: 0 }), /still looking/);
  });
  const [first, second] = await Promise.all([h.putBack(1, h.keys), h.putBack(1, h.keys)]);
  assert.deepEqual([first.name, second.name], [OURS, OURS]);
  assert.equal(h.names().length, 4);
});

test('overruling makes a new show with your copy as the final, and it stays that way', async (t) => {
  const h = await looked(t);
  const id = (name) => h.show.family.copies.find((copy) => copy.name === name).id;
  assert.deepEqual(await h.overrule(1, id('Fete_final_REAL.docx')), { number: 2 });
  const show = await h.episode(2);
  assert.equal(show.family.final, id('Fete_final_REAL.docx'));
  assert.equal(show.overruled, show.family.final);
  assert.equal(show.kind, 'rehearsal');
  assert.equal(show.family.lost.length, 3);

  // A twin turns up: the same verdict, so no show, and your word still stands.
  h.put('Copy of Fete.docx', await docx(BASE, { day: 2 }));
  assert.deepEqual((await h.look()).news, []);

  // A new side paragraph is news, and the show still has your final.
  h.put('Fete (mum).docx', await docx([...BASE, 'Please bring your own mug because last year forty two walked home.'], { by: 'Mum', day: 6 }));
  assert.deepEqual((await h.look()).news, [3]);
  assert.equal((await h.episode(3)).family.final, id('Fete_final_REAL.docx'));

  // Somebody carries on writing from your copy: the engine decides again.
  h.put('Fete onwards.docx', await docx([...BASE, LOST, 'The urn takes nearly an hour to boil so fill it first thing please.'], { by: 'Nadia', day: 12 }));
  assert.deepEqual((await h.look()).news, [4]);
  const last = await h.episode(4);
  assert.notEqual(last.family.final, id('Fete_final_REAL.docx'));
  assert.equal(last.overruled, undefined);
});

test('an overruled copy that you then change is judged afresh', async (t) => {
  const h = await looked(t);
  const id = h.show.family.copies.find((copy) => copy.name === 'Fete_final_REAL.docx').id;
  await h.overrule(1, id);
  h.put('Fete_final_REAL.docx', await docx([...BASE, 'I take it all back, the key to the urn is with the vicar as usual.'], { by: 'Nadia', day: 14 }));
  assert.deepEqual((await h.look()).news, [3]);
  assert.equal((await h.episode(3)).overruled, undefined);
});

test('overruling something that is not there is refused', async (t) => {
  const h = await looked(t);
  await assert.rejects(h.overrule(7, 'x'), /no show with that number/);
  await assert.rejects(h.overrule(1, '../../etc'), /not in this show/);
  await assert.rejects(h.overrule(1, undefined), /not in this show/);
  const { id } = h.show.family.copies[0];
  await writeFile(copyFile(h.paths, id, h.show.files[id]), 'gone bad');
  await assert.rejects(h.overrule(1, id), /no longer here/);
  assert.equal((await readFile(h.paths.diary, 'utf8')).includes('gone bad'), false);
});
