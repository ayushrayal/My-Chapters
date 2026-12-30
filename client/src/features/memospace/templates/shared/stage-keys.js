const ZOOM_STEP = 1.5;

/** Keys that go from item to item and zoom. Returns a handler for the focusable stage itself. */
export function createKeyHandler({ index, count, onGoTo, onOpenCurrent, onZoom, onHome }) {
  const actions = {
    ArrowRight: () => onGoTo(index + 1),
    ArrowDown: () => onGoTo(index + 1),
    ArrowLeft: () => onGoTo(index - 1),
    ArrowUp: () => onGoTo(index - 1),
    Home: () => onGoTo(0),
    End: () => onGoTo(count - 1),
    Enter: onOpenCurrent,
    '+': () => onZoom(ZOOM_STEP),
    '=': () => onZoom(ZOOM_STEP),
    '-': () => onZoom(1 / ZOOM_STEP),
    0: onHome
  };
  return (event) => {
    if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey || !actions[event.key]) return;
    event.preventDefault();
    actions[event.key]();
  };
}
