import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GoodBitModal } from '../components/GoodBitModal.jsx';

const setup = (props = {}) => {
  const onSave = vi.fn().mockResolvedValue();
  render(
    <GoodBitModal isOpen initialDate="2026-12-10" todayStr="2026-12-27" onClose={() => {}} onSave={onSave} {...props} />
  );
  return onSave;
};
const day = (name) => screen.getByRole('button', { name });
const openCalendar = () => fireEvent.click(screen.getByLabelText('Date'));

describe('GoodBitModal form', () => {
  it('saves a past date chosen in the calendar, with an optional empty title', async () => {
    const onSave = setup();
    openCalendar();
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    fireEvent.click(day('Thursday, November 5, 2026'));
    expect(screen.getByText('Thu, Nov 5, 2026')).toBeDefined();
    expect(screen.queryByRole('group', { name: 'Date calendar' })).toBeNull();

    fireEvent.change(screen.getByLabelText(/what happened/i), { target: { value: 'A good day' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Good Bit' }));
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({ date: '2026-11-05', title: '', description: 'A good day' })
    );
  });

  it('does not allow future dates', () => {
    setup();
    openCalendar();
    expect(day('Sunday, December 27, 2026').disabled).toBe(false);
    expect(day('Monday, December 28, 2026').disabled).toBe(true);
  });

  it('reaches another year and closes with Escape', () => {
    setup();
    openCalendar();
    fireEvent.click(day('2026, choose a year'));
    fireEvent.click(day('2025'));
    fireEvent.click(day('Dec'));
    fireEvent.keyDown(screen.getByRole('group', { name: 'December 2025' }), { key: 'Escape' });
    expect(screen.queryByRole('group', { name: 'Date calendar' })).toBeNull();
  });

  it('keeps the 5000 character limit and counts as you type', () => {
    setup();
    const field = screen.getByLabelText(/what happened/i);
    expect(field.maxLength).toBe(5000);
    fireEvent.change(field, { target: { value: 'hello' } });
    expect(screen.getByText('5 / 5000')).toBeDefined();
  });

  it('locks the date when editing', () => {
    setup({ entry: { _id: 'e1', date: '2026-12-01', title: 'T', description: 'D' } });
    expect(screen.getByLabelText('Date').disabled).toBe(true);
    expect(screen.getByDisplayValue('D')).toBeDefined();
  });
});
