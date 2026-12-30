import { afterEach, describe, expect, it, vi } from 'vitest';
import api from '../../../lib/axios.js';
import { memospaceApi } from '../services/memospace.api.js';
import { getAudioFileError, getFileKind, getMediaFileError, shrinkPhoto } from '../utils/files.js';
import { MAX_ACTIVE, UPLOAD_CONCURRENCY, UploadQueue } from '../utils/upload-queue.js';

const file = (name, size = 1000) => {
  const result = new File(['x'], name);
  Object.defineProperty(result, 'size', { value: size });
  return result;
};
const MB = 1024 * 1024;
const LIMITS = { image: 25 * MB, video: 100 * MB, audio: 25 * MB };
const tick = () => new Promise((resolve) => setTimeout(resolve));

/** An upload that is finished by the test. */
function controlledUpload() {
  const calls = [];
  const upload = vi.fn(
    (memoryId, item, options) =>
      new Promise((resolve, reject) => {
        calls.push({ name: item.file.name, item, options, finish: () => resolve({ id: item.file.name }), fail: reject });
      })
  );
  return { calls, upload };
}

describe('UploadQueue', () => {
  it('uploads 15 photos and 6 videos a few at a time, in the chosen order', async () => {
    let running = 0;
    let mostRunning = 0;
    const sent = [];
    const upload = async (memoryId, { file: { name }, sortOrder }) => {
      running += 1;
      mostRunning = Math.max(mostRunning, running);
      sent.push([name, sortOrder]);
      await tick();
      running -= 1;
      return { id: name };
    };
    const queue = new UploadQueue({ upload });
    const names = Array.from({ length: 21 }, (_, i) => (i < 15 ? `${i}.jpg` : `${i}.mp4`));
    expect(queue.add(names.map((name) => file(name)), LIMITS)).toEqual([]);
    queue.start('memory', 0);
    await vi.waitFor(() => expect(queue.items.every((item) => item.status === 'done')).toBe(true));
    expect(mostRunning).toBe(UPLOAD_CONCURRENCY);
    expect(sent).toEqual(names.map((name, index) => [name, index]));
  });

  it('reports the progress of each file', async () => {
    const { calls, upload } = controlledUpload();
    const queue = new UploadQueue({ upload });
    queue.add([file('a.jpg'), file('b.mp4')], LIMITS);
    queue.start('memory', 0);
    await tick();
    calls[0].options.onProgress(0.4);
    calls[1].options.onProgress(1);
    expect(queue.items.map(({ status, progress }) => [status, progress])).toEqual([['uploading', 0.4], ['saving', 1]]);
    calls[1].finish();
    await tick();
    expect(queue.items[1]).toMatchObject({ status: 'done', media: { id: 'b.mp4' } });
  });

  it('keeps going after a failure and retries only the failed file, in its place', async () => {
    const { calls, upload } = controlledUpload();
    const queue = new UploadQueue({ upload });
    queue.add([file('a.jpg'), file('b.jpg'), file('c.jpg'), file('d.jpg')], LIMITS);
    queue.start('memory', 5);
    await tick();
    calls[1].fail({ response: { status: 503, data: { message: 'Media storage is not available right now' } } });
    await tick();
    expect(calls.map((call) => call.name)).toEqual(['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg']);
    [0, 2, 3].forEach((i) => calls[i].finish());
    await tick();
    expect(queue.items.map((item) => item.status)).toEqual(['done', 'failed', 'done', 'done']);
    expect(queue.items[1].error).toBe('Media storage is not available right now');

    queue.retryFailed();
    await tick();
    expect(calls).toHaveLength(5);
    expect(calls[4].item).toMatchObject({ requestId: calls[1].item.requestId, sortOrder: 6 });
  });

  it('explains a lost connection', async () => {
    const { calls, upload } = controlledUpload();
    const queue = new UploadQueue({ upload });
    queue.add([file('a.jpg')], LIMITS);
    queue.start('memory', 0);
    await tick();
    calls[0].fail(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));
    await tick();
    expect(queue.items[0].error).toMatch(/connection was lost/i);
  });

  it('refuses unsuitable files with a reason and keeps the others', () => {
    const queue = new UploadQueue({ upload: vi.fn() });
    const rejected = queue.add([file('a.jpg'), file('notes.pdf'), file('huge.jpg', 26 * MB), file('long.mp4', 101 * MB)], LIMITS);
    expect(rejected.map((item) => item.name)).toEqual(['notes.pdf', 'huge.jpg', 'long.mp4']);
    expect(queue.items.map((item) => item.file.name)).toEqual(['a.jpg']);
  });

  it('cancels a removed file and everything when it is stopped', async () => {
    const { calls, upload } = controlledUpload();
    const queue = new UploadQueue({ upload });
    queue.add([file('a.jpg'), file('b.jpg')], LIMITS);
    queue.start('memory', 0);
    await tick();
    queue.remove(queue.items[0].id);
    expect(calls[0].options.signal.aborted).toBe(true);
    expect(queue.items).toHaveLength(1);
    queue.stop();
    expect(calls[1].options.signal.aborted).toBe(true);
  });
});

describe('fast uploads', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** A browser in which every photo is `width` x `height` and shrinks to `size` bytes. */
  function stubPhoto(width, height, size) {
    const drawn = [];
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width, height, close: vi.fn() })));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: (_bitmap, _x, _y, w, h) => drawn.push([w, h]) });
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob([new Uint8Array(size)], { type: 'image/jpeg' })));
    return drawn;
  }

  it('sends large photos smaller, in the same shape, as JPEG', async () => {
    const drawn = stubPhoto(4032, 3024, 1000);
    const result = await shrinkPhoto(file('IMG_1.HEIC', 6 * MB));
    expect([result.name, result.type, result.size]).toEqual(['IMG_1.jpg', 'image/jpeg', 1000]);
    const [[width, height]] = drawn;
    expect(width / height).toBeCloseTo(4 / 3, 2);
    expect(width * height).toBeLessThan(7.01e6);
  });

  it('leaves videos, small photos, PNG and GIF alone, and what the browser cannot read', async () => {
    stubPhoto(4032, 3024, 1000);
    for (const same of [file('a.mp4', 9 * MB), file('a.jpg', MB), file('a.png', 9 * MB), file('a.gif', 9 * MB)]) {
      expect(await shrinkPhoto(same)).toBe(same);
    }
    createImageBitmap.mockRejectedValue(new Error('Unsupported'));
    const heic = file('a.heic', 9 * MB);
    expect(await shrinkPhoto(heic)).toBe(heic);
  });

  it('keeps the original when that was asked for', async () => {
    stubPhoto(4032, 3024, 1000);
    const { calls, upload } = controlledUpload();
    const queue = new UploadQueue({ upload });
    queue.isFast = false;
    const photo = file('a.jpg', 6 * MB);
    queue.add([photo], LIMITS);
    queue.start('memory', 0);
    await tick();
    expect(calls[0].item.file).toBe(photo);
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it('sends the next files while ImageKit is still saving, up to a limit', async () => {
    const { calls, upload } = controlledUpload();
    const queue = new UploadQueue({ upload });
    queue.add(Array.from({ length: 9 }, (_, i) => file(`${i}.jpg`)), LIMITS);
    queue.start('memory', 0);
    await tick();
    expect(calls).toHaveLength(UPLOAD_CONCURRENCY);
    calls.slice(0, 3).forEach((call) => call.options.onProgress(1));
    await tick();
    expect(calls).toHaveLength(MAX_ACTIVE);
    calls[0].finish();
    await tick();
    expect(calls).toHaveLength(MAX_ACTIVE + 1);
  });

  it('does not send a photo that was removed while it was made smaller', async () => {
    const { upload } = controlledUpload();
    const queue = new UploadQueue({ upload });
    queue.add([file('a.jpg')], LIMITS);
    queue.start('memory', 0);
    queue.remove(queue.items[0].id);
    await tick();
    expect(upload).not.toHaveBeenCalled();
  });
});

describe('file checks', () => {
  it('recognises files by their extension, because HEIC often has no MIME type', () => {
    expect(['IMG_1.HEIC', 'a.jpeg', 'b.MOV', 'c.mp4', 'd.m4a', 'e.exe', 'none'].map((name) => getFileKind(file(name)))).toEqual([
      'image', 'image', 'video', 'video', 'audio', null, null
    ]);
  });

  it('allows videos up to their own limit and names the limit', () => {
    expect(getMediaFileError(file('a.mp4', 90 * MB), LIMITS)).toBeNull();
    expect(getMediaFileError(file('a.jpg', 90 * MB), LIMITS)).toMatch(/Photos can be up to 25 MB/);
    expect(getMediaFileError(file('a.jpg', 0), LIMITS)).toMatch(/empty/);
  });

  it('accepts MP3, M4A and AAC as audio only', () => {
    expect(['a.mp3', 'a.m4a', 'a.aac'].map((name) => getAudioFileError(file(name), LIMITS))).toEqual([null, null, null]);
    expect(getAudioFileError(file('a.jpg'), LIMITS)).toMatch(/MP3/);
    expect(getMediaFileError(file('a.mp3'), LIMITS)).toMatch(/photos/);
  });
});

it('sends one file per request as a form, without a time limit', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { data: [{ media: { id: 'm1' } }] } });
  const media = await memospaceApi.uploadMedia('memory', { file: file('a.jpg'), requestId: 'request-1', sortOrder: 4 });
  const [url, form, config] = post.mock.calls[0];
  expect(media).toEqual({ id: 'm1' });
  expect(url).toBe('/memospace/memories/memory/media');
  expect([form.get('requestId'), form.get('sortOrder'), form.get('files').name]).toEqual(['request-1', '4', 'a.jpg']);
  expect(config).toMatchObject({ timeout: 0, headers: { 'Content-Type': 'multipart/form-data' } });
  post.mockRestore();
});
