import { NO_ZOOM } from '../../utils/zoom.js';

const mix = (from, to, t) => from + (to - from) * t;
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const mixRect = (from, to, t) => ({
  left: mix(from.left, to.left, t),
  top: mix(from.top, to.top, t),
  width: mix(from.width, to.width, t),
  height: mix(from.height, to.height, t)
});

/**
 * The way of one item out of a gallery and back. `amount` runs from 0 (in the gallery) to 1
 * (opened), and `rect` is where the opened item belongs on the screen. A template mixes its own
 * position of the item with that.
 */
export class FocusFlight {
  id = null;
  amount = 0;
  rect = null;
  zoom = NO_ZOOM;
  isClosing = false;
  #move = null;

  /** Opens an item, or moves the opened one to another place. Resolves when it has arrived. */
  open(id, rect, duration) {
    if (this.id !== id) Object.assign(this, { id, amount: 0, rect, zoom: NO_ZOOM });
    this.isClosing = false;
    return this.#start(1, rect, duration);
  }

  close(duration) {
    if (this.id === null) return Promise.resolve();
    this.isClosing = true;
    this.zoom = NO_ZOOM;
    return this.#start(0, this.rect, duration);
  }

  #start(amount, rect, duration) {
    this.#move?.resolve();
    return new Promise((resolve) => {
      this.#move = { startedAt: null, duration, from: { amount: this.amount, rect: this.rect }, to: { amount, rect }, resolve };
    });
  }

  /** Advances to the time `now` in milliseconds. Returns whether it is still moving. */
  step(now) {
    const move = this.#move;
    if (!move) return false;
    move.startedAt ??= now;
    const progress = move.duration > 0 ? Math.min(1, (now - move.startedAt) / move.duration) : 1;
    const t = ease(progress);
    this.amount = mix(move.from.amount, move.to.amount, t);
    this.rect = mixRect(move.from.rect, move.to.rect, t);
    if (progress < 1) return true;
    this.#move = null;
    if (this.isClosing) this.reset();
    move.resolve();
    return false;
  }

  /** Forgets the item at once, for example because it was deleted. */
  reset() {
    this.#move?.resolve();
    this.#move = null;
    Object.assign(this, { id: null, amount: 0, rect: null, zoom: NO_ZOOM, isClosing: false });
  }
}
