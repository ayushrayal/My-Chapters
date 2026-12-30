import { useEffect, useRef } from 'react';

const TAP_TOLERANCE = { mouse: 5, touch: 10 }; // pixels a pointer may move during a tap
const DOUBLE_TAP = { ms: 350, distance: 30 };
const FLING_WITHIN_MS = 80;
const MAX_VELOCITY = 2200; // pixels per second

const limitVelocity = (value) => Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, value));

const wheelPixels = (delta, mode) => delta * (mode === 1 ? 32 : mode === 2 ? 600 : 1);

/**
 * How much a mouse wheel or two fingers on a touchpad enlarge. A touchpad sends many small steps,
 * and even smaller ones for a pinch, which arrives with the Ctrl key set.
 */
export function wheelFactor(event) {
  const delta = wheelPixels(event.deltaY, event.deltaMode) * (event.ctrlKey ? 5 : 1);
  return Math.exp(-Math.max(-240, Math.min(240, delta)) * 0.0028);
}

/**
 * Mouse and touch input for a gallery that is dragged and zoomed. All points are relative to the
 * element. A press only becomes a drag after a few pixels, so it never also opens a picture.
 *
 * @param {React.RefObject<HTMLElement>} ref
 * @param {{
 *   onDrag(dx, dy, isSecondary): void,   - isSecondary: right or middle button, or Shift
 *   onRelease(velocityX, velocityY, isSecondary): void, - in pixels per second
 *   onZoom(factor, point): void,
 *   onPinchMove(dx, dy): void,           - two fingers moved together
 *   onSwipe(dx): void,                   - two fingers sideways on a touchpad, in pixels
 *   onTap(point): void,
 *   onDoubleTap(point): void,            - in the same place, after `onTap` for each
 *   onHover(point | null): boolean       - returns whether something can be clicked there
 * }} handlers
 */
export function useStageGestures(ref, handlers) {
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    const element = ref.current;
    const pointers = new Map();
    let press = null; // since the first pointer went down
    let lastTap = null;

    const toPoint = ({ clientX, clientY }) => {
      const bounds = element.getBoundingClientRect();
      return { x: clientX - bounds.left, y: clientY - bounds.top };
    };
    const setCursor = (name) => {
      if (name) element.dataset.cursor = name;
      else delete element.dataset.cursor;
    };

    const handleWheel = (event) => {
      event.preventDefault();
      const isSideways = !event.ctrlKey && Math.abs(event.deltaX) > Math.abs(event.deltaY);
      if (isSideways) latest.current.onSwipe(-wheelPixels(event.deltaX, event.deltaMode));
      else latest.current.onZoom(wheelFactor(event), toPoint(event));
    };

    const handleDown = (event) => {
      if (event.pointerType === 'mouse' && event.button > 2) return;
      element.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, toPoint(event));
      if (pointers.size === 1) {
        press = {
          start: toPoint(event),
          isDrag: false,
          wasPinched: false,
          isSecondary: event.button > 0 || event.shiftKey,
          tolerance: TAP_TOLERANCE[event.pointerType] ?? TAP_TOLERANCE.touch,
          time: event.timeStamp,
          velocity: { x: 0, y: 0 }
        };
      } else if (press) {
        press.wasPinched = true;
      }
    };

    const handleMove = (event) => {
      const before = pointers.get(event.pointerId);
      const point = toPoint(event);
      if (!before || !press) {
        if (event.pointerType === 'mouse' && pointers.size === 0) setCursor(latest.current.onHover(point) ? 'pointing' : '');
        return;
      }

      if (pointers.size > 1) {
        const [, other] = [...pointers].find(([id]) => id !== event.pointerId);
        pointers.set(event.pointerId, point);
        const distance = (from) => Math.hypot(from.x - other.x, from.y - other.y);
        const middle = { x: (point.x + other.x) / 2, y: (point.y + other.y) / 2 };
        latest.current.onZoom(distance(point) / Math.max(1, distance(before)), middle);
        latest.current.onPinchMove((point.x - before.x) / 2, (point.y - before.y) / 2);
        return;
      }

      if (!press.isDrag) {
        if (!press.wasPinched && Math.hypot(point.x - press.start.x, point.y - press.start.y) < press.tolerance) return;
        press.isDrag = true;
        latest.current.onHover(null);
        setCursor('dragging');
      }
      const [dx, dy] = [point.x - before.x, point.y - before.y];
      const seconds = Math.max(1, event.timeStamp - press.time) / 1000;
      press.velocity = { x: press.velocity.x * 0.6 + (dx / seconds) * 0.4, y: press.velocity.y * 0.6 + (dy / seconds) * 0.4 };
      press.time = event.timeStamp;
      pointers.set(event.pointerId, point);
      latest.current.onDrag(dx, dy, press.isSecondary);
    };

    const handleUp = (event) => {
      if (!pointers.delete(event.pointerId) || !press) return;
      if (pointers.size > 0) {
        // One finger of a pinch is still down and goes on dragging
        press.velocity = { x: 0, y: 0 };
        return;
      }
      const { isDrag, wasPinched, isSecondary, velocity, time } = press;
      press = null;
      setCursor('');
      if (event.type === 'pointercancel') return;
      if (isDrag) {
        if (event.timeStamp - time < FLING_WITHIN_MS) latest.current.onRelease(limitVelocity(velocity.x), limitVelocity(velocity.y), isSecondary);
      } else if (!wasPinched && !isSecondary) {
        const point = toPoint(event);
        latest.current.onTap(point);
        const isDouble =
          lastTap && event.timeStamp - lastTap.time < DOUBLE_TAP.ms && Math.hypot(point.x - lastTap.x, point.y - lastTap.y) < DOUBLE_TAP.distance;
        lastTap = isDouble ? null : { ...point, time: event.timeStamp };
        if (isDouble) latest.current.onDoubleTap(point);
      }
    };

    const handleLeave = () => {
      if (pointers.size > 0) return;
      latest.current.onHover(null);
      setCursor('');
    };
    const preventDefault = (event) => event.preventDefault();

    element.addEventListener('wheel', handleWheel, { passive: false });
    element.addEventListener('pointerdown', handleDown);
    element.addEventListener('pointermove', handleMove);
    element.addEventListener('pointerup', handleUp);
    element.addEventListener('pointercancel', handleUp);
    element.addEventListener('pointerleave', handleLeave);
    element.addEventListener('contextmenu', preventDefault); // the right button moves the gallery
    return () => {
      element.removeEventListener('wheel', handleWheel);
      element.removeEventListener('pointerdown', handleDown);
      element.removeEventListener('pointermove', handleMove);
      element.removeEventListener('pointerup', handleUp);
      element.removeEventListener('pointercancel', handleUp);
      element.removeEventListener('pointerleave', handleLeave);
      element.removeEventListener('contextmenu', preventDefault);
    };
  }, [ref]);
}
