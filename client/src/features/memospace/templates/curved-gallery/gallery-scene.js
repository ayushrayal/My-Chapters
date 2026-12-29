import {
  BackSide,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  FrontSide,
  Group,
  LineBasicMaterial,
  LineSegments,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  RingGeometry,
  Scene,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer
} from 'three';
import {
  createBoardTexture,
  createNoteTexture,
  createPlayTexture,
  createUnavailableTexture,
  NOTE_ASPECT
} from './canvas-textures.js';
import {
  findCurrentIndex,
  fitInside,
  getAngleAt,
  getCurvature,
  getHalfAngle,
  getLookAhead,
  getRoom,
  getStops,
  getViewingAngle,
  getWallPose,
  getWallRadius,
  hangMedia,
  INNER,
  isAroundTheBend,
  OUTER
} from './layout.js';
import { Motion } from './motion.js';
import { TextureCache } from './texture-cache.js';
import { VideoPreview } from './video-preview.js';

const COLORS = { navy: '#252943', wall: '#FFFFFF', innerWall: '#F5F7FB', floor: '#DEE0ED', ceiling: '#F5F7FB', empty: '#DEE0ED' };

const WALL_OFFSET = 0.012;
const SEGMENTS = 16; // of a bent picture
const BOARD_ASPECT = 1.02;
const FRAME = 0.045;
const SHADOW = 0.075;
const FOCUS_MS = 520;
const MAX_PIXEL_RATIO = 2;
const ORIGINAL_FROM_SCALE = 2; // the full-size file is only loaded when it can be seen
const MAX_ORIGINAL_PIXELS = { mouse: 50e6, touch: 16e6 }; // phones have little graphics memory
const UP = new Vector3(0, 1, 0);
const NEIGHBOUR_IN_SIGHT = 0.07; // of the width of the screen
const CLOSED = { amount: 0, shifts: [0, 0] };
const NO_ZOOM = { scale: 1, x: 0, y: 0 };

const mix = (from, to, t) => from + (to - from) * t;
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

async function loadPicture(url, anisotropy) {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.decoding = 'async';
  image.src = url;
  await image.decode(); // decodes off the main thread, so walking stays smooth
  const texture = new Texture(image);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

/** A flat rectangle that can be bent around the wall. `z` is its height above the wall. */
function createSheet(width, height, material, { x = 0, y = 0, z = 0 } = {}) {
  const geometry = new PlaneGeometry(width, height, SEGMENTS, 1).translate(x, y, z);
  const mesh = new Mesh(geometry, material);
  mesh.userData.flat = geometry.attributes.position.clone();
  return mesh;
}

/** Bends everything in a group around the vertical axis. A curvature of 0 is flat. */
function bend(group, curvature) {
  group.traverse(({ geometry, userData: { flat } }) => {
    if (!flat) return;
    const { position } = geometry.attributes;
    for (let i = 0; i < flat.count; i += 1) {
      const x = flat.getX(i);
      const z = flat.getZ(i);
      if (Math.abs(curvature) < 1e-4) {
        position.setXYZ(i, x, flat.getY(i), z);
      } else {
        const radius = 1 / curvature;
        const angle = x * curvature;
        position.setXYZ(i, (radius + z) * Math.sin(angle), flat.getY(i), (radius + z) * Math.cos(angle) - radius);
      }
    }
    position.needsUpdate = true;
    geometry.computeBoundingSphere();
  });
}

/** The 3D corridor. Knows nothing about React; the component tells it what happened. */
export class GalleryScene {
  #frameId = null;
  #lastTime = 0;
  #pictures = new Map(); // media id -> meshes, only for what is around the visitor
  #layout = { items: [], start: 0, end: 0 };
  #currentIndex = -1;
  #view = null; // where the camera is and what part of its picture is shown
  #focus = null; // the opened picture: { id, layout, zoom, onAspect, isClosing }
  #flight = null; // the movement to or from it
  #pose = CLOSED; // how far the picture is opened, and its neighbours on the left and right moved aside
  #original = null;
  #isPaused = false;
  #hoveredId = null;

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ allowVideo: boolean, reduceMotion: boolean, onCurrentChange: (index: number) => void, onLoadFailed: () => void }} options
   */
  constructor(canvas, { allowVideo, reduceMotion, onCurrentChange, onLoadFailed }) {
    this.canvas = canvas;
    this.allowVideo = allowVideo;
    this.reduceMotion = reduceMotion;
    this.onCurrentChange = onCurrentChange;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.scene = new Scene();
    this.scene.background = new Color(COLORS.wall);
    this.camera = new PerspectiveCamera(50, 1, 0.05, 60);
    this.raycaster = new Raycaster();
    this.motion = new Motion();
    this.navy = new MeshBasicMaterial({ color: COLORS.navy });
    this.playTexture = createPlayTexture();
    this.unavailableTexture = createUnavailableTexture();
    const anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.textures = new TextureCache({ load: (url) => loadPicture(url, anisotropy) });
    this.anisotropy = anisotropy;
    this.textures.onChange = () => this.invalidate();
    this.textures.onFailed = onLoadFailed;
    this.video = new VideoPreview({
      onStart: (id, texture) => this.#showVideo(id, texture),
      onStop: () => this.invalidate()
    });
  }

  // --- Setup -------------------------------------------------------------------------------

  setMemory(memory) {
    this.memory = memory;
    if (this.room) this.#hangBoard();
  }

  setMedia(media) {
    this.media = media;
    if (this.room) this.#hang();
  }

  resize(width, height) {
    if (width === 0 || height === 0) return;
    const room = getRoom(width, height);
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.fov = room.fov;
    this.camera.updateProjectionMatrix();

    if (room !== this.room) {
      const index = this.#focus ? this.#layout.items.findIndex(({ media }) => media.id === this.#focus.id) : this.#currentIndex;
      const isFirst = !this.room;
      this.room = room;
      this.#buildRoom();
      this.#clearPictures();
      this.#hang();
      this.#hangBoard();
      const isAtStart = isFirst || (this.#focus ? index < 0 : index < 1);
      this.motion.jumpTo(isAtStart ? this.#layout.start : getViewingAngle(this.#layout.items[index], room));
    }
    this.invalidate();
  }

  #buildRoom() {
    this.#disposeGroup(this.roomGroup);
    const { wallHeight } = this.room;
    const group = new Group();
    const outer = getWallRadius(OUTER, this.room);
    const inner = getWallRadius(INNER, this.room);
    const ring = (radius, height, color, side) =>
      new Mesh(new CylinderGeometry(radius, radius, height, 160, 1, true), new MeshBasicMaterial({ color, side }));

    this.walls = [ring(outer, wallHeight, COLORS.wall, BackSide), ring(inner, wallHeight, COLORS.innerWall, FrontSide)];
    group.add(...this.walls);

    // Navy skirting and cornice draw the curve, like the outlines everywhere else in the app
    for (const [radius, side] of [[outer - 0.004, BackSide], [inner + 0.004, FrontSide]]) {
      for (const y of [-1, 1]) {
        const line = ring(radius, 0.055, COLORS.navy, side);
        line.position.y = (y * wallHeight) / 2;
        group.add(line);
      }
    }

    for (const y of [-1, 1]) {
      const surface = new Mesh(
        // Goes on behind the walls: to see a whole picture the camera may have to step back that far
        new RingGeometry(0.01, outer + 6, 160),
        new MeshBasicMaterial({ color: y < 0 ? COLORS.floor : COLORS.ceiling })
      );
      surface.rotation.x = (y * Math.PI) / 2;
      surface.position.y = (y * wallHeight) / 2;
      group.add(surface);
    }

    // Faint panel joints on the walls show the movement where no picture hangs
    this.joints = {};
    for (const [wall, radius] of [[OUTER, outer - 0.006], [INNER, inner + 0.006]]) {
      const points = [];
      for (let i = 0; i < 36; i += 1) {
        const angle = (i / 36) * Math.PI * 2;
        for (const y of [-1, 1]) points.push(radius * Math.cos(angle), (y * wallHeight) / 2, -radius * Math.sin(angle));
      }
      const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3));
      this.joints[wall] = new LineSegments(geometry, new LineBasicMaterial({ color: COLORS.floor }));
      group.add(this.joints[wall]);
    }

    this.roomGroup = group;
    this.scene.add(group);
  }

  #hang() {
    this.#layout = hangMedia(this.media || [], this.room);
    this.motion.setRange(this.#layout.start, this.#layout.end);
    // Pictures that moved, changed or are gone are made again. The rest stay, so loading another
    // page does not interrupt anything.
    const items = new Map(this.#layout.items.map((item) => [item.media.id, item]));
    for (const [id, picture] of this.#pictures) {
      const item = items.get(id);
      const isSame = item?.media === picture.item.media && item.angle === picture.item.angle;
      if (!isSame && id !== this.#focus?.id) this.#removePicture(id);
    }
    this.invalidate();
  }

  #hangBoard() {
    this.#disposeGroup(this.board);
    if (!this.memory) return;
    const width = this.room.boardWidth;
    const height = width / BOARD_ASPECT;
    const board = this.#createFrame(width, height);
    board.add(createSheet(width, height, new MeshBasicMaterial({ map: createBoardTexture(this.memory, BOARD_ASPECT) }), { z: 0.012 }));
    this.#place(board, OUTER, 0);
    bend(board, getCurvature(OUTER, this.room));
    this.board = board;
    this.scene.add(board);
    this.invalidate();
  }

  /** A navy frame with the app's hard offset shadow. */
  #createFrame(width, height, scale = 1) {
    const group = new Group();
    const size = [width + FRAME * scale * 2, height + FRAME * scale * 2, this.navy];
    group.add(createSheet(...size, { x: SHADOW * scale, y: -SHADOW * scale }), createSheet(...size, { z: 0.006 }));
    return group;
  }

  #place(group, wall, angle, offset = WALL_OFFSET) {
    const pose = getWallPose(wall, angle, this.room, offset);
    group.position.set(pose.x, 0, pose.z);
    group.rotation.set(0, pose.rotationY, 0);
  }

  // --- Pictures ----------------------------------------------------------------------------

  #createPicture(item) {
    const material = new MeshBasicMaterial({ color: COLORS.empty });
    const group = new Group();
    const picture = { item, group, material, texture: null, frame: null, extras: [], lift: 0 };
    this.#setPictureSize(picture, item.width, item.height);
    this.#place(group, item.wall, item.angle);
    this.scene.add(group);
    this.#pictures.set(item.media.id, picture);
    return picture;
  }

  /** (Re)builds the frame. Called again if a photo turns out to have another shape than expected. */
  #setPictureSize(picture, width, height) {
    const { group, item, material } = picture;
    this.#disposeParts(picture);
    const frameScale = item.wall === INNER ? this.room.innerFrameScale : 1;
    const frame = this.#createFrame(width, height, frameScale);
    const image = createSheet(width, height, material, { z: 0.012 });
    image.userData.mediaId = item.media.id;
    frame.add(image);
    group.add(frame);
    Object.assign(picture, { width, height, image, frame, extras: [] });

    if (item.media.mediaType === 'video') {
      const size = Math.min(0.24, width * 0.14);
      const place = { x: -width / 2 + size * 0.9, y: -height / 2 + size * 0.9, z: 0.018 };
      picture.extras.push(createSheet(size, size, new MeshBasicMaterial({ map: this.playTexture }), place));
    }
    if (item.media.note) {
      const labelWidth = Math.max(width, 1.1 * frameScale);
      const labelHeight = labelWidth / NOTE_ASPECT;
      const texture = createNoteTexture(item.media.note);
      const label = createSheet(labelWidth, labelHeight, new MeshBasicMaterial({ map: texture, transparent: true }), {
        x: (labelWidth - width) / 2,
        y: -height / 2 - (FRAME + SHADOW + 0.05) * frameScale - labelHeight / 2,
        z: 0.006
      });
      label.userData.ownTexture = texture;
      picture.extras.push(label);
    }
    picture.extras.forEach((extra) => group.add(extra));
    bend(group, getCurvature(item.wall, this.room));
  }

  #disposeParts(picture) {
    if (picture.frame) {
      picture.frame.children.forEach((sheet) => sheet.geometry.dispose());
      picture.group.remove(picture.frame);
    }
    for (const extra of picture.extras) {
      picture.group.remove(extra);
      extra.geometry.dispose();
      extra.userData.ownTexture?.dispose();
      extra.material.dispose();
    }
  }

  #removePicture(id) {
    const picture = this.#pictures.get(id);
    if (!picture) return;
    if (this.video.activeId === id) this.video.stop();
    this.#disposeParts(picture);
    picture.material.dispose();
    this.scene.remove(picture.group);
    this.#pictures.delete(id);
  }

  #clearPictures() {
    [...this.#pictures.keys()].forEach((id) => this.#removePicture(id));
  }

  #setTexture(picture, texture) {
    if (picture.texture === texture) return;
    const { material } = picture;
    material.color.set(texture ? '#FFFFFF' : COLORS.empty);
    // Videos are decoded to other colours than photos, so the shader has to be built again
    if (Boolean(material.map) !== Boolean(texture) || material.map?.isVideoTexture !== texture?.isVideoTexture) {
      material.needsUpdate = true;
    }
    material.map = texture;
    picture.texture = texture;

    // The stored size can be wrong, for example for a phone photo rotated by its EXIF data
    const { width, height } = texture?.image || {};
    if (!width || texture === this.unavailableTexture) return;
    const aspect = width / height;
    if (Math.abs((aspect * picture.height) / picture.width - 1) > 0.03) {
      const size = fitInside(aspect, picture.item.width, picture.item.height);
      this.#setPictureSize(picture, size.width, size.height);
    }
  }

  /** Creates what came into view, removes what left it, and asks for the textures it needs. */
  #updatePictures() {
    const { position } = this.motion;
    const { visible, sharp } = this.room;
    const margin = this.#focus ? 0.6 : 0; // the camera may come from further away
    const wanted = [];
    const inView = new Set();
    let closestVideo = null;

    for (const item of this.#layout.items) {
      const ahead = item.angle - position;
      if (ahead < visible.behind - margin || ahead > visible.ahead + margin) continue;
      const { id, urls, mediaType } = item.media;
      inView.add(id);
      const picture = this.#pictures.get(id) || this.#createPicture(item);
      const distance = Math.abs(ahead - this.room.sweetSpot[item.wall]);

      const isOpened = id === this.#focus?.id;
      const isSharp = isOpened || (ahead > sharp.behind && ahead < sharp.ahead);
      if (urls.thumb) wanted.push([urls.thumb, distance]);
      if (isSharp && urls.wall) wanted.push([urls.wall, distance + 0.35]); // small ones of all first
      if (isOpened && urls.view) wanted.push([urls.view, -1]);

      if (this.video.activeId !== id || !this.video.isPlaying) {
        const texture =
          (isOpened && (this.#original?.texture || this.textures.get(urls.view))) ||
          (isSharp && this.textures.get(urls.wall)) ||
          this.textures.get(urls.thumb) ||
          this.textures.get(urls.wall);
        const isUnavailable = !texture && (!urls.thumb || this.textures.hasFailed(urls.thumb));
        picture.isUnavailable = isUnavailable;
        this.#setTexture(picture, texture || (isUnavailable ? this.unavailableTexture : null));
      }

      if (mediaType === 'video' && urls.preview && distance < 0.5 && !(closestVideo?.distance < distance)) {
        closestVideo = { id, url: urls.preview, distance };
      }
    }

    for (const id of this.#pictures.keys()) if (!inView.has(id) && id !== this.#focus?.id) this.#removePicture(id);
    if (this.board) this.board.visible = -position > visible.behind - margin && -position < visible.ahead + margin;
    this.textures.request(wanted);
    this.video.show(this.allowVideo && !this.#focus && !document.hidden ? closestVideo : null);
  }

  #showVideo(id, texture) {
    const picture = this.#pictures.get(id);
    if (picture) this.#setTexture(picture, texture);
    this.invalidate();
  }

  // --- Moving ------------------------------------------------------------------------------

  /** Moves by a distance in pixels of scrolling or dragging. */
  scrollBy(pixels, mode) {
    this.motion.moveBy(pixels * this.#radiansPerPixel(mode), mode);
    this.invalidate();
  }

  /** A finger was lifted. On an upright phone the movement ends in front of a picture. */
  release(pixelsPerSecond = 0) {
    const velocity = pixelsPerSecond * this.#radiansPerPixel('drag');
    if (this.room.isSnapping) this.motion.glideTo(this.motion.findStop(getStops(this.#layout, this.room), velocity));
    else if (velocity) this.motion.fling(velocity);
    this.invalidate();
  }

  #radiansPerPixel(mode) {
    // A swipe over the whole screen passes about four pictures on any screen size
    if (mode === 'drag') return (this.room.isSnapping ? 0.55 : 1.15) / Math.min(this.width, this.height, 700);
    return 0.0011;
  }

  goTo(index, { instantly = false } = {}) {
    const item = this.#layout.items[index];
    if (!item) return;
    const position = getViewingAngle(item, this.room);
    if (instantly || this.reduceMotion) this.motion.jumpTo(position);
    else this.motion.glideTo(position);
    this.invalidate();
  }

  /** Where the camera is while walking, in the form that `#applyView` takes. */
  #getWalkingView() {
    const { radius } = this.room;
    const { position } = this.motion;
    const ahead = position + getLookAhead(this.#layout.items, position, this.room);
    const from = [radius * Math.cos(position), -radius * Math.sin(position)];
    const to = [radius * Math.cos(ahead), -radius * Math.sin(ahead)];
    return {
      position: new Vector3(from[0], 0, from[1]),
      quaternion: new Quaternion().setFromAxisAngle(UP, Math.atan2(from[0] - to[0], from[1] - to[1])),
      x: 0,
      y: 0,
      scale: 1
    };
  }

  /** `x` and `y` move the middle of the view on the screen, in pixels; `scale` enlarges it there. */
  #applyView(view) {
    const { camera, width, height } = this;
    this.#view = view;
    camera.position.copy(view.position);
    camera.quaternion.copy(view.quaternion);
    camera.setViewOffset(
      width,
      height,
      width / 2 - (width / 2 + view.x) / view.scale,
      height / 2 - (height / 2 + view.y) / view.scale,
      width / view.scale,
      height / view.scale
    );
    camera.updateMatrixWorld();
  }

  // --- Pointing and opening ------------------------------------------------------------------

  /** The media ID under a point in CSS pixels, or null. Pictures behind a wall are not hit. */
  pick(x, y) {
    if (!this.room) return null;
    const point = new Vector2((x / this.width) * 2 - 1, -(y / this.height) * 2 + 1);
    this.raycaster.setFromCamera(point, this.camera);
    const images = [...this.#pictures.values()].filter(({ group }) => group.visible).map(({ image }) => image);
    const [hit] = this.raycaster.intersectObjects([...images, ...this.walls], false);
    return hit?.object.userData.mediaId ?? null;
  }

  hover(id) {
    if (id === this.#hoveredId) return;
    this.#hoveredId = id;
    this.invalidate();
  }

  /** If a picture failed to load, tapping it tries again. Returns whether that happened. */
  retry(id) {
    if (!this.#pictures.get(id)?.isUnavailable) return false;
    this.textures.retryFailed();
    this.invalidate();
    return true;
  }

  /**
   * Steps up to a picture. It stays on its wall; the camera moves until the picture covers
   * `layout.picture` on the screen, and its neighbours move aside for `layout.panel`.
   * Can be called again with another layout. Resolves when the camera has arrived.
   *
   * @param {(aspect: number) => void} [options.onAspect] - The real shape, if it is not the stored one
   */
  focusPicture(id, layout, { instantly = false, onAspect } = {}) {
    const index = this.#layout.items.findIndex(({ media }) => media.id === id);
    if (index < 0) return Promise.resolve();
    if (this.#focus && this.#focus.id !== id) this.#endFocus();
    this.video.stop();
    this.hover(null);
    this.#focus = { id, layout, onAspect, zoom: this.#focus?.zoom ?? NO_ZOOM, isClosing: false };
    this.motion.jumpTo(getViewingAngle(this.#layout.items[index], this.room)); // where closing leads back to
    return this.#startFlight(instantly);
  }

  /** Steps back into the corridor. */
  releaseFocus() {
    if (!this.#focus) return Promise.resolve();
    this.#focus.isClosing = true;
    return this.#startFlight(false);
  }

  /** Enlarges the opened picture. See `utils/zoom.js`. */
  setZoom(zoom) {
    if (!this.#focus) return;
    this.#focus.zoom = zoom;
    if (zoom.scale >= ORIGINAL_FROM_SCALE) this.#loadOriginal();
    this.invalidate();
  }

  async #loadOriginal() {
    const { id } = this.#focus;
    const media = this.#layout.items.find((item) => item.media.id === id)?.media;
    const limit = MAX_ORIGINAL_PIXELS[window.matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'mouse'];
    if (this.#original || media?.mediaType !== 'image' || media.width * media.height > limit) return;
    const original = { texture: null };
    this.#original = original;
    try {
      const texture = await loadPicture(media.urls.original, this.anisotropy);
      if (this.isDisposed || this.#original !== original) texture.dispose();
      else original.texture = texture;
      this.invalidate();
    } catch {
      // Some originals, like HEIC, cannot be shown by every browser. The large rendition stays.
    }
  }

  #startFlight(instantly) {
    this.#flight?.resolve();
    return new Promise((resolve) => {
      this.#flight = {
        startedAt: null,
        duration: instantly || this.reduceMotion || !this.#view ? 0 : FOCUS_MS,
        from: { view: this.#view, ...this.#pose },
        resolve
      };
      this.invalidate();
    });
  }

  /** The place in front of a picture from which it covers exactly the wanted part of the screen. */
  #getFocusView(item, picture) {
    const { layout, zoom } = this.#focus;
    const rect = layout.picture;
    const pose = getWallPose(item.wall, item.angle, this.room, this.#getOpenedOffset(item, picture) + 0.012);
    const pixelsPerUnit = Math.min(rect.width / picture.width, rect.height / picture.height);
    const distance = this.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / pixelsPerUnit;
    return {
      position: new Vector3(pose.x + Math.sin(pose.rotationY) * distance, 0, pose.z + Math.cos(pose.rotationY) * distance),
      quaternion: new Quaternion().setFromAxisAngle(UP, pose.rotationY),
      x: rect.left + rect.width / 2 - this.width / 2 + zoom.x,
      y: rect.top + rect.height / 2 - this.height / 2 + zoom.y,
      scale: zoom.scale,
      distance,
      pixelsPerUnit
    };
  }

  /** An opened picture is flat, so on the outer wall its middle has to come forward a little. */
  #getOpenedOffset(item, picture) {
    const bulge = item.wall === OUTER ? (picture.width + (FRAME + SHADOW) * 2) ** 2 / (8 * getWallRadius(OUTER, this.room)) : 0;
    return WALL_OFFSET + bulge + 0.02;
  }

  /** The way along the wall that goes to the right on the screen when facing it. */
  static #rightOf = (wall) => (wall === OUTER ? -1 : 1);

  /**
   * How far the pictures on both sides of the opened one move along their wall: the right ones out
   * of the way of the panel, and all of them no further than where they can still be seen.
   */
  #getSideShifts(item, view) {
    const { picture: rect, panel } = this.#focus.layout;
    if (panel ? panel.side === 'bottom' : this.height > this.width) return [0, 0]; // there is no room beside it
    const radius = getWallRadius(item.wall, this.room);
    const right = GalleryScene.#rightOf(item.wall);
    const others = this.#layout.items.filter((other) => other.wall === item.wall);
    if (item.wall === OUTER) others.push({ angle: 0, width: this.room.boardWidth });
    const middle = rect.left + rect.width / 2;
    const toAngle = (pixels) => getAngleAt(pixels / view.pixelsPerUnit, view.distance, item.wall, this.room);
    const peek = this.width * NEIGHBOUR_IN_SIGHT;

    return [-right, right].map((side, index) => {
      const nearest = others
        .map((other) => (other.angle - item.angle) * side - getHalfAngle(other.width + FRAME * 2, radius))
        .filter((edge) => edge > 0)
        .reduce((least, edge) => Math.min(least, edge), Infinity);
      if (nearest === Infinity) return 0;
      const first = toAngle((index === 1 && panel ? panel.left + panel.width - middle : rect.width / 2) + 40);
      const last = Math.max(first, toAngle((index === 1 ? this.width - middle : middle) - peek));
      return Math.min(last, Math.max(first, nearest)) - nearest;
    });
  }

  /** Moves the camera, to or in front of an opened picture or along the corridor. */
  #stepCamera(now) {
    const walking = this.#getWalkingView();
    const focus = this.#focus;
    const item = focus && this.#layout.items.find(({ media }) => media.id === focus.id);
    const picture = item && this.#pictures.get(focus.id);
    if (!picture) {
      if (focus) this.#endFocus(); // it was deleted
      this.#applyView(walking);
      return false;
    }

    const aspect = picture.width / picture.height;
    if (Math.abs(aspect / (focus.aspect ?? 0) - 1) > 0.005) {
      focus.aspect = aspect;
      focus.onAspect?.(aspect);
    }

    const opened = this.#getFocusView(item, picture);
    const goal = focus.isClosing
      ? { view: walking, ...CLOSED }
      : { view: opened, amount: 1, shifts: this.#getSideShifts(item, opened) };
    const flight = this.#flight;
    if (!flight) {
      this.#pose = goal;
      this.#applyView(goal.view);
    } else {
      flight.startedAt ??= now;
      const progress = flight.duration ? Math.min(1, (now - flight.startedAt) / flight.duration) : 1;
      const t = ease(progress);
      const { from } = flight;
      this.#pose = { amount: mix(from.amount, goal.amount, t), shifts: goal.shifts.map((shift, i) => mix(from.shifts[i], shift, t)) };
      if (progress === 1) this.#applyView(goal.view);
      else {
        this.#applyView({
          position: from.view.position.clone().lerp(goal.view.position, t),
          quaternion: from.view.quaternion.clone().slerp(goal.view.quaternion, t),
          x: mix(from.view.x, goal.view.x, t),
          y: mix(from.view.y, goal.view.y, t),
          scale: mix(from.view.scale, goal.view.scale, t)
        });
      }
      if (progress === 1) {
        this.#flight = null;
        if (focus.isClosing) this.#endFocus();
        flight.resolve();
      }
    }
    return Boolean(this.#flight);
  }

  /** Puts the pictures where they belong while one of them is open. */
  #arrange() {
    const { x, z } = this.camera.position;
    // The angle of the camera on the ring, counted on from the first turn like all others
    const turn = Math.PI * 2;
    const angle = Math.atan2(-z, x);
    const viewer = { radius: Math.hypot(x, z), angle: angle + Math.round((this.motion.position - angle) / turn) * turn };
    for (const joints of Object.values(this.joints)) joints.visible = true;
    if (viewer.radius < getWallRadius(INNER, this.room)) this.joints[INNER].visible = false;
    if (viewer.radius > getWallRadius(OUTER, this.room)) this.joints[OUTER].visible = false;

    const { amount, shifts } = this.#pose;
    const opened = this.#focus && this.#pictures.get(this.#focus.id)?.item;
    const getAngle = (wall, itemAngle) => {
      if (!opened || wall !== opened.wall) return itemAngle;
      const right = GalleryScene.#rightOf(wall);
      return (itemAngle - opened.angle) * right > 0 ? itemAngle + shifts[1] * right : itemAngle - shifts[0] * right;
    };
    for (const picture of this.#pictures.values()) {
      const { item, group } = picture;
      if (item === opened) {
        group.visible = true;
        this.#place(group, item.wall, item.angle, mix(WALL_OFFSET, this.#getOpenedOffset(item, picture), amount));
        bend(group, getCurvature(item.wall, this.room) * (1 - amount));
        group.scale.setScalar(1);
        picture.lift = 0;
        picture.extras.forEach((extra) => (extra.visible = amount < 0.05));
      } else {
        const moved = getAngle(item.wall, item.angle);
        if (opened) this.#place(group, item.wall, moved);
        group.visible = isAroundTheBend({ ...item, angle: moved }, viewer, this.room);
      }
    }
    if (opened && this.board) this.#place(this.board, OUTER, getAngle(OUTER, 0));
  }

  #endFocus() {
    const picture = this.#pictures.get(this.#focus.id);
    this.#pose = CLOSED;
    this.#arrange();
    if (picture && this.#original?.texture) {
      const { view, wall, thumb } = picture.item.media.urls;
      this.#setTexture(picture, this.textures.get(view) || this.textures.get(wall) || this.textures.get(thumb));
    }
    this.#original?.texture?.dispose();
    this.#original = null;
    this.#focus = null;
    this.#hang(); // the media may have been edited while it was open
    this.#updatePictures();
  }

  #stepHover(seconds) {
    let isMoving = false;
    for (const [id, picture] of this.#pictures) {
      if (id === this.#focus?.id) continue;
      const target = id === this.#hoveredId ? 1 : 0;
      if (picture.lift === target) continue;
      const next = picture.lift + (target - picture.lift) * (1 - Math.exp(-14 * seconds));
      picture.lift = Math.abs(next - target) < 0.01 || this.reduceMotion ? target : next;
      picture.group.scale.setScalar(1 + picture.lift * 0.035);
      isMoving = true;
    }
    return isMoving;
  }

  // --- Drawing -------------------------------------------------------------------------------

  /** Asks for a new frame. Nothing is drawn while nothing changes, which saves battery. */
  invalidate = () => {
    if (this.isDisposed || this.#isPaused || this.#frameId !== null) return;
    this.#frameId = requestAnimationFrame(this.#draw);
  };

  #draw = (now) => {
    this.#frameId = null;
    if (!this.room) return;
    // After a pause the first frame counts as one normal step
    const seconds = now - this.#lastTime > 200 ? 1 / 60 : (now - this.#lastTime) / 1000;
    this.#lastTime = now;

    const isWalking = this.motion.step(seconds);
    this.#updatePictures();
    const isFlying = this.#stepCamera(now);
    this.#arrange();
    const isHovering = this.#stepHover(seconds);
    this.renderer.render(this.scene, this.camera);

    let index = findCurrentIndex(this.#layout.items, this.motion.target, this.room);
    // In front of the title board no picture is current yet
    if (this.room.isSnapping && index === 0 && this.motion.target < this.#layout.start + this.room.minStep / 2) index = -1;
    if (index !== this.#currentIndex) {
      this.#currentIndex = index;
      this.onCurrentChange(index);
    }
    if (isWalking || isFlying || isHovering || this.video.isPlaying) this.invalidate();
  };

  /** Stops all work while the tab is hidden. */
  setPaused(isPaused) {
    this.#isPaused = isPaused;
    if (isPaused) {
      cancelAnimationFrame(this.#frameId);
      this.#frameId = null;
      this.video.stop();
    } else {
      this.invalidate();
    }
  }

  #disposeGroup(group) {
    if (!group) return;
    this.scene.remove(group);
    group.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
      if (object.material && object.material !== this.navy) {
        object.material.map?.dispose();
        object.material.dispose();
      }
    });
  }

  dispose() {
    this.isDisposed = true;
    cancelAnimationFrame(this.#frameId);
    this.#flight?.resolve();
    this.#original?.texture?.dispose();
    this.video.stop();
    this.#clearPictures();
    this.#disposeGroup(this.board);
    this.#disposeGroup(this.roomGroup);
    this.textures.dispose();
    this.playTexture.dispose();
    this.unavailableTexture.dispose();
    this.navy.dispose();
    this.renderer.dispose();
    // Browsers allow only a few graphics contexts, so give this one back if the canvas is gone
    setTimeout(() => {
      if (!this.canvas.isConnected) this.renderer.forceContextLoss();
    });
  }
}
