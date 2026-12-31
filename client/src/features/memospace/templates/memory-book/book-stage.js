import { FocusFlight } from '../shared/focus-flight.js';
import { lastView, viewAt, viewOfFace } from './binding.js';
import { bendLeaf, leafAngle, pullToProgress, REST_ANGLE } from './paper.js';
import { paperOf } from './theme.js';

const TURN_MS = 950;
const COVER_MS = 1300;
const PAN_MS = 420; // from the left to the right page on a phone
const FOCUS_MS = 560;
const HURRY = 0.55; // several pages are waiting to be turned
const MAX_QUEUE = 3;
const PEEK = { page: 0.05, cover: 0.09, ms: 280 };
const DROP = { share: 0.4, velocity: 350 }; // when a page that was let go turns: how far it is, or pixels per second
const OVERLAP = 2; // pixels, which closes the hairline between two strips
const PULL_SLACK = 8; // pixels a finger moves before the page follows, so that it does not jump
const STRIPS = { spread: 9, single: 7 };
const TILT = { closed: 15, open: 6 }; // degrees towards the reader, which shows the lower edge of the paper
const CLOSED_SCALE = 0.93; // leaves room for the shadow below
const SWING = 26; // degrees the closed book is turned, which shows the spine
const THICKNESS = { base: 0.065, leaf: 0.005, max: 0.13 }; // shares of the page width
const SHEET = { fan: 0.017, depth: 0.012 }; // the edges of the other pages beside the open ones
const PAGE_SHADOW = 0.3;
// The same as in `styles/pages/_memory-book.scss`, as shares of the page width
const COVER_WIDTH = 1.02;
const SPINE_WIDTH = 0.1;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const mix = (from, to, t) => from + (to - from) * t;
const toRadians = (degrees) => (degrees * Math.PI) / 180;
const easeInOut = (t) => 0.5 - Math.cos(Math.PI * t) / 2;
const easeOut = (t) => 1 - (1 - t) ** 3;
const show = (element, isShown) => {
  element.style.visibility = isShown ? 'visible' : 'hidden';
};

/**
 * Moves the Memory Book: opens and closes it, bends the page that is being turned, and brings a
 * photo to the front. The pages are ordinary elements made by the component. While a page is turned
 * it is shown as copies of its two sides, cut into upright strips. Knows nothing about React.
 *
 * It uses `translate`, `rotate` and `scale` and never `transform`, which the app switches off for
 * people who prefer less motion.
 */
export class BookStage {
  #book = null; // { leafCount, isSingle, pageWidth, pageHeight }
  #position = 0; // the stop of the reader. Between two whole numbers a page is on its way
  #base = 0; // the last stop that was reached
  #goal = 0;
  #run = null; // { from, to, startedAt, duration, ease }
  #isPeeking = false;
  #pullFrom = null; // where the finger was when the page began to follow it
  #blockedAt = null;
  #leaf = null; // { index, strips } of the page being turned
  #builtAt = null; // time of the frame in which the copies of a page were made
  #flight = new FocusFlight();
  #frameId = null;

  /**
   * @param {{
   *   parts: Record<'tilt'|'book'|'shadow'|'spine'|'front'|'back'|'left'|'right'|'leaf'|'flight'|'scrim', HTMLElement>,
   *   getFace: (index: number) => HTMLElement | undefined,
   *   findPhoto: (id: string) => HTMLElement | null,
   *   reduceMotion: boolean,
   *   onView: (view: number) => void
   * }} options - `onView` is called when another stop is reached. The faces around it are needed then.
   */
  constructor({ parts, getFace, findPhoto, reduceMotion, onView }) {
    Object.assign(this, { parts, getFace, findPhoto, reduceMotion, onView });
  }

  // --- Setup -------------------------------------------------------------------------------

  /** Call it after every change of the pages or of the size. Stays at the page that is open. */
  setBook(book) {
    const before = this.#book;
    this.#book = book;
    this.last = lastView(book.leafCount, book.isSingle);
    const isSame = before && Object.keys(book).every((key) => before[key] === book[key]);
    if (before && !isSame) {
      this.#dropLeaf();
      this.#jump(this.#sameStop(before, book));
    }
    this.#continue();
    this.invalidate();
  }

  #sameStop(before, book) {
    const { turned, side } = viewAt(this.#base, before.leafCount, before.isSingle);
    if (turned === 0) return 0;
    if (turned === before.leafCount) return lastView(book.leafCount, book.isSingle);
    const face = Math.min(side === 1 ? turned * 2 : turned * 2 - 1, book.leafCount * 2 - 2);
    return viewOfFace(face, book.leafCount, book.isSingle);
  }

  /** The faces of this stop are ready. */
  #hasFaces(view) {
    const { leafCount, isSingle } = this.#book;
    const { turned } = viewAt(view, leafCount, isSingle);
    return [turned * 2 - 1, turned * 2].every((face) => face < 1 || face > leafCount * 2 - 2 || this.getFace(face));
  }

  // --- Turning -----------------------------------------------------------------------------

  #jump(view) {
    this.#run = null;
    this.#isPeeking = false;
    this.#pullFrom = null;
    this.#position = clamp(view, 0, this.last);
    this.#goal = this.#position;
    if (this.#base === this.#position) return;
    this.#base = this.#position;
    this.onView(this.#base);
  }

  /** Opens the book somewhere without turning the pages in between. */
  show(view) {
    this.#jump(view);
    this.invalidate();
  }

  get view() {
    return this.#base;
  }

  /** Turns pages. Asking again while one is on its way turns the next one after it. */
  turn(step) {
    const goal = clamp(this.#goal + step, Math.max(0, this.#base - MAX_QUEUE), Math.min(this.last, this.#base + MAX_QUEUE));
    if (this.reduceMotion) return this.show(goal);
    this.#goal = goal;
    this.#pullFrom = null;
    if (!this.#run || this.#isPeeking) this.#continue();
  }

  #start(to, duration, ease) {
    this.#run = { from: this.#position, to, startedAt: null, duration, ease };
    this.invalidate();
  }

  /** Starts the next step on the way to the goal, as soon as its pages are there. */
  #continue() {
    if ((this.#run && !this.#isPeeking) || this.#pullFrom !== null || this.#goal === this.#base) return;
    const next = this.#base + Math.sign(this.#goal - this.#base);
    if (!this.#hasFaces(next)) return;
    this.#isPeeking = false;
    const hurry = Math.abs(this.#goal - this.#base) > 1 ? HURRY : 1;
    this.#start(next, this.#durationTo(next) * hurry, easeInOut);
  }

  #durationTo(view) {
    const { leafCount, isSingle } = this.#book;
    const [from, to] = [viewAt(this.#base, leafCount, isSingle).turned, viewAt(view, leafCount, isSingle).turned];
    if (from === to) return PAN_MS;
    return [from, to].some((turned) => turned === 0 || turned === leafCount) ? COVER_MS : TURN_MS;
  }

  /** Follows a finger that has moved `dx` pixels since it touched a page. */
  pull(dx) {
    if (!this.#book) return;
    if (this.#run && !this.#isPeeking) {
      this.#blockedAt = dx; // the page that is on its way lands first
      return;
    }
    this.#run = null;
    this.#isPeeking = false;
    this.#pullFrom ??= this.#blockedAt ?? Math.sign(dx) * Math.min(Math.abs(dx) - 1, PULL_SLACK);
    const distance = dx - this.#pullFrom;
    const { pageWidth, isSingle } = this.#book;
    const step = -Math.sign(distance);
    const isPan = step !== 0 && this.#durationTo(clamp(this.#base + step, 0, this.last)) === PAN_MS;
    const share = isPan ? Math.min(1, Math.abs(distance) / pageWidth) : pullToProgress(Math.abs(distance), isSingle ? pageWidth * 0.5 : pageWidth);
    this.#position = clamp(this.#base + step * share, 0, this.last);
    this.invalidate();
  }

  /** Lets go of the page. It falls to the closer side, or goes where it was thrown. Returns whether it turns. */
  drop(velocity = 0, isCancelled = false) {
    this.#pullFrom = null;
    this.#blockedAt = null;
    const moved = this.#position - this.#base;
    if (this.#run || moved === 0) return false;
    const step = Math.sign(moved);
    const thrown = -velocity * step;
    const isTurned = !isCancelled && (thrown > DROP.velocity || (Math.abs(moved) > DROP.share && thrown > -DROP.velocity));
    this.#goal = this.#base + (isTurned ? step : 0);
    const share = Math.abs(this.#goal - this.#position);
    this.#start(this.#goal, this.reduceMotion ? 0 : Math.max(220, this.#durationTo(this.#base + step) * share), easeOut);
    return isTurned;
  }

  /** Lifts the page a little under the mouse, to show that it can be turned. */
  peek(step) {
    if (!this.#book || this.reduceMotion || this.#pullFrom !== null || (this.#run && !this.#isPeeking)) return;
    const next = clamp(this.#base + step, 0, this.last);
    const isCover = next !== this.#base && this.#durationTo(next) === COVER_MS;
    const goal = this.#base + (next - this.#base) * (isCover ? PEEK.cover : PEEK.page);
    if ((this.#run?.to ?? this.#position) === goal || !this.#hasFaces(next)) return;
    this.#isPeeking = true;
    this.#start(goal, PEEK.ms, easeOut);
  }

  #advance(now) {
    const run = this.#run;
    const builtAt = this.#builtAt;
    this.#builtAt = null; // only counts for the very next frame
    if (!run) return;
    // Copying the page takes a moment on a slow device. The turn waits for it instead of jumping ahead.
    if (builtAt !== null && run.startedAt !== null) run.startedAt += Math.max(0, now - builtAt - 1000 / 60);
    run.startedAt ??= now;
    const share = run.duration > 0 ? Math.min(1, (now - run.startedAt) / run.duration) : 1;
    this.#position = mix(run.from, run.to, run.ease(share));
    if (share < 1) return;
    this.#run = null;
    this.#isPeeking = false;
    this.#position = run.to;
    if (!Number.isInteger(run.to) || run.to === this.#base) return;
    this.#base = run.to;
    this.onView(this.#base);
    this.#continue();
  }

  // --- Opening a photo -----------------------------------------------------------------------

  /** Brings a photo to `layout.picture`. See `templates/registry.js`. */
  focus(id, layout, { instantly = false } = {}) {
    const arrival = this.#flight.open(id, layout.picture, instantly || this.reduceMotion ? 0 : FOCUS_MS);
    this.invalidate();
    return arrival;
  }

  releaseFocus() {
    const arrival = this.#flight.close(this.reduceMotion ? 0 : FOCUS_MS);
    this.invalidate();
    return arrival;
  }

  setZoom(zoom) {
    if (this.#flight.id === null) return;
    this.#flight.zoom = zoom;
    this.invalidate();
  }

  /** Where the photo lies on its page, as it looks on the screen. */
  #originOf(id) {
    const photo = this.findPhoto(id);
    if (!photo) return null;
    const bounds = photo.getBoundingClientRect();
    const stage = this.parts.scrim.getBoundingClientRect();
    const angle = Number(photo.dataset.angle) || 0;
    const [sin, cos] = [Math.abs(Math.sin(toRadians(angle))), Math.cos(toRadians(angle))];
    const scale = bounds.width / Math.max(1, photo.offsetWidth * cos + photo.offsetHeight * sin);
    return {
      x: bounds.left - stage.left + bounds.width / 2,
      y: bounds.top - stage.top + bounds.height / 2,
      width: photo.offsetWidth * scale,
      height: photo.offsetHeight * scale,
      angle
    };
  }

  #drawFlight() {
    const { flight: element, scrim } = this.parts;
    const { id, amount, rect, zoom } = this.#flight;
    show(element, id !== null);
    show(scrim, id !== null);
    if (id === null) return;
    scrim.style.opacity = String(amount);
    const target = {
      x: rect.left + rect.width / 2 + zoom.x,
      y: rect.top + rect.height / 2 + zoom.y,
      width: rect.width * zoom.scale,
      height: rect.height * zoom.scale,
      angle: 0
    };
    const origin = amount < 1 ? this.#originOf(id) ?? { ...target, width: target.width * 0.5, height: target.height * 0.5 } : target;
    const at = (key) => mix(origin[key], target[key], amount);
    // Laid out in its final size, so that it is drawn sharply
    const { style } = element;
    style.width = `${rect.width}px`;
    style.height = `${rect.height}px`;
    style.translate = `${at('x') - rect.width / 2}px ${at('y') - rect.height / 2}px`;
    style.rotate = `${at('angle')}deg`;
    style.scale = `${at('width') / rect.width} ${at('height') / rect.height}`;
  }

  // --- Drawing -------------------------------------------------------------------------------

  /** Asks for a new frame. Nothing happens while nothing changes, which saves battery. */
  invalidate = () => {
    if (this.isDisposed || this.#frameId !== null) return;
    this.#frameId = requestAnimationFrame(this.#draw);
  };

  #draw = (now) => {
    this.#frameId = null;
    if (this.isDisposed || !this.#book) return;
    this.#advance(now);
    const leaf = this.#leaf;
    this.#drawBook();
    if (this.#leaf && this.#leaf !== leaf) this.#builtAt = now;
    const isFlying = this.#flight.step(now);
    this.#drawFlight();
    if (this.#run || isFlying) this.invalidate();
  };

  #drawBook() {
    const { leafCount, isSingle, pageWidth, pageHeight } = this.#book;
    const { parts } = this;
    const stop = Math.floor(this.#position);
    const share = this.#position - stop;
    const from = viewAt(stop, leafCount, isSingle);
    const to = share > 0 ? viewAt(stop + 1, leafCount, isSingle) : from;
    const turning = from.turned === to.turned ? null : from.turned;
    const turned = mix(from.turned, to.turned, share);

    // How far the front cover has been opened, and the back cover closed
    const opened = clamp(turned, 0, 1);
    const closed = clamp(turned - (leafCount - 1), 0, 1);
    const openness = opened - closed;
    const thickness = pageWidth * Math.min(THICKNESS.max, THICKNESS.base + THICKNESS.leaf * leafCount);
    const rest = REST_ANGLE * openness;

    const middleOf = ({ turned: count, side }) => {
      const half = pageWidth / 2;
      if (count === 0) return -half * Math.cos(toRadians(SWING));
      if (count === leafCount) return half * Math.cos(toRadians(SWING));
      return -side * half;
    };
    parts.tilt.style.rotate = `x ${mix(TILT.closed, TILT.open, openness)}deg`;
    parts.tilt.style.scale = String(mix(CLOSED_SCALE, 1, openness));
    parts.book.style.translate = `${mix(middleOf(from), middleOf(to), share)}px 0`;
    parts.book.style.rotate = `y ${SWING * (1 - opened - closed)}deg`;

    // The spine stands upright at the side of the closed book, and lies flat under the open one.
    // Each cover hangs on one of its edges.
    const spineAngle = 90 * (1 - opened - closed);
    const reach = { x: (thickness / 2) * Math.cos(toRadians(spineAngle)), z: (thickness / 2 + 1) * Math.sin(toRadians(spineAngle)) };
    const frontAngle = (180 - REST_ANGLE) * opened + REST_ANGLE * closed;
    const backAngle = REST_ANGLE * opened + (180 - REST_ANGLE) * closed;
    const place = (element, x, z, angle) => {
      element.style.translate = `${x}px 0 ${z}px`;
      element.style.rotate = `y ${-angle}deg`;
    };
    place(parts.front, -reach.x, -thickness / 2 + reach.z, frontAngle);
    place(parts.back, reach.x, -thickness / 2 - reach.z, backAngle);
    place(parts.spine, -reach.x, -thickness / 2 + reach.z, -spineAngle);
    parts.spine.style.scale = `${thickness / (pageWidth * SPINE_WIDTH)} 1`;

    const coverWidth = pageWidth * COVER_WIDTH;
    const edges = [0, ...[frontAngle, backAngle].map((angle) => coverWidth * Math.cos(toRadians(angle)))];
    const [leftEdge, rightEdge] = [Math.min(...edges), Math.max(...edges)];
    parts.shadow.style.translate = `${leftEdge + pageWidth * 0.045}px ${pageWidth * 0.06}px ${-thickness * 1.4}px`;
    parts.shadow.style.scale = `${(rightEdge - leftEdge) / coverWidth} 1`;

    // The open pages: the ones under a page that is being turned, or the two of this stop
    // A closed book keeps the page under its cover, whose lower edge can be seen
    const lastPage = leafCount * 2 - 2;
    const leftFace = turning === null ? Math.min(from.turned * 2 - 1, lastPage - 1) : turning * 2 - 1;
    const rightFace = turning === null ? Math.max(from.turned * 2, 2) : turning * 2 + 2;
    this.#drawHalf(parts.left, leftFace, rest, -1, { lastPage, pageWidth, openness, depth: thickness * mix(1, leftFace / 2 / leafCount, openness) });
    this.#drawHalf(parts.right, rightFace, rest, 1, { lastPage, pageWidth, openness, depth: thickness * mix(1, 1 - rightFace / 2 / leafCount, openness) });
    const shades = turning === null || turning === 0 || turning === leafCount - 1 ? [0, 0] : [share * PAGE_SHADOW, (1 - share) * PAGE_SHADOW];
    parts.left.lastElementChild.style.opacity = String(shades[0]);
    parts.right.lastElementChild.style.opacity = String(shades[1]);

    parts.book.toggleAttribute('data-turning', turning !== null);
    if (turning === null) this.#dropLeaf();
    else this.#drawLeaf(turning, share, { frontAngle, backAngle, pageHeight });
  }

  /** One side of the open book: the page on top, and the edges of those below it. */
  #drawHalf(half, face, rest, side, { lastPage, pageWidth, openness, depth }) {
    const isShown = face >= 1 && face <= lastPage;
    show(half, isShown);
    half.style.rotate = `y ${-side * rest}deg`;
    for (const element of half.querySelectorAll('[data-face]')) show(element, isShown && Number(element.dataset.face) === face);
    half.querySelectorAll('[data-sheet]').forEach((sheet, index) => {
      const sheetFace = face + side * 2 * (index + 1);
      const isThere = isShown && sheetFace >= 1 && sheetFace <= lastPage;
      show(sheet, isThere);
      if (!isThere) return;
      sheet.dataset.paper = paperOf(sheetFace);
      sheet.style.translate = `${side * (index + 1) * SHEET.fan * openness * pageWidth}px 0 ${-(index + 1) * SHEET.depth * pageWidth}px`;
    });
    if (!isShown) return;
    const edge = half.querySelector('[data-edge]');
    edge.style.scale = `1 ${depth / pageWidth}`;
    // Reaches the rim of the closed covers, which would hide it otherwise
    edge.style.translate = `0 ${(1 - openness) * pageWidth * 0.014}px`;
  }

  // --- The page that is being turned -----------------------------------------------------------

  #drawLeaf(index, share, { frontAngle, backAngle }) {
    const { leafCount, pageWidth, isSingle } = this.#book;
    const isFirst = index === 0;
    const isLast = index === leafCount - 1;
    if (this.#leaf?.index !== index) this.#buildLeaf(index, isFirst || isLast ? 1 : isSingle ? STRIPS.single : STRIPS.spread);

    // The first and the last page are glued to the covers, which do not bend
    if (isFirst || isLast) {
      const angle = isFirst ? frontAngle : backAngle;
      const away = isFirst ? 2 : -2;
      const strip = this.#leaf.strips[0];
      strip.element.style.translate = `${Math.sin(toRadians(angle)) * away}px 0 ${-Math.cos(toRadians(angle)) * away}px`;
      strip.element.style.rotate = `y ${-angle}deg`;
      return;
    }
    bendLeaf(share, this.#leaf.strips.length).forEach(({ x, z, angle, shadeFrom, shadeTo }, position) => {
      const { element, shades } = this.#leaf.strips[position];
      element.style.translate = `${x * pageWidth}px 0 ${z * pageWidth + 1}px`;
      element.style.rotate = `y ${-angle}deg`;
      for (const [inner, outer] of shades) {
        inner.style.opacity = String(shadeFrom);
        outer.style.opacity = String(shadeTo);
      }
    });
  }

  #buildLeaf(index, count) {
    this.#dropLeaf();
    const { pageWidth, pageHeight } = this.#book;
    const width = pageWidth / count;
    const make = (className, parent) => {
      const element = document.createElement('div');
      element.className = className;
      parent.append(element);
      return element;
    };
    // The back is seen from behind, so its strips run the other way
    const makeSide = (strip, name, face, offset) => {
      const source = this.getFace(face)?.firstElementChild;
      const side = make(`memory-book__slice memory-book__slice--${name}`, strip);
      if (!source) {
        show(side, false);
        return null;
      }
      const copy = source.cloneNode(false);
      const [from, to] = [offset, offset + width + OVERLAP].map((pixels) => (pixels / pageWidth) * 100);
      for (const child of source.children) {
        const [start, end] = child.dataset.span?.split(' ').map(Number) ?? [0, 100];
        if (start <= to && end >= from) copy.append(child.cloneNode(true));
      }
      copy.style.left = `${-offset}px`;
      copy.querySelectorAll('img').forEach((image) => {
        image.decoding = 'sync'; // it is in memory already, and must not blink
        image.loading = 'eager';
      });
      side.append(copy);
      // Two gradients in opposite directions add up to an even one between any two values
      return [make('memory-book__bend memory-book__bend--inner', side), make('memory-book__bend memory-book__bend--outer', side)];
    };

    const strips = Array.from({ length: count }, (_, position) => {
      const element = make('memory-book__strip', this.parts.leaf);
      const overlap = position < count - 1 ? OVERLAP : 0;
      element.style.width = `${width + overlap}px`;
      element.style.height = `${pageHeight}px`;
      const front = makeSide(element, 'front', index * 2, position * width);
      const back = makeSide(element, 'back', index * 2 + 1, (count - 1 - position) * width - overlap);
      return { element, shades: [front, back].filter(Boolean) };
    });
    this.#leaf = { index, strips };
  }

  #dropLeaf() {
    if (!this.#leaf) return;
    this.#leaf = null;
    this.parts.leaf.replaceChildren();
  }

  dispose() {
    this.isDisposed = true;
    cancelAnimationFrame(this.#frameId);
    this.#flight.reset();
    this.#dropLeaf();
  }
}
