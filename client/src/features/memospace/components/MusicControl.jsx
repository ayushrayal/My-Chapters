import { useRef } from 'react';
import { AudioIcon, AudioOffIcon } from './MemoIcons.jsx';

const STEP = 0.05;
const SLIDER_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];

/**
 * Turns the background music of an open memory on and off. While it is on, a slim slider beside the
 * icon changes the volume. `music` is what `useMusicPlayer` returns.
 */
export function MusicControl({ music }) {
  const { player, isOn, hasFailed, volume } = music;
  const isPlaying = isOn && !hasFailed;
  const before = useRef(null);

  return (
    <div className="music-control">
      {isPlaying && (
        <input
          type="range"
          className="music-control__volume"
          min="0"
          max="1"
          step={STEP}
          value={volume}
          aria-label="Music volume"
          aria-valuetext={`${Math.round(volume * 100)}%`}
          onChange={(event) => player.setVolume(Number(event.target.value))}
          // The galleries use the same keys to move around
          onKeyDown={(event) => SLIDER_KEYS.includes(event.key) && event.stopPropagation()}
          // After a drag the keyboard belongs to the gallery again
          onFocus={(event) => (before.current = event.relatedTarget)}
          onPointerUp={(event) => {
            event.currentTarget.blur();
            before.current?.focus?.({ preventScroll: true });
          }}
        />
      )}
      <button
        type="button"
        className="gallery-bar__icon"
        aria-label={isPlaying ? 'Turn music off' : 'Turn music on'}
        aria-pressed={isPlaying}
        title={hasFailed ? 'The music could not be played. Click to try again.' : undefined}
        onMouseDown={(event) => event.preventDefault()} // leaves the focus on the gallery
        onClick={player.toggle}
      >
        {isPlaying ? <AudioIcon size={26} /> : <AudioOffIcon size={26} />}
      </button>
    </div>
  );
}
