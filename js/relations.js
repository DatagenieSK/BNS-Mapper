/**
 * Related-Sections Manager for BNS Mapper
 * Loads hand-reviewed relations (data/relations.json) and algorithmic suggestions
 * (data/suggested_relations.json), groups them by relation type, and renders
 * both the grouped cards (with hover previews) and an interactive inline SVG relation map.
 */

export const RELATION_LABELS = {
  see_also: 'See also',
  aggravated_form: 'Aggravated form',
  lesser_form: 'Lesser form',
  often_charged_together: 'Often charged together',
  defences_and_exceptions: 'Defences and exceptions',
  procedure: 'Procedure (BNSS)',
  evidence: 'Evidence (BSA)'
};

export const RELATION_ORDER = [
  'aggravated_form',
  'lesser_form',
  'see_also',
  'often_charged_together',
  'defences_and_exceptions',
  'procedure',
  'evidence'
];

class RelationsManager {
  constructor() {
    this.confirmedBySource = new Map();
    this.suggestedBySource = new Map();
    this.sectionsById = new Map();
    this.totalReviewedCount = 0;
    this.totalSuggestedCount = 0;
  }

  init(confirmedList = [], suggestedList = [], allSectionsCombined = []) {
    this.confirmedBySource.clear();
    this.suggestedBySource.clear();
    this.sectionsById.clear();

    for (const sec of allSectionsCombined) {
      if (sec && sec.id) {
        this.sectionsById.set(sec.id, sec);
      }
    }

    const validConfirmed = Array.isArray(confirmedList) ? confirmedList.filter(r => r && r.reviewed === true) : [];
    this.totalReviewedCount = validConfirmed.length;

    for (const rel of validConfirmed) {
      if (!this.confirmedBySource.has(rel.source_id)) {
        this.confirmedBySource.set(rel.source_id, []);
      }
      this.confirmedBySource.get(rel.source_id).push(rel);
    }

    // Also include any inline `related` entries on individual section objects
    for (const sec of allSectionsCombined) {
      if (Array.isArray(sec.related)) {
        for (const r of sec.related) {
          const entry = {
            source_id: sec.id,
            target_id: r.id,
            relation: r.relation,
            note: r.note,
            reviewed: r.reviewed !== false,
            suggested: r.suggested === true
          };
          if (entry.reviewed) {
            if (!this.confirmedBySource.has(sec.id)) this.confirmedBySource.set(sec.id, []);
            const exists = this.confirmedBySource.get(sec.id).some(x => x.target_id === entry.target_id && x.relation === entry.relation);
            if (!exists) {
              this.confirmedBySource.get(sec.id).push(entry);
              this.totalReviewedCount++;
            }
          } else {
            if (!this.suggestedBySource.has(sec.id)) this.suggestedBySource.set(sec.id, []);
            this.suggestedBySource.get(sec.id).push(entry);
          }
        }
      }
    }

    const validSuggested = Array.isArray(suggestedList) ? suggestedList : [];
    this.totalSuggestedCount = validSuggested.length;

    for (const rel of validSuggested) {
      const confirmedForSource = this.confirmedBySource.get(rel.source_id) || [];
      if (confirmedForSource.some(c => c.target_id === rel.target_id)) continue;
      if (!this.suggestedBySource.has(rel.source_id)) {
        this.suggestedBySource.set(rel.source_id, []);
      }
      this.suggestedBySource.get(rel.source_id).push({ ...rel, reviewed: false, suggested: true });
    }
  }

  getStats() {
    return {
      reviewedCount: this.totalReviewedCount,
      suggestedCount: this.totalSuggestedCount
    };
  }

  getConfirmedForSection(sectionId) {
    return this.confirmedBySource.get(sectionId) || [];
  }

  getSuggestedForSection(sectionId) {
    return this.suggestedBySource.get(sectionId) || [];
  }

  /**
   * Returns up to `limit` confirmed BNS/external related section objects for search card display.
   */
  getCardRelated(sectionId, limit = 3) {
    const list = this.getConfirmedForSection(sectionId);
    const out = [];
    const seen = new Set();
    for (const rel of list) {
      if (seen.has(rel.target_id)) continue;
      const target = this.sectionsById.get(rel.target_id);
      if (target) {
        seen.add(rel.target_id);
        out.push({ rel, target });
        if (out.length >= limit) break;
      }
    }
    return out;
  }

  /**
   * Returns up to 2 related BNS section IDs (from the main IPC<->BNS dataset) for "Compare with related".
   */
  getCompareCandidateIds(sectionId) {
    const list = this.getConfirmedForSection(sectionId);
    const ids = [sectionId];
    for (const rel of list) {
      if (rel.relation === 'procedure' || rel.relation === 'evidence') continue;
      const target = this.sectionsById.get(rel.target_id);
      if (target && !ids.includes(target.id)) {
        ids.push(target.id);
        if (ids.length >= 3) break;
      }
    }
    return ids;
  }

  formatTargetCode(target) {
    if (!target) return '';
    if (target.id.startsWith('crpc-')) {
      return `BNSS § ${Array.isArray(target.bns) ? target.bns.join(', ') : target.bns}`;
    }
    if (target.id.startsWith('iea-')) {
      return `BSA § ${Array.isArray(target.bns) ? target.bns.join(', ') : target.bns}`;
    }
    const bnsVal = Array.isArray(target.bns) ? target.bns.join(' + ') : target.bns;
    return `BNS § ${bnsVal}`;
  }

  escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  renderDetailRelatedBlock(item) {
    const confirmed = this.getConfirmedForSection(item.id);
    const suggested = this.getSuggestedForSection(item.id);

    if (confirmed.length === 0 && suggested.length === 0) {
      return `
        <section class="related-sections-block" aria-labelledby="related-heading">
          <div class="section-label" id="related-heading">Related Sections</div>
          <div class="detail-header-card" style="padding: 18px; color: var(--text-muted); font-size: 0.9rem;">
            No confirmed or suggested related sections yet. Contributors can propose links in <code>data/relations.json</code>.
          </div>
        </section>
      `;
    }

    // Group confirmed by relation type
    const grouped = new Map();
    for (const type of RELATION_ORDER) grouped.set(type, []);
    for (const rel of confirmed) {
      const target = this.sectionsById.get(rel.target_id);
      if (!target) continue;
      if (!grouped.has(rel.relation)) grouped.set(rel.relation, []);
      grouped.get(rel.relation).push({ rel, target });
    }

    const compareIds = this.getCompareCandidateIds(item.id);
    const prefersReducedMotion = typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    return `
      <section class="related-sections-block" aria-labelledby="related-heading">
        <div class="related-header-row">
          <div>
            <div class="section-label" id="related-heading" style="margin-bottom: 2px;">Related Sections &amp; Cross-References</div>
            <p style="font-size: 0.85rem; color: var(--text-muted); margin: 0;">
              Explore connected BNS provisions, defences, BNSS procedure, and BSA evidence rules.
            </p>
          </div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            ${compareIds.length > 1 ? `
              <button type="button" class="btn btn-outline compare-related-btn" data-compare-source="${this.escapeHtml(item.id)}" style="font-size: 0.82rem; padding: 6px 12px;">
                Compare with related (${compareIds.length})
              </button>
            ` : ''}
            ${confirmed.length > 0 ? `
              <button type="button" id="toggle-relation-view-btn" class="btn btn-outline" aria-pressed="${prefersReducedMotion ? 'true' : 'false'}" style="font-size: 0.82rem; padding: 6px 12px;">
                ${prefersReducedMotion ? 'Show Relation Graph' : 'List View Fallback'}
              </button>
            ` : ''}
          </div>
        </div>

        ${confirmed.length > 0 ? `
          <div id="relation-graph-container" class="relation-graph-card ${prefersReducedMotion ? 'is-hidden' : ''}" role="region" aria-label="Interactive relation map for ${this.escapeHtml(item.title)}">
            ${this.renderMiniGraphSvg(item, confirmed)}
          </div>
        ` : ''}

        <div class="related-groups-grid">
          ${RELATION_ORDER.map(type => {
            const entries = grouped.get(type) || [];
            if (entries.length === 0) return '';
            const isExternal = type === 'procedure' || type === 'evidence';
            return `
              <div class="related-group-box">
                <h3 class="related-group-title">
                  ${RELATION_LABELS[type]}
                  ${isExternal ? '<span class="external-pair-pill">External Pair</span>' : ''}
                </h3>
                <div class="related-items-list">
                  ${entries.map(({ rel, target }) => this.renderRelatedLinkItem(rel, target, false)).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>

        ${suggested.length > 0 ? `
          <div class="suggested-relations-box" aria-label="Algorithmically suggested related sections">
            <div class="suggested-header">
              <span class="badge badge-suggested">Suggested (Unreviewed)</span>
              <span style="font-size: 0.8rem; color: var(--text-muted);">
                Auto-seeded from shared tags &amp; chapter proximity — contributors can confirm via pull request.
              </span>
            </div>
            <div class="related-items-list">
              ${suggested.map(rel => {
                const target = this.sectionsById.get(rel.target_id);
                return target ? this.renderRelatedLinkItem(rel, target, true) : '';
              }).join('')}
            </div>
          </div>
        ` : ''}
      </section>
    `;
  }

  renderRelatedLinkItem(rel, target, isSuggested = false) {
    const code = this.formatTargetCode(target);
    const isExternal = rel.relation === 'procedure' || rel.relation === 'evidence';
    const previewSnippet = this.escapeHtml((target.explanation || target.new_text || '').slice(0, 140)) + '...';

    return `
      <a href="#/section/${this.escapeHtml(target.id)}" class="related-link-card ${isSuggested ? 'is-suggested' : ''} ${isExternal ? 'is-external' : ''}">
        <div class="related-link-main">
          <div class="related-link-top">
            <span class="related-code-badge">${this.escapeHtml(code)}</span>
            <span class="related-rel-tag">${this.escapeHtml(RELATION_LABELS[rel.relation] || rel.relation)}</span>
            ${isSuggested ? '<span class="badge badge-suggested" style="font-size:0.65rem;">Suggested</span>' : ''}
          </div>
          <div class="related-link-title">${this.escapeHtml(target.title)}</div>
          <div class="related-link-note">${this.escapeHtml(rel.note)}</div>
        </div>
        <div class="related-preview-popover" role="tooltip">
          <strong>${this.escapeHtml(code)}: ${this.escapeHtml(target.title)}</strong>
          <p>${previewSnippet}</p>
        </div>
      </a>
    `;
  }

  renderMiniGraphSvg(centerItem, confirmedList) {
    const nodes = [];
    const seen = new Set([centerItem.id]);
    for (const rel of confirmedList) {
      if (seen.has(rel.target_id)) continue;
      const target = this.sectionsById.get(rel.target_id);
      if (target) {
        seen.add(rel.target_id);
        nodes.push({ rel, target });
        if (nodes.length >= 8) break;
      }
    }

    const width = 680;
    const height = 270;
    const cx = width / 2;
    const cy = height / 2;
    const rx = 225;
    const ry = 92;

    const centerCode = this.formatTargetCode(centerItem);

    const edgesSvg = nodes.map((n, idx) => {
      const angle = (idx / Math.max(1, nodes.length)) * Math.PI * 2 - Math.PI / 2;
      const nx = cx + rx * Math.cos(angle);
      const ny = cy + ry * Math.sin(angle);
      const isExternal = n.rel.relation === 'procedure' || n.rel.relation === 'evidence';
      return `
        <line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}"
          class="rel-graph-edge ${isExternal ? 'is-external' : ''}"
          stroke-dasharray="${isExternal ? '4 4' : 'none'}" />
      `;
    }).join('');

    const nodesSvg = nodes.map((n, idx) => {
      const angle = (idx / Math.max(1, nodes.length)) * Math.PI * 2 - Math.PI / 2;
      const nx = cx + rx * Math.cos(angle);
      const ny = cy + ry * Math.sin(angle);
      const code = this.formatTargetCode(n.target);
      const relShort = RELATION_LABELS[n.rel.relation] || n.rel.relation;
      return `
        <g class="rel-graph-node" tabindex="0" role="link"
           data-target-id="${this.escapeHtml(n.target.id)}"
           aria-label="Navigate to ${this.escapeHtml(code)} ${this.escapeHtml(n.target.title)} (${this.escapeHtml(relShort)})">
          <rect x="${(nx - 74).toFixed(1)}" y="${(ny - 22).toFixed(1)}" width="148" height="44" rx="10" class="rel-node-box" />
          <text x="${nx.toFixed(1)}" y="${(ny - 3).toFixed(1)}" text-anchor="middle" class="rel-node-code">${this.escapeHtml(code)}</text>
          <text x="${nx.toFixed(1)}" y="${(ny + 13).toFixed(1)}" text-anchor="middle" class="rel-node-rel">${this.escapeHtml(relShort)}</text>
        </g>
      `;
    }).join('');

    return `
      <svg class="rel-graph-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Mini relation graph centered on ${this.escapeHtml(centerCode)}">
        ${edgesSvg}
        <g class="rel-graph-center">
          <rect x="${cx - 72}" y="${cy - 24}" width="144" height="48" rx="12" class="rel-center-box" />
          <text x="${cx}" y="${cy - 3}" text-anchor="middle" class="rel-center-code">${this.escapeHtml(centerCode)}</text>
          <text x="${cx}" y="${cy + 14}" text-anchor="middle" class="rel-center-sub">Current Section</text>
        </g>
        ${nodesSvg}
      </svg>
    `;
  }

  bindDetailEvents(router) {
    const toggleBtn = document.getElementById('toggle-relation-view-btn');
    const graphContainer = document.getElementById('relation-graph-container');
    if (toggleBtn && graphContainer) {
      toggleBtn.onclick = () => {
        const hidden = graphContainer.classList.toggle('is-hidden');
        toggleBtn.setAttribute('aria-pressed', hidden ? 'true' : 'false');
        toggleBtn.textContent = hidden ? 'Show Relation Graph' : 'List View Fallback';
      };
    }

    document.querySelectorAll('.rel-graph-node').forEach(node => {
      const go = () => {
        const id = node.getAttribute('data-target-id');
        if (id) {
          if (router) router.navigate(`#/section/${id}`);
          else window.location.hash = `#/section/${id}`;
        }
      };
      node.addEventListener('click', go);
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          go();
        }
      });
    });
  }
}

export const relationsManager = new RelationsManager();
