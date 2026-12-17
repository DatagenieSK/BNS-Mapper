import { notice, legalText } from './legal.js';
/**
 * Punishment Explorer Module for BNS Mapper (route #/punishments)
 * Provides dual-handle imprisonment range filtering, BNSS classification filters,
 * quick presets, sortable desktop table / mobile cards, inline SVG chapter chart,
 * IPC comparison drawer, CSV export, and printable view.
 */

import { searchEngine } from './search.js';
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

const LIFE_SENTENCE_YEARS = 20; // Display/chart cap for life imprisonment
const DEATH_SENTENCE_YEARS = 25; // Display/chart cap for death penalty

export const punishmentsExplorer = {
  router: null,
  chaptersIndex: [],

  setRouter(router) {
    this.router = router;
  },

  setChaptersIndex(index) {
    this.chaptersIndex = index || [];
  },

  escapeHtml(str) {
    return escapeHtml(str);
  },

  /**
   * Computes normalized numeric max years for sorting and charting.
   */
  getEffectiveMaxYears(sec) {
    const p = sec.punishment;
    if (!p) return -1;
    if (p.death) return DEATH_SENTENCE_YEARS;
    if (p.life_imprisonment) return LIFE_SENTENCE_YEARS;
    if (typeof p.imprisonment_max_months === 'number') {
      return Number((p.imprisonment_max_months / 12).toFixed(2));
    }
    if (p.fine === 'fine_only') return 0;
    return -1;
  },

  formatMaxPunishment(sec) {
    const p = sec.punishment;
    if (!p) return 'Not available';
    if (p.death) return 'Death / Life';
    if (p.life_imprisonment) return 'Life Imprisonment';
    if (typeof p.imprisonment_max_months === 'number') {
      if (p.imprisonment_max_months === 0) return p.fine === 'fine_only' ? 'Fine Only' : 'Community service';
      if (p.imprisonment_max_months < 12) return `${p.imprisonment_max_months} month${p.imprisonment_max_months === 1 ? '' : 's'}`;
      const yrs = p.imprisonment_max_months / 12;
      return `${Number.isInteger(yrs) ? yrs : yrs.toFixed(1)} year${yrs === 1 ? '' : 's'}`;
    }
    if (p.fine === 'fine_only') return 'Fine only';
    return 'Substantive / Unspecified';
  },

  formatFineLabel(fine) {
    if (!fine) return 'Not available';
    const map = {
      none: 'No fine',
      with_fine: 'Fine may apply',
      fine_only: 'Fine only',
      unspecified: 'Unspecified'
    };
    return map[fine] || 'Not available';
  },

  getSectionNum(sec) {
    const bnsArr = Array.isArray(sec.bns) ? sec.bns : [sec.bns];
    const num = parseInt(String(bnsArr[0] || '0').replace(/[^0-9]/g, ''), 10);
    return isNaN(num) ? 999 : num;
  },

  parseFiltersFromQuery(query = {}) {
    return {
      minYears: query.minY !== undefined ? Math.max(0, Math.min(25, Number(query.minY))) : 0,
      maxYears: query.maxY !== undefined ? Math.max(0, Math.min(25, Number(query.maxY))) : 25,
      ptype: query.ptype || 'all',       // all | fine_only | imprisonment | life | death | life_or_death
      rigorous: query.rig || 'all',      // all | rigorous | simple | either | unspecified
      cognizable: query.cog || 'all',    // all | true | false | unknown
      bailable: query.bail || 'all',     // all | true | false | unknown
      compoundable: query.comp || 'all', // all | yes | with_permission | no | yes_or_perm | unknown
      triable: query.tri || 'all',       // all | magistrate | sessions | any_magistrate | unknown
      chapter: query.ch || 'all',
      change: query.chg || 'all',
      ipcCmp: query.cmp || 'all',        // all | increased | decreased | same | new
      sort: query.sort || 'section_asc', // section_asc | section_desc | max_desc | max_asc | title_asc
      preset: query.preset || '',
      page: query.page ? parseInt(query.page, 10) : 1,
      size: query.size ? parseInt(query.size, 10) : getStoredPageSize(),
      style: query.style || getStoredPaginationStyle(),
      compareId: query.compareSec || ''
    };
  },

  filterAndSortSections(allSections, f) {
    const filtered = allSections.filter(sec => {
      if (sec.isOmittedIpc) return false;
      const p = sec.punishment;
      const c = sec.classification;

      if (f.chapter !== 'all' && sec.chapter !== f.chapter) return false;
      if (f.change !== 'all' && sec.change !== f.change) return false;

      // Imprisonment range filter (applies when range is narrowed from [0, 25])
      if (f.minYears > 0 || f.maxYears < 25) {
        if (!p) return false;
        const effYrs = this.getEffectiveMaxYears(sec);
        if (effYrs < 0) return false;
        if (effYrs < f.minYears || effYrs > f.maxYears) return false;
      }

      if (f.ptype !== 'all') {
        if (!p) return false;
        if (f.ptype === 'fine_only' && p.fine !== 'fine_only') return false;
        if (f.ptype === 'life' && !p.life_imprisonment) return false;
        if (f.ptype === 'death' && !p.death) return false;
        if (f.ptype === 'life_or_death' && !p.life_imprisonment && !p.death) return false;
        if (f.ptype === 'imprisonment' && !(typeof p.imprisonment_max_months === 'number' && p.imprisonment_max_months > 0)) return false;
      }

      if (f.rigorous !== 'all') {
        if (!p || p.rigorous !== f.rigorous) return false;
      }

      if (f.ipcCmp !== 'all') {
        if (!p || p.ipc_comparison !== f.ipcCmp) return false;
      }

      if (f.cognizable !== 'all') {
        if (f.cognizable === 'unknown') {
          if (c && c.cognizable !== null) return false;
        } else {
          const want = f.cognizable === 'true';
          if (!c || c.cognizable !== want) return false;
        }
      }

      if (f.bailable !== 'all') {
        if (f.bailable === 'unknown') {
          if (c && c.bailable !== null) return false;
        } else {
          const want = f.bailable === 'true';
          if (!c || c.bailable !== want) return false;
        }
      }

      if (f.compoundable !== 'all') {
        if (f.compoundable === 'unknown') {
          if (c && c.compoundable !== null) return false;
        } else if (f.compoundable === 'yes_or_perm') {
          if (!c || (c.compoundable !== 'yes' && c.compoundable !== 'with_permission')) return false;
        } else {
          if (!c || c.compoundable !== f.compoundable) return false;
        }
      }

      if (f.triable !== 'all') {
        if (f.triable === 'unknown') {
          if (c && c.triable_by !== null) return false;
        } else {
          if (!c || c.triable_by !== f.triable) return false;
        }
      }

      return true;
    });

    filtered.sort((a, b) => {
      if (f.sort === 'max_desc') {
        const diff = this.getEffectiveMaxYears(b) - this.getEffectiveMaxYears(a);
        return diff !== 0 ? diff : this.getSectionNum(a) - this.getSectionNum(b);
      }
      if (f.sort === 'max_asc') {
        const va = this.getEffectiveMaxYears(a);
        const vb = this.getEffectiveMaxYears(b);
        const diff = (va < 0 ? 999 : va) - (vb < 0 ? 999 : vb);
        return diff !== 0 ? diff : this.getSectionNum(a) - this.getSectionNum(b);
      }
      if (f.sort === 'section_desc') {
        return this.getSectionNum(b) - this.getSectionNum(a);
      }
      if (f.sort === 'title_asc') {
        return (a.title || '').localeCompare(b.title || '');
      }
      return this.getSectionNum(a) - this.getSectionNum(b);
    });

    return filtered;
  },

  render(appContainer, query = {}) {
    document.title = 'Punishment & Classification Explorer — BNS Mapper';
    const allSections = searchEngine.getAllSectionsCombined().filter(s => s.id.startsWith('bns-'));
    const f = this.parseFiltersFromQuery(query);
    const filtered = this.filterAndSortSections(allSections, f);

    const totalPages = getPageCount(filtered.length, f.size);
    const currentPage = clampPage(f.page, totalPages);
    const displayed = sliceArray(filtered, currentPage, f.size, f.style === 'loadMore');

    const selectedCompareSec = f.compareId ? allSections.find(s => s.id === f.compareId) : null;
    const chaptersList = [...new Set(allSections.map(s => s.chapter))].filter(Boolean);

    appContainer.innerHTML = `
      <section class="punishments-explorer-view" aria-labelledby="punishments-title">
        <div class="pe-header">
          <div>
            <h1 id="punishments-title" style="font-size: 2.1rem; margin-bottom: 6px;">Punishment &amp; BNSS Classification Explorer</h1>
            <p style="color: var(--text-secondary); max-width: 780px; margin: 0;">
              Filter Bharatiya Nyaya Sanhita offences by imprisonment range, fine, rigorousness, and BNSS First Schedule procedural classification.
            </p>
          </div>
          <div class="pe-header-actions">
            <button type="button" id="pe-export-csv-btn" class="btn btn-outline" ${filtered.length === 0 ? 'disabled' : ''}>
              Export CSV (${filtered.length})
            </button>
            <button type="button" id="pe-print-btn" class="btn btn-outline">
              Print View
            </button>
          </div>
        </div>

        <!-- Disclaimer Banner -->
        <div class="pe-notice-banner" role="note">
          ${notice('exception', 'p')}
          <strong>Note:</strong> Classification data may be incomplete; verify against the <strong>BNSS First Schedule</strong>. Entries without verified data display <em>Not available</em> rather than a guess.
        </div>

        <!-- Quick Presets -->
        <div class="pe-presets-row" role="group" aria-label="Quick filter presets">
          <span class="pe-presets-label">Quick Presets:</span>
          <button type="button" class="filter-pill ${f.preset === 'non_bailable_cognizable' ? 'active' : ''}" data-preset="non_bailable_cognizable">
            Non-bailable &amp; Cognizable
          </button>
          <button type="button" class="filter-pill ${f.preset === 'death_or_life' ? 'active' : ''}" data-preset="death_or_life">
            Death or Life Imprisonment
          </button>
          <button type="button" class="filter-pill ${f.preset === 'compoundable' ? 'active' : ''}" data-preset="compoundable">
            Compoundable Offences
          </button>
          <button type="button" class="filter-pill ${f.preset === 'new_offences' ? 'active' : ''}" data-preset="new_offences">
            New Offences
          </button>
          <button type="button" class="filter-pill ${f.preset === 'punishment_increased' ? 'active' : ''}" data-preset="punishment_increased">
            Punishment Increased
          </button>
          <button type="button" id="pe-reset-filters-btn" class="btn btn-outline" style="font-size: 0.8rem; padding: 5px 12px; margin-left: auto;">
            Reset Filters
          </button>
        </div>

        <!-- Filter Panel -->
        <div class="pe-filter-panel" role="region" aria-label="Punishment filters">
          <div class="pe-slider-group">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
              <label for="pe-min-years" class="section-label" style="margin: 0;">Max Imprisonment Range (Years)</label>
              <span id="pe-range-display" class="pe-range-badge">
                ${f.minYears} yrs &ndash; ${f.maxYears >= 25 ? 'Death/Life (25+)' : `${f.maxYears} yrs`}
              </span>
            </div>
            <div class="dual-slider-wrap">
              <input type="range" id="pe-min-years" min="0" max="25" step="1" value="${f.minYears}" aria-label="Minimum imprisonment in years" />
              <input type="range" id="pe-max-years" min="0" max="25" step="1" value="${f.maxYears}" aria-label="Maximum imprisonment in years" />
            </div>
          </div>

          <div class="pe-select-grid">
            <div>
              <label for="pe-ptype" class="pe-field-label">Punishment Type</label>
              <select id="pe-ptype" class="pe-select">
                <option value="all" ${f.ptype === 'all' ? 'selected' : ''}>All Types</option>
                <option value="fine_only" ${f.ptype === 'fine_only' ? 'selected' : ''}>Fine Only</option>
                <option value="imprisonment" ${f.ptype === 'imprisonment' ? 'selected' : ''}>Fixed Imprisonment</option>
                <option value="life" ${f.ptype === 'life' ? 'selected' : ''}>Life Imprisonment</option>
                <option value="death" ${f.ptype === 'death' ? 'selected' : ''}>Death Penalty</option>
                <option value="life_or_death" ${f.ptype === 'life_or_death' ? 'selected' : ''}>Death or Life</option>
              </select>
            </div>

            <div>
              <label for="pe-rigorous" class="pe-field-label">Rigorous / Simple</label>
              <select id="pe-rigorous" class="pe-select">
                <option value="all" ${f.rigorous === 'all' ? 'selected' : ''}>Any Description</option>
                <option value="rigorous" ${f.rigorous === 'rigorous' ? 'selected' : ''}>Rigorous</option>
                <option value="simple" ${f.rigorous === 'simple' ? 'selected' : ''}>Simple</option>
                <option value="either" ${f.rigorous === 'either' ? 'selected' : ''}>Either Description</option>
              </select>
            </div>

            <div>
              <label for="pe-cognizable" class="pe-field-label">Cognizable</label>
              <select id="pe-cognizable" class="pe-select">
                <option value="all" ${f.cognizable === 'all' ? 'selected' : ''}>All</option>
                <option value="true" ${f.cognizable === 'true' ? 'selected' : ''}>Cognizable</option>
                <option value="false" ${f.cognizable === 'false' ? 'selected' : ''}>Non-Cognizable</option>
                <option value="unknown" ${f.cognizable === 'unknown' ? 'selected' : ''}>Not Available</option>
              </select>
            </div>

            <div>
              <label for="pe-bailable" class="pe-field-label">Bailable</label>
              <select id="pe-bailable" class="pe-select">
                <option value="all" ${f.bailable === 'all' ? 'selected' : ''}>All</option>
                <option value="true" ${f.bailable === 'true' ? 'selected' : ''}>Bailable</option>
                <option value="false" ${f.bailable === 'false' ? 'selected' : ''}>Non-Bailable</option>
                <option value="unknown" ${f.bailable === 'unknown' ? 'selected' : ''}>Not Available</option>
              </select>
            </div>

            <div>
              <label for="pe-compoundable" class="pe-field-label">Compoundable</label>
              <select id="pe-compoundable" class="pe-select">
                <option value="all" ${f.compoundable === 'all' ? 'selected' : ''}>All</option>
                <option value="yes" ${f.compoundable === 'yes' ? 'selected' : ''}>Yes</option>
                <option value="with_permission" ${f.compoundable === 'with_permission' ? 'selected' : ''}>With Court Permission</option>
                <option value="yes_or_perm" ${f.compoundable === 'yes_or_perm' ? 'selected' : ''}>Compoundable (Any)</option>
                <option value="no" ${f.compoundable === 'no' ? 'selected' : ''}>Non-Compoundable</option>
              </select>
            </div>

            <div>
              <label for="pe-triable" class="pe-field-label">Triable By</label>
              <select id="pe-triable" class="pe-select">
                <option value="all" ${f.triable === 'all' ? 'selected' : ''}>Any Court</option>
                <option value="sessions" ${f.triable === 'sessions' ? 'selected' : ''}>Court of Session</option>
                <option value="magistrate" ${f.triable === 'magistrate' ? 'selected' : ''}>Magistrate First Class</option>
                <option value="any_magistrate" ${f.triable === 'any_magistrate' ? 'selected' : ''}>Any Magistrate</option>
              </select>
            </div>

            <div>
              <label for="pe-chapter" class="pe-field-label">Chapter</label>
              <select id="pe-chapter" class="pe-select">
                <option value="all" ${f.chapter === 'all' ? 'selected' : ''}>All 20 Chapters</option>
                ${chaptersList.map(ch => `<option value="${this.escapeHtml(ch)}" ${f.chapter === ch ? 'selected' : ''}>Chapter ${this.escapeHtml(ch)}</option>`).join('')}
              </select>
            </div>

            <div>
              <label for="pe-change" class="pe-field-label">Change Type</label>
              <select id="pe-change" class="pe-select">
                <option value="all" ${f.change === 'all' ? 'selected' : ''}>All Changes</option>
                ${['renumbered', 'modified', 'merged', 'split', 'new'].map(c => `
                  <option value="${c}" ${f.change === c ? 'selected' : ''}>${c.charAt(0).toUpperCase() + c.slice(1)}</option>
                `).join('')}
              </select>
            </div>

            <div>
              <label for="pe-ipc-cmp" class="pe-field-label">Compared to IPC</label>
              <select id="pe-ipc-cmp" class="pe-select">
                <option value="all" ${f.ipcCmp === 'all' ? 'selected' : ''}>All Comparisons</option>
                <option value="increased" ${f.ipcCmp === 'increased' ? 'selected' : ''}>Punishment Increased</option>
                <option value="decreased" ${f.ipcCmp === 'decreased' ? 'selected' : ''}>Punishment Decreased</option>
                <option value="same" ${f.ipcCmp === 'same' ? 'selected' : ''}>Same as IPC</option>
                <option value="new" ${f.ipcCmp === 'new' ? 'selected' : ''}>New Offence</option>
              </select>
            </div>

            <div>
              <label for="pe-sort" class="pe-field-label">Sort By</label>
              <select id="pe-sort" class="pe-select">
                <option value="section_asc" ${f.sort === 'section_asc' ? 'selected' : ''}>Section (1 &rarr; 358)</option>
                <option value="section_desc" ${f.sort === 'section_desc' ? 'selected' : ''}>Section (358 &rarr; 1)</option>
                <option value="max_desc" ${f.sort === 'max_desc' ? 'selected' : ''}>Max Punishment (High &rarr; Low)</option>
                <option value="max_asc" ${f.sort === 'max_asc' ? 'selected' : ''}>Max Punishment (Low &rarr; High)</option>
                <option value="title_asc" ${f.sort === 'title_asc' ? 'selected' : ''}>Title (A &rarr; Z)</option>
              </select>
            </div>
          </div>
        </div>

        <!-- Inline SVG Visualization: Max Punishment per Section grouped by Chapter -->
        ${filtered.length > 0 ? this.renderChapterPunishmentChart(filtered) : ''}

        <!-- Compare-with-IPC Drawer/Panel -->
        ${selectedCompareSec ? this.renderIpcComparePanel(selectedCompareSec) : ''}

        <!-- Results Section -->
        <div class="results-section" aria-live="polite">
          <div class="results-meta-bar" id="pe-results-heading">
            <span class="results-count">
              ${getResultSummary(currentPage, f.size, filtered.length, 'sections', f.style === 'loadMore')}
            </span>
          </div>

          ${filtered.length === 0 ? `
            <div class="empty-state">
              <h2>No sections match these punishment or classification filters</h2>
              <p>Try widening the imprisonment range or resetting the classification filters.</p>
              <button type="button" id="pe-empty-reset-btn" class="btn btn-primary" style="margin-top: 12px;">
                Reset All Filters
              </button>
            </div>
          ` : `
            <!-- Desktop Sortable Table -->
            <div class="pe-table-wrap page-crossfade">
              <table class="cheat-sheet-table pe-table" aria-label="Filtered BNS punishments and classifications">
                <thead>
                  <tr>
                    <th><button type="button" class="pe-sort-th" data-sort-key="section">BNS §</button></th>
                    <th><button type="button" class="pe-sort-th" data-sort-key="title">Title</button></th>
                    <th><button type="button" class="pe-sort-th" data-sort-key="max">Max Imprisonment</button></th>
                    <th>Fine</th>
                    <th>BNSS Classification</th>
                    <th>vs IPC</th>
                    <th>Compare</th>
                  </tr>
                </thead>
                <tbody>
                  ${displayed.map(sec => this.renderTableRow(sec)).join('')}
                </tbody>
              </table>
            </div>

            <!-- Mobile Cards -->
            <div class="pe-mobile-cards page-crossfade">
              ${displayed.map(sec => this.renderMobileCard(sec)).join('')}
            </div>

            <div id="punishments-pagination-container">
              ${renderPaginationHtml({
                currentPage,
                totalPages,
                totalItems: filtered.length,
                pageSize: f.size,
                paginationStyle: f.style,
                itemLabel: 'sections'
              })}
            </div>
          `}
        </div>
      </section>
    `;

    this.bindEvents(filtered, f, currentPage, totalPages);
    this.initChartObserver();
  },

  renderClassificationChips(c) {
    if (!c) {
      return `<span class="pe-chip pe-chip-na">Not available</span>`;
    }
    const chips = [];
    if (c.cognizable === true) chips.push(`<span class="pe-chip pe-chip-warn">Cognizable</span>`);
    else if (c.cognizable === false) chips.push(`<span class="pe-chip pe-chip-ok">Non-Cognizable</span>`);

    if (c.bailable === true) chips.push(`<span class="pe-chip pe-chip-ok">Bailable</span>`);
    else if (c.bailable === false) chips.push(`<span class="pe-chip pe-chip-danger">Non-Bailable</span>`);

    if (c.compoundable === 'yes') chips.push(`<span class="pe-chip pe-chip-info">Compoundable</span>`);
    else if (c.compoundable === 'with_permission') chips.push(`<span class="pe-chip pe-chip-info">Compoundable (Court)</span>`);

    if (chips.length === 0) return `<span class="pe-chip pe-chip-na">Not available</span>`;
    return chips.join(' ');
  },

  renderIpcCue(sec) {
    const cmp = sec.punishment ? sec.punishment.ipc_comparison : null;
    if (!cmp) return `<span class="pe-chip pe-chip-na">Not available</span>`;
    const map = {
      increased: { cls: 'pe-cmp-inc', label: '↑ Increased' },
      decreased: { cls: 'pe-cmp-dec', label: '↓ Decreased' },
      same: { cls: 'pe-cmp-same', label: '= Same' },
      new: { cls: 'pe-cmp-new', label: '★ New' },
      substantive: { cls: 'pe-cmp-same', label: 'Substantive' }
    };
    const info = map[cmp] || { cls: 'pe-chip-na', label: cmp };
    return `<span class="pe-cmp-badge ${info.cls}">${info.label}</span>`;
  },

  renderTableRow(sec) {
    const bnsStr = Array.isArray(sec.bns) ? sec.bns.join(', ') : sec.bns;
    const fineStr = sec.punishment ? this.formatFineLabel(sec.punishment.fine) : 'Not available';
    return `
      <tr>
        <td><a href="#/section/${this.escapeHtml(sec.id)}" style="font-family: var(--font-mono); font-weight: 700; color: var(--accent);">BNS ${this.escapeHtml(bnsStr)}</a></td>
        <td>
          <a href="#/section/${this.escapeHtml(sec.id)}" style="font-weight: 600; color: var(--text-primary);">${this.escapeHtml(sec.title)}</a>
          <div style="font-size: 0.78rem; color: var(--text-muted);">Ch. ${this.escapeHtml(sec.chapter)}</div>
        </td>
        <td><strong>${this.escapeHtml(this.formatMaxPunishment(sec))}</strong></td>
        <td>${this.escapeHtml(fineStr)}</td>
        <td><div class="pe-chips-cell">${this.renderClassificationChips(sec.classification)}</div></td>
        <td>${this.renderIpcCue(sec)}</td>
        <td>
          <button type="button" class="btn btn-outline pe-compare-ipc-btn" data-sec-id="${this.escapeHtml(sec.id)}" style="font-size: 0.78rem; padding: 4px 10px;">
            vs IPC
          </button>
        </td>
      </tr>
    `;
  },

  renderMobileCard(sec) {
    const bnsStr = Array.isArray(sec.bns) ? sec.bns.join(', ') : sec.bns;
    const fineStr = sec.punishment ? this.formatFineLabel(sec.punishment.fine) : 'Not available';
    return `
      <article class="section-card pe-mobile-card">
        <div class="card-top">
          <div class="mapping-numbers">
            <a href="#/section/${this.escapeHtml(sec.id)}" class="number-primary">BNS ${this.escapeHtml(bnsStr)}</a>
          </div>
          ${this.renderIpcCue(sec)}
        </div>
        <h2 class="card-title"><a href="#/section/${this.escapeHtml(sec.id)}">${this.escapeHtml(sec.title)}</a></h2>
        <div style="font-size: 0.85rem; margin-bottom: 8px;">
          <strong>Max:</strong> ${this.escapeHtml(this.formatMaxPunishment(sec))} &bull; <strong>Fine:</strong> ${this.escapeHtml(fineStr)}
        </div>
        <div class="pe-chips-cell" style="margin-bottom: 10px;">
          ${this.renderClassificationChips(sec.classification)}
        </div>
        <div class="card-footer">
          <span class="card-chapter-tag">Chapter ${this.escapeHtml(sec.chapter)}</span>
          <button type="button" class="btn btn-outline pe-compare-ipc-btn" data-sec-id="${this.escapeHtml(sec.id)}" style="font-size: 0.78rem; padding: 4px 10px;">
            Compare vs IPC
          </button>
        </div>
      </article>
    `;
  },

  renderIpcComparePanel(sec) {
    const bnsStr = Array.isArray(sec.bns) ? sec.bns.join(', ') : sec.bns;
    const ipcStr = Array.isArray(sec.ipc) ? sec.ipc.join(', ') : sec.ipc;
    return `
      <div id="pe-ipc-compare-panel" class="pe-ipc-compare-panel" role="region" aria-label="Side-by-side IPC vs BNS punishment comparison">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
          <div>
            <strong style="font-size: 1.05rem;">IPC § ${this.escapeHtml(ipcStr)} &rarr; BNS § ${this.escapeHtml(bnsStr)}: ${this.escapeHtml(sec.title)}</strong>
          </div>
          <div style="display: flex; gap: 8px; align-items: center;">
            ${this.renderIpcCue(sec)}
            <button type="button" id="pe-close-compare-btn" class="btn btn-outline" style="padding: 3px 10px; font-size: 0.8rem;" aria-label="Close comparison panel">&times;</button>
          </div>
        </div>
        <div class="pe-compare-grid">
          <div class="punishment-box">
            <div class="punishment-tag">Old IPC Punishment</div>
            <div class="punishment-text">${this.escapeHtml(sec.punishment_old)}</div>
          </div>
          <div class="pe-compare-arrow" aria-hidden="true">&rarr;</div>
          <div class="punishment-box" style="border-left: 4px solid var(--accent);">
            <div class="punishment-tag">New BNS Punishment</div>
            <div class="punishment-text">${this.escapeHtml(sec.punishment_new)}</div>
          </div>
        </div>
      </div>
    `;
  },

  renderChapterPunishmentChart(sections) {
    const withData = sections.filter(s => this.getEffectiveMaxYears(s) >= 0);
    if (withData.length === 0) return '';

    const sample = withData.slice(0, 48);
    const width = 760;
    const height = 190;
    const padL = 36;
    const padR = 16;
    const padT = 18;
    const padB = 30;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const barW = Math.max(6, Math.min(18, (plotW / sample.length) - 2));

    const bars = sample.map((sec, idx) => {
      const yrs = this.getEffectiveMaxYears(sec);
      const ratio = Math.min(1, yrs / DEATH_SENTENCE_YEARS);
      const barH = Math.max(4, ratio * plotH);
      const x = padL + idx * (plotW / sample.length);
      const y = padT + plotH - barH;
      const bnsStr = Array.isArray(sec.bns) ? sec.bns[0] : sec.bns;
      const color = sec.punishment?.death ? '#8E2323' : (sec.punishment?.life_imprisonment ? '#883B1B' : '#2E7D32');
      const label = `BNS ${bnsStr} (Ch. ${sec.chapter}): ${sec.title} — ${this.formatMaxPunishment(sec)}`;
      return `
        <rect
          x="${x.toFixed(1)}"
          y="${y.toFixed(1)}"
          width="${barW.toFixed(1)}"
          height="${barH.toFixed(1)}"
          rx="2"
          fill="${color}"
          class="pe-chart-bar"
          tabindex="0"
          data-tooltip="${this.escapeHtml(label)}"
          aria-label="${this.escapeHtml(label)}"
        />
      `;
    }).join('');

    return `
      <div class="pe-chart-card" id="pe-chart-card">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 8px;">
          <div class="section-label" style="margin: 0;">Maximum Punishment Distribution (First ${sample.length} Matching Sections)</div>
          <div id="pe-chart-tooltip" class="pe-chart-tooltip" role="status" aria-live="polite">
            Hover or focus any bar to inspect section punishment
          </div>
        </div>
        <svg class="pe-chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Bar chart of maximum punishment in years by section">
          <line x1="${padL}" y1="${padT + plotH}" x2="${width - padR}" y2="${padT + plotH}" stroke="var(--border-strong)" stroke-width="1" />
          <text x="4" y="${padT + 8}" fill="var(--text-muted)" font-size="10">Death</text>
          <text x="4" y="${padT + plotH * 0.25}" fill="var(--text-muted)" font-size="10">Life</text>
          <text x="4" y="${padT + plotH * 0.6}" fill="var(--text-muted)" font-size="10">10y</text>
          <text x="4" y="${padT + plotH}" fill="var(--text-muted)" font-size="10">0y</text>
          ${bars}
        </svg>
      </div>
    `;
  },

  initChartObserver() {
    const card = document.getElementById('pe-chart-card');
    if (!card) return;
    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !('IntersectionObserver' in window)) {
      card.classList.add('in-view');
      return;
    }
    const obs = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          card.classList.add('in-view');
          obs.unobserve(card);
        }
      });
    }, { threshold: 0.15 });
    obs.observe(card);
  },

  exportCsv(sections) {
    const headers = ['BNS Section', 'IPC Section', 'Title', 'Chapter', 'Max Imprisonment', 'Fine', 'Cognizable', 'Bailable', 'Compoundable', 'Triable By', 'vs IPC', 'Study notice', 'Scope'];
    const rows = sections.map(sec => {
      const c = sec.classification;
      return [
        Array.isArray(sec.bns) ? sec.bns.join('+') : sec.bns,
        Array.isArray(sec.ipc) ? sec.ipc.join('+') : sec.ipc,
        sec.title,
        sec.chapter,
        this.formatMaxPunishment(sec),
        sec.punishment ? this.formatFineLabel(sec.punishment.fine) : 'Not available',
        c && c.cognizable !== null ? String(c.cognizable) : 'Not available',
        c && c.bailable !== null ? String(c.bailable) : 'Not available',
        c && c.compoundable ? c.compoundable : 'Not available',
        c && c.triable_by ? c.triable_by : 'Not available',
        sec.punishment?.ipc_comparison || 'Not available',
        legalText('brief'), legalText(sec.id === 'bns-106' ? 'exception' : 'pending')
      ].map(val => `"${String(val || '').replace(/"/g, '""')}"`).join(',');
    });

    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bns-punishments-filtered.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  bindEvents(filtered, f, currentPage, totalPages) {
    const updateFilter = (patch) => {
      this.router?.updateQueryParams({ ...patch, preset: null, page: 1 });
    };

    const minSlider = document.getElementById('pe-min-years');
    const maxSlider = document.getElementById('pe-max-years');
    const rangeDisplay = document.getElementById('pe-range-display');
    const applySlider = () => {
      let minV = parseInt(minSlider.value, 10);
      let maxV = parseInt(maxSlider.value, 10);
      if (minV > maxV) {
        [minV, maxV] = [maxV, minV];
      }
      if (rangeDisplay) {
        rangeDisplay.textContent = `${minV} yrs – ${maxV >= 25 ? 'Death/Life (25+)' : `${maxV} yrs`}`;
      }
      updateFilter({
        minY: minV === 0 ? null : minV,
        maxY: maxV === 25 ? null : maxV
      });
    };
    if (minSlider) minSlider.onchange = applySlider;
    if (maxSlider) maxSlider.onchange = applySlider;

    const selectBindings = [
      ['pe-ptype', 'ptype'],
      ['pe-rigorous', 'rig'],
      ['pe-cognizable', 'cog'],
      ['pe-bailable', 'bail'],
      ['pe-compoundable', 'comp'],
      ['pe-triable', 'tri'],
      ['pe-chapter', 'ch'],
      ['pe-change', 'chg'],
      ['pe-ipc-cmp', 'cmp'],
      ['pe-sort', 'sort']
    ];
    for (const [id, param] of selectBindings) {
      const el = document.getElementById(id);
      if (el) {
        el.onchange = () => {
          const val = el.value;
          updateFilter({ [param]: (val === 'all' || val === 'section_asc') ? null : val });
        };
      }
    }

    document.querySelectorAll('[data-preset]').forEach(btn => {
      btn.onclick = () => {
        const preset = btn.getAttribute('data-preset');
        const baseClear = {
          minY: null, maxY: null, ptype: null, rig: null, cog: null,
          bail: null, comp: null, tri: null, ch: null, chg: null, cmp: null,
          page: 1, preset
        };
        if (preset === 'non_bailable_cognizable') {
          this.router?.updateQueryParams({ ...baseClear, cog: 'true', bail: 'false' });
        } else if (preset === 'death_or_life') {
          this.router?.updateQueryParams({ ...baseClear, ptype: 'life_or_death' });
        } else if (preset === 'compoundable') {
          this.router?.updateQueryParams({ ...baseClear, comp: 'yes_or_perm' });
        } else if (preset === 'new_offences') {
          this.router?.updateQueryParams({ ...baseClear, chg: 'new' });
        } else if (preset === 'punishment_increased') {
          this.router?.updateQueryParams({ ...baseClear, cmp: 'increased' });
        }
      };
    });

    const resetAll = () => {
      this.router?.navigate('#/punishments');
    };
    const resetBtn = document.getElementById('pe-reset-filters-btn');
    const emptyResetBtn = document.getElementById('pe-empty-reset-btn');
    if (resetBtn) resetBtn.onclick = resetAll;
    if (emptyResetBtn) emptyResetBtn.onclick = resetAll;

    document.querySelectorAll('.pe-sort-th').forEach(th => {
      th.onclick = () => {
        const key = th.getAttribute('data-sort-key');
        let nextSort = 'section_asc';
        if (key === 'section') nextSort = f.sort === 'section_asc' ? 'section_desc' : 'section_asc';
        if (key === 'max') nextSort = f.sort === 'max_desc' ? 'max_asc' : 'max_desc';
        if (key === 'title') nextSort = 'title_asc';
        this.router?.updateQueryParams({ sort: nextSort === 'section_asc' ? null : nextSort, page: 1 });
      };
    });

    document.querySelectorAll('.pe-compare-ipc-btn').forEach(btn => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-sec-id');
        this.router?.updateQueryParams({ compareSec: id });
      };
    });

    const closeCompareBtn = document.getElementById('pe-close-compare-btn');
    if (closeCompareBtn) {
      closeCompareBtn.onclick = () => {
        this.router?.updateQueryParams({ compareSec: null });
      };
    }

    const tooltip = document.getElementById('pe-chart-tooltip');
    if (tooltip) {
      document.querySelectorAll('.pe-chart-bar').forEach(bar => {
        const show = () => { tooltip.textContent = bar.getAttribute('data-tooltip') || ''; };
        bar.addEventListener('mouseenter', show);
        bar.addEventListener('focus', show);
        bar.addEventListener('click', show);
      });
    }

    const exportBtn = document.getElementById('pe-export-csv-btn');
    if (exportBtn) exportBtn.onclick = () => this.exportCsv(filtered);

    const printBtn = document.getElementById('pe-print-btn');
    if (printBtn) printBtn.onclick = () => window.print();

    const pagContainer = document.getElementById('punishments-pagination-container');
    if (pagContainer) {
      bindPaginationEvents(pagContainer, {
        onPageChange: (newPage) => this.router?.updateQueryParams({ page: newPage }),
        onPageSizeChange: (newSize) => {
          const newPage = calculatePageForNewPageSize(currentPage, f.size, newSize);
          this.router?.updateQueryParams({ size: newSize, page: newPage });
        },
        onStyleChange: (newStyle) => this.router?.updateQueryParams({ style: newStyle }),
        scrollTarget: document.querySelector('.results-section'),
        listHeading: document.getElementById('pe-results-heading')
      });
      announcePaginationChange(currentPage, totalPages, filtered.length, f.size, 'sections');
    }
  }
};
