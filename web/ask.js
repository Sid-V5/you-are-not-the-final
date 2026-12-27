// The card where you decide which lost paragraphs go back in. Nothing goes back without this.
import { safe } from './cast.js';

const weekday = (iso, timeZone) => (iso ? ` on ${new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone }).format(new Date(iso))}` : '');
function about({ kind, by, saved, was, gone }, zone) {
  const who = `${by ?? 'Somebody'} wrote this${weekday(saved, zone)}`;
  if (kind !== 'paragraph') return `${who}, instead of: “${was}”`;
  return gone ? `${who}. Then somebody saved over it.` : `${who}, and nobody else has it.`;
}

/** Asks about the lost paragraphs. Your answers from last time are filled in, if there are any. Gives { in: [key], out: [key] }. */
export function ask(root, { lost, show: { zone, answers = {} } }) {
  const form = document.createElement('form');
  form.className = 'ask';
  form.innerHTML = `<h2>${lost.length > 1 ? 'Do these go back in?' : 'Does this go back in?'}</h2>
    <div class="lost">${lost.map((one) => `<label><input type="checkbox" value="${safe(one.key)}"${answers[one.key] === 'out' ? '' : ' checked'}>
      <span><q>${safe(one.text)}</q><small>${safe(about(one, zone))}${(one.same ?? null) === null ? '' : ' It may already be there in other words.'}</small></span></label>`).join('')}</div>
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
