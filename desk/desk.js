// Your private desk. The same show as the public page, about your own folder, and here the buttons do something.
import { mend } from './mend.js';
import { createPlayer, finish, orIsIt, putBackIn, writeDiary } from './player.js';

const $ = (selector) => document.querySelector(selector);
const day = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

/** Asks the agent something. A refusal comes back as words for a person. */
async function call(path, body) {
  const reply = await fetch(`api/${path}`, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    .catch(() => { throw new Error('I can’t reach the Sprite just now.'); });
  const answer = await reply.json().catch(() => ({}));
  if (!reply.ok) throw new Error(answer.error ?? 'Something went wrong.');
  return answer;
}

const element = (name, words, more = {}) => Object.assign(document.createElement(name), { textContent: words }, more);

/** Runs something from a button, which can't be pressed twice meanwhile. */
const press = (button, does, trouble) => {
  button.onclick = async (event) => {
    event.preventDefault();
    button.disabled = true;
    await does().catch((error) => { trouble.textContent = error.message; });
    button.disabled = false;
  };
};

// ---------------------------------------------------------------- the show

let put; // what became of the lost paragraphs: { name, left, count } or { error }

const player = createPlayer({
  uncover: () => { $('.poster').hidden = true; },
  bug: ({ made }) => `Your folder, ${day.format(new Date(made))}. Only you can see this page.`,
  async onAsk({ lost, show, skipped }) {
    // There has been a newer show about these copies, so this one can't change anything any more.
    const said = ({ key }) => show.answers[key] === 'in';
    if (show.newer) return { in: lost.filter(said).map(({ key }) => key), out: lost.filter((one) => !said(one)).map(({ key }) => key) };
    const picks = await mend($('.show'), { lost, show, skipped });
    put = call(`episodes/${show.number}/put-back`, picks).then((answer) => ({ ...answer, count: picks.in.length }), (error) => ({ error: error.message }));
    return picks;
  },
  async onEnd(show) {
    if (show.newer) {
      finish({
        heading: 'This one’s a repeat',
        what: 'There’s been a newer show about these copies since. That’s the one to answer.',
        buttons: [['Watch the newer one', () => watch(show.newer)], ['See the evidence', '#evidence']],
        aside: '',
      });
      return;
    }
    const { name, left, count, error } = await put ?? {};
    const final = show.family.copies.find(({ id }) => id === show.family.final).name;
    finish({
      heading: error ? 'That didn’t go in' : name ?? 'The final has left the building',
      what: error ?? (name ? `It’s in ${show.folder}, next to the others. It’s ${putBackIn(final, count)}, and ${final} itself hasn’t been touched.`
        : `It’s ${final}. Nothing was put back into it.${left ? ` There’s still a ${left} from last time. I can’t delete files, so that one’s up to you.` : ''}`),
      buttons: [['Watch it again', () => watch(show.number)], ['See the evidence', '#evidence'], ['Did I get it wrong?', '#wrong']],
      aside: '',
    });
    await refresh();
  },
});

async function watch(number) {
  const show = await fetchShow(number);
  put = undefined;
  about(show);
  player.play(show);
}

/** Fetches a show, with where its voices are. */
const fetchShow = async (number) => ({ base: `api/episodes/${number}/`, ...await call(`episodes/${number}/episode.json`) });

/** The part of the desk under the show that is about this one show. */
function about(show) {
  $('.evidence').hidden = false;
  if (show.newer) $('.wrong').hidden = true;
  else orIsIt(show, async (id) => watch((await call(`episodes/${show.number}/overrule`, { id })).number));
}

// ---------------------------------------------------------------- the rest of the desk

async function refresh() {
  const { box, folder, episodes, diary } = await call('desk');
  const looked = diary.findLast(({ did }) => did === 'looked');
  $('#now').textContent = box === 'restricted' ? 'This Sprite isn’t allowed to use Box. You can change that in the Sprites dashboard.'
    : box !== 'connected' ? 'Box isn’t connected yet, so there’s nothing to look at. You can connect it in the Sprites dashboard.'
    : !folder ? 'Choose the Box folder with your versions in it, a bit further down.'
    : `I’m watching ${folder}. ${looked ? `I last looked on ${day.format(new Date(looked.at))}.` : 'I haven’t looked yet.'}`;
  $('#watching').textContent = folder ? `${folder}. I look every fifteen minutes.` : 'None yet.';
  $('#choose').textContent = folder ? 'Choose another folder' : 'Choose a folder';
  $('#latest').disabled = !episodes.length;
  $('#look').disabled = !folder || box !== 'connected';
  $('#choose').disabled = box !== 'connected';
  press($('#latest'), () => watch(episodes[0].number), $('#now'));

  $('.guide .none').hidden = episodes.length > 0;
  $('.guide ul').replaceChildren(...episodes.map(({ number, made, family, final, lost, answered, newer }) => {
    const line = document.createElement('li');
    const button = element('button', 'Watch');
    const waiting = lost - answered;
    press(button, () => watch(number), $('#now'));
    line.append(element('b', final), element('span', ` was the final, out of ${family} copies. ${newer ? 'There’s been a newer show since.' : !lost ? 'Nothing was lost.' : waiting ? `${waiting} lost paragraph${waiting > 1 ? 's are' : ' is'} waiting for you.` : 'You’ve dealt with what was lost.'}`), element('small', day.format(new Date(made))), button);
    return line;
  }));
  writeDiary(diary);
  return episodes[0]?.number;
}

press($('#look'), async () => {
  $('#now').textContent = 'Looking. This takes a minute if there’s something new.';
  const { news } = await call('look', {});
  await refresh();
  if (news.length) await watch(news.at(-1));
  else $('#now').textContent = 'I’ve looked. Nobody has touched anything.';
}, $('#now'));

// ---------------------------------------------------------------- choosing a folder

async function openFolder(trail) {
  const { folders } = await call(`folders?in=${trail.at(-1).id}`);
  $('.where').textContent = trail.map(({ name }) => name).join(' / ');
  const up = trail.length > 1 ? [element('li', '')] : [];
  up[0]?.append(element('button', 'Back', { onclick: () => openFolder(trail.slice(0, -1)) }));
  $('.picker ul').replaceChildren(...up, ...folders.map((folder) => {
    const line = element('li', '');
    const [open, choose] = [element('button', folder.name), element('button', 'Watch this one')];
    press(open, () => openFolder([...trail, folder]), $('.where'));
    press(choose, async () => {
      await call('folder', folder);
      $('.picker').hidden = true;
      await refresh();
    }, $('.where'));
    line.append(open, choose);
    return line;
  }), ...(folders.length ? [] : [element('li', 'There are no folders in here.')]));
}
press($('#choose'), async () => {
  $('.picker').hidden = false;
  await openFolder([{ id: '0', name: 'Your Box' }]);
}, $('#watching'));

// Until there's a show of your own, Monty stands there by himself.
try {
  const latest = await refresh();
  if (latest) {
    const show = await fetchShow(latest);
    about(show);
    player.pose(show);
  }
} catch (error) {
  $('#now').textContent = error.message;
}
