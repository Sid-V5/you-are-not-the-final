// Asks Gemini for one JSON object. It keeps under 15 calls a minute and waits out busy spells.
// Errors carry a short reason only: never a key, the prompt or the reply.
export const MODEL = 'gemini-flash-lite-latest';

export class ThinkError extends Error {
  /** why: 'blocked' | 'empty' | 'cut off' | 'rubbish' | 'refused' | 'busy' */
  constructor(why, detail = '') {
    super(`The model ${{ refused: 'call was refused', busy: 'is busy' }[why] ?? `reply was ${why}`}${detail}`);
    this.why = why;
  }
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** How long to wait before trying again: what the service asked for, or longer each time. */
async function pause(reply, attempt, step) {
  const body = await reply?.json().catch(() => null);
  const asked = reply?.headers.get('retry-after')
    ?? body?.error?.details?.find((d) => d.retryDelay)?.retryDelay?.replace('s', '');
  const seconds = Number.parseFloat(asked);
  return Number.isFinite(seconds) ? Math.min(seconds, 30) * 1000 : step * 2 ** attempt;
}

/** Digs the object out of a generateContent reply, or says why there isn't one. */
export function readReply(body) {
  if (body?.promptFeedback?.blockReason) throw new ThinkError('blocked');
  const candidate = body?.candidates?.[0];
  const finish = candidate?.finishReason;
  if (finish === 'MAX_TOKENS') throw new ThinkError('cut off');
  if (finish && finish !== 'STOP') throw new ThinkError('blocked');
  const text = (candidate?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('').trim();
  if (!text) throw new ThinkError('empty');
  let value;
  try {
    value = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    throw new ThinkError('rubbish');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ThinkError('rubbish');
  return value;
}

/**
 * base is the Gemini connector's address. think.calls counts the requests sent, and think.pretend
 * is true once a reply has come from the stand-in in tools/pretend.
 * gap is the least time between two requests, in milliseconds.
 */
export function createThinker({ base, headers = {}, model = MODEL, gap = 4100, tries = 4, timeout = 30000, backoff = 2000 }) {
  const root = base.replace(/\/+$/, '').replace(/\/v1beta$/, '');
  const url = `${root}/v1beta/models/${encodeURIComponent(model.replace(/^models\//, ''))}:generateContent`;
  let free = 0;

  async function turn() {
    const at = Math.max(Date.now(), free);
    free = at + gap;
    if (at > Date.now()) await sleep(at - Date.now());
  }

  async function send(body) {
    for (let attempt = 0; ; attempt++) {
      await turn();
      think.calls++;
      const reply = await fetch(url, {
        method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(timeout),
        headers: { ...headers, 'content-type': 'application/json' },
      }).catch(() => null);
      think.pretend ||= !!reply?.headers.has('x-pretend');
      if (reply?.ok) return reply.json().catch(() => { throw new ThinkError('rubbish'); });
      const passing = !reply || reply.status === 429 || reply.status >= 500;
      if (!passing) throw new ThinkError('refused', ` (${reply.status})`);
      if (attempt + 1 >= tries) throw new ThinkError('busy', reply ? ` (${reply.status})` : ' (no answer)');
      await sleep(await pause(reply, attempt, backoff));
    }
  }

  /** schema is JSON Schema, with lower-case type names. */
  async function think({ system, prompt, schema, max = 4000 }) {
    return readReply(await send(JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, maxOutputTokens: max },
    })));
  }
  think.calls = 0;
  think.model = model;
  think.pretend = false;
  return think;
}
