// What the agent keeps, and the lock that lets only one look happen at a time.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lockName } from '../lib/store.mjs';

test('the lock has a kind of name that each system can listen on', () => {
  const names = Object.fromEntries(['linux', 'darwin', 'win32'].map((system) => [system, lockName('/home/show', system)]));
  assert.match(names.linux, /^\0not-the-final-[0-9a-f]{16}$/);
  assert.match(names.darwin, /^\/.*\/not-the-final-[0-9a-f]{16}\.sock$/);
  assert.match(names.win32, /^\\\\\.\\pipe\\not-the-final-[0-9a-f]{16}$/);
  assert.notEqual(lockName('/home/show'), lockName('/home/other'));
});
