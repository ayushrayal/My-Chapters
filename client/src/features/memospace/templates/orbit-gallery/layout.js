/**
 * Where the pictures of the Orbit Gallery are. All positions are relative to the central point,
 * in units of which one is a pixel before zooming.
 */
import { getAspect } from '../../utils/viewer-stage.js';

const NODE_SIDE = 100; // of a square picture of average size
const GAP = 18;
const HUB = { width: 190, height: 96, centerY: 16 }; // the point with the title under it stays free
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const SPACING = 0.9 * NODE_SIDE; // between two turns of the spiral
const FEW = 9; // up to so many are spread evenly on one ring
const ROUNDS = 90;
const MIN_NODE_ON_SCREEN = 62; // pixels, so that phones do not show a cloud of tiny pictures

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** A fixed "random" number from 0 to 1, so the same memory always looks the same. */
export function scatter(index, salt) {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

/** Every picture gets about the same area, some a little more, whatever its shape. */
function getNodeSize(aspect, index) {
  const side = NODE_SIDE * (0.78 + scatter(index, 1) * 0.5);
  const shape = clamp(aspect, 0.4, 2.6);
  const width = side * Math.sqrt(shape);
  return { width, height: width / aspect };
}

/** Moves overlapping pictures apart, along the way that needs the least movement. */
function separate(nodes) {
  for (let round = 0; round < ROUNDS; round += 1) {
    let hasMoved = false;
    for (let i = 0; i < nodes.length; i += 1) {
      const a = nodes[i];
      const hubX = (a.width + HUB.width) / 2 - Math.abs(a.x);
      const hubY = (a.height + HUB.height) / 2 - Math.abs(a.y - HUB.centerY);
      if (hubX > 0 && hubY > 0) {
        if (hubX < hubY) a.x += hubX * (a.x < 0 ? -1 : 1);
        else a.y += hubY * (a.y < HUB.centerY ? -1 : 1);
        hasMoved = true;
      }
      for (let j = i + 1; j < nodes.length; j += 1) {
        const b = nodes[j];
        const overlapX = (a.width + b.width) / 2 + GAP - Math.abs(a.x - b.x);
        if (overlapX <= 0) continue;
        const overlapY = (a.height + b.height) / 2 + GAP - Math.abs(a.y - b.y);
        if (overlapY <= 0) continue;
        hasMoved = true;
        if (overlapX < overlapY) {
          const shift = (overlapX / 2) * (a.x < b.x ? -1 : 1);
          a.x += shift;
          b.x -= shift;
        } else {
          const shift = (overlapY / 2) * (a.y < b.y ? -1 : 1);
          a.y += shift;
          b.y -= shift;
        }
      }
    }
    if (!hasMoved) return;
  }
}

/**
 * Spreads the media around the central point: along a sunflower spiral, which fills a disc evenly
 * for any number of items, loosened up so that it looks scattered. More items only grow outwards.
 *
 * @param {Array} media
 * @param {number} ratio - Width divided by height of the free part of the screen
 * @param {(media: object) => number} [readAspect] - The real shape, where it is known better
 * @returns {Array<{ media, x, y, width, height, depth }>} `depth` from 0 (far) to 1 (near)
 */
export function arrangeNodes(media, ratio, readAspect = getAspect) {
  const stretch = Math.sqrt(clamp(ratio, 0.5, 2));
  const isFew = media.length <= FEW;
  const nodes = media.map((item, index) => {
    const size = getNodeSize(readAspect(item), index);
    const angle = isFew
      ? (index / media.length) * Math.PI * 2 - Math.PI / 2 + (scatter(index, 2) - 0.5) * 0.35
      : index * GOLDEN_ANGLE + (scatter(index, 2) - 0.5) * 0.5;
    const radius = isFew ? NODE_SIDE * (1.75 + scatter(index, 3) * 0.7) : SPACING * Math.sqrt(index + 2.2) * (0.92 + scatter(index, 3) * 0.22);
    return {
      media: item,
      ...size,
      x: Math.cos(angle) * radius * stretch,
      y: (Math.sin(angle) * radius) / stretch,
      depth: clamp((size.width * size.height) / NODE_SIDE ** 2 - 0.6, 0, 1)
    };
  });
  separate(nodes);
  return nodes;
}

/** How far the pictures, or at least the central point with its title, reach to each side. */
export function getExtent(nodes) {
  return nodes.reduce(
    (extent, { x, y, width, height }) => ({
      left: Math.max(extent.left, width / 2 - x),
      right: Math.max(extent.right, x + width / 2),
      top: Math.max(extent.top, height / 2 - y),
      bottom: Math.max(extent.bottom, y + height / 2)
    }),
    { left: HUB.width / 2, right: HUB.width / 2, top: HUB.height / 2 - HUB.centerY, bottom: HUB.height / 2 + HUB.centerY }
  );
}

/**
 * The view with which a memory opens. Everything is visible, unless the pictures would be too
 * small to recognise. Then the outer ones reach over the edge, and can be dragged into view.
 *
 * @param {{ width: number, height: number, top: number, bottom: number }} screen - `top` and `bottom` are covered by controls
 * @returns {{ x, y, zoom, minZoom, maxZoom }} `x` and `y`: where the central point is on the screen
 */
export function getHomeView(extent, { width, height, top, bottom }) {
  const side = 14;
  const freeHeight = height - top - bottom;
  const whole = Math.min((width - side * 2) / (extent.left + extent.right), freeHeight / (extent.top + extent.bottom), 2);
  const zoom = Math.max(whole, Math.min(MIN_NODE_ON_SCREEN / NODE_SIDE, 2));
  // With everything in sight the middle of the pictures is centred, otherwise the central point
  const isWhole = zoom === whole;
  return {
    zoom,
    minZoom: whole * 0.8,
    maxZoom: Math.max(zoom * 2, (Math.min(width, freeHeight) * 0.8) / NODE_SIDE),
    x: width / 2 + (isWhole ? ((extent.left - extent.right) / 2) * zoom : 0),
    y: top + freeHeight / 2 + (isWhole ? ((extent.top - extent.bottom) / 2) * zoom : 0)
  };
}

/** Keeps the pictures on the screen: the outermost ones can be dragged to its middle, not further. */
export function limitView(view, extent, { width, height }) {
  return {
    ...view,
    x: clamp(view.x, width / 2 - extent.right * view.zoom, width / 2 + extent.left * view.zoom),
    y: clamp(view.y, height / 2 - extent.bottom * view.zoom, height / 2 + extent.top * view.zoom)
  };
}

/**
 * Where the central point goes while a picture is open: out from behind it, on the side it was
 * already on, so that the line to the picture can be seen.
 */
export function getHubBeside(rect, node, { width, height }) {
  const length = Math.hypot(node.x, node.y) || 1;
  const [dx, dy] = [-node.x / length, -node.y / length];
  const margin = 46;
  // The way from the middle of the picture to its edge in this direction
  const edge = Math.min((rect.width / 2 + margin) / Math.max(1e-6, Math.abs(dx)), (rect.height / 2 + margin) / Math.max(1e-6, Math.abs(dy)));
  return {
    x: clamp(rect.left + rect.width / 2 + dx * edge, 24, width - 24),
    y: clamp(rect.top + rect.height / 2 + dy * edge, 90, height - 60)
  };
}
