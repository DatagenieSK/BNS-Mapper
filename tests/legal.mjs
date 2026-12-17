import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { clearStudyData, sectionNotice } from '../js/legal.js';
import { SUPPORTED_LANGS, i18n } from '../js/i18n.js';
import { review } from '../js/review.js';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const data = p => JSON.parse(read('data/' + p + '.json'));
const sections = data('chapters').flatMap(ch => data('chapters/' + ch.file.slice(0, -5)));
const target = sections.find(s => s.id === 'bns-106');
assert.equal(target.punishment.imprisonment_max_months, 60);
assert(target.punishment.variants.every(v => v.label.startsWith('106(1)')));
assert(!/10 years|ten years/i.test(JSON.stringify(target)));
assert(!/>(In Force|Repealed)</.test(read('js/ui.js')));
for (const question of data('quiz_scenarios').filter(q => JSON.stringify(q).includes('106(2)'))) {
  assert.match(question.explanation, /excluded.*2024/);
}
const now = new Date().toISOString().slice(0, 10);
for (const row of [...sections, ...data('bnss_sections'), ...data('bsa_sections')]) {
  if (!row.verified) continue;
  assert(row.verified_at && row.verified_at <= now, row.id);
  const source = new URL(row.verification_url);
  assert(source.protocol === 'https:' && /\.(gov|nic)\.in$/.test(source.hostname), row.id);
}
for (const lang of SUPPORTED_LANGS) {
  i18n.bundles[lang] = data('i18n/' + lang);
  i18n.lang = lang;
  const notice = sectionNotice(target);
  assert(notice.includes(i18n.t('legal_exception')));
  for (const key of Object.keys(i18n.bundles.en).filter(k => k.startsWith('legal_'))) {
    assert(i18n.bundles[lang][key]?.trim(), lang + ' ' + key);
    if (lang !== 'en') assert.notEqual(i18n.t(key), i18n.bundles.en[key], lang + ' ' + key);
  }
}
const store = () => ({
  keys: ['other_app', 'bns_mapper_note_bns-106', 'bns_mapper_lang', 'bns_mapper_notice'],
  get length() { return this.keys.length; },
  key(i) { return this.keys[i]; },
  removeItem(key) { this.keys.splice(this.keys.indexOf(key), 1); }
});
const a = store(), b = store();
clearStudyData(a, b);
assert.deepEqual(a.keys, ['other_app']);
assert.deepEqual(b.keys, ['other_app']);
assert(Date.parse(review.next) > Date.parse(review.checked));
assert(Date.parse(review.next) - Date.parse(review.checked) <= 31 * 86400000);
if (process.argv.includes('--check-dates')) {
  assert(review.checked <= now && now < review.next, 'Manual review due. Check the Gazette, update DATA-SOURCES.md and js/review.js after review.');
}
console.log('Legal notices, 106(2), review metadata and scoped deletion passed.');
