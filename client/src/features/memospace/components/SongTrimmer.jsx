import { useRef } from 'react';
import { formatTime } from '../utils/format.js';
import { MAX_MUSIC_SECONDS, moveEnd, movePart, moveStart } from '../utils/music.js';

const FLAT_WAVEFORM = Array(80).fill(35); // for a song whose waveform could not be read
const KEY_STEPS = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 }; // seconds
const FINE = 0.1; // of a step, with Shift

const formatLength = (seconds) => `${Number(seconds.toFixed(1))} s`;

/**
 * A song as a waveform, with a handle at the start and the end of the chosen part. The part itself
 * can be dragged too. It never gets longer than a minute: the other handle comes along instead.
 *
 * @param {{ song: { duration: number, waveform: number[] }, startTime: number, endTime: number,
 *   playheadRef: React.RefObject | null, onChange: (part: { startTime: number, endTime: number }) => void }} props
 */
export function SongTrimmer({ song, startTime, endTime, playheadRef, onChange }) {
  const { duration } = song;
  const trackRef = useRef(null);
  const grip = useRef(0); // seconds between the pointer and what it drags
  const part = { startTime, endTime };
  const waveform = song.waveform.length > 0 ? song.waveform : FLAT_WAVEFORM;
  const percent = (time) => `${Math.min(1, time / duration) * 100}%`;

  const timeAt = ({ clientX }) => {
    const { left, width } = trackRef.current.getBoundingClientRect();
    return ((clientX - left) / width) * duration;
  };

  /** Everything that lets something be dragged that is at `time` and moved with `move`. */
  const draggable = (time, move) => ({
    onPointerDown: (event) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      grip.current = timeAt(event) - time;
    },
    onPointerMove: (event) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) onChange(move(part, timeAt(event) - grip.current, duration));
    }
  });

  const handle = (name, time, move) => (
    <div
      className={`song-trimmer__handle song-trimmer__handle--${name}`}
      style={{ left: percent(time) }}
      role="slider"
      tabIndex={0}
      aria-label={name === 'start' ? 'Start of the music' : 'End of the music'}
      aria-valuemin={0}
      aria-valuemax={Math.floor(duration)}
      aria-valuenow={time}
      aria-valuetext={formatTime(time)}
      onKeyDown={(event) => {
        const target = { Home: 0, End: duration }[event.key] ?? time + KEY_STEPS[event.key] * (event.shiftKey ? FINE : 1);
        if (Number.isNaN(target)) return;
        event.preventDefault();
        onChange(move(part, target, duration));
      }}
      {...draggable(time, move)}
    />
  );

  return (
    <div className="song-trimmer">
      <div className="song-trimmer__frame">
        <div ref={trackRef} className="song-trimmer__track">
          <div className="song-trimmer__bars" aria-hidden="true">
            {waveform.map((level, index) => {
              const time = ((index + 0.5) / waveform.length) * duration;
              const isInPart = time >= startTime && time <= endTime;
              return <span key={index} className={isInPart ? 'is-in-part' : undefined} style={{ height: `${Math.max(6, level)}%` }} />;
            })}
          </div>
          <div
            className="song-trimmer__part"
            style={{ left: percent(startTime), right: `calc(100% - ${percent(endTime)})` }}
            {...draggable(startTime, movePart)}
          />
          {playheadRef && <span ref={playheadRef} className="song-trimmer__playhead" />}
          {handle('start', startTime, moveStart)}
          {handle('end', endTime, moveEnd)}
        </div>
      </div>
      <p className="song-trimmer__times">
        <span>
          {formatTime(startTime)} to {formatTime(endTime)}
        </span>
        <strong role="status">
          {formatLength(endTime - startTime)} chosen, up to {MAX_MUSIC_SECONDS} s
        </strong>
      </p>
    </div>
  );
}
