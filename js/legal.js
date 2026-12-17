import { i18n } from './i18n.js';
import { escapeHtml, safeStorageGet, safeStorageSet } from './utils.js';
import { review } from './review.js';

const receipt = 'bns_mapper_notice';
const repo = 'https://github.com/DatagenieSK/BNS-Mapper';
const policy = {
  disclaimer: ['title', 'independent', 'advice', 'accuracy', 'saving', 'draft'],
  privacy: ['privacy', 'unsafe', 'local', 'host'],
  terms: ['terms', 'usage', 'rights', 'licence'],
  corrections: ['report', 'public', 'private', 'unsafe'],
  sources: ['sources', 'scope', 'licence']
};

export function legalText(key) {
  return i18n.t('legal_' + key);
}

// Explicit keys keep legal notices separate from automatic UI phrase matching.
export function notice(key, tag = 'span') {
  return `<${tag} translate="no" data-i18n="legal_${key}">${escapeHtml(legalText(key))}</${tag}>`;
}

function link(href, label) {
  return `<a href="${href}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`;
}

export function sectionNotice(item) {
  const exception = ['bns-106', 'ipc-304a'].includes(item.id);
  return `<aside class="law-note" role="note">
    ${notice('summary', 'strong')} · ${notice('pending')}
    ${item.audit ? `<p>${notice('extract')} · ${link(review.savings.split('#')[0] + '#page=' + item.audit.gazette_page, 'BNS §' + Number(item.bns[0]) + ' · ' + item.audit.gazette_page)} · ${item.audit.comparison_pages.map(page => link(review.portal + '#page=' + page, 'BPR&D · ' + page)).join(' ')}</p>` : ''}
    ${exception ? notice('exception', 'p') + link(review.order, 'S.O. 850(E)') + link(review.section106, 'BNS §106') : ''}
    <a href="#/sources">${notice('history')}</a>
  </aside>`;
}

export function clearStudyData(local, session) {
  for (const store of [local, session]) {
    for (let i = store.length - 1; i >= 0; i--) {
      const key = store.key(i);
      if (key?.startsWith('bns_mapper_')) store.removeItem(key);
    }
  }
}

function privacyActions(root) {
  const erase = root.querySelector('#erase-study');
  erase.onclick = () => {
    if (!window.confirm(legalText('confirm'))) return;
    try {
      clearStudyData(window.localStorage, window.sessionStorage);
      // Remove any in-memory state as well. Leave public offline assets intact.
      window.alert(legalText('deleted'));
      location.reload();
    } catch {
      root.querySelector('[role=status]').textContent = legalText('failed');
    }
  };
}

function historyBlock() {
  return `<section class="law-note">
    ${notice('history', 'h2')}
    <p><time>2024-02-23</time> · ${link(review.order, 'S.O. 850(E)')} · 2024-07-01</p>
    ${notice('exception', 'p')}
    <p>${link(review.savings, 'BNS §358')} · ${notice('saving')}</p>
    <p>${notice('current')} <time>${review.checked}</time></p>
    ${notice('scope', 'p')}
    <div class="law-links">${link(review.portal, 'BPR&D · IPC ↔ BNS')} ${link('https://egazette.gov.in/', 'eGazette')}
      ${link(repo + '/blob/main/DATA-SOURCES.md', notice('updates'))}
      ${link('./data/review-register.json', 'BNS · JSON')}
      ${link(repo + '/blob/main/NOTICE.md', notice('sources'))}
    </div>
  </section>`;
}

export function registerPolicies(router, root) {
  for (const [path, [heading, ...paragraphs]] of Object.entries(policy)) {
    router.addRoute('#/' + path, () => {
      document.title = legalText(heading) + ' — BNS Mapper';
      root.innerHTML = `<article class="law-page">
        <nav class="law-links">${Object.entries(policy).map(([key, [title]]) =>
          `<a href="#/${key}" ${path === key ? 'aria-current="page"' : ''}>${notice(title)}</a>`).join('')}</nav>
        ${notice(heading, 'h1')}
        ${paragraphs.map(k => notice(k, 'p')).join('')}
        ${['disclaimer', 'sources'].includes(path) ? historyBlock() : ''}
        ${path === 'privacy' ? `<p>${link('https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages', 'GitHub Pages')}</p>
          <button id="erase-study" class="btn btn-outline">${notice('erase')}</button><p role="status"></p>` : ''}
        ${path === 'corrections' ? `<div class="law-links">
          ${link(repo + '/issues/new?template=correction_removal.md', notice('issue'))}
          ${link('https://docs.github.com/en/site-policy/content-removal-policies/github-private-information-removal-policy', notice('github'))}
          ${link('https://docs.github.com/en/site-policy/content-removal-policies/dmca-takedown-policy', 'GitHub · DMCA')}
        </div>` : ''}
        <div class="law-links law-bottom"><a href="#/">← ${escapeHtml(i18n.t('btn_back_search'))}</a>
          <button class="btn btn-outline" data-show-notice>${notice('again')}</button></div>
      </article>`;
      if (path === 'privacy') privacyActions(root);
    });
  }
}

export function initNotice(base = '') {
  const dialog = document.createElement('dialog');
  dialog.className = 'law-dialog';
  dialog.id = 'law-dialog';
  dialog.setAttribute('aria-labelledby', 'law-heading');
  dialog.innerHTML = `
    <div class="law-top"><strong>BNS Mapper</strong><select id="notice-lang" data-i18n-aria="lang_label"></select></div>
    <h2 id="law-heading">${notice('welcome')}</h2>
    ${notice('independent', 'p')}${notice('advice', 'p')}
    <div class="law-note">${notice('brief', 'strong')}${notice('unsafe', 'p')}</div>
    <p class="law-draft">${notice('draft')}</p>
    <div class="law-links"><a href="${base}#/disclaimer">${notice('title')}</a>
      <a href="${base}#/privacy">${notice('privacy')}</a>
      <a href="${base}#/terms">${notice('terms')}</a></div>
    <button id="notice-continue" type="button">${notice('continue')}</button>`;
  document.body.append(dialog);
  const select = dialog.querySelector('select');
  select.innerHTML = document.getElementById('ui-lang-select').innerHTML;
  select.onchange = () => i18n.setLang(select.value);
  const open = () => {
    select.value = i18n.getLang();
    select.setAttribute('aria-label', i18n.t('lang_label'));
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  };
  dialog.querySelector('#notice-continue').onclick = () => {
    safeStorageSet(receipt, review.version);
    dialog.close();
  };
  dialog.querySelectorAll('a').forEach(a => a.onclick = () => dialog.close());
  document.addEventListener('click', e => {
    if (e.target.closest('[data-show-notice]')) open();
  });
  const stale = Date.now() >= Date.parse(review.next);
  if (stale) document.querySelectorAll('[data-review-overdue]').forEach(el => el.hidden = false);
  const path = location.hash.split('?')[0].slice(2);
  if (!Object.hasOwn(policy, path) && safeStorageGet(receipt) !== review.version) open();
}
