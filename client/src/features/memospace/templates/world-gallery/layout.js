/**
 * Plan of the floating park: how large it is, and where every picture hangs. The middle of the
 * floor is the origin, y points up and the back wall is at negative z.
 */
import { getAspect } from '../../utils/viewer-stage.js';

const PICTURE = { area: 3.1, maxWidth: 2.9, maxHeight: 2.25 };
const GAP = 0.85; // at least, between two pictures. A label hangs there.
const MAX_GAP = 2.1;
const CORNER = 2.1; // kept free at both ends of a wall, for the trees
const DEPTH = 0.84; // of the park, compared to its width
const MIN_WIDTH = 16;
const ROW_HEIGHT = 2.95;
const FIRST_ROW = 2.75; // height of the middle of the lowest pictures
const HEADROOM = 1.75; // above the middle of the highest pictures

// In this order the pictures are read from left to right by someone who turns clockwise inside
const WALLS = {
  left: { rotationY: Math.PI / 2, normal: [1, 0] },
  back: { rotationY: 0, normal: [0, 1] },
  right: { rotationY: -Math.PI / 2, normal: [-1, 0] },
  front: { rotationY: Math.PI, normal: [0, -1] }
};

// Few pictures stay together where the visitor arrives. The front stays open until it is needed.
const getHangingWalls = (count) => (count <= 5 ? ['back'] : count <= 26 ? ['left', 'back', 'right'] : ['left', 'back', 'right', 'front']);
const getRows = (count) => (count <= 56 ? 1 : count <= 150 ? 2 : 3);
const getScale = (count) => (count <= 5 ? 1.3 : count <= 12 ? 1.15 : 1);

export function getPictureSize(aspect, scale = 1) {
  const width = Math.min(PICTURE.maxWidth, PICTURE.maxHeight * aspect, Math.sqrt(PICTURE.area * aspect));
  return { width: width * scale, height: (width / aspect) * scale };
}

/** Splits items over places of different capacity, in order, so that all are equally full. */
export function fillInOrder(items, capacities) {
  const total = items.reduce((sum, item) => sum + item.space, 0);
  const capacity = capacities.reduce((sum, value) => sum + value, 0);
  const groups = capacities.map(() => []);
  let used = 0;
  let place = 0;
  let end = capacities[0];
  for (const item of items) {
    const middle = ((used + item.space / 2) / total) * capacity;
    while (middle > end && place < capacities.length - 1) {
      place += 1;
      end += capacities[place];
    }
    groups[place].push(item);
    used += item.space;
  }
  return groups;
}

/**
 * @returns {{
 *   width: number, depth: number, wallHeight: number, isFrontOpen: boolean,
 *   island: { radius, tip, top },
 *   walls: Array<{ id, length, x, z, rotationY, normal: { x, z } }>,
 *   items: Array<{ media, wall: string, x, y, z, rotationY, normal: { x, z }, width, height, along }>
 * }}
 */
export function planPark(media) {
  const count = media.length;
  const hanging = getHangingWalls(count);
  const rows = getRows(count);
  const scale = getScale(count);
  const pictures = media.map((item) => {
    const size = getPictureSize(getAspect(item), scale);
    return { media: item, ...size, space: size.width + GAP };
  });

  // The walls are exactly as long as the pictures need
  const needed = (pictures.reduce((sum, { space }) => sum + space, 0) / rows) * 1.06 + hanging.length * CORNER * 2;
  const share = hanging.reduce((sum, id) => sum + (id === 'back' || id === 'front' ? 1 : DEPTH), 0);
  const width = Math.max(MIN_WIDTH, needed / share);
  const depth = width * DEPTH;
  const wallHeight = FIRST_ROW + (rows - 1) * ROW_HEIGHT + HEADROOM;

  const isFrontOpen = !hanging.includes('front');
  const walls = Object.entries(WALLS)
    .filter(([id]) => id !== 'front' || !isFrontOpen)
    .map(([id, { rotationY, normal }]) => ({
      id,
      rotationY,
      normal: { x: normal[0], z: normal[1] },
      length: normal[0] === 0 ? width : depth,
      x: (-normal[0] * width) / 2,
      z: (-normal[1] * depth) / 2
    }));

  const used = walls.filter(({ id }) => hanging.includes(id));
  const byWall = fillInOrder(pictures, used.map(({ length }) => length - CORNER * 2));
  const items = used.flatMap((wall, wallIndex) => {
    const free = wall.length - CORNER * 2;
    const inRows = fillInOrder(byWall[wallIndex], Array(rows).fill(free));
    return inRows.flatMap((row, rowIndex) => {
      const taken = row.reduce((sum, picture) => sum + picture.width, 0);
      const gap = row.length > 1 ? Math.min(MAX_GAP, (free - taken) / (row.length - 1)) : 0;
      let start = -(taken + gap * (row.length - 1)) / 2;
      return row.map(({ media: item, width: pictureWidth, height }) => {
        const along = start + pictureWidth / 2;
        start += pictureWidth + gap;
        return {
          media: item,
          wall: wall.id,
          along,
          // To the right along the wall for someone who faces it
          x: wall.x + Math.cos(wall.rotationY) * along,
          y: FIRST_ROW + (rows - 1 - rowIndex) * ROW_HEIGHT,
          z: wall.z - Math.sin(wall.rotationY) * along,
          rotationY: wall.rotationY,
          normal: wall.normal,
          width: pictureWidth,
          height
        };
      });
    });
  });
  return { width, depth, wallHeight, isFrontOpen, walls, items, island: getIsland(width, wallHeight) };
}

/** The floating island: high enough above the walls not to hide the pictures at the back. */
function getIsland(width, wallHeight) {
  const radius = Math.min(4.6, Math.max(2.7, width * 0.14));
  const tip = wallHeight + width * 0.17;
  return { radius, tip, top: tip + radius * 1.4 };
}

/** The view with which the park opens: from above the front, a little from the right. */
export function getHomeView(plan, aspect) {
  const isUpright = aspect < 0.85;
  const fov = isUpright ? 50 : 34;
  const polar = isUpright ? 1.0 : 1.09;
  const half = Math.tan((fov * Math.PI) / 360);
  const height = plan.island.top + plan.island.radius; // with the trees
  // With pictures only at the back, the visitor stands further aside, so the light does not hide them
  const azimuth = plan.items.every(({ wall }) => wall === 'back') ? 0.44 : 0.2;
  // What has to fit, as seen from this angle. The top and bottom of the screen hold the controls.
  const tall = (plan.depth * Math.cos(polar) + height * Math.sin(polar)) * 1.24;
  // An upright phone would only show a small park with a lot of sky, so its sides reach over the edge
  const wide = plan.width * (isUpright ? 0.72 : 1.35);
  const distance = Math.max(tall / 2 / half, wide / 2 / (half * aspect));
  return { fov, polar, azimuth, distance, target: { x: 0, y: height * (isUpright ? 0.33 : 0.3), z: 0 } };
}
