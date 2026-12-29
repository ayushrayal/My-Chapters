import { useEffect, useRef } from 'react';
import { describeMedia } from '../utils/format.js';
import { PlayIcon } from './MemoIcons.jsx';

/** The same photos and videos as two scrolling columns. Also used where 3D is not available. */
export function MediaWalls({ media, hasMore, onLoadMore, onOpen, notice }) {
  const endRef = useRef(null);

  useEffect(() => {
    if (!hasMore) return undefined;
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && onLoadMore(), { rootMargin: '800px' });
    observer.observe(endRef.current);
    return () => observer.disconnect();
  }, [hasMore, media.length, onLoadMore]);

  return (
    <div className="media-walls">
      {notice && (
        <p className="media-walls__notice" role="status">
          {notice}
        </p>
      )}
      <ul className="media-walls__grid">
        {media.map((item, index) => (
          <li key={item.id} className="media-walls__item">
            <button type="button" className="media-walls__button" onClick={() => onOpen(item.id)} aria-label={`Open ${describeMedia(item, index)}`}>
              <img
                src={item.urls.thumb}
                srcSet={item.mediaType === 'image' ? `${item.urls.thumb} 480w, ${item.urls.wall} 1024w` : undefined}
                sizes="(min-width: 768px) 480px, 46vw"
                width={item.width || 4}
                height={item.height || 3}
                loading="lazy"
                decoding="async"
                alt=""
              />
              {item.mediaType === 'video' && (
                <span className="media-badge media-badge--corner">
                  <PlayIcon size={14} />
                </span>
              )}
            </button>
            {item.note && <p className="media-walls__note">{item.note}</p>}
          </li>
        ))}
      </ul>
      <div ref={endRef} />
    </div>
  );
}
