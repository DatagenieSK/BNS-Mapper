import { initNotice, registerPolicies } from './legal.js';
/**
 * Application Bootstrap for BNS Mapper (Frontend Elevation)
 * Real chapter fetch progress tracking, command palette, shortcuts,
 * view transitions, offline caching notifications, and accessibility enhancements.
 */

import { storage, DIRECTIONS, STATUTES } from './storage.js';
import { searchEngine } from './search.js';
import { quizEngine } from './quiz.js';
import { Router } from './router.js';
import { ui } from './ui.js';
import { relationsManager } from './relations.js';
import { punishmentsExplorer } from './punishments.js';
import { casesManager } from './cases.js';
import { glossaryManager } from './glossary.js';
import { i18n } from './i18n.js';

let appRouter = null;

const menu = document.querySelector('.tools-menu');
const direction = document.querySelector('.direction-toggle');
const compact = matchMedia('(max-width: 899px)');
function layoutTools() {
  menu.open = false;
  if (compact.matches) menu.querySelector('nav').prepend(direction);
  else document.querySelector('.statute-tabs').after(direction);
}
layoutTools();
compact.addEventListener('change', layoutTools);
document.addEventListener('click', e => {
  if (!menu.contains(e.target) || e.target.closest('a, .direction-btn')) menu.open = false;
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && menu.open) {
    menu.open = false;
    menu.querySelector('summary').focus();
  }
});
menu.addEventListener('focusout', e => {
  if (e.relatedTarget && !menu.contains(e.relatedTarget)) menu.open = false;
});

async function bootstrap() {
  storage.initTheme();
  await i18n.init();

  const container = document.getElementById('app');
  ui.init(container);

  const isFirstVisit = storage.isSplashNeeded();
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isFastExit = !isFirstVisit || isOffline || prefersReducedMotion || storage.isLowTierDevice();

  if (isFastExit) {
    ui.updateSplashProgress(100, 'Ready');
    ui.dismissSplash(true);
  } else {
    ui.updateSplashProgress(15, 'Indexing statutory chapters...');
  }

  // Register Service Worker for PWA Offline Support
  if ('serviceWorker' in navigator) {
    // Locale loading can finish after window.load.
    navigator.serviceWorker.register('./sw.js').catch(err => {
      console.warn('Service Worker registration skipped:', err);
    });

    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'OFFLINE_READY') {
        document.getElementById('cache-status').hidden = false;
      }
    });
  }

  // Fetch critical datasets first (chapters + omitted + BNSS/BSA); defer secondary datasets to idle/route
  let ipcSections = [];
  let chaptersIndex = [];
  let bnssSections = [], bsaSections = [];

  try {
    const [chaptersRes, bnssRes, bsaRes, omittedRes, glossary] = await Promise.all([
      fetch('./data/chapters.json'),
      fetch('./data/bnss_sections.json').catch(() => ({ ok: false })),
      fetch('./data/bsa_sections.json').catch(() => ({ ok: false })),
      fetch('./data/omitted_ipc.json').catch(() => ({ ok: false })),
      fetch('./data/glossary.json').then(r => r.ok ? r.json() : []).catch(() => [])
    ]);

    glossaryManager.init(glossary);
    searchEngine.setGlossary(glossary);

    if (chaptersRes.ok) {
      chaptersIndex = await chaptersRes.json();
      ui.setChaptersIndex(chaptersIndex);

      let loadedCount = 0;
      const totalChapters = chaptersIndex.length;

      // Fetch each chapter file listed in chapters.json in parallel while updating progress
      const chapterFetches = chaptersIndex.map(ch =>
        fetch(`./data/chapters/${ch.file}`)
          .then(r => r.ok ? r.json() : [])
          .then(data => {
            loadedCount++;
            if (!isFastExit) {
              const pct = 20 + Math.round((loadedCount / totalChapters) * 65);
              ui.updateSplashProgress(pct, `${i18n.text('Loading chapters')} ${loadedCount}/${totalChapters}`);
            }
            return data;
          })
          .catch(() => [])
      );

      const chapterResults = await Promise.all(chapterFetches);
      ipcSections = chapterResults.flat();
    }

    if (ipcSections.length !== 358) throw new Error('Incomplete BNS chapter data');

    if (omittedRes.ok) {
      const omittedRaw = await omittedRes.json();
      const omittedFormatted = omittedRaw.map(om => ({
        id: `omitted-ipc-${om.ipc.toLowerCase()}`,
        ipc: [om.ipc],
        bns: ['No direct BNS equivalent'],
        title: om.title,
        chapter: 'Omitted',
        change: 'omitted',
        old_text: `IPC Section ${om.ipc}: ${om.title}`,
        new_text: 'No direct BNS equivalent in the Bharatiya Nyaya Sanhita, 2023.',
        punishment_old: 'Previously punishable under Indian Penal Code',
        punishment_new: om.status,
        explanation: om.reason,
        tags: om.tags || ['omitted'],
        verified: false,
        source: 'Project comparison · source review pending',
        isOmittedIpc: true
      }));
      ipcSections = [...ipcSections, ...omittedFormatted];
    }

    if (bnssRes.ok) bnssSections = await bnssRes.json();
    if (bsaRes.ok) bsaSections = await bsaRes.json();
  } catch (err) {
    console.error('Failed to load law data:', err);
    container.innerHTML = `
      <div class="empty-state" style="margin-top: 50px;">
        <h2>Error Loading Law Data</h2>
        <p>Could not load legal datasets. If running locally, please serve through an HTTP server (e.g. <code>npx serve</code>).</p>
      </div>
    `;
    ui.dismissSplash();
    return;
  }

  if (!isFastExit) {
    ui.updateSplashProgress(92, 'Building instant Fuse search index...');
  }

  // Initialize Search & Core Engines immediately
  const currentDirection = storage.getDirection();
  const currentStatute = storage.getActiveStatute();
  searchEngine.init(ipcSections, bnssSections, bsaSections, currentDirection, currentStatute);
  quizEngine.init(searchEngine.getAllSectionsCombined(), [], []);
  punishmentsExplorer.setChaptersIndex(chaptersIndex);

  let secondaryLoadedPromise = null;
  const ensureSecondaryLoaded = () => {
    if (secondaryLoadedPromise) return secondaryLoadedPromise;
    secondaryLoadedPromise = Promise.all([
      fetch('./data/quiz_scenarios.json').then(r => (r.ok ? r.json() : [])).catch(() => []),
      fetch('./data/relations.json').then(r => (r.ok ? r.json() : [])).catch(() => []),
      fetch('./data/suggested_relations.json').then(r => (r.ok ? r.json() : [])).catch(() => []),
      fetch('./data/cases.json').then(r => (r.ok ? r.json() : [])).catch(() => [])
    ]).then(([quizScenarios, confirmedRelations, suggestedRelations, casesData]) => {
      casesManager.init(casesData);
      quizEngine.init(searchEngine.getAllSectionsCombined(), quizScenarios, casesData);
      relationsManager.init(confirmedRelations, suggestedRelations, searchEngine.getAllSectionsCombined());
    });
    return secondaryLoadedPromise;
  };

  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(() => ensureSecondaryLoaded(), { timeout: 1200 });
  } else {
    setTimeout(() => ensureSecondaryLoaded(), 120);
  }

  // Setup Router with deep-linking, query synchronization & View Transitions
  appRouter = new Router();
  ui.setRouter(appRouter);
  punishmentsExplorer.setRouter(appRouter);
  casesManager.setRouter(appRouter);
  glossaryManager.setRouter(appRouter);

  appRouter
    .addRoute('#/', (params, query) => {
      ui.renderSearchView({
        query: query.q || '',
        filterChange: query.filter || 'all',
        page: query.page,
        size: query.size,
        style: query.style
      });
    })
    .addRoute('#/search', (params, query) => {
      ui.renderSearchView({
        query: query.q || '',
        filterChange: query.filter || 'all',
        page: query.page,
        size: query.size,
        style: query.style
      });
    })
    .addRoute('#/sections', (params, query) => {
      ui.renderSearchView({
        query: query.q || '',
        filterChange: query.filter || 'all',
        page: query.page,
        size: query.size,
        style: query.style
      });
    })
    .addRoute('#/section/:id', async (params) => {
      await ensureSecondaryLoaded();
      ui.renderSectionDetail(params.id);
    })
    .addRoute('#/chapters', (params, query) => {
      ui.renderChaptersView(query);
    })
    .addRoute('#/chapters/:chapter', (params, query) => {
      ui.renderChapterDetailView(params.chapter, query);
    })
    .addRoute('#/punishments', (params, query) => {
      ui.renderPunishmentsView(query);
    })
    .addRoute('#/cases', async (params, query) => {
      await ensureSecondaryLoaded();
      ui.renderCasesView(query);
    })
    .addRoute('#/glossary', async (params, query) => {
      await ensureSecondaryLoaded();
      ui.renderGlossaryView(query);
    })
    .addRoute('#/bookmarks', (params, query) => {
      ui.renderBookmarksView(query);
    })
    .addRoute('#/quiz', async (params, query) => {
      await ensureSecondaryLoaded();
      ui.renderQuizView({
        mode: query.mode || 'mixed',
        chapter: query.chapter || 'all',
        difficulty: query.diff || 'medium',
        page: query.page,
        size: query.size
      });
    })
    .addRoute('#/flashcards', async () => {
      await ensureSecondaryLoaded();
      ui.renderFlashcardsView();
    })
    .addRoute('#/whats-new', (params, query) => {
      ui.renderWhatsNew(query);
    })
    .addRoute('#/compare', () => {
      ui.renderCompareView();
    })
    .addRoute('#/coverage', async (params, query) => {
      await ensureSecondaryLoaded();
      ui.renderCoverageView(query);
    })
    .addRoute('#/offline', () => {
      ui.renderOfflineView();
    })
    .setNotFoundHandler((path) => {
      ui.renderNotFoundView(path);
    });

  registerPolicies(appRouter, container);
  bindGlobalControls();
  ui.initCommandPalette();
  ui.initShortcutsModal();

  const langSelect = document.getElementById('ui-lang-select');
  if (langSelect) {
    langSelect.value = i18n.getLang();
    langSelect.addEventListener('change', () => {
      i18n.setLang(langSelect.value);
    });
  }

  window.addEventListener('language-changed', () => {
    // Keep edited notes, current questions and daily progress intact.
    if (document.getElementById('study-note') || document.querySelector('#daily-play p, #quiz-play-area .question-card')) return;
    appRouter.handleRouting();
  });

  appRouter.handleRouting();
  initNotice();

  if (!isFastExit) {
    ui.dismissSplash(false);
  }
}

function bindGlobalControls() {
  const themeToggle = document.getElementById('theme-toggle-btn');

  const toggleThemeAction = () => {
    const current = storage.getTheme();
    let next;
    if (current === 'light') next = 'dark';
    else if (current === 'dark') next = 'light';
    else {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      next = isDark ? 'light' : 'dark';
    }
    storage.setTheme(next);
    ui.showToast(`Switched to ${next} theme`, 'info');
    updateThemeIcon();
  };

  if (themeToggle) themeToggle.addEventListener('click', toggleThemeAction);

  function updateThemeIcon() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    document.querySelectorAll('.theme-icon-sun').forEach(el => {
      el.style.display = isDark ? 'inline-block' : 'none';
    });
    document.querySelectorAll('.theme-icon-moon').forEach(el => {
      el.style.display = isDark ? 'none' : 'inline-block';
    });
  }
  updateThemeIcon();

  // Sticky header scrolled state
  window.addEventListener('scroll', () => {
    const header = document.querySelector('.site-header');
    if (header) {
      header.classList.toggle('scrolled', window.scrollY > 10);
    }
  }, { passive: true });

  // Update bottom nav glider indicator on route changes
  window.addEventListener('route-changed', () => {
    ui.updateBottomNavGlider();
  });
  window.addEventListener('resize', () => {
    ui.updateBottomNavGlider();
  });
  setTimeout(() => ui.updateBottomNavGlider(), 100);

  // Statute Switcher Tabs
  const statuteBtns = document.querySelectorAll('.statute-tab-btn');
  const updateStatuteUI = (activeStatute) => {
    statuteBtns.forEach(b => {
      const s = b.getAttribute('data-statute');
      if (s === activeStatute) {
        b.classList.add('active');
        b.setAttribute('aria-selected', 'true');
        b.setAttribute('aria-pressed', 'true');
      } else {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
        b.setAttribute('aria-pressed', 'false');
      }
    });
  };

  updateStatuteUI(storage.getActiveStatute());

  statuteBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const s = btn.getAttribute('data-statute');
      storage.setActiveStatute(s);
      searchEngine.setStatute(s);
      updateStatuteUI(s);

      let label = 'IPC ↔ BNS';
      if (s === STATUTES.CRPC_BNSS) label = 'CrPC ↔ BNSS';
      else if (s === STATUTES.IEA_BSA) label = 'IEA ↔ BSA';
      ui.showToast(`Active Statute: ${label}`, 'info');

      const hash = window.location.hash || '#/';
      if (hash.split('?')[0] === '#/' || hash.startsWith('#/search')) {
        ui.renderSearchView({ query: ui.lastSearchQuery, filterChange: ui.activeFilterChange });
      } else if (hash.startsWith('#/chapters')) {
        ui.renderChaptersView();
      }
    });
  });

  // Direction Switcher
  const dirBtns = document.querySelectorAll('.direction-btn');
  const updateDirectionUI = (activeDir) => {
    statuteBtns.forEach(tab => {
      const arrow = activeDir === DIRECTIONS.IPC_TO_BNS ? '→' : '←';
      tab.textContent = tab.textContent.trim().replace(/[↔←→]/, arrow);
    });
    dirBtns.forEach(b => {
      const dir = b.getAttribute('data-direction');
      if (dir === activeDir) {
        b.classList.add('active');
        b.setAttribute('aria-pressed', 'true');
      } else {
        b.classList.remove('active');
        b.setAttribute('aria-pressed', 'false');
      }
    });
  };

  updateDirectionUI(storage.getDirection());

  dirBtns.forEach(b => {
    b.addEventListener('click', () => {
      const dir = b.getAttribute('data-direction');
      storage.setDirection(dir);
      searchEngine.setDirection(dir);
      updateDirectionUI(dir);
      ui.showToast(`Mapping direction: ${dir === DIRECTIONS.IPC_TO_BNS ? 'Old → New' : 'New → Old'}`, 'info');

      const hash = window.location.hash || '#/';
      if (hash.split('?')[0] === '#/' || hash.startsWith('#/search')) {
        ui.renderSearchView({ query: ui.lastSearchQuery, filterChange: ui.activeFilterChange });
      } else if (hash.startsWith('#/chapters')) {
        ui.renderChaptersView();
      } else if (hash.startsWith('#/bookmarks')) {
        ui.renderBookmarksView();
      }
    });
  });

  // Power-User Keyboard Shortcuts
  let gPressed = false;
  let gTimer = null;

  window.addEventListener('keydown', (e) => {
    if (document.querySelector('#law-dialog[open]')) return;
    const isInputActive = document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName);

    // Command Palette: ⌘K or Ctrl+K
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      ui.openCommandPalette();
      return;
    }

    // Quick Search Focus: /
    if (e.key === '/' && !isInputActive) {
      e.preventDefault();
      const searchInput = document.getElementById('search-input');
      if (searchInput) {
        searchInput.focus();
        searchInput.select();
      } else {
        window.location.hash = '#/';
        setTimeout(() => {
          const input = document.getElementById('search-input');
          if (input) input.focus();
        }, 120);
      }
      return;
    }

    // Help Shortcuts Modal: ?
    if (e.key === '?' && !isInputActive) {
      e.preventDefault();
      ui.openShortcutsModal();
      return;
    }

    // Theme Switch: t
    if (e.key.toLowerCase() === 't' && !isInputActive) {
      toggleThemeAction();
      return;
    }

    // Escape: close modal or clear search
    if (e.key === 'Escape') {
      ui.closeCommandPalette();
      ui.closeShortcutsModal();
      const searchInput = document.getElementById('search-input');
      if (searchInput && document.activeElement === searchInput) {
        if (searchInput.value) {
          searchInput.value = '';
          searchInput.dispatchEvent(new Event('input'));
        } else {
          searchInput.blur();
        }
      }
      return;
    }

    // Multi-key sequences: g + q, g + c, g + w, g + s
    if (!isInputActive) {
      if (e.key.toLowerCase() === 'g') {
        gPressed = true;
        clearTimeout(gTimer);
        gTimer = setTimeout(() => { gPressed = false; }, 900);
        return;
      }

      if (gPressed) {
        gPressed = false;
        clearTimeout(gTimer);
        const k = e.key.toLowerCase();
        if (k === 'q') { window.location.hash = '#/quiz'; return; }
        if (k === 'c') { window.location.hash = '#/chapters'; return; }
        if (k === 'w') { window.location.hash = '#/whats-new'; return; }
        if (k === 's') { window.location.hash = '#/'; return; }
      }
    }
  });
}

bootstrap();
