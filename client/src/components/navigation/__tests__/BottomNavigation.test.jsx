import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { BottomNavigation } from '../BottomNavigation.jsx';

function open(path) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <BottomNavigation />
    </MemoryRouter>
  );
  return screen.getAllByRole('link');
}
const isActive = (link) => link.className.includes('mobile-bottom-nav__item--active');

describe('BottomNavigation Component', () => {
  it('has the ten sections in order, without Profile', () => {
    const links = open('/dashboard');
    expect(screen.getByRole('navigation', { name: /mobile navigation/i })).toBeDefined();
    expect(links.map((link) => [link.getAttribute('aria-label'), link.getAttribute('href')])).toEqual([
      ['Home', '/dashboard'],
      ['Dayflow', '/dayflow'],
      ['GymFlow', '/gymflow'],
      ['SpendWise', '/spendwise'],
      ['Someday', '/someday'],
      ['Good Bits', '/goodbits'],
      ['MemoSpace', '/memospace'],
      ['Goals', '/goals'],
      ['HabitFlow', '/habitflow'],
      ['Three Second Video', '/three-second-video']
    ]);
  });

  it('shows icons only, and keeps a name for screen readers', () => {
    open('/dashboard').forEach((link) => {
      expect(link.textContent).toBe('');
      expect(link.querySelectorAll('svg')).toHaveLength(1);
    });
  });

  it.each([
    ['/dashboard', 'Home'],
    ['/spendwise/expenses', 'SpendWise'],
    ['/someday', 'Someday'],
    ['/habitflow/habits/h1/2026', 'HabitFlow']
  ])('marks only the open section as active on %s', (path, name) => {
    expect(open(path).filter(isActive).map((link) => link.getAttribute('aria-label'))).toEqual([name]);
  });

  it('marks nothing as active on the profile page', () => {
    expect(open('/profile').some(isActive)).toBe(false);
  });
});
