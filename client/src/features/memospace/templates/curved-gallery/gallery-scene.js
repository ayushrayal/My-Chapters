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
import { findCurrentIndex, fitInside, getCurvature, getLookAhead, getRoom, getViewingAngle, getWallPose, getWallRadius, hangMedia, INNER, isAroundTheBend, OUTER } from './layout.js';
import { Motion } from './motion.js';
import { TextureCache } from './texture-cache.js';
import { VideoPreview } from './video-preview.js';

const COLORS = { navy: '#252943', wall: '#FFFFFF', innerWall: '#F5F7FB', floor: '#DEE0ED', ceiling: '#F5F7FB', empty: '#DEE0ED' };

// Range ahead of the visitor, in radians, that can be on screen. Outside it nothing exists.
const VISIBLE = { behind: -0.45, ahead: 2.05 };
const SHARP = { behind: -0.3, ahead: 1.25 }; // larger rendition
const WALL_OFFSET = 0.012;
const SEGMENTS = 16; // of a bent picture
const BOARD_ASPECT = 1.02;
const FRAME = 0.045;
const SHADOW = 0.075;
const FOCUS_MS = 460;
const MAX_PIXEL_RATIO = 2;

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
  #focus = null;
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
      const index = this.#currentIndex;
      const isFirst = !this.room;
      this.room = room;
      this.#buildRoom();
      this.#clearPictures();
      this.#hang();
      this.#hangBoard();
      this.motion.jumpTo(isFirst || index < 1 ? this.#layout.start : getViewingAngle(this.#layout.items[index], room));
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
        new RingGeometry(inner, outer, 160),
        new MeshBasicMaterial({ color: y < 0 ? COLORS.floor : COLORS.ceiling })
      );
      surface.rotation.x = (y * Math.PI) / 2;
      surface.position.y = (y * wallHeight) / 2;
      group.add(surface);
    }

    // Faint panel joints on the walls show the movement where no picture hangs
    const points = [];
    for (const radius of [outer - 0.006, inner + 0.006]) {
      for (let i = 0; i < 36; i += 1) {
        const angle = (i / 36) * Math.PI * 2;
        for (const y of [-1, 1]) points.push(radius * Math.cos(angle), (y * wallHeight) / 2, -radius * Math.sin(angle));
      }
    }
    const joints = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3));
    group.add(new LineSegments(joints, new LineBasicMaterial({ color: COLORS.floor })));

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
  #createFrame(width, height) {
    const group = new Group();
    const size = [width + FRAME * 2, height + FRAME * 2, this.navy];
    group.add(createSheet(...size, { x: SHADOW, y: -SHADOW }), createSheet(...size, { z: 0.006 }));
    return group;
  }

  #place(group, wall, angle) {
    const pose = getWallPose(wall, angle, this.room, WALL_OFFSET);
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
    const frame = this.#createFrame(width, height);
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
      const labelWidth = Math.max(width, 1.1);
      const labelHeight = labelWidth / NOTE_ASPECT;
      const texture = createNoteTexture(item.media.note);
      const label = createSheet(labelWidth, labelHeight, new MeshBasicMaterial({ map: texture, transparent: true }), {
        x: (labelWidth - width) / 2,
        y: -height / 2 - FRAME - SHADOW - labelHeight / 2 - 0.05,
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
    if (!width || texture === this.unavailableTexture || this.#focus) return;
    const aspect = width / height;
    if (Math.abs((aspect * picture.height) / picture.width - 1) > 0.03) {
      const size = fitInside(aspect, picture.item.width, picture.item.height);
      this.#setPictureSize(picture, size.width, size.height);
    }
  }

  /** Creates what came into view, removes what left it, and asks for the textures it needs. */
  #updatePictures() {
    const { position } = this.motion;
    const wanted = [];
    const inView = new Set();
    let closestVideo = null;

    for (const item of this.#layout.items) {
      const ahead = item.angle - position;
      if (ahead < VISIBLE.behind || ahead > VISIBLE.ahead) continue;
      const { id, urls, mediaType } = item.media;
      inView.add(id);
      const picture = this.#pictures.get(id) || this.#createPicture(item);
      picture.group.visible = id === this.#focus?.id || isAroundTheBend(item, position, this.room);
      const distance = Math.abs(ahead - this.room.sweetSpot[item.wall]);

      const isSharp = ahead > SHARP.behind && ahead < SHARP.ahead;
      if (urls.thumb) wanted.push([urls.thumb, distance]);
      if (isSharp && urls.wall) wanted.push([urls.wall, distance + 0.35]); // small ones of all first

      if (this.video.activeId !== id || !this.video.isPlaying) {
        const texture = (isSharp && this.textures.get(urls.wall)) || this.textures.get(urls.thumb) || this.textures.get(urls.wall);
        const isUnavailable = !texture && (!urls.thumb || this.textures.hasFailed(urls.thumb));
        picture.isUnavailable = isUnavailable;
        this.#setTexture(picture, texture || (isUnavailable ? this.unavailableTexture : null));
      }

      if (mediaType === 'video' && urls.preview && distance < 0.5 && !(closestVideo?.distance < distance)) {
        closestVideo = { id, url: urls.preview, distance };
      }
    }

    for (const id of this.#pictures.keys()) if (!inView.has(id) && id !== this.#focus?.id) this.#removePicture(id);
    if (this.board) this.board.visible = -position > VISIBLE.behind && -position < VISIBLE.ahead;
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

  fling(pixelsPerSecond) {
    this.motion.fling(pixelsPerSecond * this.#radiansPerPixel('drag'));
    this.invalidate();
  }

  #radiansPerPixel(mode) {
    // A swipe over the whole screen passes about four pictures on any screen size
    if (mode === 'drag') return 1.15 / Math.min(this.width, this.height, 700);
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

  #updateCamera() {
    const { radius } = this.room;
    const { position } = this.motion;
    const ahead = position + getLookAhead(this.#layout.items, position, this.room);
    this.camera.position.set(radius * Math.cos(position), 0, -radius * Math.sin(position));
    this.camera.lookAt(radius * Math.cos(ahead), 0, -radius * Math.sin(ahead));
    this.camera.updateMatrixWorld();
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

  /** Flies a picture off the wall to a place on the screen. Resolves when it is there. */
  openPicture(id, rect) {
    const picture = this.#pictures.get(id);
    if (!picture || this.#focus) return Promise.resolve();
    this.video.stop();
    this.motion.jumpTo(this.motion.position);
    this.#raise(picture, true);
    return this.#fly(picture, this.#getScreenPose(picture, rect), 'opening');
  }

  /** Hangs the opened picture back. `id` can be another one if the visitor browsed on. */
  async closePicture(id, rect) {
    const opened = this.#focus && this.#pictures.get(this.#focus.id);
    if (!opened) return;
    if (this.#focus.id === id) {
      const { x, z, rotationY } = getWallPose(opened.item.wall, opened.item.angle, this.room, WALL_OFFSET);
      if (rect) this.#applyPose(opened.group, this.#getScreenPose(opened, rect));
      const target = { position: new Vector3(x, 0, z), quaternion: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rotationY) };
      await this.#fly(opened, target, 'closing');
      if (this.isDisposed) return;
    }
    this.#raise(opened, false);
    this.#place(opened.group, opened.item.wall, opened.item.angle);
    this.#focus = null;
    this.#hang(); // the media may have been edited while it was open
  }

  /** Draws an opened picture over everything, so no wall cuts through it on the way. */
  #raise(picture, isRaised) {
    picture.extras.forEach((extra) => (extra.visible = !isRaised));
    const [shadow, frame] = picture.frame.children;
    shadow.visible = !isRaised;
    if (!isRaised) frame.material.dispose();
    frame.material = isRaised ? this.navy.clone() : this.navy;
    const meshes = isRaised ? [frame, picture.image] : [picture.image];
    meshes.forEach((mesh, index) => {
      mesh.renderOrder = isRaised ? 10 + index : 0;
      mesh.material.depthTest = !isRaised;
      mesh.material.transparent = isRaised; // transparent things are drawn last
      mesh.material.needsUpdate = true;
    });
  }

  /** The place in front of the camera where a picture covers exactly `rect` on the screen. */
  #getScreenPose(picture, rect) {
    const viewHeight = 2 * Math.tan((this.camera.fov * Math.PI) / 360); // at distance 1
    const distance = (picture.height * this.height) / (rect.height * viewHeight);
    const pixel = (viewHeight * distance) / this.height;
    const position = new Vector3(
      (rect.left + rect.width / 2 - this.width / 2) * pixel,
      -(rect.top + rect.height / 2 - this.height / 2) * pixel,
      -distance - 0.012
    ).applyMatrix4(this.camera.matrixWorld);
    return { position, quaternion: this.camera.quaternion.clone() };
  }

  #applyPose(group, pose) {
    group.position.copy(pose.position);
    group.quaternion.copy(pose.quaternion);
  }

  #fly(picture, target, phase) {
    const { group } = picture;
    return new Promise((resolve) => {
      this.#focus = {
        id: picture.item.media.id,
        startedAt: performance.now(),
        duration: this.reduceMotion ? 0 : FOCUS_MS,
        from: { position: group.position.clone(), quaternion: group.quaternion.clone() },
        to: target,
        curvature: getCurvature(picture.item.wall, this.room),
        phase,
        group,
        resolve
      };
      this.invalidate();
    });
  }

  #stepFocus(now) {
    const focus = this.#focus;
    if (!focus?.resolve) return false;
    const progress = focus.duration ? Math.min(1, (now - focus.startedAt) / focus.duration) : 1;
    const t = ease(progress);
    focus.group.position.lerpVectors(focus.from.position, focus.to.position, t);
    focus.group.quaternion.slerpQuaternions(focus.from.quaternion, focus.to.quaternion, t);
    bend(focus.group, focus.curvature * (focus.phase === 'opening' ? 1 - t : t));
    if (progress === 1) {
      const { resolve } = focus;
      focus.resolve = null;
      resolve();
    }
    return true;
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
    this.#updateCamera();
    this.#updatePictures();
    const isFlying = this.#stepFocus(now);
    const isHovering = this.#stepHover(seconds);
    this.renderer.render(this.scene, this.camera);

    const index = findCurrentIndex(this.#layout.items, this.motion.target, this.room);
    if (index !== this.#currentIndex) {
      this.#currentIndex = index;
      this.onCurrentChange(index);
    }
    if (isWalking || isFlying || isHovering || this.video.isPlaying) this.invalidate();
  };

  /** Stops all work while the viewer covers the gallery or the tab is hidden. */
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
    this.#focus?.resolve?.();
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
