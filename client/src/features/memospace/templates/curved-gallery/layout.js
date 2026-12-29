/**
 * Geometry of the curved corridor.
 *
 * The room is a ring that is walked counter-clockwise, so the way ahead always bends left: the
 * outer wall is on the right and turns its pictures towards the visitor, the inner wall passes
 * close by on the left. Positions are angles along the ring. They keep growing past a full turn;
 * only the part around the visitor is ever shown, so a collection can be of any length.
 */

import { getAspect } from '../../utils/viewer-stage.js';

export const OUTER = 'outer';
export const INNER = 'inner';

const LANDSCAPE = {
  radius: 9,
  halfWidth: 2.45,
  wallHeight: 4.9,
  fov: 46,
  // How far around the bend the visitor looks while passing a picture on each wall, in radians
  lookAhead: { outer: 0.82, inner: 0.82 },
  itemArea: 3.9, // every picture gets about the same area, whatever its shape
  maxItemWidth: 2.75,
  maxItemHeight: 2.35,
  innerScale: 0.86, // the inner wall is closer, so its pictures are smaller
  innerFrameScale: 1,
  gap: 1,
  boardWidth: 2.6,
  // Angle ahead of the visitor at which a picture on each wall is seen best
  sweetSpot: { outer: 0.72, inner: 0.46 },
  minStep: 0.1, // between two pictures on opposite walls, along the way
  visible: { behind: -0.45, ahead: 2.05 }, // outside this range nothing exists
  sharp: { behind: -0.3, ahead: 1.25 }, // gets the larger rendition
  isSnapping: false
};

/**
 * Phones held upright only see a narrow slice of the room, so they get their own corridor. It is
 * tighter and relatively wider, and the visitor always faces the current picture, which puts it in
 * the middle of the screen with the other wall still visible beside it. A swipe ends at a picture.
 */
const PORTRAIT = {
  radius: 4,
  halfWidth: 1.4,
  wallHeight: 5.4,
  fov: 62,
  itemArea: 5.4,
  maxItemWidth: 2.75,
  maxItemHeight: 3.1,
  innerScale: 0.36,
  innerFrameScale: 0.45,
  gap: 0.6,
  boardWidth: 2.6,
  sweetSpot: { outer: 1.5, inner: 0.38 },
  minStep: 0.24,
  visible: { behind: -0.45, ahead: 2.5 },
  sharp: { behind: -0.2, ahead: 1.95 },
  isSnapping: true
};
/** How far ahead to look to face the middle of a picture at the sweet spot of its wall. */
function getFacing(wall, room) {
  const radius = getWallRadius(wall, room);
  const width = 2.2 * (wall === INNER ? room.innerScale : 1); // of an average picture
  const [near, far] = [-1, 1].map((side) => {
    const angle = room.sweetSpot[wall] + side * getHalfAngle(width, radius);
    return Math.atan2(room.radius - radius * Math.cos(angle), radius * Math.sin(angle));
  });
  // The average of both edges. A point of the path is seen at half its angle ahead.
  return near + far;
}

export function getRoom(viewportWidth, viewportHeight) {
  return viewportWidth / viewportHeight < 0.85 ? PORTRAIT : LANDSCAPE;
}

/** Largest size with this aspect ratio inside a box. */
export function fitInside(aspect, maxWidth, maxHeight) {
  const width = Math.min(maxWidth, maxHeight * aspect);
  return { width, height: width / aspect };
}

function getItemSize(aspect, room) {
  const width = Math.sqrt(room.itemArea * aspect);
  return width <= room.maxItemWidth && width / aspect <= room.maxItemHeight
    ? { width, height: width / aspect }
    : fitInside(aspect, room.maxItemWidth, room.maxItemHeight);
}

export function getWallRadius(wall, room) {
  return room.radius + (wall === OUTER ? room.halfWidth : -room.halfWidth);
}

/** Half the angle a picture covers. Pictures follow the curve of their wall. */
export const getHalfAngle = (width, wallRadius) => width / 2 / wallRadius;

PORTRAIT.lookAhead = { outer: getFacing(OUTER, PORTRAIT), inner: getFacing(INNER, PORTRAIT) };

/**
 * Hangs the media so that they are passed in order: each goes to the wall where it will be seen
 * first. The outer wall is longer, so it takes more of them, and both walls fill evenly.
 * @returns {{ items: Array<{ media: object, wall: string, angle: number, width: number, height: number }>, start: number, end: number }}
 */
export function hangMedia(media, room) {
  const outerRadius = getWallRadius(OUTER, room);
  const innerRadius = getWallRadius(INNER, room);
  const boardEnd = getHalfAngle(room.boardWidth, outerRadius) + room.gap / outerRadius;
  // The title board hangs at angle 0 of the outer wall and the pictures follow it. The inner wall
  // begins beside the entrance, so there is something on both sides from the first moment.
  const free = { [OUTER]: boardEnd, [INNER]: -room.sweetSpot[OUTER] + room.sweetSpot[INNER] - 0.12 };
  const wallRadii = { [OUTER]: outerRadius, [INNER]: innerRadius };
  const start = -room.sweetSpot[OUTER]; // facing the title board
  let previous = room.isSnapping ? start : -Infinity; // viewing angle of the picture before

  const items = media.map((item) => {
    const { width, height } = getItemSize(getAspect(item), room);
    const [first, second] = [INNER, OUTER].map((wall) => {
      const scale = wall === INNER ? room.innerScale : 1;
      const halfAngle = getHalfAngle(width * scale, wallRadii[wall]);
      const angle = Math.max(free[wall] + halfAngle, previous + room.minStep + room.sweetSpot[wall]);
      return { wall, halfAngle, angle, width: width * scale, height: height * scale };
    });
    const place = getViewingAngle(first, room) <= getViewingAngle(second, room) ? first : second;
    previous = getViewingAngle(place, room);
    free[place.wall] = place.angle + place.halfAngle + room.gap / wallRadii[place.wall];
    return { media: item, wall: place.wall, angle: place.angle, width: place.width, height: place.height };
  });

  const last = items.reduce((end, item) => Math.max(end, getViewingAngle(item, room)), start);
  return { items, start, end: last + 0.15 };
}

/**
 * Whether a picture is on this side of the bend. Pictures hang slightly off the wall, so without
 * this their edges would show as thin lines past the horizon of the inner wall.
 * @param {{ radius: number, angle: number }} viewer - Where the camera is, on the same ring
 */
export function isAroundTheBend(item, viewer, room) {
  const wallRadius = getWallRadius(INNER, room);
  if (item.wall === OUTER || viewer.radius <= wallRadius) return true;
  const horizon = Math.acos(wallRadius / viewer.radius);
  return Math.abs(item.angle - viewer.angle) - getHalfAngle(item.width, wallRadius) < horizon - 0.03;
}

/** Where to stand to see an item best. */
export const getViewingAngle = (item, room) => item.angle - room.sweetSpot[item.wall];

/** Index of the item seen best from a position, or -1 without items. */
export function findCurrentIndex(items, position, room) {
  let best = -1;
  let bestDistance = Infinity;
  items.forEach((item, index) => {
    const distance = Math.abs(getViewingAngle(item, room) - position);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

/** Every place where a swipe can end: the title board and all pictures. */
export const getStops = ({ items, start }, room) => [start, ...items.map((item) => getViewingAngle(item, room))];

/** How far ahead to look from a position: blends between the pictures before and after it. */
export function getLookAhead(items, position, room) {
  let before = null;
  let after = null;
  const board = -room.sweetSpot[OUTER];
  if (room.isSnapping && board <= position) before = { angle: board, wall: OUTER };
  for (const item of items) {
    const angle = getViewingAngle(item, room);
    if (angle <= position && !(before?.angle > angle)) before = { angle, wall: item.wall };
    if (angle > position && !(after?.angle <= angle)) after = { angle, wall: item.wall };
  }
  const from = room.lookAhead[(before || after)?.wall ?? OUTER];
  const to = room.lookAhead[(after || before)?.wall ?? OUTER];
  const t = before && after ? (position - before.angle) / (after.angle - before.angle) : 0;
  return from + (to - from) * t * t * (3 - 2 * t);
}

/** How a picture on this wall is bent: outwards on the inner wall, inwards on the outer one. */
export const getCurvature = (wall, room) => (wall === INNER ? 1 : -1) / getWallRadius(wall, room);

/** Position and direction on the ring. The visitor walks towards -z at angle 0. */
export function getWallPose(wall, angle, room, offset = 0) {
  const isOuter = wall === OUTER;
  const radius = getWallRadius(wall, room) + (isOuter ? -offset : offset);
  return {
    x: radius * Math.cos(angle),
    z: -radius * Math.sin(angle),
    rotationY: angle + (isOuter ? -Math.PI / 2 : Math.PI / 2)
  };
}

/**
 * The angle along a wall at which something appears `offset` away from an opened picture, which
 * the camera faces from `distance`. The offset is measured on the plane of that picture.
 */
export function getAngleAt(offset, distance, wall, room) {
  const radius = getWallRadius(wall, room);
  const isOuter = wall === OUTER;
  // The outer wall bends towards the camera, the inner one away from it
  const project = (angle) => {
    const depth = distance + (isOuter ? -1 : 1) * radius * (1 - Math.cos(angle));
    return depth > 0.1 ? (radius * Math.sin(angle) * distance) / depth : Infinity;
  };
  let low = 0;
  let high = isOuter ? Math.PI / 2 : Math.acos(radius / (radius + distance)); // up to its horizon
  for (let i = 0; i < 24; i += 1) {
    const middle = (low + high) / 2;
    if (project(middle) < offset) low = middle;
    else high = middle;
  }
  return high;
}
