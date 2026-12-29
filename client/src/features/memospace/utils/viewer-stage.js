/**
 * Where an opened photo or video sits on the screen. The gallery flies the picture to exactly this
 * place before the viewer takes over, so both use this one calculation.
 */
const MOBILE_BREAKPOINT = 768;
const DEFAULT_ASPECT = 4 / 3;

/** Width divided by height of a photo or video. */
export function getAspect({ width, height }) {
  return width > 0 && height > 0 ? width / height : DEFAULT_ASPECT;
}

export function getViewerInsets(viewportWidth, viewportHeight, hasDetails) {
  if (viewportWidth < MOBILE_BREAKPOINT && viewportHeight > viewportWidth) {
    return { top: 72, right: 14, bottom: hasDetails ? Math.round(viewportHeight * 0.36) + 14 : 84, left: 14, details: 'bottom' };
  }
  const side = viewportWidth < MOBILE_BREAKPOINT + 200 ? 72 : 96;
  const detailsWidth = Math.min(340, Math.round(viewportWidth * 0.34));
  return { top: 72, right: hasDetails ? detailsWidth + 84 : side, bottom: 28, left: side, details: 'right', detailsWidth };
}

/** @returns {{ left: number, top: number, width: number, height: number }} in CSS pixels */
export function getStageRect({ viewportWidth, viewportHeight, aspect, hasDetails }) {
  const insets = getViewerInsets(viewportWidth, viewportHeight, hasDetails);
  const maxWidth = viewportWidth - insets.left - insets.right;
  const maxHeight = viewportHeight - insets.top - insets.bottom;
  const width = Math.min(maxWidth, maxHeight * aspect);
  const height = width / aspect;
  return {
    left: insets.left + (maxWidth - width) / 2,
    top: insets.top + (maxHeight - height) / 2,
    width,
    height
  };
}

export const hasDetails = (media) => Boolean(media.note || media.audio);
