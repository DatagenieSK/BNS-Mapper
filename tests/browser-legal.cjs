// Optional smoke test. Supply playwright-core and Chrome on the test machine.
// node tests/browser-legal.cjs [https://datageniesk.github.io/BNS-Mapper/]
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const http = require('node:http');

const server = http.createServer((req, res) => {
  let file = new URL(req.url, 'http://localhost').pathname.slice(1);
  if (file.endsWith('/') || !file) file += 'index.html';
  if (!/^(index.html|sw.js|manifest.json|(js|section|css|data|assets)\/[\w./-]+)$/.test(file)
      || file.includes('..') || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return res.writeHead(404).end();
  }
  const type = { html:'text/html', js:'text/javascript', mjs:'text/javascript', css:'text/css',
    json:'application/json', svg:'image/svg+xml', png:'image/png' }[file.split('.').pop()];
  res.setHeader('Content-Type', type + '; charset=utf-8');
  res.end(fs.readFileSync(file));
});

async function test() {
  if (!process.argv[2]) await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = process.argv[2] || 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    if (process.env.BNS_PRINT_DIR) return await checkPrint(browser, url, process.env.BNS_PRINT_DIR);
    const page = await browser.newPage({ reducedMotion:'reduce', viewport:{ width:360, height:800 } });
    const errors = [];
    page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
    page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
    page.setDefaultTimeout(15000);
    const go = async path => { await page.goto(url + '#/' + path); };
    await page.goto(url);
    await page.waitForSelector('#law-dialog[open]');
    if (process.env.BNS_TEST_IMAGE) await page.screenshot({path:process.env.BNS_TEST_IMAGE});
    const locales = ['hi','bn','mr','ta','te','gu','en'];
    const messages = l => require('../data/i18n/' + l + '.json');
    for (const l of locales) {
      await page.selectOption('#notice-lang',l);
      assert.equal(await page.textContent('#law-heading'), messages(l).legal_welcome);
      assert(await page.locator('#law-dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
    }
    await page.click('#notice-continue');
    await page.reload();
    await page.waitForSelector('#search-input');
    assert.equal(await page.locator('#law-dialog[open]').count(),0);
    console.log('First visit, seven popup languages and acknowledgement passed');
    for (const width of [390,1280,768,320,360]) {
      await page.setViewportSize({width,height:810});
      for (const l of locales) {
        await page.selectOption('#ui-lang-select',l);
        await page.waitForFunction(expected => document.querySelector('.study-panel h2')?.textContent === expected, messages(l).study_space);
        assert.equal(await page.locator('.bottom-nav-item:visible').count(),width < 900 ? 5 : 0);
        assert.equal(await page.locator('.header-nav .nav-link:visible').count(),width < 900 ? 0 : 5);
        assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),l + width);
        if (process.env.BNS_LAYOUT_IMAGES && ['en','ta'].includes(l))
          await page.screenshot({path:process.env.BNS_LAYOUT_IMAGES + width + l + '.png'});
        await page.click('.tools-menu summary');
        assert(await page.isVisible('.tools-panel a[href="#/punishments"]'));
        await page.keyboard.press('Escape');
        assert(!await page.isVisible('.tools-panel'));
      }
      console.log('Dashboard, tools and navigation passed at',width);
    }
    for (const arrow of ['←','→']) {
      await page.click('.tools-menu summary');
      await page.click('.tools-panel .direction-btn:not(.active)');
      assert((await page.textContent('.statute-tab-btn.active')).includes(arrow));
    }
    await page.selectOption('#compact-change','modified');
    await page.waitForSelector('.study-grid',{state:'hidden'});
    await page.selectOption('#compact-change','all');
    const input = page.locator('#search-input');
    const matches = async (q,expected) => {
      await input.fill(q);
      await input.press('Enter');
      const found = await page.locator('.results-section [data-section-id]').evaluateAll(nodes=>nodes.map(el=>el.dataset.sectionId));
      assert.deepEqual(found,expected,q);
    };
    for (const q of ['IPC 302','Section 302','BNS 103','103(1)','௩௦௨']) await matches(q,['bns-103']);
    await matches('BNS 103(2)',['bns-103']);
    assert((await page.textContent('#lookup-summary details p')).startsWith('(2)'));
    await matches('BNS 103(99)',[]);
    await matches('302, 420',['bns-103','bns-318']);
    await matches('BNS 100-102',['bns-100','bns-101','bns-102']);
    await matches('999',[]);
    await matches('BNSS 35',['crpc-41']);
    await matches('IEA 3',['iea-3']);
    for (const [l,q] of Object.entries({hi:'धोखाधड़ी',bn:'প্রতারণা',ta:'மோசடி',te:'మోసం',mr:'फसवणूक',gu:'છેતરપિંડી',en:'fraud'})) {
      await page.selectOption('#ui-lang-select',l);
      await input.fill(q);
      await input.press('Enter');
      assert.equal(await page.locator('.results-section [data-section-id]').first().getAttribute('data-section-id'),'bns-318');
      assert.equal(await page.textContent('.lookup-options small'),messages(l).find_help);
    }
    await input.fill('302');
    await page.click('#search-clear-btn');
    await page.waitForTimeout(250);
    assert.equal(await input.inputValue(),'');
    assert(!page.url().includes('q='));
    await input.blur();
    await input.focus();
    await page.click('#forget-searches');
    assert.equal(await page.evaluate(()=>sessionStorage.bns_mapper_search_history),'[]');
    await page.check('#lookup-all');
    await input.fill('arrest');
    await input.press('Enter');
    await page.waitForSelector('[data-section-id="crpc-41"]');
    await page.uncheck('#lookup-all');
    await input.fill('murdr');
    await page.waitForSelector('#lookup-list [role=option]');
    assert((await page.textContent('#lookup-list')).toLowerCase().includes('murder'));
    await input.press('ArrowDown');
    assert.equal(await input.getAttribute('aria-activedescendant'),'lookup-opt-0');
    await input.press('Escape');
    await input.fill('BNS 103');
    await page.waitForSelector('#lookup-summary p');
    console.log('Live lookup, suggestions, history, clear and citation checks passed');
    await page.waitForSelector('[data-section-id="bns-103"] .law-chip.severe');
    await page.waitForSelector('.study-grid',{state:'hidden'});
    await go('section/bns-103');
    await page.waitForSelector('#study-note');
    await go('');
    await page.waitForSelector('.resume-link[href="#/section/bns-103"]');
    await page.click('#theme-toggle-btn');
    await page.click('#theme-toggle-btn');
    const paths = {disclaimer:'title',privacy:'privacy',terms:'terms',corrections:'report',sources:'sources'};
    for (const l of locales) {
      await page.selectOption('#ui-lang-select',l);
      for (const [path, key] of Object.entries(paths)) {
        await go(path);
        await page.waitForSelector('.law-page h1[data-i18n=legal_' + key + ']');
        assert.equal(await page.textContent('.law-page h1'),messages(l)['legal_' + key]);
        assert(await page.evaluate(()=> document.documentElement.scrollWidth <= innerWidth),l+path);
      }
      await go('section/bns-106');
      await page.waitForSelector('#study-note');
      assert.equal(await page.textContent('#note-warning [data-i18n]'),messages(l).legal_unsafe);
      assert.equal(await page.textContent('#app [data-i18n=legal_exception]'),messages(l).legal_exception);
      console.log(l,'policies, confidential data warning and 106 notice passed');
    }
    await page.fill('#study-note','Disposable test note');
    await page.click('#save-note');
    await page.click('#detail-bookmark-btn');
    await page.emulateMedia({media:'print'});
    assert(await page.isVisible('#law-print'));
    assert(!await page.isVisible('#study-note'));
    await page.emulateMedia({media:'screen'});
    await go('punishments');
    await page.waitForSelector('#pe-export-csv-btn');
    const download = page.waitForEvent('download');
    await page.click('#pe-export-csv-btn');
    const csv = fs.readFileSync(await (await download).path(),'utf8');
    assert(csv.includes(messages('en').legal_exception));
    await page.evaluate(()=>localStorage.setItem('unrelated_app','preserve'));
    await go('privacy');
    await page.waitForSelector('#erase-study');
    page.once('dialog',d=>d.dismiss());
    await page.click('#erase-study');
    assert.equal(await page.evaluate(()=>localStorage['bns_mapper_note_bns-106']),'Disposable test note');
    page.on('dialog',d=>d.accept());
    await Promise.all([page.waitForEvent('load'),page.click('#erase-study')]);
    await page.waitForSelector('#erase-study');
    assert(await page.evaluate(()=>!localStorage.bns_mapper_bookmarks && !localStorage['bns_mapper_note_bns-106']
      && !localStorage.bns_mapper_notice && localStorage.unrelated_app==='preserve'));
    console.log('Print, CSV, deletion cancellation and scoped deletion passed');
    await page.goto(url+'section/106/');
    await page.waitForSelector('#law-dialog[open]');
    await page.selectOption('#notice-lang','hi');
    await page.click('#notice-continue');
    assert.equal(await page.textContent('main [data-i18n=legal_exception]'), messages('hi').legal_exception);
    await page.click('[data-show-notice]');
    await page.click('#law-dialog a[href$="/disclaimer"]');
    await page.waitForSelector('.law-page');
    await page.waitForFunction(()=>navigator.serviceWorker.controller);
    console.log('Active caches',await page.evaluate(()=>caches.keys()));
    await page.context().setOffline(true);
    await page.reload();
    await page.waitForSelector('.law-page');
    await go('section/bns-106');
    await page.waitForSelector('#study-note');
    assert.deepEqual(errors,[]);
    console.log('Standalone page, reopening, deep link and offline policy passed',url);
  } finally { await browser.close(); }
}
test().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());

async function checkPrint(browser, url, dir) {
  const path = require('node:path');
  fs.mkdirSync(dir,{recursive:true});
  const expected = require('../data/chapters.json').flatMap(ch =>
    require('../data/chapters/' + ch.file).map(s=>[s.id,s.title]));
  assert.equal(expected.length,358);
  const page = await browser.newPage({viewport:{width:1280,height:900}});
  page.on('pageerror',e=>console.error(e.message));
  await page.goto(url+'#/?q=BNS%201-358&size=358');
  await page.click('#notice-continue');
  for (const lang of (process.env.BNS_PRINT_LANGS || 'en hi bn ta te mr gu').split(' ')) {
    await page.emulateMedia({media:'screen'});
    await page.selectOption('#ui-lang-select',lang);
    await page.waitForFunction(warning=>document.querySelector('#law-print [data-i18n=legal_brief]')?.textContent===warning,
      require('../data/i18n/'+lang+'.json').legal_brief);
    await page.waitForSelector('[data-section-id="bns-358"]');
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(1000);
    for (const media of ['screen','print']) {
      await page.emulateMedia({media});
      const rows = await page.locator('.results-section .section-card').evaluateAll(async (cards,media) => {
        const output = [];
        for (const card of cards) {
          if (media==='screen' && (card.getBoundingClientRect().top>innerHeight-100 || card.getBoundingClientRect().bottom<0)) {
            card.scrollIntoView({block:'center',behavior:'instant'});
            await new Promise(requestAnimationFrame);
          }
          const title = card.querySelector('.card-title');
          for (const node of [card,title,card.querySelector('.card-explanation'),card.querySelector('.mapping-numbers')]) {
            const rect = node.getBoundingClientRect();
            if (!node.checkVisibility({opacityProperty:true,visibilityProperty:true}) ||
                rect.width<1 || rect.height<1 || !node.textContent.trim()) throw Error(card.dataset.sectionId+' hidden '+node.className);
          }
          output.push([card.dataset.sectionId,title.textContent.trim()]);
        }
        window.scrollTo({top:0,behavior:'instant'});
        return output;
      },media);
      assert.equal(rows.length,expected.length);
      rows.forEach((r,i)=>assert.deepEqual(r,expected[i]));
      console.log(lang,media,rows.length);
    }
    await page.pdf({path:path.join(dir,'BNS-358-'+lang+'.pdf'),format:'A4',margin:{
      top:'15mm',bottom:'15mm',left:'14mm',right:'14mm'
    }});
  }
}
