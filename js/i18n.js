/**
 * Lightweight Internationalization (i18n) Module for BNS Mapper
 * Supports English (en), Hindi (hi), and Bengali (bn) for UI labels and glossary.
 * Statutory BNS text remains authoritative in English/Gazette.
 */

const LANG_KEY = 'bns_mapper_lang';
export const SUPPORTED_LANGS = ['en', 'hi', 'bn'];

class I18nManager {
  constructor() {
    this.lang = 'en';
    this.bundles = { en: {}, hi: {}, bn: {} };
    this.loaded = false;
  }

  async init() {
    this.lang = this.getStoredLang();
    document.documentElement.lang = this.lang;

    const results = await Promise.all(
      SUPPORTED_LANGS.map(l =>
        fetch(`./data/i18n/${l}.json`)
          .then(r => (r.ok ? r.json() : {}))
          .catch(() => ({}))
      )
    );

    SUPPORTED_LANGS.forEach((l, idx) => {
      this.bundles[l] = results[idx] || {};
    });
    this.loaded = true;
    this.applyDomTranslations();
  }

  getStoredLang() {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (SUPPORTED_LANGS.includes(saved)) return saved;
    } catch (e) {}
    return 'en';
  }

  getLang() {
    return this.lang;
  }

  setLang(lang) {
    if (!SUPPORTED_LANGS.includes(lang)) return;
    this.lang = lang;
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch (e) {}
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
    const hiKeys = Object.keys(this.bundles.hi || {}).filter(k => this.bundles.hi[k]);
    const bnKeys = Object.keys(this.bundles.bn || {}).filter(k => this.bundles.bn[k]);
    return {
      totalKeys: enKeys.length,
      hiTranslated: hiKeys.length,
      bnTranslated: bnKeys.length
    };
  }

  applyDomTranslations() {
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      if (key) el.textContent = this.t(key, el.textContent);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (key) el.setAttribute('placeholder', this.t(key, el.getAttribute('placeholder') || ''));
    });

    const langSelect = document.getElementById('ui-lang-select');
    if (langSelect && langSelect.value !== this.lang) {
      langSelect.value = this.lang;
    }
  }
}

export const i18n = new I18nManager();
