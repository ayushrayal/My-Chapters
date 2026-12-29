import { useState } from 'react';
import { Link } from 'react-router-dom';
import { IconButton } from '../../../components/common/IconButton.jsx';
import { EditIcon, TrashIcon } from '../../../components/common/Icons.jsx';
import { countItems, formatMonth, formatTravelDate } from '../utils/format.js';
import { PhotosIcon } from './MemoIcons.jsx';

export function MemoryCard({ memory, onEdit, onDelete }) {
  const [hasCoverFailed, setHasCoverFailed] = useState(false);
  const showCover = memory.cover?.url && !hasCoverFailed;

  return (
    <article className="memory-card">
      <Link to={`/memospace/${memory.id}`} className="memory-card__link">
        <div className="memory-card__cover">
          {showCover ? (
            <img src={memory.cover.url} alt="" loading="lazy" decoding="async" onError={() => setHasCoverFailed(true)} />
          ) : (
            <PhotosIcon size={36} />
          )}
          {memory.travelDate && <span className="memory-card__month">{formatMonth(memory.travelDate)}</span>}
        </div>
        <h2 className="memory-card__title">{memory.title}</h2>
      </Link>
      <div className="memory-card__footer">
        <div className="memory-card__meta">
          {memory.travelDate && <p>{formatTravelDate(memory.travelDate)}</p>}
          <p>
            {memory.templateName}, {countItems(memory.mediaCount)}
          </p>
        </div>
        <div className="memory-card__actions">
          <IconButton ariaLabel={`Edit ${memory.title}`} onClick={onEdit}>
            <EditIcon size={18} />
          </IconButton>
          <IconButton ariaLabel={`Delete ${memory.title}`} onClick={onDelete}>
            <TrashIcon size={18} />
          </IconButton>
        </div>
      </div>
    </article>
  );
}
