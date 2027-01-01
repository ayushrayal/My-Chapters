import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { CheckIcon, ChevronDownIcon } from './Icons.jsx';

const GAP = 6;
const MAX_HEIGHT = 264;
const TYPING_PAUSE_MS = 700;

/** Where the list fits: below the button, or above it when there is more room there. */
function placeList(button) {
  const box = button.getBoundingClientRect();
  const below = window.innerHeight - box.bottom - GAP * 2;
  const above = box.top - GAP * 2;
  const opensUp = below < Math.min(MAX_HEIGHT, 180) && above > below;
  return {
    left: box.left,
    width: box.width,
    maxHeight: Math.min(MAX_HEIGHT, Math.max(120, opensUp ? above : below)),
    ...(opensUp ? { bottom: window.innerHeight - box.top + GAP } : { top: box.bottom + GAP })
  };
}

/**
 * The app's own dropdown, used instead of the browser's <select>. The list floats over everything,
 * so a dialog that scrolls cannot cut it off. Keys work as in a native one: arrows, Home, End,
 * Enter, Escape, and typing the beginning of an option.
 * @param {{ value: string | number, label: string, disabled?: boolean }[]} options
 * @param {(value: string | number) => void} onSelect
 */
export function SelectBox({ id, value, options = [], onSelect, placeholder = 'Choose', disabled = false, hasError = false, ...aria }) {
  const listId = useId();
  const [place, setPlace] = useState(null); // null while closed
  const [active, setActive] = useState(-1);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const typed = useRef({ text: '', at: 0 });
  const isOpen = place !== null;
  const selected = options.findIndex((option) => String(option.value) === String(value));

  const open = () => {
    setActive(Math.max(0, selected));
    setPlace(placeList(buttonRef.current));
  };
  const close = () => setPlace(null);
  const choose = (index) => {
    const option = options[index];
    if (!option || option.disabled) return;
    close();
    buttonRef.current.focus();
    if (index !== selected) onSelect(option.value);
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    const isInside = (target) => buttonRef.current?.contains(target) || listRef.current?.contains(target);
    const handleOutside = (event) => !isInside(event.target) && close();
    const handleScroll = (event) => !listRef.current?.contains(event.target) && close();
    document.addEventListener('pointerdown', handleOutside);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [isOpen]);
  useLayoutEffect(() => {
    const list = listRef.current;
    const option = isOpen && list.children[active];
    if (!option) return;
    // Only the list moves: scrolling the page would close it
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
    }
  }, [isOpen, active]);

  /** The next option that can be chosen, or the current one at the end of the list. */
  const step = (from, by) => {
    for (let index = from + by; index >= 0 && index < options.length; index += by) if (!options[index].disabled) return index;
    return from;
  };
  const findTyped = (key) => {
    const now = Date.now();
    typed.current = { text: now - typed.current.at > TYPING_PAUSE_MS ? key : typed.current.text + key, at: now };
    const text = typed.current.text.toLowerCase();
    return options.findIndex((option) => !option.disabled && String(option.label).toLowerCase().startsWith(text));
  };

  const handleKeyDown = (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Escape' && isOpen) {
      event.stopPropagation(); // closes the list, not the dialog around it
      close();
    } else if (event.key === 'Tab') {
      close();
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (isOpen) choose(active);
      else open();
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      if (!isOpen) return open();
      setActive((current) => ({ ArrowDown: step(current, 1), ArrowUp: step(current, -1), Home: step(-1, 1), End: step(options.length, -1) })[event.key]);
    } else if (event.key.length === 1) {
      const index = findTyped(event.key);
      if (index === -1) return undefined;
      if (isOpen) setActive(index);
      else onSelect(options[index].value);
    }
    return undefined;
  };

  return (
    <div className={`select-box ${isOpen ? 'select-box--open' : ''} ${hasError ? 'select-box--error' : ''}`}>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        role="combobox"
        className="select-box__button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listId}
        aria-activedescendant={isOpen ? `${listId}-${active}` : undefined}
        onClick={() => (isOpen ? close() : open())}
        onKeyDown={handleKeyDown}
        {...aria}
      >
        <span className={`select-box__value ${selected === -1 ? 'select-box__value--empty' : ''}`}>{options[selected]?.label ?? placeholder}</span>
        <ChevronDownIcon size={16} className="select-box__chevron" />
      </button>
      {isOpen && (
        <ul ref={listRef} id={listId} className="select-box__list" role="listbox" style={place}>
          {options.map((option, index) => (
            // The button keeps the focus and handles the keys
            <li
              key={option.value}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === selected}
              aria-disabled={option.disabled || undefined}
              className={`select-box__option ${index === selected ? 'select-box__option--selected' : ''} ${index === active ? 'select-box__option--active' : ''}`}
              onPointerMove={() => index !== active && !option.disabled && setActive(index)}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => choose(index)}
            >
              {option.label}
              {index === selected && <CheckIcon size={16} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A labelled dropdown for forms. `onChange` receives `{ target: { name, value } }`, like an input. */
export function Select({
  label,
  id,
  name,
  value,
  onChange,
  options = [],
  placeholder,
  error,
  hint,
  required = false,
  disabled = false,
  className = ''
}) {
  const generatedId = useId();
  const selectId = id || generatedId;
  const errorId = `${selectId}-error`;
  const hintId = `${selectId}-hint`;

  return (
    <div className={`form-group ${className}`}>
      {label && (
        <label htmlFor={selectId} className="form-label">
          <span>
            {label}
            {required && <span className="form-label__required" aria-hidden="true">*</span>}
          </span>
        </label>
      )}
      <SelectBox
        id={selectId}
        value={value}
        options={options}
        placeholder={placeholder}
        disabled={disabled}
        hasError={Boolean(error)}
        onSelect={(next) => onChange?.({ target: { name, value: next } })}
        aria-invalid={Boolean(error)}
        aria-required={required || undefined}
        aria-describedby={error ? errorId : hint ? hintId : undefined}
      />
      {error ? (
        <span id={errorId} className="form-error" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span id={hintId} className="form-hint">
          {hint}
        </span>
      ) : null}
    </div>
  );
}
