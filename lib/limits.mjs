// Daily limits for public Sprite endpoints, for everyone together and for each visitor.
// Counts reset at midnight in California, matching Google's free Gemini quota.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const CAPS = { roast: 200 };
export const EACH = { roast: 25 };

/** One visitor: an IPv4 address or, for IPv6, the /64 network prefix. */
export function visitorOf(address) {
  if (!address?.includes(':')) return address || undefined;
  const groups = address.toLowerCase().split('::')[0].split(':');
  return [...groups, '0', '0', '0', '0'].slice(0, 4).join(':');
}

/**
 * `file` stores the day's global count across restarts. Fail-closed if unreadable/unwritable so the
 * open internet cannot burn through free quota silently.
 */
export function createLimits({ file, caps = CAPS, each = EACH, now = Date.now }) {
  const today = () => new Date(now()).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
  let visitors = { day: today(), used: new Map() };

  function read() {
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8'));
      return saved.day === today() ? saved : { day: today() };
    } catch (error) {
      return error.code === 'ENOENT' ? { day: today() } : { day: today(), ...caps };
    }
  }

  function usedBy(visitor, kind) {
    if (visitors.day !== today()) visitors = { day: today(), used: new Map() };
    return visitors.used.get(`${kind} ${visitor}`) ?? 0;
  }

  /** How many calls are left today for this visitor. */
  function left(kind, visitor) {
    const all = caps[kind] - (read()[kind] ?? 0);
    const own = visitor ? each[kind] - usedBy(visitor, kind) : all;
    return Math.max(0, Math.min(all, own));
  }

  /** Uses one call and reports whether it was allowed. */
  function take(kind, visitor) {
    if (!left(kind, visitor)) return false;
    const used = read();
    used[kind] = (used[kind] ?? 0) + 1;
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.part`, JSON.stringify(used));
      renameSync(`${file}.part`, file);
    } catch {
      return false;
    }
    if (visitor) visitors.used.set(`${kind} ${visitor}`, usedBy(visitor, kind) + 1);
    return true;
  }

  return { left, take };
}
