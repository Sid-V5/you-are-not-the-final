// What the agent wrote in its diary, in words for a person.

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
  'put back': ({ count }) => (count ? `Put ${count === 1 ? 'a lost paragraph' : `${count} lost paragraphs`} back in, because you said so.` : 'You said no, so nothing went back in.'),
  'slept badly': ({ why }) => `Slept badly. ${why ?? ''}`.trim(),
};

export const told = (entry) => DID[entry.did]?.(entry) ?? '';
