import { useEffect, useRef, useState } from 'react';
import { MoreHorizontalIcon } from '../../../components/common/Icons.jsx';

/** Small menu behind the three dots of a row. `items` are { label, icon, onSelect, isDanger }. */
export function RowMenu({ label, items }) {
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef(null);
  const triggerRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    listRef.current.scrollIntoView?.({ block: 'nearest' });
    listRef.current.querySelector('button').focus({ preventScroll: true });
    const handleOutside = (event) => !wrapperRef.current.contains(event.target) && setIsOpen(false);
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [isOpen]);

  const handleKeyDown = (event) => {
    if (!isOpen) return;
    if (event.key === 'Escape') {
      setIsOpen(false);
      triggerRef.current.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const buttons = [...listRef.current.querySelectorAll('button')];
      const next = buttons.indexOf(document.activeElement) + (event.key === 'ArrowDown' ? 1 : -1);
      buttons[(next + buttons.length) % buttons.length].focus();
    }
  };

  return (
    <div
      ref={wrapperRef}
      className="goal-menu"
      onKeyDown={handleKeyDown}
      onBlur={(event) => event.relatedTarget && !wrapperRef.current.contains(event.relatedTarget) && setIsOpen(false)}
    >
      <button
        ref={triggerRef}
        type="button"
        className="goal-icon-btn"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        <MoreHorizontalIcon size={20} />
      </button>
      {isOpen && (
        <div ref={listRef} className="goal-menu__list" role="menu" aria-label={label}>
          {items.map(({ label: text, icon: ItemIcon, onSelect, isDanger }) => (
            <button
              key={text}
              type="button"
              role="menuitem"
              className={`goal-menu__item ${isDanger ? 'goal-menu__item--danger' : ''}`}
              onClick={() => {
                setIsOpen(false);
                onSelect();
              }}
            >
              <ItemIcon size={16} />
              {text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
