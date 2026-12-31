import { fadeLevel } from './music.js';

const TICK_MS = 50;
const SOFT_STOP_MS = 160; // a pause in the middle of a song is a very short fade, not a click
const SMOOTHING_SECONDS = 0.03;
const GESTURES = ['pointerup', 'touchend', 'keydown']; // what browsers accept as a reason for sound

/**
 * Plays one part of a song again and again, and fades it in and out each time. There is one player
 * for an open memory; the page owns it, and templates know nothing about it.
 *
 * The volume follows from the position in the song at every moment. So it is right after a pause,
 * a slow connection or a change of the part, without anything to be scheduled or reset.
 *
 * iPhones ignore `audio.volume`. The sound therefore goes through a gain node where there is one.
 */
export class MusicPlayer {
  #audio = null;
  #context = null;
  #gain = null;
  #part;
  #url;
  #resumeAt; // the last known position, to go to once the file is loaded
  #isOn = false;
  #isHeld = false;
  #ticking = null;
  #stopping = null;
  #isWaitingForGesture = false;
  #isDisposed = false;
  #listeners = new Set();
  #snapshot;

  /** @param {{ url: string, startTime: number, endTime: number, volume: number, onLinkFailed?: () => void }} options */
  constructor({ url, startTime, endTime, volume, onLinkFailed }) {
    this.#url = url;
    this.#part = { startTime, endTime };
    this.#resumeAt = startTime;
    this.onLinkFailed = onLinkFailed;
    this.#snapshot = { hasStarted: false, isOn: false, hasFailed: false, volume };
  }

  subscribe = (listener) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** `isOn` is what the user wants. The music can be silent all the same, while a photo's audio plays. */
  getSnapshot = () => this.#snapshot;

  /** The position in the song. */
  get time() {
    return this.#audio?.readyState > 0 ? this.#audio.currentTime : this.#resumeAt;
  }

  /** The first start, on entering the memory. Later calls do nothing. Call it from a click, tap or key. */
  start = () => {
    if (!this.#snapshot.hasStarted) this.#turn(true);
  };

  /** Pauses at the current position, or goes on from there. */
  toggle = () => this.#turn(!this.#snapshot.isOn);

  setVolume = (volume) => {
    if (this.#isDisposed) return;
    this.#update({ volume });
    if (this.#ticking) this.#tick();
  };

  /** Pauses for as long as something else is heard. Does not change whether the music is on. */
  setHeld = (isHeld) => {
    if (this.#isDisposed || this.#isHeld === isHeld) return;
    this.#isHeld = isHeld;
    this.#sync();
  };

  /** Another part of the same song. The position is kept if it is in there. */
  setPart({ startTime, endTime }) {
    if (this.#isDisposed) return;
    this.#part = { startTime, endTime };
    if (!this.#isInPart(this.time)) this.#seek(startTime);
  }

  /** Links expire. A new one for the same song is only used once the old one has failed. */
  setUrl(url) {
    if (this.#isDisposed || url === this.#url) return;
    this.#url = url;
    if (this.#snapshot.hasFailed) this.#reload();
  }

  /** Ends the music for good and frees everything. Whatever is called afterwards does nothing. */
  dispose() {
    if (this.#isDisposed) return;
    this.#isDisposed = true;
    this.#listeners.clear();
    this.#isOn = false;
    this.#stop();
  }

  #turn(isOn) {
    if (this.#isDisposed) return;
    this.#isOn = isOn;
    if (isOn && this.#snapshot.hasFailed) this.#reload();
    this.#update({ hasStarted: true, isOn });
    this.#sync();
  }

  #update(changes) {
    this.#snapshot = { ...this.#snapshot, ...changes };
    this.#listeners.forEach((listener) => listener());
  }

  #sync() {
    if (this.#snapshot.hasFailed) return;
    if (this.#isOn && !this.#isHeld) this.#play();
    else this.#stop();
  }

  #load() {
    const audio = new Audio();
    this.#audio = audio;
    audio.preload = 'auto';
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) {
      audio.crossOrigin = 'anonymous'; // without it the gain node would only pass on silence
      this.#context = new AudioContext();
      this.#gain = this.#context.createGain();
      this.#context.createMediaElementSource(audio).connect(this.#gain).connect(this.#context.destination);
    }
    this.#setLevel(0);
    audio.addEventListener('loadedmetadata', () => {
      if (Math.abs(audio.currentTime - this.#resumeAt) > 0.05) audio.currentTime = this.#resumeAt;
    });
    // Comes even where timers are slowed down, in a tab in the background
    audio.addEventListener('timeupdate', () => this.#ticking && this.#tick());
    // The chosen part can end with the song
    audio.addEventListener('ended', () => {
      this.#seek(this.#part.startTime);
      if (this.#ticking) this.#request();
    });
    audio.addEventListener('pause', () => {
      if (!this.#ticking || !audio.paused || audio.ended) return;
      // On the way back to the start: the song had just ended by itself
      if (audio.seeking) this.#request();
      // Paused from outside: a headset button, the lock screen or a phone call
      else this.#turn(false);
    });
    audio.addEventListener('error', this.#handleError);
    audio.src = this.#url;
  }

  #play() {
    clearTimeout(this.#stopping);
    this.#stopping = null;
    if (!this.#audio) this.#load();
    this.#ticking ??= setInterval(() => this.#tick(), TICK_MS);
    this.#request();
  }

  async #request() {
    const audio = this.#audio;
    try {
      const resumed = this.#context?.state === 'running' ? null : this.#context?.resume();
      await audio.play();
      // Without a click before it, resume() neither works nor fails. It just stays pending.
      if (resumed) await Promise.race([resumed, new Promise((resolve) => setTimeout(resolve, 300))]);
      if (this.#context && this.#context.state !== 'running') this.#waitForGesture();
    } catch (error) {
      // A pause right after play also ends up here, and other failures have their own event
      if (error.name === 'NotAllowedError') this.#waitForGesture();
    }
  }

  /** The browser wants a click, tap or key first. The next one, wherever it is, starts the music. */
  #waitForGesture() {
    if (this.#isWaitingForGesture || !this.#ticking) return;
    this.#isWaitingForGesture = true;
    GESTURES.forEach((name) => window.addEventListener(name, this.#handleGesture, true));
  }

  #stopWaiting() {
    this.#isWaitingForGesture = false;
    GESTURES.forEach((name) => window.removeEventListener(name, this.#handleGesture, true));
  }

  #handleGesture = () => {
    this.#stopWaiting();
    if (this.#ticking) this.#request();
  };

  #stop() {
    clearInterval(this.#ticking);
    this.#ticking = null;
    this.#stopWaiting();
    if (this.#audio && !this.#stopping) {
      this.#setLevel(0);
      this.#stopping = setTimeout(() => {
        this.#stopping = null;
        this.#audio.pause();
        if (this.#isDisposed) this.#free();
      }, SOFT_STOP_MS);
    }
  }

  #free() {
    this.#audio.removeEventListener('error', this.#handleError);
    this.#audio.removeAttribute('src');
    this.#audio.load(); // ends the download
    this.#audio = null;
    this.#context?.close();
  }

  #isInPart = (time) => time >= this.#part.startTime - 0.25 && time < this.#part.endTime;

  #tick() {
    const audio = this.#audio;
    if (audio.readyState === 0 || audio.seeking || audio.ended) return;
    const { currentTime } = audio;
    if (this.#isInPart(currentTime)) {
      this.#resumeAt = currentTime;
      this.#setLevel(fadeLevel(currentTime + TICK_MS / 1000, this.#part) * this.#snapshot.volume);
    } else {
      this.#seek(this.#part.startTime);
    }
  }

  /** Only ever silently: the volume at the start of the part is 0. */
  #seek(time) {
    this.#resumeAt = time;
    if (!this.#audio) return;
    this.#setLevel(0);
    if (this.#audio.readyState > 0) this.#audio.currentTime = time;
  }

  #setLevel(level) {
    if (this.#gain) this.#gain.gain.setTargetAtTime(level, this.#context.currentTime, SMOOTHING_SECONDS);
    else this.#audio.volume = level;
  }

  #handleError = () => {
    if (this.#isDisposed) return;
    clearInterval(this.#ticking);
    this.#ticking = null;
    this.#update({ hasFailed: true });
    this.onLinkFailed?.();
  };

  /** Tries again after a failure, at the position where it happened. */
  #reload() {
    this.#update({ hasFailed: false });
    this.#setLevel(0);
    this.#audio.src = this.#url;
    this.#audio.load();
    this.#sync();
  }
}
