import assert from 'node:assert/strict';
import { searchEngine } from '../js/search.js';
import { DIRECTIONS } from '../js/storage.js';

// Simulate a cold offline load without the external Fuse script.
globalThis.window = {};
searchEngine.init([
  { id: 'prefix', ipc: ['341'], bns: '12' },
  { id: 'reverse', ipc: '96', bns: '34' },
  { id: 'forward', ipc: ['34'], bns: '3(5)', title: 'Common intention' },
  { id: 'other', ipc: '302', bns: '103' }
]);
const ids = query => searchEngine.search(query).map(item => item.id);
for (const query of ['34', '३४', '৩৪']) {
  assert.deepEqual(ids(query), ['forward', 'reverse', 'prefix']);
}
assert.deepEqual(ids('৩০২'), ['other']);
assert.deepEqual(ids('धारा'), []);
assert.deepEqual(ids('§'), []);
assert.deepEqual(ids('COMMON'), ['forward']);
searchEngine.setDirection(DIRECTIONS.BNS_TO_IPC);
assert.deepEqual(ids('34'), ['reverse', 'forward', 'prefix']);
console.log('Multilingual search checks passed.');
