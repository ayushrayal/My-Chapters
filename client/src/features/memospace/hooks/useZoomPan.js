import { useCallback, useEffect, useRef, useState } from 'react';
import { NO_ZOOM, pan, zoomTo } from '../utils/zoom.js';

const TAP_TOLERANCE = 8;
const DOUBLE_TAP_MS = 300;
const CENTER = { x: 0, y: 0 };

/**
 * Mouse wheel, double click, drag, pinch and double tap for one picture.
 * @param {React.RefObject<HTMLElement>} areaRef - Receives the gestures
 * @param {{ left: number, top: number, width: number, height: number }} stage - The unzoomed picture
 * @param {{ enabled: boolean, onTap: () => void, onTapOutside: () => void }} options
 */
export function useZoomPan(areaRef, stage, { enabled, onTap, onTapOutside }) {
  const [zoom, setZoom] = useState(NO_ZOOM);
  const latest = useRef({});
  latest.current = { stage, zoom, onTap, onTapOutside };

  const zoomBy = useCallback((factor, point = CENTER) => {
    setZoom((state) => zoomTo(state, state.scale * factor, point, latest.current.stage));
  }, []);
  const reset = useCallback(() => setZoom(NO_ZOOM), []);

  useEffect(() => {
    const area = areaRef.current;
    if (!area || !enabled) return undefined;
    const pointers = new Map();
    let moved = false;
    let lastTap = 0;

    const toPoint = ({ x, y }) => {
      const { left, top, width, height } = latest.current.stage;
      const bounds = area.getBoundingClientRect();
      return { x: x - bounds.left - left - width / 2, y: y - bounds.top - top - height / 2 };
    };
    const isOnPicture = (point) => {
      const { stage: picture, zoom: state } = latest.current;
      return (
        Math.abs(point.x - state.x) <= (picture.width * state.scale) / 2 && Math.abs(point.y - state.y) <= (picture.height * state.scale) / 2
      );
    };
    const toggleZoom = (point) =>
      setZoom((state) => (state.scale > 1 ? NO_ZOOM : zoomTo(state, 2.5, point, latest.current.stage)));

    const handleWheel = (event) => {
      event.preventDefault();
      // Trackpad pinches arrive as wheel events with the Ctrl key set and small steps
      zoomBy(Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0018)), toPoint({ x: event.clientX, y: event.clientY }));
    };
    const handleDown = (event) => {
      if (event.button !== 0) return;
      area.setPointerCapture(event.pointerId);
      if (pointers.size === 0) moved = false;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY });
    };
    const handleMove = (event) => {
      const pointer = pointers.get(event.pointerId);
      if (!pointer) return;
      const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
      const before = { ...pointer };
      Object.assign(pointer, { x: event.clientX, y: event.clientY });
      if (Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) > TAP_TOLERANCE) moved = true;

      if (other) {
        const distance = (a) => Math.hypot(a.x - other.x, a.y - other.y);
        const middle = (a) => ({ x: (a.x + other.x) / 2, y: (a.y + other.y) / 2 });
        const from = middle(before);
        const to = middle(pointer);
        const factor = distance(pointer) / Math.max(1, distance(before));
        setZoom((state) => {
          const { stage: picture } = latest.current;
          return pan(zoomTo(state, state.scale * factor, toPoint(to), picture), to.x - from.x, to.y - from.y, picture);
        });
      } else if (moved) {
        setZoom((state) => pan(state, pointer.x - before.x, pointer.y - before.y, latest.current.stage));
      }
    };
    const handleUp = (event) => {
      if (!pointers.delete(event.pointerId) || pointers.size > 0 || moved || event.type === 'pointercancel') return;
      const point = toPoint({ x: event.clientX, y: event.clientY });
      if (!isOnPicture(point)) {
        latest.current.onTapOutside();
        return;
      }
      latest.current.onTap?.();
      if (event.timeStamp - lastTap < DOUBLE_TAP_MS) {
        toggleZoom(point);
        lastTap = 0;
      } else {
        lastTap = event.timeStamp;
      }
    };

    area.addEventListener('wheel', handleWheel, { passive: false });
    area.addEventListener('pointerdown', handleDown);
    area.addEventListener('pointermove', handleMove);
    area.addEventListener('pointerup', handleUp);
    area.addEventListener('pointercancel', handleUp);
    return () => {
      area.removeEventListener('wheel', handleWheel);
      area.removeEventListener('pointerdown', handleDown);
      area.removeEventListener('pointermove', handleMove);
      area.removeEventListener('pointerup', handleUp);
      area.removeEventListener('pointercancel', handleUp);
    };
  }, [areaRef, enabled, zoomBy]);

  return { zoom, zoomBy, reset };
}
