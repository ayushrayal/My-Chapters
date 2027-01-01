import { useSyncExternalStore } from 'react';

/**
 * Light or Dark, for the whole app. The choice is kept in this browser under one key that signing
 * out does not touch, and is applied as `data-theme` on <html>, which switches every colour token
 * in styles/tokens.css. /theme-init.js applies it on page load, before the first paint.
 */
export const THEMES = ['light', 'dark'];
const STORAGE_KEY = 'mc-theme';
const BROWSER_BAR = { light: '#252943', dark: '#191D29' };

const listeners = new Set();

const readSaved = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light'; // storage is blocked
  }
};
let current = readSaved();

function apply(theme) {
  current = theme;
  document.documentElement.setAttribute('data-theme', theme);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BROWSER_BAR[theme]);
  listeners.forEach((notify) => notify());
}

export function setTheme(theme) {
  if (!THEMES.includes(theme)) return;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // It still applies until the page is closed
  }
  apply(theme);
}

/** Applies the saved theme, and follows a change made in another tab. */
export function startTheme() {
  apply(readSaved());
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY || event.key === null) apply(readSaved());
  });
}

const subscribe = (notify) => {
  listeners.add(notify);
  return () => listeners.delete(notify);
};

/** @returns {['light' | 'dark', (theme: 'light' | 'dark') => void]} */
export function useTheme() {
  return [useSyncExternalStore(subscribe, () => current), setTheme];
}
