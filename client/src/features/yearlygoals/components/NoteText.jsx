import { useState } from 'react';

const LONG_NOTE = 140;

/** A note under a title. Long ones are cut to two lines until opened. */
export function NoteText({ text }) {
  const [isOpen, setIsOpen] = useState(false);
  if (!text) return null;
  const isLong = text.length > LONG_NOTE || text.split('\n').length > 2;
  return (
    <div className="goal-note">
      <p className={isLong && !isOpen ? 'goal-note__text goal-note__text--cut' : 'goal-note__text'}>{text}</p>
      {isLong && (
        <button type="button" className="goal-link" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
          {isOpen ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  );
}
