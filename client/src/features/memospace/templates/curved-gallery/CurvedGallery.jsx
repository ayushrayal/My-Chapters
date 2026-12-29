import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '../../../../components/common/Icons.jsx';
import { IconButton } from '../../../../components/common/IconButton.jsx';
import { Loader } from '../../../../components/common/Loader.jsx';
import { countItems, describeMedia, formatTravelDate } from '../../utils/format.js';
import { GalleryScene } from './gallery-scene.js';

const CLICK_TOLERANCE = 8; // pixels a finger may move during a tap
const LOAD_MORE_WITHIN = 20;
const CONTEXT_RESTORE_MS = 2500;
const HEADING_FONTS = ['800 80px "Plus Jakarta Sans"', '600 40px Inter'];

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function wheelPixels(event) {
  const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
  const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? 600 : 1;
  return Math.max(-400, Math.min(400, delta * unit));
}

/**
 * The Curved Gallery template. See `templates/registry.js` for what every template receives.
 */
export function CurvedGallery({ memory, media, total, hasMore, onLoadMore, openId, onOpen, onReady, onMediaError, onUnavailable }) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const sceneRef = useRef(null);
  const wasOpen = useRef(false);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [hasMoved, setHasMoved] = useState(false);
  const isEmpty = media.length === 0;

  // Handlers read the latest props without setting up the scene again
  const latest = useRef({});
  latest.current = { onOpen, onReady, onMediaError, onUnavailable, isOpen: Boolean(openId) };

  const open = useCallback((id) => {
    const scene = sceneRef.current;
    // Tapping a picture that failed to load tries it again instead
    if (scene && !latest.current.isOpen && !scene.retry(id)) latest.current.onOpen(id);
  }, []);

  // --- Scene life cycle ---
  useEffect(() => {
    let scene;
    try {
      const reduceMotion = prefersReducedMotion();
      scene = new GalleryScene(canvasRef.current, {
        reduceMotion,
        allowVideo: !reduceMotion && !navigator.connection?.saveData,
        onCurrentChange: setCurrentIndex,
        onLoadFailed: () => latest.current.onMediaError()
      });
    } catch (error) {
      console.warn('[MemoSpace] The 3D gallery could not start:', error);
      latest.current.onUnavailable();
      return undefined;
    }
    sceneRef.current = scene;
    latest.current.onReady({
      focus: (id, layout, options) => scene.focusPicture(id, layout, options),
      zoom: (zoom) => scene.setZoom(zoom),
      retry: (id) => scene.retry(id)
    });

    const container = containerRef.current;
    const resize = () => scene.resize(container.clientWidth, container.clientHeight);
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();

    // A phone may take the graphics memory away in the background. Three.js restores itself if the
    // browser gives it back; otherwise the visitor gets the list.
    let restoreTimer;
    const canvas = canvasRef.current;
    const handleLost = () => {
      restoreTimer = setTimeout(() => latest.current.onUnavailable(), CONTEXT_RESTORE_MS);
    };
    const handleRestored = () => {
      clearTimeout(restoreTimer);
      scene.invalidate();
    };
    const handleVisibility = () => scene.setPaused(document.hidden);
    canvas.addEventListener('webglcontextlost', handleLost);
    canvas.addEventListener('webglcontextrestored', handleRestored);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearTimeout(restoreTimer);
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', handleLost);
      canvas.removeEventListener('webglcontextrestored', handleRestored);
      document.removeEventListener('visibilitychange', handleVisibility);
      latest.current.onReady(null);
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.setMedia(media);
  }, [media]);

  useEffect(() => {
    let isCurrent = true;
    const show = () =>
      isCurrent &&
      sceneRef.current?.setMemory({
        title: memory.title,
        description: memory.description,
        date: memory.travelDate ? formatTravelDate(memory.travelDate) : '',
        count: countItems(memory.mediaCount)
      });
    show();
    // The panel is drawn on a canvas, so it needs the web fonts to be there
    Promise.all(HEADING_FONTS.map((font) => document.fonts?.load(font))).then(show, () => {});
    return () => {
      isCurrent = false;
    };
  }, [memory.title, memory.description, memory.travelDate, memory.mediaCount]);

  useEffect(() => {
    if (hasMore && currentIndex >= media.length - LOAD_MORE_WITHIN) onLoadMore();
  }, [hasMore, currentIndex, media.length, onLoadMore]);

  // The viewer opens an item through `onReady`; the way back starts here
  useEffect(() => {
    if (wasOpen.current && !openId) {
      sceneRef.current?.releaseFocus();
      containerRef.current.focus({ preventScroll: true });
    }
    wasOpen.current = Boolean(openId);
  }, [openId]);

  // --- Input ---
  useEffect(() => {
    const container = containerRef.current;
    let drag = null;

    const position = (event) => {
      const bounds = container.getBoundingClientRect();
      return [event.clientX - bounds.left, event.clientY - bounds.top];
    };

    const handleWheel = (event) => {
      event.preventDefault();
      setHasMoved(true);
      sceneRef.current?.scrollBy(wheelPixels(event), 'walk');
    };

    const handleDown = (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      container.setPointerCapture(event.pointerId);
      drag = { x: event.clientX, y: event.clientY, time: event.timeStamp, axis: null, velocity: 0 };
    };

    const handleMove = (event) => {
      const scene = sceneRef.current;
      if (!scene || !event.isPrimary) return;
      if (!drag) {
        if (event.pointerType === 'mouse') {
          const id = scene.pick(...position(event));
          scene.hover(id);
          container.classList.toggle('curved-gallery--pointing', Boolean(id));
        }
        return;
      }
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.axis) {
        if (Math.hypot(dx, dy) < CLICK_TOLERANCE) return;
        drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        scene.hover(null);
        container.classList.add('curved-gallery--dragging');
        setHasMoved(true);
      }
      // Swiping up or dragging left walks on, like scrolling down
      const distance = -(drag.axis === 'x' ? dx : dy);
      const elapsed = Math.max(1, event.timeStamp - drag.time);
      drag.velocity = drag.velocity * 0.6 + (distance / elapsed) * 1000 * 0.4;
      Object.assign(drag, { x: event.clientX, y: event.clientY, time: event.timeStamp });
      scene.scrollBy(distance, 'drag');
    };

    const handleUp = (event) => {
      if (!drag || !event.isPrimary) return;
      const { axis, velocity, time } = drag;
      drag = null;
      container.classList.remove('curved-gallery--dragging');
      const scene = sceneRef.current;
      if (!scene) return;
      if (event.type === 'pointercancel') {
        scene.release();
      } else if (axis) {
        scene.release(event.timeStamp - time < 80 ? velocity : 0);
      } else {
        const id = scene.pick(...position(event));
        if (id) open(id);
      }
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    container.addEventListener('pointerdown', handleDown);
    container.addEventListener('pointermove', handleMove);
    container.addEventListener('pointerup', handleUp);
    container.addEventListener('pointercancel', handleUp);
    return () => {
      container.removeEventListener('wheel', handleWheel);
      container.removeEventListener('pointerdown', handleDown);
      container.removeEventListener('pointermove', handleMove);
      container.removeEventListener('pointerup', handleUp);
      container.removeEventListener('pointercancel', handleUp);
    };
  }, [open]);

  const goTo = (index) => {
    setHasMoved(true);
    sceneRef.current?.goTo(Math.max(0, Math.min(media.length - 1, index)));
  };

  const handleKeyDown = (event) => {
    if (event.target !== event.currentTarget) return;
    const actions = {
      ArrowRight: () => goTo(currentIndex + 1),
      ArrowDown: () => goTo(currentIndex + 1),
      ArrowLeft: () => goTo(currentIndex - 1),
      ArrowUp: () => goTo(currentIndex - 1),
      Home: () => goTo(0),
      End: () => goTo(media.length - 1),
      Enter: () => nearest && open(nearest.id)
    };
    if (!actions[event.key]) return;
    event.preventDefault();
    actions[event.key]();
  };

  // -1 is the title board, before the first picture
  const nearestIndex = Math.max(0, currentIndex);
  const nearest = media[nearestIndex];

  return (
    <div className="curved-gallery" aria-hidden={openId ? true : undefined}>
      <div
        ref={containerRef}
        className="curved-gallery__stage"
        tabIndex={openId ? -1 : 0}
        role="group"
        aria-label={`${memory.title}, curved gallery. Use the arrow keys to walk and Enter to open.`}
        onKeyDown={handleKeyDown}
      >
        <canvas ref={canvasRef} className="curved-gallery__canvas" aria-hidden="true" />
      </div>

      {isEmpty && (
        <div className="curved-gallery__loading">
          <Loader text="Hanging your photos..." />
        </div>
      )}

      {!isEmpty && !openId && (
        <>
          {!hasMoved && (
            <p className="curved-gallery__hint">
              <span className="curved-gallery__hint-mouse">Scroll or drag to walk. Click a photo to look closer.</span>
              <span className="curved-gallery__hint-touch">Swipe up to walk. Tap a photo to look closer.</span>
            </p>
          )}
          <div className="curved-gallery__controls">
            <IconButton ariaLabel="Previous" onClick={() => goTo(currentIndex - 1)} disabled={currentIndex <= 0}>
              <ChevronLeftIcon size={20} />
            </IconButton>
            <button
              type="button"
              className="curved-gallery__counter"
              onClick={() => open(nearest.id)}
              aria-label={`Open ${describeMedia(nearest, nearestIndex)}`}
            >
              {nearestIndex + 1} / {total}
            </button>
            <IconButton ariaLabel="Next" onClick={() => goTo(currentIndex + 1)} disabled={currentIndex >= media.length - 1}>
              <ChevronRightIcon size={20} />
            </IconButton>
          </div>
        </>
      )}
    </div>
  );
}
