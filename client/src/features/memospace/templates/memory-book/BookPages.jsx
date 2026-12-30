import { memo, useMemo } from 'react';
import { countItems, describeMedia, formatMonth, formatTravelDate } from '../../utils/format.js';
import { arrangePage, placeOnPage } from './page-layout.js';
import { ScrapPhoto } from './ScrapPhoto.jsx';
import { Sticker } from './Sticker.jsx';

const units = (value) => `calc(var(--unit) * ${value.toFixed(2)})`;
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Long titles are written smaller, so that every title fits. */
const titleSize = (title, sizes) => sizes[title.length <= 14 ? 0 : title.length <= 28 ? 1 : title.length <= 56 ? 2 : 3];

export const FrontCover = memo(function FrontCover({ memory, coverUrl }) {
  const { title, travelDate } = memory;
  return (
    <div className="book-cover">
      <span className="book-cover__cloth" />
      <div className="book-cover__content">
        <p className="book-cover__title" style={{ fontSize: units(titleSize(title, [14, 10.5, 7.8, 5.6])) }}>
          {title}
        </p>
        {travelDate && <p className="book-cover__date">{formatTravelDate(travelDate)}</p>}
        <div className="book-cover__photo">
          {coverUrl ? <img src={coverUrl} alt="" draggable={false} /> : <Sticker kind="mountain" />}
          <span className="scrap-photo__tape" data-tape="stripes" />
        </div>
        <div className="book-cover__row">
          <Sticker kind="sunflower" />
          <Sticker kind="plane" className="book-cover__plane" />
          <Sticker kind="stamp" />
        </div>
      </div>
    </div>
  );
});

export const BackCover = memo(function BackCover() {
  return (
    <div className="book-cover book-cover--back">
      <span className="book-cover__cloth" />
      <div className="book-cover__content">
        <Sticker kind="compass" className="book-cover__emblem" />
        <p className="book-cover__brand">My Chapters</p>
      </div>
    </div>
  );
});

/** The first page: what the memory is about. */
function TitlePage({ memory, media, total }) {
  const videos = media.filter(({ mediaType }) => mediaType === 'video').length;
  // Until everything is loaded, nobody knows how many of the items are videos
  const counts = media.length < total ? countItems(total) : [total - videos > 0 && plural(total - videos, 'photo'), videos > 0 && plural(videos, 'video')].filter(Boolean).join(' and ');
  return (
    <div className="title-page">
      <div className="title-page__art">
        <Sticker kind="leaf" style={{ rotate: '-24deg' }} />
        <Sticker kind="sunflower" />
        <Sticker kind="leaf" style={{ rotate: '24deg' }} />
      </div>
      <p className="title-page__title" style={{ fontSize: units(titleSize(memory.title, [12, 9.4, 7, 5.2])) }}>
        {memory.title}
      </p>
      {memory.travelDate && <p className="title-page__date">{formatTravelDate(memory.travelDate)}</p>}
      {memory.description && (
        <p className="title-page__note" style={{ fontSize: units(memory.description.length <= 160 ? 6.4 : memory.description.length <= 320 ? 5.2 : 4.4) }}>
          {memory.description}
        </p>
      )}
      <p className="title-page__counts">{counts}</p>
    </div>
  );
}

function EndPage({ travelDate }) {
  return (
    <div className="end-page">
      <Sticker kind="plane" className="end-page__plane" />
      <p className="end-page__text">The end</p>
      <div className="title-page__art">
        <Sticker kind="daisy" />
        <Sticker kind="sunflower" />
        {travelDate ? <Sticker kind="postmark" text={formatMonth(travelDate)} /> : <Sticker kind="daisy" />}
      </div>
    </div>
  );
}

function PhotoPage({ face, ratio, pageWidth, travelDate, liftedId, onOpen, onFailed }) {
  const { items, firstIndex, number } = face;
  const { prints, stickers, scraps } = useMemo(() => arrangePage({ items, pageIndex: number - 2, ratio }), [items, number, ratio]);
  return (
    <>
      {scraps.map((scrap) => (
        <span key={scrap.kind} className="memory-book__scrap" data-scrap={scrap.kind} {...placeOnPage(scrap)} />
      ))}
      {stickers.map((sticker, index) => (
        <Sticker
          key={index}
          // The month of the trip, on one page in a while
          {...(travelDate && index === 0 && number % 4 === 3 ? { kind: 'postmark', text: formatMonth(travelDate) } : { kind: sticker.kind })}
          {...placeOnPage({ ...sticker, width: sticker.radius * 2, height: sticker.radius * 2 })}
        />
      ))}
      {prints.map((print, index) => (
        <ScrapPhoto
          key={print.media.id}
          print={print}
          label={describeMedia(print.media, firstIndex + index)}
          pageWidth={pageWidth}
          isLifted={print.media.id === liftedId}
          onOpen={onOpen}
          onFailed={onFailed}
        />
      ))}
    </>
  );
}

/** One side of a leaf. The covers are not pages: they hang on the spine. */
export const BookPage = memo(function BookPage({ face, side, paper, ...props }) {
  const { memory, media, total } = props;
  return (
    <div className={`book-page book-page--${side}`} data-paper={paper}>
      {face.kind === 'title' && <TitlePage memory={memory} media={media} total={total} />}
      {face.kind === 'end' && <EndPage travelDate={memory.travelDate} />}
      {face.kind === 'photos' && <PhotoPage face={face} travelDate={memory.travelDate} {...props} />}
      {face.kind !== 'title' && <span className="book-page__number">{face.number}</span>}
    </div>
  );
});
