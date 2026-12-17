import { sectionNotice, notice, legalText } from './legal.js';
import { recentSections, sectionTools, libraryTools, dailyQuiz, codes } from './study.js';
/**
 * UI Renderer for BNS Mapper (Round 1 Upgrade & Pagination Elevation)
 * Supports multi-section array mappings (e.g., "IPC 300 + 302 -> BNS 103"),
 * chapters index metadata, quiz, Leitner flashcards, compare mode, What's New, and pagination.
 */

import { storage, DIRECTIONS, STATUTES } from './storage.js';
import { searchEngine } from './search.js';
import { quizEngine } from './quiz.js';
import { relationsManager } from './relations.js';
import { punishmentsExplorer } from './punishments.js';
import { casesManager } from './cases.js';
import { glossaryManager } from './glossary.js';
import { i18n } from './i18n.js';
import { escapeHtml, safeStorageGet, safeStorageSet } from './utils.js';
import {
  getPageCount,
  clampPage,
  getSliceBounds,
  sliceArray,
  generateEllipsis,
  getResultSummary,
  calculatePageForNewPageSize,
  getStoredPageSize,
  setStoredPageSize,
  getStoredPaginationStyle,
  setStoredPaginationStyle,
  renderPaginationHtml,
  bindPaginationEvents,
  announcePaginationChange
} from './pagination.js';

export const ui = {
  appContainer: null,
  router: null,
  activeFilterChange: 'all',
  lastSearchQuery: '',
  chaptersIndex: [],
  currentPage: 1,
  pageSize: 20,
  paginationStyle: 'pages',

  init(containerEl) {
    this.appContainer = containerEl;
    this.pageSize = getStoredPageSize();
    this.paginationStyle = getStoredPaginationStyle();
  },

  setRouter(router) {
    this.router = router;
  },

  setChaptersIndex(index) {
    this.chaptersIndex = index || [];
  },

  getChapterTitle(chNum) {
    const found = this.chaptersIndex.find(c => c.chapter === chNum);
    return found ? `${found.title} (Sections ${found.range})` : `Chapter ${chNum}`;
  },

  // -------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------
  escapeHtml(str) {
    return escapeHtml(str);
  },

  getBadgeHtml(changeType) {
    const type = (changeType || 'renumbered').toLowerCase();
    return `<span class="badge badge-${type}">${this.escapeHtml(type)}</span>`;
  },

  highlightSearchTerm(text, term) {
    if (!text || !term) return this.escapeHtml(text);
    const escapedText = this.escapeHtml(text);
    const cleanTerm = term.trim().replace(/[^a-zA-Z0-9 ]/g, '').trim().slice(0,100);
    if (!cleanTerm) return escapedText;

    const regex = new RegExp(`(${cleanTerm})`, 'gi');
    return escapedText.replace(regex, '<mark class="search-highlight">$1</mark>');
  },

  // Multi-Section Format Helper (e.g. IPC 300 + 302 -> BNS 103)
  formatSections(arr, prefix = '') {
    if (!arr) return 'None';
    const list = Array.isArray(arr) ? arr : [arr];
    if (list.length === 0 || (list.length === 1 && list[0] === 'None')) return `None (New)`;
    if (list.length === 1 && list[0] === 'Omitted') return `Omitted`;
    if (list.length === 1 && list[0] === 'No direct BNS equivalent') return `No direct BNS equivalent`;

    const joined = list.map(num => `§ ${num}`).join(' + ');
    return prefix ? `${prefix} ${joined}` : joined;
  },

  // -------------------------------------------------------------
  studyPanel() {
    const stats = storage.getQuizStats();
    const recent = recentSections(searchEngine.getAllSectionsCombined());
    const label = key => this.escapeHtml(i18n.t(key));
    const metric = (route, key, value) =>
      `<a href="#/${route}"><strong>${this.escapeHtml(String(value))}</strong>${label(key)}</a>`;
    return `<section class="study-panel" translate="no">
      <h2>${label('study_space')}</h2>
      <div class="study-metrics">
        ${metric('bookmarks','mobile_saved',storage.getBookmarks().length)}
        ${metric('quiz','quiz_score',stats.totalCorrect + ' / ' + stats.totalAttempted)}
        ${metric('quiz','study_streak',stats.currentStreak)}
      </div>
      ${recent.length ? `<h3>${label('study_recent')}</h3>${recent.map(item =>
        `<a class="resume-link" href="#/section/${this.escapeHtml(item.id)}"><span lang="en">${this.escapeHtml(item.title)}</span> →</a>`).join('')}` : ''}
    </section>`;
  },

  legalBadges(item) {
    const p = item.punishment;
    const c = item.classification;
    const badge = (type, key) => `<span class="law-chip ${type}" translate="no">${this.escapeHtml(i18n.t('@' + key, key))}</span>`;
    const labels = [];
    if (p?.death) labels.push(badge('severe','Death Penalty'));
    else if (p?.life_imprisonment) labels.push(badge('severe','Life Imprisonment'));
    else if (p?.imprisonment_max_months || p?.imprisonment_min_months) labels.push(badge('term','Imprisonment'));
    if (p?.fine === 'with_fine') labels.push(badge('term','Fine may apply'));
    if (c && !c.variants?.length) {
      if (typeof c.bailable === 'boolean') labels.push(badge('procedure',c.bailable ? 'Bailable' : 'Non-Bailable'));
      if (typeof c.cognizable === 'boolean') labels.push(badge('procedure',c.cognizable ? 'Cognizable' : 'Non-Cognizable'));
    }
    return labels.length ? `<div class="law-chips"><small>${this.escapeHtml(i18n.t('check_clause'))}</small>${labels.join('')}</div>` : '';
  },

  // Real Splash Loader Controller
  // -------------------------------------------------------------
  updateSplashProgress(pct, statusText) {
    const fill = document.getElementById('splash-progress-fill');
    const status = document.getElementById('splash-status-text');
    if (fill) fill.style.width = `${Math.min(100, Math.max(0, pct))}%`;
    if (status && statusText) status.textContent = statusText;
  },

  dismissSplash(immediate = false) {
    const splash = document.getElementById('splash-screen');
    if (!splash) return;
    this.updateSplashProgress(100, 'Codification loaded');
    storage.markSplashShown();
    if (immediate) {
      splash.remove();
      return;
    }
    splash.classList.add('fade-out');
    setTimeout(() => {
      splash.remove();
      // The footer tour is opt-in so it never covers the legal notice.
    }, 240);
  },

  // -------------------------------------------------------------
  // Upgraded Stacking Toast Notifications
  // -------------------------------------------------------------
  showToast(message, type = 'info', duration = 2800) {
    let toastContainer = document.getElementById('toast-container');
    if (!toastContainer) {
      toastContainer = document.createElement('div');
      toastContainer.id = 'toast-container';
      toastContainer.className = 'toast-container';
      toastContainer.setAttribute('role', 'status');
      toastContainer.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastContainer);
    }

    const toast = document.createElement('div');
    toast.className = `toast-item toast-${type}`;

    let iconSvg = '';
    if (type === 'success') {
      iconSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 6L9 17l-5-5"/></svg>';
    } else if (type === 'error') {
      iconSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
    } else {
      iconSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>';
    }

    toast.innerHTML = `
      ${iconSvg}
      <span>${this.escapeHtml(message)}</span>
    `;

    toast.onclick = () => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      setTimeout(() => toast.remove(), 200);
    };

    toastContainer.appendChild(toast);
    setTimeout(() => {
      if (toast.parentNode) {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(8px)';
        setTimeout(() => toast.remove(), 250);
      }
    }, duration);
  },

  // -------------------------------------------------------------
  // Compare Tray Floating Helper
  // -------------------------------------------------------------
  renderCompareTray() {
    let tray = document.getElementById('compare-tray');
    const compareList = storage.getCompareSections();

    if (compareList.length === 0) {
      if (tray) tray.remove();
      return;
    }

    if (!tray) {
      tray = document.createElement('div');
      tray.id = 'compare-tray';
      tray.className = 'compare-tray';
      document.body.appendChild(tray);
    }

    tray.innerHTML = `
      <span style="font-size: 0.8rem; font-weight: 700; color: var(--text-secondary);">
        <span>PINNED</span> (${compareList.length}/3)
      </span>
      <div class="compare-tray-chips">
        ${compareList.map(id => `<span class="compare-chip">${this.escapeHtml(id.replace('ipc-', '§').replace('bns-', '§'))}</span>`).join('')}
      </div>
      <a href="#/compare" class="btn btn-primary" style="padding: 4px 12px; font-size: 0.775rem;">
        Compare Now &rarr;
      </a>
      <button id="clear-compare-tray-btn" class="icon-btn" style="width: 26px; height: 26px; border: none;" title="Clear pinned sections">
        &times;
      </button>
    `;

    const clearBtn = document.getElementById('clear-compare-tray-btn');
    if (clearBtn) {
      clearBtn.onclick = () => {
        storage.clearCompare();
        this.renderCompareTray();
        this.showToast('Cleared pinned sections');
      };
    }
  },

  // -------------------------------------------------------------
  // View 1: Search & Explorer View
  // -------------------------------------------------------------
  renderSearchView({ scope = new URLSearchParams(location.hash.split('?')[1]).get('scope'), query = '', filterChange = 'all', page = 1, size = null, style = null } = {}) {
    document.title = 'BNS Mapper — IPC to BNS 2023 Converter & Section Lookup';
    clearTimeout(this.searchDebounce);
    this.searchScope = scope==='all'?'all':'active';
    this.activeFilterChange = filterChange;
    this.lastSearchQuery = query;

    this.pageSize = size ? parseInt(size, 10) : getStoredPageSize();
    this.paginationStyle = style || getStoredPaginationStyle();

    const direction = storage.getDirection();
    const isIpcToBns = direction === DIRECTIONS.IPC_TO_BNS;
    const currentStatute = searchEngine.getStatute();
    const allSections = searchEngine.getAllSections();
    const results = searchEngine.search(query, this.searchFilters());

    const totalPages = getPageCount(results.length, this.pageSize);
    this.currentPage = clampPage(page || 1, totalPages);

    // If an out-of-bounds page was supplied in query string, clamp and update
    if (page && parseInt(page, 10) !== this.currentPage) {
      this.router?.updateQueryParams({ page: this.currentPage }, { replace: true });
    }

    const displayedResults = sliceArray(results, this.currentPage, this.pageSize, this.paginationStyle === 'loadMore');

    const counts = { all: allSections.length, renumbered: 0, modified: 0, new: 0, omitted: 0, split: 0, merged: 0 };
    allSections.forEach(s => { if (counts[s.change] !== undefined) counts[s.change]++; });

    const sotd = this.getSectionOfTheDay();

    const isMain = currentStatute === STATUTES.IPC_BNS;
    const [source, target] = {
      [STATUTES.IPC_BNS]: [['IPC', '34', '302', '376', '420'], ['BNS', '4', '69', '103', '304']],
      [STATUTES.CRPC_BNSS]: [['CrPC', '41', '154', '167', '437'], ['BNSS', '35', '173', '187', '480']],
      [STATUTES.IEA_BSA]: [['IEA', '3', '27', '65B', '113B'], ['BSA', '2', '23', '63', '118']]
    }[currentStatute];
    const [from, to] = isIpcToBns ? [source, target] : [target, source];
    const label = key => this.escapeHtml(i18n.t(key));

    this.appContainer.innerHTML = `
      <section class="search-hero" aria-labelledby="hero-title">
        <div class="lookup-pair">${from[0]} &rarr; ${to[0]}</div>
        <h1 id="hero-title" class="hero-title">${this.escapeHtml(i18n.t('hero_title', 'Navigate Indian Criminal Law'))}</h1>
        <p class="hero-subtitle">
          ${this.escapeHtml(i18n.t('hero_subtitle', 'Instant multi-section cross-reference'))}
        </p>
        ${i18n.getLang() !== 'en' ? `
          <div class="pe-notice-banner" role="note" style="max-width: 760px; margin: 0 auto 14px; text-align: left;">
            ${notice('draft', 'strong')} · ${this.escapeHtml(i18n.t('authoritative_notice'))}
          </div>
        ` : ''}

        <div class="search-box-wrapper">
          <div class="search-input-container">
            <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              type="search"
              id="search-input" role="combobox" aria-autocomplete="list" aria-haspopup="listbox"
              aria-controls="lookup-list" aria-expanded="false" maxlength="300"
              class="search-input"
              placeholder="${label('search_placeholder')}"
              value="${this.escapeHtml(query)}"
              autocomplete="off"
              spellcheck="false"
              aria-label="${label('nav_search')}"
            />
            <button
              id="search-clear-btn"
              class="search-clear-btn ${query ? 'visible' : ''}"
              title="${label('btn_clear')}"
              aria-label="${label('btn_clear')}"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
            <span class="search-kbd-hint" title="Press / to focus">/</span>
          </div>

          <div id="lookup-panel" hidden translate="no">
            <div><strong></strong><button type="button" id="forget-searches">${label('find_clear')}</button></div>
            <div role="listbox" id="lookup-list" aria-label="${label('find_suggestions')}"></div>
          </div>
          <div class="lookup-options" translate="no">
            <label><input type="checkbox" id="lookup-all" ${this.searchScope==='all'?'checked':''}> ${label('find_all')}</label>
            <small>${label('find_help')}</small>
          </div>
          <div class="quick-chips-wrapper" aria-label="${label('examples')}">
            <span class="quick-chip-label">${label('examples')}</span>
            ${from.slice(1).map(number => `
              <button class="quick-chip" data-quick-search="${number}">${from[0]} ${number}</button>
            `).join('')}
          </div>

          <label class="compact-filter">${label('filter_changes')}
            <select id="compact-change">
              ${Object.keys(counts).map(type => `<option value="${type}" ${type === filterChange ? 'selected' : ''}>${label('filter_' + type)} (${counts[type]})</option>`).join('')}
            </select>
          </label>
          <div class="filter-pills-row" role="radiogroup" aria-label="${label('filter_changes')}">
            ${['all', 'renumbered', 'modified', 'merged', 'split', 'new', 'omitted'].map(type => `
              <button
                class="filter-pill ${filterChange === type ? 'active' : ''}"
                data-filter="${type}"
                role="radio"
                aria-checked="${filterChange === type}"
              >
                ${label('filter_' + type)}
                <span class="filter-count count-up-target" data-target="${counts[type] || 0}">${counts[type] || 0}</span>
              </button>
            `).join('')}
          </div>
        </div>

        ${(!query && filterChange === 'all' && isMain && sotd) ? `
          <div class="study-grid">
          ${this.studyPanel()}
          <div class="sotd-card" role="region" aria-label="${label('daily')}">
            <div>
              <div class="sotd-badge-label">${label('daily')}</div>
              <div class="sotd-title">${this.formatSections(sotd.ipc, 'IPC')} &rarr; ${this.formatSections(sotd.bns, 'BNS')}: ${this.escapeHtml(sotd.title)}</div>
              <p class="sotd-desc">${this.escapeHtml(sotd.explanation)}</p>
            </div>
            <a href="#/section/${sotd.id}" class="btn btn-primary" style="white-space: nowrap; font-size: 0.8rem; padding: 6px 14px;">
              ${label('explore')} &rarr;
            </a>
          </div>
          </div>
        ` : ''}
      </section>

      ${(isMain && !query && filterChange === 'all') ? `
        <section class="explainer-section" aria-label="Quick start">
          <div class="explainer-steps">
            ${[
              ['Search and compare', 'Choose a law pair and a direction, then search by number or keyword.'],
              ['Official sources', 'Check the official text before relying on any mapping.'],
              ['Save for later', 'Save a section or pin up to three for printing.']
            ].map(([title, body], i) => `
              <div class="explainer-step-card">
                <div class="explainer-step-num">${i + 1}</div>
                <div class="explainer-step-title">${title}</div>
                <div class="explainer-step-text">${body}</div>
              </div>
            `).join('')}
          </div>
        </section>
      ` : ''}

      <section class="results-section" aria-live="polite">
        <div id="lookup-summary" role="status" translate="no"></div>
        <div class="results-meta-bar" id="results-heading">
          <span class="results-count">
            ${getResultSummary(this.currentPage, this.pageSize, results.length, 'provisions', this.paginationStyle === 'loadMore')}
            ${filterChange !== 'all' ? `· <em>${this.escapeHtml(i18n.t('filter_' + filterChange, filterChange))}</em>` : ''}
          </span>
          <div style="display: flex; gap: 12px; font-size: 0.85rem;">
            <a href="#/whats-new" class="back-link">${label('nav_whats_new')} &nearr;</a>
            <a href="#/chapters" class="back-link">${label('nav_chapters')} &rarr;</a>
          </div>
        </div>

        ${results.length === 0 ? `
          <div class="empty-state">
            <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true" focusable="false">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              <line x1="8" y1="11" x2="14" y2="11"></line>
            </svg>
            <h3>${this.escapeHtml(i18n.t('empty_search_title'))}</h3>
          <p>${this.escapeHtml(i18n.t('empty_search_desc'))}</p>
          </div>
        ` : `
          <div class="sections-grid page-crossfade">
            ${displayedResults.map(item => this.renderSectionCard(item, direction, query)).join('')}
          </div>
          <div id="search-pagination-container">
            ${renderPaginationHtml({
              currentPage: this.currentPage,
              totalPages,
              totalItems: results.length,
              pageSize: this.pageSize,
              paginationStyle: this.paginationStyle,
              itemLabel: 'provisions'
            })}
          </div>
        `}
      </section>
    `;

    this.bindSearchEvents();
    this.renderCompareTray();
  },

  renderSectionCard(item, direction, query = '') {
    const isIpcToBns = direction === DIRECTIONS.IPC_TO_BNS;
    const isBookmarked = storage.isBookmarked(item.id);
    const isPinned = storage.isComparing(item.id);

    const [oldPrefix, newPrefix] = codes(item);

    // Multi-section formatted labels
    const formattedIpc = this.formatSections(item.ipc, oldPrefix);
    const formattedBns = this.formatSections(item.bns, newPrefix);

    const markNumber = value => query && /[0-9०-९০-৯૦-૯௦-௯౦-౯]/.test(query)
      ? value.replace(/§ [0-9]+[A-Z]*(?:\(\d+\))?/g, ref => searchEngine.matchesReference(query,ref,value.split(' ')[0]) ? '<mark class="search-highlight">'+ref+'</mark>' : ref)
      : value;
    const primaryNumber = markNumber(isIpcToBns ? formattedIpc : formattedBns);
    const secondaryNumber = markNumber(isIpcToBns ? formattedBns : formattedIpc);

    const highlightedTitle = this.highlightSearchTerm(item.title, searchEngine.keyword(query));
    const highlightedExplanation = this.highlightSearchTerm(item.explanation, query);

    // Format chapter display
    const chLabel = item.chapter ? `Chapter ${item.chapter}` : '';

    if (item.isOmittedIpc || (Array.isArray(item.bns) && item.bns.includes('No direct BNS equivalent'))) {
      return `
        <article class="section-card" data-section-id="${item.id}" style="border-left: 4px solid #C62828;">
          <div class="card-top">
            <div class="mapping-numbers">
              <span class="number-primary">${formattedIpc}</span>
              <span class="mapping-arrow">&rarr;</span>
              <span class="number-secondary" style="color: #C62828; font-size: 0.85rem; font-weight: 700;">No direct BNS equivalent</span>
            </div>
            <div class="card-actions">
              <button
                class="card-action-icon bookmark-btn ${isBookmarked ? 'active' : ''}"
                data-bookmark-id="${item.id}"
                title="${isBookmarked ? 'Remove bookmark' : 'Bookmark section'}"
                aria-label="Bookmark section ${this.escapeHtml(item.title)}"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="${isBookmarked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                </svg>
              </button>
            </div>
          </div>

          <div style="margin-bottom: 8px;">
            <span class="badge badge-omitted">No direct BNS equivalent</span>
          </div>

          <h2 class="card-title">
            <a href="#/section/${item.id}">${highlightedTitle}</a>
          </h2>

          <p class="card-explanation" lang="en" translate="no">${highlightedExplanation}</p>

          <div class="card-footer">
            <span class="card-chapter-tag" title="IPC Provision Dropped or Subsumed">Omitted in BNS</span>
            <a href="#/section/${item.id}" class="card-read-more" aria-label="View Omission Note">
              Omission Note &rarr;
            </a>
          </div>
        </article>
      `;
    }

    return `
      <article class="section-card" data-section-id="${item.id}">
        <div class="card-top">
          <div class="mapping-numbers">
            <span class="number-primary">${primaryNumber}</span>
            <span class="mapping-arrow">&rarr;</span>
            <span class="number-secondary">${secondaryNumber}</span>
          </div>
          <div class="card-actions">
            <button
              class="card-action-icon ${isPinned ? 'pinned' : ''}"
              data-pin-id="${item.id}"
              title="${isPinned ? 'Unpin from comparison' : 'Pin to compare (up to 3)'}"
              aria-label="${this.escapeHtml(i18n.t('btn_pin_compare'))} ${item.id}"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="${isPinned ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
                <path d="M16 12V4a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v8l-2 3v2h6v5l1 1 1-1v-5h6v-2l-2-3z"></path>
              </svg>
            </button>
            <button
              class="card-action-icon bookmark-btn ${isBookmarked ? 'active' : ''}"
              data-bookmark-id="${item.id}"
              title="${isBookmarked ? 'Remove bookmark' : 'Bookmark section'}"
              aria-label="Bookmark section ${this.escapeHtml(item.title)}"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="${isBookmarked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
              </svg>
            </button>
          </div>
        </div>

        <div style="margin-bottom: 8px;">
          ${this.getBadgeHtml(item.change)}
        </div>

        <h2 class="card-title">
          <a href="#/section/${item.id}">${highlightedTitle}</a>
        </h2>

        ${this.legalBadges(item)}
        ${item.id === 'bns-106' || item.id === 'ipc-304a' ? notice('exception', 'p') : ''}
        <p class="card-explanation" lang="en" translate="no">${highlightedExplanation}</p>

        ${(() => {
          const relItems = relationsManager.getCardRelated(item.id, 3);
          const compareCandidates = relationsManager.getCompareCandidateIds(item.id);
          if (relItems.length === 0) return '';
          return `
            <div class="card-related-row">
              <span class="card-related-label">Related:</span>
              <div class="card-related-pills">
                ${relItems.map(({ target }) => `
                  <a href="#/section/${target.id}" class="card-related-pill" title="${this.escapeHtml(target.title)}">
                    ${this.escapeHtml(relationsManager.formatTargetCode(target))}
                  </a>
                `).join('')}
              </div>
              ${compareCandidates.length > 1 ? `
                <button type="button" class="card-compare-related-btn compare-related-btn" data-compare-source="${this.escapeHtml(item.id)}" title="Send this section and up to 2 related sections to Compare Mode">
                  Compare with related
                </button>
              ` : ''}
            </div>
          `;
        })()}

        <div class="card-footer">
          <span class="card-chapter-tag" title="${chLabel}">${chLabel}</span>
          <a href="#/section/${item.id}" class="card-read-more" aria-label="${this.escapeHtml(i18n.t('btn_compare'))} ${item.id}">
            Compare &rarr;
          </a>
        </div>
      </article>
    `;
  },

  searchFilters() {
    return {filterChange:this.activeFilterChange,scope:this.searchScope};
  },

  searchSummary(info) {
    const root = document.getElementById('lookup-summary');
    if (!root) return;
    root.replaceChildren();
    const line = (key, extra='') => {
      const el = document.createElement('p');
      el.textContent = i18n.t(key) + extra;
      root.append(el);
    };
    if (info.citation && !info.items.length) line('find_invalid');
    else if (info.citation) {
      line(info.parent?'find_parent':'find_exact',info.reference?' · '+info.reference:'');
      if (info.clause) {
        const extract = document.createElement('details');
        const title = document.createElement('summary');
        title.textContent = i18n.t('legal_extract') + ' · BNS ' + info.clause.number + info.clause.suffix;
        const text = document.createElement('p');
        text.lang = 'en';
        text.textContent = info.clause.text;
        extract.append(title,text);
        root.append(extract);
      }
      if (info.missing) line('find_partial');
    } else if (info.correction) line('find_fuzzy',' · ' + info.correction);
    if (!info.citation || info.items.length!==1) return;
    const links = relationsManager.getCardRelated(info.items[0].id,3);
    if (links.length) {
      const aside = document.createElement('aside');
      aside.textContent = i18n.t('find_related') + ' ';
      for (const {target} of links) {
        const a = document.createElement('a');
        a.href = '#/section/' + target.id;
        a.textContent = codes(target)[1] + ' §' + target.bns;
        a.title = target.title;
        aside.append(a);
      }
      root.append(aside);
    }
  },

  bindSearchEvents() {
    const input = document.getElementById('search-input');
    const clearBtn = document.getElementById('search-clear-btn');

    const panel = document.getElementById('lookup-panel');
    const list = document.getElementById('lookup-list');
    const clearHistory = document.getElementById('forget-searches');
    const scope = document.getElementById('lookup-all');
    const key = 'bns_mapper_search_history';
    const history = () => {
      try {
        const data = JSON.parse(safeStorageGet(key,'[]','session'));
        return Array.isArray(data) ? data.filter(q => typeof q === 'string').slice(0,5) : [];
      } catch { return []; }
    };
    const remember = () => {
      const q = input.value.trim();
      if (q && q.length<=100) safeStorageSet(key,JSON.stringify([q,...history().filter(v=>v!==q)].slice(0,5)),'session');
    };
    let selected = -1;
    const close = () => {
      selected = -1;
      panel.hidden = true;
      input.setAttribute('aria-expanded','false');
      input.removeAttribute('aria-activedescendant');
    };
    const run = () => {
      clearTimeout(this.searchDebounce);
      if (!input.isConnected || !['#/','#/search','#/sections',''].includes(location.hash.split('?')[0])) return;
      const q = input.value.trim();
      this.lastSearchQuery = q;
      this.currentPage = 1;
      clearBtn.classList.toggle('visible',!!input.value);
      const info = searchEngine.lookup(q,this.searchFilters());
      this.updateSearchResultsGrid(info.items,storage.getDirection(),q);
      this.searchSummary(info);
      this.router?.updateQueryParams({q:q||null,page:1,scope:scope.checked?'all':null},
        {replace:true,silent:true});
      return info;
    };
    const open = (info) => {
      close();
      const recent = !input.value.trim();
      const entries = recent ? history() : info.items.slice(0,5);
      if (!entries.length) return;
      clearHistory.hidden = !recent;
      panel.querySelector('strong').textContent = i18n.t(recent?'find_recent':'find_suggestions');
      list.replaceChildren();
      entries.forEach((item,i) => {
        const opt = document.createElement('div');
        opt.id = 'lookup-opt-' + i;
        opt.setAttribute('role','option');
        opt.setAttribute('aria-selected','false');
        if (recent) opt.textContent = item;
        else {
          const [oldName,newName] = codes(item);
          const label = item.isOmittedIpc ? oldName + ' ' + item.ipc : newName + ' ' + item.bns;
          const ref = document.createElement('b');
          ref.textContent = label + (info.clause?.suffix || '');
          opt.append(ref);
          const title = document.createElement('span');
          title.lang = 'en';
          title.innerHTML = this.highlightSearchTerm(item.title,info.term);
          opt.append(title);
        }
        opt.onmousedown = e => e.preventDefault();
        opt.onclick = () => {
          close();
          if (recent) {
            input.value = item;
            run();
          } else {
            remember();
            location.hash = '#/section/' + item.id;
          }
        };
        list.append(opt);
      });
      panel.hidden = false;
      input.setAttribute('aria-expanded','true');
    };
    input.onfocus = () => { if (!input.value) open(); };
    input.oninput = e => {
      close();
      clearTimeout(this.searchDebounce);
      if (e.isComposing) return;
      clearBtn.classList.toggle('visible',!!input.value);
      this.searchDebounce = setTimeout(() => {
        if (!input.isConnected) return;
        const info = run();
        if (info && document.activeElement===input && input.value.trim()) open(info);
      },120);
    };
    input.onkeydown = e => {
      if (e.isComposing) return;
      if (e.key==='Escape' && !panel.hidden) {
        e.stopPropagation(); e.preventDefault(); close();
      } else if (e.key==='Enter') {
        e.preventDefault();
        if (selected>=0) list.children[selected].click();
        else { run(); remember(); close(); input.blur(); }
      } else if (['ArrowDown','ArrowUp'].includes(e.key)) {
        e.preventDefault();
        if (panel.hidden) open(run());
        if (panel.hidden) return;
        const n = list.children.length;
        selected = selected<0 ? (e.key==='ArrowDown'?0:n-1) : (selected+(e.key==='ArrowDown'?1:-1)+n)%n;
        Array.from(list.children).forEach((el,i)=>el.setAttribute('aria-selected',String(i===selected)));
        const el = list.children[selected];
        input.setAttribute('aria-activedescendant',el.id);
        el.scrollIntoView({block:'nearest'});
      }
    };
    const box = input.closest('.search-box-wrapper');
    box.addEventListener('focusout', e => {
      if (!panel.contains(e.relatedTarget)) setTimeout(()=> {
        if (!panel.contains(document.activeElement) && document.activeElement!==input) close();
      },150);
    });
    clearHistory.onclick = () => {
      safeStorageSet(key,'[]','session');
      close();
      input.focus();
    };
    clearBtn.onclick = () => {
      input.value='';
      run();
      input.focus();
      close();
    };
    scope.onchange = () => {
      this.searchScope = scope.checked?'all':'active';
      close();
      run();
    };
    this.searchSummary(searchEngine.lookup(input.value,this.searchFilters()));
    const compactFilter = document.getElementById('compact-change');
    compactFilter?.addEventListener('change', () => {
      document.querySelector(`.filter-pill[data-filter="${compactFilter.value}"]`)?.click();
    });
    document.querySelectorAll('.filter-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        const filter = btn.getAttribute('data-filter');
        if (compactFilter) compactFilter.value = filter;
        this.activeFilterChange = filter;
        this.currentPage = 1;
        document.querySelectorAll('.filter-pill').forEach(b => {
          b.classList.remove('active');
          b.setAttribute('aria-checked', 'false');
        });
        btn.classList.add('active');
        btn.setAttribute('aria-checked', 'true');

        run();
        this.router?.updateQueryParams({ filter: filter === 'all' ? null : filter, page: 1 });
        const direction = storage.getDirection();
        const results = searchEngine.search(this.lastSearchQuery, this.searchFilters());
        this.updateSearchResultsGrid(results, direction, this.lastSearchQuery);
      });
    });

    document.querySelectorAll('.quick-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const term = chip.getAttribute('data-quick-search');
        if (input) {
          input.value = term;
          this.currentPage = 1;
          this.router?.updateQueryParams({ q: term, page: 1 });
          input.dispatchEvent(new Event('input'));
          input.focus();
        }
      });
    });

    this.bindPagination('search', () => searchEngine.search(this.lastSearchQuery, this.searchFilters()));
    this.bindCardActions();
    this.initCardTilt();
    this.initCountUp();
  },

  updateSearchResultsGrid(results, direction, query = '') {
    document.querySelectorAll('.study-grid, .explainer-section').forEach(el => {
      el.hidden = Boolean(query || this.activeFilterChange !== 'all');
    });
    const metaBar = document.querySelector('.results-meta-bar');
    const resultsContainer = document.querySelector('.results-section');
    if (!resultsContainer) return;

    const totalPages = getPageCount(results.length, this.pageSize);
    this.currentPage = clampPage(this.currentPage, totalPages);

    if (metaBar) {
      metaBar.innerHTML = `
        <span class="results-count">
          ${getResultSummary(this.currentPage, this.pageSize, results.length, 'provisions', this.paginationStyle === 'loadMore')}
          ${this.activeFilterChange !== 'all' ? `· <em>${this.escapeHtml(i18n.t('filter_' + this.activeFilterChange, this.activeFilterChange))}</em>` : ''}
        </span>
        <div style="display: flex; gap: 12px; font-size: 0.85rem;">
          <a href="#/whats-new" class="back-link">What's New in BNS &nearr;</a>
          <a href="#/chapters" class="back-link">Chapters &rarr;</a>
        </div>
      `;
    }

    const grid = resultsContainer.querySelector('.sections-grid');
    const empty = resultsContainer.querySelector('.empty-state');
    let pagContainer = document.getElementById('search-pagination-container');

    if (results.length === 0) {
      if (grid) grid.remove();
      if (pagContainer) pagContainer.innerHTML = '';
      if (!empty) {
        const emptyDiv = document.createElement('div');
        emptyDiv.className = 'empty-state';
        emptyDiv.innerHTML = `
          <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true" focusable="false">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            <line x1="8" y1="11" x2="14" y2="11"></line>
          </svg>
          <h3>${this.escapeHtml(i18n.t('empty_search_title'))}</h3>
          <p>${this.escapeHtml(i18n.t('empty_search_desc'))}</p>
        `;
        resultsContainer.appendChild(emptyDiv);
      }
    } else {
      if (empty) empty.remove();
      let targetGrid = grid;
      if (!targetGrid) {
        targetGrid = document.createElement('div');
        targetGrid.className = 'sections-grid page-crossfade';
        resultsContainer.insertBefore(targetGrid,pagContainer);
      } else {
        targetGrid.classList.remove('page-crossfade');
        requestAnimationFrame(() => targetGrid.classList.add('page-crossfade'));
      }

      const displayedResults = sliceArray(results, this.currentPage, this.pageSize, this.paginationStyle === 'loadMore');
      targetGrid.innerHTML = displayedResults.map(item => this.renderSectionCard(item, direction, query)).join('');

      if (!pagContainer) {
        pagContainer = document.createElement('div');
        pagContainer.id = 'search-pagination-container';
        resultsContainer.appendChild(pagContainer);
      }

      pagContainer.innerHTML = renderPaginationHtml({
        currentPage: this.currentPage,
        totalPages,
        totalItems: results.length,
        pageSize: this.pageSize,
        paginationStyle: this.paginationStyle,
        itemLabel: 'provisions'
      });

      this.bindPagination('search', () => results);
      this.bindCardActions();
      this.initCardTilt();
      announcePaginationChange(this.currentPage, totalPages, results.length, this.pageSize, 'provisions');
    }
  },

  bindPagination(type, getResultsFn) {
    const container = document.getElementById(`${type}-pagination-container`);
    if (!container) return;

    bindPaginationEvents(container, {
      onPageChange: (newPage) => {
        this.currentPage = newPage;
        this.router?.updateQueryParams({ page: newPage });
        const direction = storage.getDirection();
        const results = getResultsFn ? getResultsFn() : [];
        this.updateSearchResultsGrid(results, direction, this.lastSearchQuery);
      },
      onPageSizeChange: (newSize) => {
        const newPage = calculatePageForNewPageSize(this.currentPage, this.pageSize, newSize);
        this.pageSize = newSize;
        this.currentPage = newPage;
        this.router?.updateQueryParams({ size: newSize, page: newPage });
        const direction = storage.getDirection();
        const results = getResultsFn ? getResultsFn() : [];
        this.updateSearchResultsGrid(results, direction, this.lastSearchQuery);
      },
      onStyleChange: (newStyle) => {
        this.paginationStyle = newStyle;
        this.router?.updateQueryParams({ style: newStyle });
        const direction = storage.getDirection();
        const results = getResultsFn ? getResultsFn() : [];
        this.updateSearchResultsGrid(results, direction, this.lastSearchQuery);
      },
      onPrefetchNext: (nextPage) => {
        const results = getResultsFn ? getResultsFn() : [];
        sliceArray(results, nextPage, this.pageSize, false);
      },
      scrollTarget: document.querySelector('.results-section'),
      listHeading: document.getElementById('results-heading')
    });
  },

  bindCardActions() {
    document.querySelectorAll('.bookmark-btn').forEach(btn => {
      btn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const id = btn.getAttribute('data-bookmark-id');
        const newState = storage.toggleBookmark(id);
        btn.classList.toggle('active', newState);
        const svg = btn.querySelector('svg');
        if (svg) svg.setAttribute('fill', newState ? 'currentColor' : 'none');
        this.showToast(newState ? 'Added to My Sections' : 'Removed from My Sections');
      };
    });

    document.querySelectorAll('[data-pin-id]').forEach(btn => {
      btn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const id = btn.getAttribute('data-pin-id');
        const res = storage.toggleCompare(id);
        if (!res.success && res.reason === 'max_reached') {
          this.showToast('Maximum 3 sections can be pinned at once.');
          return;
        }
        btn.classList.toggle('pinned', res.added);
        const svg = btn.querySelector('svg');
        if (svg) svg.setAttribute('fill', res.added ? 'currentColor' : 'none');
        this.showToast(res.added ? 'Pinned for side-by-side comparison' : 'Unpinned from comparison');
        this.renderCompareTray();
      };
    });

    document.querySelectorAll('.compare-related-btn').forEach(btn => {
      btn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const sourceId = btn.getAttribute('data-compare-source');
        const ids = relationsManager.getCompareCandidateIds(sourceId);
        if (ids.length <= 1) return;
        storage.clearCompare();
        ids.slice(0, 3).forEach(id => storage.toggleCompare(id));
        this.renderCompareTray();
        this.showToast(`Added ${ids.slice(0, 3).length} related sections to Compare Mode`);
        if (this.router) this.router.navigate('#/compare');
        else window.location.hash = '#/compare';
      };
    });
  },

  // -------------------------------------------------------------
  // View 2: Section Detail Page (Multi-Section Support)
  // -------------------------------------------------------------
  renderSectionDetail(idOrNumber) {
    const item = searchEngine.getSectionById(idOrNumber);

    if (!item) {
      document.title = 'Section Not Found — BNS Mapper';
      this.appContainer.innerHTML = `
        <div class="empty-state" style="margin-top: 40px;">
          <h1>Section Not Found</h1>
          <p style="margin-bottom: 24px;">Could not locate section "${this.escapeHtml(idOrNumber)}" in current database.</p>
          <a href="#/" class="btn btn-primary">&larr; Back to Search</a>
        </div>
      `;
      return;
    }

    const [oldCode, newCode] = codes(item);
    const bnsLabel = this.formatSections(item.bns);
    const ipcLabel = this.formatSections(item.ipc);
    const hasIpc = ipcLabel && ipcLabel !== 'None';

    document.title = hasIpc
      ? `${newCode} Section ${bnsLabel} (${oldCode} ${ipcLabel}): ${item.title} — BNS Mapper`
      : `${newCode} Section ${bnsLabel}: ${item.title} — BNS Mapper`;
    const isBookmarked = storage.isBookmarked(item.id);
    const isPinned = storage.isComparing(item.id);

    const all = searchEngine.getAllSectionsCombined().filter(s => codes(s)[0] === oldCode);
    const curIndex = all.findIndex(s => s.id === item.id);
    const prevItem = curIndex > 0 ? all[curIndex - 1] : null;
    const nextItem = curIndex < all.length - 1 ? all[curIndex + 1] : null;

    const chFullTitle = oldCode === "IPC" ? this.getChapterTitle(item.chapter) : newCode;
    const diff = this.computeTextDiff(item.old_text, item.new_text);

    this.appContainer.innerHTML = `
      <article class="detail-view" aria-labelledby="detail-title">
        <nav class="detail-nav-bar" aria-label="Breadcrumb and actions">
          <a href="#/" class="back-link">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M19 12H5M12 19l-7-7 7-7"/>
            </svg>
            Back to Search
          </a>

          <div class="detail-action-group">
            <button id="detail-pin-btn" class="btn btn-outline ${isPinned ? 'pinned' : ''}" title="Pin to compare side by side">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="${isPinned ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
                <path d="M16 12V4a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v8l-2 3v2h6v5l1 1 1-1v-5h6v-2l-2-3z"></path>
              </svg>
              ${isPinned ? 'Pinned' : 'Pin to Compare'}
            </button>
            <button id="detail-share-btn" class="btn btn-outline" title="Copy link to clipboard">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
              </svg>
              Share
            </button>
            <button id="detail-share-card-btn" class="btn btn-outline" title="Generate PNG share card">
              Share Card
            </button>
            <button id="detail-bookmark-btn" class="btn btn-outline ${isBookmarked ? 'active' : ''}">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="${isBookmarked ? '#D97706' : 'none'}" stroke="currentColor" stroke-width="2">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
              </svg>
              ${isBookmarked ? 'Saved' : 'Bookmark'}
            </button>
          </div>
        </nav>

        <header class="detail-header-card">
          <div class="detail-chapter">Chapter ${this.escapeHtml(item.chapter)} &bull; ${this.escapeHtml(chFullTitle)}</div>
          <div class="detail-badges">
            ${this.getBadgeHtml(item.change)}
            ${item.verified ? `
              <span class="badge badge-verified">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                  <path d="M20 6L9 17l-5-5"/>
                </svg>
                Gazette Verified
              </span>
            ` : `
              <span class="badge badge-unverified">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="10"/>
                  <line x1="12" y1="8" x2="12" y2="12"/>
                  <line x1="12" y1="16" x2="12.01" y2="16"/>
                </svg>
                Sample Data &bull; Unverified
              </span>
            `}
          </div>

          <h1 id="detail-title" class="detail-title">${this.escapeHtml(item.title)}</h1>

          <div class="mapping-banner-box">
            <div>
              <div class="map-col-title">${oldCode}</div>
              <div class="map-col-sec">${this.formatSections(item.ipc)}</div>
            </div>
            <div class="map-arrow-icon">&rarr;</div>
            <div>
              <div class="map-col-title">${newCode}</div>
              <div class="map-col-sec">${this.formatSections(item.bns)}</div>
            </div>
          </div>
        </header>

        ${sectionNotice(item)}
        <section aria-labelledby="comparison-heading">
          <div class="section-label" id="comparison-heading">${notice('summary')}</div>
          <div class="comparison-container">
            <div class="comparison-box">
              <div class="comparison-header">
                <span>${oldCode} &bull; ${this.formatSections(item.ipc)}</span>
                <span class="badge" style="font-size: 0.65rem;">${notice('pending')}</span>
              </div>
              <div class="comparison-body">
                <div class="law-text-content" lang="en" translate="no">${diff.oldHtml}</div>
              </div>
            </div>

            <div class="comparison-box">
              <div class="comparison-header">
                <span>${newCode} &bull; ${this.formatSections(item.bns)}</span>
                <span class="badge badge-unverified" style="font-size: 0.65rem;">${notice('pending')}</span>
              </div>
              <div class="comparison-body">
                <div class="law-text-content" lang="en" translate="no">${diff.newHtml}</div>
              </div>
            </div>
          </div>
        </section>

        ${oldCode === 'IPC' ? notice('saving', 'p') : notice('accuracy', 'p')}
        <section class="punishment-section" aria-labelledby="punishment-heading">
          <div class="section-label" id="punishment-heading">Punishment Comparison</div>
          <div class="punishment-grid">
            <div class="punishment-box">
              <div class="punishment-tag">Old Punishment</div>
              <div class="punishment-text">${this.escapeHtml(item.punishment_old)}</div>
            </div>
            <div class="punishment-box">
              <div class="punishment-tag">New Punishment</div>
              <div class="punishment-text">${this.escapeHtml(item.punishment_new)}</div>
            </div>
          </div>
        </section>

        <section class="explanation-card" aria-labelledby="explanation-heading">
          <div class="section-label" id="explanation-heading">Plain-English Legal Analysis</div>
          <p class="explanation-text">${glossaryManager.annotateExplanationHtml(item.explanation)}</p>

          <div class="tags-row">
            ${(item.tags || []).map(t => `<span class="tag-item">#${this.escapeHtml(t)}</span>`).join('')}
          </div>

          <div class="verification-footer">
            <a href="#/corrections">${notice('report')}</a>
            <span class="source-citation">
              <strong>Source:</strong> ${this.escapeHtml(item.source || 'The Gazette of India')}
            </span>
            <span>
              <a href="https://egazette.gov.in" target="_blank" rel="noopener noreferrer" style="font-size: 0.825rem;">
                Official Gazette Portal &nearr;
              </a>
            </span>
          </div>
        </section>

        <section class="study-panel" id="section-tools"></section>
        ${casesManager.renderSectionCasesBlock(item)}

        ${relationsManager.renderDetailRelatedBlock(item)}

        <nav style="display: flex; justify-content: space-between; gap: 16px; margin-top: 32px;" aria-label="Adjacent provisions">
          ${prevItem ? `
            <a href="#/section/${prevItem.id}" class="btn btn-outline">
              &larr; Prev: ${this.formatSections(prevItem.bns)}
            </a>
          ` : '<div></div>'}
          ${nextItem ? `
            <a href="#/section/${nextItem.id}" class="btn btn-outline">
              Next: ${this.formatSections(nextItem.bns)} &rarr;
            </a>
          ` : '<div></div>'}
        </nav>
      </article>
    `;

    sectionTools(item);
    const shareBtn = document.getElementById('detail-share-btn');
    if (shareBtn) {
      shareBtn.onclick = () => {
        navigator.clipboard.writeText(window.location.href).then(() => {
          this.showToast('Section link copied to clipboard!');
        });
      };
    }

    const shareCardBtn = document.getElementById('detail-share-card-btn');
    if (shareCardBtn) {
      shareCardBtn.onclick = () => this.generateSectionShareCard(item);
    }

    const pinBtn = document.getElementById('detail-pin-btn');
    if (pinBtn) {
      pinBtn.onclick = () => {
        const res = storage.toggleCompare(item.id);
        if (!res.success && res.reason === 'max_reached') {
          this.showToast('Maximum 3 sections can be pinned.');
          return;
        }
        pinBtn.classList.toggle('pinned', res.added);
        pinBtn.innerHTML = `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="${res.added ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
            <path d="M16 12V4a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v8l-2 3v2h6v5l1 1 1-1v-5h6v-2l-2-3z"></path>
          </svg>
          ${res.added ? 'Pinned' : 'Pin to Compare'}
        `;
        this.showToast(res.added ? 'Pinned for side-by-side comparison' : 'Unpinned from comparison');
        this.renderCompareTray();
      };
    }

    const bookmarkBtn = document.getElementById('detail-bookmark-btn');
    if (bookmarkBtn) {
      bookmarkBtn.onclick = () => {
        const newState = storage.toggleBookmark(item.id);
        bookmarkBtn.classList.toggle('active', newState);
        bookmarkBtn.innerHTML = `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="${newState ? '#D97706' : 'none'}" stroke="currentColor" stroke-width="2">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
          </svg>
          ${newState ? 'Saved' : 'Bookmark'}
        `;
        this.showToast(newState ? 'Added to My Sections' : 'Removed from My Sections');
      };
    }

    this.initReadingProgressBar();
    this.renderCompareTray();
    relationsManager.bindDetailEvents(this.router);
    this.bindCardActions();
  },

  // -------------------------------------------------------------
  // View 2b: Punishment & BNSS Classification Explorer
  // -------------------------------------------------------------
  renderPunishmentsView(query = {}) {
    punishmentsExplorer.render(this.appContainer, query);
    this.renderCompareTray();
  },

  // -------------------------------------------------------------
  // View 2c: Landmark Case Law Explorer (#/cases)
  // -------------------------------------------------------------
  async renderCasesView(query = {}) {
    await casesManager.renderCasesPage(this.appContainer, query);
    this.renderCompareTray();
  },

  // -------------------------------------------------------------
  // View 2d: Multilingual Legal Glossary (#/glossary)
  // -------------------------------------------------------------
  async renderGlossaryView(query = {}) {
    await glossaryManager.renderGlossaryPage(this.appContainer, query);
    this.renderCompareTray();
  },

  renderNotFoundView(path = '') {
    document.title = 'Page Not Found — BNS Mapper';
    this.appContainer.innerHTML = `
      <section class="empty-state status-brand-page" aria-labelledby="not-found-title">
        <svg width="64" height="64" aria-hidden="true" style="margin-bottom: 16px;">
          <use href="#bns-logo-symbol" />
        </svg>
        <h1 id="not-found-title">Page Not Found (404)</h1>
        <p style="max-width: 480px; margin: 8px auto 20px;">
          We could not find <code>${this.escapeHtml(path)}</code>. Use the button below to return to the BNS Mapper home screen.
        </p>
        <a href="#/" class="btn btn-primary">Back to Home &rarr;</a>
      </section>
    `;
  },

  renderOfflineView() {
    document.title = 'Offline Mode — BNS Mapper';
    this.appContainer.innerHTML = `
      <section class="empty-state status-brand-page" aria-labelledby="offline-title">
        <svg width="64" height="64" aria-hidden="true" style="margin-bottom: 16px;">
          <use href="#bns-logo-symbol" />
        </svg>
        <h1 id="offline-title">You Are Currently Offline</h1>
        <p style="max-width: 500px; margin: 8px auto 20px;">
          Cached BNS chapters, search, glossary, and saved sections continue to work offline. Reconnect anytime to sync updates.
        </p>
        <a href="#/" class="btn btn-primary">Back to Home &rarr;</a>
      </section>
    `;
  },

  generateSectionShareCard(item) {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 630;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Brand Navy background
    ctx.fillStyle = '#1B2A4A';
    ctx.fillRect(0, 0, 1200, 630);

    // Subtle Paper card frame
    ctx.fillStyle = '#F6F0E2';
    ctx.beginPath();
    ctx.roundRect(48, 48, 1104, 534, 24);
    ctx.fill();

    // Amber top accent bar
    ctx.fillStyle = '#E8A33D';
    ctx.fillRect(48, 48, 1104, 14);

    // Mini brand icon mark
    ctx.fillStyle = '#1B2A4A';
    ctx.beginPath();
    ctx.roundRect(92, 92, 64, 64, 14);
    ctx.fill();
    ctx.strokeStyle = '#8C9BB8';
    ctx.lineWidth = 3;
    ctx.strokeRect(104, 108, 22, 30);
    ctx.fillStyle = '#F6F0E2';
    ctx.fillRect(122, 114, 22, 30);
    ctx.fillStyle = '#E8A33D';
    ctx.beginPath();
    ctx.arc(124, 140, 8, 0, Math.PI * 2);
    ctx.fill();

    // Header brand text
    ctx.fillStyle = '#1B2A4A';
    ctx.font = 'bold 30px Georgia, serif';
    ctx.fillText('BNS Mapper', 174, 134);

    // Mapping headline
    const ipcLabel = this.formatSections(item.ipc);
    const bnsLabel = this.formatSections(item.bns);
    ctx.fillStyle = '#E8A33D';
    ctx.beginPath();
    ctx.roundRect(92, 195, 520, 64, 12);
    ctx.fill();

    ctx.fillStyle = '#1B2A4A';
    ctx.font = 'bold 34px monospace';
    ctx.fillText(`${codes(item)[0]} ${ipcLabel}  →  ${codes(item)[1]} ${bnsLabel}`, 116, 238);

    // Title
    ctx.fillStyle = '#1B2A4A';
    ctx.font = 'bold 40px Georgia, serif';
    const titleWords = String(item.title || '').split(' ');
    let line = '';
    let y = 325;
    for (const w of titleWords) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > 1000 && y < 425) {
        ctx.fillText(line, 92, y);
        line = w;
        y += 50;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, 92, y, 1000);

    // Chapter + Disclaimer footer
    ctx.fillStyle = '#5B6B8A';
    ctx.font = '24px sans-serif';
    ctx.fillText(legalText('brief'), 92, 514, 1000);
    ctx.fillText(legalText('pending'), 92, 553, 1000);

    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${item.id}-share-card.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      this.showToast('Share card PNG downloaded!', 'success');
    }, 'image/png');
  },

  // -------------------------------------------------------------
  // View 3: Chapter Browser (Chapters Index Grouping)
  // -------------------------------------------------------------
  renderChaptersView({ filterChange = 'all' } = {}) {
    document.title = 'BNS Chapters I–XX Browser — BNS Mapper';
    const allSections = searchEngine.getAllSections();
    const filtered = filterChange === 'all'
      ? allSections
      : allSections.filter(s => s.change === filterChange);

    const chaptersMap = new Map();
    filtered.forEach(item => {
      const ch = item.chapter || 'I';
      if (!chaptersMap.has(ch)) chaptersMap.set(ch, []);
      chaptersMap.get(ch).push(item);
    });

    const direction = storage.getDirection();
    const isIpcToBns = direction === DIRECTIONS.IPC_TO_BNS;

    this.appContainer.innerHTML = `
      <section class="chapters-view-container" aria-labelledby="chapters-title">
        <div style="margin-bottom: 20px;">
          <h1 id="chapters-title" style="font-size: 2rem; margin-bottom: 8px;">Chapter Browser</h1>
          <p>Explore provisions organized by BNS chapters (Chapters I to XX) with multi-section mappings.</p>
        </div>

        <div class="filter-pills-row" style="justify-content: flex-start; margin-bottom: 24px;" role="radiogroup" aria-label="Filter chapters by change type">
          ${['all', 'renumbered', 'modified', 'merged', 'split', 'new', 'omitted'].map(type => `
            <button class="filter-pill ${filterChange === type ? 'active' : ''}" data-chapter-filter="${type}" role="radio" aria-checked="${filterChange === type}">
              ${type.charAt(0).toUpperCase() + type.slice(1)}
            </button>
          `).join('')}
        </div>

        <div class="chapters-container">
          ${Array.from(chaptersMap.entries()).map(([chKey, items]) => {
            const chTitle = this.getChapterTitle(chKey);
            return `
              <div class="chapter-group">
                <div class="chapter-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                  <div>
                    <h2 class="chapter-title">
                      <a href="#/chapters/${chKey.toLowerCase()}" style="color: var(--text-primary); text-decoration: none;">
                        Chapter ${this.escapeHtml(chKey)}: ${this.escapeHtml(chTitle)}
                      </a>
                    </h2>
                  </div>
                  <div style="display: flex; align-items: center; gap: 10px;">
                    <span class="chapter-count-badge">${items.length} ${items.length === 1 ? 'section' : 'sections'}</span>
                    <a href="#/chapters/${chKey.toLowerCase()}" class="btn btn-outline" style="font-size: 0.8rem; padding: 4px 10px;">
                      Browse Chapter &rarr;
                    </a>
                  </div>
                </div>
                <div class="chapter-sections-list">
                  ${items.slice(0, 6).map(item => `
                    <a href="#/section/${item.id}" class="chapter-section-item">
                      <div class="sec-info-left">
                        <span class="sec-pill-num">
                          ${isIpcToBns
                            ? `${this.formatSections(item.ipc, codes(item)[0])} &rarr; ${this.formatSections(item.bns, codes(item)[1])}`
                            : `${this.formatSections(item.bns, codes(item)[1])} &rarr; ${this.formatSections(item.ipc, codes(item)[0])}`}
                        </span>
                        <span class="sec-title-text">${this.escapeHtml(item.title)}</span>
                      </div>
                      <div>${this.getBadgeHtml(item.change)}</div>
                    </a>
                  `).join('')}
                  ${items.length > 6 ? `
                    <div style="padding: 10px 14px; text-align: center; background: var(--bg-subtle); border-radius: var(--radius-sm); font-size: 0.85rem;">
                      <a href="#/chapters/${chKey.toLowerCase()}" style="color: var(--accent); font-weight: 600; text-decoration: none;">
                        + View all ${items.length} sections in Chapter ${chKey} with pagination &rarr;
                      </a>
                    </div>
                  ` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </section>
    `;

    document.querySelectorAll('[data-chapter-filter]').forEach(btn => {
      btn.onclick = () => {
        const filter = btn.getAttribute('data-chapter-filter');
        this.renderChaptersView({ filterChange: filter });
      };
    });
    this.renderCompareTray();
  },

  // -------------------------------------------------------------
  // View 3b: Chapter Detail Browser (Section List Inside Chapter)
  // -------------------------------------------------------------
  renderChapterDetailView(chapterKey, query = {}) {
    const rawKey = String(chapterKey || '').trim().toUpperCase();
    const chMeta = this.chaptersIndex.find(c =>
      c.chapter.toUpperCase() === rawKey ||
      String(c.chapter).toUpperCase() === rawKey ||
      c.file.toLowerCase().includes(rawKey.toLowerCase())
    ) || { chapter: rawKey, title: `Chapter ${rawKey}`, range: '1-358' };

    document.title = `BNS Chapter ${chMeta.chapter}: ${chMeta.title} — BNS Mapper`;

    const filterChange = query.filter || 'all';
    const pageSize = query.size ? parseInt(query.size, 10) : getStoredPageSize();
    const paginationStyle = query.style || getStoredPaginationStyle();

    const allSections = searchEngine.getAllSections();
    const chapterSections = allSections.filter(s => s.chapter && s.chapter.toUpperCase() === chMeta.chapter.toUpperCase());
    const filtered = filterChange === 'all'
      ? chapterSections
      : chapterSections.filter(s => s.change === filterChange);

    const totalPages = getPageCount(filtered.length, pageSize);
    const currentPage = clampPage(query.page || 1, totalPages);

    if (query.page && parseInt(query.page, 10) !== currentPage) {
      this.router?.updateQueryParams({ page: currentPage }, { replace: true });
    }

    const displayed = sliceArray(filtered, currentPage, pageSize, paginationStyle === 'loadMore');
    const direction = storage.getDirection();

    this.appContainer.innerHTML = `
      <section class="chapters-view-container" aria-labelledby="chapter-detail-title">
        <div style="margin-bottom: 20px;">
          <div style="margin-bottom: 8px;">
            <a href="#/chapters" class="back-link">&larr; Back to All Chapters</a>
          </div>
          <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px;">
            <div>
              <span class="card-chapter-tag" style="font-size: 0.85rem;">Chapter ${this.escapeHtml(chMeta.chapter)} • Sections ${this.escapeHtml(chMeta.range)}</span>
              <h1 id="chapter-detail-title" style="font-size: 2.2rem; margin: 4px 0 6px;">
                ${this.escapeHtml(chMeta.title)}
              </h1>
              <p style="color: var(--text-secondary); margin: 0;">
                <span>Chapter overview</span>
              </p>
            </div>
            <div>
              <span class="badge badge-renumbered" style="font-size: 0.9rem; padding: 6px 14px;">
                ${chapterSections.length} Total Provisions
              </span>
            </div>
          </div>
        </div>

        <div class="filter-pills-row" style="justify-content: flex-start; margin-bottom: 24px;" role="radiogroup" aria-label="Filter chapter sections by change type">
          ${['all', 'renumbered', 'modified', 'merged', 'split', 'new', 'omitted'].map(type => `
            <button class="filter-pill ${filterChange === type ? 'active' : ''}" data-ch-filter="${type}" role="radio" aria-checked="${filterChange === type}">
              ${type.charAt(0).toUpperCase() + type.slice(1)}
            </button>
          `).join('')}
        </div>

        <div class="results-section" aria-live="polite">
          <div class="results-meta-bar" id="chapter-results-heading">
            <span class="results-count">
              ${getResultSummary(currentPage, pageSize, filtered.length, 'sections', paginationStyle === 'loadMore')}
              ${filterChange !== 'all' ? `· <em>${this.escapeHtml(i18n.t('filter_' + filterChange, filterChange))}</em>` : ''}
            </span>
          </div>

          ${filtered.length === 0 ? `
            <div class="empty-state">
              <h3>No provisions matching filter "${this.escapeHtml(filterChange)}"</h3>
              <p>Try switching to "All" to browse all sections in this chapter.</p>
            </div>
          ` : `
            <div class="sections-grid page-crossfade">
              ${displayed.map(item => this.renderSectionCard(item, direction)).join('')}
            </div>

            <div id="chapter-detail-pagination-container">
              ${renderPaginationHtml({
                currentPage,
                totalPages,
                totalItems: filtered.length,
                pageSize,
                paginationStyle,
                itemLabel: 'sections'
              })}
            </div>
          `}
        </div>
      </section>
    `;

    document.querySelectorAll('[data-ch-filter]').forEach(btn => {
      btn.onclick = () => {
        const f = btn.getAttribute('data-ch-filter');
        this.router?.updateQueryParams({ filter: f === 'all' ? null : f, page: 1 });
      };
    });

    const pagContainer = document.getElementById('chapter-detail-pagination-container');
    if (pagContainer) {
      bindPaginationEvents(pagContainer, {
        onPageChange: (newPage) => {
          this.router?.updateQueryParams({ page: newPage });
        },
        onPageSizeChange: (newSize) => {
          const newPage = calculatePageForNewPageSize(currentPage, pageSize, newSize);
          this.router?.updateQueryParams({ size: newSize, page: newPage });
        },
        onStyleChange: (newStyle) => {
          this.router?.updateQueryParams({ style: newStyle });
        },
        onPrefetchNext: (nextPage) => {
          sliceArray(filtered, nextPage, pageSize, false);
        },
        scrollTarget: document.querySelector('.results-section'),
        listHeading: document.getElementById('chapter-results-heading')
      });
    }

    announcePaginationChange(currentPage, totalPages, filtered.length, pageSize, 'sections');
    this.bindCardActions();
    this.initCardTilt();
    this.renderCompareTray();
  },

  // -------------------------------------------------------------
  // View 4: Bookmarks & Printable Cheat Sheet View
  // -------------------------------------------------------------
  renderBookmarksView(query = {}) {
    document.title = 'My Sections & Cheat Sheet — BNS Mapper';
    const bookmarkedIds = storage.getBookmarks();
    const allSections = searchEngine.getAllSectionsCombined();
    const savedSections = allSections.filter(s => bookmarkedIds.includes(s.id));
    const direction = storage.getDirection();

    const pageSize = query.size ? parseInt(query.size, 10) : getStoredPageSize();
    const paginationStyle = query.style || getStoredPaginationStyle();
    const totalPages = getPageCount(savedSections.length, pageSize);
    const currentPage = clampPage(query.page || 1, totalPages);

    if (query.page && parseInt(query.page, 10) !== currentPage) {
      this.router?.updateQueryParams({ page: currentPage }, { replace: true });
    }

    const displayed = sliceArray(savedSections, currentPage, pageSize, paginationStyle === 'loadMore');

    this.appContainer.innerHTML = `
      <section class="bookmarks-view" aria-labelledby="bookmarks-title">
        <div class="print-header">
          <svg class="print-header-logo" width="42" height="42" aria-hidden="true">
            <use href="#bns-logo-symbol" />
          </svg>
          <div>
            <p class="print-header-title" style="font-size: 20pt; font-weight: 700; margin: 0;">BNS Mapper — My Sections Cheat Sheet</p>
            <p>Indian Penal Code &harr; Bharatiya Nyaya Sanhita Quick Reference Guide</p>
          </div>
        </div>

        <section class="study-panel" id="library-tools"></section>
        <div class="bookmarks-view-header">
          <div>
            <h1 id="bookmarks-title" style="font-size: 2rem; margin-bottom: 4px;">My Saved Sections</h1>
            <p>Your custom study list saved locally on this browser (${savedSections.length} sections bookmarked).</p>
          </div>

          <div style="display: flex; gap: 8px;">
            ${savedSections.length > 0 ? `
              <button id="print-cheat-sheet-btn" class="btn btn-primary" title="Print as quick reference cheat sheet">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="6 9 6 2 18 2 18 9"></polyline>
                  <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path>
                  <rect x="6" y="14" width="12" height="8"></rect>
                </svg>
                Print Cheat Sheet
              </button>
              <button id="clear-bookmarks-btn" class="btn btn-outline" title="Clear all saved bookmarks">
                Clear All
              </button>
            ` : ''}
          </div>
        </div>

        ${savedSections.length === 0 ? `
          <div class="empty-state">
            <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true" focusable="false">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
            </svg>
            <h3>No Bookmarked Sections Yet</h3>
            <p>Click the star icon on any section card or detail page to build your custom cheat sheet.</p>
            <div style="margin-top: 20px;">
              <a href="#/" class="btn btn-primary">Browse & Search Sections</a>
            </div>
          </div>
        ` : `
          <div class="results-meta-bar" style="margin-bottom: 12px;">
            <span class="results-count">
              ${getResultSummary(currentPage, pageSize, savedSections.length, 'saved sections', paginationStyle === 'loadMore')}
            </span>
          </div>

          <div class="cheat-sheet-table-wrap">
            <table class="cheat-sheet-table" aria-label="Bookmarked sections cheat sheet">
              <thead>
                <tr>
                  <th>Old Section</th>
                  <th>New Sanhita</th>
                  <th>Offence / Provision</th>
                  <th>Change Type</th>
                  <th>New Punishment</th>
                  <th>Summary</th>
                </tr>
              </thead>
              <tbody>
                ${displayed.map(item => `
                  <tr>
                    <td><strong>${this.formatSections(item.ipc, codes(item)[0])}</strong></td>
                    <td><strong style="color: var(--accent);">${this.formatSections(item.bns, codes(item)[1])}</strong></td>
                    <td><a href="#/section/${item.id}"><strong>${this.escapeHtml(item.title)}</strong></a></td>
                    <td>${this.getBadgeHtml(item.change)}</td>
                    <td style="font-size: 0.825rem;">${this.escapeHtml(item.punishment_new)}</td>
                    <td style="font-size: 0.825rem;">${this.escapeHtml(item.explanation)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>

          <div style="margin-top: 36px;">
            <div class="section-label">Detailed Saved Cards</div>
            <div class="sections-grid page-crossfade">
              ${displayed.map(item => this.renderSectionCard(item, direction)).join('')}
            </div>
          </div>

          <div id="bookmarks-pagination-container">
            ${renderPaginationHtml({
              currentPage,
              totalPages,
              totalItems: savedSections.length,
              pageSize,
              paginationStyle,
              itemLabel: 'saved sections'
            })}
          </div>
        `}
      </section>
    `;

    libraryTools(allSections, () => this.renderBookmarksView());
    const printBtn = document.getElementById('print-cheat-sheet-btn');
    if (printBtn) printBtn.onclick = () => window.print();

    const clearBtn = document.getElementById('clear-bookmarks-btn');
    if (clearBtn) {
      clearBtn.onclick = () => {
        if (confirm(i18n.text('Clear all your saved bookmarks?'))) {
          storage.clearBookmarks();
          this.renderBookmarksView();
        }
      };
    }

    const pagContainer = document.getElementById('bookmarks-pagination-container');
    if (pagContainer) {
      bindPaginationEvents(pagContainer, {
        onPageChange: (newPage) => {
          this.router?.updateQueryParams({ page: newPage });
        },
        onPageSizeChange: (newSize) => {
          const newPage = calculatePageForNewPageSize(currentPage, pageSize, newSize);
          this.router?.updateQueryParams({ size: newSize, page: newPage });
        },
        onStyleChange: (newStyle) => {
          this.router?.updateQueryParams({ style: newStyle });
        },
        onPrefetchNext: (nextPage) => {
          sliceArray(savedSections, nextPage, pageSize, false);
        },
        scrollTarget: document.querySelector('.bookmarks-view-header'),
        listHeading: document.getElementById('bookmarks-title')
      });
    }

    this.bindCardActions();
    this.renderCompareTray();
  },

  // -------------------------------------------------------------
  // View 5: QUIZ MODE & PROGRESS DASHBOARD
  // -------------------------------------------------------------
  renderQuizView({ mode = 'mixed', chapter = 'all', difficulty = 'medium', page = 1, size = 5 } = {}) {
    document.title = 'Quiz & Exam Practice — BNS Mapper';
    const stats = storage.getQuizStats();
    const allChapters = [...new Set(searchEngine.getAllSections().map(s => s.chapter))];
    const historyPage = parseInt(page, 10) || 1;
    const historySize = parseInt(size, 10) || 5;

    this.appContainer.innerHTML = `
      <section class="quiz-container" aria-labelledby="quiz-page-title">
        <section class="study-panel" id="daily-quiz"></section>
        <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px; margin-bottom: 20px;">
          <div>
            <h1 id="quiz-page-title" style="font-size: 2rem; margin-bottom: 4px;">${this.escapeHtml(i18n.t('quiz_title', 'Law Student Quiz Mode'))}</h1>
            <p>${this.escapeHtml(i18n.t('quiz_subtitle', 'Test your knowledge of the transition from IPC to BNS with instant feedback.'))}</p>
          </div>
          <div style="display: flex; gap: 8px;">
            <a href="#/flashcards" class="btn btn-outline">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="2" y="4" width="20" height="16" rx="2"></rect>
                <path d="M7 15h10M7 9h10"></path>
              </svg>
              Leitner Flashcards
            </a>
          </div>
        </div>

        <div class="detail-header-card" style="margin-bottom: 24px; padding: 20px;">
          <div style="display: grid; grid-template-columns: 1fr; gap: 16px;">
            <div>
              <div class="section-label">Select Mode</div>
              <div class="filter-pills-row" style="justify-content: flex-start;">
                <button class="filter-pill ${mode === 'mixed' ? 'active' : ''}" data-quiz-mode="mixed">${this.escapeHtml(i18n.t('quiz_mode_mixed', 'Mixed Exam (8 Qs)'))}</button>
                <button class="filter-pill ${mode === 'timed' ? 'active' : ''}" data-quiz-mode="timed">${this.escapeHtml(i18n.t('quiz_mode_timed', 'Timed 60s Challenge'))}</button>
                <button class="filter-pill ${mode === 'match' ? 'active' : ''}" data-quiz-mode="match">${this.escapeHtml(i18n.t('quiz_mode_match', 'Match the Pairs Game'))}</button>
                <button class="filter-pill ${mode === 'cases' ? 'active' : ''}" data-quiz-mode="cases">${this.escapeHtml(i18n.t('quiz_mode_cases', 'Landmark Cases Quiz'))}</button>
                <button class="filter-pill ${mode === 'glossary_meaning' ? 'active' : ''}" data-quiz-mode="glossary_meaning">${this.escapeHtml(i18n.t('quiz_mode_glossary_meaning', 'Glossary: Pick Meaning'))}</button>
                <button class="filter-pill ${mode === 'glossary_match' ? 'active' : ''}" data-quiz-mode="glossary_match">${this.escapeHtml(i18n.t('quiz_mode_glossary_match', 'Glossary: Match Term'))}</button>
                <button class="filter-pill ${mode === 'glossary_reverse' ? 'active' : ''}" data-quiz-mode="glossary_reverse">${this.escapeHtml(i18n.t('quiz_mode_glossary_reverse', 'Glossary: HI/BN → EN'))}</button>
              </div>
            </div>

            ${(mode !== 'match' && mode !== 'glossary_match') ? `
              <div style="display: flex; flex-wrap: wrap; gap: 20px;">
                <div>
                  <div class="section-label">Chapter Filter</div>
                  <select id="quiz-chapter-select" style="padding: 6px 12px; border-radius: var(--radius-md); border: 1px solid var(--border-color); background: var(--bg-surface); color: var(--text-primary); font-size: 0.9rem;">
                    <option value="all">All Chapters</option>
                    ${allChapters.map(ch => `<option value="${this.escapeHtml(ch)}" ${chapter === ch ? 'selected' : ''}>Chapter ${this.escapeHtml(ch)}</option>`).join('')}
                  </select>
                </div>
                <div>
                  <div class="section-label">Difficulty</div>
                  <div class="filter-pills-row" style="margin: 0; justify-content: flex-start;">
                    ${['easy', 'medium', 'hard'].map(d => `
                      <button class="filter-pill ${difficulty === d ? 'active' : ''}" data-quiz-diff="${d}">
                        ${d.charAt(0).toUpperCase() + d.slice(1)}
                      </button>
                    `).join('')}
                  </div>
                </div>
              </div>
            ` : ''}

            <div>
              <button id="start-quiz-btn" class="btn btn-primary" style="padding: 10px 24px; font-size: 1rem;">
                Start Practice Session &rarr;
              </button>
            </div>
          </div>
        </div>

        <div id="quiz-play-area"></div>

        <section style="margin-top: 40px;" aria-labelledby="dashboard-title">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px;">
            <h2 id="dashboard-title" style="font-size: 1.5rem;">Study Performance Dashboard</h2>
            <div class="streak-flame ${stats.currentStreak >= 3 ? 'celebration-burst' : ''}" title="Consecutive sessions with 70%+ score">
              🔥 <span>${stats.currentStreak} Session Streak</span> (Max: ${stats.maxStreak})
            </div>
          </div>

          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px;">
            <div class="punishment-box">
              <div class="punishment-tag">Total Questions Attempted</div>
              <div style="font-size: 1.6rem; font-weight: 700; color: var(--accent);">${stats.totalAttempted}</div>
            </div>
            <div class="punishment-box">
              <div class="punishment-tag">Overall Accuracy</div>
              <div style="font-size: 1.6rem; font-weight: 700; color: #19682C;">
                ${stats.totalAttempted > 0 ? Math.round((stats.totalCorrect / stats.totalAttempted) * 100) : 0}%
              </div>
            </div>
            <div class="punishment-box">
              <div class="punishment-tag">Badges Unlocked</div>
              <div style="font-size: 1.6rem; font-weight: 700; color: #D97706;">${(stats.badges || []).length}</div>
            </div>
          </div>

          <div class="chart-container">
            <div class="section-label" style="margin-bottom: 8px;">Recent Session Accuracy (%)</div>
            ${this.renderHistorySvgChart(stats.history)}
          </div>

          <div class="chart-container" style="margin-top: 24px;">
            <div class="section-label" style="margin-bottom: 12px;">Weak Chapters &amp; Focused Revision</div>
            ${this.renderWeakChaptersDashboard(stats, allChapters)}
          </div>

          <div class="chart-container" style="margin-top: 24px;">
            <div class="section-label" style="margin-bottom: 12px;">Recent Practice Sessions</div>
            ${this.renderQuizHistoryTable(stats.history, historyPage, historySize)}
          </div>
        </section>
      </section>
    `;

    dailyQuiz(searchEngine.getAllSectionsCombined());
    document.querySelectorAll('[data-quiz-mode]').forEach(btn => {
      btn.onclick = () => {
        const m = btn.getAttribute('data-quiz-mode');
        this.renderQuizView({ mode: m, chapter, difficulty, page: historyPage, size: historySize });
      };
    });

    document.querySelectorAll('[data-quiz-diff]').forEach(btn => {
      btn.onclick = () => {
        const d = btn.getAttribute('data-quiz-diff');
        this.renderQuizView({ mode, chapter, difficulty: d, page: historyPage, size: historySize });
      };
    });

    const startBtn = document.getElementById('start-quiz-btn');
    if (startBtn) {
      startBtn.onclick = () => {
        const chSelect = document.getElementById('quiz-chapter-select');
        const selectedCh = chSelect ? chSelect.value : 'all';
        if (mode === 'match' || mode === 'glossary_match') {
          this.startMatchGame(mode);
        } else {
          this.startStandardQuiz({ mode, chapter: selectedCh, difficulty });
        }
      };
    }

    this.bindQuizHistoryPagination(stats.history, historyPage, historySize, mode, chapter, difficulty);
    this.renderCompareTray();
  },

  renderQuizHistoryTable(history = [], page = 1, size = 5) {
    if (!history || history.length === 0) {
      return `
        <div class="empty-state" style="padding: 24px; text-align: center;">
          <p style="margin: 0; color: var(--text-muted);">No recorded quiz sessions yet. Complete a quiz session above to track your diagnostic score history!</p>
        </div>
      `;
    }

    const pageSize = Math.max(1, size || 5);
    const totalPages = getPageCount(history.length, pageSize);
    const currentPage = clampPage(page || 1, totalPages);
    const reversedHistory = history.slice().reverse();
    const displayed = sliceArray(reversedHistory, currentPage, pageSize);

    return `
      <div class="quiz-history-wrapper">
        <div class="cheat-sheet-table-wrap">
          <table class="cheat-sheet-table" aria-label="Practice sessions history">
            <thead>
              <tr>
                <th>Date</th>
                <th>Mode</th>
                <th>Chapter / Topic</th>
                <th>Score</th>
                <th>Accuracy</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              ${displayed.map(h => `
                <tr>
                  <td><strong>${this.escapeHtml(h.date)}</strong></td>
                  <td><span class="badge ${h.mode === 'timed' ? 'badge-modified' : 'badge-renumbered'}">${this.escapeHtml(i18n.t('quiz_mode_' + h.mode, h.mode))}</span></td>
                  <td>${this.escapeHtml(h.chapter || 'All Chapters')}</td>
                  <td><strong>${h.score} / ${h.total}</strong></td>
                  <td><strong>${h.pct}%</strong></td>
                  <td>
                    ${h.pct >= 70 ? `
                      <span style="color: var(--color-success); font-weight: 600;">✔ Passed</span>
                    ` : `
                      <span style="color: var(--color-danger); font-weight: 600;">Needs Revision</span>
                    `}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <div id="quiz-history-pagination-container">
          ${renderPaginationHtml({
            currentPage,
            totalPages,
            totalItems: history.length,
            pageSize,
            paginationStyle: 'pages',
            itemLabel: 'sessions',
            showStyleSelector: false,
            showSizeSelector: false
          })}
        </div>
      </div>
    `;
  },

  bindQuizHistoryPagination(history, currentPage, pageSize, mode, chapter, difficulty) {
    const container = document.getElementById('quiz-history-pagination-container');
    if (!container) return;

    bindPaginationEvents(container, {
      onPageChange: (newPage) => {
        this.renderQuizView({ mode, chapter, difficulty, page: newPage, size: pageSize });
      },
      scrollTarget: document.querySelector('.quiz-history-wrapper')
    });
  },

  renderHistorySvgChart(history) {
    if (!history || history.length === 0) {
      return `<p style="font-size: 0.85rem; color: var(--text-muted); padding: 20px 0; text-align: center;">No completed sessions yet. Start a session above to view your progress trend!</p>`;
    }

    const data = history.slice(-10);
    const width = 640;
    const height = 140;
    const padding = 28;

    const xStep = (width - padding * 2) / (data.length - 1 || 1);
    const points = data.map((d, i) => {
      const x = padding + i * xStep;
      const y = height - padding - (d.pct / 100) * (height - padding * 2);
      return { x, y, pct: d.pct, date: d.date };
    });

    const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

    return `
      <svg class="svg-chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="Quiz accuracy trend chart">
        <line x1="${padding}" y1="${height - padding}" x2="${width - padding}" y2="${height - padding}" stroke="var(--border-strong)" stroke-width="1" />
        <line x1="${padding}" y1="${padding}" x2="${width - padding}" y2="${padding}" stroke="var(--border-light)" stroke-dasharray="4" />
        <text x="4" y="${padding + 4}" fill="var(--text-muted)" font-size="9" font-family="sans-serif">100%</text>
        <text x="4" y="${height - padding}" fill="var(--text-muted)" font-size="9" font-family="sans-serif">0%</text>
        
        <path d="${pathD}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
        
        ${points.map(p => `
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="var(--accent)" />
          <text x="${p.x.toFixed(1)}" y="${(p.y - 8).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="bold" fill="var(--text-primary)">
            ${p.pct}%
          </text>
          <text x="${p.x.toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="8" fill="var(--text-muted)">
            ${p.date}
          </text>
        `).join('')}
      </svg>
    `;
  },

  renderWeakChaptersDashboard(stats, allChapters) {
    const chapterStats = stats.chapterStats || {};
    const attempted = [];

    for (const ch of (allChapters || [])) {
      if (!ch || ch === 'Omitted') continue;
      const cs = chapterStats[ch];
      if (cs && cs.total > 0) {
        const acc = Math.round((cs.correct / cs.total) * 100);
        attempted.push({
          chapter: ch,
          accuracy: acc,
          correct: cs.correct,
          total: cs.total
        });
      }
    }

    if (attempted.length > 0) {
      // Sort by lowest accuracy first (weakest first)
      attempted.sort((a, b) => a.accuracy - b.accuracy);
      const weakest = attempted.filter(a => a.accuracy < 75);

      return `
        <div style="margin-bottom: 8px;">
          ${weakest.length > 0 ? `
            <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px; color: #C62828; font-weight: 600; font-size: 0.95rem;">
              <span>⚠️ Need Attention: ${weakest.length} ${weakest.length === 1 ? 'Chapter has' : 'Chapters have'} accuracy below 75%</span>
            </div>
          ` : `
            <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px; color: #19682C; font-weight: 600; font-size: 0.95rem;">
              <span>✔ Strong Performance across all attempted chapters!</span>
            </div>
          `}
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px;">
            ${attempted.map(item => `
              <div class="punishment-box" style="padding: 12px 16px; border-left: 4px solid ${item.accuracy < 60 ? '#C62828' : (item.accuracy < 80 ? '#D97706' : '#19682C')};">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                  <strong style="font-size: 1rem;">Chapter ${item.chapter}</strong>
                  <span class="badge ${item.accuracy < 60 ? 'badge-omitted' : (item.accuracy < 80 ? 'badge-modified' : 'badge-renumbered')}">
                    ${item.accuracy}% (${item.correct}/${item.total})
                  </span>
                </div>
                <div class="quiz-progress-track" style="height: 6px; margin: 8px 0;">
                  <div class="quiz-progress-fill" style="width: ${item.accuracy}%; background: ${item.accuracy < 60 ? '#C62828' : (item.accuracy < 80 ? '#D97706' : '#19682C')};"></div>
                </div>
                <a href="#/quiz?mode=mixed&chapter=${item.chapter}&diff=medium" class="btn btn-outline" style="width: 100%; text-align: center; padding: 4px 10px; font-size: 0.8rem; margin-top: 6px;">
                  Practice Chapter ${item.chapter} &rarr;
                </a>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }

    // Default suggestions when user hasn't attempted specific chapters yet
    const recommendedChapters = [
      { ch: 'VI', title: 'Offences Affecting Human Body (ss. 100-146)', desc: 'High traffic: Culpable homicide, murder, mob lynching, grievous hurt' },
      { ch: 'XVII', title: 'Offences Against Property (ss. 303-334)', desc: 'High traffic: Theft, new snatching offence, extortion, robbery, cheating' },
      { ch: 'V', title: 'Offences Against Woman & Child (ss. 63-99)', desc: 'Crucial changes: Deceitful marriage promise, gang rape minors, child hiring' },
      { ch: 'XIV', title: 'Public Justice & False Evidence (ss. 227-269)', desc: 'Fabricating evidence, witness intimidation, harbouring, custody escape' }
    ];

    return `
      <div>
        <p style="font-size: 0.9rem; color: var(--text-muted); margin-bottom: 12px;">
          Practice chapter-specific quizzes above to unlock detailed diagnostic accuracy metrics. Recommended high-yield focus chapters for judicial exams:
        </p>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px;">
          ${recommendedChapters.map(r => `
            <div class="punishment-box" style="padding: 12px 16px; border-left: 4px solid var(--accent);">
              <div style="font-weight: 700; font-size: 0.95rem; margin-bottom: 2px;">Chapter ${r.ch}</div>
              <div style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 6px;">${r.title}</div>
              <p style="font-size: 0.8rem; margin-bottom: 10px; line-height: 1.4;">${r.desc}</p>
              <a href="#/quiz?mode=mixed&chapter=${r.ch}&diff=medium" class="btn btn-outline" style="width: 100%; text-align: center; padding: 4px 10px; font-size: 0.8rem;">
                Target Chapter ${r.ch} &rarr;
              </a>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  },

  startStandardQuiz({ mode, chapter, difficulty }) {
    const playArea = document.getElementById('quiz-play-area');
    if (!playArea) return;

    const session = quizEngine.generateQuiz({ mode, chapter, difficulty, questionCount: 8 });
    if (!session || session.questions.length === 0) {
      playArea.innerHTML = `<p>Not enough questions available for this chapter.</p>`;
      return;
    }

    this.renderCurrentQuestion(session, playArea);

    if (mode === 'timed') {
      session.timeLeft = 60;
      session.timerInterval = setInterval(() => {
        session.timeLeft--;
        const timerEl = document.getElementById('quiz-countdown-num');
        const badge = document.querySelector('.quiz-timer-badge');
        if (timerEl) timerEl.textContent = session.timeLeft;
        if (badge && session.timeLeft <= 15) badge.classList.add('urgent');

        if (session.timeLeft <= 0) {
          clearInterval(session.timerInterval);
          this.finishQuizSession(session, playArea);
        }
      }, 1000);
    }
  },

  renderCurrentQuestion(session, container) {
    const q = session.questions[session.currentIndex];
    const progressPct = ((session.currentIndex) / session.questions.length) * 100;

    container.innerHTML = `
      <div class="question-card quiz-card-animated" style="margin-top: 16px;">
        <div class="quiz-header-bar">
          <span style="font-size: 0.85rem; font-weight: 700; color: var(--text-muted);">
            QUESTION ${session.currentIndex + 1} OF ${session.questions.length}
          </span>
          ${session.mode === 'timed' ? `
            <div class="quiz-timer-badge">
              ⏳ <span id="quiz-countdown-num">${session.timeLeft || 60}</span>s left
            </div>
          ` : `
            <span style="font-size: 0.85rem; font-weight: 700; color: var(--accent);">Score: ${session.score}</span>
          `}
        </div>

        <div class="quiz-progress-track">
          <div class="quiz-progress-fill" style="width: ${progressPct}%;"></div>
        </div>

        <div class="question-type-label">
          ${q.type === 'scenario' ? `Case Scenario: ${this.escapeHtml(q.title || 'Practical Legal Application')}` : (q.type === 'true_false' ? 'True or False' : 'Section Mapping')}
        </div>

        <h3 class="question-prompt">${this.escapeHtml(q.prompt)}</h3>

        <div class="options-list">
          ${q.options.map((opt, i) => `
            <button class="quiz-option-btn" data-option-idx="${i}">
              <span>${this.escapeHtml(q.type === 'true_false' ? i18n.text(opt) : opt)}</span>
              <span class="option-check-icon"></span>
            </button>
          `).join('')}
        </div>

        <div id="quiz-feedback-container"></div>
      </div>
    `;

    document.querySelectorAll('[data-option-idx]').forEach(btn => {
      btn.onclick = () => {
        const idx = parseInt(btn.getAttribute('data-option-idx'), 10);
        this.submitAnswer(session, q, idx, container);
      };
    });
  },

  submitAnswer(session, question, selectedIdx, container) {
    const isCorrect = selectedIdx === question.correctIndex;
    if (isCorrect) session.score++;

    session.answers.push({
      questionIndex: session.currentIndex,
      selectedIndex: selectedIdx,
      isCorrect
    });

    document.querySelectorAll('.quiz-option-btn').forEach((b, i) => {
      b.disabled = true;
      if (i === question.correctIndex) {
        b.classList.add('correct', 'correct-reveal');
      } else if (i === selectedIdx && !isCorrect) {
        b.classList.add('wrong', 'wrong-reveal');
      }
    });

    const feedbackContainer = document.getElementById('quiz-feedback-container');
    if (feedbackContainer) {
      feedbackContainer.innerHTML = `
        <div class="quiz-feedback-box">
          <div class="feedback-title" style="color: ${isCorrect ? '#19682C' : '#8E2323'};">
            ${isCorrect ? '✔ Correct Answer!' : '✘ Incorrect.'}
          </div>
          <p class="feedback-text">${this.escapeHtml(question.explanation)}</p>
          <div style="margin-top: 12px; display: flex; justify-content: space-between; align-items: center;">
            ${question.sectionId ? `
              <a href="#/section/${question.sectionId}" class="back-link" style="font-size: 0.85rem;" target="_blank">
                Review § ${question.sectionId} &rarr;
              </a>
            ` : '<div></div>'}
            <button id="quiz-next-btn" class="btn btn-primary" style="padding: 6px 18px;">
              ${session.currentIndex < session.questions.length - 1 ? 'Next Question &rarr;' : 'View Results &rarr;'}
            </button>
          </div>
        </div>
      `;

      const nextBtn = document.getElementById('quiz-next-btn');
      if (nextBtn) {
        nextBtn.onclick = () => {
          session.currentIndex++;
          if (session.currentIndex < session.questions.length) {
            this.renderCurrentQuestion(session, container);
          } else {
            if (session.timerInterval) clearInterval(session.timerInterval);
            this.finishQuizSession(session, container);
          }
        };
      }
    }
  },

  finishQuizSession(session, container) {
    const total = session.questions.length;
    const score = session.score;
    const pct = Math.round((score / total) * 100);

    const savedStats = storage.recordQuizSession({
      score,
      total,
      mode: session.mode,
      chapter: session.chapter
    });

    if (session.answers && session.answers.length > 0) {
      session.answers.forEach(a => {
        const q = session.questions[a.questionIndex];
        if (q && q.chapter) {
          storage.recordQuestionAnswer(q.chapter, a.isCorrect);
        }
      });
    }

    if (pct >= 80 || (savedStats && savedStats.currentStreak >= 3)) {
      this.triggerConfetti();
    }

    container.innerHTML = `
      <div class="question-card quiz-card-animated" style="text-align: center; padding: 40px 20px;">
        <div style="display: inline-flex; align-items: center; gap: 10px; margin-bottom: 12px;">
          <svg width="36" height="36" aria-hidden="true">
            <use href="#bns-logo-symbol" />
          </svg>
          <span style="font-family: var(--font-serif); font-weight: 700; font-size: 1.1rem; color: var(--text-primary);">BNS Mapper</span>
        </div>
        <h3 style="font-size: 2rem; margin-bottom: 8px;">Session Complete!</h3>
        <p style="margin-bottom: 24px;">Here is how you performed on this practice set:</p>

        <div style="position: relative; width: 120px; height: 120px; margin: 0 auto 20px;">
          <svg width="120" height="120" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
            <circle cx="50" cy="50" r="42" stroke="var(--bg-muted)" stroke-width="8" fill="none" />
            <circle id="quiz-score-circle" cx="50" cy="50" r="42" stroke="${pct >= 70 ? 'var(--color-success)' : 'var(--accent)'}" stroke-width="8" fill="none" stroke-linecap="round" stroke-dasharray="264" stroke-dashoffset="264" transform="rotate(-90 50 50)" style="transition: stroke-dashoffset 1s ease-out;" />
          </svg>
          <div style="position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 1.8rem; font-weight: 700; color: var(--text-primary);">
            ${pct}%
          </div>
        </div>

        <div style="font-size: 1.15rem; margin-bottom: 24px;">
          You got <strong>${score}</strong> out of <strong>${total}</strong> questions correct.
          ${pct >= 80 ? '<div style="margin-top: 6px; color: var(--color-success); font-weight: 600;">Outstanding mastery! 🔥</div>' : ''}
        </div>

        <div style="display: flex; justify-content: center; gap: 12px; flex-wrap: wrap;">
          <button id="retry-quiz-btn" class="btn btn-primary">Try Another Set</button>
          <a href="#/flashcards" class="btn btn-outline">Review with Flashcards</a>
        </div>
      </div>
    `;

    setTimeout(() => {
      const circle = document.getElementById('quiz-score-circle');
      if (circle) {
        circle.style.strokeDashoffset = String(264 - Math.round((264 * pct) / 100));
      }
    }, 60);

    const retryBtn = document.getElementById('retry-quiz-btn');
    if (retryBtn) {
      retryBtn.onclick = () => {
        this.renderQuizView({ mode: session.mode, chapter: session.chapter, difficulty: session.difficulty });
      };
    }
  },

  startMatchGame(mode = 'match') {
    const playArea = document.getElementById('quiz-play-area');
    if (!playArea) return;

    const isGlossaryMatch = mode === 'glossary_match';
    const game = isGlossaryMatch
      ? glossaryManager.generateMatchPairs(5)
      : quizEngine.generateMatchPairs(5);
    let selectedLeft = null;
    let selectedRight = null;
    let matchedCount = 0;

    playArea.innerHTML = `
      <div class="question-card" style="margin-top: 16px;">
        <div class="section-label">Interactive Match-the-Pairs</div>
        <p style="font-size: 0.95rem; margin-bottom: 16px;">Click an <strong>Old Law tile</strong> on the left, then click its corresponding <strong>New Sanhita tile</strong> on the right.</p>

        <div class="pairs-grid-container">
          <div style="display: flex; flex-direction: column; gap: 10px;">
            <div style="font-size: 0.8rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">Old Law Provisions</div>
            ${game.leftTiles.map(tile => `
              <div class="pairs-tile" data-pair-id="${tile.id}" data-tile-type="left">
                <div style="font-family: var(--font-mono); font-weight: 700; font-size: 1.1rem; color: var(--text-primary);">${this.escapeHtml(tile.text)}</div>
                <div style="font-size: 0.775rem; color: var(--text-muted);">${this.escapeHtml(tile.subtext)}</div>
              </div>
            `).join('')}
          </div>

          <div style="display: flex; flex-direction: column; gap: 10px;">
            <div style="font-size: 0.8rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">New Sanhita Provisions</div>
            ${game.rightTiles.map(tile => `
              <div class="pairs-tile" data-pair-id="${tile.id}" data-tile-type="right">
                <div style="font-family: var(--font-mono); font-weight: 700; font-size: 1.1rem; color: var(--accent);">${this.escapeHtml(tile.text)}</div>
                <div style="font-size: 0.775rem; color: var(--text-muted);">${this.escapeHtml(tile.subtext)}</div>
              </div>
            `).join('')}
          </div>
        </div>

        <div id="pairs-status-message" style="text-align: center; font-weight: 600; font-size: 0.95rem; color: var(--accent); margin-top: 12px;"></div>
      </div>
    `;

    const statusMsg = document.getElementById('pairs-status-message');

    document.querySelectorAll('.pairs-tile').forEach(tile => {
      tile.onclick = () => {
        if (tile.classList.contains('matched')) return;

        const tileType = tile.getAttribute('data-tile-type');
        const pairId = tile.getAttribute('data-pair-id');

        if (tileType === 'left') {
          document.querySelectorAll('[data-tile-type="left"]').forEach(t => t.classList.remove('selected'));
          tile.classList.add('selected');
          selectedLeft = pairId;
        } else {
          document.querySelectorAll('[data-tile-type="right"]').forEach(t => t.classList.remove('selected'));
          tile.classList.add('selected');
          selectedRight = pairId;
        }

        if (selectedLeft && selectedRight) {
          if (selectedLeft === selectedRight) {
            document.querySelectorAll(`[data-pair-id="${selectedLeft}"]`).forEach(t => {
              t.classList.remove('selected');
              t.classList.add('matched');
            });
            matchedCount++;
            this.showToast('✔ Correct Pair!');
            selectedLeft = null;
            selectedRight = null;

            if (matchedCount === game.totalPairs) {
              storage.recordQuizSession({ score: 5, total: 5, mode: 'match' });
              statusMsg.innerHTML = `<span style="color: #19682C;">🎉 Fantastic! All pairs matched correctly!</span>`;
            }
          } else {
            statusMsg.innerHTML = `<span style="color: #C62828;">Not a match. Try again!</span>`;
            setTimeout(() => {
              document.querySelectorAll('.pairs-tile.selected').forEach(t => t.classList.remove('selected'));
              selectedLeft = null;
              selectedRight = null;
              statusMsg.textContent = '';
            }, 700);
          }
        }
      };
    });
  },

  // -------------------------------------------------------------
  // View 6: LEITNER FLASHCARDS VIEW
  // -------------------------------------------------------------
  renderFlashcardsView() {
    document.title = 'Leitner Spaced Repetition Flashcards — BNS Mapper';
    quizEngine.initFlashcardSession();
    const card = quizEngine.getCurrentFlashcard();
    const boxes = storage.getLeitnerBoxes();

    this.appContainer.innerHTML = `
      <section class="detail-view" aria-labelledby="flashcards-title">
        <nav class="detail-nav-bar">
          <a href="#/quiz" class="back-link">&larr; Back to Quiz Mode</a>
          <button id="reset-leitner-btn" class="btn btn-outline" style="font-size: 0.8rem;">Reset Leitner Boxes</button>
        </nav>

        <div style="text-align: center; margin-bottom: 20px;">
          <h1 id="flashcards-title" style="font-size: 2rem; margin-bottom: 6px;">Leitner Spaced Repetition</h1>
          <p>Click card to flip between Old Law and New Sanhita. Cards advance to Box 5 as you master them.</p>
        </div>

        <div class="leitner-boxes-bar">
          ${[1, 2, 3, 4, 5].map(b => `
            <div class="leitner-box-col">
              <div class="leitner-box-title">Box ${b}</div>
              <div class="leitner-box-count">${(boxes[b] || []).length}</div>
            </div>
          `).join('')}
        </div>

        ${!card ? `
          <div class="empty-state">
            <h3>All Flashcards Reviewed!</h3>
            <p>You have mastered your current pool of cards.</p>
          </div>
        ` : `
          <div class="flashcard-wrapper">
            <div id="active-flashcard" class="flashcard" role="button" aria-label="Flashcard: click to flip" tabindex="0">
              <div class="card-face front">
                <div>
                  <span class="badge badge-renumbered" style="margin-bottom: 12px;">Front: Old Law</span>
                  <div style="font-size: 0.85rem; color: var(--text-muted);">${card.chapter ? `Chapter ${card.chapter}` : ''}</div>
                </div>
                <div style="text-align: center; margin: 32px 0;">
                  <div style="font-family: var(--font-mono); font-size: 2rem; font-weight: 700; color: var(--accent); margin-bottom: 8px;">
                    ${this.formatSections(card.ipc, 'IPC')}
                  </div>
                  <h3 style="font-size: 1.25rem;">${this.escapeHtml(card.title)}</h3>
                </div>
                <div style="text-align: center; font-size: 0.8rem; color: var(--text-muted);">
                  (Tap or press Space to reveal New BNS Section &amp; Changes)
                </div>
              </div>

              <div class="card-face back">
                <div>
                  <span class="badge badge-new" style="margin-bottom: 12px;">Back: New Sanhita</span>
                  <div style="font-family: var(--font-mono); font-size: 1.8rem; font-weight: 700; color: var(--accent);">
                    ${this.formatSections(card.bns, 'BNS')}
                  </div>
                </div>
                <div style="margin: 16px 0;">
                  <div style="font-size: 0.85rem; font-weight: 700; color: var(--text-muted); margin-bottom: 4px;">KEY CHANGE:</div>
                  <p style="font-size: 0.95rem; line-height: 1.5;">${this.escapeHtml(card.explanation)}</p>
                </div>
                <div style="text-align: center; font-size: 0.8rem; color: var(--text-muted);">
                  New Punishment: <strong>${this.escapeHtml(card.punishment_new)}</strong>
                </div>
              </div>
            </div>
          </div>

          <div style="display: flex; justify-content: center; gap: 16px; margin-top: 24px;">
            <button id="flashcard-wrong-btn" class="btn btn-outline" style="color: #C62828; border-color: #FECACA;">
              ✘ Need Practice (Drop to Box 1)
            </button>
            <button id="flashcard-correct-btn" class="btn btn-primary" style="background: #2E7D32;">
              ✔ I Knew It (Advance Box)
            </button>
          </div>
        `}
      </section>
    `;

    const cardEl = document.getElementById('active-flashcard');
    if (cardEl) {
      const flip = () => cardEl.classList.toggle('flipped');
      cardEl.onclick = flip;
      cardEl.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          flip();
        }
      };
    }

    const wrongBtn = document.getElementById('flashcard-wrong-btn');
    const correctBtn = document.getElementById('flashcard-correct-btn');

    if (wrongBtn) {
      wrongBtn.onclick = () => {
        quizEngine.answerFlashcard(false);
        this.renderFlashcardsView();
        this.showToast('Card moved back to Box 1');
      };
    }

    if (correctBtn) {
      correctBtn.onclick = () => {
        const res = quizEngine.answerFlashcard(true);
        this.renderFlashcardsView();
        this.showToast(`Card promoted to Box ${res.newBox}!`);
      };
    }

    const resetBtn = document.getElementById('reset-leitner-btn');
    if (resetBtn) {
      resetBtn.onclick = () => {
        if (confirm(i18n.text('Reset all flashcards back to Box 1?'))) {
          storage.resetLeitner();
          this.renderFlashcardsView();
        }
      };
    }
  },

  // -------------------------------------------------------------
  // View 7: WHAT'S NEW IN BNS (BRAND-NEW OFFENCES)
  // -------------------------------------------------------------
  renderWhatsNew(query = {}) {
    document.title = "What's New in Bharatiya Nyaya Sanhita — BNS Mapper";

    const pageSize = query.size ? parseInt(query.size, 10) : getStoredPageSize();
    const paginationStyle = query.style || getStoredPaginationStyle();
    const allCombined = searchEngine.getAllSectionsCombined();
    const newSections = allCombined.filter(s => s.change === 'new');

    const totalPages = getPageCount(newSections.length, pageSize);
    const currentPage = clampPage(query.page || 1, totalPages);

    if (query.page && parseInt(query.page, 10) !== currentPage) {
      this.router?.updateQueryParams({ page: currentPage }, { replace: true });
    }

    const displayed = sliceArray(newSections, currentPage, pageSize, paginationStyle === 'loadMore');

    this.appContainer.innerHTML = `
      <section class="detail-view" aria-labelledby="whats-new-title">
        <div style="margin-bottom: 24px;">
          <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; margin-bottom: 8px;">
            <h1 id="whats-new-title" style="font-size: 2.2rem; margin: 0;">What's New in Bharatiya Nyaya Sanhita, 2023</h1>
            <span class="badge badge-new" style="font-size: 0.9rem; padding: 6px 14px;">
              ${newSections.length} Brand-New Statutory Provisions
            </span>
          </div>
          <p style="font-size: 1.05rem; color: var(--text-secondary); max-width: 820px; line-height: 1.6;">
            <strong>${newSections.length} codified provisions marked as brand-new</strong>
          </p>
        </div>

        <div class="results-meta-bar" style="margin-bottom: 16px;">
          <span class="results-count">
            ${getResultSummary(currentPage, pageSize, newSections.length, 'new offences', paginationStyle === 'loadMore')}
          </span>
        </div>

        <div class="sections-grid-vertical page-crossfade" style="display: flex; flex-direction: column; gap: 20px;">
          ${displayed.map(sec => `
            <article class="detail-header-card" style="border-left: 4px solid var(--accent); transition: transform 0.2s ease;">
              <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 10px; margin-bottom: 12px;">
                <div>
                  <span class="badge badge-new" style="margin-right: 8px;">NEW OFFENCE</span>
                  <span class="card-chapter-tag">${sec.chapter ? `Chapter ${sec.chapter}` : ''}</span>
                </div>
                <div style="font-family: var(--font-mono); font-weight: 700; color: var(--accent); font-size: 1.1rem;">
                  ${this.formatSections(sec.bns, 'BNS')}
                </div>
              </div>

              <h2 style="font-size: 1.35rem; margin-bottom: 8px;">
                <a href="#/section/${sec.id}" style="color: var(--text-primary); text-decoration: none;">
                  ${this.escapeHtml(sec.title)} &rarr;
                </a>
              </h2>

              <div style="margin-bottom: 12px; font-size: 0.95rem; line-height: 1.5; color: var(--text-secondary);">
                ${this.escapeHtml(sec.new_text)}
              </div>

              <div style="background: var(--bg-subtle); padding: 12px 16px; border-radius: var(--radius-md); margin-bottom: 14px; font-size: 0.9rem;">
                <strong style="color: var(--text-primary);">Prescribed Punishment:</strong>
                <span style="color: var(--accent); font-weight: 600;">${this.escapeHtml(sec.punishment_new)}</span>
              </div>

              <p style="font-size: 0.95rem; line-height: 1.5; margin-bottom: 14px; color: var(--text-primary);">
                <strong>Why This Was Added:</strong> ${this.escapeHtml(sec.explanation)}
              </p>

              <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                <div class="tags-list">
                  ${(sec.tags || []).map(t => `<span class="tag-chip">#${this.escapeHtml(t)}</span>`).join('')}
                </div>
                <a href="#/section/${sec.id}" class="btn btn-outline" style="font-size: 0.85rem; padding: 6px 14px;">
                  View Provision Details &rarr;
                </a>
              </div>
            </article>
          `).join('')}
        </div>

        <div id="whats-new-pagination-container">
          ${renderPaginationHtml({
            currentPage,
            totalPages,
            totalItems: newSections.length,
            pageSize,
            paginationStyle,
            itemLabel: 'new offences'
          })}
        </div>
      </section>
    `;

    const pagContainer = document.getElementById('whats-new-pagination-container');
    if (pagContainer) {
      bindPaginationEvents(pagContainer, {
        onPageChange: (newPage) => {
          this.router?.updateQueryParams({ page: newPage });
        },
        onPageSizeChange: (newSize) => {
          const newPage = calculatePageForNewPageSize(currentPage, pageSize, newSize);
          this.router?.updateQueryParams({ size: newSize, page: newPage });
        },
        onStyleChange: (newStyle) => {
          this.router?.updateQueryParams({ style: newStyle });
        },
        onPrefetchNext: (nextPage) => {
          sliceArray(newSections, nextPage, pageSize, false);
        },
        scrollTarget: document.querySelector('.detail-view'),
        listHeading: document.getElementById('whats-new-title')
      });
    }

    announcePaginationChange(currentPage, totalPages, newSections.length, pageSize, 'new offences');
    this.renderCompareTray();
  },

  // -------------------------------------------------------------
  // View 8: BNS COVERAGE & VERIFICATION DASHBOARD
  // -------------------------------------------------------------
  renderCoverageView(query = {}) {
    document.title = "BNS Coverage & Gazette Verification Dashboard — BNS Mapper";

    const allSections = searchEngine.getAllSections();
    const chaptersIndex = this.chaptersIndex || [];

    // Calculate total BNS sections from 1 to 358
    const totalTarget = 358;
    const bnsInDataset = allSections.filter(s => {
      if (!s.bns || !Array.isArray(s.bns)) return false;
      return s.bns.some(n => {
        const num = parseInt(String(n).replace(/[^0-9]/g, ''), 10);
        return !isNaN(num) && num >= 1 && num <= 358;
      });
    });

    const totalPresent = bnsInDataset.length;
    const verifiedCount = bnsInDataset.filter(s => s.verified === true).length;
    const todoList = bnsInDataset.filter(s => {
      const str = JSON.stringify(s);
      return str.includes('TODO');
    });
    const todoCount = todoList.length;

    const codifiedPct = Math.round((totalPresent / totalTarget) * 100);
    const verifiedPct = Math.round((verifiedCount / totalTarget) * 100);
    const punishmentFilledCount = bnsInDataset.filter(s => s.punishment !== null && s.punishment !== undefined).length;
    const classificationFilledCount = bnsInDataset.filter(s => s.classification !== null && s.classification !== undefined).length;
    const relStats = relationsManager.getStats();

    // Compute metrics per chapter
    const chapterRows = chaptersIndex.map(ch => {
      const chSecs = bnsInDataset.filter(s => s.chapter === ch.chapter);
      const chVerified = chSecs.filter(s => s.verified === true).length;
      const chTodos = chSecs.filter(s => JSON.stringify(s).includes('TODO')).length;
      const targetSecs = ch.sections_count || (ch.end - ch.start + 1);
      const presentCount = chSecs.length;
      const chPct = Math.min(100, Math.round((presentCount / targetSecs) * 100));

      return {
        ...ch,
        targetSecs,
        presentCount,
        verifiedCount: chVerified,
        todoCount: chTodos,
        pct: chPct
      };
    });

    // Pagination for Chapter-by-Chapter breakdown (10 chapters per page)
    const chPageSize = 10;
    const chTotalPages = getPageCount(chapterRows.length, chPageSize);
    const chCurrentPage = clampPage(query.chPage || 1, chTotalPages);
    const displayedChapters = sliceArray(chapterRows, chCurrentPage, chPageSize);

    // Pagination for Section-by-Section table (all 358 sections)
    const secPageSize = query.secSize ? parseInt(query.secSize, 10) : getStoredPageSize();
    const secTotalPages = getPageCount(bnsInDataset.length, secPageSize);
    const secCurrentPage = clampPage(query.secPage || query.page || 1, secTotalPages);
    const displayedSections = sliceArray(bnsInDataset, secCurrentPage, secPageSize);

    this.appContainer.innerHTML = `
      <section class="detail-view" aria-labelledby="coverage-page-title">
        <div style="margin-bottom: 24px;">
          <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; margin-bottom: 8px;">
            <h1 id="coverage-page-title" style="font-size: 2.2rem; margin: 0;">BNS Codification &amp; Verification Dashboard</h1>
            <span class="badge badge-modified" style="font-size: 0.9rem; padding: 6px 14px;">
              All 20 Chapters Accounted For
            </span>
          </div>
          <p style="font-size: 1.05rem; color: var(--text-secondary); max-width: 820px; line-height: 1.6;">
            ${notice('scope')}
          </p>
        </div>

        <!-- High Level Metrics Cards -->
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 16px; margin-bottom: 28px;">
          <div class="punishment-box" style="border-top: 4px solid #19682C;">
            <div class="punishment-tag">Total BNS Sections</div>
            <div style="font-size: 2rem; font-weight: 700; color: #19682C; margin-top: 4px;">
              ${totalPresent} / ${totalTarget}
            </div>
            <div style="font-size: 0.825rem; color: var(--text-muted); margin-top: 4px;">
              ${codifiedPct}% codified in dataset
            </div>
          </div>

          <div class="punishment-box" style="border-top: 4px solid var(--accent);">
            <div class="punishment-tag">Chapters Complete</div>
            <div style="font-size: 2rem; font-weight: 700; color: var(--accent); margin-top: 4px;">
              ${chaptersIndex.length} / 20
            </div>
            <div style="font-size: 0.825rem; color: var(--text-muted); margin-top: 4px;">
              <span>Chapter coverage</span> · 100%
            </div>
          </div>

          <div class="punishment-box" style="border-top: 4px solid #D97706;">
            <div class="punishment-tag">Verified</div>
            <div style="font-size: 2rem; font-weight: 700; color: #D97706; margin-top: 4px;">
              ${verifiedCount} / ${totalTarget}
            </div>
            <div style="font-size: 0.825rem; color: var(--text-muted); margin-top: 4px;">
              ${verifiedPct}% formally verified
            </div>
          </div>

          <div class="punishment-box" style="border-top: 4px solid ${todoCount > 0 ? '#C62828' : '#2E7D32'};">
            <div class="punishment-tag">Open TODOs</div>
            <div style="font-size: 2rem; font-weight: 700; color: ${todoCount > 0 ? '#C62828' : '#2E7D32'}; margin-top: 4px;">
              ${todoCount}
            </div>
            <div style="font-size: 0.825rem; color: var(--text-muted); margin-top: 4px;">
              ${todoCount === 0 ? 'Clean dataset &mdash; zero open TODOs' : 'Provisions requiring resolution'}
            </div>
          </div>

          <div class="punishment-box" style="border-top: 4px solid var(--accent);">
            <div class="punishment-tag">Punishment &amp; Classification</div>
            <div style="font-size: 1.5rem; font-weight: 700; color: var(--accent); margin-top: 4px;">
              ${punishmentFilledCount} / ${totalTarget} <span style="font-size: 0.9rem; color: var(--text-secondary);">Punishment</span>
            </div>
            <div style="font-size: 0.825rem; color: var(--text-muted); margin-top: 4px;">
              ${classificationFilledCount} / ${totalTarget} BNSS classified &bull; <a href="#/punishments">Open Explorer &rarr;</a>
            </div>
          </div>

          <div class="punishment-box" style="border-top: 4px solid #19682C;">
            <div class="punishment-tag">Reviewed Relations</div>
            <div style="font-size: 1.8rem; font-weight: 700; color: #19682C; margin-top: 4px;">
              ${relStats.reviewedCount}
            </div>
            <div style="font-size: 0.825rem; color: var(--text-muted); margin-top: 4px;">
              ${relStats.suggestedCount} suggested awaiting review
            </div>
          </div>

          ${(() => {
            const caseStats = casesManager.getStats();
            const glStats = glossaryManager.getStats();
            const i18nStats = i18n.getStats();
            return `
              <div class="punishment-box" style="border-top: 4px solid #D97706;">
                <div class="punishment-tag">Landmark Cases</div>
                <div style="font-size: 1.5rem; font-weight: 700; color: #D97706; margin-top: 4px;">
                  ${caseStats.verified} / ${caseStats.total} <span style="font-size: 0.85rem; color: var(--text-secondary);">verified</span>
                </div>
                <div style="font-size: 0.825rem; color: var(--text-muted); margin-top: 4px;">
                  <a href="#/cases">Browse Case Law &rarr;</a>
                </div>
              </div>

              <div class="punishment-box" style="border-top: 4px solid var(--accent);">
                <div class="punishment-tag">Multilingual Glossary</div>
                <div style="font-size: 1.35rem; font-weight: 700; color: var(--accent); margin-top: 4px;">
                  ${glStats.total} Terms
                </div>
                <div style="font-size: 0.825rem; color: var(--text-muted); margin-top: 4px;">
                  <span>reviewed</span> · HI ${glStats.hiReviewed}/${glStats.total} &bull; BN ${glStats.bnReviewed}/${glStats.total}
                </div>
              </div>

              <div class="punishment-box" style="border-top: 4px solid #19682C;">
                <div class="punishment-tag">Interface Translations</div>
                <div style="font-size: 1.35rem; font-weight: 700; color: #19682C; margin-top: 4px;">
                  ${i18nStats.totalKeys} UI Keys
                </div>
                <div style="font-size: 0.825rem; color: var(--text-muted); margin-top: 4px;">
                  ${i18nStats.locales.join(' · ').toUpperCase()}
                </div>
              </div>
            `;
          })()}
        </div>

        <!-- Verification Workflow Banner -->
        <div class="detail-header-card" style="background: var(--bg-subtle); border-left: 4px solid var(--accent); margin-bottom: 28px;">
          <h2 style="font-size: 1.25rem; margin-bottom: 8px;">Community Gazette Verification Workflow</h2>
          <p style="font-size: 0.95rem; line-height: 1.6; margin-bottom: 12px;">
            Check the official text before relying on any mapping.
          </p>
          <div style="display: flex; gap: 12px; flex-wrap: wrap;">
            <a href="https://github.com/DatagenieSK/BNS-Mapper/blob/main/CONTRIBUTING.md" target="_blank" rel="noopener" class="btn btn-primary" style="font-size: 0.85rem;">
              Read Verification Guide &rarr;
            </a>
            <a href="https://github.com/DatagenieSK/BNS-Mapper" target="_blank" rel="noopener" class="btn btn-outline" style="font-size: 0.85rem;">
              View Repository on GitHub &nearr;
            </a>
          </div>
        </div>

        <!-- Chapter-by-Chapter Coverage Breakdown with Pagination -->
        <div style="margin-bottom: 16px;">
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 12px;">
            <h2 style="font-size: 1.4rem; margin: 0;">Chapter-by-Chapter Codification &amp; Verification Status</h2>
            <span style="font-size: 0.85rem; color: var(--text-secondary);">
              Showing Chapters ${(chCurrentPage - 1) * chPageSize + 1}–${Math.min(chCurrentPage * chPageSize, chapterRows.length)} of ${chapterRows.length}
            </span>
          </div>
        </div>

        <div style="display: flex; flex-direction: column; gap: 14px;">
          ${displayedChapters.map(ch => `
            <div class="chapter-card" style="padding: 16px 20px;">
              <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 10px; margin-bottom: 10px;">
                <div>
                  <div style="font-size: 0.8rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">
                    Chapter ${ch.chapter} &bull; Sections ${ch.range}
                  </div>
                  <h3 style="font-size: 1.15rem; margin-top: 2px;">
                    <a href="#/chapters/${ch.chapter.toLowerCase()}" style="color: var(--text-primary); text-decoration: none;">
                      ${this.escapeHtml(ch.title)}
                    </a>
                  </h3>
                </div>

                <div style="display: flex; align-items: center; gap: 8px;">
                  <span class="badge ${ch.pct === 100 ? 'badge-renumbered' : 'badge-modified'}">
                    ${ch.presentCount} / ${ch.targetSecs} sections (${ch.pct}%)
                  </span>
                  ${ch.verifiedCount > 0 ? `
                    <span class="badge badge-renumbered" title="Verified against Gazette">
                      ✔ ${ch.verifiedCount} Verified
                    </span>
                  ` : `
                    <span class="badge badge-modified" title="Pending manual gazette review">
                      Pending Verification
                    </span>
                  `}
                  ${ch.todoCount > 0 ? `
                    <span class="badge badge-omitted" title="Open TODO items">
                      ${ch.todoCount} Pending items
                    </span>
                  ` : ''}
                </div>
              </div>

              <!-- Animated Progress Bar -->
              <div class="quiz-progress-track" style="height: 10px; margin-bottom: 8px;" title="${ch.pct}% Codified">
                <div class="quiz-progress-fill" style="width: ${ch.pct}%; background: ${ch.pct === 100 ? '#19682C' : 'var(--accent)'}; transition: width 0.8s cubic-bezier(0.16, 1, 0.3, 1);"></div>
              </div>

              <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.825rem; color: var(--text-muted);">
                <span>Dataset: <code>data/chapters/${ch.file}</code></span>
                <a href="#/chapters/${ch.chapter.toLowerCase()}" class="card-read-more" style="font-size: 0.825rem;">
                  Browse Chapter Sections &rarr;
                </a>
              </div>
            </div>
          `).join('')}
        </div>

        <div id="ch-coverage-pagination-container">
          ${renderPaginationHtml({
            currentPage: chCurrentPage,
            totalPages: chTotalPages,
            totalItems: chapterRows.length,
            pageSize: chPageSize,
            paginationStyle: 'pages',
            itemLabel: 'chapters',
            showStyleSelector: false,
            showSizeSelector: false
          })}
        </div>

        <!-- Section-by-Section Verification Table (Paginated across all 358 sections) -->
        <div style="margin-top: 40px; margin-bottom: 16px;">
          <h2 id="sec-coverage-heading" style="font-size: 1.4rem; margin-bottom: 8px;">Section-by-Section Verification Table</h2>
          <p style="color: var(--text-secondary); font-size: 0.95rem; margin-bottom: 16px;">
            Comprehensive registry of all 358 codified Bharatiya Nyaya Sanhita sections with gazette review statuses.
          </p>

          <div class="results-meta-bar" style="margin-bottom: 12px;">
            <span class="results-count">
              ${getResultSummary(secCurrentPage, secPageSize, bnsInDataset.length, 'sections')}
            </span>
          </div>

          <div class="cheat-sheet-table-wrap">
            <table class="cheat-sheet-table" aria-label="Section-by-section verification table">
              <thead>
                <tr>
                  <th>BNS Section</th>
                  <th>Old IPC</th>
                  <th>Provision Title</th>
                  <th>Chapter</th>
                  <th>Change Type</th>
                  <th>Gazette Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                ${displayedSections.map(sec => {
                  const isTodo = JSON.stringify(sec).includes('TODO');
                  return `
                    <tr>
                      <td><strong style="color: var(--accent); font-family: var(--font-mono);">${this.formatSections(sec.bns, 'BNS')}</strong></td>
                      <td><strong>${this.formatSections(sec.ipc, 'IPC')}</strong></td>
                      <td><a href="#/section/${sec.id}"><strong>${this.escapeHtml(sec.title)}</strong></a></td>
                      <td><span class="card-chapter-tag">${sec.chapter || '—'}</span></td>
                      <td>${this.getBadgeHtml(sec.change)}</td>
                      <td>
                        ${sec.verified === true ? `
                          <span class="badge badge-renumbered" style="font-size: 0.8rem;">✔ Verified</span>
                        ` : isTodo ? `
                          <span class="badge badge-omitted" style="font-size: 0.8rem;">⚠ TODO Item</span>
                        ` : `
                          <span class="badge badge-modified" style="font-size: 0.8rem;">Pending Review</span>
                        `}
                      </td>
                      <td>
                        <a href="#/section/${sec.id}" class="btn btn-outline" style="font-size: 0.78rem; padding: 4px 8px;">
                          View &rarr;
                        </a>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>

          <div id="sec-coverage-pagination-container">
            ${renderPaginationHtml({
              currentPage: secCurrentPage,
              totalPages: secTotalPages,
              totalItems: bnsInDataset.length,
              pageSize: secPageSize,
              paginationStyle: 'pages',
              itemLabel: 'sections'
            })}
          </div>
        </div>
      </section>
    `;

    // Bind pagination for chapter list
    const chPagContainer = document.getElementById('ch-coverage-pagination-container');
    if (chPagContainer) {
      bindPaginationEvents(chPagContainer, {
        onPageChange: (newPage) => {
          this.router?.updateQueryParams({ chPage: newPage });
        },
        scrollTarget: document.querySelector('.chapter-card')
      });
    }

    // Bind pagination for section table
    const secPagContainer = document.getElementById('sec-coverage-pagination-container');
    if (secPagContainer) {
      bindPaginationEvents(secPagContainer, {
        onPageChange: (newPage) => {
          this.router?.updateQueryParams({ secPage: newPage });
        },
        onPageSizeChange: (newSize) => {
          const newPage = calculatePageForNewPageSize(secCurrentPage, secPageSize, newSize);
          this.router?.updateQueryParams({ secSize: newSize, secPage: newPage });
        },
        scrollTarget: document.getElementById('sec-coverage-heading'),
        listHeading: document.getElementById('sec-coverage-heading')
      });
    }

    this.renderCompareTray();
  },

  // -------------------------------------------------------------
  // View 8: COMPARE MODE (UP TO 3 SECTIONS PINNED)
  // -------------------------------------------------------------
  renderCompareView() {
    document.title = 'Side-by-Side Comparison Mode — BNS Mapper';
    const pinnedIds = storage.getCompareSections();
    const all = searchEngine.getAllSectionsCombined();
    const pinnedSections = all.filter(s => pinnedIds.includes(s.id));

    this.appContainer.innerHTML = `
      <section class="detail-view" style="max-width: 1100px;" aria-labelledby="compare-mode-title">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 24px;">
          <div>
            <h1 id="compare-mode-title" style="font-size: 2rem; margin-bottom: 4px;">Side-by-Side Comparison Mode</h1>
            <p>Pin up to 3 provisions from search results to evaluate differences simultaneously.</p>
          </div>
          ${pinnedSections.length > 0 ? `
            <button id="print-comparison" class="btn btn-primary">Print comparison</button>
            <button id="clear-all-compare-btn" class="btn btn-outline">Clear Pins</button>
          ` : ''}
        </div>

        ${pinnedSections.length === 0 ? `
          <div class="empty-state">
            <h3>No Sections Pinned Yet</h3>
            <p>Use the pin icon (<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display: inline-block; vertical-align: middle;"><path d="M16 12V4a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v8l-2 3v2h6v5l1 1 1-1v-5h6v-2l-2-3z"></path></svg>) on any section card or detail page to pin up to 3 sections here.</p>
            <div style="margin-top: 16px;">
              <a href="#/" class="btn btn-primary">Browse Sections &rarr;</a>
            </div>
          </div>
        ` : `
          <p class="compare-notice">Check the official text before relying on any mapping.</p>
          <div class="compare-grid cols-${pinnedSections.length}">
            ${pinnedSections.map(sec => `
              <div class="compare-col">
                <div style="display: flex; justify-content: space-between; align-items: flex-start;">
                  <div>
                    <div style="font-family: var(--font-mono); font-size: 1.15rem; font-weight: 700; color: var(--accent);">
                      ${this.formatSections(sec.ipc, codes(sec)[0])} &rarr; ${this.formatSections(sec.bns, codes(sec)[1])}
                    </div>
                    ${this.getBadgeHtml(sec.change)}
                  </div>
                  <button class="remove-pin-btn icon-btn" data-unpin-id="${sec.id}" title="Remove from comparison">&times;</button>
                </div>

                <h2 style="font-size: 1.15rem;"><a href="#/section/${sec.id}">${this.escapeHtml(sec.title)}</a></h2>
                ${sectionNotice(sec)}
                <div class="compare-excerpts">
                  <strong>${codes(sec)[0]}</strong>
                  <p lang="en" translate="no">${this.escapeHtml(sec.old_text || '—')}</p>
                  <strong>${codes(sec)[1]}</strong>
                  <p lang="en" translate="no">${this.escapeHtml(sec.new_text || '—')}</p>
                </div>

                <div class="punishment-box">
                  <div class="punishment-tag">New Punishment:</div>
                  <div class="punishment-text" style="font-size: 0.85rem;">${this.escapeHtml(sec.punishment_new)}</div>
                </div>

                <div>
                  <div class="section-label">Plain-English Explainer:</div>
                  <p translate="no" lang="en" style="font-size: 0.85rem; line-height: 1.5;">${this.escapeHtml(sec.explanation)}</p>
                </div>

                <div style="margin-top: auto; padding-top: 12px; border-top: 1px solid var(--border-color);">
                  <a href="#/section/${sec.id}" class="card-read-more">Full Section Comparison &rarr;</a>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </section>
    `;

    document.getElementById('print-comparison')?.addEventListener('click', () => window.print());
    document.querySelectorAll('[data-unpin-id]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-unpin-id');
        storage.toggleCompare(id);
        this.renderCompareView();
        this.renderCompareTray();
      };
    });

    const clearAll = document.getElementById('clear-all-compare-btn');
    if (clearAll) {
      clearAll.onclick = () => {
        storage.clearCompare();
        this.renderCompareView();
        this.renderCompareTray();
      };
    }
  },

  // -------------------------------------------------------------
  // Dynamic Diff Highlighting
  // -------------------------------------------------------------
  computeTextDiff(oldText, newText) {
    if (!oldText || !newText) return { oldHtml: this.escapeHtml(oldText), newHtml: this.escapeHtml(newText) };
    const oldWords = oldText.split(/\s+/);
    const newWords = newText.split(/\s+/);
    const oldSet = new Set(oldWords.map(w => w.toLowerCase().replace(/[^a-z0-9]/g, '')));
    const newSet = new Set(newWords.map(w => w.toLowerCase().replace(/[^a-z0-9]/g, '')));

    const oldHtml = oldWords.map(w => {
      const clean = w.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (clean && !newSet.has(clean) && oldWords.length < 120) {
        return `<span class="diff-del">${this.escapeHtml(w)}</span>`;
      }
      return this.escapeHtml(w);
    }).join(' ');

    const newHtml = newWords.map(w => {
      const clean = w.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (clean && !oldSet.has(clean) && newWords.length < 120) {
        return `<span class="diff-ins">${this.escapeHtml(w)}</span>`;
      }
      return this.escapeHtml(w);
    }).join(' ');

    return { oldHtml, newHtml };
  },

  // -------------------------------------------------------------
  // Reading Progress Bar
  // -------------------------------------------------------------
  initReadingProgressBar() {
    const bar = document.getElementById('reading-progress');
    if (!bar) return;
    bar.classList.add('visible');

    const onScroll = () => {
      const totalHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (totalHeight <= 0) {
        bar.style.width = '0%';
        return;
      }
      const scrolled = (window.scrollY / totalHeight) * 100;
      bar.style.width = `${Math.min(100, Math.max(0, scrolled))}%`;
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  },

  // -------------------------------------------------------------
  // Section of the day
  // -------------------------------------------------------------
  getSectionOfTheDay() {
    const all = searchEngine.getAllSections();
    if (!all || all.length === 0) return null;
    const now = new Date();
    const dayOfYear = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 1000 / 60 / 60 / 24);
    const featuredPool = all.filter(s => ['bns-103', 'bns-304', 'bns-69', 'bns-111', 'bns-316', 'bns-189', 'bns-351', 'bns-14'].includes(s.id));
    if (featuredPool.length > 0) {
      return featuredPool[dayOfYear % featuredPool.length];
    }
    return all[dayOfYear % all.length];
  },

  // -------------------------------------------------------------
  // Desktop 3D Card Tilt (Cached rect + rAF to avoid layout thrashing)
  // -------------------------------------------------------------
  initCardTilt() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (window.matchMedia && !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    document.querySelectorAll('.section-card').forEach(card => {
      let cachedRect = null;
      let rafId = null;

      card.onmouseenter = () => {
        cachedRect = card.getBoundingClientRect();
      };
      card.onmousemove = (e) => {
        if (!cachedRect) cachedRect = card.getBoundingClientRect();
        const clientX = e.clientX;
        const clientY = e.clientY;
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          const x = clientX - cachedRect.left - cachedRect.width / 2;
          const y = clientY - cachedRect.top - cachedRect.height / 2;
          const rotateX = -(y / (cachedRect.height / 2)) * 4.5;
          const rotateY = (x / (cachedRect.width / 2)) * 4.5;
          card.style.transform = `perspective(1000px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translateY(-2px)`;
        });
      };
      card.onmouseleave = () => {
        if (rafId) cancelAnimationFrame(rafId);
        cachedRect = null;
        card.style.transform = '';
      };
    });
  },

  // -------------------------------------------------------------
  // Stats Count-Up Animation
  // -------------------------------------------------------------
  initCountUp() {
    if (this.countUpObserver) {
      this.countUpObserver.disconnect();
      this.countUpObserver = null;
    }
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const elements = document.querySelectorAll('.count-up-target');
    if (!elements.length) return;

    this.countUpObserver = new IntersectionObserver((entries, obs) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const el = entry.target;
          const target = parseInt(el.getAttribute('data-target') || el.textContent, 10);
          if (isNaN(target)) return;
          obs.unobserve(el);

          let current = 0;
          const step = Math.max(1, Math.floor(target / 20));
          const interval = setInterval(() => {
            current += step;
            if (current >= target) {
              el.textContent = target;
              clearInterval(interval);
            } else {
              el.textContent = current;
            }
          }, 25);
        }
      });
    }, { threshold: 0.15 });

    elements.forEach(el => this.countUpObserver.observe(el));
  },

  // -------------------------------------------------------------
  // Celebratory Canvas Confetti Burst Engine
  // -------------------------------------------------------------
  triggerConfetti() {
    const canvas = document.getElementById('confetti-canvas');
    if (!canvas) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ['#883B1B', '#D97706', '#19682C', '#2C4B75', '#5E328A', '#DC2626'];
    const particleCount = 70;
    const particles = [];

    for (let i = 0; i < particleCount; i++) {
      particles.push({
        x: canvas.width / 2 + (Math.random() - 0.5) * 240,
        y: canvas.height * 0.4 + (Math.random() - 0.5) * 120,
        vx: (Math.random() - 0.5) * 15,
        vy: -Math.random() * 12 - 4,
        size: Math.random() * 8 + 4,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * 360,
        rotationSpeed: (Math.random() - 0.5) * 10,
        opacity: 1
      });
    }

    let animationId = null;
    const start = performance.now();

    const render = (time) => {
      const elapsed = time - start;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      let alive = false;
      particles.forEach(p => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.35;
        p.rotation += p.rotationSpeed;
        p.opacity = Math.max(0, 1 - elapsed / 2200);

        if (p.opacity > 0) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = p.opacity;
          ctx.translate(p.x, p.y);
          ctx.rotate((p.rotation * Math.PI) / 180);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
          ctx.restore();
        }
      });

      if (alive && elapsed < 2300) {
        animationId = requestAnimationFrame(render);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        cancelAnimationFrame(animationId);
      }
    };

    requestAnimationFrame(render);
  },

  // -------------------------------------------------------------
  // Command Palette (⌘K / Ctrl+K)
  // -------------------------------------------------------------
  initCommandPalette() {
    const modal = document.getElementById('command-palette-modal');
    const input = document.getElementById('cmd-input');
    const resultsContainer = document.getElementById('cmd-results');
    const triggerBtn = document.getElementById('command-palette-btn');

    if (!modal || !input || !resultsContainer) return;

    let selectedIndex = 0;
    let currentItems = [];

    const openPalette = () => {
      modal.classList.add('open');
      input.value = '';
      input.focus();
      renderItems('');
    };

    const closePalette = () => {
      modal.classList.remove('open');
    };

    this.openCommandPalette = openPalette;
    this.closeCommandPalette = closePalette;

    if (triggerBtn) triggerBtn.onclick = openPalette;

    modal.onclick = (e) => {
      if (e.target === modal) closePalette();
    };

    const renderItems = (query) => {
      const cleanQ = (query || '').trim().toLowerCase();
      const items = [];

      // Static navigation actions
      const actions = [
        { label: 'Go to Search & Explorer', hash: '#/', badge: 'Route' },
        { label: 'Browse 20 Chapters', hash: '#/chapters', badge: 'Route' },
        { label: 'Punishment & Classification Explorer', hash: '#/punishments', badge: 'Route' },
        { label: 'Landmark Case Law Explorer', hash: '#/cases', badge: 'Route' },
        { label: 'Multilingual Legal Glossary (EN / HI / BN)', hash: '#/glossary', badge: 'Route' },
        { label: 'What\'s New in BNS', hash: '#/whats-new', badge: 'Route' },
        { label: 'Scenario Quiz & Practice', hash: '#/quiz', badge: 'Route' },
        { label: 'Flashcards (Leitner System)', hash: '#/flashcards', badge: 'Route' },
        { label: 'Side-by-Side Compare Mode', hash: '#/compare', badge: 'Route' },
        { label: 'Codification & Verification Coverage', hash: '#/coverage', badge: 'Route' },
        { label: 'My Saved Sections Cheat Sheet', hash: '#/bookmarks', badge: 'Route' }
      ];

      actions.forEach(a => {
        if (!cleanQ || a.label.toLowerCase().includes(cleanQ) || i18n.text(a.label).toLowerCase().includes(cleanQ)) {
          items.push({ type: 'action', ...a });
        }
      });

      // Search matching sections
      if (cleanQ) {
        const matches = searchEngine.search(cleanQ).slice(0, 10);

        matches.forEach(s => {
          items.push({
            type: 'section',
            label: `${this.formatSections(s.ipc, codes(s)[0])} → ${this.formatSections(s.bns, codes(s)[1])}: ${s.title}`,
            hash: `#/section/${s.id}`,
            badge: s.change
          });
        });
      }

      currentItems = items;
      selectedIndex = 0;

      if (items.length === 0) {
        resultsContainer.innerHTML = '<div style="padding: 16px; text-align: center; color: var(--text-muted); font-size: 0.85rem;">No results found.</div>';
        return;
      }

      resultsContainer.innerHTML = items.map((it, idx) => `
        <div class="cmd-item ${idx === 0 ? 'selected' : ''}" data-idx="${idx}" data-hash="${it.hash}">
          <div class="cmd-item-left">
            <span>${this.escapeHtml(it.label)}</span>
          </div>
          <span class="cmd-item-badge">${this.escapeHtml(it.badge)}</span>
        </div>
      `).join('');

      resultsContainer.querySelectorAll('.cmd-item').forEach(el => {
        el.onmouseenter = () => {
          resultsContainer.querySelectorAll('.cmd-item').forEach(c => c.classList.remove('selected'));
          el.classList.add('selected');
          selectedIndex = parseInt(el.getAttribute('data-idx'), 10);
        };
        el.onclick = () => {
          window.location.hash = el.getAttribute('data-hash');
          closePalette();
        };
      });
    };

    input.oninput = (e) => {
      renderItems(e.target.value);
    };

    input.onkeydown = (e) => {
      if (e.key === 'Escape') {
        closePalette();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (currentItems.length > 0) {
          selectedIndex = (selectedIndex + 1) % currentItems.length;
          updateSelected();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (currentItems.length > 0) {
          selectedIndex = (selectedIndex - 1 + currentItems.length) % currentItems.length;
          updateSelected();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (currentItems[selectedIndex]) {
          window.location.hash = currentItems[selectedIndex].hash;
          closePalette();
        }
      }
    };

    const updateSelected = () => {
      const allEls = resultsContainer.querySelectorAll('.cmd-item');
      allEls.forEach((el, idx) => {
        if (idx === selectedIndex) {
          el.classList.add('selected');
          el.scrollIntoView({ block: 'nearest' });
        } else {
          el.classList.remove('selected');
        }
      });
    };
  },

  // -------------------------------------------------------------
  // Keyboard Shortcuts Modal (? key)
  // -------------------------------------------------------------
  initShortcutsModal() {
    const modal = document.getElementById('shortcuts-modal');
    const closeBtn = document.getElementById('close-shortcuts-btn');
    const triggerBtn = document.getElementById('shortcuts-help-btn');

    if (!modal) return;

    const openModal = () => modal.classList.add('open');
    const closeModal = () => modal.classList.remove('open');

    this.openShortcutsModal = openModal;
    this.closeShortcutsModal = closeModal;

    if (triggerBtn) triggerBtn.onclick = openModal;
    if (closeBtn) closeBtn.onclick = closeModal;

    modal.onclick = (e) => {
      if (e.target === modal) closeModal();
    };
  },

  // -------------------------------------------------------------
  // First-Time Onboarding Spotlight Tour
  // -------------------------------------------------------------
  tourStep: 0,
  tourSteps: [
    {
      targetSelector: '.search-input-container',
      title: 'Instant Multi-Code Search',
      text: 'Type IPC section numbers (e.g., 302, 420), BNS section numbers (103, 316), or keywords to look up statutory comparisons immediately.'
    },
    {
      targetSelector: '.direction-toggle',
      title: 'Bidirectional Mapping',
      text: 'Toggle between Old (IPC) → New (BNS) and New (BNS) → Old (IPC) to inspect numbering conversions both ways.'
    },
    {
      targetSelector: '.header-nav',
      title: 'Interactive Learning & Tools',
      text: 'Access scenario quizzes with practical judicial problems, spaced-repetition flashcards, and side-by-side comparison mode.'
    }
  ],

  startTour(force = false) {
    if (!force && storage.getTourCompleted()) return;
    const overlay = document.getElementById('tour-overlay');
    if (!overlay) return;

    this.tourStep = 0;
    overlay.classList.add('open');
    this.renderTourStep();

    const skipBtn = document.getElementById('tour-skip-btn');
    const nextBtn = document.getElementById('tour-next-btn');

    if (skipBtn) {
      skipBtn.onclick = () => {
        overlay.classList.remove('open');
        storage.setTourCompleted(true);
      };
    }

    if (nextBtn) {
      nextBtn.onclick = () => {
        this.tourStep++;
        if (this.tourStep >= this.tourSteps.length) {
          overlay.classList.remove('open');
          storage.setTourCompleted(true);
          this.showToast('Tour completed! Press ? anytime for shortcuts.', 'success');
        } else {
          this.renderTourStep();
        }
      };
    }
  },

  renderTourStep() {
    const step = this.tourSteps[this.tourStep];
    const spotlight = document.getElementById('tour-spotlight-box');
    const card = document.getElementById('tour-card');
    const titleEl = document.getElementById('tour-title');
    const textEl = document.getElementById('tour-text');
    const indicator = document.getElementById('tour-step-indicator');
    const nextBtn = document.getElementById('tour-next-btn');

    if (!step || !spotlight || !card) return;

    titleEl.textContent = step.title;
    textEl.textContent = step.text;
    indicator.textContent = `Step ${this.tourStep + 1} of ${this.tourSteps.length}`;
    if (nextBtn) {
      nextBtn.textContent = this.tourStep === this.tourSteps.length - 1 ? 'Finish' : 'Next →';
    }

    const target = document.querySelector(step.targetSelector);
    if (target) {
      const rect = target.getBoundingClientRect();
      const pad = 6;
      spotlight.style.top = `${rect.top + window.scrollY - pad}px`;
      spotlight.style.left = `${rect.left + window.scrollX - pad}px`;
      spotlight.style.width = `${rect.width + pad * 2}px`;
      spotlight.style.height = `${rect.height + pad * 2}px`;

      // Position card below or above target
      const cardTop = rect.bottom + window.scrollY + 14;
      card.style.top = `${cardTop}px`;
      card.style.left = `${Math.max(16, Math.min(window.innerWidth - 340, rect.left + window.scrollX))}px`;
    } else {
      // Fallback center position
      spotlight.style.top = '20%';
      spotlight.style.left = '50%';
      spotlight.style.width = '0px';
      spotlight.style.height = '0px';
      card.style.top = '30%';
      card.style.left = '50%';
      card.style.transform = 'translateX(-50%)';
    }
  },

  // -------------------------------------------------------------
  // Mobile Bottom Nav Indicator
  // -------------------------------------------------------------
  updateBottomNavGlider() {
    const activeItem = document.querySelector('.bottom-nav-item.active');
    const indicator = document.getElementById('bottom-nav-indicator');
    if (!indicator) return;
    indicator.hidden = !activeItem;
    if (!activeItem) return;
    const rect = activeItem.getBoundingClientRect();
    const parentRect = activeItem.parentElement.getBoundingClientRect();
    indicator.style.left = `${rect.left - parentRect.left}px`;
    indicator.style.width = `${rect.width}px`;
  }
};
