import { useEffect, useRef, useState } from 'react';
import { formatTime } from '../utils/format.js';
import { AudioIcon, PauseIcon, PlayIcon } from './MemoIcons.jsx';

const SEEK_STEP = 0.1;

/**
 * One audio file: play and pause, a progress bar to seek with, the time and the file name.
 * Never starts by itself. Render it with `key={src}`, so another file starts fresh.
 *
 * @param {React.RefObject<HTMLAudioElement>} [audioRef] - For a parent that has to pause it
 * @param {() => void} [onStop] - Paused, finished or failed
 */
export function AudioPlayer({ src, title, audioRef, onPlay, onStop }) {
  const ownRef = useRef(null);
  const ref = audioRef || ownRef;
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'waiting' | 'failed'
  const [isPlaying, setIsPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const name = title || 'Audio';
  const hasFailed = status === 'failed';
  const isWaiting = status === 'waiting';
  const progress = duration > 0 ? Math.min(1, time / duration) : 0;

  const readDuration = ({ currentTarget }) => {
    if (Number.isFinite(currentTarget.duration)) setDuration(currentTarget.duration);
    setStatus((current) => (current === 'loading' ? 'ready' : current));
  };

  const start = async () => {
    setStatus('waiting');
    try {
      await ref.current.play();
    } catch (error) {
      // A pause right after play also ends up here, and is not a failure
      if (isMounted.current) setStatus(error.name === 'AbortError' ? 'ready' : 'failed');
    }
  };

  const handleToggle = () => {
    if (isPlaying) ref.current.pause();
    else start();
  };

  const handleRetry = () => {
    ref.current.load();
    start();
  };

  const handleSeek = (event) => {
    const next = Number(event.target.value);
    ref.current.currentTime = next;
    setTime(next);
  };

  return (
    <div className={`audio-player ${hasFailed ? 'audio-player--failed' : ''}`} role="group" aria-label={`Audio: ${name}`}>
      <audio
        ref={ref}
        src={src}
        preload="metadata"
        onLoadedMetadata={readDuration}
        onDurationChange={readDuration}
        onTimeUpdate={({ currentTarget }) => setTime(currentTarget.currentTime)}
        onWaiting={() => setStatus('waiting')}
        onPlaying={() => setStatus('ready')}
        onPlay={() => {
          setIsPlaying(true);
          onPlay?.();
        }}
        onPause={() => {
          setIsPlaying(false);
          onStop?.();
          setStatus((current) => (current === 'waiting' ? 'ready' : current));
        }}
        onEnded={({ currentTarget }) => {
          setIsPlaying(false);
          currentTarget.currentTime = 0;
          setTime(0);
          onStop?.();
        }}
        onError={() => {
          setIsPlaying(false);
          setStatus('failed');
          onStop?.();
        }}
      />

      <button
        type="button"
        className="audio-player__button"
        onClick={hasFailed ? handleRetry : handleToggle}
        aria-label={hasFailed ? 'Try the audio again' : isPlaying ? 'Pause audio' : 'Play audio'}
        aria-busy={isWaiting}
      >
        {isWaiting ? <span className="audio-player__spinner" /> : isPlaying ? <PauseIcon size={20} /> : <PlayIcon size={18} />}
      </button>

      <div className="audio-player__body">
        <p className="audio-player__title" title={name}>
          <AudioIcon size={14} />
          <span>{name}</span>
        </p>
        {hasFailed ? (
          <p className="audio-player__error" role="alert">
            Could not be played. Tap to try again.
          </p>
        ) : (
          <>
            <div className="audio-player__track">
              <span className="audio-player__fill" style={{ width: `${progress * 100}%` }} />
              <input
                type="range"
                min="0"
                max={duration || 1}
                step={SEEK_STEP}
                value={Math.min(time, duration || 1)}
                disabled={duration === 0}
                onChange={handleSeek}
                aria-label="Position in the audio"
                aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
              />
            </div>
            <p className="audio-player__times">
              <span>{formatTime(time)}</span>
              <span>{duration > 0 ? formatTime(duration) : status === 'loading' ? 'Loading' : '-:--'}</span>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
