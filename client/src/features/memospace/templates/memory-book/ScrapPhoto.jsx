import { memo, useState } from 'react';
import { AudioIcon, PlayIcon } from '../../components/MemoIcons.jsx';
import { formatTime } from '../../utils/format.js';
import { placeOnPage } from './page-layout.js';

const SMALL_FILE = 480; // pixels wide, see `imageUrls` on the server
const units = (value) => `calc(var(--unit) * ${value.toFixed(2)})`;

/** The small file is there quickly. A sharper one lies over it if the print is large enough to need it. */
export function PhotoLayers({ urls, eager = [], onLoad, onError }) {
  return [...new Set(urls.filter(Boolean))].map((url, index) => (
    <img
      key={url}
      src={url}
      alt=""
      draggable={false}
      decoding="async"
      fetchPriority={eager.includes(url) ? 'high' : undefined}
      onLoad={onLoad && ((event) => onLoad(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight))}
      onError={index === 0 ? onError : (event) => (event.currentTarget.style.visibility = 'hidden')}
    />
  ));
}

/** One photo or video, printed on white paper and glued to a page. */
export const ScrapPhoto = memo(function ScrapPhoto({ print, label, pageWidth, isLifted, onOpen, onFailed }) {
  const { media, photoWidth, photoHeight, angle, hasCaption, tape } = print;
  const { id, urls, mediaType, duration, note, audio } = media;
  const [failedUrl, setFailedUrl] = useState(null);
  const base = urls.thumb || urls.wall;
  const hasFailed = !base || failedUrl === base;
  const pixels = (photoWidth / 100) * pageWidth * Math.min(window.devicePixelRatio || 1, 2);

  return (
    <button
      type="button"
      className={`scrap-photo ${isLifted ? 'scrap-photo--lifted' : ''}`}
      {...placeOnPage(print)}
      aria-label={hasFailed ? `${label}, could not be loaded` : label}
      onClick={() => {
        if (hasFailed) setFailedUrl(null); // tries again
        else onOpen(id);
      }}
    >
      <span className="scrap-photo__picture" data-photo={id} data-angle={angle} style={{ height: units(photoHeight) }}>
        {hasFailed ? (
          <span className="scrap-photo__failed">Could not load. Tap to retry.</span>
        ) : (
          <PhotoLayers
            urls={[base, pixels > SMALL_FILE && urls.wall]}
            onError={() => {
              setFailedUrl(base);
              onFailed();
            }}
          />
        )}
        {mediaType === 'video' && !hasFailed && (
          <span className="scrap-photo__play">
            <PlayIcon size={12} />
            {duration > 0 && formatTime(duration)}
          </span>
        )}
      </span>
      {hasCaption && (
        <span className="scrap-photo__caption">
          <span className="scrap-photo__note">{note}</span>
          {audio && (
            <span className="scrap-photo__audio">
              <AudioIcon size={11} />
            </span>
          )}
        </span>
      )}
      {tape && <span className="scrap-photo__tape" data-tape={tape.kind} style={{ left: `${50 + tape.shift}%`, rotate: `${tape.angle}deg` }} />}
    </button>
  );
});
