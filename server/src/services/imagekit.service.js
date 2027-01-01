import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import ImageKit from '@imagekit/nodejs';
import { env } from '../config/env.js';
import { IMAGEKIT_UPLOAD_CONCURRENCY } from '../constants/memospace.js';
import { AppError } from '../utils/app-error.js';
import { createLimiter } from '../utils/concurrency.js';
import { streamingFetch } from '../utils/streaming-fetch.js';

export const ROOT_FOLDER = '/my-chapters/memospace';
// Beside the folder of the memories, not in it: a memory could have the title "Songs"
const SONGS_FOLDER = '/my-chapters/memospace-songs';
// Daily clips and yearly films of Three Second Video
export const THREE_SECOND_VIDEO_FOLDER = '/my-chapters/three-second-video';
const UPLOAD_TIMEOUT_MS = 15 * 60 * 1000;
const UPLOAD_ATTEMPTS = 2;
const MOVE_CHECKS = 4;
const DAY_SECONDS = 24 * 60 * 60;

const isConfigured = Boolean(env.IMAGEKIT_PRIVATE_KEY);
const client = isConfigured ? new ImageKit({ privateKey: env.IMAGEKIT_PRIVATE_KEY }) : null;
const uploadClient = isConfigured ? new ImageKit({ privateKey: env.IMAGEKIT_PRIVATE_KEY, fetch: streamingFetch }) : null;
const limitUploads = createLimiter(IMAGEKIT_UPLOAD_CONCURRENCY);

/** Turns an SDK error into one that is safe to show. Details go to the server log only. */
function toAppError(error) {
  const status = error?.status;
  console.error(`[ImageKit] ${status || 'connection'} error: ${error?.message}`);
  if (status === 400 || status === 413 || status === 422) {
    return new AppError('ImageKit could not accept this file. It may be damaged or over your ImageKit plan limits.', 422);
  }
  if (status === 401 || status === 403) {
    return new AppError('Media storage refused the request. Check the ImageKit keys and plan usage.', 502);
  }
  return new AppError('Media storage is not available right now. Please try again in a moment.', 503);
}

/**
 * A multipart body that reads the file in small chunks while it is sent. The SDK's own
 * files.upload() holds at least the whole file in memory, which a few parallel videos would
 * turn into an out-of-memory crash on a small Render instance. `range` sends only a part of the
 * file, from its first to its last byte.
 */
function multipartUpload({ filePath, fileName, mimeType, fields, range }) {
  const boundary = `----mychapters${randomUUID()}`;
  const head = Object.entries({ fileName, ...fields })
    .map(([name, value]) => `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`)
    .concat(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: ${mimeType}\r\n\r\n`)
    .join('');
  const tail = `\r\n--${boundary}--\r\n`;
  const size = range ? range.end - range.start + 1 : fs.statSync(filePath).size;

  async function* body() {
    yield Buffer.from(head);
    yield* fs.createReadStream(filePath, range);
    yield Buffer.from(tail);
  }
  return {
    body: body(),
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': String(Buffer.byteLength(head) + size + Buffer.byteLength(tail))
    }
  };
}

const isTemporary = (error) => !error?.status || error.status === 429 || error.status >= 500;

/**
 * Seconds until a delivery URL expires: always the end of the next UTC day. URLs therefore live
 * 24 to 48 hours and stay identical during a day, which lets browsers and the CDN cache them.
 */
function secondsUntilExpiry() {
  const now = Math.floor(Date.now() / 1000);
  return (Math.floor(now / DAY_SECONDS) + 2) * DAY_SECONDS - now;
}

/**
 * The account's delivery address, taken from the URL ImageKit returned for this very file.
 * A setting for it could be wrong, and then uploads would work but nothing would be shown.
 */
function endpointOf({ imageKitUrl, imageKitFilePath }) {
  const url = imageKitUrl.split('?')[0];
  return url.endsWith(imageKitFilePath) ? url.slice(0, -imageKitFilePath.length) : env.IMAGEKIT_URL_ENDPOINT;
}

function signedUrl(file, transformation, suffix = '') {
  if (!client) return null;
  return client.helper.buildSrc({
    urlEndpoint: endpointOf(file),
    src: `${file.imageKitFilePath}${suffix}`,
    transformation: transformation ? [transformation] : [],
    signed: true,
    expiresIn: secondsUntilExpiry()
  });
}

/** The only module that talks to ImageKit. */
export const ImageKitService = {
  isConfigured,

  assertConfigured() {
    if (!isConfigured) throw new AppError('Media storage is not set up yet. Add IMAGEKIT_PRIVATE_KEY on the server.', 503);
  },

  /** Memories from before folders had names use their IDs until they are moved. */
  memoryFolder({ folderName, spaceId, _id }) {
    return folderName ? `${ROOT_FOLDER}/${folderName}` : `${ROOT_FOLDER}/${spaceId}/${_id}`;
  },

  songsFolder(spaceId) {
    return `${SONGS_FOLDER}/${spaceId}`;
  },

  /** Uploads a file from disk as a private file. `fileName` must be unique and plain ASCII. */
  async uploadFile({ filePath, folder, fileName, mimeType, range }) {
    this.assertConfigured();
    // Names are unique already. Overwriting makes a second attempt harmless.
    const fields = { folder, useUniqueFileName: false, overwriteFile: true, isPrivateFile: true };
    return limitUploads(async () => {
      for (let attempt = 1; ; attempt += 1) {
        try {
          return await uploadClient.post('/api/v1/files/upload', {
            ...multipartUpload({ filePath, fileName, mimeType, fields, range }),
            defaultBaseURL: 'https://upload.imagekit.io',
            timeout: UPLOAD_TIMEOUT_MS,
            maxRetries: 0 // the SDK cannot repeat a streamed body
          });
        } catch (error) {
          if (attempt >= UPLOAD_ATTEMPTS || !isTemporary(error)) throw toAppError(error);
        }
      }
    });
  },

  /** Deletes a file. One that is already gone counts as deleted. */
  async deleteFile(fileId) {
    this.assertConfigured();
    try {
      await client.files.delete(fileId);
    } catch (error) {
      if (error?.status !== 404) throw toAppError(error);
    }
  },

  async deleteFolder(folderPath) {
    this.assertConfigured();
    try {
      await client.folders.delete({ folderPath });
    } catch (error) {
      if (error?.status !== 404) throw toAppError(error);
    }
  },

  /**
   * Moves a file to another folder. Returns its new place only after ImageKit has confirmed it,
   * because the old folder is deleted afterwards. Safe to repeat.
   */
  async moveFile({ imageKitFileId, imageKitFilePath }, destinationPath) {
    this.assertConfigured();
    const name = path.posix.basename(imageKitFilePath);
    const expectedPath = `${destinationPath}/${name}`;
    const toStored = (file) => ({
      imageKitFileId: file.fileId,
      imageKitFilePath: file.filePath,
      imageKitUrl: file.url.split('?')[0]
    });
    try {
      await client.folders
        .create({ folderName: path.posix.basename(destinationPath), parentFolderPath: path.posix.dirname(destinationPath) })
        .catch(() => {}); // it usually exists already
      try {
        await client.files.move({ sourceFilePath: imageKitFilePath, destinationPath });
      } catch (error) {
        if (error?.status !== 404) throw error; // 404: an interrupted attempt had already moved it
      }
      // The new place can take a moment to show up
      for (let check = 0; check < MOVE_CHECKS; check += 1) {
        if (check > 0) await setTimeout(1000);
        const current = await client.files.get(imageKitFileId).catch((error) => {
          if (error?.status === 404) return null;
          throw error;
        });
        if (current?.filePath === expectedPath) return toStored(current);
        const found = (await client.assets.list({ path: destinationPath, type: 'file', limit: 1000 })).find(
          (file) => file.filePath === expectedPath
        );
        if (found) return toStored(found);
      }
    } catch (error) {
      throw toAppError(error);
    }
    throw new AppError(`ImageKit did not confirm the move of ${name}`, 502);
  },

  /** Signed delivery URLs. `original` is the untouched upload. */
  imageUrls(file) {
    const sized = (width) => signedUrl(file, { width, crop: 'at_max' });
    return { thumb: sized(480), wall: sized(1024), view: sized(2048), original: signedUrl(file, { original: true }) };
  },

  /**
   * Every new video rendition uses ImageKit's monthly video units, so there are few: one poster,
   * a short silent 480p clip for the gallery, and a 720p copy only for browsers that cannot play
   * the original.
   */
  videoUrls(file) {
    const poster = signedUrl(file, { width: 960, crop: 'at_max' }, '/ik-thumbnail.jpg');
    return {
      thumb: poster,
      wall: poster,
      view: poster,
      preview: signedUrl(file, { height: 480, crop: 'at_max', duration: 10, audioCodec: 'none', format: 'mp4' }),
      original: signedUrl(file, { original: true }),
      fallback: signedUrl(file, { height: 720, crop: 'at_max', format: 'mp4' })
    };
  },

  audioUrl(file) {
    return signedUrl(file, { original: true });
  },

  /** A daily clip: the saved file itself, which needs no video units, and one small picture. */
  clipUrls(file) {
    return { video: signedUrl(file, { original: true }), thumb: signedUrl(file, { width: 320, crop: 'at_max' }, '/ik-thumbnail.jpg') };
  },

  /**
   * Opens a stored file for reading on the server, or its bytes from `start` to `end`.
   * @returns {Promise<{ body: ReadableStream, isPartial: boolean }>}
   */
  async openFile(file, { start, end, isVideo = false, signal } = {}) {
    this.assertConfigured();
    const headers = start === undefined ? {} : { Range: `bytes=${start}-${end}` };
    let response;
    try {
      response = await fetch(signedUrl(file, isVideo ? { original: true } : undefined), { headers, signal });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw toAppError(error);
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw toAppError({ status: response.status, message: `${file.imageKitFilePath} could not be read` });
    }
    return { body: response.body, isPartial: response.status === 206 };
  }
};
