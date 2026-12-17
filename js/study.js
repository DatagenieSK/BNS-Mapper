import { review } from './review.js';
import { notice } from './legal.js';
import qrcode from './qrcode.mjs';
import { storage } from './storage.js';
import { safeStorageGet, safeStorageSet } from './utils.js';

const recentKey = 'bns_mapper_recent';
const dailyKey = 'bns_mapper_daily';

function read(key, fallback) {
  try { return JSON.parse(safeStorageGet(key)) ?? fallback; }
  catch { return fallback; }
}

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function codes(item) {
  if (item.id.startsWith('crpc-')) return ['CrPC', 'BNSS'];
  if (item.id.startsWith('iea-')) return ['IEA', 'BSA'];
  return ['IPC', 'BNS'];
}

export function recentSections(sections) {
  const ids = read(recentKey, []);
  if (!Array.isArray(ids)) return [];
  const byId = new Map(sections.map(s => [s.id, s]));
  return ids.map(id => byId.get(id)).filter(Boolean).slice(0, 3);
}

export function sectionTools(item) {
  const key = 'bns_mapper_note_' + item.id;
  const recent = read(recentKey, []);
  safeStorageSet(recentKey, JSON.stringify([item.id, ...(Array.isArray(recent) ? recent : [])
    .filter(id => id !== item.id)].slice(0, 20)));
  const root = document.getElementById('section-tools');
  root.innerHTML = `
    <div class="study-actions">
      <a href="${codes(item)[0] === 'IPC' ? review.portal : 'https://egazette.gov.in/'}" target="_blank" rel="noopener noreferrer">${codes(item)[0] === 'IPC' ? 'Official comparison tables' : 'Official Gazette Portal'} ↗</a>
      <span><span>Source link checked</span> <time>${review.checked}</time></span>
      <span id="review-date"></span>
    </div>
    <div class="study-actions">
      <button class="btn btn-outline" id="print-section">Print section</button>
      <button class="btn btn-outline" id="qr-toggle" aria-controls="qr-box" aria-expanded="false">Share QR code</button>
    </div>
    <div id="qr-box" hidden></div>
    <label for="study-note">Personal notes</label>
    <p class="law-note" id="note-warning">${notice('unsafe')} <a href="#/privacy">${notice('privacy')}</a></p>
    <textarea aria-describedby="note-warning" id="study-note" rows="3" maxlength="10000" dir="auto" translate="no"></textarea>
    <div class="study-actions">
      <button id="save-note" class="btn btn-primary">Save note</button>
      <span role="status">Your notes stay on this device.</span>
    </div>`;
  const date = root.querySelector('#review-date');
  date.textContent = 'No verification date';
  if (item.verified && /^\d{4}-\d{2}-\d{2}$/.test(item.verified_at)) {
    date.innerHTML = notice('reviewed') + ' ';
    date.append(item.verified_at);
  }
  const note = root.querySelector('textarea');
  note.value = safeStorageGet(key, '');
  root.querySelector('#save-note').onclick = () => {
    root.querySelector('[role=status]').textContent = safeStorageSet(key, note.value) ? 'Note saved' : 'Storage unavailable';
  };
  root.querySelector('#print-section').onclick = () => window.print();
  const toggle = root.querySelector('#qr-toggle');
  const box = root.querySelector('#qr-box');
  toggle.onclick = () => {
    box.hidden = !box.hidden;
    toggle.setAttribute('aria-expanded', String(!box.hidden));
    if (box.hidden || box.childElementCount) return;
    const qr = qrcode(0, 'M');
    qr.addData(new URL('#/section/' + encodeURIComponent(item.id), location.origin + location.pathname).href);
    qr.make();
    const svg = qr.createSvgTag(6, 24);
    box.innerHTML = svg + '<button class="btn btn-outline">Download QR code</button>';
    box.querySelector('button').onclick = () => download(item.id + '.svg', svg, 'image/svg+xml');
  };
}

export function mergeBookmarks(data, existing, sections) {
  const valid = new Set(sections.map(item => item.id));
  if (data?.format !== 'bns-bookmarks-v1' || !Array.isArray(data.ids) ||
      !data.ids.every(id => valid.has(id))) throw new Error('Invalid bookmark file');
  return [...new Set([...existing, ...data.ids])];
}

export function libraryTools(sections, refresh) {
  const root = document.getElementById('library-tools');
  root.innerHTML = `
    <div class="study-actions">
      <button id="export-saved" class="btn btn-outline">Download bookmarks</button>
      <button id="import-saved" class="btn btn-outline">Import bookmarks</button>
      <input hidden type="file" accept=".json,application/json">
      <small>Bookmarks only. Existing bookmarks are kept.</small>
    </div>
    <span role="status"></span>
    <details><summary>Recent sections</summary><ol></ol>
      <button id="clear-history" class="btn btn-outline">Clear history</button>
    </details>`;
  const list = root.querySelector('ol');
  const recent = read(recentKey, []);
  for (const id of Array.isArray(recent) ? recent : []) {
    const item = sections.find(s => s.id === id);
    if (!item) continue;
    const link = document.createElement('a');
    link.href = '#/section/' + encodeURIComponent(id);
    link.textContent = codes(item)[1] + ' ' + item.bns + ' · ' + item.title;
    list.appendChild(document.createElement('li')).append(link);
  }
  const clear = root.querySelector('#clear-history');
  clear.hidden = !list.childElementCount;
  if (clear.hidden) list.textContent = 'No recent sections';
  clear.onclick = () => {
    if (!safeStorageSet(recentKey, '[]')) return report('Storage unavailable');
    list.textContent = 'No recent sections';
    clear.hidden = true;
  };
  const report = message => {
    const status = document.querySelector('#library-tools [role=status]');
    if (status) status.textContent = message;
  };
  root.querySelector('#export-saved').onclick = () => download('bns-bookmarks.json',
    JSON.stringify({ format: 'bns-bookmarks-v1', ids: storage.getBookmarks() }), 'application/json');
  const input = root.querySelector('input');
  root.querySelector('#import-saved').onclick = () => input.click();
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    input.value = '';
    let ids;
    try {
      if (file.size > 100000) throw new Error();
      const data = JSON.parse(await file.text());
      ids = mergeBookmarks(data, storage.getBookmarks(), sections);
    } catch { return report('Invalid bookmark file'); }
    if (!root.isConnected) return;
    if (!storage.replaceBookmarks(ids)) return report('Storage unavailable');
    refresh();
    report('Bookmarks merged');
  };
}

// Number local calendar days independently of DST and the UTC time of day.
export function dayNumber(date = new Date()) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

export function dailyQuestions(sections, day) {
  const pool = sections.filter(s => /^bns-\d+$/.test(s.id));
  let seed = day;
  function pick(n) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n; }
  const draw = items => items.splice(pick(items.length), 1)[0];
  if (pool.length < 6) return [];
  return Array.from({ length: 3 }, () => {
    const answer = draw(pool);
    const others = pool.slice();
    const options = [draw(others), draw(others), draw(others)];
    options.splice(pick(4), 0, answer);
    return { answer, options };
  });
}

export function dailyQuiz(sections) {
  const root = document.getElementById('daily-quiz');
  const day = dayNumber();
  const questions = dailyQuestions(sections, day);
  if (!questions.length) return;
  let state = read(dailyKey, {});
  const streak = [day, day - 1].includes(state.day) && Number.isSafeInteger(state.streak) ? state.streak : 0;
  root.innerHTML = '<div class="study-actions"><h2>Daily quiz</h2><span>Days in a row</span><strong></strong></div><div id="daily-play"></div>';
  const play = root.querySelector('#daily-play');
  const count = root.querySelector('strong');
  count.textContent = streak;
  let index = 0, score = 0;
  function button(text, action) {
    const b = document.createElement('button');
    b.className = 'btn btn-outline';
    b.textContent = text;
    b.onclick = action;
    play.append(b);
  }
  function completed() {
    count.textContent = state.streak;
    play.innerHTML = '<span>Completed today</span> ';
    play.append(state.score + '/3');
  }
  function ask() {
    const { answer, options } = questions[index];
    play.innerHTML = '<span>Which section matches this title?</span><p translate="no"></p>';
    play.querySelector('p').textContent = (index + 1) + '/3 · ' + answer.title;
    for (const option of options) button('BNS ' + option.bns, () => {
      const correct = answer.id === option.id;
      if (correct) score++;
      play.replaceChildren();
      const feedback = document.createElement('span');
      feedback.textContent = correct ? 'Correct' : 'Incorrect';
      play.append(feedback, ' · BNS ' + answer.bns + ' ');
      if (++index < questions.length) return button('Next question', ask);
      const latest = read(dailyKey, {});
      state = latest.day === day ? latest : { day, score, streak: streak + 1 };
      if (dayNumber() !== day) return dailyQuiz(sections);
      if (!safeStorageSet(dailyKey, JSON.stringify(state))) {
        play.append(' ' + score + '/3 ');
        play.appendChild(document.createElement('span')).textContent = 'Storage unavailable';
        return;
      }
      button('Your score', completed);
      count.textContent = state.streak;
    });
  }
  if (state.day === day) completed();
  else button('Start quiz', ask);
}
