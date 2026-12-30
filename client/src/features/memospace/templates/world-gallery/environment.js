import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Quaternion,
  SphereGeometry,
  Vector3
} from 'three';
import { createRandom, LowPoly } from './low-poly.js';
import { createBeamMaterial, createPoolMaterial, createSkyMaterial } from './shaders.js';

const COLORS = {
  floor: '#13141b',
  wall: '#1b1c26',
  wallTop: '#2b2d3c',
  earth: '#1c1a24',
  rock: '#23222f',
  poolRock: '#2a3140',
  grass: '#3f8a3d',
  leaves: ['#3d8a55', '#33784a', '#4a9c64', '#2c6a44'],
  blades: ['#3f9455', '#55aa62', '#317a48'],
  vines: ['#2b6b45', '#388056'],
  trunk: '#3a2c2a',
  pot: '#4a4b57',
  bench: '#3b3c49'
};
const WALL_THICKNESS = 0.3;
const SLAB = 0.6;

const flat = (options) => new MeshLambertMaterial({ vertexColors: true, flatShading: true, ...options });

function createGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.3, 'rgba(255, 255, 255, 0.42)');
  gradient.addColorStop(0.65, 'rgba(255, 255, 255, 0.1)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
}

function addTree(shape, random, { x, y, z, size, inPot = false }) {
  const trunk = size * 1.5;
  if (inPot) shape.add(new CylinderGeometry(0.5 * size, 0.4 * size, 0.55 * size, 8), COLORS.pot, { at: [x, y + 0.27 * size, z] });
  shape.add(new CylinderGeometry(0.09 * size, 0.15 * size, trunk, 5), COLORS.trunk, { at: [x, y + trunk / 2, z] });
  for (const [dx, dy, dz, radius] of [
    [0, 0.45, 0, 0.82],
    [0.55, 0.1, 0.2, 0.58],
    [-0.5, 0.2, -0.25, 0.62]
  ]) {
    shape.add(new IcosahedronGeometry(radius * size, 0), random.pick(COLORS.leaves), {
      at: [x + dx * size, y + trunk + dy * size, z + dz * size],
      turn: [random.next() * 3, random.next() * 3, 0],
      rough: 0.16,
      salt: random.next() * 99
    });
  }
}

function addShrub(shape, random, x, z, size) {
  for (let i = 0; i < 2; i += 1) {
    const radius = size * random.between(0.75, 1.1) * (i ? 0.7 : 1);
    shape.add(new IcosahedronGeometry(radius, 0), random.pick(COLORS.leaves), {
      at: [x + i * size * random.between(-1, 1), radius * 0.55, z + i * size * random.between(-0.6, 0.6)],
      turn: [random.next() * 3, random.next() * 3, 0],
      scale: [1, 0.85, 1],
      rough: 0.18,
      salt: random.next() * 99
    });
  }
}

function addGrass(shape, random, x, z, blades) {
  for (let i = 0; i < blades; i += 1) {
    const height = random.between(0.3, 0.75);
    shape.add(new ConeGeometry(0.035, height, 3), random.pick(COLORS.blades), {
      at: [x + random.between(-0.45, 0.45), height / 2, z + random.between(-0.45, 0.45)],
      turn: [random.between(-0.35, 0.35), random.next() * 3, random.between(-0.35, 0.35)]
    });
  }
}

/** The rock under the park: jagged at the rim, deepest under the middle. */
function createUnderside(width, depth, random) {
  const columns = 14;
  const rows = 12;
  const grid = [];
  for (let row = 0; row <= rows; row += 1) {
    for (let column = 0; column <= columns; column += 1) {
      const u = (column / columns) * 2 - 1;
      const v = (row / rows) * 2 - 1;
      const isRim = Math.abs(u) === 1 || Math.abs(v) === 1;
      const inwards = 1 - Math.max(Math.abs(u), Math.abs(v)) ** 1.6;
      grid.push([
        (u * width) / 2 + random.between(-0.4, 0.4),
        -SLAB - (isRim ? random.between(0.2, 1.5) : 1 + inwards * width * 0.15 + random.between(-0.6, 1.3)),
        (v * depth) / 2 + random.between(-0.4, 0.4)
      ]);
    }
  }
  const positions = [];
  const at = (row, column) => grid[row * (columns + 1) + column];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const [a, b, c, d] = [at(row, column), at(row, column + 1), at(row + 1, column), at(row + 1, column + 1)];
      positions.push(...a, ...b, ...c, ...b, ...d, ...c);
    }
  }
  // Closes the gap between the rim of the rock and the slab
  const rim = [
    ...Array.from({ length: columns }, (_, i) => [at(0, i + 1), at(0, i)]),
    ...Array.from({ length: columns }, (_, i) => [at(rows, i), at(rows, i + 1)]),
    ...Array.from({ length: rows }, (_, i) => [at(i, 0), at(i + 1, 0)]),
    ...Array.from({ length: rows }, (_, i) => [at(i + 1, columns), at(i, columns)])
  ];
  for (const [a, b] of rim) {
    const [aTop, bTop] = [[a[0], -SLAB + 0.05, a[2]], [b[0], -SLAB + 0.05, b[2]]];
    positions.push(...a, ...b, ...aTop, ...b, ...bTop, ...aTop);
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3));
}

function createWall(wall, wallHeight, items, random) {
  const shape = new LowPoly();
  shape.add(new BoxGeometry(wall.length + WALL_THICKNESS * 2, wallHeight, WALL_THICKNESS), COLORS.wall, {
    at: [0, wallHeight / 2, -WALL_THICKNESS / 2]
  });
  shape.add(new BoxGeometry(wall.length + WALL_THICKNESS * 2 + 0.06, 0.1, WALL_THICKNESS + 0.08), COLORS.wallTop, {
    at: [0, wallHeight + 0.05, -WALL_THICKNESS / 2]
  });
  for (let along = -wall.length / 2 + 0.7; along < wall.length / 2 - 0.5; along += random.between(1.1, 2.6)) {
    // Over a picture they end above its frame
    const below = items.filter((item) => Math.abs(item.along - along) < item.width / 2 + 0.3).map((item) => item.y + item.height / 2);
    const room = wallHeight - Math.max(0, ...below) - 0.35;
    const leaves = Math.min(Math.floor(random.between(2, 8)), Math.floor(room / 0.16));
    for (let i = 0; i < leaves; i += 1) {
      shape.add(new IcosahedronGeometry(random.between(0.06, 0.12), 0), random.pick(COLORS.vines), {
        at: [along + random.between(-0.07, 0.07), wallHeight - 0.02 - i * 0.16, 0.05],
        scale: [1, 1.3, 0.6],
        turn: [0, 0, random.next() * 3]
      });
    }
  }
  const material = flat();
  material.transparent = true; // walls between the camera and the park fade away
  const mesh = shape.build(material);
  mesh.renderOrder = 1;
  mesh.receiveShadow = true;
  mesh.position.set(wall.x, 0, wall.z);
  mesh.rotation.y = wall.rotationY;
  return { ...wall, mesh, material, fade: 1 };
}

/**
 * Everything around the pictures: space, the park with its walls and plants, the floating island,
 * and the light that falls from it into the basin.
 *
 * @param {object} plan - See `planPark`
 * @param {{ isDetailed: boolean }} quality - Shadows and more plants, for devices with a mouse
 */
export function createEnvironment(plan, { isDetailed }) {
  const { width, depth, wallHeight } = plan;
  const lightScale = Math.min(2, Math.max(0.85, width / 29));
  const poolRadius = 1.75 * lightScale;
  const random = createRandom(20261230);
  const group = new Group();
  const glowTexture = createGlowTexture();
  const animated = [];

  // --- Light ---
  const sun = new DirectionalLight('#fff3dc', 1.7);
  const { tip: islandTip, radius: islandRadius, top: islandTop } = plan.island;
  sun.position.set(-width * 0.5, islandTop + width * 0.6, depth * 0.55);
  const fountainLight = new PointLight('#49d2ff', width * 9, width * 0.75, 1.9);
  fountainLight.position.set(0, 1.5, 0);
  group.add(new HemisphereLight('#c9caff', '#3a3470', 2.1), sun, fountainLight);

  // --- Space ---
  const sky = new Mesh(new SphereGeometry(width * 6, 32, 20), createSkyMaterial());
  sky.renderOrder = -1;
  const stars = [];
  for (let i = 0; i < (isDetailed ? 420 : 240); i += 1) {
    const height = random.between(-0.9, 1);
    const angle = random.next() * Math.PI * 2;
    const flatRadius = Math.sqrt(1 - height * height);
    stars.push(...[Math.cos(angle) * flatRadius, height, Math.sin(angle) * flatRadius].map((value) => value * width * 5.4));
  }
  group.add(
    sky,
    new Points(
      new BufferGeometry().setAttribute('position', new Float32BufferAttribute(stars, 3)),
      new PointsMaterial({ color: '#d7d9ff', size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.75, depthWrite: false })
    )
  );

  // --- Floor and rock ---
  const ground = new LowPoly()
    .add(new BoxGeometry(width + WALL_THICKNESS * 2, SLAB, depth + WALL_THICKNESS * 2), COLORS.floor, { at: [0, -SLAB / 2, 0] })
    .add(createUnderside(width + 1.4, depth + 1.4, random), COLORS.earth)
    .build(flat({ side: DoubleSide }));
  ground.receiveShadow = true;
  group.add(ground);

  const walls = plan.walls.map((wall) => createWall(wall, wallHeight, plan.items.filter((item) => item.wall === wall.id), random));
  walls.forEach(({ mesh }) => group.add(mesh));

  // --- Plants, benches and the stones around the basin ---
  const garden = new LowPoly();
  for (const item of plan.items) {
    const distance = random.between(0.75, 1.15);
    const side = random.between(-0.5, 0.5) * item.width;
    const x = item.x + item.normal.x * distance + Math.cos(item.rotationY) * side;
    const z = item.z + item.normal.z * distance - Math.sin(item.rotationY) * side;
    if (random.next() < 0.78) addShrub(garden, random, x, z, random.between(0.3, 0.5));
    else addGrass(garden, random, x, z, isDetailed ? 9 : 5);
  }
  // Walls without pictures get more plants instead
  for (const wall of plan.walls.filter(({ id }) => !plan.items.some((item) => item.wall === id))) {
    for (let along = -wall.length / 2 + 2.4; along < wall.length / 2 - 2; along += 1.7) {
      const distance = random.between(0.8, 1.5);
      addShrub(
        garden,
        random,
        wall.x + wall.normal.x * distance + Math.cos(wall.rotationY) * along,
        wall.z + wall.normal.z * distance - Math.sin(wall.rotationY) * along,
        random.between(0.35, 0.75)
      );
    }
  }
  const corner = { x: width / 2 - 1.15, z: depth / 2 - 1.15 };
  for (const [x, z, size] of [[-1, -1, 1.5], [1, -1, 1.25], [-1, 1, 1], [1, 1, 1.1]]) {
    addTree(garden, random, { x: x * corner.x, y: 0, z: z * corner.z, size, inPot: true });
  }
  const stones = Math.round(26 * lightScale);
  for (let i = 0; i < stones; i += 1) {
    const angle = (i / stones) * Math.PI * 2;
    const radius = poolRadius + random.between(0.15, 0.5);
    garden.add(new DodecahedronGeometry(random.between(0.22, 0.42), 0), COLORS.poolRock, {
      at: [Math.cos(angle) * radius, 0.08, Math.sin(angle) * radius],
      turn: [random.next() * 3, random.next() * 3, 0],
      scale: [1.15, 0.75, 1],
      rough: 0.15,
      salt: i
    });
    if (i % 2 === 0) addGrass(garden, random, Math.cos(angle) * (radius + 0.75), Math.sin(angle) * (radius + 0.75), isDetailed ? 7 : 4);
  }
  for (let i = 0; i < (isDetailed ? 26 : 12); i += 1) {
    addGrass(garden, random, random.between(-0.42, 0.42) * width, random.between(-0.42, 0.42) * depth, isDetailed ? 8 : 5);
  }
  for (const [x, z, turn] of [[-0.24, 0.05, 0.1], [0.22, 0.13, -0.7], [0.2, -0.2, 0.6]]) {
    const at = (dx, y) => [x * width + Math.cos(turn) * dx, y, z * depth - Math.sin(turn) * dx];
    garden.add(new BoxGeometry(2.1, 0.16, 0.62), COLORS.bench, { at: at(0, 0.46), turn: [0, turn, 0] });
    for (const dx of [-0.7, 0.7]) garden.add(new BoxGeometry(0.34, 0.4, 0.5), COLORS.bench, { at: at(dx, 0.2), turn: [0, turn, 0] });
  }
  const gardenMesh = garden.build(flat());

  // --- The floating island ---
  const island = new LowPoly()
    .add(new ConeGeometry(islandRadius, islandRadius * 1.4, 11, 4), COLORS.earth, {
      at: [0, islandTip + (islandRadius * 1.4) / 2, 0],
      turn: [Math.PI, 0, 0],
      rough: 0.05,
      salt: 5
    })
    .add(new CylinderGeometry(islandRadius * 1.04, islandRadius * 0.98, 0.35, 11), COLORS.grass, { at: [0, islandTop + 0.1, 0], rough: 0.02 });
  for (const [x, z, size] of [[-0.12, -0.22, 1.35], [0.3, 0.02, 1.05], [-0.36, 0.16, 0.85], [0.1, 0.32, 0.65]]) {
    addTree(island, random, { x: x * islandRadius, y: islandTop + 0.25, z: z * islandRadius, size: size * islandRadius * 0.27 });
  }
  const islandMesh = island.build(flat());
  group.add(gardenMesh, islandMesh);

  // --- Rocks drifting around it all ---
  const rockShape = new LowPoly().add(new DodecahedronGeometry(1, 0), COLORS.rock, { rough: 0.2 }).build(flat());
  const rocks = Array.from({ length: isDetailed ? 110 : 64 }, (_, i) => {
    const size = random.next() ** 2.6 * width * 0.022 + width * 0.004;
    return {
      angle: random.next() * Math.PI * 2,
      distance: width * random.between(0.72, 1.25),
      y: i % 4 === 0 ? random.between(-width * 0.2, wallHeight) : random.between(wallHeight * 0.8, islandTop + width * 0.12),
      phase: random.next() * 6.3,
      turn: new Quaternion().setFromEuler(new Euler(random.next() * 6, random.next() * 6, 0)),
      size: new Vector3(size, size * random.between(0.75, 1.25), size * random.between(0.8, 1.1))
    };
  });
  const rockMesh = new InstancedMesh(rockShape.geometry, rockShape.material, rocks.length);
  rockMesh.frustumCulled = false;
  group.add(rockMesh);
  const [rockMatrix, rockPlace, rockSize] = [new Matrix4(), new Vector3(), new Vector3()];
  animated.push((time, viewer) => {
    const viewerDistance = viewer ? Math.hypot(viewer.x, viewer.z) || 1 : 1;
    rocks.forEach((rock, index) => {
      const angle = rock.angle + time * 0.008;
      const [x, z] = [Math.cos(angle), Math.sin(angle)];
      // Those between the visitor and the park shrink away, so that they never hide a picture
      const towards = viewer ? (x * viewer.x + z * viewer.z) / viewerDistance : 0;
      const shown = rock.y < -1 ? 1 : 1 - Math.min(1, Math.max(0, (towards - 0.35) / 0.25));
      rockPlace.set(x * rock.distance, rock.y + Math.sin(time * 0.35 + rock.phase) * 0.3, z * rock.distance);
      rockMesh.setMatrixAt(index, rockMatrix.compose(rockPlace, rock.turn, rockSize.copy(rock.size).multiplyScalar(shown)));
    });
    rockMesh.instanceMatrix.needsUpdate = true;
  });

  // --- The light ---
  const beamHeight = islandTip + 0.35;
  for (const [radius, options] of [
    [0.62, { color: '#5fd6ff', columns: 11, strength: 0.4 }],
    [0.8, { color: '#2fb4f5', columns: 17, strength: 0.24 }],
    [1.7, { color: '#2a7dff', columns: 1, strength: 0.3, isSoft: true }]
  ]) {
    const material = createBeamMaterial(options);
    const beam = new Mesh(new CylinderGeometry(radius * lightScale * 0.62, radius * lightScale, beamHeight, 40, 1, true), material);
    beam.position.y = beamHeight / 2 + 0.05;
    beam.renderOrder = 10;
    group.add(beam);
    animated.push((time, viewer) => {
      material.uniforms.time.value = time;
      // Thinner for someone who walks up to it, so that it does not blind them
      const distance = viewer ? Math.hypot(viewer.x, viewer.z) / lightScale : 20;
      material.uniforms.strength.value = options.strength * Math.min(1, Math.max(0.12, (distance - 1) / 9));
    });
  }
  const poolMaterial = createPoolMaterial();
  const pool = new Mesh(new CircleGeometry(poolRadius, 40), poolMaterial);
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.09;
  group.add(pool);
  animated.push((time) => (poolMaterial.uniforms.time.value = time));

  const halo = new Mesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({ map: glowTexture, color: '#1b6fc4', transparent: true, depthWrite: false, blending: AdditiveBlending })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.03;
  halo.scale.setScalar(poolRadius * 6.5);
  halo.renderOrder = 3;
  group.add(halo);

  // --- Sparks in the air ---
  const sparkCount = isDetailed ? 90 : 50;
  const sparkPlaces = Array.from({ length: sparkCount }, () => [
    random.between(-0.48, 0.48) * width,
    random.between(0.3, wallHeight + 1.5),
    random.between(-0.48, 0.48) * depth,
    random.next() * 6.3
  ]);
  const sparkPositions = new Float32BufferAttribute(sparkPlaces.flatMap(([x, y, z]) => [x, y, z]), 3);
  const sparks = new Points(
    new BufferGeometry().setAttribute('position', sparkPositions),
    new PointsMaterial({
      map: glowTexture,
      color: '#e6f6ff',
      size: 0.17,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: AdditiveBlending
    })
  );
  sparks.renderOrder = 11;
  sparks.frustumCulled = false;
  group.add(sparks);
  animated.push((time) => {
    sparkPlaces.forEach(([x, y, z, phase], index) => {
      sparkPositions.setXYZ(index, x + Math.sin(time * 0.3 + phase) * 0.5, y + Math.sin(time * 0.45 + phase * 2) * 0.35, z + Math.cos(time * 0.26 + phase) * 0.5);
    });
    sparkPositions.needsUpdate = true;
  });

  if (isDetailed) {
    // Drawn once: nothing that casts a shadow moves
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.04;
    const reach = width * 0.8;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: width * 3 });
    gardenMesh.castShadow = true;
    gardenMesh.receiveShadow = true;
    islandMesh.castShadow = true;
    islandMesh.receiveShadow = true;
  }

  const update = (time, viewer) => animated.forEach((animate) => animate(time, viewer));
  update(0);

  return {
    group,
    walls,
    ground,
    update,
    /** The sparks go out in front of an opened picture. */
    dimSparks(amount) {
      sparks.material.opacity = 0.85 * (1 - amount);
      sparks.visible = amount < 1;
    },
    dispose() {
      rockMesh.dispose();
      group.traverse(({ geometry, material, shadow }) => {
        geometry?.dispose();
        material?.dispose();
        shadow?.dispose();
      });
      glowTexture.dispose();
    }
  };
}
