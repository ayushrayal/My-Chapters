import { useEffect, useRef } from 'react';

const TOLERANCE = { mouse: 6, touch: 10 }; // pixels a pointer may move during a tap
const WHEEL_STEP = 60; // pixels of scrolling that turn a page
const WHEEL_PAUSE_MS = 260; // a touchpad goes on sending after the fingers are lifted

/**
 * Mouse and touch input for the book. A press becomes a pull after a few pixels, so it never also
 * opens a photo. Taps on photos are ordinary clicks on their buttons.
 *
 * @param {React.RefObject<HTMLElement>} ref
 * @param {{
 *   onPull(dx): void,                    - since the pull began, in pixels
 *   onDrop(velocity, isCancelled): void, - in pixels per second
 *   onTap(point): void,                  - beside the photos. Points are relative to the element
 *   onSwipe(step): void,                 - scrolled, -1 or 1
 *   onHover(point | null): void          - mouse only
 * }} handlers
 */
export function useBookGestures(ref, handlers) {
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    const element = ref.current;
    let press = null;
    let ignoreClick = false;
    let wheel = { sum: 0, time: 0, isUsed: false };

    const toPoint = ({ clientX, clientY }) => {
      const bounds = element.getBoundingClientRect();
      return { x: clientX - bounds.left, y: clientY - bounds.top };
    };
    const endPull = (isCancelled) => {
      if (press?.isPull) {
        delete element.dataset.cursor;
        latest.current.onDrop(press.velocity, isCancelled);
      }
      press = null;
    };

    const handleDown = (event) => {
      ignoreClick = false;
      if (press) {
        // A second finger is not a page turn
        if (press.isPull) ignoreClick = true;
        endPull(true);
        return;
      }
      if (event.button !== 0) return;
      press = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, time: event.timeStamp, velocity: 0, isPull: false, tolerance: TOLERANCE[event.pointerType] ?? TOLERANCE.touch };
    };
    const handleMove = (event) => {
      if (!press) {
        if (event.pointerType === 'mouse') latest.current.onHover(toPoint(event));
        return;
      }
      if (event.pointerId !== press.id) return;
      const dx = event.clientX - press.x;
      if (!press.isPull) {
        if (Math.abs(dx) < press.tolerance || Math.abs(dx) < Math.abs(event.clientY - press.y)) return;
        press.isPull = true;
        // Only now: a captured pointer would keep the click from reaching a photo
        element.setPointerCapture(event.pointerId);
        element.dataset.cursor = 'dragging';
      }
      const seconds = Math.max(1, event.timeStamp - press.time) / 1000;
      press.velocity = press.velocity * 0.6 + ((event.clientX - press.lastX) / seconds) * 0.4;
      Object.assign(press, { lastX: event.clientX, time: event.timeStamp });
      latest.current.onPull(dx);
    };
    const handleUp = (event) => {
      if (!press || event.pointerId !== press.id) return;
      ignoreClick = press.isPull;
      if (event.timeStamp - press.time > 90) press.velocity = 0; // held still before it was let go
      endPull(event.type === 'pointercancel');
    };
    const handleLeave = () => !press && latest.current.onHover(null);

    // In the capture phase, so that the click at the end of a pull does not reach a photo
    const handleClick = (event) => {
      if (ignoreClick) {
        event.stopPropagation();
        event.preventDefault();
        ignoreClick = false;
      } else if (!event.target.closest('button')) {
        latest.current.onTap(toPoint(event));
      }
    };
    const handleWheel = (event) => {
      event.preventDefault();
      if (event.ctrlKey) return; // a pinch
      if (event.timeStamp - wheel.time > WHEEL_PAUSE_MS) wheel = { sum: 0, time: 0, isUsed: false };
      wheel.time = event.timeStamp;
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      wheel.sum += delta * (event.deltaMode === 1 ? 32 : 1);
      if (wheel.isUsed || Math.abs(wheel.sum) < WHEEL_STEP) return;
      wheel.isUsed = true; // one page for each swipe
      latest.current.onSwipe(Math.sign(wheel.sum));
    };

    element.addEventListener('pointerdown', handleDown);
    element.addEventListener('pointermove', handleMove);
    element.addEventListener('pointerup', handleUp);
    element.addEventListener('pointercancel', handleUp);
    element.addEventListener('pointerleave', handleLeave);
    element.addEventListener('click', handleClick, true);
    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      element.removeEventListener('pointerdown', handleDown);
      element.removeEventListener('pointermove', handleMove);
      element.removeEventListener('pointerup', handleUp);
      element.removeEventListener('pointercancel', handleUp);
      element.removeEventListener('pointerleave', handleLeave);
      element.removeEventListener('click', handleClick, true);
      element.removeEventListener('wheel', handleWheel);
    };
  }, [ref]);
}
