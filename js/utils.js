/**
 * Shared Utility Helpers for BNS Mapper
 * Centralizes HTML escaping and quota/privacy-safe Web Storage access.
 */

export function escapeHtml(str) {
  if (!str && str !== 0) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeStorageGet(key, fallback = null, type = 'local') {
  try {
    const store = type === 'session' ? window.sessionStorage : window.localStorage;
    if (!store) return fallback;
    const val = store.getItem(key);
    return val !== null ? val : fallback;
  } catch (e) {
    return fallback;
  }
}

export function safeStorageSet(key, value, type = 'local') {
  try {
    const store = type === 'session' ? window.sessionStorage : window.localStorage;
    if (!store) return false;
    store.setItem(key, String(value));
    return true;
  } catch (e) {
    return false;
  }
}
