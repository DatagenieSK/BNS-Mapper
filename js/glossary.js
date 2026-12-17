/**
 * Multilingual Glossary Module (English, Hindi, Bengali)
 * Supports #/glossary page, A-Z jump, transliteration-friendly search, Web Speech TTS,
 * inline explanation term annotations with keyboard/screen-reader popovers, and quiz generators.
 */

import { i18n } from './i18n.js';
import { escapeHtml } from './utils.js';
import {
  getPageCount,
  clampPage,
  sliceArray,
  getResultSummary,
  getStoredPageSize,
  getStoredPaginationStyle,
  calculatePageForNewPageSize,
  renderPaginationHtml,
  bindPaginationEvents,
  announcePaginationChange
} from './pagination.js';

class GlossaryManager {
  constructor() {
    this.terms = [];
    this.loaded = false;
    this.router = null;
    this.voices = [];
  }

  setRouter(router) {
    this.router = router;
  }

  async ensureLoaded() {
    if (this.loaded) return this.terms;
    try {
      const res = await fetch('./data/glossary.json');
      if (res.ok) {
        const list = await res.json();
        this.init(list);
      }
    } catch (e) {
      console.warn('Could not load glossary.json:', e);
    }
    this.loaded = true;
    return this.terms;
  }

  init(termsList = []) {
    this.terms = Array.isArray(termsList) ? termsList : [];
    this.terms.sort((a, b) => (a.term_en || '').localeCompare(b.term_en || ''));
    this.loaded = true;
    this.refreshVoices();
  }

  refreshVoices() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.voices = window.speechSynthesis.getVoices() || [];
      window.speechSynthesis.onvoiceschanged = () => {
        this.voices = window.speechSynthesis.getVoices() || [];
      };
    }
  }

  hasVoiceForLang(lang) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
    const voices = window.speechSynthesis.getVoices() || this.voices || [];
    if (voices.length === 0) return false;
    const prefix = lang === 'hi' ? 'hi' : (lang === 'bn' ? 'bn' : 'en');
    return voices.some(v => v.lang && v.lang.toLowerCase().startsWith(prefix));
  }

  speak(text, lang) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const prefix = lang === 'hi' ? 'hi' : (lang === 'bn' ? 'bn' : 'en');
    const voices = window.speechSynthesis.getVoices() || this.voices || [];
    const matched = voices.find(v => v.lang && v.lang.toLowerCase().startsWith(prefix));
    if (matched) utter.voice = matched;
    utter.lang = lang === 'hi' ? 'hi-IN' : (lang === 'bn' ? 'bn-IN' : 'en-IN');
    window.speechSynthesis.speak(utter);
  }

  getAllTerms() {
    return this.terms;
  }

  getStats() {
    return {
      total: this.terms.length,
      hiReviewed: this.terms.filter(t => t.reviewed && t.reviewed.hi === true).length,
      bnReviewed: this.terms.filter(t => t.reviewed && t.reviewed.bn === true).length
    };
  }

  escapeHtml(str) {
    return escapeHtml(str);
  }

  getLocalizedTerm(entry, lang) {
    if (lang === 'hi') return (entry.term_hi && !entry.term_hi.startsWith('TODO')) ? entry.term_hi : entry.term_en;
    if (lang === 'bn') return (entry.term_bn && !entry.term_bn.startsWith('TODO')) ? entry.term_bn : entry.term_en;
    return entry.term_en;
  }

  getLocalizedDef(entry, lang) {
    if (lang === 'hi') return (entry.def_hi && !entry.def_hi.startsWith('TODO')) ? entry.def_hi : `${entry.def_en} (${i18n.text('Hindi definition pending review')})`;
    if (lang === 'bn') return (entry.def_bn && !entry.def_bn.startsWith('TODO')) ? entry.def_bn : `${entry.def_en} (${i18n.text('Bengali definition pending review')})`;
    return entry.def_en;
  }

  /**
   * Annotates section explanation text with accessible inline glossary buttons & tooltips.
   */
  annotateExplanationHtml(rawText) {
    if (!rawText) return '';
    if (!this.terms || this.terms.length === 0) return this.escapeHtml(rawText);

    const lang = i18n.getLang();
    // Sort longest term first so "culpable homicide" matches before "hurt"
    const sorted = this.terms
      .filter(t => t.term_en && t.term_en.length >= 4)
      .slice()
      .sort((a, b) => b.term_en.length - a.term_en.length);

    let html = this.escapeHtml(rawText);
    const matchedIds = new Set();

    for (const term of sorted) {
      if (matchedIds.size >= 5) break;
      const escapedTerm = term.term_en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b(${escapedTerm})\\b`, 'i');
      // Avoid matching inside already-inserted HTML tags/attributes
      const parts = html.split(/(<[^>]+>)/g);
      let replaced = false;
      for (let i = 0; i < parts.length; i += 2) {
        if (!replaced && regex.test(parts[i])) {
          const locTerm = this.escapeHtml(this.getLocalizedTerm(term, lang));
          const locDef = this.escapeHtml(this.getLocalizedDef(term, lang));
          const qEnc = encodeURIComponent(term.term_en);
          parts[i] = parts[i].replace(regex, (m) => {
            replaced = true;
            return `<span class="glossary-inline-wrap"><button type="button" class="glossary-inline-term" aria-describedby="gtip-${term.id}">${m}</button><span id="gtip-${term.id}" role="tooltip" class="glossary-inline-popover"><strong>${locTerm}</strong><span>${locDef}</span><a href="#/glossary?q=${qEnc}" class="glossary-popover-link">Open in Glossary &rarr;</a></span></span>`;
          });
        }
      }
      if (replaced) {
        matchedIds.add(term.id);
        html = parts.join('');
      }
    }

    return html;
  }

  async renderGlossaryPage(appContainer, query = {}) {
    await this.ensureLoaded();
    const requested = query.lang || i18n.getLang();
    const activeLang = ['hi', 'bn'].includes(requested) ? requested : 'en';
    const q = (query.q || '').trim();
    const letter = (query.letter || 'all').toUpperCase();
    const pageSize = query.size ? parseInt(query.size, 10) : getStoredPageSize();
    const paginationStyle = query.style || getStoredPaginationStyle();

    document.title = `${i18n.t('glossary_title', 'Multilingual Legal Glossary')} — BNS Mapper`;

    const filtered = this.terms.filter(t => {
      if (letter !== 'ALL' && !(t.term_en || '').toUpperCase().startsWith(letter)) return false;
      if (q) {
        const hay = `${t.term_en} ${t.def_en} ${t.term_hi} ${t.def_hi} ${t.term_bn} ${t.def_bn} ${t.translit || ''}`.toLowerCase();
        if (!hay.includes(q.toLowerCase())) return false;
      }
      return true;
    });

    const totalPages = getPageCount(filtered.length, pageSize);
    const currentPage = clampPage(query.page || 1, totalPages);
    const displayed = sliceArray(filtered, currentPage, pageSize, paginationStyle === 'loadMore');

    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    const voiceAvailable = this.hasVoiceForLang(activeLang);

    appContainer.innerHTML = `
      <section class="glossary-view" aria-labelledby="glossary-page-title">
        <div class="pe-header">
          <div>
            <h1 id="glossary-page-title" style="font-size: 2.1rem; margin-bottom: 6px;">
              ${this.escapeHtml(i18n.t('glossary_title', 'Multilingual Legal Glossary'))}
            </h1>
            <p style="color: var(--text-secondary); margin: 0;">
              ${this.escapeHtml(i18n.t('glossary_subtitle', 'Core BNS criminal law terms in English, Hindi (हिन्दी), and Bengali (বাংলা).'))}
            </p>
          </div>

          <div class="glossary-lang-switcher" role="group" aria-label="Glossary display language">
            <button type="button" class="filter-pill ${activeLang === 'en' ? 'active' : ''}" data-gl-lang="en">English</button>
            <button type="button" class="filter-pill ${activeLang === 'hi' ? 'active' : ''}" data-gl-lang="hi">हिन्दी</button>
            <button type="button" class="filter-pill ${activeLang === 'bn' ? 'active' : ''}" data-gl-lang="bn">বাংলা</button>
          </div>
        </div>

        <div class="pe-notice-banner" role="note">
          ${this.escapeHtml(i18n.t('authoritative_notice', 'Note: Only the interface and glossary are translated. The official BNS text is authoritative.'))}
        </div>

        <div class="pe-filter-panel">
          <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center; margin-bottom: 12px;">
            <input
              type="search"
              id="glossary-search-input"
              class="pe-select"
              style="flex: 1; min-width: 240px;"
              value="${this.escapeHtml(q)}"
              placeholder="Search in English, हिन्दी, বাংলা, or transliteration (e.g. hatya, chori, mens rea)..."
              aria-label="Search glossary terms"
            />
            <button type="button" id="glossary-reset-btn" class="btn btn-outline" style="font-size: 0.85rem;">
              ${this.escapeHtml(i18n.t('btn_reset_filters', 'Reset All Filters'))}
            </button>
          </div>

          <div class="glossary-az-bar" role="navigation" aria-label="Alphabetical A to Z filter">
            <button type="button" class="az-btn ${letter === 'ALL' ? 'active' : ''}" data-az="all">All</button>
            ${alphabet.map(ch => `
              <button type="button" class="az-btn ${letter === ch ? 'active' : ''}" data-az="${ch}">${ch}</button>
            `).join('')}
          </div>
        </div>

        <div class="results-section" aria-live="polite">
          <div class="results-meta-bar" id="glossary-results-heading">
            <span class="results-count">
              ${getResultSummary(currentPage, pageSize, filtered.length, 'terms', paginationStyle === 'loadMore')}
            </span>
          </div>

          ${filtered.length === 0 ? `
            <div class="empty-state">
              <h2>No matching glossary terms</h2>
              <p>Try another keyword or reset the A–Z filter.</p>
            </div>
          ` : `
            <div class="glossary-cards-grid page-crossfade">
              ${displayed.map(term => this.renderTermCard(term, activeLang, voiceAvailable)).join('')}
            </div>

            <div id="glossary-pagination-container">
              ${renderPaginationHtml({
                currentPage,
                totalPages,
                totalItems: filtered.length,
                pageSize,
                paginationStyle,
                itemLabel: 'terms'
              })}
            </div>
          `}
        </div>
      </section>
    `;

    this.bindGlossaryEvents(filtered, activeLang, currentPage, totalPages, pageSize);
  }

  renderTermCard(term, activeLang, voiceAvailable) {
    const needsReview = activeLang !== 'en' && (!term.reviewed || term.reviewed[activeLang] !== true);
    const primaryTerm = this.getLocalizedTerm(term, activeLang);
    const primaryDef = this.getLocalizedDef(term, activeLang);
    const issueUrl = `https://github.com/DatagenieSK/BNS-Mapper/issues/new?template=glossary_correction.md&title=${encodeURIComponent(`glossary(review): Correction for ${term.id}`)}`;

    return `
      <article class="glossary-card" data-term-id="${this.escapeHtml(term.id)}">
        <div class="glossary-card-top">
          <div>
            <h2 class="glossary-term-heading">${this.escapeHtml(primaryTerm)}</h2>
            ${activeLang !== 'en' ? `<div class="glossary-en-sub">English: ${this.escapeHtml(term.term_en)}</div>` : ''}
          </div>
          <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
            ${needsReview ? `<span class="badge badge-unverified" style="font-size: 0.72rem;">${this.escapeHtml(i18n.t('glossary_needs_review', 'Needs review'))}</span>` : ''}
            ${voiceAvailable ? `
              <button type="button" class="btn btn-outline glossary-tts-btn" data-tts-text="${this.escapeHtml(primaryTerm)}" data-tts-lang="${activeLang}" aria-label="Listen to ${this.escapeHtml(primaryTerm)}" style="font-size: 0.75rem; padding: 4px 8px;">
                &#128266; ${this.escapeHtml(i18n.t('glossary_listen', 'Listen'))}
              </button>
            ` : ''}
            <button type="button" class="btn btn-outline glossary-copy-btn" data-copy-text="${this.escapeHtml(`${primaryTerm}: ${primaryDef}`)}" aria-label="Copy term and definition" style="font-size: 0.75rem; padding: 4px 8px;">
              ${this.escapeHtml(i18n.t('glossary_copy', 'Copy'))}
            </button>
          </div>
        </div>

        <p class="glossary-def-text">${this.escapeHtml(primaryDef)}</p>

        <div class="glossary-translations-strip">
          <span><strong>HI:</strong> ${this.escapeHtml(term.term_hi)}</span>
          <span><strong>BN:</strong> ${this.escapeHtml(term.term_bn)}</span>
        </div>

        <div class="glossary-card-footer">
          <div class="card-related-pills">
            ${(term.related_sections || []).map(id => `
              <a href="#/section/${this.escapeHtml(id)}" class="card-related-pill">${this.escapeHtml(id.toUpperCase())}</a>
            `).join('')}
          </div>
          <a href="${issueUrl}" target="_blank" rel="noopener noreferrer" style="font-size: 0.78rem; color: var(--accent);">
            ${this.escapeHtml(i18n.t('glossary_suggest_correction', 'Suggest a correction'))} &nearr;
          </a>
        </div>
      </article>
    `;
  }

  bindGlossaryEvents(filtered, activeLang, currentPage, totalPages, pageSize) {
    document.querySelectorAll('[data-gl-lang]').forEach(btn => {
      btn.onclick = () => {
        const l = btn.getAttribute('data-gl-lang');
        this.router?.updateQueryParams({ lang: l, page: 1 });
      };
    });

    const searchInput = document.getElementById('glossary-search-input');
    if (searchInput) {
      let timer;
      searchInput.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          this.router?.updateQueryParams({ q: searchInput.value.trim() || null, page: 1 });
        }, 220);
      });
    }

    document.querySelectorAll('[data-az]').forEach(btn => {
      btn.onclick = () => {
        const az = btn.getAttribute('data-az');
        this.router?.updateQueryParams({ letter: az === 'all' ? null : az, page: 1 });
      };
    });

    const resetBtn = document.getElementById('glossary-reset-btn');
    if (resetBtn) resetBtn.onclick = () => this.router?.navigate('#/glossary');

    document.querySelectorAll('.glossary-tts-btn').forEach(btn => {
      btn.onclick = () => {
        this.speak(btn.getAttribute('data-tts-text'), btn.getAttribute('data-tts-lang'));
      };
    });

    document.querySelectorAll('.glossary-copy-btn').forEach(btn => {
      btn.onclick = () => {
        navigator.clipboard?.writeText(btn.getAttribute('data-copy-text')).then(() => {
          btn.textContent = 'Copied!';
          setTimeout(() => { btn.textContent = i18n.t('glossary_copy', 'Copy'); }, 1500);
        });
      };
    });

    const pagContainer = document.getElementById('glossary-pagination-container');
    if (pagContainer) {
      bindPaginationEvents(pagContainer, {
        onPageChange: (newPage) => this.router?.updateQueryParams({ page: newPage }),
        onPageSizeChange: (newSize) => {
          const newPage = calculatePageForNewPageSize(currentPage, pageSize, newSize);
          this.router?.updateQueryParams({ size: newSize, page: newPage });
        },
        onStyleChange: (newStyle) => this.router?.updateQueryParams({ style: newStyle }),
        scrollTarget: document.querySelector('.results-section'),
        listHeading: document.getElementById('glossary-results-heading')
      });
      announcePaginationChange(currentPage, totalPages, filtered.length, pageSize, 'terms');
    }
  }

  /**
   * Generates Glossary quiz questions for the Quiz Engine:
   * - glossary_meaning: Pick the correct meaning in chosen language
   * - glossary_reverse: Hindi/Bengali term -> English legal term
   */
  generateQuizQuestions(mode = 'glossary_meaning', count = 8) {
    if (!this.terms || this.terms.length < 4) return [];
    const lang = i18n.getLang();
    const pool = this.terms.slice().sort(() => 0.5 - Math.random()).slice(0, count);

    return pool.map(term => {
      const distractors = this.terms
        .filter(t => t.id !== term.id)
        .sort(() => 0.5 - Math.random())
        .slice(0, 3);

      if (mode === 'glossary_reverse') {
        const srcLang = lang === 'bn' ? 'bn' : 'hi';
        const foreignTerm = srcLang === 'bn' ? term.term_bn : term.term_hi;
        const opts = [term.term_en, ...distractors.map(d => d.term_en)].sort(() => 0.5 - Math.random());
        return {
          type: 'glossary_reverse',
          chapter: 'Glossary',
          prompt: `${i18n.text('Which English legal term matches this term?')} "${foreignTerm}"`,
          options: opts,
          correctIndex: opts.indexOf(term.term_en),
          explanation: `${foreignTerm} = ${term.term_en}: ${term.def_en}`,
          sectionId: (term.related_sections && term.related_sections[0]) || ''
        };
      }

      const locTerm = this.getLocalizedTerm(term, lang);
      const correctDef = term.def_en;
      const opts = [correctDef, ...distractors.map(d => d.def_en)].sort(() => 0.5 - Math.random());
      return {
        type: 'glossary_meaning',
        chapter: 'Glossary',
        prompt: `${i18n.text('What is the legal meaning of this term?')} "${locTerm}"`,
        options: opts,
        correctIndex: opts.indexOf(correctDef),
        explanation: `${locTerm} (${term.term_en}): ${term.def_en}`,
        sectionId: (term.related_sections && term.related_sections[0]) || ''
      };
    });
  }

  generateMatchPairs(count = 5) {
    const lang = i18n.getLang();
    const valid = (this.terms || []).slice().sort(() => 0.5 - Math.random()).slice(0, count);
    const leftTiles = valid.map(t => ({
      id: t.id,
      text: this.getLocalizedTerm(t, lang),
      subtext: lang !== 'en' ? t.term_en : '',
      type: 'left'
    }));
    const rightTiles = valid.map(t => ({
      id: t.id,
      text: t.def_en.length > 72 ? `${t.def_en.slice(0, 69)}...` : t.def_en,
      subtext: '',
      type: 'right'
    })).sort(() => 0.5 - Math.random());

    return { leftTiles, rightTiles, totalPairs: valid.length };
  }
}

export const glossaryManager = new GlossaryManager();
