import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  findCurrentIndex,
  getAngleAt,
  getHalfAngle,
  getLookAhead,
  getRoom,
  getStops,
  getViewingAngle,
  getWallPose,
  getWallRadius,
  hangMedia,
  INNER,
  OUTER
} from '../templates/curved-gallery/layout.js';
import { Motion } from '../templates/curved-gallery/motion.js';
import { TextureCache } from '../templates/curved-gallery/texture-cache.js';
import { VideoPreview } from '../templates/curved-gallery/video-preview.js';
import { move } from '../utils/order.js';
import { getFocusLayout } from '../utils/viewer-stage.js';
import { MAX_SCALE, NO_ZOOM, pan, zoomTo } from '../utils/zoom.js';

const SHAPES = [[1600, 1200], [1200, 1600], [4000, 1000], [1080, 1920], [null, null]];
const makeMedia = (count) =>
  Array.from({ length: count }, (_, i) => ({ id: `m${i}`, width: SHAPES[i % 5][0], height: SHAPES[i % 5][1] }));
const ROOMS = [['desktop', getRoom(1280, 760)], ['phone', getRoom(360, 740)]];

describe.each(ROOMS)('hanging media on a %s', (_name, room) => {
  const { items, start, end } = hangMedia(makeMedia(60), room);

  it('uses both walls, already for two items', () => {
    expect(new Set(hangMedia(makeMedia(2), room).items.map((item) => item.wall))).toEqual(new Set([INNER, OUTER]));
    const outer = items.filter((item) => item.wall === OUTER).length;
    expect(outer).toBeGreaterThan(20);
    expect(60 - outer).toBeGreaterThan(10);
  });

  it('keeps the order in which the pictures are passed', () => {
    const angles = items.map((item) => getViewingAngle(item, room));
    expect(angles).toEqual([...angles].sort((a, b) => a - b));
    expect(items.map((item) => item.media.id)).toEqual(makeMedia(60).map((media) => media.id));
  });

  it('never lets two pictures on a wall touch', () => {
    for (const wall of [INNER, OUTER]) {
      const radius = getWallRadius(wall, room);
      const onWall = items.filter((item) => item.wall === wall);
      onWall.slice(1).forEach((item, i) => {
        const distance = (item.angle - onWall[i].angle) * radius - (item.width + onWall[i].width) / 2;
        expect(distance).toBeGreaterThan(0.4);
      });
    }
  });

  it('fits every shape on the wall without distorting it', () => {
    items.forEach((item) => {
      expect(item.width).toBeLessThanOrEqual(room.maxItemWidth + 1e-9);
      expect(item.height).toBeLessThanOrEqual(room.maxItemHeight + 1e-9);
      if (item.media.width) expect(item.width / item.height).toBeCloseTo(item.media.width / item.media.height, 5);
    });
  });

  it('can walk to the first and the last picture', () => {
    expect(findCurrentIndex(items, start, room)).toBe(0);
    expect(findCurrentIndex(items, end, room)).toBe(59);
    expect(findCurrentIndex([], start, room)).toBe(-1);
  });

  it('turns the gaze smoothly', () => {
    for (let position = start; position < end; position += 0.01) {
      expect(Math.abs(getLookAhead(items, position + 0.01, room) - getLookAhead(items, position, room))).toBeLessThan(0.08);
    }
  });
});

// The horizontal place of a point on a wall, from -1 at the left edge of the screen to 1 at the right
function project(wall, angle, position, layout, room, aspect) {
  const look = getLookAhead(layout.items, position, room) / 2; // to the left of the way ahead
  const radius = getWallRadius(wall, room);
  const bearing = Math.atan2(room.radius - radius * Math.cos(angle - position), radius * Math.sin(angle - position));
  return Math.tan(look - bearing) / (Math.tan((room.fov * Math.PI) / 360) * aspect);
}

it.each([[360, 800], [390, 844], [430, 932], [768, 1024]])('centres every picture on a %ix%i screen, uncut', (width, height) => {
  const room = getRoom(width, height);
  const layout = hangMedia(makeMedia(30), room);
  layout.items.forEach((item) => {
    const position = getViewingAngle(item, room);
    const half = getHalfAngle(item.width, getWallRadius(item.wall, room));
    const [a, b] = [-half, half].map((side) => project(item.wall, item.angle + side, position, layout, room, width / height));
    expect(Math.abs((a + b) / 2)).toBeLessThan(0.16);
    expect(Math.max(Math.abs(a), Math.abs(b))).toBeLessThan(1);
  });
});

it('finds where something beside an opened picture appears on both walls', () => {
  const room = getRoom(1280, 760);
  for (const wall of [INNER, OUTER]) {
    const angle = getAngleAt(2, 3.5, wall, room);
    const radius = getWallRadius(wall, room);
    const depth = 3.5 + (wall === OUTER ? -1 : 1) * radius * (1 - Math.cos(angle));
    expect((radius * Math.sin(angle) * 3.5) / depth).toBeCloseTo(2, 2);
  }
});

it('gives upright phones their own room, where the gaze turns to the inner wall', () => {
  const phone = getRoom(390, 844);
  expect(phone).not.toBe(getRoom(844, 390));
  expect(phone.lookAhead.inner).toBeGreaterThan(phone.lookAhead.outer);
});

it('hangs pictures facing into the corridor', () => {
  const room = getRoom(1280, 760);
  const facing = (wall) => {
    const pose = getWallPose(wall, 0, room);
    return Math.sign(Math.round(Math.sin(pose.rotationY) * 1000)); // -1 is towards the centre at angle 0
  };
  expect(facing(OUTER)).toBe(-1);
  expect(facing(INNER)).toBe(1);
});

describe('Motion', () => {
  const settle = (motion) => {
    for (let i = 0; i < 600; i += 1) motion.step(1 / 60);
    return motion.position;
  };

  it('follows its target smoothly and stops', () => {
    const motion = new Motion();
    motion.setRange(0, 10);
    motion.moveBy(2);
    motion.step(1 / 60);
    expect(motion.position).toBeGreaterThan(0);
    expect(motion.position).toBeLessThan(1);
    expect(settle(motion)).toBe(2);
    expect(motion.step(1 / 60)).toBe(false);
  });

  it('ends a swipe at a stop, and a flick at least at the next one', () => {
    const motion = new Motion();
    motion.setRange(0, 3);
    motion.jumpTo(1.1);
    const stops = [0, 1, 2, 3];
    expect(motion.findStop(stops, 0)).toBe(1);
    expect(motion.findStop(stops, 0.4)).toBe(2);
    expect(motion.findStop(stops, -0.4)).toBe(1);
    expect(motion.findStop(stops, 50)).toBe(3);
    const room = getRoom(390, 844);
    const layout = hangMedia(makeMedia(4), room);
    expect(getStops(layout, room)).toEqual([layout.start, ...layout.items.map((item) => getViewingAngle(item, room))]);
  });

  it('stays inside the corridor', () => {
    const motion = new Motion();
    motion.setRange(-1, 3);
    motion.moveBy(50);
    expect(settle(motion)).toBe(3);
    motion.moveBy(-50);
    expect(settle(motion)).toBe(-1);
    motion.fling(100);
    expect(settle(motion)).toBe(3);
  });
});

describe('TextureCache', () => {
  const setup = (options) => {
    const waiting = new Map();
    const load = vi.fn((url) => new Promise((resolve, reject) => waiting.set(url, { resolve: () => resolve({ url, dispose: vi.fn() }), reject })));
    const cache = new TextureCache({ load, ...options });
    const finish = async (url) => {
      waiting.get(url).resolve();
      await new Promise((resolve) => setTimeout(resolve));
    };
    return { cache, load, waiting, finish };
  };

  it('loads the closest first and only a few at a time', async () => {
    const { cache, load, finish } = setup({ concurrency: 2 });
    cache.request([['far', 3], ['near', 1], ['middle', 2]]);
    expect(load.mock.calls.flat()).toEqual(['near', 'middle']);
    await finish('near');
    expect(load.mock.calls.flat()).toEqual(['near', 'middle', 'far']);
    expect(cache.get('near').url).toBe('near');
    expect(cache.get('far')).toBeNull();
  });

  it('forgets waiting pictures the visitor has already passed', async () => {
    const { cache, load, finish } = setup({ concurrency: 1 });
    cache.request([['a', 1], ['b', 2]]);
    cache.request([['c', 1]]);
    await finish('a');
    expect(load.mock.calls.flat()).toEqual(['a', 'c']);
  });

  it('frees the oldest textures over the limit, but none that is needed', async () => {
    const { cache, finish } = setup({ maxTextures: 2 });
    cache.request([['a', 1], ['b', 2], ['c', 3]]);
    for (const url of ['a', 'b', 'c']) await finish(url);
    const [a, b] = [cache.get('a'), cache.get('b')];
    cache.request([['a', 1], ['c', 1]]);
    expect(b.dispose).toHaveBeenCalled();
    expect(a.dispose).not.toHaveBeenCalled();
    expect(cache.size).toBe(2);
  });

  it('remembers failures until they are retried', async () => {
    const { cache, load, waiting } = setup();
    cache.request([['a', 1]]);
    waiting.get('a').reject(new Error('404'));
    await new Promise((resolve) => setTimeout(resolve));
    cache.request([['a', 1]]);
    expect(cache.hasFailed('a')).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
    cache.retryFailed();
    cache.request([['a', 1]]);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('frees everything at the end, also what is still loading', async () => {
    const texture = { dispose: vi.fn() };
    const late = { dispose: vi.fn() };
    let finishLate;
    const cache = new TextureCache({
      load: (url) => (url === 'late' ? new Promise((resolve) => (finishLate = () => resolve(late))) : Promise.resolve(texture))
    });
    cache.request([['a', 1], ['late', 2]]);
    await new Promise((resolve) => setTimeout(resolve));
    cache.dispose();
    finishLate();
    await new Promise((resolve) => setTimeout(resolve));
    expect(texture.dispose).toHaveBeenCalled();
    expect(late.dispose).toHaveBeenCalled();
  });
});

describe('VideoPreview', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function setup({ play = () => Promise.resolve() } = {}) {
    vi.useFakeTimers();
    const videos = [];
    const create = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      const element = create(tag);
      if (tag === 'video') {
        Object.assign(element, { play: vi.fn(play), pause: vi.fn(), load: vi.fn() });
        videos.push(element);
      }
      return element;
    });
    const handlers = { onStart: vi.fn(), onStop: vi.fn() };
    return { videos, handlers, preview: new VideoPreview(handlers) };
  }

  it('plays muted, and stops one video before the next starts', () => {
    const { videos, handlers, preview } = setup();
    preview.show({ id: 'a', url: 'https://media/a' });
    vi.advanceTimersByTime(400);
    expect(videos[0].muted).toBe(true);
    videos[0].dispatchEvent(new Event('playing'));
    expect(handlers.onStart).toHaveBeenCalledWith('a', expect.anything());

    preview.show({ id: 'b', url: 'https://media/b' });
    expect(videos[0].pause).toHaveBeenCalled();
    expect(videos[0].getAttribute('src')).toBeNull();
    expect(handlers.onStop).toHaveBeenCalledWith('a');
    vi.advanceTimersByTime(400);
    expect(videos).toHaveLength(2);
  });

  it('downloads nothing for a video that is only passed', () => {
    const { videos, preview } = setup();
    preview.show({ id: 'a', url: 'https://media/a' });
    vi.advanceTimersByTime(100);
    preview.show(null);
    vi.advanceTimersByTime(1000);
    expect(videos).toHaveLength(0);
  });

  it('keeps the poster and does not insist when the browser refuses autoplay', async () => {
    const { videos, handlers, preview } = setup({ play: () => Promise.reject(new DOMException('', 'NotAllowedError')) });
    preview.show({ id: 'a', url: 'https://media/a' });
    await vi.advanceTimersByTimeAsync(400);
    preview.show({ id: 'a', url: 'https://media/a' });
    await vi.advanceTimersByTimeAsync(400);
    expect(videos).toHaveLength(1);
    expect(handlers.onStart).not.toHaveBeenCalled();
  });
});

describe('zoom', () => {
  const stage = { width: 400, height: 300 };

  it('keeps the point under the finger in place', () => {
    const point = { x: 100, y: -50 };
    const zoom = zoomTo(NO_ZOOM, 2, point, stage);
    // The same part of the picture, before and after
    expect((point.x - zoom.x) / zoom.scale).toBeCloseTo(100);
    expect((point.y - zoom.y) / zoom.scale).toBeCloseTo(-50);
  });

  it('stays within its limits', () => {
    expect(zoomTo(NO_ZOOM, 99, { x: 0, y: 0 }, stage).scale).toBe(MAX_SCALE);
    expect(zoomTo({ scale: 2, x: 50, y: 50 }, 0.5, { x: 0, y: 0 }, stage)).toEqual(NO_ZOOM);
    expect(pan({ scale: 2, x: 0, y: 0 }, 9999, -9999, stage)).toEqual({ scale: 2, x: 200, y: -150 });
    expect(pan(NO_ZOOM, 50, 50, stage)).toMatchObject({ x: 0, y: 0 });
  });
});

it.each([[360, 740], [390, 844], [430, 932], [844, 390], [768, 1024], [1280, 760], [1920, 1080]])(
  'keeps an opened picture of any shape and its panel on a %ix%i screen, clear of the controls and each other',
  (viewportWidth, viewportHeight) => {
    const contents = [{}, { note: 'Short' }, { note: 'Long note. '.repeat(180) }, { audio: {} }, { note: 'Short', audio: {} }];
    for (const aspect of [0.4, 0.75, 1, 1.78, 4]) {
      for (const content of contents) {
        const { picture, panel } = getFocusLayout({ viewportWidth, viewportHeight, aspect, ...content });
        expect(picture.left).toBeGreaterThanOrEqual(20);
        expect(picture.top).toBeGreaterThanOrEqual(72);
        expect(picture.left + picture.width).toBeLessThanOrEqual(viewportWidth - 20);
        expect(picture.top + picture.height).toBeLessThanOrEqual(viewportHeight - 16);
        expect(picture.width / picture.height).toBeCloseTo(aspect);
        expect(picture.width).toBeGreaterThan(80);

        const right = panel?.side === 'right' ? panel.left + panel.width : picture.left + picture.width;
        expect((picture.left + right) / 2).toBeCloseTo(viewportWidth / 2); // centred together
        if (!content.note && !content.audio) {
          expect(panel).toBeNull();
          continue;
        }
        expect(panel.left).toBeGreaterThanOrEqual(14);
        expect(panel.left + panel.width).toBeLessThanOrEqual(viewportWidth - 14);
        expect(panel.top + panel.maxHeight).toBeLessThanOrEqual(viewportHeight - 15);
        expect(panel.maxHeight).toBeGreaterThan(content.audio ? 124 : 70); // the player, or one line
        if (panel.side === 'right') expect(panel.left).toBeGreaterThan(picture.left + picture.width);
        else expect(panel.top).toBeGreaterThan(picture.top + picture.height);
      }
    }
  }
);

it('moves an item to another place', () => {
  expect(move(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
  expect(move(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c']);
  expect(move(['a', 'b'], 1, 2)).toEqual(['a', 'b']);
});
