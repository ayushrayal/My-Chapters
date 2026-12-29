/** Where an opened photo or video, and the panel with its note and audio, sit on the screen. */
const DEFAULT_ASPECT = 4 / 3;
const BAR_HEIGHT = 76;
const LINE_HEIGHT = 26; // of the note
const CHARACTER_WIDTH = 7.8;
const PANEL_PADDING = 40;
const PLAYER_HEIGHT = 104;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Width divided by height of a photo or video. */
export function getAspect({ width, height }) {
  return width > 0 && height > 0 ? width / height : DEFAULT_ASPECT;
}

function estimatePanelHeight({ note, audio }, width) {
  const perLine = (width - PANEL_PADDING) / CHARACTER_WIDTH;
  const lines = note ? note.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / perLine)), 0) : 0;
  return PANEL_PADDING + lines * LINE_HEIGHT + (audio ? PLAYER_HEIGHT : 0) + (note && audio ? 16 : 0);
}

/**
 * The panel is right beside the picture, or right under it on an upright screen, and both are
 * centred together. Without a note and audio there is no panel, and the picture is centred alone.
 *
 * @param {{ viewportWidth: number, viewportHeight: number, aspect: number, note?: string, audio?: object }} options
 * @returns {{ picture: { left, top, width, height }, panel: { left, top, width, maxHeight, side: 'right'|'bottom' } | null }} in CSS pixels
 */
export function getFocusLayout({ viewportWidth, viewportHeight, aspect, note, audio }) {
  const hasPanel = Boolean(note || audio);
  const isUpright = viewportHeight > viewportWidth;
  const bottom = 44;
  const availableHeight = viewportHeight - BAR_HEIGHT - bottom;
  const fit = (maxWidth, maxHeight) => {
    const width = Math.min(maxWidth, maxHeight * aspect);
    return { width, height: width / aspect };
  };

  if (isUpright) {
    const side = Math.max(24, viewportWidth * 0.08);
    const gap = Math.max(26, viewportWidth * 0.06); // the picture has a frame and a shadow
    const panelWidth = Math.min(viewportWidth - 28, 620);
    const panelHeight = hasPanel ? Math.min(estimatePanelHeight({ note, audio }, panelWidth), availableHeight * 0.44) : 0;
    const taken = hasPanel ? panelHeight + gap : 0;
    const size = fit(viewportWidth - side * 2, availableHeight - taken);
    const top = BAR_HEIGHT + (availableHeight - size.height - taken) / 2;
    const panelTop = top + size.height + gap;
    return {
      picture: { left: (viewportWidth - size.width) / 2, top, ...size },
      panel: hasPanel
        ? { side: 'bottom', left: (viewportWidth - panelWidth) / 2, top: panelTop, width: panelWidth, maxHeight: viewportHeight - panelTop - 16 }
        : null
    };
  }

  const gap = 52; // the picture has a frame and a shadow
  const panelWidth = hasPanel ? clamp(viewportWidth * 0.27, 250, 360) : 0;
  const taken = hasPanel ? panelWidth + gap : 0;
  // The space around it keeps the curved wall and the neighbouring pictures in sight
  const side = viewportWidth < 1000 ? 28 : viewportWidth * 0.12;
  const maxHeight = Math.min(availableHeight, Math.max(330, viewportHeight * 0.62));
  const size = fit(Math.min(viewportWidth * 0.62, viewportWidth - side * 2 - taken), maxHeight);
  const left = (viewportWidth - size.width - taken) / 2;
  const top = BAR_HEIGHT + (availableHeight - size.height) / 2;
  return {
    picture: { left, top, ...size },
    panel: hasPanel
      ? {
          side: 'right',
          left: left + size.width + gap,
          top,
          width: panelWidth,
          // As tall as the picture, unless that is too low to read in
          maxHeight: Math.min(viewportHeight - top - 16, Math.max(size.height, 320))
        }
      : null
  };
}
