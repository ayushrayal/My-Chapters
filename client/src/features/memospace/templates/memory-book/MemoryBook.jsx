import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '../../../../components/common/Icons.jsx';
import { formatTravelDate } from '../../utils/format.js';
import { useLoadAll } from '../shared/useLoadAll.js';
import { bindBook, facesAround, fitBook, lastView, viewAt, viewOfFace } from './binding.js';
import { BookStage } from './book-stage.js';
import { BackCover, BookPage, FrontCover } from './BookPages.jsx';
import { PhotoLayers } from './ScrapPhoto.jsx';
import { coverOf, paperOf } from './theme.js';
import { useBookGestures } from './useBookGestures.js';

const FREE_SPACE = { top: 62, bottom: 78 }; // pixels for the title and the page buttons
const ORIGINAL_FROM_SCALE = 2; // the full-size file is only loaded when it can be seen
const EDGE = 0.07; // of the page width: the margin where the mouse lifts a page. No photo is there
const SHEETS = [1, 2, 3, 4]; // edges of other pages that can be seen beside the open ones

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Old browsers would show all pages flat on top of each other. */
const canShowBook = () => !window.CSS?.supports || (CSS.supports('transform-style', 'preserve-3d') && CSS.supports('rotate', 'y 10deg'));

function describeStop({ turned, side }, faceCount) {
  if (turned === 0) return { short: 'Cover', long: 'Front cover' };
  const last = faceCount - 2;
  if (turned * 2 > last) return { short: 'The end', long: 'Back cover' };
  const [left, right] = [turned * 2 - 1, turned * 2];
  if (side === 0) return { short: `${left}\u2013${right} / ${last}`, long: `Pages ${left} and ${right} of ${last}` };
  const page = side < 0 ? left : right;
  return { short: `${page} / ${last}`, long: `Page ${page} of ${last}` };
}

/**
 * The Memory Book template: a travel scrapbook that opens, and whose pages can be turned.
 * See `templates/registry.js` for what every template receives.
 */
export function MemoryBook({ memory, media, total, hasMore, onLoadMore, openId, onOpen, onEnter, onReady, onMediaError, onUnavailable }) {
  const surfaceRef = useRef(null);
  const partRefs = useRef({});
  const faceElements = useRef(new Map());
  const stageRef = useRef(null);
  const wasOpen = useRef(false);
  const reportAspect = useRef(null);
  const [fit, setFit] = useState(null);
  const [view, setView] = useState(0);
  const [liftedId, setLiftedId] = useState(null); // the photo that is opened, or on its way back
  const [needsOriginal, setNeedsOriginal] = useState(false);
  const [flightFailures, setFlightFailures] = useState({ count: 0, hasFailed: false });

  const faces = useMemo(() => bindBook(media), [media]);
  const leafCount = faces.length / 2;
  const isSingle = Boolean(fit?.isSingle);
  const last = lastView(leafCount, isSingle);
  const stop = viewAt(Math.min(view, last), leafCount, isSingle);
  const text = describeStop(stop, faces.length);
  const lifted = media.find(({ id }) => id === liftedId);

  const latest = useRef({});
  latest.current = { faces, leafCount, isSingle, openId, onEnter, onReady, onUnavailable };

  const setPart = useCallback((element) => {
    if (element) partRefs.current[element.dataset.part] = element;
  }, []);
  const setFace = useCallback((element) => {
    if (element) faceElements.current.set(Number(element.dataset.face), element);
  }, []);

  /** Opens the book where this photo is, unless it is there already. */
  const showPageOf = useCallback((id) => {
    const { faces: all, leafCount: leaves, isSingle: single } = latest.current;
    const face = all.findIndex(({ items }) => items?.some((item) => item.id === id));
    if (face < 0) return;
    const target = viewOfFace(face, leaves, single);
    if (stageRef.current.view !== target) stageRef.current.show(target);
  }, []);

  useLayoutEffect(() => {
    if (!canShowBook()) {
      latest.current.onUnavailable();
      return undefined;
    }
    const surface = surfaceRef.current;
    const stage = new BookStage({
      parts: partRefs.current,
      getFace: (index) => {
        const element = faceElements.current.get(index);
        return element?.isConnected ? element : undefined;
      },
      // Not the copies on a page that is being turned
      findPhoto: (id) => surface.querySelector(`[data-face] [data-photo="${CSS.escape(id)}"]`),
      reduceMotion: prefersReducedMotion(),
      onView: setView
    });
    stageRef.current = stage;
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = surface;
      setFit(fitBook({ width, height: height - FREE_SPACE.top - FREE_SPACE.bottom }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(surface);

    latest.current.onReady({
      focus: (id, layout, options) => {
        reportAspect.current = options?.onAspect;
        showPageOf(id);
        setLiftedId(id);
        return stage.focus(id, layout, options);
      },
      zoom: (zoom) => {
        stage.setZoom(zoom);
        if (zoom.scale >= ORIGINAL_FROM_SCALE) setNeedsOriginal(true);
      },
      retry: () => setFlightFailures((previous) => (previous.hasFailed ? { count: previous.count + 1, hasFailed: false } : previous))
    });
    return () => {
      observer.disconnect();
      latest.current.onReady(null);
      stage.dispose();
      stageRef.current = null;
    };
  }, [showPageOf]);

  // After every change of the pages, because the stage needs their elements
  useLayoutEffect(() => {
    if (fit) stageRef.current?.setBook({ leafCount, isSingle: fit.isSingle, pageWidth: fit.pageWidth, pageHeight: fit.pageHeight });
  }, [fit, leafCount, faces, view]);
  useLoadAll({ count: media.length, hasMore, onLoadMore });

  // The viewer opens a photo through `onReady`; the way back starts here
  useEffect(() => {
    if (wasOpen.current && !openId) {
      setNeedsOriginal(false);
      stageRef.current?.releaseFocus().then(() => {
        if (latest.current.openId) return;
        setLiftedId(null);
        setFlightFailures({ count: 0, hasFailed: false });
      });
    }
    wasOpen.current = Boolean(openId);
  }, [openId]);

  const turn = useCallback((step) => {
    if (step > 0 || stageRef.current?.view > 0) latest.current.onEnter?.(); // the book is open or opens now
    stageRef.current?.turn(step);
  }, []);
  useEffect(() => {
    if (openId) return undefined;
    const keys = {
      ArrowRight: () => turn(1),
      ArrowLeft: () => turn(-1),
      PageDown: () => turn(1),
      PageUp: () => turn(-1),
      ' ': () => turn(1),
      Home: () => stageRef.current?.show(0),
      End: () => {
        stageRef.current?.show(lastView(latest.current.leafCount, latest.current.isSingle));
        latest.current.onEnter?.();
      }
    };
    const handleKeyDown = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || !keys[event.key]) return;
      if (event.key === ' ' && event.target.closest?.('button, a')) return; // presses the button
      event.preventDefault();
      keys[event.key]();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [openId, turn]);

  /** Which way a point on the screen turns the book: the closed covers only go one way. */
  const stepAt = ({ x }) => {
    if (stop.turned === 0) return 1;
    if (stop.turned === leafCount) return -1;
    return x > surfaceRef.current.clientWidth / 2 ? 1 : -1;
  };
  useBookGestures(surfaceRef, {
    onPull: (dx) => stageRef.current?.pull(dx),
    onDrop: (velocity, isCancelled) => {
      if (stageRef.current?.drop(velocity, isCancelled)) onEnter?.();
    },
    onTap: (point) => turn(stepAt(point)),
    onSwipe: turn,
    onHover: (point) => {
      const isClosed = stop.turned === 0 || stop.turned === leafCount;
      const fromMiddle = point ? Math.abs(point.x - surfaceRef.current.clientWidth / 2) / (fit?.pageWidth || 1) : 0;
      const isNear = point && (isClosed ? fromMiddle < 0.6 : fromMiddle > (isSingle ? 0.5 : 1) - EDGE && fromMiddle < 1.2);
      stageRef.current?.peek(isNear ? stepAt(point) : 0);
    }
  });

  const cover = media.find(({ id }) => id === memory.cover?.mediaId);
  const coverUrl = cover?.urls.wall || memory.cover?.url || media[0]?.urls.wall;
  const isOpen = stop.turned > 0 && stop.turned < leafCount;
  const shownFaces = fit ? facesAround(stop.turned, faces.length).filter((index) => index > 0 && index < faces.length - 1) : [];
  const renderFaces = (side) =>
    shownFaces
      .filter((index) => (index % 2 === 0) === (side === 'right'))
      .map((index) => (
        <div key={index} ref={setFace} data-face={index} className="memory-book__face">
          <BookPage
            face={faces[index]}
            side={side}
            paper={paperOf(index)}
            ratio={fit.ratio}
            pageWidth={fit.pageWidth}
            memory={memory}
            media={media}
            total={total}
            liftedId={liftedId}
            onOpen={onOpen}
            onFailed={onMediaError}
          />
        </div>
      ));

  return (
    <div
      className={`memory-book ${isOpen ? 'memory-book--open' : ''}`}
      data-cover={coverOf(memory.id)}
      aria-hidden={openId ? true : undefined}
      style={fit ? { '--page-width': `${fit.pageWidth}px`, '--page-height': `${fit.pageHeight}px`, '--unit': `${fit.pageWidth / 100}px` } : undefined}
    >
      <header className="memory-book__header">
        <p className="memory-book__name">{memory.title}</p>
        {memory.travelDate && <p className="memory-book__when">{formatTravelDate(memory.travelDate)}</p>}
      </header>

      <div
        ref={surfaceRef}
        className="memory-book__surface"
        tabIndex={openId ? -1 : 0}
        role="group"
        aria-label={`${memory.title}, memory book. Use the arrow keys to turn the pages.`}
      >
        <div className="memory-book__scene" style={{ top: FREE_SPACE.top, bottom: FREE_SPACE.bottom }}>
          <div ref={setPart} data-part="tilt" className="memory-book__tilt">
            <div ref={setPart} data-part="book" className="memory-book__book">
              <div ref={setPart} data-part="shadow" className="memory-book__shadow" />
              <div ref={setPart} data-part="back" className="memory-book__board">
                <span className="memory-book__lining" />
                <div className="memory-book__outside memory-book__outside--back">
                  <BackCover />
                </div>
              </div>
              <div ref={setPart} data-part="spine" className="memory-book__spine" />
              {['left', 'right'].map((side) => (
                <div key={side} ref={setPart} data-part={side} className={`memory-book__half memory-book__half--${side}`}>
                  {SHEETS.map((sheet) => (
                    <span key={sheet} data-sheet className="memory-book__sheet" />
                  ))}
                  <span data-edge className="memory-book__edge" />
                  {renderFaces(side)}
                  <span className="memory-book__shade" />
                </div>
              ))}
              <div ref={setPart} data-part="front" className="memory-book__board">
                <div className="memory-book__outside">
                  <FrontCover memory={memory} coverUrl={coverUrl} />
                </div>
                <span className="memory-book__lining memory-book__lining--back" />
              </div>
              <div ref={setPart} data-part="leaf" className="memory-book__leaf" aria-hidden="true" inert="" />
            </div>
          </div>
        </div>
        <div ref={setPart} data-part="scrim" className="memory-book__scrim" />
        <div ref={setPart} data-part="flight" className="memory-book__flight">
          {lifted &&
            (flightFailures.hasFailed ? (
              <span className="scrap-photo__failed">Could not load. Tap to retry.</span>
            ) : (
              <PhotoLayers
                key={`${lifted.id}-${flightFailures.count}`}
                urls={[lifted.urls.thumb || lifted.urls.wall, lifted.urls.wall, lifted.urls.view, needsOriginal && lifted.mediaType === 'image' && lifted.urls.original]}
                eager={[lifted.urls.view]}
                onLoad={(aspect) => reportAspect.current?.(aspect)}
                onError={() => {
                  setFlightFailures((previous) => ({ ...previous, hasFailed: true }));
                  onMediaError();
                }}
              />
            ))}
        </div>
      </div>

      {!openId && (
        <nav className="memory-book__nav" aria-label="Pages">
          <button type="button" className="memory-book__button" aria-label="Previous page" disabled={stop.turned === 0} onClick={() => turn(-1)}>
            <ChevronLeftIcon size={22} />
          </button>
          <p className="memory-book__count" role="status" aria-label={text.long}>
            {stop.turned === 0 ? 'Open the book' : text.short}
          </p>
          <button type="button" className="memory-book__button" aria-label="Next page" disabled={stop.turned === leafCount} onClick={() => turn(1)}>
            <ChevronRightIcon size={22} />
          </button>
        </nav>
      )}
    </div>
  );
}
