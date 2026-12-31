import { act } from '@testing-library/react';
import { vi } from 'vitest';

/** Stand-ins for the browser's audio that play in the time of Vitest's fake timers. */
class FakeAudio extends EventTarget {
  static all = [];
  static rejectPlay = null;

  #time = 0;
  duration = 200;
  readyState = 0;
  seeking = false;
  paused = true;
  ended = false;
  volume = 1;
  src = '';

  constructor() {
    super();
    FakeAudio.all.push(this);
  }
  get currentTime() {
    return this.#time;
  }
  set currentTime(value) {
    if (!Number.isFinite(value)) throw new TypeError('The provided double value is non-finite.');
    this.#time = value;
    this.ended = false;
    this.seeking = true;
    setTimeout(() => (this.seeking = false), 70);
  }
  async play() {
    if (FakeAudio.rejectPlay) throw Object.assign(new Error('blocked'), { name: FakeAudio.rejectPlay });
    this.paused = false;
    this.ended = false;
    if (this.readyState === 0) {
      this.readyState = 4;
      this.dispatchEvent(new Event('loadedmetadata'));
    }
  }
  pause() {
    this.paused = true;
  }
  load() {
    this.readyState = 0;
    this.#time = 0;
    this.paused = true;
  }
  removeAttribute(name) {
    this[name] = '';
  }
  move(seconds) {
    if (this.paused || this.readyState === 0) return;
    this.#time += seconds;
    if (this.#time < this.duration) return;
    this.#time = this.duration;
    this.ended = true;
    this.paused = true;
    // As in a browser these come a little later, when a timer may already have reacted
    setTimeout(() => this.dispatchEvent(new Event('pause')), 60);
    setTimeout(() => this.ended && this.dispatchEvent(new Event('ended')), 60);
  }
}

class FakeAudioContext {
  static all = [];
  state = 'running';
  currentTime = 0;
  level = 0;
  destination = {};
  constructor() {
    FakeAudioContext.all.push(this);
  }
  createGain() {
    return { connect: (next) => next, gain: { setTargetAtTime: (value) => (this.level = value) } };
  }
  createMediaElementSource = () => ({ connect: (next) => next });
  async resume() {
    this.state = 'running';
  }
  async close() {
    this.state = 'closed';
  }
}

export function installFakeAudio() {
  vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 0.001 });
  Object.assign(FakeAudio, { all: [], rejectPlay: null });
  FakeAudioContext.all = [];
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('AudioContext', FakeAudioContext);
  return {
    FakeAudio,
    get audio() {
      return FakeAudio.all.at(-1);
    },
    get context() {
      return FakeAudioContext.all.at(-1);
    },
    /** What can be heard: the volume that was set last. */
    get level() {
      return FakeAudioContext.all.at(-1).level;
    },
    get playing() {
      return FakeAudio.all.filter((audio) => !audio.paused).length;
    },
    /** Lets time pass. Returns the volume after every twentieth of a second. */
    async pass(seconds) {
      const levels = [];
      for (let i = 0; i < Math.round(seconds * 20); i += 1) {
        await act(async () => {
          FakeAudio.all.forEach((audio) => audio.move(0.05));
          await vi.advanceTimersByTimeAsync(50);
        });
        levels.push(FakeAudioContext.all.at(-1)?.level ?? FakeAudio.all.at(-1)?.volume);
      }
      return levels;
    }
  };
}

export function removeFakeAudio() {
  vi.useRealTimers();
  vi.unstubAllGlobals();
}
