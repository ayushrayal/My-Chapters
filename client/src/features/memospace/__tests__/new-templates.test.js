import { describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { getAspect } from '../utils/viewer-stage.js';
import { arrangeNodes, getExtent, getHomeView as getOrbitHome, getHubBeside, limitView } from '../templates/orbit-gallery/layout.js';
import { FocusFlight } from '../templates/shared/focus-flight.js';
import { wheelFactor } from '../templates/shared/useStageGestures.js';
import { CameraRig } from '../templates/world-gallery/camera-rig.js';
import { fillInOrder, getHomeView as getWorldHome, planPark } from '../templates/world-gallery/layout.js';

const SHAPES = [[1600, 1200], [1200, 1600], [1920, 1080], [1000, 1000], [900, 1600], [null, null]];
const makeMedia = (count) => Array.from({ length: count }, (_, i) => ({ id: `m${i}`, width: SHAPES[i % 6][0], height: SHAPES[i % 6][1] }));
const COUNTS = [1, 2, 3, 5, 6, 10, 20, 26, 27, 30, 38, 57, 70, 150, 200];

describe('Orbit Gallery layout', () => {
  const overlaps = (a, b) => Math.abs(a.x - b.x) < (a.width + b.width) / 2 - 1 && Math.abs(a.y - b.y) < (a.height + b.height) / 2 - 1;

  it.each(COUNTS)('gives each of %i items its own place around the centre', (count) => {
    for (const ratio of [0.55, 1.9]) {
      const nodes = arrangeNodes(makeMedia(count), ratio);
      expect(nodes.map(({ media }) => media.id)).toEqual(makeMedia(count).map(({ id }) => id));
      let hits = 0;
      nodes.forEach((a, i) => nodes.slice(i + 1).forEach((b) => (hits += overlaps(a, b) ? 1 : 0)));
      expect(hits).toBe(0);
      expect(nodes.every((node) => !overlaps(node, { x: 0, y: 0, width: 20, height: 20 }))).toBe(true); // the point stays free
      nodes.forEach((node) => expect(node.width / node.height).toBeCloseTo(getAspect(node.media)));
    }
  });

  it('is balanced: every quarter around the centre has its share', () => {
    const nodes = arrangeNodes(makeMedia(38), 1.6);
    const quarters = [0, 0, 0, 0];
    for (const { x, y } of nodes) quarters[(x > 0 ? 1 : 0) + (y > 0 ? 2 : 0)] += 1;
    expect(Math.min(...quarters)).toBeGreaterThanOrEqual(6);
  });

  it('always places the same memory the same way', () => {
    expect(arrangeNodes(makeMedia(38), 1.6)).toEqual(arrangeNodes(makeMedia(38), 1.6));
  });

  it('shows everything on a desktop, and keeps pictures recognisable on a phone', () => {
    const screen = { width: 1440, height: 900, top: 84, bottom: 80 };
    const extent = getExtent(arrangeNodes(makeMedia(38), 1.95));
    const home = getOrbitHome(extent, screen);
    expect(home.x - extent.left * home.zoom).toBeGreaterThanOrEqual(0);
    expect(home.x + extent.right * home.zoom).toBeLessThanOrEqual(1440);
    expect(home.y + extent.bottom * home.zoom).toBeLessThanOrEqual(820.5);

    const phone = getOrbitHome(getExtent(arrangeNodes(makeMedia(70), 0.6)), { ...screen, width: 360, height: 740 });
    expect(phone.zoom).toBeGreaterThanOrEqual(0.62);
    expect(phone.minZoom).toBeLessThan(phone.zoom); // and it can be zoomed out to see all
    expect(phone.x).toBe(180);
  });

  it('never lets the pictures be dragged away', () => {
    const extent = { left: 400, right: 400, top: 300, bottom: 300 };
    const view = limitView({ x: 9999, y: -9999, zoom: 1 }, extent, { width: 1000, height: 800 });
    expect(view).toEqual({ x: 900, y: 100, zoom: 1 });
  });

  it('moves the central point out from behind an opened picture', () => {
    const rect = { left: 300, top: 200, width: 600, height: 400 };
    const hub = getHubBeside(rect, { x: 200, y: 30 }, { width: 1400, height: 900 });
    expect(hub.x).toBeLessThan(300);
  });
});

describe('3D World Gallery layout', () => {
  it.each(COUNTS)('hangs %i items in order, inside their wall and apart from each other', (count) => {
    const { items, walls } = planPark(makeMedia(count));
    expect(items.map(({ media }) => media.id)).toEqual(makeMedia(count).map(({ id }) => id));
    for (const wall of walls) {
      const own = items.filter((item) => item.wall === wall.id);
      own.forEach((a, i) => {
        expect(Math.abs(a.along) + a.width / 2).toBeLessThan(wall.length / 2 - 1.5);
        own.slice(i + 1).forEach((b) => expect(Math.abs(a.along - b.along) > (a.width + b.width) / 2 + 0.5 || Math.abs(a.y - b.y) > 2.3).toBe(true));
      });
    }
    items.forEach((item) => expect(item.width / item.height).toBeCloseTo(getAspect(item.media)));
  });

  it('uses all four walls about equally for a large collection, and only the back for a few', () => {
    const count = (plan, id) => plan.items.filter(({ wall }) => wall === id).length;
    const large = planPark(makeMedia(38));
    for (const id of ['left', 'back', 'right', 'front']) expect(count(large, id)).toBeGreaterThanOrEqual(8);
    const small = planPark(makeMedia(4));
    expect(count(small, 'back')).toBe(4);
    expect(small.isFrontOpen).toBe(true);
  });

  it('puts pictures against the wall, facing inwards', () => {
    const { items, width, depth } = planPark(makeMedia(38));
    for (const { x, z, normal } of items) {
      expect(normal.x ? x : z).toBeCloseTo(normal.x ? (-normal.x * width) / 2 : (-normal.z * depth) / 2);
      expect(Math.abs(x)).toBeLessThanOrEqual(width / 2 + 1e-6);
    }
  });

  it('grows with the collection, with more rows instead of an endless wall', () => {
    expect(planPark(makeMedia(38)).width).toBeGreaterThan(planPark(makeMedia(10)).width);
    expect(planPark(makeMedia(70)).wallHeight).toBeGreaterThan(planPark(makeMedia(38)).wallHeight);
  });

  it('fills places in order and in proportion', () => {
    const items = Array.from({ length: 9 }, (_, i) => ({ id: i, space: 1 }));
    expect(fillInOrder(items, [2, 1]).map((group) => group.map(({ id }) => id))).toEqual([[0, 1, 2, 3, 4, 5], [6, 7, 8]]);
  });
});

describe('Camera of the 3D World', () => {
  const plan = planPark(makeMedia(38));
  const makeRig = () => {
    const rig = new CameraRig();
    rig.setHome(getWorldHome(plan, 1.6), plan);
    rig.goHome();
    rig.jump();
    return rig;
  };

  const place = (rig) => {
    rig.jump();
    return rig.getView().position;
  };
  const isInside = ({ x, z }) => Math.abs(x) < plan.width / 2 && Math.abs(z) < plan.depth / 2;
  const lookOf = (rig) => {
    const { position, target } = rig.getView();
    return target.clone().sub(position).normalize();
  };

  it('turns around the park freely, but never under the floor or out of sight', () => {
    const rig = makeRig();
    rig.rotate(5, 0);
    expect(Math.abs(rig.goal.azimuth - rig.home.azimuth)).toBeGreaterThan(Math.PI * 2);
    rig.rotate(0, -50);
    expect(place(rig).y).toBeGreaterThan(0.5);
    rig.move(-50);
    expect(rig.goal.distance).toBeCloseTo(rig.maxDistance);
    rig.pan(500, 500);
    expect(Math.abs(rig.goal.target.x)).toBeLessThanOrEqual(plan.width / 2);
  });

  it('walks on for as long as one scrolls, right up to every wall, and never through it', () => {
    const wall = plan.depth / 2;
    const rig = makeRig();
    for (let i = 0; i < 20; i += 1) rig.move(0.3, new Vector3(3, 3, -wall));
    const atBack = place(rig);
    expect(atBack.z).toBeCloseTo(-wall + 1.3, 1);
    expect(atBack.y).toBeGreaterThan(0.8);

    // Turns round on the spot, and walks through the whole park to the other side
    for (let turned = 0; turned < Math.PI; turned += 0.17) rig.rotate(0.1, 0);
    expect(place(rig).distanceTo(atBack)).toBeLessThan(0.01);
    expect(lookOf(rig).z).toBeGreaterThan(0.9);
    for (let i = 0; i < 40; i += 1) rig.move(0.2);
    expect(place(rig).z).toBeCloseTo(wall - 1.3, 1);
  });

  it('covers a useful distance with one swipe on a touchpad', () => {
    const rig = makeRig();
    for (let i = 0; i < 12; i += 1) rig.move(0.3, new Vector3(0, 3, 0));
    const before = place(rig);
    // 300 pixels in small steps
    for (let i = 0; i < 60; i += 1) rig.move(Math.log(wheelFactor({ deltaY: 5, deltaMode: 0 })));
    expect(place(rig).distanceTo(before)).toBeGreaterThan(5);
  });

  it('leads out of the park backwards without a jump, until all of it is in view', () => {
    const rig = makeRig();
    for (let i = 0; i < 14; i += 1) rig.move(0.3, new Vector3(0, 3, -10));
    expect(isInside(place(rig))).toBe(true);
    let before = place(rig);
    for (let i = 0; i < 80; i += 1) {
      rig.move(-0.05);
      const after = place(rig);
      expect(after.distanceTo(before)).toBeLessThan(6);
      before = after;
    }
    expect(isInside(before)).toBe(false);
    expect(rig.goal.target.distanceTo(rig.home.target)).toBeLessThan(1);
  });

  it('can look up to the island and down to the grass from inside', () => {
    const rig = makeRig();
    rig.goToPlace({ x: 5, y: 0, z: 5 });
    rig.rotate(0, 5);
    rig.jump();
    expect(lookOf(rig).y).toBeGreaterThan(0.6);
    rig.rotate(0, -9);
    rig.jump();
    expect(lookOf(rig).y).toBeLessThan(-0.6);
  });

  it('walks to a tapped place, also in a corner', () => {
    const rig = makeRig();
    rig.goToPlace({ x: 4, y: 0, z: -3 });
    expect(place(rig).x).toBeCloseTo(4);
    expect(place(rig).z).toBeCloseTo(-3);
    rig.goToPlace({ x: plan.width, y: 2, z: -plan.depth });
    expect(isInside(place(rig))).toBe(true);
  });

  it('walks, steps aside, turns and rises with keys', () => {
    const rig = makeRig();
    rig.goToPlace({ x: 0, y: 0, z: 6 });
    const start = place(rig);
    for (let i = 0; i < 60; i += 1) rig.drive({ forward: 1 }, 1 / 60);
    expect(place(rig).distanceTo(start)).toBeCloseTo(8, 0);
    const y = place(rig).y;
    for (let i = 0; i < 60; i += 1) rig.drive({ up: 1 }, 1 / 60);
    expect(place(rig).y).toBeGreaterThan(y + 3);
  });

  it('faces a picture it goes to, and comes home the short way', () => {
    const rig = makeRig();
    const item = plan.items.find(({ wall }) => wall === 'right');
    rig.approach(item);
    const before = place(rig);
    expect(isInside(before)).toBe(true);
    expect(lookOf(rig).x).toBeGreaterThan(0.9);
    rig.rotate(0.01, 0); // someone who then looks around stays where they are
    expect(place(rig).distanceTo(before)).toBeLessThan(0.01);
    rig.rotate(9, 0);
    rig.jump();
    rig.goHome();
    expect(Math.abs(rig.goal.azimuth - rig.now.azimuth)).toBeLessThanOrEqual(Math.PI + 1e-6);
    expect(place(rig).distanceTo(makeRig().getView().position)).toBeLessThan(0.01);
  });

  it('follows smoothly and comes to rest', () => {
    const rig = makeRig();
    rig.rotate(0.2, 0);
    let frames = 0;
    while (rig.step(1 / 60) && frames < 600) frames += 1;
    expect(frames).toBeGreaterThan(5);
    expect(frames).toBeLessThan(200);
    expect(rig.now).toEqual(rig.goal);
  });
});

describe('Opening and closing', () => {
  const RECT = { left: 100, top: 100, width: 600, height: 400 };

  it('flies out, stays, and flies back', async () => {
    const flight = new FocusFlight();
    const arrived = vi.fn();
    const opening = flight.open('a', RECT, 500).then(arrived);
    flight.step(1000);
    expect(flight.amount).toBe(0);
    flight.step(1250);
    expect(flight.amount).toBeCloseTo(0.5);
    expect(flight.step(1500)).toBe(false);
    await opening;
    expect(arrived).toHaveBeenCalled();

    flight.close(500);
    flight.step(2000);
    flight.step(2250);
    flight.open('a', RECT, 500); // changed their mind half way: goes on from there
    expect(flight.amount).toBeCloseTo(0.5);
    flight.close(0);
    flight.step(3000);
    expect(flight.id).toBeNull();
  });

  it('moves smoothly to another place when the panel changes', () => {
    const flight = new FocusFlight();
    flight.open('a', RECT, 0);
    flight.step(0);
    flight.open('a', { ...RECT, left: 300 }, 100);
    flight.step(10);
    flight.step(60);
    expect(flight.amount).toBe(1);
    expect(flight.rect.left).toBeCloseTo(200);
  });
});

it('zooms in when scrolling up, at the same rate for every wheel', () => {
  expect(wheelFactor({ deltaY: -100, deltaMode: 0 })).toBeGreaterThan(1);
  expect(wheelFactor({ deltaY: 100, deltaMode: 0 })).toBeLessThan(1);
  expect(wheelFactor({ deltaY: -9000, deltaMode: 0 })).toBeLessThan(2);
});
