/**
 * Loads pictures for the walls: the closest first, a few at a time, and only small renditions.
 * Keeps recently seen ones so walking back is instant, and frees the rest from GPU memory.
 */
export class TextureCache {
  #entries = new Map(); // url -> { status: 'waiting'|'loading'|'ready'|'failed', texture, priority, callbacks }
  #loading = 0;

  /**
   * @param {{ load: (url: string) => Promise<{ dispose: Function }>, maxTextures?: number, concurrency?: number }} options
   */
  constructor({ load, maxTextures = 48, concurrency = 4 }) {
    this.load = load;
    this.maxTextures = maxTextures;
    this.concurrency = concurrency;
    this.isDisposed = false;
  }

  /** The texture if it is loaded. Marks it as recently used. */
  get(url) {
    const entry = this.#entries.get(url);
    if (entry?.status !== 'ready') return null;
    this.#entries.delete(url);
    this.#entries.set(url, entry);
    return entry.texture;
  }

  hasFailed(url) {
    return this.#entries.get(url)?.status === 'failed';
  }

  /**
   * States what is needed now, as [url, priority] with the lowest priority number first.
   * Anything still waiting that is no longer needed is dropped.
   */
  request(wanted) {
    const priorities = new Map(wanted);
    for (const [url, entry] of this.#entries) {
      if (entry.status === 'waiting' && !priorities.has(url)) this.#entries.delete(url);
    }
    for (const [url, priority] of priorities) {
      const entry = this.#entries.get(url);
      if (entry) entry.priority = priority;
      else this.#entries.set(url, { status: 'waiting', texture: null, priority });
    }
    this.#evict(priorities);
    this.#pump();
  }

  #evict(needed) {
    const ready = [...this.#entries].filter(([, entry]) => entry.status === 'ready');
    let excess = ready.length - this.maxTextures;
    for (const [url, entry] of ready) {
      if (excess <= 0) break;
      if (needed.has(url)) continue;
      entry.texture.dispose();
      this.#entries.delete(url);
      excess -= 1;
    }
  }

  #pump() {
    while (this.#loading < this.concurrency && !this.isDisposed) {
      const [next] = [...this.#entries].filter(([, entry]) => entry.status === 'waiting').sort((a, b) => a[1].priority - b[1].priority);
      if (!next) return;
      this.#start(next[0], next[1]);
    }
  }

  async #start(url, entry) {
    entry.status = 'loading';
    this.#loading += 1;
    try {
      const texture = await this.load(url);
      if (this.isDisposed) texture.dispose();
      else Object.assign(entry, { status: 'ready', texture });
    } catch {
      entry.status = 'failed';
      if (!this.isDisposed) this.onFailed?.(url);
    }
    this.#loading -= 1;
    if (this.isDisposed) return;
    this.onChange?.(url);
    this.#pump();
  }

  /** Lets pictures that could not be loaded be tried again. */
  retryFailed() {
    for (const [url, entry] of this.#entries) if (entry.status === 'failed') this.#entries.delete(url);
  }

  get size() {
    return [...this.#entries.values()].filter((entry) => entry.status === 'ready').length;
  }

  dispose() {
    this.isDisposed = true;
    for (const entry of this.#entries.values()) entry.texture?.dispose();
    this.#entries.clear();
  }
}
