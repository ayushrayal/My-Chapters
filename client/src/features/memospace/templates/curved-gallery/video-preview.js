import { SRGBColorSpace, VideoTexture } from 'three';

const START_DELAY_MS = 350;

/**
 * Plays the one video closest to the visitor, silently. There is a single <video> element, so two
 * can never play at once. If the browser or the network refuses, the poster simply stays.
 */
export class VideoPreview {
  #video = null;
  #timer = null;
  #refused = new Set();

  /** @param {{ onStart: (id: string, texture: VideoTexture) => void, onStop: (id: string) => void }} handlers */
  constructor({ onStart, onStop }) {
    this.onStart = onStart;
    this.onStop = onStop;
    this.activeId = null;
    this.isPlaying = false;
  }

  /** @param {{ id: string, url: string } | null} item */
  show(item) {
    const id = item && !this.#refused.has(item.id) ? item.id : null;
    if (id === this.activeId) return;
    this.stop();
    if (!id) return;
    this.activeId = id;
    // Walking past quickly should not download anything
    this.#timer = setTimeout(() => this.#start(id, item.url), START_DELAY_MS);
  }

  #start(id, url) {
    const video = document.createElement('video');
    this.#video = video;
    Object.assign(video, { crossOrigin: 'anonymous', muted: true, loop: true, playsInline: true, preload: 'auto' });
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    const refuse = () => {
      if (this.#video !== video) return;
      this.#refused.add(id);
      this.stop();
    };
    video.addEventListener('error', refuse);
    video.addEventListener(
      'playing',
      () => {
        if (this.#video !== video) return;
        this.texture = new VideoTexture(video);
        this.texture.colorSpace = SRGBColorSpace;
        this.isPlaying = true;
        this.onStart(id, this.texture);
      },
      { once: true }
    );
    video.src = url;
    // Rejected when the browser does not allow autoplay, for example in low power mode
    video.play().catch(refuse);
  }

  stop() {
    clearTimeout(this.#timer);
    const id = this.activeId;
    const video = this.#video;
    this.activeId = null;
    this.#video = null;
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load(); // ends the download
    }
    if (this.isPlaying) {
      this.isPlaying = false;
      this.onStop(id);
      this.texture.dispose();
      this.texture = null;
    }
  }
}
