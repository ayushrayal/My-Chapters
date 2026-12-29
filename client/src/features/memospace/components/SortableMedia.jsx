import { useEffect, useRef, useState } from 'react';
import { EditIcon, GripVerticalIcon } from '../../../components/common/Icons.jsx';
import { describeMedia } from '../utils/format.js';
import { move } from '../utils/order.js';
import { AudioIcon, NoteIcon, PlayIcon } from './MemoIcons.jsx';

const SCROLL_EDGE = 90;
const KEYBOARD_SAVE_DELAY_MS = 600;

/**
 * The media of a memory in order. Tiles are dragged by their handle with a mouse or a finger, or
 * moved with the arrow keys while the handle has the focus.
 *
 * While the order is being changed only the CSS `order` of the tiles changes: a browser stops
 * sending touch events for an element that is moved in the document.
 */
export function SortableMedia({ media, coverId, canReorder, onReorder, onOpen }) {
  const [order, setOrder] = useState(media);
  const [draggedId, setDraggedId] = useState(null);
  const listRef = useRef(null);
  const orderRef = useRef(order);
  const saveTimer = useRef(null);
  const focusedHandle = useRef(null);
  orderRef.current = order;

  useEffect(() => {
    setOrder(media);
    // The tiles were just moved in the document, which takes the focus away from the handle
    if (focusedHandle.current) listRef.current.querySelector(`[data-media-id="${focusedHandle.current}"] .media-tile__handle`)?.focus();
  }, [media]);
  useEffect(() => () => clearTimeout(saveTimer.current), []);

  const save = () => {
    const next = orderRef.current;
    if (next.some((item, index) => item.id !== media[index]?.id)) onReorder(next);
  };

  const handlePointerDown = (event, id) => {
    if (event.button !== 0 || !canReorder) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraggedId(id);
  };

  const handlePointerMove = (event) => {
    if (!draggedId) return;
    if (event.clientY < SCROLL_EDGE) window.scrollBy({ top: -14, behavior: 'instant' });
    if (event.clientY > window.innerHeight - SCROLL_EDGE) window.scrollBy({ top: 14, behavior: 'instant' });
    const overId = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-media-id]')?.dataset.mediaId;
    if (!overId || overId === draggedId) return;
    setOrder((items) =>
      move(
        items,
        items.findIndex((item) => item.id === draggedId),
        items.findIndex((item) => item.id === overId)
      )
    );
  };

  const handlePointerEnd = (event) => {
    if (!draggedId) return;
    setDraggedId(null);
    if (event.type === 'pointercancel') setOrder(media);
    else save();
  };

  const handleKeyDown = (event, index) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!step || !canReorder) return;
    event.preventDefault();
    setOrder(move(order, index, index + step));
    // Several key presses are saved together
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(save, KEYBOARD_SAVE_DELAY_MS);
  };

  const positions = new Map(order.map((item, index) => [item.id, index]));

  return (
    <ul className="media-grid" ref={listRef}>
      {media.map((item) => {
        const index = positions.get(item.id) ?? media.indexOf(item);
        return (
          <li
            key={item.id}
            data-media-id={item.id}
            style={{ order: index }}
            className={`media-tile ${item.id === draggedId ? 'media-tile--dragged' : ''}`}
          >
            <button
              type="button"
              className="media-tile__open"
              onClick={() => onOpen(item.id)}
              aria-label={`Edit ${describeMedia(item, index)}`}
            >
              <img src={item.urls.thumb} alt="" loading="lazy" decoding="async" draggable={false} />
              {item.id === coverId && <span className="media-badge media-badge--cover">Cover</span>}
              {item.mediaType === 'video' && (
                <span className="media-badge media-badge--corner">
                  <PlayIcon size={14} />
                </span>
              )}
            </button>
            <div className="media-tile__bar">
              <button
                type="button"
                className="media-tile__handle"
                disabled={!canReorder}
                aria-label={`Move item ${index + 1} of ${order.length}. Use the arrow keys.`}
                onPointerDown={(event) => handlePointerDown(event, item.id)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerEnd}
                onPointerCancel={handlePointerEnd}
                onKeyDown={(event) => handleKeyDown(event, index)}
                onFocus={() => (focusedHandle.current = item.id)}
              >
                <GripVerticalIcon size={18} />
                <span>{index + 1}</span>
              </button>
              <button
                type="button"
                className="media-tile__edit"
                onClick={() => onOpen(item.id)}
                aria-label={`Edit note and audio of ${item.mediaType === 'video' ? 'video' : 'photo'} ${index + 1}`}
              >
                {item.note && <NoteIcon size={16} />}
                {item.audio && <AudioIcon size={16} />}
                <EditIcon size={18} />
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
