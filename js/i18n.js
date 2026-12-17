/**
 * Lightweight Internationalization (i18n) Module for BNS Mapper
 * Seven interface locales. Glossary content has separate language availability.
 * Statutory BNS text remains authoritative in English/Gazette.
 */

import { safeStorageGet, safeStorageSet } from './utils.js';

const LANG_KEY = 'bns_mapper_lang';
export const SUPPORTED_LANGS = ['en', 'hi', 'bn', 'ta', 'te', 'mr', 'gu'];

class I18nManager {
  constructor() {
    this.lang = 'en';
    this.bundles = {};
    this.originals = new WeakMap();
    this.loaded = false;
  }

  async init() {
    this.lang = this.getStoredLang();
    document.documentElement.lang = this.lang;

    const results = await Promise.all(
      SUPPORTED_LANGS.map(l =>
        fetch(new URL(`../data/i18n/${l}.json`, import.meta.url))
          .then(r => (r.ok ? r.json() : {}))
          .catch(() => ({}))
      )
    );

    SUPPORTED_LANGS.forEach((l, idx) => {
      this.bundles[l] = results[idx] || {};
    });
    if (!this.bundles[this.lang]?.nav_search) {
      this.lang = 'en';
      document.documentElement.lang = 'en';
    }
    this.loaded = true;
    this.watchLabels();
    this.applyDomTranslations();
  }

  getStoredLang() {
    const saved = safeStorageGet(LANG_KEY, 'en');
    return SUPPORTED_LANGS.includes(saved) ? saved : 'en';
  }

  getLang() {
    return this.lang;
  }

  setLang(lang) {
    if (!SUPPORTED_LANGS.includes(lang)) return;
    if (!this.bundles[lang]?.nav_search) lang = 'en';
    this.lang = lang;
    document.documentElement.lang = lang;
    safeStorageSet(LANG_KEY, lang);
    this.applyDomTranslations();
    window.dispatchEvent(new CustomEvent('language-changed', { detail: { lang } }));
  }

  t(key, fallback = '') {
    const active = this.bundles[this.lang] || {};
    const en = this.bundles.en || {};
    return active[key] || en[key] || fallback || key;
  }

  getStats() {
    const enKeys = Object.keys(this.bundles.en || {});
    return {
      totalKeys: enKeys.length,
      locales: SUPPORTED_LANGS.filter(l => enKeys.every(k => this.bundles[l]?.[k]))
    };
  }

  // Exact UI phrases only. Preserve surrounding shortcut icons and numeric counters.
  text(value) {
    if (this.lang === 'en' || !value) return value;
    const bundle = this.bundles[this.lang];
    const phrase = value.trim().replace(/\s+/g, ' ');
    if (!/[a-zA-Z]/.test(phrase)) return value;
    const direct = bundle['@' + phrase];
    if (direct) return value.replace(value.trim(), () => direct);
    const tr = key => bundle['@' + key] || key;
    // Only match known interface templates. Dynamic legal titles remain unchanged.
    const patterns = [
      [/^Maximum Punishment Distribution \(First (\d+) Matching Sections\)$/, (_, n) =>
        tr('Maximum Punishment Distribution') + ' · ' + tr('First') + ' ' + n + ' ' + tr('Matching Sections')],
      [/^(\d+) yrs – (.+)$/, (_, n, limit) =>
        n + ' ' + tr('years') + ' – ' + (limit.startsWith('Death') ? tr('Death or life') + ' (25+)' : limit.replace('yrs', tr('years')))],
      [/^Go to (next|previous|last) page(.*)$/, (_, dir, rest) =>
        tr('Go to ' + dir + ' page') + rest.replace('Page', tr('Page'))],
      [/^Enter page number from 1 to (\d+)$/, (_, n) => tr('Enter page number') + ' (1–' + n + ')'],
      [/^(BNS|IPC) Section (.+)$/, (_, code, rest) => code + ' ' + tr('Section') + ' ' + rest],
      [/^(.+) \(ss\. ([\d-]+)\)$/, (_, title, range) => tr(title) + ' (§ ' + range + ')'],
      [/^Added (\d+) related sections to Compare Mode$/, (_, n) => tr('Added related sections to Compare Mode') + ' · ' + n],
      [/^(Showing(?: Chapters)?) ([\d–-]+) of (\d+)(?: (.+))?$/, (_, label, range, total, unit) =>
        [tr(label), range, tr('of'), total, unit && tr(unit)].filter(Boolean).join(' ')],
      [/^Load (\d+) more(.*?) \(?(\d+) remaining\)?$/, (_, n, unit, left) =>
        tr('Load more') + ' ' + n + ' (' + left + ' ' + tr('remaining') + ')'],
      [/^✓ All (\d+) (.+) displayed$/, (_, n, unit) =>
        '✓ ' + tr('All') + ' ' + n + ' ' + tr(unit) + ' ' + tr('displayed')],
      [/^(Step|QUESTION) (\d+) (?:of|OF) (\d+)$/, (_, label, i, n) => tr(label) + ' ' + i + '/' + n],
      [/^(Chapter|Practice Chapter|Target Chapter|BNS Chapter) ([IVXLC]+)\b(.*)$/, (_, label, chapter, rest) =>
        tr(label) + ' ' + chapter + rest.replace(/\bSections (?=\d)/g, tr('Sections') + ' ')],
      [/^\+ View all (\d+) sections in Chapter (\w+) with pagination →$/, (_, n, ch) =>
        '+ ' + tr('View all') + ' ' + n + ' ' + tr('sections in Chapter') + ' ' + ch + ' →'],
      [/^(← )?(Prev|Next): § (.+)$/, (_, arrow, label, num) => (arrow || '') + tr(label) + ': § ' + num],
      [/^(Score|Case Scenario|Active Statute|Mapping direction): (.+)$/, (_, label, rest) => tr(label) + ': ' + tr(rest)],
      [/^(Navigated to|Bookmark section|Go to page|Card promoted to Box) (.+)$/, (_, label, rest) => tr(label) + ' ' + tr(rest)],
      [/^Your custom study list saved locally on this browser \((\d+) sections bookmarked\).$/, (_, n) =>
        tr('Your study list is saved in this browser.') + ' (' + n + ')'],
      [/^Page (\d+) of (\d+), showing (.+) of (\d+) (.+)$/, (_, page, pages, range, total, unit) =>
        tr('Page') + ' ' + page + '/' + pages + ', ' + tr('Showing') + ' ' + range + '/' + total + ' ' + tr(unit)]
    ];
    for (const [pattern, render] of patterns) {
      if (pattern.test(phrase)) return value.replace(value.trim(), () => phrase.replace(pattern, render));
    }
    const parts = phrase.match(/^([^a-zA-Z]*)([a-zA-Z].*?)([\s:↗→←×…•()0-9%]*)$/);
    if (!parts) return value;
    const translated = bundle['@' + parts[2]] || bundle['@' + parts[2].replace(/^./, c => c.toUpperCase())];
    return translated ? value.replace(value.trim(), () => parts[1] + translated + parts[3]) : value;
  }

  // Keep original labels for persistent navigation and dialogs when switching languages.
  localize(node) {
    const isText = node.nodeType === Node.TEXT_NODE;
    const element = isText ? node.parentElement : node;
    if (!element || element.nodeType !== Node.ELEMENT_NODE ||
        element.closest('script, style, code, textarea, [translate=no], .law-text-content, .card-explanation, .question-prompt, .feedback-text, .explanation-text, .punishment-text, .detail-title, .card-title, .quiz-option-btn, .tag-item, #ui-lang-select option')) return;
    const saved = this.originals.get(node) || {};
    const fields = isText ? ['text'] : ['title', 'placeholder', 'aria-label'];
    for (const field of fields) {
      const value = isText ? node.data : element.getAttribute(field);
      if (!value || (isText && element.hasAttribute('data-i18n'))) continue;
      const source = saved[field]?.result === value ? saved[field].source : value;
      const result = this.text(source);
      if (result === value) continue;
      saved[field] = { source, result };
      this.originals.set(node, saved);
      if (isText) node.data = result;
      else element.setAttribute(field, result);
    }
  }

  translateTree(root) {
    this.localize(root);
    if (root.nodeType !== Node.ELEMENT_NODE) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) this.localize(walker.currentNode);
  }

  watchLabels() {
    this.observer = new MutationObserver(records => {
      if (this.lang === 'en') return;
      for (const record of records) {
        if (record.type === 'childList') {
          for (const child of record.addedNodes) if (child.isConnected) this.translateTree(child);
        } else this.localize(record.target);
      }
    });
    this.observer.observe(document.documentElement, {
      subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: ['title', 'aria-label', 'placeholder']
    });
  }


  applyDomTranslations() {
    this.translateTree(document.documentElement);
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      if (key) el.textContent = this.t(key, el.textContent);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (key) el.setAttribute('placeholder', this.t(key, el.getAttribute('placeholder') || ''));
    });

    document.querySelectorAll('[data-i18n-aria]').forEach(el => {
      el.setAttribute('aria-label', this.t(el.dataset.i18nAria, el.getAttribute('aria-label')));
    });

    document.querySelectorAll('[data-i18n-title]').forEach(el => {
      el.title = this.t(el.dataset.i18nTitle);
    });
    const langSelect = document.getElementById('ui-lang-select');
    if (langSelect && langSelect.value !== this.lang) {
      langSelect.value = this.lang;
    }
  }
}

export const i18n = new I18nManager();
