// The stage with its buttons, as both pages use it: the public one, and your private desk.
import { told } from './diary.js';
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
    layOut({ svg: $('.pullover'), care: $('.care'), tree: $('.branches'), room: $('.room') }, show);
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

/** "Document1.docx, with 2 paragraphs put back as tracked changes" */
export const putBackIn = (name, count) => `${name}, with ${count > 1 ? `${count} paragraphs put back as tracked changes` : 'one paragraph put back as a tracked change'}`;

/** The panel at the end of a show. `buttons` are [words, what it does] or [words, address]; the first is the big one. */
export function finish({ heading, what, preview, buttons, aside }) {
  const box = $('.after');
  box.innerHTML = '<h2></h2><p class="what"></p><div class="after-preview" hidden></div><div class="after-buttons"></div><p class="aside" role="status"></p>';
  box.querySelector('h2').textContent = heading;
  box.querySelector('.what').textContent = what;
  const shown = box.querySelector('.after-preview');
  if (preview) {
    shown.hidden = false;
    shown.replaceChildren(preview);
  }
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

const when = new Intl.DateTimeFormat('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });

/** The agent's diary. It comes oldest first, and is shown the other way up. */
export function writeDiary(entries) {
  $('.diary ul').replaceChildren(...entries.slice(-6).reverse().map((entry) => {
    const [line, time, words] = ['li', 'time', 'span'].map((name) => document.createElement(name));
    time.textContent = when.format(new Date(entry.at));
    words.textContent = ` ${told(entry)}`;
    line.append(time, words);
    return line;
  }));
  $('.diary').hidden = !entries.length;
}
