import { useCallback, useEffect, useRef } from 'react';
import { useLoadAll } from '../shared/useLoadAll.js';
import { useStageGestures } from '../shared/useStageGestures.js';
import { WorldScene } from './world-scene.js';

const CONTEXT_RESTORE_MS = 2500;

// By the place of the key, so they are together on every keyboard layout
const WALK_KEYS = {
  KeyW: { forward: 1 },
  ArrowUp: { forward: 1 },
  KeyS: { forward: -1 },
  ArrowDown: { forward: -1 },
  KeyA: { side: -1 },
  KeyD: { side: 1 },
  ArrowLeft: { turn: -1 },
  ArrowRight: { turn: 1 },
  KeyE: { up: 1 },
  KeyQ: { up: -1 }
};

/** What all held keys do together, or null. */
function combineKeys(codes) {
  if (codes.size === 0) return null;
  const sum = {};
  for (const code of codes) for (const [name, value] of Object.entries(WALK_KEYS[code])) sum[name] = (sum[name] || 0) + value;
  return sum;
}

const matches = (query) => window.matchMedia?.(query).matches ?? false;

/**
 * The 3D World Gallery template: a floating park whose walls carry the photos and videos.
 * See `templates/registry.js` for what every template receives.
 */
export function WorldGallery({ memory, media, total, hasMore, onLoadMore, openId, onOpen, onReady, onMediaError, onUnavailable }) {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const sceneRef = useRef(null);
  const wasOpen = useRef(false);
  const currentIndex = useRef(-1); // of the picture the visitor went to with the keyboard

  // Handlers read the latest props without setting up the scene again
  const latest = useRef({});
  latest.current = { media, openId, onOpen, onReady, onMediaError, onUnavailable };

  const open = useCallback((id) => {
    const scene = sceneRef.current;
    // Tapping a picture that failed to load tries it again instead
    if (scene && !latest.current.openId && !scene.retry(id)) latest.current.onOpen(id);
  }, []);

  useEffect(() => {
    let scene;
    try {
      const reduceMotion = matches('(prefers-reduced-motion: reduce)');
      scene = new WorldScene(canvasRef.current, {
        isTouch: matches('(pointer: coarse)'),
        reduceMotion,
        allowVideo: !reduceMotion && !navigator.connection?.saveData,
        onLoadFailed: () => latest.current.onMediaError()
      });
    } catch (error) {
      console.warn('[MemoSpace] The 3D world could not start:', error);
      latest.current.onUnavailable();
      return undefined;
    }
    sceneRef.current = scene;
    latest.current.onReady({
      focus: (id, layout, options) => scene.focus(id, layout, options),
      zoom: (zoom) => scene.setZoom(zoom),
      retry: (id) => scene.retry(id)
    });

    const stage = stageRef.current;
    const resize = () => scene.resize(stage.clientWidth, stage.clientHeight);
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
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
      scene.restore();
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
  useLoadAll({ count: media.length, hasMore, onLoadMore });

  // The viewer opens an item through `onReady`; the way back starts here
  useEffect(() => {
    if (wasOpen.current && !openId) {
      sceneRef.current?.releaseFocus();
      stageRef.current.focus({ preventScroll: true });
    }
    if (openId) currentIndex.current = latest.current.media.findIndex(({ id }) => id === openId);
    wasOpen.current = Boolean(openId);
  }, [openId]);

  useStageGestures(stageRef, {
    onDrag: (dx, dy, isSecondary) => sceneRef.current?.dragBy(dx, dy, isSecondary),
    onRelease: (x, y, isSecondary) => sceneRef.current?.fling(x, y, isSecondary),
    onZoom: (factor, point) => sceneRef.current?.zoomBy(factor, point),
    onPinchMove: (dx, dy) => sceneRef.current?.dragBy(dx, dy, true),
    onSwipe: (dx) => sceneRef.current?.dragBy(dx, 0),
    onTap: (point) => {
      const id = sceneRef.current?.pick(point);
      if (id) open(id);
    },
    onDoubleTap: (point) => {
      if (!latest.current.openId && !sceneRef.current?.pick(point)) sceneRef.current?.goToPoint(point);
    },
    onHover: (point) => Boolean(sceneRef.current?.hover(point))
  });

  // The keyboard walks through the park as in a game
  useEffect(() => {
    if (openId) return undefined;
    const held = new Set();
    const goTo = (step) => {
      const last = latest.current.media.length - 1;
      currentIndex.current = Math.max(0, Math.min(last, currentIndex.current + step));
      sceneRef.current?.goTo(currentIndex.current);
    };
    const actions = {
      KeyN: () => goTo(1),
      KeyP: () => goTo(-1),
      Digit0: () => sceneRef.current?.goHome(),
      Home: () => sceneRef.current?.goHome(),
      Enter: () => {
        const id = sceneRef.current?.pickCentral();
        if (id) open(id);
      }
    };
    const handleKeyDown = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('a, button, input, textarea')) return;
      if (WALK_KEYS[event.code]) {
        event.preventDefault();
        if (event.repeat) return;
        held.add(event.code);
        sceneRef.current?.setKeys(combineKeys(held));
      } else if (actions[event.code] && !event.repeat) {
        event.preventDefault();
        actions[event.code]();
      }
    };
    const release = (codes) => {
      codes.forEach((code) => held.delete(code));
      sceneRef.current?.setKeys(combineKeys(held));
    };
    const handleKeyUp = (event) => held.has(event.code) && release([event.code]);
    const handleBlur = () => held.size > 0 && release([...held]);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      handleBlur();
    };
  }, [openId, open]);

  return (
    <div className="gallery-stage world-gallery" aria-hidden={openId ? true : undefined}>
      <div
        ref={stageRef}
        className="gallery-stage__surface"
        tabIndex={openId ? -1 : 0}
        role="group"
        aria-label={`${memory.title}, 3D world gallery with ${total} photos and videos. Use the arrow keys to walk, N and P to go from photo to photo, and Enter to open.`}
      >
        <canvas ref={canvasRef} className="world-gallery__canvas" aria-hidden="true" />
      </div>
    </div>
  );
}
