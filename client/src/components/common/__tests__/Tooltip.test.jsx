import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TooltipLayer } from '../Tooltip.jsx';

const over = (element, pointerType = 'mouse') => {
  const event = new MouseEvent('pointerover', { bubbles: true });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  fireEvent(element, event);
};

describe('TooltipLayer', () => {
  it('shows a title in the app style, and gives it back afterwards', async () => {
    render(
      <>
        <button type="button" title="Edit item">
          <span>icon</span>
        </button>
        <TooltipLayer />
      </>
    );
    const button = screen.getByRole('button');
    over(screen.getByText('icon'));
    expect(button.hasAttribute('title')).toBe(false); // the browser has nothing to show
    expect((await screen.findByRole('tooltip')).textContent).toBe('Edit item');
    over(document.body);
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(button.getAttribute('title')).toBe('Edit item');
  });

  it('stays away from touch', () => {
    render(
      <>
        <button type="button" title="Edit item" />
        <TooltipLayer />
      </>
    );
    over(screen.getByRole('button'), 'touch');
    expect(screen.getByRole('button').getAttribute('title')).toBe('Edit item');
  });
});
