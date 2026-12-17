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
  assert.deepEqual(ids(query), ['forward']);
}
assert.deepEqual(ids('৩০২'), ['other']);
assert.deepEqual(ids('धारा'), []);
assert.deepEqual(ids('§'), []);
assert.deepEqual(ids('COMMON'), ['forward']);
searchEngine.setDirection(DIRECTIONS.BNS_TO_IPC);
assert.deepEqual(ids('34'), ['reverse']);
console.log('Multilingual search checks passed.');

import fs from 'node:fs';
const load = name => JSON.parse(fs.readFileSync(new URL('../data/'+name+'.json',import.meta.url)));
const sections = load('chapters').flatMap(c=>load('chapters/'+c.file.slice(0,-5)));
searchEngine.init(sections,load('bnss_sections'),load('bsa_sections'));
for (const section of sections) {
  assert.deepEqual(ids('BNS '+section.bns),[section.id]);
  for (const num of section.ipc.filter(n=>n!=='None')) assert(ids('IPC '+num).includes(section.id),num);
}
for (const q of ['IPC 302','BNS 103','Section 302','302','103(1)','§302','धारा ३०२','ধারা ৩০২','பிரிவு ௩௦௨','సెక్షన్ ౩౦౨','कलम ३०२','કલમ ૩૦૨']) {
  assert.deepEqual(ids(q),['bns-103'],q);
}
for (const q of ['999','BNS 359','IPC 999','BNS 103-100','302, xyz']) assert.deepEqual(ids(q),[],q);
assert.deepEqual(ids('302, 420'),['bns-103','bns-318']);
assert.deepEqual(ids('BNS 100–110'),Array.from({length:11},(_,i)=>'bns-'+(100+i)));
assert.deepEqual(ids('CrPC 41, BNSS 35, IEA 3, BSA 2'),['crpc-41','iea-3']);
assert.deepEqual(ids('376A'),['bns-66']);
for (const q of ['fraud','धोखाधड़ी','প্রতারণা','மோசடி','మోసం','फसवणूक','છેતરપિંડી']) assert(ids(q).includes('bns-318'),q);
assert(searchEngine.search('arrest',{scope:'all'}).some(i=>i.id==='crpc-41'));
assert.equal(searchEngine.search('IPC 302',{filterChange:'new'}).length,0);
console.log('All chapter citations, statute pairs, lists, ranges and invalid references passed.');
assert.equal(searchEngine.lookup('BNS 103(2)').clause.suffix,'(2)');
assert.deepEqual(ids('BNS 103(99)'),[]);
assert.deepEqual(ids('BNS 106(2)'),['bns-106']);
assert(!searchEngine.lookup('BNS 106(2)').clause);
