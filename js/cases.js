/**
 * Case Law Links Module for BNS Mapper
 * Lazy-loads data/cases.json, renders Landmark Cases on section detail pages,
 * and powers the searchable/filterable Case Law Explorer (#/cases).
 */

import { searchEngine } from './search.js';
import { i18n } from './i18n.js';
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

class CasesManager {
  constructor() {
    this.cases = [];
    this.casesBySection = new Map();
    this.loaded = false;
    this.router = null;
  }

  setRouter(router) {
    this.router = router;
  }

  async ensureLoaded() {
    if (this.loaded) return this.cases;
    try {
      const res = await fetch('./data/cases.json');
      if (res.ok) {
        const list = await res.json();
        this.init(list);
      }
    } catch (e) {
      console.warn('Could not load cases.json:', e);
    }
    this.loaded = true;
    return this.cases;
  }

  init(casesList = []) {
    this.cases = Array.isArray(casesList) ? casesList : [];
    this.casesBySection.clear();
    for (const c of this.cases) {
      if (Array.isArray(c.maps_to)) {
        for (const secId of c.maps_to) {
          if (!this.casesBySection.has(secId)) this.casesBySection.set(secId, []);
          this.casesBySection.get(secId).push(c);
        }
      }
    }
    this.loaded = true;
  }

  getAllCases() {
    return this.cases;
  }

  getCasesForSection(sectionId) {
    return this.casesBySection.get(sectionId) || [];
  }

  getStats() {
    return {
      total: this.cases.length,
      verified: this.cases.filter(c => c.verified === true).length
    };
  }

  escapeHtml(str) {
    if (!str && str !== 0) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  renderSectionCasesBlock(item) {
    const list = this.getCasesForSection(item.id);
    const bnsStr = Array.isArray(item.bns) ? item.bns.join(' / ') : item.bns;

    return `
      <section class="cases-section-block" aria-labelledby="landmark-cases-heading">
        <div class="related-header-row">
          <div>
            <div class="section-label" id="landmark-cases-heading" style="margin-bottom: 2px;">Landmark Cases</div>
            <p class="cases-study-note">
              ${this.escapeHtml(i18n.t('cases_disclaimer', 'Case summaries are study aids. Read the full judgment before relying on them.'))}
            </p>
          </div>
          <a href="#/cases?sec=${this.escapeHtml(item.id)}" class="btn btn-outline" style="font-size: 0.82rem; padding: 5px 12px;">
            All Cases &rarr;
          </a>
        </div>

        ${list.length === 0 ? `
          <div class="detail-header-card" style="padding: 16px; color: var(--text-muted); font-size: 0.9rem;">
            No landmark cases seeded for BNS Section ${this.escapeHtml(bnsStr)} yet.
          </div>
        ` : `
          <div class="cases-cards-grid">
            ${list.map(c => `
              <article class="case-card">
                <div class="case-card-top">
                  <span class="badge badge-modified">${this.escapeHtml(c.court)} &bull; ${c.year}</span>
                  <span class="case-principle-chip">${this.escapeHtml(c.principle)}</span>
                </div>
                <h3 class="case-card-title">${this.escapeHtml(c.name)}</h3>
                <div class="case-ipc-note">
                  ${this.escapeHtml(i18n.t('cases_decided_under', 'Decided under'))} <strong>${this.escapeHtml(c.decided_under)}</strong>, ${this.escapeHtml(i18n.t('cases_now_bns', 'now'))} <strong>BNS ${this.escapeHtml(bnsStr)}</strong>
                  ${c.citation ? ` &bull; <span style="font-family: var(--font-mono);">${this.escapeHtml(c.citation)}</span>` : ''}
                </div>
                <p class="case-holding">${this.escapeHtml(c.holding)}</p>
                <div class="case-card-footer">
                  <span class="badge ${c.verified ? 'badge-verified' : 'badge-unverified'}" style="font-size: 0.72rem;">
                    ${c.verified ? 'Verified' : 'Unverified Study Aid'}
                  </span>
                  <a href="${this.escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer" class="card-read-more">
                    Read Judgment &nearr;
                  </a>
                </div>
              </article>
            `).join('')}
          </div>
        `}
      </section>
    `;
  }

  async renderCasesPage(appContainer, query = {}) {
    await this.ensureLoaded();
    document.title = `${i18n.t('cases_title', 'Landmark Case Law Explorer')} — BNS Mapper`;

    const allSections = searchEngine.getAllSections();
    const secMap = new Map(allSections.map(s => [s.id, s]));

    const q = (query.q || '').trim();
    const court = query.court || 'all';
    const chapter = query.ch || 'all';
    const principle = query.prin || 'all';
    const secFilter = query.sec || 'all';
    const yearMin = query.yMin ? parseInt(query.yMin, 10) : 1860;
    const yearMax = query.yMax ? parseInt(query.yMax, 10) : 2030;
    const pageSize = query.size ? parseInt(query.size, 10) : getStoredPageSize();
    const paginationStyle = query.style || getStoredPaginationStyle();

    const courts = [...new Set(this.cases.map(c => c.court))].sort();
    const principles = [...new Set(this.cases.map(c => c.principle))].sort();
    const chapters = [...new Set(allSections.map(s => s.chapter))].filter(Boolean);

    const filtered = this.cases.filter(c => {
      if (court !== 'all' && c.court !== court) return false;
      if (principle !== 'all' && c.principle !== principle) return false;
      if (secFilter !== 'all' && !(c.maps_to || []).includes(secFilter)) return false;
      if (c.year < yearMin || c.year > yearMax) return false;
      if (chapter !== 'all') {
        const matchesCh = (c.maps_to || []).some(id => secMap.get(id)?.chapter === chapter);
        if (!matchesCh) return false;
      }
      if (q) {
        const hay = `${c.name} ${c.holding} ${c.principle} ${c.decided_under} ${c.citation}`.toLowerCase();
        if (!hay.includes(q.toLowerCase())) return false;
      }
      return true;
    });

    const totalPages = getPageCount(filtered.length, pageSize);
    const currentPage = clampPage(query.page || 1, totalPages);
    const displayed = sliceArray(filtered, currentPage, pageSize, paginationStyle === 'loadMore');

    appContainer.innerHTML = `
      <section class="cases-explorer-view" aria-labelledby="cases-page-title">
        <div style="margin-bottom: 18px;">
          <h2 id="cases-page-title" style="font-size: 2.1rem; margin-bottom: 6px;">${this.escapeHtml(i18n.t('cases_title', 'Landmark Case Law Explorer'))}</h2>
          <div class="pe-notice-banner" role="note" style="margin-top: 8px;">
            <strong>Study Aid Notice:</strong> ${this.escapeHtml(i18n.t('cases_disclaimer', 'Case summaries are study aids. Read the full judgment before relying on them.'))}
            Judgments decided under the IPC are mapped to their corresponding BNS provisions for comparative study.
          </div>
        </div>

        <div class="pe-filter-panel" role="region" aria-label="Case law filters">
          <div style="margin-bottom: 12px;">
            <label for="cases-search-input" class="pe-field-label">Search Cases, Citations, or Principles</label>
            <input type="search" id="cases-search-input" class="pe-select" value="${this.escapeHtml(q)}" placeholder="e.g. Bachan Singh, rarest of rare, IPC 302, cheating..." />
          </div>

          <div class="pe-select-grid">
            <div>
              <label for="cases-court-select" class="pe-field-label">Court</label>
              <select id="cases-court-select" class="pe-select">
                <option value="all">All Courts</option>
                ${courts.map(ct => `<option value="${this.escapeHtml(ct)}" ${court === ct ? 'selected' : ''}>${this.escapeHtml(ct)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label for="cases-chapter-select" class="pe-field-label">BNS Chapter</label>
              <select id="cases-chapter-select" class="pe-select">
                <option value="all">All Chapters</option>
                ${chapters.map(ch => `<option value="${this.escapeHtml(ch)}" ${chapter === ch ? 'selected' : ''}>Chapter ${this.escapeHtml(ch)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label for="cases-sec-select" class="pe-field-label">Cases for Section</label>
              <select id="cases-sec-select" class="pe-select">
                <option value="all">All Mapped Sections</option>
                ${[...this.casesBySection.keys()].map(id => {
                  const s = secMap.get(id);
                  const label = s ? `BNS ${Array.isArray(s.bns) ? s.bns[0] : s.bns} — ${s.title}` : id;
                  return `<option value="${this.escapeHtml(id)}" ${secFilter === id ? 'selected' : ''}>${this.escapeHtml(label)}</option>`;
                }).join('')}
              </select>
            </div>
            <div>
              <label for="cases-principle-select" class="pe-field-label">Principle</label>
              <select id="cases-principle-select" class="pe-select">
                <option value="all">All Principles</option>
                ${principles.map(pr => `<option value="${this.escapeHtml(pr)}" ${principle === pr ? 'selected' : ''}>${this.escapeHtml(pr)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label for="cases-ymin" class="pe-field-label">From Year</label>
              <input type="number" id="cases-ymin" class="pe-select" min="1860" max="2030" value="${yearMin}" />
            </div>
            <div>
              <label for="cases-ymax" class="pe-field-label">To Year</label>
              <input type="number" id="cases-ymax" class="pe-select" min="1860" max="2030" value="${yearMax}" />
            </div>
          </div>

          <div style="margin-top: 12px; display: flex; justify-content: flex-end;">
            <button type="button" id="cases-reset-btn" class="btn btn-outline" style="font-size: 0.82rem; padding: 5px 12px;">
              ${this.escapeHtml(i18n.t('btn_reset_filters', 'Reset All Filters'))}
            </button>
          </div>
        </div>

        <div class="results-section" aria-live="polite">
          <div class="results-meta-bar" id="cases-results-heading">
            <span class="results-count">
              ${getResultSummary(currentPage, pageSize, filtered.length, 'cases', paginationStyle === 'loadMore')}
            </span>
          </div>

          ${filtered.length === 0 ? `
            <div class="empty-state">
              <h3>No matching landmark cases</h3>
              <p>Try clearing your search or broadening the year/court filters.</p>
              <button type="button" id="cases-empty-reset-btn" class="btn btn-primary" style="margin-top: 12px;">
                ${this.escapeHtml(i18n.t('btn_reset_filters', 'Reset All Filters'))}
              </button>
            </div>
          ` : `
            <div class="cases-cards-grid page-crossfade">
              ${displayed.map(c => {
                const mappedLinks = (c.maps_to || []).map(id => {
                  const s = secMap.get(id);
                  const bnsNum = s ? (Array.isArray(s.bns) ? s.bns[0] : s.bns) : id;
                  return `<a href="#/section/${this.escapeHtml(id)}" class="card-related-pill">BNS § ${this.escapeHtml(bnsNum)}</a>`;
                }).join(' ');
                return `
                  <article class="case-card">
                    <div class="case-card-top">
                      <span class="badge badge-modified">${this.escapeHtml(c.court)} &bull; ${c.year}</span>
                      <span class="case-principle-chip">${this.escapeHtml(c.principle)}</span>
                    </div>
                    <h3 class="case-card-title">${this.escapeHtml(c.name)}</h3>
                    <div class="case-ipc-note">
                      Decided under <strong>${this.escapeHtml(c.decided_under)}</strong> &rarr; ${mappedLinks}
                      ${c.citation ? ` &bull; <span style="font-family: var(--font-mono);">${this.escapeHtml(c.citation)}</span>` : ''}
                    </div>
                    <p class="case-holding">${this.escapeHtml(c.holding)}</p>
                    <div class="case-card-footer">
                      <span class="badge ${c.verified ? 'badge-verified' : 'badge-unverified'}" style="font-size: 0.72rem;">
                        ${c.verified ? 'Verified' : 'Unverified Study Aid'}
                      </span>
                      <a href="${this.escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer" class="card-read-more">
                        Read Judgment &nearr;
                      </a>
                    </div>
                  </article>
                `;
              }).join('')}
            </div>

            <div id="cases-pagination-container">
              ${renderPaginationHtml({
                currentPage,
                totalPages,
                totalItems: filtered.length,
                pageSize,
                paginationStyle,
                itemLabel: 'cases'
              })}
            </div>
          `}
        </div>
      </section>
    `;

    this.bindEvents(filtered, currentPage, totalPages, pageSize);
  }

  bindEvents(filtered, currentPage, totalPages, pageSize) {
    const update = (patch) => this.router?.updateQueryParams({ ...patch, page: 1 });

    const searchInput = document.getElementById('cases-search-input');
    if (searchInput) {
      let timer;
      searchInput.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          update({ q: searchInput.value.trim() || null });
        }, 240);
      });
    }

    const bindings = [
      ['cases-court-select', 'court'],
      ['cases-chapter-select', 'ch'],
      ['cases-sec-select', 'sec'],
      ['cases-principle-select', 'prin']
    ];
    for (const [id, param] of bindings) {
      const el = document.getElementById(id);
      if (el) {
        el.onchange = () => update({ [param]: el.value === 'all' ? null : el.value });
      }
    }

    const yMinEl = document.getElementById('cases-ymin');
    const yMaxEl = document.getElementById('cases-ymax');
    if (yMinEl) yMinEl.onchange = () => update({ yMin: yMinEl.value === '1860' ? null : yMinEl.value });
    if (yMaxEl) yMaxEl.onchange = () => update({ yMax: yMaxEl.value === '2030' ? null : yMaxEl.value });

    const reset = () => this.router?.navigate('#/cases');
    const resetBtn = document.getElementById('cases-reset-btn');
    const emptyResetBtn = document.getElementById('cases-empty-reset-btn');
    if (resetBtn) resetBtn.onclick = reset;
    if (emptyResetBtn) emptyResetBtn.onclick = reset;

    const pagContainer = document.getElementById('cases-pagination-container');
    if (pagContainer) {
      bindPaginationEvents(pagContainer, {
        onPageChange: (newPage) => this.router?.updateQueryParams({ page: newPage }),
        onPageSizeChange: (newSize) => {
          const newPage = calculatePageForNewPageSize(currentPage, pageSize, newSize);
          this.router?.updateQueryParams({ size: newSize, page: newPage });
        },
        onStyleChange: (newStyle) => this.router?.updateQueryParams({ style: newStyle }),
        scrollTarget: document.querySelector('.results-section'),
        listHeading: document.getElementById('cases-results-heading')
      });
      announcePaginationChange(currentPage, totalPages, filtered.length, pageSize, 'cases');
    }
  }
}

export const casesManager = new CasesManager();
