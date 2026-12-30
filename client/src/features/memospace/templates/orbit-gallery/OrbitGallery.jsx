import { useCallback, useEffect, useRef, useState } from 'react';
import { countItems, describeMedia } from '../../utils/format.js';
import { createKeyHandler, StageControls } from '../shared/StageControls.jsx';
import { useLoadAll } from '../shared/useLoadAll.js';
import { useStageGestures } from '../shared/useStageGestures.js';
import { OrbitNode } from './OrbitNode.jsx';
import { OrbitStage } from './orbit-stage.js';

const ORIGINAL_FROM_SCALE = 2; // the full-size file is only loaded when it can be seen
const HINT = {
  mouse: 'Drag to look around. Scroll to zoom. Click a photo to open it.',
  touch: 'Drag, pinch to zoom, tap a photo.'
};

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/**
 * The Orbit Gallery template: every photo and video around a central point, and connected to it.
 * See `templates/registry.js` for what every template receives.
 */
export function OrbitGallery({ memory, media, total, hasMore, onLoadMore, openId, onOpen, onReady, onMediaError }) {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const hubRef = useRef(null);
  const orbitRef = useRef(null);
  const elements = useRef(new Map());
  const failedUrls = useRef(new Set());
  const wasOpen = useRef(false);
  const [settled, setSettled] = useState({ sharpIds: [], videoId: null });
  const [attempts, setAttempts] = useState({ count: 0, failed: [] });
  const [needsOriginal, setNeedsOriginal] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [hasMoved, setHasMoved] = useState(false);

  const latest = useRef({});
  latest.current = { media, openId, onOpen, onReady, onMediaError };

  /** If a picture failed to load, tapping it tries again. Returns whether that happened. */
  const retry = useCallback((id) => {
    const url = latest.current.media.find((item) => item.id === id)?.urls.thumb;
    if (!failedUrls.current.has(url)) return false;
    failedUrls.current.clear();
    setAttempts(({ count }) => ({ count: count + 1, failed: [] }));
    return true;
  }, []);
  const open = useCallback(
    (id) => {
      if (!latest.current.openId && !retry(id)) latest.current.onOpen(id);
    },
    [retry]
  );

  useEffect(() => {
    const reduceMotion = prefersReducedMotion();
    const canPlay = !reduceMotion && !navigator.connection?.saveData;
    const orbit = new OrbitStage({
      canvas: canvasRef.current,
      hub: hubRef.current,
      elements: elements.current,
      reduceMotion,
      onSettle: (state) => setSettled(canPlay ? state : { ...state, videoId: null })
    });
    orbitRef.current = orbit;
    latest.current.onReady({
      focus: (id, layout, options) => orbit.focus(id, layout, options),
      zoom: (zoom) => {
        orbit.setZoom(zoom);
        if (zoom.scale >= ORIGINAL_FROM_SCALE) setNeedsOriginal(true);
      },
      retry
    });
    const resize = () => orbit.resize(stageRef.current.clientWidth, stageRef.current.clientHeight);
    const observer = new ResizeObserver(resize);
    observer.observe(stageRef.current);
    resize();
    return () => {
      observer.disconnect();
      latest.current.onReady(null);
      orbit.dispose();
      orbitRef.current = null;
    };
  }, [retry]);

  useEffect(() => {
    orbitRef.current?.setMedia(media);
  }, [media]);
  useLoadAll({ count: media.length, hasMore, onLoadMore });

  // The viewer opens an item through `onReady`; the way back starts here
  useEffect(() => {
    if (wasOpen.current && !openId) {
      orbitRef.current?.releaseFocus();
      setNeedsOriginal(false);
      stageRef.current.focus({ preventScroll: true });
    }
    if (openId) setCurrentIndex(latest.current.media.findIndex(({ id }) => id === openId));
    wasOpen.current = Boolean(openId);
  }, [openId]);

  const act = (action) => {
    setHasMoved(true);
    if (orbitRef.current) action(orbitRef.current);
  };
  useStageGestures(stageRef, {
    onDrag: (dx, dy) => act((orbit) => orbit.panBy(dx, dy)),
    onRelease: (x, y) => act((orbit) => orbit.fling(x, y)),
    onZoom: (factor, point) => act((orbit) => orbit.zoomBy(factor, point)),
    onPinchMove: (dx, dy) => act((orbit) => orbit.panBy(dx, dy)),
    onTap: (point) => {
      const id = orbitRef.current?.pick(point);
      if (id) open(id);
    },
    onHover: (point) => Boolean(orbitRef.current?.hover(point))
  });

  const goTo = (index) => {
    const next = Math.max(0, Math.min(media.length - 1, index));
    setCurrentIndex(next);
    act((orbit) => orbit.goTo(next));
  };
  const goHome = () => {
    setCurrentIndex(-1);
    act((orbit) => orbit.goHome());
  };
  const zoomBy = (factor) => act((orbit) => orbit.zoomBy(factor));

  const handleElement = useCallback((id, element) => {
    if (element) elements.current.set(id, element);
    else elements.current.delete(id);
  }, []);
  const handleAspect = useCallback((id, aspect) => orbitRef.current?.setAspect(id, aspect), []);
  const handleFailed = useCallback((id) => {
    const url = latest.current.media.find((item) => item.id === id)?.urls.thumb;
    failedUrls.current.add(url);
    setAttempts((previous) => ({ ...previous, failed: [...previous.failed, url] }));
    latest.current.onMediaError();
  }, []);

  return (
    <div className="gallery-stage orbit-gallery" aria-hidden={openId ? true : undefined}>
      <div
        ref={stageRef}
        className="gallery-stage__surface orbit-gallery__stage"
        tabIndex={openId ? -1 : 0}
        role="group"
        aria-label={`${memory.title}, orbit gallery. Use the arrow keys to go from photo to photo and Enter to open.`}
        onKeyDown={createKeyHandler({
          index: currentIndex,
          count: media.length,
          onGoTo: goTo,
          onOpenCurrent: () => media[currentIndex] && open(media[currentIndex].id),
          onZoom: zoomBy,
          onHome: goHome
        })}
      >
        <canvas ref={canvasRef} className="orbit-gallery__lines" aria-hidden="true" />
        {media.map((item, index) => (
          <OrbitNode
            key={item.id}
            media={item}
            label={describeMedia(item, index)}
            isSharp={settled.sharpIds.includes(item.id)}
            isOpen={item.id === openId}
            needsOriginal={needsOriginal && item.id === openId}
            isPlaying={!openId && item.id === settled.videoId}
            hasFailed={attempts.failed.includes(item.urls.thumb)}
            attempt={attempts.count}
            onElement={handleElement}
            onAspect={handleAspect}
            onFailed={handleFailed}
            onActivate={open}
          />
        ))}
        <div ref={hubRef} className="orbit-gallery__hub">
          <span className="orbit-gallery__point" />
          <p className="orbit-gallery__label">
            <strong>{memory.title}</strong>
            <span>{countItems(total)}</span>
          </p>
        </div>
      </div>
      {!openId && (
        <StageControls
          media={media}
          total={total}
          index={currentIndex}
          hint={hasMoved ? null : HINT}
          homeLabel="Show all photos"
          onGoTo={goTo}
          onOpen={open}
          onZoom={zoomBy}
          onHome={goHome}
        />
      )}
    </div>
  );
}
