import { Vector3 } from 'three';

const POLAR = { min: 0.12, max: 1.54 }; // from almost straight above down to eye level
const MIN_DISTANCE = 2.6;
const VIEW_HEIGHT = 2.4;
const LEVEL = 1.4;
const EYE_HEIGHT = 0.7; // the camera never goes through the floor
const SMOOTHNESS = { hold: 18, zoom: 8, glide: 3.4, arrive: 1.7 };
const FLING_SECONDS = 0.28;
const REST = 0.0004;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** A camera that turns around a point. Input moves a goal, and the camera follows it smoothly. */
export class CameraRig {
  constructor() {
    this.target = new Vector3();
    this.goalTarget = new Vector3();
    this.now = { azimuth: 0, polar: 1, distance: 10 };
    this.goal = { ...this.now };
    this.smoothness = SMOOTHNESS.glide;
  }

  /** @param {object} home - See `getHomeView` */
  setHome(home, plan) {
    this.home = { ...home, target: new Vector3(home.target.x, home.target.y, home.target.z) };
    this.maxDistance = home.distance * 1.7;
    this.limits = { x: plan.width / 2, z: plan.depth / 2, top: plan.wallHeight + 3 };
    this.#limit();
  }

  /** Flies in from high above and from the side. */
  arrive() {
    const { azimuth, polar, distance, target } = this.home;
    this.target.copy(target);
    this.now = { azimuth: azimuth + 0.95, polar: Math.max(POLAR.min, polar - 0.5), distance: distance * 1.55 };
    this.goHome();
    this.smoothness = SMOOTHNESS.arrive;
  }

  goHome() {
    const { azimuth, polar, distance, target } = this.home;
    const turn = Math.PI * 2;
    // Turns back the short way after someone has gone around several times
    this.goal = { azimuth: azimuth + Math.round((this.now.azimuth - azimuth) / turn) * turn, polar, distance };
    this.goalTarget.copy(target);
    this.smoothness = SMOOTHNESS.glide;
    this.isHome = true;
  }

  jump() {
    Object.assign(this.now, this.goal);
    this.target.copy(this.goalTarget);
  }

  #limit() {
    const { goal, goalTarget, limits } = this;
    goal.polar = clamp(goal.polar, POLAR.min, POLAR.max);
    goal.distance = clamp(goal.distance, MIN_DISTANCE, this.maxDistance);
    goalTarget.set(clamp(goalTarget.x, -limits.x, limits.x), clamp(goalTarget.y, 0, limits.top), clamp(goalTarget.z, -limits.z, limits.z));
  }

  /** @param {number} dx - In shares of the screen's shorter side, like `dy` */
  rotate(dx, dy) {
    // Close to a wall the same movement turns less, so pictures do not rush past
    const speed = clamp(this.goal.distance / (this.home.distance * 0.5), 0.35, 1);
    this.goal.azimuth -= dx * 3.2 * speed;
    this.goal.polar -= dy * 2.2 * speed;
    this.#input(SMOOTHNESS.hold);
  }

  /** Moves sideways and up or down, by shares of the visible height. */
  pan(dx, dy) {
    const size = 2 * this.goal.distance * Math.tan((this.home.fov * Math.PI) / 360);
    const { azimuth } = this.goal;
    this.goalTarget.x -= Math.cos(azimuth) * dx * size;
    this.goalTarget.z += Math.sin(azimuth) * dx * size;
    this.goalTarget.y += dy * size;
    this.#input(SMOOTHNESS.hold);
  }

  fling(dx, dy, isPan) {
    if (isPan) this.pan(dx * FLING_SECONDS, dy * FLING_SECONDS);
    else this.rotate(dx * FLING_SECONDS, dy * FLING_SECONDS);
    this.smoothness = SMOOTHNESS.glide * 1.4;
  }

  /**
   * Zooming in goes towards `point`, for example the wall under the cursor. Zooming out leads
   * back to the middle of the park.
   */
  zoom(factor, point) {
    const before = this.goal.distance;
    const after = clamp(before / factor, MIN_DISTANCE, this.maxDistance);
    if (after < before) {
      const share = 1 - after / before;
      // Not down into the grass, but in front of the pictures, and towards eye level
      if (point) this.goalTarget.lerp(new Vector3(point.x, Math.max(point.y, VIEW_HEIGHT), point.z), share);
      if (this.goal.polar < LEVEL) this.goal.polar += (LEVEL - this.goal.polar) * share * 0.55;
    }
    if (after > before) {
      const share = clamp((after - before) / Math.max(0.01, this.home.distance - before), 0, 1);
      this.goalTarget.lerp(this.home.target, share);
      if (this.goal.polar > this.home.polar) this.goal.polar += (this.home.polar - this.goal.polar) * share;
    }
    this.goal.distance = after;
    this.#input(SMOOTHNESS.zoom);
  }

  #input(smoothness) {
    this.isHome = false;
    this.smoothness = smoothness;
    this.#limit();
  }

  /** Steps in front of a picture. */
  approach(item) {
    const turn = Math.PI * 2;
    const facing = Math.atan2(item.normal.x, item.normal.z) + 0.16;
    this.goal = {
      azimuth: facing + Math.round((this.now.azimuth - facing) / turn) * turn,
      polar: 1.42,
      distance: Math.max(item.width * 1.2, item.height) * 2.9
    };
    this.goalTarget.set(item.x, item.y, item.z);
    this.smoothness = SMOOTHNESS.glide;
    this.isHome = false;
    this.#limit();
  }

  /** Advances by `seconds`. Returns whether the camera moved. */
  step(seconds) {
    const share = 1 - Math.exp(-this.smoothness * seconds);
    let isMoving = false;
    for (const key of ['azimuth', 'polar', 'distance']) {
      const way = this.goal[key] - this.now[key];
      if (way === 0) continue;
      const rest = key === 'distance' ? REST * 10 : REST;
      this.now[key] = Math.abs(way) < rest ? this.goal[key] : this.now[key] + way * share;
      isMoving = true;
    }
    if (!this.target.equals(this.goalTarget)) {
      if (this.target.distanceTo(this.goalTarget) < REST * 10) this.target.copy(this.goalTarget);
      else this.target.lerp(this.goalTarget, share);
      isMoving = true;
    }
    return isMoving;
  }

  getPosition() {
    const { azimuth, polar, distance } = this.now;
    const position = new Vector3().setFromSphericalCoords(distance, polar, azimuth).add(this.target);
    position.y = Math.max(EYE_HEIGHT, position.y);
    return position;
  }
}
