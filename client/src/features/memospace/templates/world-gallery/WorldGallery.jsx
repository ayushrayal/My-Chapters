import { useCallback, useEffect, useRef, useState } from 'react';
import { describeMedia } from '../../utils/format.js';
import { createKeyHandler, StageControls } from '../shared/StageControls.jsx';
import { useLoadAll } from '../shared/useLoadAll.js';
import { useStageGestures } from '../shared/useStageGestures.js';
import { WorldScene } from './world-scene.js';

const CONTEXT_RESTORE_MS = 2500;
const HINT = {
  mouse: 'Drag to look around. Scroll to zoom. Click a photo to open it.',
  touch: 'Drag, pinch to zoom, tap a photo.'
};

const matches = (query) => window.matchMedia?.(query).matches ?? false;

/**
 * The 3D World Gallery template: a floating park whose walls carry the photos and videos.
 * See `templates/registry.js` for what every template receives.
 */
export function WorldGallery({ memory, media, total, hasMore, onLoadMore, openId, onOpen, onReady, onMediaError, onUnavailable }) {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const tooltipRef = useRef(null);
  const sceneRef = useRef(null);
  const wasOpen = useRef(false);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [hoveredId, setHoveredId] = useState(null);
  const [hasMoved, setHasMoved] = useState(false);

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
    if (openId) {
      setCurrentIndex(latest.current.media.findIndex(({ id }) => id === openId));
      setHoveredId(null);
    }
    wasOpen.current = Boolean(openId);
  }, [openId]);

  const act = (action) => {
    setHasMoved(true);
    if (sceneRef.current) action(sceneRef.current);
  };
  useStageGestures(stageRef, {
    onDrag: (dx, dy, isSecondary) => act((scene) => scene.dragBy(dx, dy, isSecondary)),
    onRelease: (x, y, isSecondary) => act((scene) => scene.fling(x, y, isSecondary)),
    onZoom: (factor, point) => act((scene) => scene.zoomBy(factor, point)),
    onPinchMove: (dx, dy) => act((scene) => scene.dragBy(dx, dy, true)),
    onTap: (point) => {
      const id = sceneRef.current?.pick(point);
      if (id) open(id);
    },
    onHover: (point) => {
      const id = sceneRef.current?.hover(point) ?? null;
      setHoveredId(id);
      if (id) tooltipRef.current.style.translate = `${Math.min(point.x + 16, window.innerWidth - 260)}px ${point.y + 18}px`;
      return Boolean(id);
    }
  });

  const goTo = (index) => {
    const next = Math.max(0, Math.min(media.length - 1, index));
    setCurrentIndex(next);
    act((scene) => scene.goTo(next));
  };
  const goHome = () => {
    setCurrentIndex(-1);
    act((scene) => scene.goHome());
  };
  const zoomBy = (factor) => act((scene) => scene.zoomBy(factor));
  const hoveredIndex = hoveredId ? media.findIndex(({ id }) => id === hoveredId) : -1;

  return (
    <div className="gallery-stage world-gallery" aria-hidden={openId ? true : undefined}>
      <div
        ref={stageRef}
        className="gallery-stage__surface"
        tabIndex={openId ? -1 : 0}
        role="group"
        aria-label={`${memory.title}, 3D world gallery. Use the arrow keys to go from photo to photo and Enter to open.`}
        onKeyDown={createKeyHandler({
          index: currentIndex,
          count: media.length,
          onGoTo: goTo,
          onOpenCurrent: () => media[currentIndex] && open(media[currentIndex].id),
          onZoom: zoomBy,
          onHome: goHome
        })}
      >
        <canvas ref={canvasRef} className="world-gallery__canvas" aria-hidden="true" />
      </div>
      <p ref={tooltipRef} className="world-gallery__tooltip" hidden={hoveredIndex < 0 || Boolean(openId)}>
        {hoveredIndex >= 0 && describeMedia(media[hoveredIndex], hoveredIndex)}
      </p>
      {!openId && (
        <StageControls
          media={media}
          total={total}
          index={currentIndex}
          hint={hasMoved ? null : HINT}
          homeLabel="Show the whole world"
          onGoTo={goTo}
          onOpen={open}
          onZoom={zoomBy}
          onHome={goHome}
        />
      )}
    </div>
  );
}
