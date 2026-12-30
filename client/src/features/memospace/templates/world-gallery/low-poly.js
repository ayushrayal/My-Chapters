import { BufferGeometry, Color, Euler, Float32BufferAttribute, Matrix4, Mesh, Quaternion, Vector3 } from 'three';

/** Always the same "random" numbers, so the park looks the same on every visit. */
export function createRandom(seed) {
  let state = seed;
  const next = () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
  return { next, between: (min, max) => min + (max - min) * next(), pick: (list) => list[Math.floor(next() * list.length)] };
}

/** A number from -1 to 1 that belongs to a place, so that corners shared by triangles stay together. */
const noiseAt = ({ x, y, z }, salt) => {
  const value = Math.sin(Math.round(x * 100) * 12.9898 + Math.round(y * 100) * 78.233 + Math.round(z * 100) * 37.719 + salt) * 43758.5453;
  return (value - Math.floor(value)) * 2 - 1;
};

/**
 * Collects simple shapes and makes one mesh of them. The whole park then takes a few draw calls
 * instead of hundreds. Every triangle has its own flat colour.
 */
export class LowPoly {
  #positions = [];
  #colors = [];

  /**
   * @param {BufferGeometry} geometry - Is disposed; shapes are only used once
   * @param {string} color
   * @param {{ at?: number[], turn?: number[], scale?: number | number[], rough?: number, salt?: number }} [place]
   *   `rough` moves the corners by up to this share
   */
  add(geometry, color, { at = [0, 0, 0], turn = [0, 0, 0], scale = 1, rough = 0, salt = 0 } = {}) {
    const source = geometry.index ? geometry.toNonIndexed() : geometry;
    const { position } = source.attributes;
    const size = Array.isArray(scale) ? new Vector3(...scale) : new Vector3(scale, scale, scale);
    const matrix = new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), size);
    const corner = new Vector3();
    const base = new Color(color);
    for (let i = 0; i < position.count; i += 1) {
      corner.fromBufferAttribute(position, i);
      if (rough) corner.multiplyScalar(1 + noiseAt(corner, salt) * rough);
      corner.applyMatrix4(matrix);
      this.#positions.push(corner.x, corner.y, corner.z);
      const shade = 1 + noiseAt({ x: Math.floor(i / 3), y: salt, z: 1 }, 3) * 0.09;
      this.#colors.push(base.r * shade, base.g * shade, base.b * shade);
    }
    if (source !== geometry) source.dispose();
    geometry.dispose();
    return this;
  }

  build(material) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.#positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.#colors, 3));
    geometry.computeVertexNormals(); // flat, because no corners are shared
    return new Mesh(geometry, material);
  }
}
