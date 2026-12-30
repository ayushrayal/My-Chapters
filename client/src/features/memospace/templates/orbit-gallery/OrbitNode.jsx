import { memo, useEffect, useRef, useState } from 'react';
import { PlayIcon } from '../../components/MemoIcons.jsx';
import { formatTime } from '../../utils/format.js';

/** Sharper files lie over the small one and appear when they are loaded. */
function Picture({ url, isBase, onLoad, onError }) {
  const [isLoaded, setIsLoaded] = useState(false);
  return (
    <img
      src={url}
      alt=""
      draggable={false}
      decoding="async"
      loading={isBase ? 'lazy' : 'eager'} // pictures far outside the screen wait until they come closer
      style={{ opacity: isLoaded ? 1 : 0 }}
      onLoad={(event) => {
        setIsLoaded(true);
        onLoad?.(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight);
      }}
      onError={onError}
    />
  );
}

/** The silent preview of a video. The gallery renders it for one video at a time. */
function VideoPreview({ url }) {
  const ref = useRef(null);
  const [state, setState] = useState('waiting'); // 'waiting' | 'playing' | 'refused'
  useEffect(() => {
    const video = ref.current;
    // React does not write this attribute, and Safari needs it to allow playing
    video.setAttribute('muted', '');
    video.play()?.catch(() => setState('refused')); // for example in low power mode: the poster stays
    return () => {
      video.pause();
      video.removeAttribute('src');
      video.load(); // ends the download
    };
  }, []);
  if (state === 'refused') return null;
  return (
    <video
      ref={ref}
      src={url}
      muted
      loop
      playsInline
      tabIndex={-1}
      style={{ opacity: state === 'playing' ? 1 : 0 }}
      onPlaying={() => setState('playing')}
      onError={() => setState('refused')}
    />
  );
}

/** One photo or video of the Orbit Gallery. `OrbitStage` places the element. */
export const OrbitNode = memo(function OrbitNode({ media, label, isSharp, isOpen, needsOriginal, isPlaying, hasFailed, attempt, onElement, onAspect, onFailed, onActivate }) {
  const { id, urls, mediaType, duration } = media;
  const isVideo = mediaType === 'video';
  const base = urls.thumb || urls.wall;
  const layers = [isSharp && urls.wall, isOpen && urls.view, needsOriginal && !isVideo && urls.original];
  const extra = [...new Set(layers.filter((url) => url && url !== base))];

  return (
    <button
      ref={(element) => onElement(id, element)}
      type="button"
      tabIndex={-1} // the stage has the keyboard focus, see its label
      className="orbit-node"
      aria-label={hasFailed ? `${label}, could not be loaded` : label}
      // Mouse and touch are handled by the stage. This is for assistive technology.
      onClick={(event) => event.detail === 0 && onActivate(id)}
    >
      {hasFailed || !base ? (
        <span className="orbit-node__failed">Could not load. Tap to retry.</span>
      ) : (
        <Picture key={`${base}-${attempt}`} url={base} isBase onLoad={(aspect) => onAspect(id, aspect)} onError={() => onFailed(id)} />
      )}
      {extra.map((url) => (
        <Picture key={url} url={url} />
      ))}
      {isPlaying && <VideoPreview key={urls.preview} url={urls.preview} />}
      {isVideo && !isOpen && (
        <span className="orbit-node__badge">
          <PlayIcon size={9} />
          {duration > 0 && formatTime(duration)}
        </span>
      )}
    </button>
  );
});
