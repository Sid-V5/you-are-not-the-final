// The stage with its buttons, as both pages use it: the public one, and your private desk.
import { layOut } from './evidence.js';
import * as sound from './sound.js';
import { createStage } from './stage.js';

const $ = (selector) => document.querySelector(selector);
const ZOOM = 640; // into the television

/** onAsk and onEnd are the stage's. `bug` gives the small print for a show: what it is and when it was made. `uncover` takes away what's in front of the stage. */
export function createPlayer({ onAsk, onEnd, bug, uncover }) {
  const stage = createStage($('.stage'), {
    onAsk,
    onEnd(show) {
      $('.controls').hidden = true;
      onEnd(show);
    },
  });

  function put(show) {
    $('.bug').textContent = bug(show);
    layOut({ svg: $('.pullover'), care: $('.care'), tree: $('.branches') }, show);
  }

  let hasty; // Skip was pressed before the show had started
  $('#skip').onclick = () => {
    hasty = true;
    stage.skip();
  };
  $('#sound').onclick = ({ currentTarget: button }) => {
    const on = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', on);
    button.textContent = on ? 'Sound is on' : 'Sound is off';
    sound.setSound(on);
  };

  return {
    /** As it looks before the show. `screen` is the part of the stage that can be seen, if that isn't all of it. */
    pose(show, screen) {
      stage.pose(show, screen);
      put(show);
    },
    frame: stage.frame,
    async play(show) {
      hasty = false;
      sound.wake();
      put(show);
      $('.after').hidden = true;
      $('.ask')?.remove();
      $('.controls').hidden = false;
      $('.show').scrollIntoView({ block: 'start' });
      $('#skip').focus({ preventScroll: true });
      await Promise.all([uncover(ZOOM), stage.open(ZOOM)]);
      stage.play(show);
      if (hasty) stage.skip();
    },
  };
}

/** The panel at the end of a show. `buttons` are [words, what it does] or [words, address]; the first is the big one. */
export function finish({ heading, what, buttons, aside }) {
  const box = $('.after');
  box.innerHTML = '<h2></h2><p class="what"></p><div class="after-buttons"></div><p class="aside" role="status"></p>';
  box.querySelector('h2').textContent = heading;
  box.querySelector('.what').textContent = what;
  box.querySelector('.aside').textContent = aside;
  const trouble = (error) => { box.querySelector('.aside').textContent = error.message; };
  box.querySelector('.after-buttons').append(...buttons.filter(Boolean).map(([words, does], i) => {
    const button = document.createElement(typeof does === 'string' ? 'a' : 'button');
    button.textContent = words;
    button.className = i ? 'button' : 'big button';
    if (typeof does === 'string') button.href = does;
    else button.onclick = async () => { await Promise.resolve().then(does).catch(trouble); };
    return button;
  }));
  box.hidden = false;
  box.querySelector('.button').focus({ preventScroll: true });
}

/** "Did I get it wrong?" lists the other copies. `overrule` puts on a new show with the one you pick as the final. */
export function orIsIt({ family }, overrule) {
  const form = $('.wrong');
  const [list, button, trouble] = ['select', 'button', '[role=status]'].map((one) => form.querySelector(one));
  const others = family.copies.filter(({ id, twinOf, gone }) => id !== family.final && !twinOf && !gone);
  list.replaceChildren(...others.map(({ id, name }) => Object.assign(document.createElement('option'), { value: id, textContent: name })));
  form.hidden = !others.length;
  trouble.textContent = '';
  form.onsubmit = async (event) => {
    event.preventDefault();
    button.disabled = true;
    await Promise.resolve(list.value).then(overrule).catch((error) => { trouble.textContent = error.message; });
    button.disabled = false;
  };
}

/** "3 seconds", "4 minutes" */
function howLong(ms) {
  const [n, unit] = ms < 90e3 ? [Math.max(1, Math.round(ms / 1e3)), 'second'] : ms < 90 * 60e3 ? [Math.round(ms / 60e3), 'minute'] : [Math.round(ms / 3600e3), 'hour'];
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
}

const DID = {
  looked: ({ files, note, times, took, over }) => [
    times ? `Looked ${times} times${took ? `, ${howLong(took)} in all` : ''}.` : `Looked at ${files} file${files === 1 ? '' : 's'}.`,
    over && `Somebody had saved over ${over > 1 ? `${over} of them` : 'one of them'}, so I kept what was in ${over > 1 ? 'them' : 'it'}.`,
    note,
  ].filter(Boolean).join(' '),
  made: ({ number }) => `Made show ${number}.`,
  'put back': ({ count }) => `Put ${count === 1 ? 'a lost paragraph' : 'the lost paragraphs'} back.`,
  'slept badly': ({ why }) => `Slept badly. ${why ?? ''}`.trim(),
};
const when = new Intl.DateTimeFormat('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });

/** The agent's diary. It comes oldest first, and is shown the other way up. */
export function writeDiary(entries) {
  $('.diary ul').replaceChildren(...entries.slice(-6).reverse().map((entry) => {
    const [line, time, words] = ['li', 'time', 'span'].map((name) => document.createElement(name));
    time.textContent = when.format(new Date(entry.at));
    words.textContent = ` ${DID[entry.did]?.(entry) ?? ''}`;
    line.append(time, words);
    return line;
  }));
  $('.diary').hidden = !entries.length;
}
