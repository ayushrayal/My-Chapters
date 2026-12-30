import { ChevronLeftIcon, ChevronRightIcon } from '../../../../components/common/Icons.jsx';
import { IconButton } from '../../../../components/common/IconButton.jsx';
import { WholeViewIcon, ZoomInIcon, ZoomOutIcon } from '../../components/MemoIcons.jsx';
import { countItems, describeMedia } from '../../utils/format.js';

const ZOOM_STEP = 1.5;

/**
 * The buttons at the bottom of a gallery that is dragged and zoomed.
 * `index` is the item the visitor went to, or -1 while looking at the whole gallery.
 */
export function StageControls({ media, total, index, hint, homeLabel, onGoTo, onOpen, onZoom, onHome }) {
  const current = media[index];
  return (
    <>
      {hint && (
        <p className="gallery-stage__hint">
          <span className="gallery-stage__hint-mouse">{hint.mouse}</span>
          <span className="gallery-stage__hint-touch">{hint.touch}</span>
        </p>
      )}
      <div className="gallery-stage__controls">
        <IconButton ariaLabel="Previous" onClick={() => onGoTo(index - 1)} disabled={index <= 0}>
          <ChevronLeftIcon size={20} />
        </IconButton>
        <button
          type="button"
          className="gallery-stage__counter"
          onClick={() => (current ? onOpen(current.id) : onGoTo(0))}
          aria-label={current ? `Open ${describeMedia(current, index)}` : 'Go to the first item'}
        >
          {current ? `${index + 1} / ${total}` : countItems(total)}
        </button>
        <IconButton ariaLabel="Next" onClick={() => onGoTo(index + 1)} disabled={index >= media.length - 1}>
          <ChevronRightIcon size={20} />
        </IconButton>
        <span className="gallery-stage__zoom">
          <IconButton ariaLabel="Zoom out" onClick={() => onZoom(1 / ZOOM_STEP)}>
            <ZoomOutIcon size={20} />
          </IconButton>
          <IconButton ariaLabel="Zoom in" onClick={() => onZoom(ZOOM_STEP)}>
            <ZoomInIcon size={20} />
          </IconButton>
        </span>
        <IconButton ariaLabel={homeLabel} onClick={onHome}>
          <WholeViewIcon size={20} />
        </IconButton>
      </div>
    </>
  );
}

/** Keys for the same actions. Returns a handler for the focusable stage itself. */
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
