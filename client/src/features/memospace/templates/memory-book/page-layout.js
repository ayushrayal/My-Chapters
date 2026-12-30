import { getAspect } from '../../utils/viewer-stage.js';

/**
 * The composition of one scrapbook page. All lengths are in hundredths of the page width, so a page
 * is 100 wide and `100 * ratio` high. Angles are in degrees.
 */
const MARGIN = { side: 6, top: 5.5, bottom: 9.5 }; // the page number is at the bottom
export const BORDER = 2.3; // white paper around a photo
export const CAPTION = 8.5; // the lower border when it carries a note or the sign for audio
const ASPECT = { min: 0.68, max: 1.65 }; // extreme shapes are cropped on the page, not when opened

// Places for the prints as [centre x, centre y, width, height, angle], as shares of the free area.
// Several designs for each number of photos. In reading order, which keeps the order of the media.
const DESIGNS = {
  1: [
    [[0.5, 0.45, 0.96, 0.8, -2.2]],
    [[0.52, 0.5, 0.9, 0.86, 1.8]]
  ],
  2: [
    // Diagonal
    [[0.4, 0.235, 0.78, 0.45, -3], [0.6, 0.755, 0.78, 0.45, 2.4]],
    [[0.6, 0.235, 0.78, 0.45, 2.6], [0.4, 0.755, 0.78, 0.45, -2.8]],
    // Side by side, one lower than the other
    [[0.25, 0.36, 0.47, 0.62, -2.4], [0.75, 0.62, 0.47, 0.62, 2.2]],
    // A large one and a smaller one
    [[0.5, 0.33, 0.96, 0.62, -1.6], [0.66, 0.83, 0.6, 0.31, 3]]
  ],
  3: [
    // One large with two small ones below
    [[0.5, 0.29, 0.96, 0.55, -1.6], [0.25, 0.79, 0.47, 0.38, 2.8], [0.76, 0.8, 0.46, 0.36, -3]],
    // Two small ones above a large one
    [[0.25, 0.19, 0.47, 0.36, -3], [0.76, 0.21, 0.46, 0.38, 2.6], [0.5, 0.71, 0.96, 0.54, 1.4]],
    // A tall one, and two beside it
    [[0.3, 0.36, 0.57, 0.7, -2], [0.81, 0.24, 0.37, 0.4, 3], [0.78, 0.72, 0.42, 0.48, -2.4]],
    // Down the page in a zigzag
    [[0.33, 0.165, 0.64, 0.32, -2.6], [0.66, 0.5, 0.64, 0.32, 2.2], [0.35, 0.835, 0.64, 0.32, -1.8]]
  ],
  4: [
    // A loose collage of four
    [[0.26, 0.21, 0.5, 0.42, -2.8], [0.77, 0.26, 0.44, 0.4, 2.4], [0.24, 0.72, 0.45, 0.4, 2.2], [0.75, 0.77, 0.49, 0.42, -2]],
    [[0.23, 0.26, 0.44, 0.42, 2.4], [0.74, 0.21, 0.5, 0.4, -2.2], [0.27, 0.76, 0.52, 0.42, -2.6], [0.79, 0.71, 0.42, 0.42, 2.8]],
    // One large, a small one, and two more
    [[0.36, 0.25, 0.7, 0.48, -1.8], [0.86, 0.3, 0.28, 0.34, 3.2], [0.25, 0.77, 0.47, 0.42, 2.4], [0.76, 0.79, 0.46, 0.4, -2.6]]
  ]
};

const toRadians = (degrees) => (degrees * Math.PI) / 180;

/** Repeatable random numbers from 0 to 1: a page looks the same every time it is opened. */
export function createRandom(seed) {
  let state = (seed + 1) * 2654435761;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** The largest print of this shape that stays inside its place, even though it is turned a little. */
function fitPrint(media, [x, y, width, height, angle], area) {
  const aspect = Math.min(ASPECT.max, Math.max(ASPECT.min, getAspect(media)));
  const hasCaption = Boolean(media.note || media.audio);
  const [sin, cos] = [Math.abs(Math.sin(toRadians(angle))), Math.cos(toRadians(angle))];
  const extra = { width: BORDER * 2, height: BORDER + (hasCaption ? CAPTION : BORDER) };
  // The bounds of the turned print: w * cos + h * sin wide and h * cos + w * sin high
  const [maxWidth, maxHeight] = [width * area.width, height * area.height];
  const photoWidth = Math.min(
    (maxWidth - extra.width * cos - extra.height * sin) / (cos + sin / aspect),
    (maxHeight - extra.height * cos - extra.width * sin) / (cos / aspect + sin)
  );
  return {
    media,
    hasCaption,
    x: area.left + x * area.width,
    y: area.top + y * area.height,
    width: photoWidth + extra.width,
    height: photoWidth / aspect + extra.height,
    photoWidth,
    photoHeight: photoWidth / aspect,
    angle
  };
}

/** Distance from a point to a turned rectangle, 0 inside it. */
export function distanceTo({ x, y, width, height, angle }, point) {
  const [sin, cos] = [Math.sin(toRadians(angle)), Math.cos(toRadians(angle))];
  const [dx, dy] = [point.x - x, point.y - y];
  const across = Math.abs(dx * cos + dy * sin) - width / 2;
  const down = Math.abs(dy * cos - dx * sin) - height / 2;
  return Math.hypot(Math.max(0, across), Math.max(0, down));
}

const LARGE = ['sunflower', 'stamp', 'camera', 'map', 'plane', 'suitcase', 'compass', 'mountain'];
const SMALL = ['star', 'leaf', 'heart', 'sun', 'arrow', 'daisy', 'cloud', 'stars'];
const STICKERS = { perPage: 3, max: 13, large: 8.5, min: 4.2, gap: 1.6, edge: 2 };
const GRID = 2;

/**
 * Finds the largest empty spots, and puts a sticker into each. A sticker is a circle of its
 * `radius`, so it can never lie on a photo.
 */
function placeStickers(prints, height, pageIndex, random) {
  const stickers = [];
  const number = { x: 50, y: height - 4, width: 12, height: 5, angle: 0 };
  while (stickers.length < STICKERS.perPage) {
    let best = null;
    for (let y = GRID; y < height; y += GRID) {
      for (let x = GRID; x < 100; x += GRID) {
        const point = { x, y };
        const radius = Math.min(
          STICKERS.max,
          x - STICKERS.edge,
          100 - x - STICKERS.edge,
          y - STICKERS.edge,
          height - y - STICKERS.edge,
          ...[...prints, number].map((print) => distanceTo(print, point) - STICKERS.gap),
          // Others keep more distance, which spreads them over the page
          ...stickers.map((other) => Math.hypot(other.x - x, other.y - y) - other.radius - 14)
        );
        if (radius > (best?.radius ?? STICKERS.min)) best = { ...point, radius };
      }
    }
    if (!best) break;
    const isLarge = best.radius >= STICKERS.large;
    const kinds = isLarge ? LARGE : SMALL;
    const kind = kinds[(pageIndex * 3 + stickers.length) % kinds.length];
    const nearest = prints.reduce((a, b) => (distanceTo(a, best) <= distanceTo(b, best) ? a : b));
    stickers.push({
      ...best,
      radius: isLarge ? best.radius : Math.min(best.radius, 6.5),
      kind,
      // An arrow points at the closest photo, everything else is just a little crooked
      angle: kind === 'arrow' ? (Math.atan2(nearest.y - best.y, nearest.x - best.x) * 180) / Math.PI : (random() - 0.5) * 24
    });
  }
  return stickers;
}

const SCRAPS = ['kraft', 'ruled', 'gingham', 'map'];
const TAPES = ['stripes', 'dots', 'plain', 'check'];

/**
 * @param {{ items: object[], pageIndex: number, ratio: number }} page
 * @returns {{ prints: object[], stickers: object[], scraps: object[] }}
 */
export function arrangePage({ items, pageIndex, ratio }) {
  const height = 100 * ratio;
  const random = createRandom(pageIndex);
  const area = { left: MARGIN.side, top: MARGIN.top, width: 100 - MARGIN.side * 2, height: height - MARGIN.top - MARGIN.bottom };
  const designs = DESIGNS[items.length];
  // The design that shows these shapes largest wins. The preferred one changes from page to page.
  const candidates = designs.map((places, index) => {
    const prints = places.map((place, item) => fitPrint(items[item], place, area));
    const areas = prints.map((print) => print.photoWidth * print.photoHeight);
    const score = areas.reduce((sum, value) => sum + value, 0) + Math.min(...areas) * items.length;
    return { prints, score: score * (index === pageIndex % designs.length ? 1.25 : 1) };
  });
  const { prints } = candidates.reduce((best, next) => (next.score > best.score ? next : best));

  prints.forEach((print, index) => {
    print.tape = (index + pageIndex) % 3 === 2 ? null : { kind: TAPES[(pageIndex + index) % TAPES.length], angle: (random() - 0.5) * 10, shift: (random() - 0.5) * 30 };
  });
  const under = prints[pageIndex % prints.length];
  const scraps = [
    { kind: SCRAPS[pageIndex % SCRAPS.length], x: under.x + 1.5, y: under.y + 1, width: under.width + 5, height: under.height + 4, angle: under.angle - Math.sign(under.angle) * 5.5 }
  ];
  return { prints, scraps, stickers: placeStickers(prints, height, pageIndex, random) };
}

/**
 * How a thing on the page is placed. `data-span` says from where to where it reaches across the
 * page: while the page is turned, each strip only gets a copy of what can be seen in it.
 */
export function placeOnPage({ x, y, width, height, angle }) {
  const units = (value) => `calc(var(--unit) * ${value.toFixed(2)})`;
  const reach = (width * Math.abs(Math.cos(toRadians(angle))) + height * Math.abs(Math.sin(toRadians(angle)))) / 2 + 3; // and its shadow
  return {
    'data-span': `${Math.floor(x - reach)} ${Math.ceil(x + reach)}`,
    style: { left: units(x - width / 2), top: units(y - height / 2), width: units(width), height: units(height), rotate: `${angle.toFixed(2)}deg` }
  };
}
