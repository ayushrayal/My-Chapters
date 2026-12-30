import {
  BoxGeometry,
  Color,
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer
} from 'three';
import { createPlayTexture, createUnavailableTexture } from '../curved-gallery/canvas-textures.js';
import { TextureCache } from '../curved-gallery/texture-cache.js';
import { VideoPreview } from '../curved-gallery/video-preview.js';
import { FocusFlight } from '../shared/focus-flight.js';
import { CameraRig } from './camera-rig.js';
import { createEnvironment } from './environment.js';
import { createLabelTexture, LABEL_ASPECT } from './label-texture.js';
import { getHomeView, planPark } from './layout.js';

const FOCUS_MS = 1000;
const FRAME = 0.07;
const FRAME_DEPTH = 0.07;
const EMPTY = '#2b2d3c';
const FRAME_COLOR = new Color('#07070c');
const FRAME_LIT = new Color('#e8ecff');
const LABEL_WIDTH = 0.52;
const UP = new Vector3(0, 1, 0);

const MAX_PIXEL_RATIO = { mouse: 2, touch: 1.75 };
const SLOW_FRAME_MS = 30;
const SLOW_FRAMES = 24;
const AMBIENT_FRAME_MS = 33; // the water and the rocks move at 30 frames a second while nobody does
const AMBIENT_FOR_MS = 45 * 1000; // and rest after this time without input, which saves battery
const FADE_SPEED = 7;

const ORIGINAL_FROM_SCALE = 2; // the full-size file is only loaded when it can be seen
const MAX_ORIGINAL_PIXELS = { mouse: 50e6, touch: 16e6 }; // phones have little graphics memory
const MANY = 60; // from so many pictures on, those far away get an even smaller texture
const SMALL_SUFFIX = '#small';
const SMALL_WIDTH = 224;
const THUMB_FROM = 190; // device pixels a picture is high, before it gets the next larger file
const WALL_FROM = 430;
const VIDEO_FROM = 120; // pixels high, before a video plays by itself

const mix = (from, to, t) => from + (to - from) * t;

async function loadPicture(key, renderer) {
  const isSmall = key.endsWith(SMALL_SUFFIX);
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.decoding = 'async';
  image.src = isSmall ? key.slice(0, -SMALL_SUFFIX.length) : key;
  await image.decode(); // decodes off the main thread, so moving stays smooth
  let source = image;
  if (isSmall && image.naturalWidth > SMALL_WIDTH) {
    source = document.createElement('canvas');
    source.width = SMALL_WIDTH;
    source.height = Math.max(1, Math.round((SMALL_WIDTH * image.naturalHeight) / image.naturalWidth));
    source.getContext('2d').drawImage(image, 0, 0, source.width, source.height);
  }
  const texture = new Texture(source);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  texture.needsUpdate = true;
  return texture;
}

/** The floating park in 3D. Knows nothing about React; the component tells it what happened. */
export class WorldScene {
  #frameId = null;
  #timer = null;
  #lastTime = 0;
  #time = 0; // of the water, the rocks and the sparks
  #lastInput = 0;
  #plan = null;
  #environment = null;
  #pictures = new Map(); // media id -> meshes
  #rig = new CameraRig();
  #flight = new FocusFlight();
  #original = null;
  #hoveredId = null;
  #hasArrived = false;
  #isPaused = false;
  #slowFrames = 0;
  #keys = null;
  #raycaster = new Raycaster();

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ isTouch: boolean, allowVideo: boolean, reduceMotion: boolean, onLoadFailed: () => void }} options
   */
  constructor(canvas, { isTouch, allowVideo, reduceMotion, onLoadFailed }) {
    Object.assign(this, { canvas, isTouch, allowVideo, reduceMotion });
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = !isTouch;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO[isTouch ? 'touch' : 'mouse']);
    this.scene = new Scene();
    this.scene.background = new Color('#2a17a0');
    this.camera = new PerspectiveCamera(42, 1, 0.1, 1000);
    this.plane = new PlaneGeometry(1, 1);
    this.box = new BoxGeometry(1, 1, 1);
    this.playTexture = createPlayTexture();
    this.unavailableTexture = createUnavailableTexture();
    this.textures = new TextureCache({
      load: async (key) => {
        const texture = await loadPicture(key, this.renderer);
        if (!this.isDisposed) this.renderer.initTexture(texture); // sent to the GPU one by one, not all in one frame
        return texture;
      },
      maxTextures: isTouch ? 70 : 140,
      concurrency: 8 // small files; most of the time is waiting for the network
    });
    this.textures.onChange = () => this.invalidate();
    this.textures.onFailed = onLoadFailed;
    this.video = new VideoPreview({
      onStart: (id, texture) => {
        const picture = this.#pictures.get(id);
        if (picture) this.#setTexture(picture, texture);
        this.invalidate();
      },
      onStop: (id) => {
        const picture = this.#pictures.get(id);
        if (picture) this.#setTexture(picture, this.textures.get(picture.item.media.urls.thumb)); // the poster
        this.invalidate();
      }
    });
  }

  // --- Setup -------------------------------------------------------------------------------

  setMedia(media) {
    const plan = planPark(media);
    const { width, depth, wallHeight, walls } = plan;
    const isSamePark =
      this.#plan?.width === width && this.#plan.depth === depth && this.#plan.wallHeight === wallHeight && this.#plan.walls.length === walls.length;
    this.media = media;
    this.#plan = plan;
    if (!isSamePark) {
      this.#removeEnvironment();
      this.#environment = createEnvironment(plan, { isDetailed: !this.isTouch });
      this.scene.add(this.#environment.group);
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.#hang();
    if (this.width) this.#frameHome();
    this.invalidate();
  }

  resize(width, height) {
    if (width === 0 || height === 0) return;
    Object.assign(this, { width, height });
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    if (this.#plan) this.#frameHome();
    this.invalidate();
  }

  #frameHome() {
    const home = getHomeView(this.#plan, this.width / this.height);
    this.camera.fov = home.fov;
    this.camera.far = this.#plan.width * 14;
    this.#rig.setHome(home, this.#plan);
    if (!this.#hasArrived) {
      this.#hasArrived = true;
      this.#rig.arrive();
      if (this.reduceMotion) this.#rig.jump();
    } else if (this.#rig.isHome) {
      this.#rig.goHome();
    }
  }

  #removeEnvironment() {
    if (!this.#environment) return;
    this.scene.remove(this.#environment.group);
    this.#environment.dispose();
    this.#environment = null;
  }

  /** Pictures that did not change stay as they are, so loading another page interrupts nothing. */
  #hang() {
    const ids = new Set(this.#plan.items.map(({ media }) => media.id));
    for (const id of this.#pictures.keys()) if (!ids.has(id)) this.#removePicture(id);
    if (this.#flight.id !== null && !ids.has(this.#flight.id)) this.#endFocus();
    this.#plan.items.forEach((item, index) => {
      const known = this.#pictures.get(item.media.id);
      const picture = known ?? this.#createPicture(item);
      const isLabelOld = !known || known.number !== index + 1 || known.item.media.note !== item.media.note;
      Object.assign(picture, { item, number: index + 1 });
      if (isLabelOld) {
        picture.label.material.map?.dispose();
        picture.label.material.map = createLabelTexture(index + 1, item.media.note);
        picture.label.material.needsUpdate = true;
      }
      picture.group.position.set(item.x + item.normal.x * 0.01, item.y, item.z + item.normal.z * 0.01);
      picture.group.rotation.y = item.rotationY;
      this.#setPictureSize(picture, picture.aspect ?? item.width / item.height);
    });
  }

  #createPicture(item) {
    const createMaterial = (options) => new MeshBasicMaterial({ transparent: true, ...options });
    const createMesh = (geometry, material, order) => {
      const mesh = new Mesh(geometry, material);
      mesh.renderOrder = order;
      return mesh;
    };
    const frame = createMesh(this.box, createMaterial({ color: FRAME_COLOR }), 2);
    const image = createMesh(this.plane, createMaterial({ color: EMPTY }), 3);
    const label = createMesh(this.plane, createMaterial({}), 3);
    image.userData.mediaId = item.media.id;
    const group = new Group();
    group.add(frame, image, label);
    const picture = { item, group, frame, image, label, badge: null, texture: null, lift: 0, aspect: null };
    if (item.media.mediaType === 'video') {
      picture.badge = createMesh(this.plane, createMaterial({ map: this.playTexture }), 4);
      group.add(picture.badge);
    }
    this.scene.add(group);
    this.#pictures.set(item.media.id, picture);
    return picture;
  }

  #setPictureSize(picture, aspect) {
    const { item, frame, image, label, badge } = picture;
    // The same area as planned, but never larger than the place on the wall
    const width = Math.min(item.width, item.height * aspect);
    const height = width / aspect;
    Object.assign(picture, { width, height });
    frame.scale.set(width + FRAME * 2, height + FRAME * 2, FRAME_DEPTH);
    frame.position.z = FRAME_DEPTH / 2;
    image.scale.set(width, height, 1);
    image.position.z = FRAME_DEPTH + 0.012;
    const labelHeight = LABEL_WIDTH / LABEL_ASPECT;
    label.scale.set(LABEL_WIDTH, labelHeight, 1);
    label.position.set(width / 2 + FRAME + 0.1 + LABEL_WIDTH / 2, -height / 2 + labelHeight / 2, 0.03);
    if (badge) {
      badge.scale.setScalar(0.3);
      badge.position.set(-width / 2 + 0.24, -height / 2 + 0.24, FRAME_DEPTH + 0.024);
    }
  }

  #removePicture(id) {
    const picture = this.#pictures.get(id);
    if (this.video.activeId === id) this.video.stop();
    picture.label.material.map?.dispose();
    for (const mesh of picture.group.children) mesh.material.dispose();
    this.scene.remove(picture.group);
    this.#pictures.delete(id);
  }

  #setTexture(picture, texture) {
    if (picture.texture === texture) return;
    const { material } = picture.image;
    material.color.set(texture ? '#FFFFFF' : EMPTY);
    // Videos are decoded to other colours than photos, so the shader has to be built again
    if (Boolean(material.map) !== Boolean(texture) || material.map?.isVideoTexture !== texture?.isVideoTexture) material.needsUpdate = true;
    material.map = texture;
    picture.texture = texture;

    // The stored size can be wrong, for example for a phone photo rotated by its EXIF data
    const { width, height } = texture?.image || {};
    if (!width || texture === this.unavailableTexture) return;
    if (Math.abs(((width / height) * picture.height) / picture.width - 1) > 0.03) {
      picture.aspect = width / height;
      this.#setPictureSize(picture, picture.aspect);
    }
  }

  /** Decides which file every picture needs from here, and which video plays. */
  #updatePictures() {
    const { position } = this.camera;
    const pixelsPerUnit = this.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    const isMany = this.#pictures.size > MANY;
    const projected = new Vector3();
    const wanted = [];
    let closestVideo = null;

    for (const [id, picture] of this.#pictures) {
      const { item, group } = picture;
      const { urls, mediaType } = item.media;
      const distance = position.distanceTo(group.position);
      projected.copy(group.position).project(this.camera);
      const isOnScreen = group.visible && projected.z < 1 && Math.abs(projected.x) < 1.25 && Math.abs(projected.y) < 1.25;
      const pixels = isOnScreen ? (picture.height * pixelsPerUnit) / distance : 0;
      const isOpened = id === this.#flight.id;

      const small = isMany && urls.thumb ? urls.thumb + SMALL_SUFFIX : urls.thumb;
      const sharpness = pixels * this.pixelRatio;
      const priority = (isOnScreen ? 0 : 1000) + distance;
      if (small) wanted.push([small, priority]);
      const needsThumb = isOpened || sharpness > THUMB_FROM;
      const needsWall = isOpened || sharpness > WALL_FROM;
      if (needsThumb && urls.thumb) wanted.push([urls.thumb, priority + 2000]); // small ones of all first
      if (needsWall && urls.wall) wanted.push([urls.wall, isOpened ? -1 : priority + 3000]);
      if (isOpened && urls.view) wanted.push([urls.view, -2]);

      if (this.video.activeId !== id || !this.video.isPlaying) {
        const { textures } = this;
        const texture =
          (isOpened && (this.#original?.texture || textures.get(urls.view))) ||
          (needsWall && textures.get(urls.wall)) ||
          (needsThumb && textures.get(urls.thumb)) ||
          textures.get(small) ||
          textures.get(urls.thumb);
        picture.isUnavailable = !texture && (!small || textures.hasFailed(small));
        this.#setTexture(picture, texture || (picture.isUnavailable ? this.unavailableTexture : null));
      }
      if (mediaType === 'video' && urls.preview && pixels > VIDEO_FROM && !(closestVideo?.distance < distance)) {
        closestVideo = { id, url: urls.preview, distance };
      }
    }
    this.textures.request(wanted);
    this.video.show(this.allowVideo && this.#flight.id === null && !document.hidden ? closestVideo : null);
  }

  // --- Moving ------------------------------------------------------------------------------

  #move(action) {
    if (!this.#plan) return;
    this.#lastInput = performance.now();
    action(this.#rig);
    if (this.reduceMotion) this.#rig.jump();
    this.invalidate();
  }

  /** Drags by pixels: turns around the park, or moves sideways with `isPan`. */
  dragBy(dx, dy, isPan = false) {
    const side = Math.min(this.width, this.height);
    this.#move((rig) => (isPan ? rig.pan(dx / this.height, dy / this.height) : rig.rotate(dx / side, dy / side)));
  }

  /** A finger was lifted while moving at this speed, in pixels per second. */
  fling(velocityX, velocityY, isPan = false) {
    const side = isPan ? this.height : Math.min(this.width, this.height);
    this.#move((rig) => rig.fling(velocityX / side, velocityY / side, isPan));
  }

  /** Goes forward to what is under the cursor, or back. */
  zoomBy(factor, point) {
    const hit = factor > 1 && point && this.#environment ? this.#castRay(point, this.#getSolidMeshes()) : null;
    const direction = factor > 1 && point ? this.#raycaster.ray.direction.clone() : undefined;
    this.#move((rig) => rig.move(Math.log(factor), hit?.point, direction));
  }

  /** Walks to a place on the floor or at a wall. In the sky there is none: shows the whole park. */
  goToPoint(point) {
    const hit = this.#environment && this.#castRay(point, this.#getSolidMeshes());
    this.#move((rig) => (hit ? rig.goToPlace(hit.point) : rig.goHome()));
  }

  /** @param {{ forward?, side?, turn?, up? } | null} keys - What is held down, each from -1 to 1 */
  setKeys(keys) {
    this.#keys = keys;
    this.#lastInput = performance.now();
    this.invalidate();
  }

  goTo(index) {
    const item = this.#plan?.items[index];
    if (item) this.#move((rig) => rig.approach(item));
  }

  goHome() {
    this.#move((rig) => rig.goHome());
  }

  // --- Pointing and opening ------------------------------------------------------------------

  #castRay({ x, y }, meshes) {
    this.#raycaster.setFromCamera(new Vector2((x / this.width) * 2 - 1, -(y / this.height) * 2 + 1), this.camera);
    return this.#raycaster.intersectObjects(meshes, false)[0];
  }

  #getSolidMeshes() {
    return [this.#environment.ground, ...this.#environment.walls.filter(({ fade }) => fade > 0.5).map(({ mesh }) => mesh)];
  }

  /** The media ID under a point in CSS pixels, or null. */
  pick(point) {
    if (!this.#environment || !this.width) return null;
    const images = [...this.#pictures.values()].filter(({ group }) => group.visible).map(({ image }) => image);
    return this.#castRay(point, [...images, ...this.#getSolidMeshes()])?.object.userData.mediaId ?? null;
  }

  /** The picture closest to the middle of the screen. */
  pickCentral() {
    const place = new Vector3();
    let best = null;
    for (const [id, { group }] of this.#pictures) {
      place.copy(group.position).project(this.camera);
      const distance = Math.hypot(place.x, place.y);
      if (group.visible && place.z < 1 && distance < (best?.distance ?? 1)) best = { id, distance };
    }
    return best?.id ?? null;
  }

  hover(point) {
    const id = point ? this.pick(point) : null;
    if (id !== this.#hoveredId) {
      this.#hoveredId = id;
      this.invalidate();
    }
    return id;
  }

  /** If a picture failed to load, tapping it tries again. Returns whether that happened. */
  retry(id) {
    if (!this.#pictures.get(id)?.isUnavailable) return false;
    this.textures.retryFailed();
    this.invalidate();
    return true;
  }

  /**
   * Flies to a picture. It stays on its wall; the camera moves until the picture covers
   * `layout.picture` on the screen. See `templates/registry.js`.
   */
  focus(id, layout, { instantly = false, onAspect } = {}) {
    if (!this.#pictures.has(id)) return Promise.resolve();
    this.video.stop();
    this.hover(null);
    if (this.#flight.id !== id) this.#dropOriginal();
    this.onAspect = onAspect;
    this.shownAspect = null;
    const arrival = this.#flight.open(id, layout.picture, instantly || this.reduceMotion ? 0 : FOCUS_MS);
    this.invalidate();
    return arrival;
  }

  /** Flies back to where the visitor was. */
  releaseFocus() {
    this.onAspect = null;
    this.#lastInput = performance.now();
    const arrival = this.#flight.close(this.reduceMotion ? 0 : FOCUS_MS);
    this.invalidate();
    return arrival;
  }

  setZoom(zoom) {
    if (this.#flight.id === null) return;
    this.#flight.zoom = zoom;
    if (zoom.scale >= ORIGINAL_FROM_SCALE) this.#loadOriginal();
    this.invalidate();
  }

  async #loadOriginal() {
    const { media } = this.#pictures.get(this.#flight.id).item;
    if (this.#original || media.mediaType !== 'image' || media.width * media.height > MAX_ORIGINAL_PIXELS[this.isTouch ? 'touch' : 'mouse']) return;
    const original = { texture: null };
    this.#original = original;
    try {
      const texture = await loadPicture(media.urls.original, this.renderer);
      if (this.isDisposed || this.#original !== original) texture.dispose();
      else original.texture = texture;
      this.invalidate();
    } catch {
      // Some originals, like HEIC, cannot be shown by every browser. The large rendition stays.
    }
  }

  #dropOriginal() {
    const original = this.#original?.texture;
    this.#original = null;
    if (!original) return;
    for (const picture of this.#pictures.values()) if (picture.texture === original) this.#setTexture(picture, null);
    original.dispose();
  }

  #endFocus() {
    this.#flight.reset();
    this.#dropOriginal();
  }

  /** The place in front of a picture from which it covers exactly the wanted part of the screen. */
  #getFocusView(picture) {
    const { rect, zoom } = this.#flight;
    const { item } = picture;
    const pixelsPerUnit = Math.min(rect.width / picture.width, rect.height / picture.height);
    const distance = this.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / pixelsPerUnit + FRAME_DEPTH + 0.02;
    return {
      position: new Vector3(item.x + item.normal.x * distance, item.y, item.z + item.normal.z * distance),
      quaternion: new Quaternion().setFromAxisAngle(UP, item.rotationY),
      x: rect.left + rect.width / 2 - this.width / 2 + zoom.x,
      y: rect.top + rect.height / 2 - this.height / 2 + zoom.y,
      scale: zoom.scale
    };
  }

  #placeCamera() {
    const { camera, width, height } = this;
    const { position, target } = this.#rig.getView();
    camera.position.copy(position);
    camera.lookAt(target);

    const picture = this.#flight.id === null ? null : this.#pictures.get(this.#flight.id);
    if (!picture) {
      camera.clearViewOffset();
    } else {
      const aspect = picture.width / picture.height;
      if (this.shownAspect === null || Math.abs(aspect / this.shownAspect - 1) > 0.005) {
        this.shownAspect = aspect;
        this.onAspect?.(aspect);
      }
      const t = this.#flight.amount;
      const view = this.#getFocusView(picture);
      camera.position.lerp(view.position, t);
      camera.quaternion.slerp(view.quaternion, t);
      const [x, y, scale] = [view.x * t, view.y * t, mix(1, view.scale, t)];
      // Moves the middle of the view on the screen, and enlarges it there
      camera.setViewOffset(
        width,
        height,
        width / 2 - (width / 2 + x) / scale,
        height / 2 - (height / 2 + y) / scale,
        width / scale,
        height / scale
      );
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  /** Walls with their back to the camera fade away, so the park can be seen from every side. */
  #stepFades(seconds) {
    const { position } = this.camera;
    const openedWall = this.#pictures.get(this.#flight.id)?.item.wall;
    let isMoving = false;
    const fades = {};
    for (const wall of this.#environment.walls) {
      const isInFront = (position.x - wall.x) * wall.normal.x + (position.z - wall.z) * wall.normal.z > 0.1;
      const goal = isInFront || wall.id === openedWall ? 1 : 0;
      if (wall.fade !== goal) {
        const step = this.reduceMotion ? 1 : seconds * FADE_SPEED;
        wall.fade = goal > wall.fade ? Math.min(1, wall.fade + step) : Math.max(0, wall.fade - step);
        isMoving = true;
      }
      wall.material.opacity = wall.fade;
      wall.mesh.visible = wall.fade > 0;
      fades[wall.id] = wall.fade;
    }
    for (const [id, picture] of this.#pictures) {
      const { group, frame, label, item } = picture;
      const fade = fades[item.wall];
      group.visible = fade > 0;
      for (const mesh of group.children) mesh.material.opacity = fade;
      const isOpened = id === this.#flight.id;
      const goal = id === this.#hoveredId && !isOpened ? 1 : 0;
      if (picture.lift !== goal) {
        const next = picture.lift + (goal - picture.lift) * (1 - Math.exp(-14 * seconds));
        picture.lift = Math.abs(next - goal) < 0.01 || this.reduceMotion ? goal : next;
        isMoving = true;
      }
      group.scale.setScalar(1 + picture.lift * 0.05);
      frame.material.color.lerpColors(FRAME_COLOR, FRAME_LIT, picture.lift);
      label.visible = !isOpened || this.#flight.amount < 0.5;
      if (picture.badge) picture.badge.visible = !isOpened || this.#flight.amount < 0.5;
    }
    return isMoving;
  }

  // --- Drawing -------------------------------------------------------------------------------

  /** Asks for a new frame at once. */
  invalidate = () => {
    if (this.isDisposed || this.#isPaused || this.#frameId !== null) return;
    clearTimeout(this.#timer);
    this.#timer = null;
    this.#frameId = requestAnimationFrame(this.#draw);
  };

  #draw = (now) => {
    this.#frameId = null;
    if (!this.#environment || !this.width) return;
    // After a pause the first frame counts as one normal step
    const elapsed = now - this.#lastTime;
    const seconds = elapsed > 200 ? 1 / 60 : elapsed / 1000;
    this.#lastTime = now;

    if (this.#keys && this.#flight.id === null) {
      this.#lastInput = now;
      this.#rig.drive(this.#keys, seconds);
      if (this.reduceMotion) this.#rig.jump();
    }
    const isTurning = this.#rig.step(seconds) || Boolean(this.#keys);
    const wasOpen = this.#flight.id !== null;
    const isFlying = this.#flight.step(now);
    if (wasOpen && this.#flight.id === null) this.#endFocus();
    this.#placeCamera();
    const isFading = this.#stepFades(seconds);
    this.#updatePictures();
    if (!this.reduceMotion) this.#time += seconds;
    this.#environment.update(this.#time, this.camera.position);
    this.#environment.dimSparks(this.#flight.amount);
    this.renderer.render(this.scene, this.camera);

    const isMoving = isTurning || isFlying || isFading;
    if (isMoving) this.#watchSpeed(elapsed);
    if (isMoving || this.video.isPlaying) this.invalidate();
    else if (this.#isAmbient(now)) this.#timer = setTimeout(this.invalidate, AMBIENT_FRAME_MS - 12);
  };

  #isAmbient(now) {
    return !this.reduceMotion && this.#flight.id === null && now - this.#lastInput < AMBIENT_FOR_MS;
  }

  /** Draws fewer pixels on a device that cannot keep up. */
  #watchSpeed(elapsed) {
    this.#slowFrames = elapsed > SLOW_FRAME_MS && elapsed < 200 ? this.#slowFrames + 1 : Math.max(0, this.#slowFrames - 1);
    if (this.#slowFrames < SLOW_FRAMES || this.pixelRatio <= 1) return;
    this.#slowFrames = 0;
    this.pixelRatio = Math.max(1, this.pixelRatio - 0.25);
    this.renderer.setPixelRatio(this.pixelRatio);
  }

  /** The browser gave the graphics memory back. Everything is sent there again. */
  restore() {
    this.renderer.shadowMap.needsUpdate = true;
    this.invalidate();
  }

  /** Stops all work while the tab is hidden. */
  setPaused(isPaused) {
    this.#isPaused = isPaused;
    if (isPaused) {
      cancelAnimationFrame(this.#frameId);
      clearTimeout(this.#timer);
      this.#frameId = null;
      this.video.stop();
    } else {
      this.#lastInput = performance.now();
      this.invalidate();
    }
  }

  dispose() {
    this.isDisposed = true;
    cancelAnimationFrame(this.#frameId);
    clearTimeout(this.#timer);
    this.#endFocus();
    this.video.stop();
    for (const id of this.#pictures.keys()) this.#removePicture(id);
    this.#removeEnvironment();
    this.textures.dispose();
    this.playTexture.dispose();
    this.unavailableTexture.dispose();
    this.plane.dispose();
    this.box.dispose();
    this.renderer.dispose();
    // Browsers allow only a few graphics contexts, so give this one back if the canvas is gone
    setTimeout(() => {
      if (!this.canvas.isConnected) this.renderer.forceContextLoss();
    });
  }
}
