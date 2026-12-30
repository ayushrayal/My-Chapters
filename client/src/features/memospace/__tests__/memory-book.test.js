import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindBook, facesAround, fillPages, fitBook, lastView, MAX_PER_PAGE, viewAt, viewOfFace } from '../templates/memory-book/binding.js';
import { BookStage } from '../templates/memory-book/book-stage.js';
import { arrangePage, BORDER, distanceTo } from '../templates/memory-book/page-layout.js';
import { bendLeaf, pullToProgress, REST_ANGLE, shadeOf } from '../templates/memory-book/paper.js';

const SHAPES = [[1600, 1200], [1200, 1600], [1600, 900], [1200, 1200], [1080, 1920], [4000, 1000], [0, 0]];
const makeMedia = (count, shift = 0) =>
  Array.from({ length: count }, (_, index) => {
    const [width, height] = SHAPES[(index * 3 + shift) % SHAPES.length];
    return { id: `m${index}`, width, height, note: index % 3 === 0 ? 'A note' : '', audio: index % 4 === 0 ? {} : null };
  });

describe('Pages of the book', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 10, 20, 30, 61, 200])('keeps the order of %i items, with at most 4 on a page', (count) => {
    const media = makeMedia(count);
    const pages = fillPages(media);
    expect(pages.flatMap(({ items }) => items)).toEqual(media);
    expect(Math.max(...pages.map(({ items }) => items.length))).toBeLessThanOrEqual(MAX_PER_PAGE);
    if (count > 1) expect(Math.min(...pages.map(({ items }) => items.length))).toBeGreaterThan(1);
    pages.forEach(({ firstIndex, items }) => expect(media[firstIndex]).toBe(items[0]));
  });

  it('grows with the number of photos', () => {
    const spreads = (count) => bindBook(makeMedia(count)).length / 2 - 1;
    expect([spreads(3), spreads(10), spreads(20), spreads(30)]).toEqual([1, 3, 4, 6]);
  });

  it('always has two covers and an even number of pages between them', () => {
    for (let count = 1; count < 60; count += 1) {
      const faces = bindBook(makeMedia(count));
      expect([faces[0].kind, faces[1].kind, faces.at(-1).kind]).toEqual(['cover', 'title', 'back']);
      expect(faces.length % 2).toBe(0);
    }
  });

  it('follows a new order of the media', () => {
    const media = makeMedia(8);
    const moved = [media[7], ...media.slice(0, 7)];
    expect(bindBook(moved)[2].items[0].id).toBe('m7');
  });
});

describe('Stops of the reader', () => {
  it('shows two pages at a time, or one after another on a phone', () => {
    expect([0, 1, 2, 3].map((view) => viewAt(view, 3, false).turned)).toEqual([0, 1, 2, 3]);
    expect([0, 1, 2, 3, 4, 5].map((view) => viewAt(view, 3, true))).toEqual([
      { turned: 0, side: 0 },
      { turned: 1, side: -1 },
      { turned: 1, side: 1 },
      { turned: 2, side: -1 },
      { turned: 2, side: 1 },
      { turned: 3, side: 0 }
    ]);
  });

  it.each([true, false])('finds the stop of every page (one at a time: %s)', (isSingle) => {
    for (let face = 0; face < 12; face += 1) {
      const view = viewOfFace(face, 6, isSingle);
      const { turned, side } = viewAt(view, 6, isSingle);
      expect(view).toBeLessThanOrEqual(lastView(6, isSingle));
      expect([turned * 2 - 1, turned * 2]).toContain(face);
      if (isSingle && turned > 0 && turned < 6) expect(side).toBe(face % 2 === 1 ? -1 : 1);
    }
  });

  it('only keeps the pages around the open ones', () => {
    expect(facesAround(0, 40)).toEqual([0, 1, 2]);
    expect(facesAround(10, 40)).toEqual([17, 18, 19, 20, 21, 22]);
    expect(facesAround(20, 40)).toEqual([37, 38, 39]);
  });
});

describe('Size of the book', () => {
  it.each([[360, 740], [390, 844], [430, 932]])('shows one page, almost as wide as a phone of %i x %i', (width, height) => {
    const fit = fitBook({ width, height: height - 140 });
    expect(fit.isSingle).toBe(true);
    expect(fit.pageWidth).toBeGreaterThan(width * 0.75);
    expect(fit.pageWidth).toBeLessThan(width * 0.9);
    expect(fit.pageHeight).toBeLessThan(height - 140);
  });

  it.each([[768, 1024], [1024, 768], [1440, 900], [1920, 1080], [844, 390]])('shows both pages on %i x %i', (width, height) => {
    const fit = fitBook({ width, height: height - 140 });
    expect(fit.isSingle).toBe(false);
    expect(fit.pageWidth * 2).toBeLessThan(width);
    expect(fit.pageHeight).toBeLessThan(height - 140);
  });
});

describe('Composition of a page', () => {
  const cases = [1, 2, 3, 4].flatMap((count) => [1.2, 1.3, 1.75].flatMap((ratio) => Array.from({ length: 14 }, (_, pageIndex) => ({ count, ratio, pageIndex }))));
  /** Points along the edge of a turned rectangle. */
  const outlineOf = ({ x, y, width, height, angle }) => {
    const [sin, cos] = [Math.sin((angle * Math.PI) / 180), Math.cos((angle * Math.PI) / 180)];
    const points = [];
    for (let step = -1; step <= 1.001; step += 0.1) for (const [a, b] of [[step, -1], [step, 1], [-1, step], [1, step]]) points.push([(a * width) / 2, (b * height) / 2]);
    return points.map(([dx, dy]) => ({ x: x + dx * cos - dy * sin, y: y + dx * sin + dy * cos }));
  };

  it('keeps every print on the page and apart from the others', () => {
    for (const { count, ratio, pageIndex } of cases) {
      const { prints } = arrangePage({ items: makeMedia(count, pageIndex), pageIndex, ratio });
      expect(prints.map(({ media }) => media.id)).toEqual(makeMedia(count).map(({ id }) => id));
      for (const print of prints) {
        expect(print.photoWidth).toBeGreaterThan(14);
        for (const { x, y } of outlineOf(print)) {
          expect(x).toBeGreaterThan(0);
          expect(x).toBeLessThan(100);
          expect(y).toBeGreaterThan(0);
          expect(y).toBeLessThan(ratio * 100);
          for (const other of prints) {
            // Only the white borders may touch
            const photo = { ...other, width: other.photoWidth, height: other.height - BORDER * 2 };
            if (other !== print) expect(distanceTo(photo, { x, y })).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('never puts a sticker on a photo, on another sticker or over the edge, and never too many', () => {
    for (const { count, ratio, pageIndex } of cases) {
      const { prints, stickers } = arrangePage({ items: makeMedia(count, pageIndex), pageIndex, ratio });
      expect(stickers.length).toBeLessThanOrEqual(3);
      stickers.forEach((sticker, index) => {
        prints.forEach((print) => expect(distanceTo(print, sticker)).toBeGreaterThanOrEqual(sticker.radius));
        stickers.slice(index + 1).forEach((other) => expect(Math.hypot(other.x - sticker.x, other.y - sticker.y)).toBeGreaterThan(sticker.radius + other.radius));
        expect(Math.min(sticker.x, 100 - sticker.x, sticker.y, ratio * 100 - sticker.y)).toBeGreaterThanOrEqual(sticker.radius);
      });
    }
  });

  it('looks the same every time', () => {
    const page = { items: makeMedia(3), pageIndex: 5, ratio: 1.3 };
    expect(arrangePage(page)).toEqual(arrangePage(page));
  });
});

describe('Turning paper', () => {
  it('starts and ends flat, and is one piece all the way', () => {
    const count = 9;
    bendLeaf(0, count).forEach(({ angle, shadeFrom }) => expect([angle, shadeFrom]).toEqual([REST_ANGLE, 0]));
    bendLeaf(1, count).forEach(({ angle }) => expect(angle).toBeCloseTo(180 - REST_ANGLE));
    for (let progress = 0; progress <= 1; progress += 0.05) {
      const strips = bendLeaf(progress, count);
      strips.slice(1).forEach(({ x, z, shadeFrom }, index) => {
        const before = strips[index];
        expect(Math.hypot(x - before.x, z - before.z)).toBeCloseTo(1 / count);
        expect(shadeFrom).toBeCloseTo(before.shadeTo);
        expect(z).toBeGreaterThanOrEqual(0); // never through the pages below
      });
    }
  });

  it('bends towards the reader first, and hangs back on the way down', () => {
    const [up, down] = [bendLeaf(0.25, 9), bendLeaf(0.75, 9)];
    expect(up.at(-1).angle).toBeGreaterThan(up[0].angle + 30);
    expect(down.at(-1).angle).toBeLessThan(down[0].angle - 30);
    expect(shadeOf(90)).toBeGreaterThan(shadeOf(30));
  });

  it('follows the finger from one side to the other', () => {
    expect(pullToProgress(0, 500)).toBe(0);
    expect(pullToProgress(500, 500)).toBeCloseTo(0.5);
    expect(pullToProgress(1400, 500)).toBeCloseTo(1);
  });
});

describe('BookStage', () => {
  const NAMES = ['tilt', 'book', 'shadow', 'spine', 'front', 'back', 'left', 'right', 'leaf', 'flight', 'scrim'];
  let frames;
  let clock;
  let stage;
  let views;
  let faces;
  const run = (ms) => {
    for (const end = clock + ms; clock < end; ) {
      clock += 16;
      frames.splice(0).forEach((frame) => frame(clock));
    }
  };
  const create = ({ leafCount = 4, isSingle = false, reduceMotion = false } = {}) => {
    const parts = Object.fromEntries(NAMES.map((name) => [name, document.createElement('div')]));
    for (const side of ['left', 'right']) parts[side].innerHTML = '<span data-sheet></span><span data-edge></span><span></span>';
    faces = new Map();
    for (let index = 1; index < leafCount * 2 - 1; index += 1) {
      const face = document.createElement('div');
      face.dataset.face = index;
      face.innerHTML = `<div class="book-page"><img src="x${index}"></div>`;
      parts[index % 2 ? 'left' : 'right'].prepend(face);
      faces.set(index, face);
    }
    views = [];
    stage = new BookStage({ parts, getFace: (index) => faces.get(index), findPhoto: () => null, reduceMotion, onView: (view) => views.push(view) });
    stage.setBook({ leafCount, isSingle, pageWidth: 400, pageHeight: 520 });
    run(32);
    return parts;
  };
  const visible = () => [...faces].filter(([, face]) => face.style.visibility === 'visible').map(([index]) => index);

  beforeEach(() => {
    [frames, clock] = [[], 1000];
    vi.stubGlobal('requestAnimationFrame', (frame) => frames.push(frame));
    vi.stubGlobal('cancelAnimationFrame', () => {});
  });
  afterEach(() => {
    stage.dispose();
    vi.unstubAllGlobals();
  });

  it('opens, turns and closes, and turns back again', () => {
    const { leaf } = create();
    stage.turn(1);
    run(1500);
    expect([views.at(-1), visible()]).toEqual([1, [1, 2]]);
    stage.turn(1);
    run(400);
    expect(leaf.children.length).toBe(9);
    expect(visible()).toEqual([1, 4]); // what lies under the page that is being turned
    expect(leaf.querySelectorAll('img[src="x2"]').length).toBeGreaterThan(0);
    expect(leaf.querySelectorAll('img[src="x3"]').length).toBeGreaterThan(0);
    run(1200);
    expect([views.at(-1), visible(), leaf.children.length]).toEqual([2, [3, 4], 0]);
    stage.turn(-1);
    run(1500);
    expect([views.at(-1), visible()]).toEqual([1, [1, 2]]);
    stage.turn(10);
    run(6000);
    expect(views.at(-1)).toBe(4);
  });

  it('stops drawing when nothing moves', () => {
    create();
    expect(frames).toHaveLength(0);
  });

  it('follows a finger, and falls back or turns when it is let go', () => {
    const { leaf } = create();
    stage.show(1);
    run(50);
    stage.pull(-120);
    run(16);
    expect(leaf.children.length).toBe(9);
    stage.drop(0);
    run(1000);
    expect(stage.view).toBe(1);
    stage.pull(-120);
    stage.drop(-900); // thrown
    run(1200);
    expect(stage.view).toBe(2);
    stage.pull(700);
    stage.drop(0);
    run(1200);
    expect(stage.view).toBe(1);
    stage.pull(-700);
    stage.drop(0, true); // the system took over the touch
    run(1200);
    expect(stage.view).toBe(1);
  });

  it('lands right after a slow drag, however long the page was held', () => {
    create();
    stage.show(1);
    run(50);
    stage.pull(-300);
    run(16);
    clock += 3000; // the finger rests, and nothing is drawn
    stage.pull(-620);
    stage.drop(0);
    run(700);
    expect(stage.view).toBe(2);
  });

  it('cannot be turned past its covers', () => {
    create();
    stage.turn(-1);
    stage.pull(300);
    stage.drop(900);
    run(500);
    expect([stage.view, views]).toEqual([0, []]);
  });

  it('lifts the page under the mouse without turning it', () => {
    const { leaf } = create();
    stage.show(1);
    run(50);
    stage.peek(1);
    run(400);
    expect([leaf.children.length, stage.view]).toEqual([9, 1]);
    stage.peek(0);
    run(400);
    expect(leaf.children.length).toBe(0);
  });

  it('turns at once for people who prefer less motion', () => {
    const { leaf } = create({ reduceMotion: true });
    stage.turn(1);
    run(32);
    expect([stage.view, leaf.children.length]).toEqual([1, 0]);
  });

  it('stays at the same page when a phone is turned sideways', () => {
    create({ isSingle: true });
    stage.show(4); // the right page of the second spread
    stage.setBook({ leafCount: 4, isSingle: false, pageWidth: 300, pageHeight: 390 });
    expect(stage.view).toBe(2);
    stage.setBook({ leafCount: 4, isSingle: true, pageWidth: 300, pageHeight: 390 });
    expect(viewAt(stage.view, 4, true).turned).toBe(2);
  });

  it('waits for pages that are not there yet', () => {
    create();
    stage.show(1);
    const face = faces.get(4);
    faces.delete(4);
    stage.turn(1);
    run(500);
    expect(stage.view).toBe(1);
    faces.set(4, face);
    stage.setBook({ leafCount: 4, isSingle: false, pageWidth: 400, pageHeight: 520 });
    run(1500);
    expect(stage.view).toBe(2);
  });

  it('brings a photo to its place on the screen and back', async () => {
    const { flight, scrim } = create();
    let hasArrived = false;
    stage.focus('m1', { picture: { left: 100, top: 50, width: 400, height: 300 } }).then(() => (hasArrived = true));
    run(700);
    await Promise.resolve();
    expect(hasArrived).toBe(true);
    expect([flight.style.translate, flight.style.scale, flight.style.rotate, scrim.style.opacity]).toEqual(['100px 50px', '1', '0deg', '1']);
    stage.setZoom({ scale: 2, x: 10, y: 0 });
    run(16);
    expect(flight.style.scale).toBe('2');
    stage.releaseFocus();
    run(700);
    expect(flight.style.visibility).toBe('hidden');
  });
});
