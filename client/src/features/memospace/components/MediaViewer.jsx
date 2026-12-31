import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { useZoomPan } from '../hooks/useZoomPan.js';
import { describeMedia } from '../utils/format.js';
import { getAspect, getFocusLayout } from '../utils/viewer-stage.js';
import { AudioPlayer } from './AudioPlayer.jsx';
import { GalleryBar } from './GalleryBar.jsx';

const ZOOM_STEP = 1.6;
const ORIGINAL_FROM_SCALE = 2; // the full-size file is only loaded when it can be seen

function useViewportSize() {
  const read = () => ({ viewportWidth: window.innerWidth, viewportHeight: window.innerHeight });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const update = () => setSize(read());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return size;
}

/** One rendition over the other: the small one is there at once, sharper ones replace it when ready. */
function Photo({ media, label, needsOriginal, onSize }) {
  const { urls } = media;
  const [loaded, setLoaded] = useState({});
  const [failed, setFailed] = useState({});
  const [attempt, setAttempt] = useState(0);
  const layers = [urls.wall, urls.view, ...(needsOriginal ? [urls.original] : [])].filter(Boolean);
  const isLoaded = layers.some((url) => loaded[url]);
  const hasFailed = !isLoaded && [urls.wall, urls.view].every((url) => !url || failed[url]);

  if (hasFailed) {
    return (
      <div className="media-viewer__message" role="alert">
        <p>This photo could not be loaded.</p>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            setFailed({});
            setAttempt(attempt + 1);
          }}
        >
          Try again
        </Button>
      </div>
    );
  }
  const topmost = layers.filter((url) => loaded[url]).at(-1);
  return (
    <>
      {!isLoaded && <span className="media-viewer__spinner" role="status" aria-label="Loading photo" />}
      {layers.map((url) =>
        failed[url] ? null : (
          <img
            key={`${url}-${attempt}`}
            src={url}
            alt={url === (topmost || layers[0]) ? label : ''}
            draggable={false}
            className="media-viewer__photo"
            style={{ visibility: loaded[url] ? 'visible' : 'hidden' }}
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget;
              setLoaded((previous) => ({ ...previous, [url]: true }));
              onSize(naturalWidth / naturalHeight);
            }}
            onError={() => setFailed((previous) => ({ ...previous, [url]: true }))}
          />
        )
      )}
    </>
  );
}

/** The original file, or a converted copy if this browser cannot play it. */
function Video({ media, label, videoRef, autoPlay, onPlay, onStop, onSize }) {
  const sources = [media.urls.original, media.urls.fallback].filter(Boolean);
  const [sourceIndex, setSourceIndex] = useState(0);

  useEffect(() => {
    // Only after a click on this very video, and only if the browser agrees
    if (autoPlay) videoRef.current?.play()?.catch(() => {});
  }, [autoPlay, sourceIndex, videoRef]);

  if (sourceIndex >= sources.length) {
    return (
      <div className="media-viewer__message" role="alert">
        <p>This video could not be played.</p>
        <Button size="sm" variant="secondary" onClick={() => setSourceIndex(0)}>
          Try again
        </Button>
      </div>
    );
  }
  return (
    <video
      ref={videoRef}
      key={sourceIndex}
      src={sources[sourceIndex]}
      poster={media.urls.view}
      className="media-viewer__video"
      controls
      playsInline
      preload="metadata"
      aria-label={label}
      onPlay={onPlay}
      onPause={onStop}
      onEnded={onStop}
      onLoadedMetadata={({ currentTarget: { videoWidth, videoHeight } }) => videoWidth && onSize(videoWidth / videoHeight)}
      onError={() => {
        setSourceIndex((index) => index + 1);
        onStop();
      }}
    />
  );
}

/**
 * One photo or video with its own note and audio. In a gallery template it stays on its `wall`: the
 * template brings it closer, and this adds the panel and the gestures on top. Without a template
 * (`wall` is null) it shows the picture itself. The panel can be hidden, for nothing but the picture.
 * Render it with `key={media.id}`, so each item starts fresh.
 *
 * `music` is the background music of the memory. `onSoundChange(isPlaying)` tells when the item's own
 * audio or video is heard, which has priority over it.
 */
export function MediaViewer({ wall = null, media, index, autoPlay, isDescriptionHidden, onToggleDescription, onClose, music, onSoundChange }) {
  const viewport = useViewportSize();
  const areaRef = useRef(null);
  const dialogRef = useRef(null);
  const videoRef = useRef(null);
  const audioRef = useRef(null);
  const sounding = useRef(new Set()); // 'audio', 'video'
  const reportSound = (name, isPlaying) => {
    if (isPlaying) sounding.current.add(name);
    else sounding.current.delete(name);
    onSoundChange?.(sounding.current.size > 0);
  };
  const [aspect, setAspect] = useState(() => getAspect(media));
  const [hasArrived, setHasArrived] = useState(false);

  const { id, note, audio } = media;
  const isPhoto = media.mediaType === 'image';
  const isShown = !wall || hasArrived;
  const label = describeMedia(media, index);
  const layout = useMemo(() => getFocusLayout({ ...viewport, aspect, note, audio }), [viewport, aspect, note, audio]);
  const wholeLayout = useMemo(() => getFocusLayout({ ...viewport, aspect }), [viewport, aspect]);
  const { panel } = layout;
  const shownLayout = isDescriptionHidden ? wholeLayout : layout;
  const { picture } = shownLayout;
  const { zoom, zoomBy } = useZoomPan(areaRef, picture, {
    enabled: isPhoto,
    onTap: () => wall?.retry(id),
    onTapOutside: onClose
  });

  // The real shape wins over the stored one, which can be missing or not yet rotated
  const handleSize = useCallback((real) => {
    setAspect((stored) => (Number.isFinite(real) && Math.abs(real / stored - 1) > 0.02 ? real : stored));
  }, []);

  // Asks the template to bring the item here, and again when the window or the panel changes
  const usedViewport = useRef(viewport);
  const isFirst = useRef(true);
  useLayoutEffect(() => {
    if (!wall) return undefined;
    let isCurrent = true;
    const instantly = usedViewport.current !== viewport || (isFirst.current && !autoPlay);
    usedViewport.current = viewport;
    isFirst.current = false;
    wall.focus(id, shownLayout, { instantly, onAspect: handleSize }).then(() => isCurrent && setHasArrived(true));
    return () => {
      isCurrent = false;
    };
  }, [wall, id, shownLayout, viewport, autoPlay, handleSize]);
  useEffect(() => wall?.zoom(zoom), [wall, zoom]);

  useEffect(() => {
    dialogRef.current?.focus({ preventScroll: true });
  }, []);
  // Closing the item in the middle of its audio also ends it
  useEffect(() => () => onSoundChange?.(false), [onSoundChange]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
      if (!isPhoto || event.target.closest?.('input')) return;
      if (event.key === '+' || event.key === '=') zoomBy(ZOOM_STEP);
      if (event.key === '-') zoomBy(1 / ZOOM_STEP);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPhoto, onClose, zoomBy]);

  return (
    <div ref={dialogRef} tabIndex={-1} className={`media-viewer ${wall ? '' : 'media-viewer--plain'}`} role="dialog" aria-modal="true" aria-label={label}>
      <div
        ref={areaRef}
        className={`media-viewer__area ${isPhoto ? 'media-viewer__area--photo' : ''}`}
        onClick={isPhoto ? undefined : (event) => event.target === event.currentTarget && onClose()}
      >
        <div
          className={`media-viewer__stage ${zoom.scale > 1 ? 'media-viewer__stage--zoomed' : ''}`}
          // Not `transform`: the app switches that off for people who prefer less motion
          style={{ ...picture, translate: `${zoom.x}px ${zoom.y}px`, scale: String(zoom.scale) }}
          role={wall && isPhoto ? 'img' : undefined}
          aria-label={wall && isPhoto ? label : undefined}
        >
          {!wall && isPhoto && (
            <Photo media={media} label={label} needsOriginal={zoom.scale >= ORIGINAL_FROM_SCALE} onSize={handleSize} />
          )}
          {isShown && !isPhoto && (
            <Video
              media={media}
              label={label}
              videoRef={videoRef}
              autoPlay={autoPlay}
              onPlay={() => {
                audioRef.current?.pause();
                reportSound('video', true);
              }}
              onStop={() => reportSound('video', false)}
              onSize={handleSize}
            />
          )}
        </div>
      </div>

      <GalleryBar
        backLabel="Back to the gallery"
        onBack={onClose}
        music={music}
        description={panel && { isHidden: isDescriptionHidden, onToggle: onToggleDescription }}
      />

      {panel && isShown && (
        <aside
          // Only out of sight when it is hidden or in the way while zoomed in: the audio goes on
          className={`media-viewer__panel ${isDescriptionHidden || zoom.scale > 1 ? 'media-viewer__panel--hidden' : ''}`}
          style={{ left: panel.left, top: panel.top, width: panel.width, maxHeight: panel.maxHeight }}
          aria-label="Note and audio"
        >
          {note && <p className="media-viewer__note">{note}</p>}
          {audio && (
            <AudioPlayer
              key={audio.url}
              src={audio.url}
              title={audio.originalFileName}
              audioRef={audioRef}
              onPlay={() => {
                videoRef.current?.pause();
                reportSound('audio', true);
              }}
              onStop={() => reportSound('audio', false)}
            />
          )}
        </aside>
      )}
    </div>
  );
}
