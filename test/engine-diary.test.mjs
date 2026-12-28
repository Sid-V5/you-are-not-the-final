// The diary has to say what really happened.
import assert from 'node:assert/strict';
import test from 'node:test';
import { told } from '../web/diary.js';

test('the diary says whether anything went back in', () => {
  assert.equal(told({ did: 'put back', count: 0 }), 'You said no, so nothing went back in.');
  assert.equal(told({ did: 'put back', count: 1 }), 'Put a lost paragraph back in, because you said so.');
  assert.equal(told({ did: 'put back', count: 3 }), 'Put 3 lost paragraphs back in, because you said so.');
});

test('and how often it looked', () => {
  assert.equal(told({ did: 'looked', files: 1 }), 'Looked at 1 file.');
  assert.equal(told({ did: 'looked', times: 7, took: 5200 }), 'Looked 7 times, 5 seconds in all.');
  assert.equal(told({ did: 'looked', files: 9, over: 1 }), 'Looked at 9 files. Somebody had saved over one of them, so I kept what was in it.');
  assert.equal(told({ did: 'something new' }), '');
});
