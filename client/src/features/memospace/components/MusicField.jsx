import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../../components/common/Button.jsx';
import { formatTime } from '../utils/format.js';
import { AudioIcon } from './MemoIcons.jsx';
import { MusicPicker } from './MusicPicker.jsx';

/** The background music of a memory in its form. `value` is `{ song, startTime, endTime, volume }` or null. */
export function MusicField({ value, onChange, limits, error, disabled = false }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <section className="music-field" aria-label="Background music">
      <p className="form-label">Background music (optional)</p>
      {value && (
        <div className="music-field__song">
          <span className="music-field__icon">
            <AudioIcon size={20} />
          </span>
          <div className="music-field__text">
            <p className="music-field__name" title={value.song.name}>
              {value.song.name}
            </p>
            <p className="music-field__part">
              {formatTime(value.startTime)} to {formatTime(value.endTime)}, repeats
            </p>
          </div>
        </div>
      )}
      {!disabled && (
        <div className="memo-actions">
          <Button variant="secondary" onClick={() => setIsOpen(true)}>
            {value ? 'Change music' : 'Add music'}
          </Button>
          {value && (
            <Button variant="ghost" onClick={() => onChange(null)}>
              Remove music
            </Button>
          )}
        </div>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {isOpen &&
        // Outside the form of the memory, which the Enter key would send
        createPortal(
          <MusicPicker
            value={value}
            limits={limits}
            onClose={() => setIsOpen(false)}
            onSelect={(music) => {
              onChange(music);
              setIsOpen(false);
            }}
          />,
          document.body
        )}
    </section>
  );
}
