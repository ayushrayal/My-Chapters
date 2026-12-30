/**
 * How a memory becomes a book: which photos share a page, which pages there are, and what the
 * reader sees one after another. Knows nothing about pixels or the page.
 *
 * A leaf is one sheet of paper. It has a front (a right page) and a back (a left page). The front
 * of leaf `n` is face `2n` and its back is face `2n + 1`. The first and last face are the covers.
 */
export const MAX_PER_PAGE = 4;
const RHYTHM = [3, 2, 4, 2, 3]; // photos on one page after another, so that no two spreads look alike

/** Puts the media on pages, in order. Never more than `MAX_PER_PAGE`, and no single photo left over. */
export function fillPages(media) {
  const pages = [];
  for (let start = 0; start < media.length; ) {
    const left = media.length - start;
    let count = Math.min(RHYTHM[pages.length % RHYTHM.length], left);
    if (left - count === 1) count += count < MAX_PER_PAGE ? 1 : -1;
    pages.push({ firstIndex: start, items: media.slice(start, start + count) });
    start += count;
  }
  return pages;
}

/** All faces of the book, from the front cover to the back cover. Always an even number. */
export function bindBook(media) {
  const pages = fillPages(media).map((page) => ({ kind: 'photos', ...page }));
  const inside = [{ kind: 'title' }, ...pages];
  if (inside.length % 2 === 1) inside.push({ kind: 'end' });
  return [{ kind: 'cover' }, ...inside.map((face, index) => ({ ...face, number: index + 1 })), { kind: 'back' }];
}

/**
 * What is on the screen at one stop of the reader. `turned` is the number of leaves on the left,
 * and `side` the page in the middle when only one fits (-1 left, 1 right).
 */
export function viewAt(view, leafCount, isSingle) {
  if (!isSingle) return { turned: view, side: 0 };
  if (view === 0) return { turned: 0, side: 0 };
  if (view === lastView(leafCount, true)) return { turned: leafCount, side: 0 };
  return { turned: Math.ceil(view / 2), side: view % 2 === 1 ? -1 : 1 };
}

/** The number of the last stop, the closed book seen from behind. */
export const lastView = (leafCount, isSingle) => (isSingle ? leafCount * 2 - 1 : leafCount);

/** The stop at which a face can be read. */
export function viewOfFace(face, leafCount, isSingle) {
  const turned = Math.ceil(face / 2);
  if (!isSingle || turned === 0) return turned;
  if (turned === leafCount) return lastView(leafCount, true);
  return turned * 2 - (face % 2 === 1 ? 1 : 0);
}

/** The faces to keep ready: the open pages, and the ones a turn in either direction uncovers. */
export function facesAround(turned, faceCount) {
  const from = Math.max(0, turned * 2 - 3);
  const to = Math.min(faceCount - 1, turned * 2 + 2);
  return Array.from({ length: to - from + 1 }, (_, index) => from + index);
}

const SIDE_SPACE = 0.025; // of the width of the screen, on both sides of the open book
const SPREAD_RATIO = 1.3; // height of a page divided by its width
const SINGLE_RATIO = { min: 1.2, max: 1.75 };
const SMALLEST_SPREAD_PAGE = 270; // pixels. Below this, one page at a time is easier to look at
const BINDING = { across: 1.07, down: 1.1 }; // the covers and the fanned pages around the paper

/**
 * The size of a page for the free space on the screen. An upright phone gets one taller page at a
 * time, almost as wide as the screen, instead of a tiny spread.
 */
export function fitBook({ width, height }) {
  const spread = Math.min((width * (1 - SIDE_SPACE * 2)) / (2 * BINDING.across), height / (SPREAD_RATIO * BINDING.down));
  const singleWidth = width * 0.84;
  const ratio = Math.min(SINGLE_RATIO.max, Math.max(SINGLE_RATIO.min, height / BINDING.down / singleWidth));
  const single = Math.min(singleWidth, height / (ratio * BINDING.down));
  const isSingle = spread < SMALLEST_SPREAD_PAGE && single > spread * 1.25;
  const pageWidth = Math.max(1, Math.floor(isSingle ? single : spread));
  return { isSingle, ratio: isSingle ? ratio : SPREAD_RATIO, pageWidth, pageHeight: Math.round(pageWidth * (isSingle ? ratio : SPREAD_RATIO)) };
}
