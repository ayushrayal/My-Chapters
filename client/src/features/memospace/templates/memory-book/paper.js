/** The shape of the paper while a page is turned. Lengths are shares of the page width. */
export const REST_ANGLE = 6; // degrees the open pages rise from the spine
const CURL = 78; // degrees between the inner and the outer edge at its strongest

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const toRadians = (degrees) => (degrees * Math.PI) / 180;

/** Angle of a stiff leaf: `rest` on the right, and the mirror image of that on the left. */
export const leafAngle = (progress, rest = REST_ANGLE) => rest + (180 - rest * 2) * progress;

/**
 * Cuts a leaf into upright strips that follow its curve. First the outer edge is pulled ahead, and
 * on the way down the air holds it back.
 *
 * @param {number} progress - 0 on the right, 1 on the left
 * @returns {Array<{ x: number, z: number, angle: number, shadeFrom: number, shadeTo: number }>}
 *   `x`, `z`: the inner edge of the strip. `shadeFrom`, `shadeTo`: how dark it is at its edges.
 */
export function bendLeaf(progress, stripCount, rest = REST_ANGLE) {
  const middle = leafAngle(progress, rest);
  const curl = CURL * Math.sin(progress * Math.PI * 2);
  const angleAt = (share) => clamp(middle + curl * (share - 0.42), rest, 180 - rest);
  const strips = [];
  let [x, z] = [0, 0];
  for (let index = 0; index < stripCount; index += 1) {
    const angle = angleAt((index + 0.5) / stripCount);
    strips.push({ x, z, angle, shadeFrom: shadeOf(angleAt(index / stripCount), rest), shadeTo: shadeOf(angleAt((index + 1) / stripCount), rest) });
    x += Math.cos(toRadians(angle)) / stripCount;
    z += Math.sin(toRadians(angle)) / stripCount;
  }
  return strips;
}

/** Paper that stands upright gets less light. 0 for a page at rest, so nothing jumps at the end. */
export function shadeOf(angle, rest = REST_ANGLE) {
  const upright = Math.sin(toRadians(angle)) - Math.sin(toRadians(rest));
  return clamp(upright * 0.34, 0, 1);
}

/** How far a finger has pulled the outer edge of a page, as a share of the turn. */
export function pullToProgress(distance, pageWidth) {
  return Math.acos(clamp(1 - distance / pageWidth, -1, 1)) / Math.PI;
}
