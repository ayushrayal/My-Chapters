import { useState } from 'react';

/** The note about the whole memory: its first lines, or all of it after a tap. */
export function MemoryNote({ text }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <button
      type="button"
      className={`memory-note ${isOpen ? 'memory-note--open' : ''}`}
      aria-expanded={isOpen}
      onClick={() => setIsOpen(!isOpen)}
    >
      <span>{text}</span>
    </button>
  );
}
