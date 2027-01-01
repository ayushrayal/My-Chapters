import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { formatDisplayDate, getLocalDateString } from '../../../utils/date-utils.js';
import { DateField, TimeField } from '../DatePicker.jsx';

function Field({ initial = '', onChange = () => {}, ...props }) {
  const [value, setValue] = useState(initial);
  return (
    <DateField
      label="Target date"
      value={value}
      onChange={(date) => {
        setValue(date);
        onChange(date);
      }}
      {...props}
    />
  );
}
const button = (name) => screen.getByRole('button', { name });

describe('DateField', () => {
  it('picks a day in two clicks, then closes and gives the focus back', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Field initial="2026-03-10" onChange={onChange} />);
    await user.click(screen.getByLabelText('Target date'));
    expect(button(/March 10, 2026/).getAttribute('aria-pressed')).toBe('true');
    await user.click(button(/March 12, 2026/));
    expect(onChange).toHaveBeenCalledWith('2026-03-12');
    expect(screen.queryByRole('group', { name: 'March 2026' })).toBeNull();
    expect(screen.getByText('Thu, Mar 12, 2026')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Target date'));
  });

  it('moves by month and jumps to any month and year', async () => {
    const user = userEvent.setup();
    render(<Field initial="2026-01-31" />);
    await user.click(screen.getByLabelText('Target date'));
    await user.click(button('Next month'));
    expect(screen.getByRole('group', { name: 'February 2026' })).toBeDefined();
    await user.click(button('Previous month'));
    await user.click(button('Previous month'));
    expect(screen.getByRole('group', { name: 'December 2025' })).toBeDefined();
    await user.click(button('2025, choose a year'));
    await user.click(button('2023'));
    await user.click(button('Jul'));
    expect(screen.getByRole('group', { name: 'July 2023' })).toBeDefined();
  });

  it('marks today and selects it with one button', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Field onChange={onChange} />);
    await user.click(screen.getByLabelText('Target date'));
    const today = getLocalDateString();
    const label = formatDisplayDate(today, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    expect(button(label).getAttribute('aria-current')).toBe('date');
    await user.click(button('Today'));
    expect(onChange).toHaveBeenCalledWith(today);
  });

  it('stays inside its limits', async () => {
    const user = userEvent.setup();
    render(<Field initial="2020-02-15" min="2020-01-10" max="2020-02-20" />);
    await user.click(screen.getByLabelText('Target date'));
    expect(button('Next month').disabled).toBe(true);
    expect(button(/February 21, 2020/).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Today' })).toBeNull();
    expect(screen.queryByRole('button', { name: /choose a year/ })).toBeNull(); // only one year is possible
    await user.click(button('February, choose a month'));
    expect(button('Mar').disabled).toBe(true);
    await user.click(button('Jan'));
    expect(button(/January 9, 2020/).disabled).toBe(true);
    expect(button('Previous month').disabled).toBe(true);
  });

  it('works with the keyboard; Escape closes only the calendar', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onEscape = vi.fn();
    window.addEventListener('keydown', onEscape);
    render(<Field initial="2026-03-31" onChange={onChange} />);
    await user.click(screen.getByLabelText('Target date'));
    await user.keyboard('{ArrowRight}{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenCalledWith('2026-04-08');
    await user.click(screen.getByLabelText('Target date'));
    onEscape.mockClear();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: 'April 2026' })).toBeNull();
    expect(onEscape).not.toHaveBeenCalled();
    window.removeEventListener('keydown', onEscape);
  });

  it('closes on an outside click when it floats, but not when it is inline', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Field initial="2026-03-10" />);
    await user.click(screen.getByLabelText('Target date'));
    await user.click(document.body);
    expect(screen.queryByRole('group', { name: 'March 2026' })).toBeNull();
    unmount();
    // Closing here would move the dialog's buttons away while they are being pressed
    render(<Field initial="2026-03-10" isInline />);
    await user.click(screen.getByLabelText('Target date'));
    await user.click(document.body);
    expect(screen.getByRole('group', { name: 'March 2026' })).toBeDefined();
  });

  it('can be cleared', async () => {
    const onChange = vi.fn();
    render(<Field initial="2026-03-10" onChange={onChange} />);
    await userEvent.click(button('Clear target date'));
    expect(onChange).toHaveBeenCalledWith('');
    expect(screen.getByText('Choose a date')).toBeDefined();
  });
});

describe('TimeField', () => {
  it('reads and writes a 24-hour time', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(<TimeField label="At" value="00:05" onChange={onChange} />);
    expect([screen.getByLabelText('Hour').textContent, screen.getByLabelText('Minute').textContent]).toEqual(['12', '05']);
    expect(button('AM').getAttribute('aria-pressed')).toBe('true');
    await user.click(button('PM'));
    expect(onChange).toHaveBeenLastCalledWith('12:05');
    rerender(<TimeField label="At" value="13:30" onChange={onChange} />);
    await user.click(screen.getByLabelText('Hour'));
    await user.click(screen.getByRole('option', { name: '11' }));
    expect(onChange).toHaveBeenLastCalledWith('23:30');
    await user.click(button('AM'));
    expect(onChange).toHaveBeenLastCalledWith('01:30');
  });
});
