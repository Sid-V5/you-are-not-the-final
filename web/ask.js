// The card where you decide which lost paragraphs go back in. Nothing goes back without this.
import { safe } from './cast.js';

const day = (iso) => (iso ? ` on ${new Intl.DateTimeFormat('en-GB', { weekday: 'long' }).format(new Date(iso))}` : '');
const about = ({ kind, by, saved, was }) => {
  const who = `${by ?? 'Somebody'} wrote this${day(saved)}`;
  return kind === 'paragraph' ? `${who}, and nobody else has it.` : `${who}, instead of: “${was}”`;
};

/** `answers` are what you said last time, if you did. Gives { in: [key], out: [key] }. */
export function ask(root, lost, answers = {}) {
  const form = document.createElement('form');
  form.className = 'ask';
  form.innerHTML = `<h2>${lost.length > 1 ? 'Do these go back in?' : 'Does this go back in?'}</h2>
    <div class="lost">${lost.map((one) => `<label><input type="checkbox" value="${safe(one.key)}"${answers[one.key] === 'out' ? '' : ' checked'}>
      <span><q>${safe(one.text)}</q><small>${safe(about(one))}${(one.same ?? null) === null ? '' : ' It may already be there in other words.'}</small></span></label>`).join('')}</div>
    <button class="big"></button>
    <p>They go in as tracked changes, so you can still say no in Word.</p>`;
  const boxes = [...form.querySelectorAll('input')];
  const button = form.querySelector('button');
  const count = () => {
    const ticked = boxes.filter(({ checked }) => checked).length;
    button.textContent = !ticked ? (lost.length > 1 ? 'Leave them out' : 'Leave it out')
      : ticked < lost.length ? `Put ${ticked === 1 ? 'one' : 'these'} back in` : lost.length > 1 ? 'Put them back in' : 'Put it back in';
  };
  form.addEventListener('change', count);
  count();
  root.append(form);
  button.focus({ preventScroll: true });
  return new Promise((done) => {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      form.remove();
      const keys = (wanted) => boxes.filter(({ checked }) => checked === wanted).map(({ value }) => value);
      done({ in: keys(true), out: keys(false) });
    });
  });
}
