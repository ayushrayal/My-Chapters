import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { IconButton } from '../../../components/common/IconButton.jsx';
import { ChevronLeftIcon, ChevronRightIcon, EditIcon } from '../../../components/common/Icons.jsx';
import { useZoomPan } from '../hooks/useZoomPan.js';
import { describeMedia } from '../utils/format.js';
import { getAspect, getStageRect, getViewerInsets, hasDetails } from '../utils/viewer-stage.js';
import { AudioIcon, ZoomInIcon, ZoomOutIcon } from './MemoIcons.jsx';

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
function Video({ media, label, videoRef, autoPlay, onPlay, onSize }) {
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
      onLoadedMetadata={({ currentTarget: { videoWidth, videoHeight } }) => videoWidth && onSize(videoWidth / videoHeight)}
      onError={() => setSourceIndex((index) => index + 1)}
    />
  );
}

/**
 * Full screen view of one photo or video with its own note and audio.
 * Render it with `key={media.id}`, so each item starts fresh.
 */
export function MediaViewer({ media, index, total, autoPlay, isEditing, onPrevious, onNext, onClose, onEdit }) {
  const viewport = useViewportSize();
  const areaRef = useRef(null);
  const closeRef = useRef(null);
  const videoRef = useRef(null);
  const audioRef = useRef(null);
  const [aspect, setAspect] = useState(() => getAspect(media));

  const isPhoto = media.mediaType === 'image';
  const showDetails = hasDetails(media);
  const label = describeMedia(media, index);
  const insets = getViewerInsets(viewport.viewportWidth, viewport.viewportHeight, showDetails);
  const stage = getStageRect({ ...viewport, aspect, hasDetails: showDetails });
  const { zoom, zoomBy, reset } = useZoomPan(areaRef, stage, { enabled: isPhoto, onTapOutside: onClose });

  // The real shape wins over the stored one, which can be missing or not yet rotated
  const handleSize = useCallback((real) => {
    setAspect((stored) => (Number.isFinite(real) && Math.abs(real / stored - 1) > 0.02 ? real : stored));
  }, []);

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (isEditing) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
      if (event.target.closest?.('video, audio, input, textarea')) return;
      if (event.key === 'ArrowLeft') onPrevious?.();
      if (event.key === 'ArrowRight') onNext?.();
      if (isPhoto && (event.key === '+' || event.key === '=')) zoomBy(ZOOM_STEP);
      if (isPhoto && event.key === '-') zoomBy(1 / ZOOM_STEP);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isEditing, isPhoto, onClose, onPrevious, onNext, zoomBy]);

  useEffect(() => {
    if (!isEditing) return;
    videoRef.current?.pause();
    audioRef.current?.pause();
  }, [isEditing]);

  return (
    <div className="media-viewer" role="dialog" aria-modal="true" aria-label={label}>
      <div
        ref={areaRef}
        className={`media-viewer__area ${isPhoto ? 'media-viewer__area--photo' : ''}`}
        onClick={isPhoto ? undefined : (event) => event.target === event.currentTarget && onClose()}
      >
        <div
          className={`media-viewer__stage ${zoom.scale > 1 ? 'media-viewer__stage--zoomed' : ''}`}
          // Not `transform`: the app switches that off for people who prefer less motion
          style={{ ...stage, translate: `${zoom.x}px ${zoom.y}px`, scale: String(zoom.scale) }}
        >
          {isPhoto ? (
            <Photo media={media} label={label} needsOriginal={zoom.scale >= ORIGINAL_FROM_SCALE} onSize={handleSize} />
          ) : (
            <Video
              media={media}
              label={label}
              videoRef={videoRef}
              autoPlay={autoPlay}
              onPlay={() => audioRef.current?.pause()}
              onSize={handleSize}
            />
          )}
        </div>
      </div>

      <header className="media-viewer__bar">
        <button ref={closeRef} type="button" className="btn btn--secondary btn--md media-viewer__back" onClick={onClose}>
          <ChevronLeftIcon size={18} />
          Gallery
        </button>
        <span className="media-viewer__position">
          {index + 1} / {total}
        </span>
        <div className="media-viewer__tools">
          {isPhoto && (
            <>
              <IconButton ariaLabel="Zoom out" onClick={() => zoomBy(1 / ZOOM_STEP)} disabled={zoom.scale <= 1}>
                <ZoomOutIcon />
              </IconButton>
              <IconButton ariaLabel="Zoom in" onClick={() => zoomBy(ZOOM_STEP)}>
                <ZoomInIcon />
              </IconButton>
              {zoom.scale > 1 && (
                <Button variant="secondary" className="media-viewer__reset" onClick={reset}>
                  Reset
                </Button>
              )}
            </>
          )}
          <IconButton ariaLabel={showDetails ? 'Edit note and audio' : 'Add a note or audio'} onClick={onEdit}>
            <EditIcon size={18} />
          </IconButton>
        </div>
      </header>

      <IconButton className="media-viewer__step media-viewer__step--previous" ariaLabel="Previous item" onClick={onPrevious} disabled={!onPrevious}>
        <ChevronLeftIcon size={20} />
      </IconButton>
      <IconButton
        className="media-viewer__step media-viewer__step--next"
        style={insets.details === 'right' && showDetails ? { right: insets.detailsWidth + 28 } : undefined}
        ariaLabel="Next item"
        onClick={onNext}
        disabled={!onNext}
      >
        <ChevronRightIcon size={20} />
      </IconButton>

      {showDetails && (
        <aside
          className={`media-viewer__details media-viewer__details--${insets.details}`}
          style={insets.details === 'right' ? { width: insets.detailsWidth } : { height: insets.bottom - 14 }}
          aria-label="Note and audio"
        >
          {media.note && <p className="media-viewer__note">{media.note}</p>}
          {media.audio && (
            <div className="media-viewer__audio">
              <p className="media-viewer__audio-name">
                <AudioIcon size={16} />
                <span>{media.audio.originalFileName || 'Audio'}</span>
              </p>
              <audio
                ref={audioRef}
                src={media.audio.url}
                controls
                preload="none"
                aria-label={`Audio: ${media.audio.originalFileName}`}
                onPlay={() => videoRef.current?.pause()}
              />
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
