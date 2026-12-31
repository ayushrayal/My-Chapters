import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { getLocalDateString } from '../../../utils/date-utils.js';
import { TravelDateField } from '../components/TravelDateField.jsx';

function setup(initial = '') {
  const onChange = vi.fn();
  function Form() {
    const [value, setValue] = useState(initial);
    return (
      <>
        <TravelDateField label="Travel date" value={value} onChange={(next) => (onChange(next), setValue(next))} />
        <button type="button">Elsewhere</button>
      </>
    );
  }
  render(<Form />);
  return onChange;
}
const field = () => screen.getByLabelText('Travel date');
const click = (name) => userEvent.click(screen.getByRole('button', { name }));

describe('TravelDateField', () => {
  it('is empty at first, opens on this month, and takes a day', async () => {
    const onChange = setup();
    expect(screen.getByText('Choose a date')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Clear date' })).toBeNull();
    await userEvent.click(field());
    expect(document.querySelector('[aria-current="date"]')).toBe(document.activeElement);
    await click('Today');
    expect(onChange).toHaveBeenLastCalledWith(getLocalDateString());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(field());
  });

  it('shows the chosen day, and has the weekdays right', async () => {
    setup('2026-12-20');
    expect(screen.getByText('Sun, Dec 20, 2026')).toBeDefined();
    await userEvent.click(field());
    expect(screen.getByRole('button', { name: 'Sunday, December 20, 2026', pressed: true })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Tuesday, December 1, 2026' }).style.gridColumnStart).toBe('2');
  });

  it('goes over the end of a year with the arrows, and never to a day that does not exist', async () => {
    const onChange = setup('2027-01-31');
    await userEvent.click(field());
    await click('Previous month');
    expect(screen.getByRole('group', { name: 'December 2026' })).toBeDefined();
    await click('Next month');
    await click('Next month');
    expect(screen.getByRole('group', { name: 'February 2027' }).querySelectorAll('button')).toHaveLength(28);
    await click('Sunday, February 28, 2027');
    expect(onChange).toHaveBeenLastCalledWith('2027-02-28');
  });

  it('reaches a distant month through years and months', async () => {
    const onChange = setup('2026-12-20');
    await userEvent.click(field());
    await click('2026, choose a year');
    await click('Previous years');
    await click('Previous years');
    await click('1998');
    await click('Jul');
    await click('Saturday, July 4, 1998');
    expect(onChange).toHaveBeenLastCalledWith('1998-07-04');
  });

  it('does not go beyond what can be saved', async () => {
    setup('1900-01-05');
    await userEvent.click(field());
    expect(screen.getByRole('button', { name: 'Previous month' }).disabled).toBe(true);
    await click('1900, choose a year');
    expect(screen.getByRole('button', { name: 'Previous years' }).disabled).toBe(true);
  });

  it('works with the keyboard', async () => {
    const onChange = setup('2026-12-30');
    field().focus();
    await userEvent.keyboard('{Enter}{ArrowRight}{ArrowRight}{ArrowDown}');
    expect(document.activeElement.getAttribute('aria-label')).toBe('Friday, January 8, 2027');
    await userEvent.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('2027-01-08');
    await userEvent.keyboard('{Enter}{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('can be cleared, and closes on a click elsewhere', async () => {
    const onChange = setup('2026-12-20');
    await click('Clear date');
    expect(onChange).toHaveBeenLastCalledWith('');
    await userEvent.click(field());
    await click('Elsewhere');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
