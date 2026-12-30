import { Vector3 } from 'three';

const ORBIT_POLAR = { min: 0.12, max: 1.54 }; // from almost straight above down to eye level
const WALK_POLAR = { min: 0.3, max: 2.35 }; // inside one can also look up, to the island
const NEAR = 0.5; // inside the park the camera turns around a point right in front of it, so on the spot
const LEVEL = 1.45;
const EYE_HEIGHT = { min: 0.9, view: 2.4 };
const WALL_DISTANCE = 1.3; // how close one can step up to a wall
const REACH = { min: 6, max: 18 }; // one unit of input walks a share of the way to what is ahead
const WALK_SPEED = 8; // units a second, with the keyboard
const TURN_SPEED = 1.5; // radians a second
const SMOOTHNESS = { hold: 18, move: 9, glide: 3.4, arrive: 1.7 };
const FLING_SECONDS = 0.28;
const REST = 0.0004;
const TURN = Math.PI * 2;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const getOffset = ({ azimuth, polar }) => new Vector3().setFromSphericalCoords(1, polar, azimuth);
const getPlace = (state) => getOffset(state).multiplyScalar(state.distance).add(state.target);

/** Puts the point the camera turns around at another distance. What it shows stays the same. */
function anchor(state, distance) {
  state.target.copy(getPlace(state)).addScaledVector(getOffset(state), -distance);
  state.distance = distance;
}

/**
 * The camera of the park. From outside it turns around the park as a whole. Inside, the visitor
 * walks and looks around freely. The change between the two cannot be seen: only the point the
 * camera turns around moves. Input changes a goal, and the camera follows it smoothly.
 */
export class CameraRig {
  now = { azimuth: 0, polar: 1, distance: 10, target: new Vector3() };
  goal = { azimuth: 0, polar: 1, distance: 10, target: new Vector3() };
  smoothness = SMOOTHNESS.glide;
  isWalking = false;

  /** @param {object} home - See `getHomeView` */
  setHome(home, plan) {
    this.home = { ...home, target: new Vector3(home.target.x, home.target.y, home.target.z) };
    this.maxDistance = home.distance * 1.7;
    this.size = { x: plan.width / 2, z: plan.depth / 2, top: plan.island.top + 4 };
  }

  // --- Whole ways ----------------------------------------------------------------------------

  /** Flies in from high above and from the side. */
  arrive() {
    const { azimuth, polar, distance, target } = this.home;
    this.now.target.copy(target);
    Object.assign(this.now, { azimuth: azimuth + 0.95, polar: Math.max(ORBIT_POLAR.min, polar - 0.5), distance: distance * 1.55 });
    this.goHome();
    this.smoothness = SMOOTHNESS.arrive;
  }

  #glideTo({ azimuth, polar, distance, target }) {
    // From here on around the same point as at the end, and the short way round
    const ahead = getPlace(this.now).sub(target).dot(getOffset(this.now));
    anchor(this.now, Math.max(NEAR, ahead));
    Object.assign(this.goal, { azimuth: azimuth + Math.round((this.now.azimuth - azimuth) / TURN) * TURN, polar, distance });
    this.goal.target.copy(target);
    this.smoothness = SMOOTHNESS.glide;
    this.isWalking = true;
  }

  goHome() {
    this.#glideTo(this.home);
    this.isWalking = false;
    this.isHome = true;
  }

  /** Steps in front of a picture. */
  approach(item) {
    this.#glideTo({
      azimuth: Math.atan2(item.normal.x, item.normal.z) + 0.16,
      polar: 1.46,
      distance: Math.min(Math.max(item.width * 1.2, item.height) * 2.9, this.size.z),
      target: item
    });
    this.isHome = false;
  }

  /** Goes to a place on the floor, or up to a wall. */
  goToPlace(point) {
    const from = getPlace(this.goal);
    const way = new Vector3(point.x - from.x, 0, point.z - from.z);
    const length = way.length() || 1;
    const place = new Vector3(point.x, EYE_HEIGHT.view, point.z);
    this.#keepInside(place, WALL_DISTANCE * 2);
    this.#glideTo({
      azimuth: Math.atan2(-way.x / length, -way.z / length),
      polar: LEVEL,
      distance: NEAR,
      target: place.addScaledVector(way, NEAR / length)
    });
    this.isHome = false;
  }

  jump() {
    const { target, ...rest } = this.goal;
    Object.assign(this.now, rest);
    this.now.target.copy(target);
  }

  // --- Input ---------------------------------------------------------------------------------

  #isInside({ x, y, z }) {
    return Math.abs(x) < this.size.x && Math.abs(z) < this.size.z && y < this.size.top;
  }

  #keepInside(place, distance) {
    place.x = clamp(place.x, distance - this.size.x, this.size.x - distance);
    place.z = clamp(place.z, distance - this.size.z, this.size.z - distance);
  }

  /** Someone who walks turns on the spot, also after going to a picture. */
  #plant() {
    if (!this.isWalking || this.goal.distance === NEAR) return;
    anchor(this.goal, NEAR);
    anchor(this.now, NEAR);
  }

  /** Changes between turning around the park and walking in it, when the camera went in or out. */
  #settle() {
    const isInside = this.#isInside(getPlace(this.goal));
    if (!isInside && this.isWalking) {
      for (const state of [this.goal, this.now]) {
        const ahead = getPlace(state).sub(this.home.target).dot(getOffset(state));
        anchor(state, clamp(ahead, this.size.z * 0.6, this.maxDistance));
      }
    }
    this.isWalking = isInside;
    this.#plant();
  }

  /** Keeps the goal within its limits. */
  #finish(smoothness) {
    const { goal, size } = this;
    if (this.isWalking) {
      const { y } = getPlace(goal);
      goal.target.y += clamp(y, EYE_HEIGHT.min, size.top - 0.1) - y;
    } else {
      goal.polar = clamp(goal.polar, ORBIT_POLAR.min, ORBIT_POLAR.max);
      goal.distance = clamp(goal.distance, NEAR, this.maxDistance);
      goal.target.set(clamp(goal.target.x, -size.x, size.x), clamp(goal.target.y, 0, size.top), clamp(goal.target.z, -size.z, size.z));
    }
    this.smoothness = smoothness;
    this.isHome = false;
  }

  /** @param {number} dx - In shares of the screen's shorter side, like `dy` */
  rotate(dx, dy) {
    this.#plant();
    // Outside the park is turned; inside the picture is dragged, so what is under the finger follows it
    if (this.isWalking) this.#look(dx * 1.7, dy * 1.3);
    else {
      this.goal.azimuth -= dx * 3.2;
      this.goal.polar -= dy * 2.2;
    }
    this.#finish(SMOOTHNESS.hold);
  }

  /** Turns the head while standing still. */
  #look(yaw, pitch) {
    const place = getPlace(this.goal);
    this.goal.azimuth += yaw;
    this.goal.polar = clamp(this.goal.polar + pitch, WALK_POLAR.min, WALK_POLAR.max);
    this.goal.target.copy(place).addScaledVector(getOffset(this.goal), -this.goal.distance);
  }

  /** Moves sideways and up or down, by shares of the visible height. */
  pan(dx, dy) {
    this.#plant();
    const size = this.isWalking ? 9 : 2 * this.goal.distance * Math.tan((this.home.fov * Math.PI) / 360);
    this.#shift(-dx * size, dy * size);
    this.#finish(SMOOTHNESS.hold);
  }

  #shift(sideways, upwards) {
    const { azimuth, target } = this.goal;
    const before = getPlace(this.goal);
    const after = before.clone();
    after.x += Math.cos(azimuth) * sideways;
    after.z -= Math.sin(azimuth) * sideways;
    after.y += upwards;
    if (this.isWalking) this.#keepInside(after, WALL_DISTANCE);
    target.add(after.sub(before));
  }

  fling(dx, dy, isPan) {
    if (isPan) this.pan(dx * FLING_SECONDS, dy * FLING_SECONDS);
    else this.rotate(dx * FLING_SECONDS, dy * FLING_SECONDS);
    this.smoothness = SMOOTHNESS.glide * 1.4;
  }

  /**
   * Goes forward (`amount` above 0) or back. An amount of 1 covers a good part of the way to what
   * is ahead, so it is fast over the park and gentle in front of a picture. It never runs out:
   * one can always go on until a wall is in the way.
   *
   * @param {Vector3} [point] - What is under the cursor, if anything is
   * @param {Vector3} [direction] - Where the cursor points
   */
  move(amount, point, direction) {
    this.#plant();
    if (this.isWalking) this.#walk(amount, point, direction);
    else if (amount > 0) this.#comeCloser(amount, point);
    else this.#stepBack(-amount);
    this.#settle();
    this.#finish(SMOOTHNESS.move);
  }

  #walk(amount, point, direction) {
    const { goal } = this;
    const place = getPlace(goal);
    const reach = clamp(point ? place.distanceTo(point) : REACH.max / 2, REACH.min, REACH.max);
    if (amount < 0) {
      // Backwards also leads out of the park, to see it as a whole again
      goal.target.addScaledVector(getOffset(goal), -amount * REACH.max * 0.6);
      return;
    }
    const way = direction ? direction.clone() : getOffset(goal).negate();
    const next = place.clone().addScaledVector(way, amount * reach * 0.8);
    this.#keepInside(next, WALL_DISTANCE);
    next.y = Math.max(EYE_HEIGHT.min, next.y);
    // From high up one comes down to eye level on the way
    const share = Math.min(1, amount * 0.7);
    if (next.y > EYE_HEIGHT.view && way.y < 0.15) next.y = Math.max(EYE_HEIGHT.view, next.y + (EYE_HEIGHT.view - next.y) * share * 0.6);
    goal.target.add(next.sub(place));
    if (goal.polar < LEVEL) this.#look(0, (LEVEL - goal.polar) * share);
  }

  #comeCloser(amount, point) {
    const { goal } = this;
    const share = 1 - Math.exp(-amount);
    if (point) goal.target.lerp(new Vector3(point.x, Math.max(point.y, EYE_HEIGHT.view), point.z), share);
    goal.distance *= 1 - share;
    if (goal.polar < LEVEL) goal.polar += (LEVEL - goal.polar) * share * 0.5;
  }

  #stepBack(amount) {
    const { goal, home } = this;
    const before = goal.distance;
    goal.distance = Math.min(this.maxDistance, before * Math.exp(amount));
    const share = clamp((goal.distance - before) / Math.max(0.01, home.distance - before), 0, 1);
    goal.target.lerp(home.target, share);
    if (goal.polar > home.polar) goal.polar += (home.polar - goal.polar) * share;
  }

  /** Moves for as long as keys are held. All values from -1 to 1. */
  drive({ forward = 0, side = 0, turn = 0, up = 0 }, seconds) {
    this.#plant();
    if (this.isWalking) {
      const { azimuth } = this.goal;
      if (forward) {
        // Along the floor, wherever one is looking
        const way = new Vector3(-Math.sin(azimuth), 0, -Math.cos(azimuth)).multiplyScalar(forward * WALK_SPEED * seconds);
        const place = getPlace(this.goal);
        const next = place.clone().add(way);
        if (forward > 0) this.#keepInside(next, WALL_DISTANCE);
        this.goal.target.add(next.sub(place));
      }
      if (turn) this.#look(-turn * TURN_SPEED * seconds, 0);
      this.#shift(side * WALK_SPEED * seconds, up * WALK_SPEED * 0.6 * seconds);
    } else {
      if (forward > 0) this.#comeCloser(forward * seconds * 1.3);
      if (forward < 0) this.#stepBack(-forward * seconds * 1.3);
      this.goal.azimuth += (turn + side) * TURN_SPEED * seconds;
      this.goal.polar -= up * seconds;
    }
    if (forward) this.#settle();
    this.#finish(SMOOTHNESS.move);
  }

  // --- Following -----------------------------------------------------------------------------

  /** Advances by `seconds`. Returns whether the camera moved. */
  step(seconds) {
    const { now, goal } = this;
    const share = 1 - Math.exp(-this.smoothness * seconds);
    let isMoving = false;
    for (const key of ['azimuth', 'polar', 'distance']) {
      const way = goal[key] - now[key];
      if (way === 0) continue;
      const rest = key === 'distance' ? REST * 10 : REST;
      now[key] = Math.abs(way) < rest ? goal[key] : now[key] + way * share;
      isMoving = true;
    }
    if (!now.target.equals(goal.target)) {
      if (now.target.distanceTo(goal.target) < REST * 10) now.target.copy(goal.target);
      else now.target.lerp(goal.target, share);
      isMoving = true;
    }
    return isMoving;
  }

  /** @returns {{ position: Vector3, target: Vector3 }} */
  getView() {
    const position = getPlace(this.now);
    if (this.now.distance > NEAR * 2) position.y = Math.max(EYE_HEIGHT.min, position.y);
    return { position, target: this.now.target };
  }
}
