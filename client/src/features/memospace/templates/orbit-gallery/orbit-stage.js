import { FocusFlight } from '../shared/focus-flight.js';
import { getAspect } from '../../utils/viewer-stage.js';
import { arrangeNodes, getExtent, getHomeView, getHubBeside, limitView } from './layout.js';

const FOCUS_MS = 620;
const INTRO_MS = 900;
const INTRO_STAGGER_MS = 520; // the outermost picture starts this much later
const SMOOTHNESS = { drag: 26, zoom: 13, glide: 5 };
const FLING_SECONDS = 0.24;
const SCREEN = { top: 84, bottom: 80 }; // covered by the title and the controls
const PAN_PARALLAX = 0.1; // near pictures move this much further than far ones
const POINTER_PARALLAX = 14; // pixels
const HOVER_LIFT = 0.09;
const DIMMED = 0.24; // the other pictures while one is open
const SHARP_FROM = 520; // device pixels, about the width of the smallest rendition
const VIDEO_FROM = 170; // pixels wide, before a video plays by itself
const MAX_PIXEL_RATIO = 2;

const mix = (from, to, t) => from + (to - from) * t;
const easeOut = (t) => 1 - (1 - t) ** 4;

/**
 * Moves the pictures of the Orbit Gallery and draws the lines to the central point. The pictures
 * are ordinary elements made by the component; this only places them. Knows nothing about React.
 */
export class OrbitStage {
  #nodes = []; // of `arrangeNodes`, with their state on the screen
  #extent = getExtent([]);
  #view = null; // { x, y, zoom }: where the central point is
  #goal = null;
  #home = null;
  #smoothness = SMOOTHNESS.glide;
  #flight = new FocusFlight();
  #aspects = new Map(); // media id -> the real shape, once its picture has loaded
  #pointer = { x: 0, y: 0 };
  #pointerGoal = { x: 0, y: 0 };
  #hoveredId = null;
  #currentId = null;
  #isAtHome = true;
  #frameId = null;
  #lastTime = 0;
  #settled = '';

  /**
   * @param {{
   *   canvas: HTMLCanvasElement, hub: HTMLElement, elements: Map<string, HTMLElement>, reduceMotion: boolean,
   *   onSettle: (state: { sharpIds: string[], videoId: string | null }) => void
   * }} options - `onSettle` is called when the movement ends: which pictures are large enough now
   *   to need a sharper file, and which video may play
   */
  constructor({ canvas, hub, elements, reduceMotion, onSettle }) {
    Object.assign(this, { canvas, hub, elements, reduceMotion, onSettle });
    this.context = canvas.getContext('2d');
  }

  // --- Setup -------------------------------------------------------------------------------

  setMedia(media) {
    this.media = media;
    if (this.width) this.#arrange();
  }

  resize(width, height) {
    if (width === 0 || height === 0) return;
    Object.assign(this, { width, height });
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    this.canvas.width = Math.round(width * this.pixelRatio);
    this.canvas.height = Math.round(height * this.pixelRatio);
    this.#arrange();
  }

  #arrange() {
    const { width, height } = this;
    const ratio = width / (height - SCREEN.top - SCREEN.bottom);
    const before = new Map(this.#nodes.map((node) => [node.media.id, node]));
    const nodes = arrangeNodes(this.media || [], ratio, (media) => this.#aspects.get(media.id) ?? getAspect(media));
    const reach = Math.max(1, ...nodes.map((node) => Math.hypot(node.x, node.y)));
    // A picture that was there already glides to its new place. A new one flies out of the middle.
    this.#nodes = nodes.map((node) => {
      const known = before.get(node.media.id);
      return {
        ...node,
        nowX: known?.nowX ?? node.x,
        nowY: known?.nowY ?? node.y,
        lift: known?.lift ?? 0,
        size: known?.size,
        bornAt: known ? known.bornAt : null,
        delay: (Math.hypot(node.x, node.y) / reach) * INTRO_STAGGER_MS
      };
    });
    this.#extent = getExtent(nodes);
    this.#home = getHomeView(this.#extent, { width, height, ...SCREEN });
    if (!this.#view) this.#view = { ...this.#home };
    if (this.#isAtHome || !this.#goal) this.#goal = { ...this.#home };
    else this.#setGoal(this.#goal);
    if (this.#flight.id !== null && !before.has(this.#flight.id) && !this.#find(this.#flight.id)) this.#flight.reset();
    this.invalidate();
  }

  #find(id) {
    return this.#nodes.find(({ media }) => media.id === id);
  }

  /** The stored size can be missing or wrong. Keeps the area, so nothing else has to move. */
  setAspect(id, aspect) {
    const node = this.#find(id);
    if (!node || !(aspect > 0)) return;
    this.#aspects.set(id, aspect);
    if (Math.abs((aspect * node.height) / node.width - 1) > 0.03) {
      const area = node.width * node.height;
      node.width = Math.sqrt(area * aspect);
      node.height = node.width / aspect;
      this.invalidate();
    }
    if (id === this.#flight.id) this.onAspect?.(aspect);
  }

  // --- Moving ------------------------------------------------------------------------------

  #setGoal(view) {
    const zoom = Math.min(this.#home.maxZoom, Math.max(this.#home.minZoom, view.zoom));
    this.#goal = limitView({ ...view, zoom }, this.#extent, this);
  }

  #go(view, smoothness) {
    this.#setGoal(view);
    this.#isAtHome = false;
    this.#smoothness = smoothness;
    this.invalidate();
  }

  panBy(dx, dy) {
    this.#go({ ...this.#goal, x: this.#goal.x + dx, y: this.#goal.y + dy }, SMOOTHNESS.drag);
  }

  /** Carries on after a finger is lifted. */
  fling(velocityX, velocityY) {
    this.#go({ ...this.#goal, x: this.#goal.x + velocityX * FLING_SECONDS, y: this.#goal.y + velocityY * FLING_SECONDS }, SMOOTHNESS.glide);
  }

  /** Zooms, and keeps what is under `point` in its place. */
  zoomBy(factor, point = { x: this.width / 2, y: this.height / 2 }, isTouch = false) {
    const from = this.#goal;
    const zoom = Math.min(this.#home.maxZoom, Math.max(this.#home.minZoom, from.zoom * factor));
    const ratio = zoom / from.zoom;
    this.#go(
      { zoom, x: point.x - (point.x - from.x) * ratio, y: point.y - (point.y - from.y) * ratio },
      isTouch ? SMOOTHNESS.drag : SMOOTHNESS.zoom
    );
  }

  /** Brings a picture to the middle, large enough to recognise it. */
  goTo(index) {
    const node = this.#nodes[index];
    if (!node) return;
    const free = this.height - SCREEN.top - SCREEN.bottom;
    const wanted = Math.min((this.width * 0.5) / node.width, (free * 0.42) / node.height);
    const zoom = Math.min(this.#home.maxZoom, Math.max(wanted, this.#home.zoom));
    const near = node.depth * PAN_PARALLAX;
    const reach = (middle, home, position) => (middle - position * zoom + home * near) / (1 + near);
    this.#currentId = node.media.id;
    this.#go(
      { zoom, x: reach(this.width / 2, this.#home.x, node.x), y: reach(SCREEN.top + free / 2, this.#home.y, node.y) },
      SMOOTHNESS.glide
    );
  }

  goHome() {
    this.#currentId = null;
    this.#go(this.#home, SMOOTHNESS.glide);
    this.#isAtHome = true;
  }

  // --- Pointing and opening ------------------------------------------------------------------

  /** The media ID under a point, or null. */
  pick({ x, y }) {
    const isInside = ({ rect }) => rect && x >= rect.left && x <= rect.left + rect.width && y >= rect.top && y <= rect.top + rect.height;
    return this.#nodes.findLast(isInside)?.media.id ?? null;
  }

  /** @param {{ x: number, y: number } | null} point - Where the mouse is. Near pictures lean away from it. */
  hover(point) {
    const id = point && this.pick(point);
    if (point && !this.reduceMotion) this.#pointerGoal = { x: point.x / this.width - 0.5, y: point.y / this.height - 0.5 };
    this.#hoveredId = id;
    this.invalidate();
    return id;
  }

  /**
   * Enlarges a picture to `layout.picture`. The others stay around it, dimmed.
   * See `templates/registry.js`.
   */
  focus(id, layout, { instantly = false, onAspect } = {}) {
    const node = this.#find(id);
    if (!node) return Promise.resolve();
    this.onAspect = onAspect;
    this.#hoveredId = null;
    this.#currentId = id;
    const known = this.#aspects.get(id);
    if (known) onAspect?.(known);
    const arrival = this.#flight.open(id, layout.picture, instantly || this.reduceMotion ? 0 : FOCUS_MS);
    this.invalidate();
    return arrival;
  }

  releaseFocus() {
    this.onAspect = null;
    const arrival = this.#flight.close(this.reduceMotion ? 0 : FOCUS_MS);
    this.invalidate();
    return arrival;
  }

  setZoom(zoom) {
    if (this.#flight.id === null) return;
    this.#flight.zoom = zoom;
    this.invalidate();
  }

  // --- Drawing -------------------------------------------------------------------------------

  /** Asks for a new frame. Nothing happens while nothing changes, which saves battery. */
  invalidate = () => {
    if (this.isDisposed || this.#frameId !== null) return;
    this.#frameId = requestAnimationFrame(this.#draw);
  };

  #approach(from, to, smoothness, seconds, rest) {
    if (this.reduceMotion || Math.abs(to - from) < rest) return to;
    return from + (to - from) * (1 - Math.exp(-smoothness * seconds));
  }

  #step(now, seconds) {
    const [view, goal] = [this.#view, this.#goal];
    let isMoving = false;
    const advance = (object, key, to, smoothness, rest) => {
      if (object[key] === to) return;
      object[key] = this.#approach(object[key], to, smoothness, seconds, rest);
      isMoving = true;
    };
    // The same share of the way for all three, so the point under the cursor stays there
    advance(view, 'x', goal.x, this.#smoothness, 0.05);
    advance(view, 'y', goal.y, this.#smoothness, 0.05);
    advance(view, 'zoom', goal.zoom, this.#smoothness, 0.0002);
    advance(this.#pointer, 'x', this.#pointerGoal.x, 5, 0.002);
    advance(this.#pointer, 'y', this.#pointerGoal.y, 5, 0.002);
    for (const node of this.#nodes) {
      advance(node, 'nowX', node.x, 6, 0.1);
      advance(node, 'nowY', node.y, 6, 0.1);
      advance(node, 'lift', node.media.id === this.#hoveredId ? 1 : 0, 14, 0.01);
      node.bornAt ??= now;
      const age = this.reduceMotion ? 1 : (now - node.bornAt - node.delay) / INTRO_MS;
      node.intro = easeOut(Math.min(1, Math.max(0, age)));
      if (age < 1) isMoving = true;
    }
    return this.#flight.step(now) || isMoving;
  }

  #draw = (now) => {
    this.#frameId = null;
    if (!this.#view) return;
    // After a pause the first frame counts as one normal step
    const seconds = now - this.#lastTime > 200 ? 1 / 60 : (now - this.#lastTime) / 1000;
    this.#lastTime = now;
    const isMoving = this.#step(now, seconds);

    const { width, height } = this;
    const flight = this.#flight;
    const opened = flight.id === null ? null : this.#find(flight.id);
    if (flight.id !== null && !opened) flight.reset();
    const amount = opened ? flight.amount : 0;

    const { zoom } = this.#view;
    const hub = { x: this.#view.x, y: this.#view.y };
    if (opened) {
      const beside = getHubBeside(flight.rect, opened, this);
      hub.x = mix(hub.x, beside.x, amount);
      hub.y = mix(hub.y, beside.y, amount);
    }
    const drift = {
      x: (this.#view.x - this.#home.x) * PAN_PARALLAX * (1 - amount),
      y: (this.#view.y - this.#home.y) * PAN_PARALLAX * (1 - amount)
    };

    for (const node of this.#nodes) {
      const scale = zoom * mix(0.3, 1, node.intro) * (1 + node.lift * HOVER_LIFT);
      const near = node.depth - 0.35;
      const x = hub.x + node.nowX * zoom * node.intro + drift.x * node.depth - this.#pointer.x * POINTER_PARALLAX * near;
      const y = hub.y + node.nowY * zoom * node.intro + drift.y * node.depth - this.#pointer.y * POINTER_PARALLAX * near;
      const rect = { width: node.width * scale, height: node.height * scale };
      node.rect = { ...rect, left: x - rect.width / 2, top: y - rect.height / 2 };
      node.opacity = node.intro;
      if (node === opened) this.#place(node, flight, amount);
      else if (opened) node.opacity *= mix(1, DIMMED, amount);
      this.#apply(node, node === opened);
    }

    this.hub.style.translate = `${hub.x}px ${hub.y}px`;
    this.hub.style.setProperty('--label', String(1 - amount));
    this.canvas.parentElement.classList.toggle('orbit-gallery__stage--moving', isMoving);
    this.#drawLines(hub, opened, amount, width, height);
    if (isMoving) this.invalidate();
    else this.#settle();
  };

  /** The opened picture is on its way between its place in the orbit and the middle of the screen. */
  #place(node, { rect: target, zoom }, amount) {
    const width = target.width * zoom.scale;
    const height = target.height * zoom.scale;
    const left = target.left + target.width / 2 + zoom.x - width / 2;
    const top = target.top + target.height / 2 + zoom.y - height / 2;
    node.rect = {
      left: mix(node.rect.left, left, amount),
      top: mix(node.rect.top, top, amount),
      width: mix(node.rect.width, width, amount),
      height: mix(node.rect.height, height, amount)
    };
    node.opacity = 1;
  }

  #apply(node, isOpened) {
    const element = this.elements.get(node.media.id);
    if (!element) return;
    const { style } = element;
    const { rect } = node;
    const isVisible = rect.left < this.width && rect.left + rect.width > 0 && rect.top < this.height && rect.top + rect.height > 0;
    style.visibility = isVisible && node.opacity > 0.01 ? 'visible' : 'hidden';
    if (!isVisible) return;
    // An opened picture is laid out in its final size, so that it is drawn sharply
    const size = isOpened ? this.#flight.rect : node;
    if (node.size?.width !== size.width || node.size?.height !== size.height) {
      node.size = { width: size.width, height: size.height };
      style.width = `${size.width}px`;
      style.height = `${size.height}px`;
    }
    // Not `transform`: the app switches that off for people who prefer less motion
    style.translate = `${rect.left}px ${rect.top}px`;
    style.scale = `${rect.width / node.size.width} ${rect.height / node.size.height}`;
    style.opacity = String(node.opacity);
    style.zIndex = isOpened ? '3' : node.media.id === this.#hoveredId ? '2' : '1';
  }

  #drawLines(hub, opened, amount, width, height) {
    const { context, pixelRatio } = this;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);
    for (const node of this.#nodes) {
      const { id } = node.media;
      const isOpened = node === opened;
      const isMarked = isOpened || (!opened && (id === this.#hoveredId || id === this.#currentId));
      const strength = isMarked ? mix(0.3, 0.9, isOpened ? amount : id === this.#currentId ? 1 : node.lift) : mix(0.26, 0.08, amount);
      context.globalAlpha = strength * node.intro;
      context.strokeStyle = isMarked ? '#E3FF3B' : '#C9CEE8';
      context.lineWidth = isMarked ? 1.5 : 1;
      context.beginPath();
      context.moveTo(hub.x, hub.y);
      context.lineTo(node.rect.left + node.rect.width / 2, node.rect.top + node.rect.height / 2);
      context.stroke();
    }
    context.globalAlpha = 1;
  }

  /** Everything stands still: decides what deserves a sharper file, and which video plays. */
  #settle() {
    const isOpen = this.#flight.id !== null;
    const middle = { x: this.width / 2, y: this.height / 2 };
    const shown = isOpen ? [] : this.#nodes.filter(({ media }) => this.elements.get(media.id)?.style.visibility === 'visible');
    const sharpIds = shown
      .filter(({ rect }) => Math.max(rect.width, rect.height) * this.pixelRatio > SHARP_FROM)
      .map(({ media }) => media.id);
    const distance = ({ rect }) => Math.hypot(rect.left + rect.width / 2 - middle.x, rect.top + rect.height / 2 - middle.y);
    const videos = shown.filter(({ media }) => media.mediaType === 'video' && media.urls.preview);
    const video =
      videos.find(({ media }) => media.id === this.#hoveredId) ??
      videos.filter(({ rect }) => rect.width >= VIDEO_FROM).sort((a, b) => distance(a) - distance(b))[0];
    const state = { sharpIds, videoId: video?.media.id ?? null };
    const key = JSON.stringify(state);
    if (key === this.#settled) return;
    this.#settled = key;
    this.onSettle(state);
  }

  dispose() {
    this.isDisposed = true;
    cancelAnimationFrame(this.#frameId);
    this.#flight.reset();
  }
}
