import { readFileSync } from 'node:fs';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeSwitch } from '../../features/profile/components/ThemeSwitch.jsx';
import { setTheme, startTheme } from '../theme.js';

const applied = () => document.documentElement.getAttribute('data-theme');
const option = (name) => screen.getByRole('radio', { name });

describe('Theme', () => {
  beforeEach(() => {
    localStorage.clear();
    act(() => setTheme('light'));
  });

  it('switches the whole document at once and remembers it', async () => {
    const user = userEvent.setup();
    render(<ThemeSwitch />);
    expect(option('Light').getAttribute('aria-checked')).toBe('true');
    await user.click(option('Dark'));
    expect(applied()).toBe('dark');
    expect(localStorage.getItem('mc-theme')).toBe('dark');
    expect(option('Dark').getAttribute('aria-checked')).toBe('true');
    await user.keyboard('{ArrowLeft}');
    expect(applied()).toBe('light');
    expect(document.activeElement).toBe(option('Light'));
  });

  it('follows a change made in another tab', () => {
    startTheme();
    render(<ThemeSwitch />);
    localStorage.setItem('mc-theme', 'dark');
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'mc-theme' })));
    expect(applied()).toBe('dark');
    expect(option('Dark').getAttribute('aria-checked')).toBe('true');
  });

  it('still switches when the browser blocks storage, and ignores unknown themes', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    act(() => setTheme('dark'));
    expect(applied()).toBe('dark');
    act(() => setTheme('sepia'));
    expect(applied()).toBe('dark');
    vi.restoreAllMocks();
  });

  it.each([
    ['dark', 'dark'],
    ['light', 'light'],
    [null, 'light'],
    ['nonsense', 'light']
  ])('has the saved theme (%s) before the app starts', (saved, expected) => {
    if (saved) localStorage.setItem('mc-theme', saved);
    document.documentElement.removeAttribute('data-theme');
    // The file index.html loads before anything is drawn
    new Function(readFileSync('public/theme-init.js', 'utf8'))();
    expect(applied()).toBe(expected);
  });
});
