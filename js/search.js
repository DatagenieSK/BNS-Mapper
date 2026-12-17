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


// Search vocabulary only. These equivalents do not replace the English legal text.
const vocabulary = [
  'murder|हत्या|হত্যা|கொலை|హత్య|खून|હત્યા',
  'theft|चोरी|চুরি|திருட்டு|దొంగతనం|चोरी|ચોરી',
  'cheating|धोखाधड़ी|প্রতারণা|மோசடி|మోసం|फसवणूक|છેતરપિંડી|fraud|online fraud|cyber fraud|scam',
  'robbery|लूट|লুট|கொள்ளை|దోపిడీ|लूटमार|લૂંટ',
  'dacoity|डकैती|ডাকাতি|கூட்டுக் கொள்ளை|బందిపోటు దోపిడీ|दरोडा|ધાડ',
  'rape|बलात्कार|ধর্ষণ|பாலியல் வல்லுறவு|అత్యాచారం|बलात्कार|બળાત્કાર',
  'kidnapping|अपहरण|অপহরণ|கடத்தல்|అపహరణ|अपहरण|અપહરણ',
  'defamation|मानहानि|মানহানি|அவதூறு|పరువు నష్టం|बदनामी|બદનક્ષી',
  'forgery|जालसाजी|জালিয়াতি|ஆவண மோசடி|ఫోర్జరీ|बनावट दस्तऐवज|બનાવટ',
  'arrest|गिरफ्तारी|গ্রেপ্তার|கைது|అరెస్టు|अटक|ધરપકડ',
  'bail|जमानत|জামিন|பிணை|బెయిల్|जामीन|જામીન|ஜாமீன்',
  'evidence|साक्ष्य|প্রমাণ|சாட்சியம்|సాక్ష్యం|पुरावा|પુરાવો|सबूत|ஆதாரம்',
  'criminal breach of trust|आपराधिक न्यासभंग|বিশ্বাসভঙ্গ|நம்பிக்கை மோசடி|నమ్మకద్రోహం|विश्वासघात|વિશ્વાસઘાત',
  'dowry|दहेज|পণ|வரதட்சணை|కట్నం|हुंडा|દહેજ',
  'hurt|चोट|আঘাত|காயம்|గాయం|दुखापत|ઈજા',
  'criminal intimidation|धमकी|হুমকি|மிரட்டல்|బెదిరింపు|धमकी|ધમકી',
  'extortion|जबरन वसूली|তোলাবাজি|மிரட்டி பணம் பறித்தல்|బలవంతపు వసూళ్లు|खंडणी|ખંડણી',
  'snatching|झपटमारी|ছিনতাই|பறிப்பு|లాక్కోవడం|हिसकावणे|ઝૂંટવી લેવું',
  'negligence|लापरवाही|অবহেলা|அலட்சியம்|నిర్లక్ష్యం|निष्काळजीपणा|બેદરકારી',
  'conspiracy|षड्यंत्र|ষড়যন্ত্র|சதி|కుట్ర|कट|કાવતરું'
];
for (const row of vocabulary) {
  const [word, ...translations] = row.split('|');
  for (const t of translations) commonAliases[t.normalize('NFC')] = word;
}

const pairs = {ipc:'ipc_bns', bns:'ipc_bns', crpc:'crpc_bnss', bnss:'crpc_bnss', iea:'iea_bsa', bsa:'iea_bsa'};
const fields = {ipc:'ipc', crpc:'ipc', iea:'ipc', bns:'bns', bnss:'bns', bsa:'bns'};
const normalize = text => String(text || '').normalize('NFC').trim().toLowerCase()
  .replace(/[०-९০-৯૦-૯௦-௯౦-౯]/g, d => String((d.charCodeAt(0) & 15) - 6))
  .replace(/\s+/g,' ');
const sectionLabel = /^(?:sections?|secs?\.?|s\.|u\/s|§+|धारा|ধারা|பிரிவு|సెక్షన్|కలము|कलम|કલમ)\s*/u;

function citations(raw) {
  if (!/\d/.test(raw) && !/^(?:§|धारा$|ধারা$|பிரிவு$|సెక్షన్$|कलम$|કલમ$)/u.test(raw)) return null;
  let code = '';
  const requests = [];
  for (const part of raw.replace(/[–—]/g,'-').replace(/\bu\/s\b/g,'section ').split(/[,;+/&]|\s+and\s+/)) {
    let token = part.trim().replace(sectionLabel,'').replace(/^u\/s\s*/,'');
    const prefix = token.match(/^(bnss|bns|ipc|crpc|iea|bsa)(?=\W|\d|$)[\s.:_-]*/);
    if (prefix) {
      code = prefix[1];
      token = token.slice(prefix[0].length).replace(sectionLabel,'');
    }
    token = token.replace(/\s*-\s*/g,'-').replace(/\s+\(/g,'(');
    const range = token.match(/^(\d{1,3})-(\d{1,3})$/);
    if (range) {
      const [a,b] = range.slice(1).map(Number);
      if (!a || a>b || b>511) return [];
      for (let n=a;n<=b;n++) requests.push({code, number:String(n), suffix:''});
    } else {
      const m = token.match(/^([1-9]\d{0,2}[a-z]{0,2})((?:\([a-z0-9]+\))*)$/);
      if (!m) return [];
      requests.push({code, number:m[1], suffix:m[2]});
    }
    if (requests.length>512) return [];
  }
  return requests;
}

// Index each loaded array once. Range lookups must not scan every row per number.
const indexes = new WeakMap();
function numbered(rows, field) {
  if (!indexes.has(rows)) indexes.set(rows,{});
  const index = indexes.get(rows);
  if (!index[field]) {
    const refs = new Map();
    for (const row of rows) {
      for (const value of [row[field]].flat()) {
        const key = normalize(value).split('(')[0];
        if (!refs.has(key)) refs.set(key,[]);
        refs.get(key).push(row);
      }
    }
    index[field] = refs;
  }
  return index[field];
}

function lookup(requests, accept) {
  const found = new Set();
  const clauses = [];
  let matchedCode = '';
  let missing = false;
  let parent = false;
  const first = currentDirection === DIRECTIONS.BNS_TO_IPC ? 'bns' : 'ipc';
  for (const {code,number,suffix} of requests) {
    const rows = datasets[pairs[code] || currentStatute] || [];
    const keys = code ? [fields[code]] : [first, first==='ipc'?'bns':'ipc'];
    let hits = [];
    // A subclause in the BNS text is more specific than a bare IPC number.
    if (!code && suffix && keys[0]!=='bns') keys.reverse();
    for (const key of keys) {
      hits = numbered(rows,key).get(number) || [];
      if (!hits.length) continue;
      const pair = pairs[code] || currentStatute;
      matchedCode = pair.split('_')[key==='ipc'?0:1];
      if (suffix && matchedCode==='bns' && /^\(\d+\)$/.test(suffix)) {
        hits = hits.filter(row => {
          // Only extract numbered headings, not references such as "sub-section (2)".
          const text = row.new_text || '';
          const markers = [...text.matchAll(/(?:^|[.;:]\s+)(\(\d+\))(?=\s)/g)];
          const i = markers.findIndex(m=>m[1]===suffix);
          if (i<0) return number==='106' && suffix==='(2)';
          if (accept(row)) {
            const start = markers[i].index + markers[i][0].length - suffix.length;
            const end = markers[i+1] ? markers[i+1].index + 1 : text.length;
            clauses.push({number,suffix,text:text.slice(start,end)});
          }
          return true;
        });
      }
      break;
    }
    if (!hits.length) missing = true;
    if (suffix && !clauses.some(c=>c.number===number && c.suffix===suffix)) parent = true;
    hits.filter(accept).forEach(row => found.add(row));
  }
  return {items:[...found], missing, parent, citation:true, term:'',
    clause:requests.length===1 ? clauses[0] : null,
    reference:requests.length===1 ? matchedCode.toUpperCase()+' '+requests[0].number.toUpperCase() : ''};
}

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

  keyword(query) {
    const raw = normalize(query);
    if (/\d/.test(raw)) return '';
    return Object.hasOwn(commonAliases,raw) ? commonAliases[raw] : raw;
  },

  matchesReference(query,ref,code) {
    const number = normalize(ref).replace(/^§\s*/,'').split('(')[0];
    return citations(normalize(query))?.some(r=>r.number===number && (!r.code || r.code===code.toLowerCase()));
  },

  search(query, filters) {
    return this.lookup(query, filters).items;
  },

  lookup(query, {filterChange='all',chapter='all',scope='active'}={}) {
    const raw = normalize(query);
    const accept = s => (!filterChange || filterChange==='all' || s.change===filterChange) &&
      (!chapter || chapter==='all' || s.chapter===chapter);
    const refs = citations(raw);
    if (refs) return lookup(refs, accept);
    const all = scope==='all' && raw;
    const list = all ? this.getAllSectionsCombined() : datasets[currentStatute] || [];
    if (!raw) return {items:list.filter(accept),term:''};
    const terms = glossaryTerms.filter(entry => [entry.term_en,entry.term_hi,entry.term_bn,entry.translit]
      .some(t => t && normalize(t)===raw));
    const linked = new Set(terms.flatMap(entry=>entry.related_sections || []));
    const term = Object.hasOwn(commonAliases,raw) ? commonAliases[raw] : normalize(terms[0]?.term_en || raw);
    const words = term.split(' ');
    const ranked = [];
    for (const row of list) {
      if (!accept(row)) continue;
      const title = normalize(row.title);
      const tags = [row.tags || []].flat().map(normalize);
      const text = [title,...tags,normalize(row.explanation)].join(' ');
      const rank = title===term ? 0 : title.startsWith(term+' ') ? 1 :
        title.includes(term) ? 2 : tags.includes(term) ? 3 : linked.has(row.id) ? 4 :
        text.includes(term) || (raw!==term && text.includes(raw)) ? 5 :
        words.every(w=>text.includes(w)) ? 6 : Infinity;
      if (Number.isFinite(rank)) ranked.push({row,rank});
    }
    ranked.sort((a,b)=>a.rank-b.rank);
    const items = ranked.map(r=>r.row);
    let correction = '';
    if (!items.length && /^[a-z ]{4,64}$/.test(term) && window.Fuse) {
      const fuse = all ? new window.Fuse(list,{keys:['title','tags'],threshold:.3,ignoreLocation:true}) : this.getFuseInstance();
      const hits = fuse.search(term).map(r=>r.item).filter(accept);
      items.push(...hits);
      if (items.length) correction = items[0].title;
    }
    return {items, term, correction};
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
      return arr.some(num => String(num).toLowerCase() === clean);
    });
    if (found) return found;

    // 3. Direct Section match in ipc array
    found = combined.find(s => {
      const arr = Array.isArray(s.ipc) ? s.ipc : [s.ipc];
      return arr.some(num => String(num).toLowerCase() === clean);
    });
    if (found) return found;

    return null;
  }
};
