const SMOOTHNESS = { walk: 7, drag: 20, glide: 4.5 };
const REST = 0.0002;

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
    this.smoothness = SMOOTHNESS.glide;
    this.target = this.#clamp(this.position + velocity * 0.45);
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
