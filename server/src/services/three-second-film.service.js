import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as wait } from 'node:timers/promises';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { FILM_DOWNLOAD_CONCURRENCY, FILM_LEASE_MS, FILM_STATUS, MAX_FILM_ATTEMPTS } from '../constants/three-second-video.js';
import { ThreeSecondClip } from '../models/three-second-clip.model.js';
import { ThreeSecondYear } from '../models/three-second-year.model.js';
import { AppError } from '../utils/app-error.js';
import { createLimiter } from '../utils/concurrency.js';
import { datesOfYear, yearOf } from '../utils/habit-tracking.js';
import { ClipProcessingService } from './clip-processing.service.js';
import { ImageKitService, THREE_SECOND_VIDEO_FOLDER } from './imagekit.service.js';
import { MediaCleanupService } from './media-cleanup.service.js';
import { ThreeSecondVideoService, withWorkFolder } from './three-second-video.service.js';

const PART_BYTES = Math.floor(env.THREE_SECOND_VIDEO_FILM_PART_MB * 1024 * 1024);
const DOWNLOAD_ATTEMPTS = 3;
// Share of the progress bar for collecting the clips. Storing the film takes the rest.
const COLLECTING = 60;
const MAX_LENGTH_DIFFERENCE_SECONDS = 1;
const FAILED = 'The film could not be made. Your videos are safe, so please try again.';
const INTERRUPTED = 'The server was restarted too often while the film was being made. Please try again.';

const isLeaseOver = () => ({ $or: [{ 'film.leaseUntil': null }, { 'film.leaseUntil': { $lt: new Date() } }] });
const partTasks = (record) => record.film.parts.map((part) => MediaCleanupService.file(record.spaceId, part.imageKitFileId));

/** Another server took over, or the film is no longer wanted. Nothing to report to the user. */
class ClaimLostError extends Error {}

let running = null;

/** Joins the clips of a finished year into its film, in the background. */
export class ThreeSecondFilmService {
  /** Starts the film of a year that is over and complete. One that exists or is being made stays. */
  static async request(scope, year, today) {
    ImageKitService.assertConfigured();
    if (year >= yearOf(today)) throw AppError.forbidden(`The film of ${year} can be made from January 1, ${year + 1}`);

    await mongoose.connection.transaction(async (session) => {
      const record = await ThreeSecondYear.findOneAndUpdate({ ...scope, year }, { $inc: { revision: 1 } }, { session, returnDocument: 'after' }).lean();
      if (!record) throw AppError.notFound(`There are no videos from ${year}`);
      if ([FILM_STATUS.READY, FILM_STATUS.GENERATING].includes(record.film?.status)) return;
      const missing = await ThreeSecondVideoService.findMissingDates(scope, year);
      if (missing.length > 0) {
        throw new AppError(
          missing.length === 1 ? 'One day still needs a video' : `${missing.length} days still need a video`,
          409,
          missing.map((date) => ({ field: date, message: 'No video yet' }))
        );
      }
      if (record.film) await MediaCleanupService.enqueue(partTasks(record), session);
      await ThreeSecondYear.updateOne({ _id: record._id }, { $set: { film: { status: FILM_STATUS.GENERATING, requestedAt: new Date() } } }, { session });
    });
    void this.runPending();
  }

  /** At server start. Looks again once the claim of a server that was just stopped has run out. */
  static resume() {
    if (!ImageKitService.isConfigured) return;
    void this.runPending();
    setTimeout(() => void this.runPending(), FILM_LEASE_MS + 5000).unref();
  }

  /** Makes every film that waits, one after the other. Never throws. */
  static runPending() {
    running ??= this.#runPending()
      .catch((error) => console.error('[ThreeSecondVideo] Film work stopped:', error.message))
      .finally(() => (running = null));
    return running;
  }

  static async #runPending() {
    const workerId = randomUUID();
    for (;;) {
      const record = await ThreeSecondYear.findOneAndUpdate(
        { 'film.status': FILM_STATUS.GENERATING, ...isLeaseOver() },
        { $set: { 'film.workerId': workerId, 'film.leaseUntil': new Date(Date.now() + FILM_LEASE_MS), 'film.progress': 0 }, $inc: { 'film.attempts': 1 } },
        { sort: { 'film.requestedAt': 1 }, returnDocument: 'after' }
      ).lean();
      if (!record) return;
      await this.#make(record, workerId);
    }
  }

  static async #make(record, workerId) {
    const mine = { _id: record._id, 'film.status': FILM_STATUS.GENERATING, 'film.workerId': workerId };
    const update = async (change) => {
      const { matchedCount } = await ThreeSecondYear.updateOne(mine, change);
      if (matchedCount === 0) throw new ClaimLostError();
    };
    const heartbeat = setInterval(() => {
      ThreeSecondYear.updateOne(mine, { $set: { 'film.leaseUntil': new Date(Date.now() + FILM_LEASE_MS) } }).catch(() => {});
    }, FILM_LEASE_MS / 4);

    try {
      await this.#dropParts(mine); // from an attempt that was interrupted
      if (record.film.attempts > MAX_FILM_ATTEMPTS) throw new AppError(INTERRUPTED, 500);
      await withWorkFolder((folder) => this.#produce({ record, folder, update }));
    } catch (error) {
      if (error instanceof ClaimLostError) return;
      console.error(`[ThreeSecondVideo] The film of ${record.year} failed:`, error.message);
      await this.#dropParts(mine);
      await ThreeSecondYear.updateOne(mine, {
        $set: { 'film.status': FILM_STATUS.FAILED, 'film.error': error.isOperational ? error.message : FAILED, 'film.leaseUntil': null }
      });
    } finally {
      clearInterval(heartbeat);
      void MediaCleanupService.run();
    }
  }

  static async #produce({ record, folder, update }) {
    const { spaceId, userId, year } = record;
    // Calendar order, whenever a clip was uploaded
    const clips = await ThreeSecondClip.find({ spaceId, userId, date: { $gte: `${year}-01-01`, $lte: `${year}-12-31` } })
      .sort({ date: 1 })
      .lean();
    const dates = datesOfYear(year);
    if (clips.length !== dates.length || clips.some((clip, index) => clip.date !== dates[index])) {
      throw new AppError('Some days have no video yet', 409);
    }

    let collected = 0;
    const limit = createLimiter(FILM_DOWNLOAD_CONCURRENCY);
    let failure = null;
    const clipPaths = await Promise.all(
      clips.map((clip) =>
        limit(async () => {
          if (failure) return null; // no need for the others
          try {
            const clipPath = path.join(folder, `${clip.date}.mp4`);
            await this.#download(clip, clipPath);
            collected += 1;
            if (collected % 10 === 0) await update({ $set: { 'film.progress': Math.round((collected / clips.length) * COLLECTING) } });
            return clipPath;
          } catch (error) {
            failure ??= error;
            return null;
          }
        })
      )
    );
    if (failure) throw failure;

    const film = await ClipProcessingService.joinClips({ clipPaths, folder });
    const expected = clips.reduce((total, clip) => total + clip.duration, 0);
    if (film.duration === null || Math.abs(film.duration - expected) > MAX_LENGTH_DIFFERENCE_SECONDS) {
      throw new Error(`The film is ${film.duration} s long instead of ${expected} s`);
    }

    const name = `${year}-film-${new mongoose.Types.ObjectId()}`;
    const partCount = Math.ceil(film.size / PART_BYTES);
    for (let index = 0; index < partCount; index += 1) {
      const range = { start: index * PART_BYTES, end: Math.min(film.size, (index + 1) * PART_BYTES) - 1 };
      const uploaded = await ImageKitService.uploadFile({
        filePath: film.path,
        folder: THREE_SECOND_VIDEO_FOLDER,
        fileName: `${name}-${String(index + 1).padStart(3, '0')}.bin`,
        mimeType: 'application/octet-stream',
        range
      });
      const part = {
        imageKitFileId: uploaded.fileId,
        imageKitFilePath: uploaded.filePath,
        imageKitUrl: uploaded.url.split('?')[0],
        size: range.end - range.start + 1
      };
      await update({
        $push: { 'film.parts': part },
        $set: { 'film.progress': COLLECTING + Math.floor(((index + 1) / partCount) * (99 - COLLECTING)) }
      }).catch(async (error) => {
        await MediaCleanupService.enqueue([MediaCleanupService.file(spaceId, part.imageKitFileId)]);
        throw error;
      });
    }
    await update({
      $set: {
        'film.status': FILM_STATUS.READY,
        'film.progress': 100,
        'film.error': '',
        'film.size': film.size,
        'film.duration': film.duration,
        'film.clipCount': clips.length,
        'film.generatedAt': new Date(),
        'film.leaseUntil': null
      }
    });
  }

  static async #download(clip, clipPath) {
    for (let attempt = 1; ; attempt += 1) {
      try {
        const { body } = await ImageKitService.openFile(clip, { isVideo: true, signal: AbortSignal.timeout(2 * 60 * 1000) });
        await pipeline(Readable.fromWeb(body), fs.createWriteStream(clipPath));
        const { size } = await fs.promises.stat(clipPath);
        if (size !== clip.fileSize) throw new Error(`${clip.date} arrived with ${size} of ${clip.fileSize} bytes`);
        return;
      } catch (error) {
        if (attempt >= DOWNLOAD_ATTEMPTS) throw error;
        await wait(500 * attempt);
      }
    }
  }

  /** Hands the pieces of an unfinished film to the cleanup. */
  static async #dropParts(mine) {
    await mongoose.connection.transaction(async (session) => {
      const record = await ThreeSecondYear.findOneAndUpdate(mine, { $set: { 'film.parts': [] } }, { session, returnDocument: 'before' }).lean();
      if (record) await MediaCleanupService.enqueue(partTasks(record), session);
    });
  }

  /** The film of a year, for reading. */
  static async findReady(scope, year) {
    const record = await ThreeSecondVideoService.findYear(scope, year);
    if (record?.film?.status !== FILM_STATUS.READY) throw AppError.notFound(`There is no film of ${year} yet`);
    return record.film;
  }

  /**
   * The bytes of a film from `start` to `end`, read piece by piece while they are sent, so the
   * browser sees one file and the server never holds it.
   */
  static async *read(film, { start, end, signal }) {
    let offset = 0;
    for (const part of film.parts) {
      const from = Math.max(start - offset, 0);
      const to = Math.min(end - offset, part.size - 1);
      offset += part.size;
      if (from > to) continue;

      const { body, isPartial } = await ImageKitService.openFile(part, { start: from, end: to, signal });
      let skip = isPartial ? 0 : from; // a whole file came although a part was asked for
      let left = to - from + 1;
      for await (const chunk of body) {
        const bytes = chunk.subarray(Math.min(skip, chunk.length), Math.min(skip + left, chunk.length));
        skip -= Math.min(skip, chunk.length);
        left -= bytes.length;
        if (bytes.length > 0) yield bytes;
        if (left === 0) break;
      }
      if (left > 0) throw new Error(`A piece of the film ended ${left} bytes early`);
    }
  }
}
