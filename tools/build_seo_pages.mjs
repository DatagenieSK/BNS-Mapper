/**
 * Static SEO Page & Sitemap Generator for BNS Mapper
 *
 * Zero-dependency Node.js (v20+) script that reads BASE_URL from index.html
 * and all 358 BNS sections from data/chapters/chI.json..chXX.json, generating:
 *   - section/<id>/index.html for each BNS section (1..358)
 *   - sitemap.xml at repository root
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const languageSelect = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8')
  .match(/<select id="ui-lang-select"[\s\S]*?<\/select>/)[0];

function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeJsonLd(obj) {
  return JSON.stringify(obj, null, 2).replace(/<\/script>/gi, '<\\/script>');
}

function readBaseUrl() {
  const indexHtmlPath = path.join(ROOT_DIR, 'index.html');
  const html = fs.readFileSync(indexHtmlPath, 'utf8');

  const jsMatch = html.match(/window\.BNS_BASE_URL\s*=\s*['"]([^'"]+)['"]/);
  const canonicalMatch = html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i);
  const raw = (jsMatch && jsMatch[1]) || (canonicalMatch && canonicalMatch[1]) || 'https://DatagenieSK.github.io/BNS-Mapper';

  return raw.replace(/\/+$/, '') + '/';
}

function formatIpcInfo(ipcField) {
  if (!Array.isArray(ipcField) || ipcField.length === 0) {
    return { isNew: true, label: 'New BNS Provision', shortLabel: null };
  }
  const cleaned = ipcField.map((v) => String(v).trim()).filter(Boolean);
  if (cleaned.length === 0 || (cleaned.length === 1 && cleaned[0].toLowerCase() === 'new')) {
    return { isNew: true, label: 'New BNS Provision', shortLabel: null };
  }
  return {
    isNew: false,
    label: `IPC Section ${cleaned.join(', ')}`,
    shortLabel: cleaned.join(', ')
  };
}

function buildMetaDescription(bnsNum, title, ipcInfo, chapterTitle) {
  const cleanTitle = String(title || '').replace(/\s+/g, ' ').trim();
  const mappingPart = ipcInfo.isNew
    ? `BNS Section ${bnsNum} (new provision)`
    : `BNS Section ${bnsNum} (IPC ${ipcInfo.shortLabel})`;

  let desc = `${mappingPart}: ${cleanTitle}. Chapter ${chapterTitle} — study summary, punishment, BNSS classification & IPC diff on BNS Mapper.`;
  if (desc.length > 155) {
    desc = `${mappingPart}: ${cleanTitle}. Study summary, punishment & IPC comparison on BNS Mapper.`;
  }
  if (desc.length > 155) {
    const budget = Math.max(20, 155 - (`${mappingPart}: . Study summary, punishment & IPC diff on BNS Mapper.`).length);
    const trimmedTitle = cleanTitle.slice(0, budget - 1).trimEnd() + '…';
    desc = `${mappingPart}: ${trimmedTitle}. Study summary, punishment & IPC diff on BNS Mapper.`;
  }
  if (desc.length < 140) {
    const extra = ' Read full Bharatiya Nyaya Sanhita 2023 details offline.';
    if (desc.length + extra.length <= 155) {
      desc += extra;
    } else {
      desc = (desc + ' Read full Bharatiya Nyaya Sanhita 2023 reference.').slice(0, 155);
    }
  }
  return desc;
}

function formatClassificationRows(classification) {
  if (!classification || typeof classification !== 'object') return [];

  const sourceObj = Array.isArray(classification.variants) && classification.variants.length > 0
    ? classification.variants[0]
    : classification;

  const rows = [];
  if (sourceObj.cognizable === true) rows.push(['Cognizable', 'Yes (Cognizable)']);
  else if (sourceObj.cognizable === false) rows.push(['Cognizable', 'No (Non-cognizable)']);

  if (sourceObj.bailable === true) rows.push(['Bailable', 'Yes (Bailable)']);
  else if (sourceObj.bailable === false) rows.push(['Bailable', 'No (Non-bailable)']);

  if (sourceObj.compoundable) {
    const map = {
      yes: 'Compoundable',
      with_permission: 'Compoundable with Court Permission',
      no: 'Non-compoundable'
    };
    rows.push(['Compoundable', map[sourceObj.compoundable] || String(sourceObj.compoundable)]);
  }

  if (sourceObj.triable_by) {
    const map = {
      magistrate: 'Magistrate',
      sessions: 'Court of Session',
      any_magistrate: 'Any Magistrate'
    };
    rows.push(['Triable By', map[sourceObj.triable_by] || String(sourceObj.triable_by)]);
  }

  return rows;
}

function formatChangeBadge(change) {
  const map = {
    renumbered: 'Renumbered from IPC',
    modified: 'Modified in BNS',
    merged: 'Merged Provision',
    split: 'Split Provision',
    new: 'New in BNS 2023'
  };
  return map[change] || (change ? String(change) : 'BNS 2023 Provision');
}

function renderSectionPage({ section, chapterTitle, baseUrl, prevId, nextId }) {
  const bnsNum = Number(section.bns?.[0] || String(section.id).replace(/^bns-/, ''));
  const ipcInfo = formatIpcInfo(section.ipc);
  const titleText = String(section.title || `Section ${bnsNum}`).trim();

  const pageTitle = ipcInfo.isNew
    ? `BNS Section ${bnsNum} (New Provision): ${titleText} — BNS Mapper`
    : `BNS Section ${bnsNum} (IPC ${ipcInfo.shortLabel}): ${titleText} — BNS Mapper`;

  const h1Text = ipcInfo.isNew
    ? `BNS Section ${bnsNum}: ${titleText} (New Provision)`
    : `BNS Section ${bnsNum}: ${titleText} (${ipcInfo.label})`;

  const metaDesc = buildMetaDescription(bnsNum, titleText, ipcInfo, chapterTitle);
  const canonicalUrl = `${baseUrl}section/${bnsNum}/`;
  const ogImageUrl = `${baseUrl}assets/logo/og-image.png`;
  const spaDeepLink = `../../#/section/${bnsNum}`;

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: baseUrl
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: `Chapter ${section.chapter}: ${chapterTitle}`,
        item: `${baseUrl}#/chapters/${section.chapter}`
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: `BNS Section ${bnsNum}`,
        item: canonicalUrl
      }
    ]
  };

  const punishmentSummary =
    (section.punishment && section.punishment.text) ||
    section.punishment_new ||
    null;

  const classificationRows = formatClassificationRows(section.classification);

  const unverifiedBanner = section.verified === false
    ? `<p class="notice-unverified" role="note"><span data-i18n="legal_extract">Gazette extract · check the full provision</span> · <a href="https://egazette.gov.in/WriteReadData/2023/250883.pdf#page=${section.audit.gazette_page}">BNS §${bnsNum} · ${section.audit.gazette_page}</a> · ${section.audit.comparison_pages.map(page => `<a href="https://bprd.mha.gov.in/uploads/pdf/COMPARISON%20SUMMARY%20BNS%20to%20IPC%20.pdf#page=${page}">BPR&amp;D · ${page}</a>`).join(' ')}</p>`
    : '';

  const punishmentBlock = punishmentSummary
    ? `<section class="card" aria-labelledby="punishment-heading">
        <h2 id="punishment-heading">Punishment</h2>
        <p translate="no" lang="en">${escapeHtml(punishmentSummary)}</p>
      </section>`
    : '';

  const classificationBlock = classificationRows.length > 0
    ? `<section class="card" aria-labelledby="classification-heading">
        <h2 id="classification-heading">BNSS Classification</h2>
        <dl class="meta-grid">
          ${classificationRows.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('\n          ')}
        </dl>
      </section>`
    : '';

  const explanationBlock = section.explanation
    ? `<section class="card" aria-labelledby="notes-heading">
        <h2 id="notes-heading">Key Changes &amp; Notes</h2>
        <p translate="no" lang="en">${escapeHtml(section.explanation)}</p>
      </section>`
    : '';

  const prevLink = prevId
    ? `<a class="nav-link" href="../${prevId}/">&larr; <span>Previous</span>: BNS § ${prevId}</a>`
    : `<span class="nav-link disabled" aria-disabled="true">&larr; Start of BNS</span>`;

  const nextLink = nextId
    ? `<a class="nav-link" href="../${nextId}/"><span>Next</span>: BNS § ${nextId} &rarr;</a>`
    : `<span class="nav-link disabled" aria-disabled="true">End of BNS &rarr;</span>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeHtml(metaDesc)}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />

  <meta name="theme-color" media="(prefers-color-scheme: light)" content="#F6F0E2" />
  <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#1B2A4A" />

  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="BNS Mapper" />
  <meta property="og:title" content="${escapeHtml(pageTitle)}" />
  <meta property="og:description" content="${escapeHtml(metaDesc)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta property="og:image" content="${escapeHtml(ogImageUrl)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />

  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(pageTitle)}" />
  <meta name="twitter:description" content="${escapeHtml(metaDesc)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />

  <link rel="icon" href="../../assets/logo/favicon.svg" type="image/svg+xml" />
  <link rel="icon" href="../../assets/logo/favicon-32.png" sizes="32x32" type="image/png" />
  <link rel="stylesheet" href="../../css/tokens.css" />
  <link rel="stylesheet" href="../../css/legal.css" />

  <script type="application/ld+json">
${escapeJsonLd(breadcrumbJsonLd)}
  </script>

  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      overflow-x: clip;
      max-width: 100%;
    }
    body {
      background-color: var(--bg-primary, #F6F0E2);
      color: var(--text-primary, #1B2A4A);
      font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
      line-height: 1.6;
      min-height: 100vh;
    }
    @media (prefers-color-scheme: dark) {
      body {
        background-color: #0F182B;
        color: #F6F0E2;
        --bg-surface: #16223B;
        --bg-subtle: #1D2C4D;
        --border-color: #2B3D63;
        --text-secondary: #D4DFEF;
        --text-muted: #98A9C7;
        --accent: #E8A33D;
        --accent-hover: #F2B85E;
      }
    }
    .page-wrap {
      max-width: 820px;
      margin: 0 auto;
      padding: 20px 16px 48px;
    }
    .ui-lang-select { padding: 6px; font: inherit; max-width: 100%; }
    .topbar {
      flex-wrap: wrap;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 16px;
      border-bottom: 1px solid var(--border-color, #D6CAB2);
      margin-bottom: 20px;
    }
    .brand-link {
      font-family: var(--font-serif, Georgia, serif);
      font-weight: 700;
      font-size: 1.1rem;
      color: inherit;
      text-decoration: none;
    }
    .breadcrumb {
      font-size: 0.875rem;
      color: var(--text-muted, #5B6B8A);
      margin-bottom: 14px;
    }
    .breadcrumb a {
      color: var(--accent, #8A5200);
      text-decoration: none;
    }
    .breadcrumb a:hover { text-decoration: underline; }
    .badges {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 12px;
    }
    .badge {
      display: inline-block;
      font-size: 0.8125rem;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: 9999px;
      background: var(--bg-subtle, #EDE5D4);
      border: 1px solid var(--border-color, #D6CAB2);
    }
    .badge-ipc {
      background: #FDF3DF;
      color: #6E4100;
      border-color: #E8A33D;
    }
    @media (prefers-color-scheme: dark) {
      .badge-ipc {
        background: rgba(232, 163, 61, 0.16);
        color: #F2B85E;
      }
    }
    h1 {
      font-family: var(--font-serif, Georgia, serif);
      font-size: clamp(1.5rem, 3.5vw, 2.05rem);
      line-height: 1.25;
      margin: 0 0 16px;
    }
    .cta-row {
      margin: 18px 0 24px;
    }
    .cta-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      padding: 10px 20px;
      border-radius: 8px;
      background-color: #1B2A4A;
      color: #F6F0E2;
      font-weight: 600;
      text-decoration: none;
      border: 2px solid #E8A33D;
      transition: transform 0.15s ease, opacity 0.15s ease;
    }
    .cta-btn:hover { opacity: 0.92; transform: translateY(-1px); }
    @media (prefers-color-scheme: dark) {
      .cta-btn {
        background-color: #E8A33D;
        color: #1B2A4A;
        border-color: #E8A33D;
      }
    }
    .notice-unverified {
      font-size: 0.875rem;
      padding: 10px 14px;
      border-radius: 8px;
      background: var(--bg-subtle, #EDE5D4);
      border-left: 4px solid var(--accent, #8A5200);
      color: var(--text-secondary, #324368);
      margin: 0 0 20px;
    }
    .card {
      background: var(--bg-surface, #FFFDF8);
      border: 1px solid var(--border-color, #D6CAB2);
      border-radius: 10px;
      padding: 18px 20px;
      margin-bottom: 16px;
    }
    .card h2 {
      font-family: var(--font-serif, Georgia, serif);
      font-size: 1.15rem;
      margin: 0 0 10px;
    }
    .card p { margin: 0; }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
      gap: 12px;
      margin: 0;
    }
    .meta-grid dt {
      font-size: 0.78rem;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-muted, #5B6B8A);
    }
    .meta-grid dd {
      margin: 2px 0 0;
      font-weight: 600;
    }
    .pager {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-top: 28px;
      padding-top: 18px;
      border-top: 1px solid var(--border-color, #D6CAB2);
    }
    .nav-link {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
      padding: 8px 14px;
      border-radius: 8px;
      border: 1px solid var(--border-color, #D6CAB2);
      background: var(--bg-surface, #FFFDF8);
      color: var(--accent, #8A5200);
      font-weight: 600;
      text-decoration: none;
    }
    .nav-link:hover { text-decoration: underline; }
    .nav-link.disabled {
      color: var(--text-muted, #5B6B8A);
      opacity: 0.65;
    }
  </style>
</head>
<body>
  <div class="page-wrap">
    <header class="topbar">
      <a class="brand-link" href="../../">BNS Mapper</a>
      <a class="nav-link" href="../../">All 358 Sections</a>
      ${languageSelect}
    </header>

    <nav class="breadcrumb" aria-label="Breadcrumb">
      <a href="../../">Home</a> &rsaquo;
      <a href="../../#/chapters/${escapeHtml(section.chapter)}">Chapter ${escapeHtml(section.chapter)}: ${escapeHtml(chapterTitle)}</a> &rsaquo;
      <span aria-current="page">BNS Section ${escapeHtml(bnsNum)}</span>
    </nav>

    <div class="law-note">
      <strong data-i18n="legal_brief">Study only. Check the Gazette before relying on a summary.</strong>
      <p data-i18n="legal_independent">Independent project with no government affiliation.</p>
      <p data-review-overdue hidden data-i18n="legal_stale">Review overdue</p>
      <div class="law-links">
        <a href="../../#/disclaimer" data-i18n="legal_title">Legal disclaimer</a>
        <a href="../../#/privacy" data-i18n="legal_privacy">Privacy</a>
        <a href="../../#/terms" data-i18n="legal_terms">Terms</a>
        <a href="../../#/corrections" data-i18n="legal_report">Corrections</a>
        <button type="button" data-show-notice data-i18n="legal_again">Show notice again</button>
      </div>
    </div>
    <main>
      <div class="badges">
        <span class="badge badge-ipc">${escapeHtml(ipcInfo.label)}</span>
        <span class="badge">${escapeHtml(formatChangeBadge(section.change))}</span>
        <span class="badge">Chapter ${escapeHtml(section.chapter)}</span>
      </div>

      <h1>${escapeHtml(h1Text)}</h1>

      <div class="cta-row">
        <a class="cta-btn" href="${escapeHtml(spaDeepLink)}">Open in Interactive BNS Mapper &rarr;</a>
      </div>

      ${unverifiedBanner}
      <div class="law-note">
        <strong data-i18n="legal_pending">Current legal status unverified</strong>
        ${bnsNum === 106 ? '<p data-i18n="legal_exception">BNS §106(2) was excluded from commencement on 1 July 2024. Subsequent status unverified. Penalties cover §106(1) only.</p>' : ''}
        <p data-i18n="legal_saving">Prior law may still apply under BNS §358.</p>
        <a href="../../#/sources" data-i18n="legal_history">Commencement and amendments</a>
      </div>

      <section class="card" aria-labelledby="statutory-heading">
        <h2 id="statutory-heading"><span data-i18n="legal_summary">Study summary</span> (BNS § ${escapeHtml(bnsNum)})</h2>
        <p translate="no" lang="en">${escapeHtml(section.new_text || section.old_text || 'Consult the official text.')}</p>
      </section>

      ${punishmentBlock}
      ${classificationBlock}
      ${explanationBlock}
    </main>

    <footer class="pager" aria-label="Section navigation">
      ${prevLink}
      <a class="nav-link" href="../../">Home</a>
      ${nextLink}
    </footer>
  </div>
  <script type="module">
    import { i18n } from '../../js/i18n.js';
    import { initNotice } from '../../js/legal.js';
    await i18n.init();
    initNotice('../../');
    document.getElementById('ui-lang-select').onchange = event => i18n.setLang(event.target.value);
  </script>
</body>
</html>
`;
}

function buildSitemapXml(baseUrl, sectionNumbers, todayIso) {
  const urls = [
    `  <url>
    <loc>${escapeHtml(baseUrl)}</loc>
    <lastmod>${todayIso}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>`
  ];

  for (const num of sectionNumbers) {
    urls.push(`  <url>
    <loc>${escapeHtml(`${baseUrl}section/${num}/`)}</loc>
    <lastmod>${todayIso}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.8</priority>
  </url>`);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`;
}

function main() {
  const baseUrl = readBaseUrl();
  const chaptersPath = path.join(ROOT_DIR, 'data', 'chapters.json');
  const chapters = JSON.parse(fs.readFileSync(chaptersPath, 'utf8'));

  const chapterTitleMap = new Map();
  const allSections = [];

  for (const ch of chapters) {
    chapterTitleMap.set(ch.chapter, ch.title);
    const chFilePath = path.join(ROOT_DIR, 'data', 'chapters', ch.file);
    const entries = JSON.parse(fs.readFileSync(chFilePath, 'utf8'));
    for (const entry of entries) {
      allSections.push(entry);
    }
  }

  allSections.sort((a, b) => {
    const aNum = Number(a.bns?.[0] || String(a.id).replace(/^bns-/, ''));
    const bNum = Number(b.bns?.[0] || String(b.id).replace(/^bns-/, ''));
    return aNum - bNum;
  });

  const register = allSections.map(s => ({
    id: s.id,
    source: s.source,
    audit: s.audit,
    verified: s.verified === true,
    verified_at: s.verified_at || null,
    verification_url: s.verification_url || null
  }));
  fs.writeFileSync(path.join(ROOT_DIR, 'data', 'review-register.json'), JSON.stringify(register, null, 2) + '\n');

  const sectionDirRoot = path.join(ROOT_DIR, 'section');
  fs.mkdirSync(sectionDirRoot, { recursive: true });

  const sectionNumbers = [];
  for (let i = 0; i < allSections.length; i++) {
    const sec = allSections[i];
    const bnsNum = Number(sec.bns?.[0] || String(sec.id).replace(/^bns-/, ''));
    const prevId = i > 0 ? Number(allSections[i - 1].bns?.[0] || String(allSections[i - 1].id).replace(/^bns-/, '')) : null;
    const nextId = i < allSections.length - 1 ? Number(allSections[i + 1].bns?.[0] || String(allSections[i + 1].id).replace(/^bns-/, '')) : null;

    const chapterTitle = chapterTitleMap.get(sec.chapter) || `Chapter ${sec.chapter}`;
    const html = renderSectionPage({ section: sec, chapterTitle, baseUrl, prevId, nextId });

    const outDir = path.join(sectionDirRoot, String(bnsNum));
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
    sectionNumbers.push(bnsNum);
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const sitemapXml = buildSitemapXml(baseUrl, sectionNumbers, todayIso);
  fs.writeFileSync(path.join(ROOT_DIR, 'sitemap.xml'), sitemapXml, 'utf8');

  console.log(`Generated ${sectionNumbers.length} static section pages in section/<id>/index.html`);
  console.log(`Generated sitemap.xml with ${sectionNumbers.length + 1} URLs (BASE_URL: ${baseUrl})`);
}

main();
