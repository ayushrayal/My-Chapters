import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { Profile } from '../pages/Profile.jsx';
import * as authHook from '../../auth/hooks/useAuth.js';

describe('Profile Page Component', () => {
  it('shows identity and only the four profile fields', () => {
    vi.spyOn(authHook, 'useAuth').mockReturnValue({
      user: {
        id: 'u456',
        username: 'ayush_admin',
        email: 'ayush@example.com',
        role: 'ADMIN',
        createdAt: '2026-11-10T12:00:00.000Z'
      },
      space: {
        id: 's456',
        name: 'Ayush Personal Space',
        slug: 'ayush-personal-space'
      },
      isAuthenticated: true,
      isLoading: false
    });

    render(<Profile />);

    // Header avatar & profile identity
    expect(screen.getByText('A')).toBeDefined();
    expect(screen.getByRole('heading', { level: 1, name: 'ayush_admin' })).toBeDefined();

    expect(screen.getAllByRole('term').map((el) => el.textContent)).toEqual([
      'Username',
      'Email Address',
      'Account Role',
      'Member Since'
    ]);
    expect(screen.getAllByRole('definition').map((el) => el.textContent).slice(0, 3)).toEqual([
      'ayush_admin',
      'ayush@example.com',
      'ADMIN'
    ]);
    expect(screen.queryByText('Ayush Personal Space')).toBeNull();
    expect(screen.queryByText('ayush-personal-space')).toBeNull();

    // The theme of the whole app is chosen here
    expect(screen.getByRole('radiogroup', { name: 'Theme' })).toBeDefined();
    expect(screen.getAllByRole('radio').map((el) => el.textContent)).toEqual(['Light', 'Dark']);
  });
});
