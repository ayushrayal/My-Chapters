import { parseApiError } from '../../../utils/error-handler.js';
import { getFileKind, getMediaFileError, shrinkPhoto } from './files.js';

export const UPLOAD_CONCURRENCY = 3; // files being sent
// Including those that are only waiting for ImageKit to save them. That uses no bandwidth, so the
// next files start meanwhile. Browsers allow six connections, and one stays free for the page.
export const MAX_ACTIVE = 5;

/** queued -> uploading (with progress) -> saving (ImageKit) -> done | failed */
const isActive = (item) => item.status === 'uploading' || item.status === 'saving';

/**
 * Uploads files one per request, a few at a time, so that each has its own progress, a failure
 * affects one file only, and a retry never sends a finished file again.
 */
export class UploadQueue {
  #listeners = new Set();
  #controllers = new Map();
  #memoryId = null;
  #nextSortOrder = 0;
  /** Sends photos smaller than they are. Can be changed at any time, for the files after that. */
  isFast = true;

  /** @param {{ upload: Function, onUploaded?: Function }} options */
  constructor({ upload, onUploaded }) {
    this.items = [];
    this.upload = upload;
    this.onUploaded = onUploaded;
  }

  subscribe = (listener) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  getSnapshot = () => this.items;

  #set(items) {
    this.items = items;
    this.#listeners.forEach((listener) => listener());
  }

  #update(id, changes) {
    this.#set(this.items.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  }

  /** Adds files in the order chosen. Files that cannot be uploaded are returned, not queued. */
  add(files, limits) {
    const rejected = [];
    const added = [];
    for (const file of files) {
      const error = getMediaFileError(file, limits);
      if (error) rejected.push({ name: file.name, error });
      else {
        added.push({ id: crypto.randomUUID(), file, kind: getFileKind(file), status: 'queued', progress: 0, error: null, media: null });
      }
    }
    this.#set([...this.items, ...added]);
    this.#pump();
    return rejected;
  }

  /** Starts uploading into a memory. Files added later start by themselves. */
  start(memoryId, nextSortOrder) {
    this.#memoryId = memoryId;
    this.#nextSortOrder = nextSortOrder;
    this.#pump();
  }

  remove(id) {
    this.#controllers.get(id)?.abort();
    this.#set(this.items.filter((item) => item.id !== id));
    this.#pump();
  }

  retryFailed() {
    this.#set(this.items.map((item) => (item.status === 'failed' ? { ...item, status: 'queued', progress: 0, error: null } : item)));
    this.#pump();
  }

  clearDone() {
    this.#set(this.items.filter((item) => item.status !== 'done'));
  }

  /** Cancels everything still running. */
  stop() {
    this.#memoryId = null;
    this.#controllers.forEach((controller) => controller.abort());
  }

  #pump() {
    if (!this.#memoryId) return;
    const uploading = this.items.filter((item) => item.status === 'uploading').length;
    const free = Math.min(UPLOAD_CONCURRENCY - uploading, MAX_ACTIVE - this.items.filter(isActive).length);
    this.items
      .filter((item) => item.status === 'queued')
      .slice(0, Math.max(0, free))
      .forEach((item) => this.#run(item));
  }

  async #run(item) {
    // The place in the memory is fixed on the first try, so a retry goes back where it belongs
    const sortOrder = item.sortOrder ?? this.#nextSortOrder++;
    const controller = new AbortController();
    this.#controllers.set(item.id, controller);
    this.#update(item.id, { status: 'uploading', sortOrder });
    const memoryId = this.#memoryId;
    try {
      const file = this.isFast ? await shrinkPhoto(item.file) : item.file;
      controller.signal.throwIfAborted();
      const media = await this.upload(
        memoryId,
        { file, requestId: item.id, sortOrder },
        {
          signal: controller.signal,
          onProgress: (progress) => {
            const isSent = progress >= 1;
            this.#update(item.id, { progress, status: isSent ? 'saving' : 'uploading' });
            if (isSent) this.#pump();
          }
        }
      );
      this.#update(item.id, { status: 'done', progress: 1, media });
      this.onUploaded?.(media);
    } catch (error) {
      if (!controller.signal.aborted) {
        const { message, isNetworkError } = parseApiError(error);
        this.#update(item.id, {
          status: 'failed',
          progress: 0,
          error: isNetworkError ? 'The connection was lost during the upload' : message
        });
      }
    } finally {
      this.#controllers.delete(item.id);
      this.#pump();
    }
  }
}
