/** Zoom and pan of a picture. `x` and `y` move its centre, in pixels. */
export const NO_ZOOM = Object.freeze({ scale: 1, x: 0, y: 0 });
export const MAX_SCALE = 6;

const clamp = (value, limit) => Math.min(limit, Math.max(-limit, value));

/** Keeps the picture over the place it started from. */
export function pan({ scale, x, y }, dx, dy, stage) {
  return {
    scale,
    x: clamp(x + dx, (stage.width * (scale - 1)) / 2),
    y: clamp(y + dy, (stage.height * (scale - 1)) / 2)
  };
}

/** Zooms so that the part of the picture under `point` stays there. `point` is relative to the stage centre. */
export function zoomTo(state, scale, point, stage) {
  const next = Math.min(MAX_SCALE, Math.max(1, scale));
  if (next < 1.02) return NO_ZOOM;
  const ratio = next / state.scale;
  return pan({ scale: next, x: point.x - (point.x - state.x) * ratio, y: point.y - (point.y - state.y) * ratio }, 0, 0, stage);
}
