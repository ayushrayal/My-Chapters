import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Modal } from '../Modal.jsx';
import { Select } from '../Select.jsx';

const OPTIONS = [
  { value: 'rent', label: 'Rent' },
  { value: 'food', label: 'Food' },
  { value: 'fuel', label: 'Fuel', disabled: true },
  { value: 'fun', label: 'Fun' }
];

function setup(initial = 'rent', props) {
  const onChange = vi.fn();
  function Form() {
    const [value, setValue] = useState(initial);
    return (
      <>
        <Select label="Category" name="category" options={OPTIONS} value={value} onChange={(event) => (onChange(event.target), setValue(event.target.value))} {...props} />
        <button type="button">Elsewhere</button>
      </>
    );
  }
  render(<Form />);
  return onChange;
}
const field = () => screen.getByRole('combobox', { name: 'Category' });
const activeOption = () => document.getElementById(field().getAttribute('aria-activedescendant'));

describe('Select', () => {
  it('shows the chosen option, and answers like an input when another is chosen', async () => {
    const user = userEvent.setup();
    const onChange = setup();
    expect(field().textContent).toBe('Rent');
    await user.click(field());
    expect(screen.getByRole('option', { selected: true }).textContent).toBe('Rent');
    await user.click(screen.getByRole('option', { name: 'Food' }));
    expect(onChange).toHaveBeenCalledWith({ name: 'category', value: 'food' });
    expect(field().textContent).toBe('Food');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(field());
  });

  it('works with the keyboard and steps over disabled options', async () => {
    const user = userEvent.setup();
    const onChange = setup();
    field().focus();
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(activeOption().textContent).toBe('Fun');
    await user.keyboard('{Home}');
    expect(activeOption().textContent).toBe('Rent');
    await user.keyboard('{End}{Enter}');
    expect(onChange).toHaveBeenLastCalledWith({ name: 'category', value: 'fun' });
  });

  it('finds an option by typing', async () => {
    const user = userEvent.setup();
    setup();
    field().focus();
    await user.keyboard('fu');
    expect(field().textContent).toBe('Fun');
  });

  it('does not choose a disabled option, and closes on a click elsewhere', async () => {
    const user = userEvent.setup();
    const onChange = setup();
    await user.click(field());
    await user.click(screen.getByRole('option', { name: 'Fuel' }));
    expect(onChange).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('closes with Escape without closing the dialog around it', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <Modal isOpen title="Form" onClose={onClose}>
        <Select label="Category" options={OPTIONS} value="rent" onChange={() => {}} />
      </Modal>
    );
    await user.click(field());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('has a placeholder, and names its error', () => {
    setup('', { placeholder: 'Choose one', error: 'Category is required' });
    expect(field().textContent).toBe('Choose one');
    expect(document.getElementById(field().getAttribute('aria-describedby')).textContent).toBe('Category is required');
  });
});
