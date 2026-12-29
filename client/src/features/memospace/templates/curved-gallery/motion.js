const SMOOTHNESS = { walk: 7, drag: 20, glide: 4.5 };
const REST = 0.0002;
const FLING_SECONDS = 0.45;

/** Smooth movement along the corridor: input moves a target, and the visitor follows it. */
export class Motion {
  constructor() {
    this.min = 0;
    this.max = 0;
    this.position = 0;
    this.target = 0;
    this.smoothness = SMOOTHNESS.walk;
  }

  setRange(min, max) {
    this.min = min;
    this.max = max;
    this.target = this.#clamp(this.target);
    this.position = this.#clamp(this.position);
  }

  #clamp(value) {
    return Math.min(this.max, Math.max(this.min, value));
  }

  /** @param {'walk'|'drag'} mode - A drag follows the finger closely */
  moveBy(delta, mode = 'walk') {
    this.smoothness = SMOOTHNESS[mode];
    this.target = this.#clamp(this.target + delta);
  }

  /** Carries on after a finger is lifted. `velocity` is in radians per second. */
  fling(velocity) {
    this.glideTo(this.position + velocity * FLING_SECONDS);
  }

  /** The stop closest to where a fling would end. A clear flick always reaches the next one. */
  findStop(stops, velocity) {
    const end = this.position + velocity * FLING_SECONDS;
    const isFlick = Math.abs(velocity) > 0.3;
    const reachable = isFlick ? stops.filter((stop) => (stop - this.position) * velocity > 0.02 * Math.abs(velocity)) : stops;
    return (reachable.length > 0 ? reachable : stops).reduce((best, stop) => (Math.abs(stop - end) < Math.abs(best - end) ? stop : best));
  }

  glideTo(position) {
    this.smoothness = SMOOTHNESS.glide;
    this.target = this.#clamp(position);
  }

  jumpTo(position) {
    this.target = this.#clamp(position);
    this.position = this.target;
  }

  /** Advances by `seconds`. Returns whether the position changed. */
  step(seconds) {
    const distance = this.target - this.position;
    if (distance === 0) return false;
    this.position =
      Math.abs(distance) < REST ? this.target : this.position + distance * (1 - Math.exp(-this.smoothness * seconds));
    return true;
  }
}
