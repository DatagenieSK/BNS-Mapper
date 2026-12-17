import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dailyQuestions, dayNumber, mergeBookmarks, codes } from '../js/study.js';
import { i18n, SUPPORTED_LANGS } from '../js/i18n.js';
import { searchEngine } from '../js/search.js';

const json = path => JSON.parse(readFileSync(new URL('../data/' + path + '.json', import.meta.url)));
const sections = json('chapters').flatMap(ch => json('chapters/' + ch.file.replace('.json', '')));
const ids = ['bns-1', 'bns-103'];
const backup = { format: 'bns-bookmarks-v1', ids };
assert.deepEqual(mergeBookmarks(backup, ['bns-1'], sections), ids);
assert.throws(() => mergeBookmarks({ ...backup, ids: ['unknown'] }, ids, sections));
assert.throws(() => mergeBookmarks({ ...backup, format: 'other' }, ids, sections));
assert.deepEqual(codes(json('bnss_sections')[0]), ['CrPC', 'BNSS']);
assert.deepEqual(codes(json('bsa_sections')[0]), ['IEA', 'BSA']);

const today = dayNumber(new Date(2026, 11, 31, 23, 59));
assert.equal(dayNumber(new Date(2027, 0, 1)), today + 1);
const quiz = dailyQuestions(sections, today);
assert.deepEqual(dailyQuestions(sections, today), quiz);
assert.notDeepEqual(dailyQuestions(sections, today + 1), quiz);
assert.equal(new Set(quiz.map(q => q.answer.id)).size, 3);
for (const q of quiz) {
  assert(q.options.includes(q.answer));
  assert.equal(new Set(q.options).size, 4);
}

globalThis.window = {};
searchEngine.init(sections);
searchEngine.setGlossary(json('glossary'));
for (const term of ['हत्या', 'হত্যা', 'খুন', 'murder', '૩૦૨', '௩௦௨', '౩౦౨']) {
  assert(searchEngine.search(term).some(s => s.id === 'bns-103'), term);
}
for (const lang of SUPPORTED_LANGS) {
  i18n.bundles[lang] = json('i18n/' + lang);
  i18n.lang = lang;
  for (const label of ['Daily quiz', 'Save note', 'Print comparison', 'Download bookmarks',
    'Share QR code', 'Page Not Found (404)', 'Showing 1-10 of 358 sections']) {
    assert.equal(i18n.text(label) === label, lang === 'en', lang + ' ' + label);
  }
  assert.equal(i18n.text('BNS § 103'), 'BNS § 103');
}
assert.deepEqual(i18n.getStats().locales, SUPPORTED_LANGS);
console.log('Study tools, search and language tests passed.');

