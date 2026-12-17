/**
 * Search module for BNS Mapper
 * Supports array-based section mappings (e.g. IPC [300, 302] -> BNS [103]),
 * lazy Fuse.js indexing, and multi-statute datasets.
 */

import { DIRECTIONS, STATUTES } from './storage.js';

let glossaryTerms = [];
const commonAliases = {
  'हत्या': 'murder', 'खून': 'murder', 'হত্যা': 'murder', 'খুন': 'murder',
  'चोरी': 'theft', 'চুরি': 'theft', 'डकैती': 'dacoity', 'ডাকাতি': 'dacoity',
  'धोखाधड़ी': 'cheating', 'প্রতারণা': 'cheating', 'बलात्कार': 'rape', 'ধর্ষণ': 'rape',
  'गिरफ्तारी': 'arrest', 'গ্রেপ্তার': 'arrest', 'जमानत': 'bail', 'জামিন': 'bail',
  'साक्ष्य': 'evidence', 'প্রমাণ': 'evidence', 'मानहानि': 'defamation', 'মানহানি': 'defamation',
  'கொலை': 'murder', 'హత్య': 'murder', 'હત્યા': 'murder',
  'திருட்டு': 'theft', 'దొంగతనం': 'theft', 'ચોરી': 'theft'
};

let fuseInstance = null;
let currentStatute = STATUTES.IPC_BNS;
let currentDirection = DIRECTIONS.IPC_TO_BNS;
const datasets = {
  [STATUTES.IPC_BNS]: [],
  [STATUTES.CRPC_BNSS]: [],
  [STATUTES.IEA_BSA]: []
};

export const searchEngine = {
  init(ipcSections, bnssSections = [], bsaSections = [], direction = DIRECTIONS.IPC_TO_BNS, statute = STATUTES.IPC_BNS) {
    datasets[STATUTES.IPC_BNS] = ipcSections || [];
    datasets[STATUTES.CRPC_BNSS] = bnssSections || [];
    datasets[STATUTES.IEA_BSA] = bsaSections || [];
    currentDirection = direction;
    currentStatute = statute;
    fuseInstance = null; // Mark index as dirty for lazy building
  },

  setGlossary(terms) {
    glossaryTerms = terms;
  },

  setStatute(statute) {
    if (datasets[statute]) {
      currentStatute = statute;
      fuseInstance = null; // Reset index for lazy rebuild
    }
  },

  getStatute() {
    return currentStatute;
  },

  setDirection(direction) {
    if (currentDirection !== direction) {
      currentDirection = direction;
      fuseInstance = null; // Reset index for lazy rebuild
    }
  },

  getFuseInstance() {
    if (!fuseInstance) {
      this.rebuildIndex();
    }
    return fuseInstance;
  },

  rebuildIndex() {
    if (!window.Fuse) {
      return;
    }

    const activeList = datasets[currentStatute] || [];
    const keys = currentDirection === DIRECTIONS.BNS_TO_IPC
      ? [
          { name: 'bns', weight: 0.45 },
          { name: 'title', weight: 0.25 },
          { name: 'ipc', weight: 0.15 },
          { name: 'tags', weight: 0.10 },
          { name: 'explanation', weight: 0.05 }
        ]
      : [
          { name: 'ipc', weight: 0.45 },
          { name: 'title', weight: 0.25 },
          { name: 'bns', weight: 0.15 },
          { name: 'tags', weight: 0.10 },
          { name: 'explanation', weight: 0.05 }
        ];

    fuseInstance = new window.Fuse(activeList, {
      keys,
      threshold: 0.35,
      distance: 100,
      ignoreLocation: true,
      minMatchCharLength: 1,
      includeScore: true
    });
  },

  search(query, { filterChange = 'all', chapter = 'all' } = {}) {
    const activeList = datasets[currentStatute] || [];
    const raw = (query || '').normalize('NFC').trim().replace(/[०-९০-৯૦-૯௦-௯౦-౯]/g, digit =>
      String((digit.charCodeAt(0) & 15) - 6)
    );
    const matches = /[^\x00-\x7f]/.test(raw) ? glossaryTerms.filter(term =>
      [term.term_hi, term.term_bn].some(t => t && t.normalize('NFC') === raw)) : [];
    const related = new Set(matches.flatMap(t => t.related_sections || []));
    const trimmed = Object.hasOwn(commonAliases, raw) && commonAliases[raw] || matches[0]?.term_en || raw;
    let results = [];

    if (!trimmed) {
      results = activeList.slice();
    } else {
      const cleanNum = trimmed.replace(/[^0-9a-zA-Z()]/g, '').toLowerCase();
      const directMatches = [];
      const primaryKey = currentDirection === DIRECTIONS.BNS_TO_IPC ? 'bns' : 'ipc';
      const secondaryKey = currentDirection === DIRECTIONS.BNS_TO_IPC ? 'ipc' : 'bns';

      for (const item of activeList) {
        if (!cleanNum) break;
        const pArr = Array.isArray(item[primaryKey]) ? item[primaryKey] : [item[primaryKey]];
        const sArr = Array.isArray(item[secondaryKey]) ? item[secondaryKey] : [item[secondaryKey]];

        const rank = (numbers, offset) => {
          const values = numbers.map(n => String(n ?? '').toLowerCase().replace(/[^0-9a-z()]/g, ''));
          if (values.includes(cleanNum)) return offset;
          return values.some(n => n.startsWith(cleanNum)) ? 2 + offset : Infinity;
        };
        const score = Math.min(rank(pArr, 0), rank(sArr, 1));
        if (Number.isFinite(score)) directMatches.push({ item, score });
      }
      directMatches.sort((a, b) => a.score - b.score);

      // Lazy query through Fuse instance
      const fuse = this.getFuseInstance();
      // Keep literal keyword lookup available when the CDN is offline.
      const keyword = trimmed.toLowerCase();
      const fuseResults = fuse ? fuse.search(trimmed) : activeList
        .filter(item => [item.title, item.tags, item.explanation].some(value =>
          String(value ?? '').toLowerCase().includes(keyword)))
        .map(item => ({ item }));
      results = activeList.filter(item => related.has(item.id));
      const seenIds = new Set(results.map(s => s.id));

      for (const dm of directMatches) {
        if (!seenIds.has(dm.item.id)) {
          seenIds.add(dm.item.id);
          results.push(dm.item);
        }
      }

      for (const fr of fuseResults) {
        if (!seenIds.has(fr.item.id)) {
          seenIds.add(fr.item.id);
          results.push(fr.item);
        }
      }
    }

    if (filterChange && filterChange !== 'all') {
      results = results.filter(item => item.change === filterChange);
    }

    if (chapter && chapter !== 'all') {
      results = results.filter(item => item.chapter === chapter);
    }

    return results;
  },

  getAllSections() {
    return datasets[currentStatute] || [];
  },

  getAllSectionsCombined() {
    return [
      ...datasets[STATUTES.IPC_BNS],
      ...datasets[STATUTES.CRPC_BNSS],
      ...datasets[STATUTES.IEA_BSA]
    ];
  },

  getSectionById(idOrNumber) {
    if (!idOrNumber) return null;
    const clean = idOrNumber.toString().trim().toLowerCase();
    const combined = this.getAllSectionsCombined();

    // 1. Direct ID match
    let found = combined.find(s => s.id.toLowerCase() === clean);
    if (found) return found;

    // 2. Direct Section match in bns array
    found = combined.find(s => {
      const arr = Array.isArray(s.bns) ? s.bns : [s.bns];
      return arr.some(num => String(num).toLowerCase() === clean || String(num).toLowerCase().startsWith(clean));
    });
    if (found) return found;

    // 3. Direct Section match in ipc array
    found = combined.find(s => {
      const arr = Array.isArray(s.ipc) ? s.ipc : [s.ipc];
      return arr.some(num => String(num).toLowerCase() === clean || String(num).toLowerCase().startsWith(clean));
    });
    if (found) return found;

    return null;
  }
};
