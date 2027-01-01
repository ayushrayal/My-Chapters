import { useCallback, useEffect, useRef, useState } from 'react';
import { formatLength, formatSeconds, MAX_CLIP_SECONDS, moveEnd, movePart, moveStart, TIMELINE_SECONDS, timelineFrom } from '../utils/clips.js';
import { drawFrames } from '../utils/media.js';
import { ClipPreview } from './ClipPreview.jsx';

const PICTURES = 8;
const REDRAW_DELAY_MS = 200;
const KEY_STEPS = { ArrowLeft: -0.1, ArrowDown: -0.1, ArrowRight: 0.1, ArrowUp: 0.1, PageDown: -1, PageUp: 1 }; // seconds

/** Pictures of the part of the video that the timeline shows. */
function Filmstrip({ url, start, length }) {
  const ref = useRef(null);
  useEffect(() => {
    let stop;
    const times = Array.from({ length: PICTURES }, (_, index) => start + ((index + 0.5) / PICTURES) * length);
    const timer = setTimeout(() => (stop = drawFrames(url, [...ref.current.children], times)), REDRAW_DELAY_MS);
    return () => {
      clearTimeout(timer);
      stop?.();
    };
  }, [url, start, length]);
  return (
    <div ref={ref} className="tsv-trim__strip" aria-hidden="true">
      {Array.from({ length: PICTURES }, (_, index) => (
        <canvas key={index} width={120} height={96} />
      ))}
    </div>
  );
}

/**
 * Chooses up to three seconds of a longer video: with a handle at the start and the end, or by
 * dragging what is between them. A long video gets a second slider, because three seconds of it
 * would be too narrow to grab.
 */
export function VideoTrimmer({ url, duration, part, frame, onChange }) {
  const trackRef = useRef(null);
  const playheadRef = useRef(null);
  const grip = useRef(0); // seconds between the pointer and what it drags
  const [from, setFrom] = useState(0);
  const [focus, setFocus] = useState(null);
  const view = timelineFrom(from, duration);
  const isLong = duration > TIMELINE_SECONDS;

  const toPosition = useCallback((time) => `${Math.min(1, Math.max(0, (time - view.start) / view.length)) * 100}%`, [view.start, view.length]);
  const timeAt = ({ clientX }) => {
    const { left, width } = trackRef.current.getBoundingClientRect();
    return view.start + Math.min(1, Math.max(0, (clientX - left) / width)) * view.length;
  };

  /** Moves something to a time, and the timeline along with it where it would leave the screen. */
  const change = (move, time, edge) => {
    const next = move(part, time, duration);
    onChange(next);
    setFocus(next[edge]);
    if (next.start < view.start) setFrom(next.start);
    else if (next.end > view.start + view.length) setFrom(next.end - view.length);
  };

  const draggable = (time, move, edge) => ({
    onPointerDown: (event) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      grip.current = timeAt(event) - time;
    },
    onPointerMove: (event) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) change(move, timeAt(event) - grip.current, edge);
    }
  });

  const handle = (edge, move) => (
    <div
      className={`tsv-trim__handle tsv-trim__handle--${edge}`}
      style={{ left: toPosition(part[edge]) }}
      role="slider"
      tabIndex={0}
      aria-label={edge === 'start' ? 'Start of the clip' : 'End of the clip'}
      aria-valuemin={0}
      aria-valuemax={Number(duration.toFixed(2))}
      aria-valuenow={part[edge]}
      aria-valuetext={formatSeconds(part[edge])}
      onKeyDown={(event) => {
        const target = { Home: 0, End: duration }[event.key] ?? part[edge] + KEY_STEPS[event.key];
        if (Number.isNaN(target)) return;
        event.preventDefault();
        change(move, target, edge);
      }}
      {...draggable(part[edge], move, edge)}
    />
  );

  return (
    <div className="tsv-trim">
      <ClipPreview url={url} part={part} frame={frame} focus={focus} playheadRef={playheadRef} toPosition={toPosition} />
      {isLong && (
        <label className="tsv-trim__find">
          <span>Find the moment</span>
          <input
            type="range"
            min={0}
            max={duration - MAX_CLIP_SECONDS}
            step={0.1}
            value={Math.min(part.start, duration - MAX_CLIP_SECONDS)}
            aria-valuetext={formatLength(part.start)}
            onChange={(event) => {
              const start = Number(event.target.value);
              const next = movePart(part, start, duration);
              onChange(next);
              setFocus(next.start);
              setFrom(start - (TIMELINE_SECONDS - MAX_CLIP_SECONDS) / 2);
            }}
          />
          <span className="tsv-trim__length">
            {formatLength(part.start)} of {formatLength(duration)}
          </span>
        </label>
      )}
      <div className="tsv-trim__frame">
        <div ref={trackRef} className="tsv-trim__track">
          <Filmstrip url={url} start={view.start} length={view.length} />
          <span className="tsv-trim__shade" style={{ left: 0, width: toPosition(part.start) }} />
          <span className="tsv-trim__shade" style={{ left: toPosition(part.end), right: 0 }} />
          <div className="tsv-trim__part" style={{ left: toPosition(part.start), right: `calc(100% - ${toPosition(part.end)})` }} {...draggable(part.start, movePart, 'start')} />
          <span ref={playheadRef} className="tsv-trim__playhead" style={{ left: toPosition(part.start) }} aria-hidden="true" />
          {handle('start', moveStart)}
          {handle('end', moveEnd)}
        </div>
      </div>
      <p className="tsv-trim__times">
        <span>
          {formatSeconds(part.start)} to {formatSeconds(part.end)}
        </span>
        <strong role="status">{formatSeconds(part.end - part.start)} chosen</strong>
      </p>
    </div>
  );
}
