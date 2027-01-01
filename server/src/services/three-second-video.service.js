import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { FILM_STATUS, REPLACE_WINDOW_MS } from '../constants/three-second-video.js';
import { ThreeSecondClip } from '../models/three-second-clip.model.js';
import { ThreeSecondYear } from '../models/three-second-year.model.js';
import { AppError } from '../utils/app-error.js';
import { datesOfYear, yearOf } from '../utils/habit-tracking.js';
import { ClipProcessingService } from './clip-processing.service.js';
import { ImageKitService, THREE_SECOND_VIDEO_FOLDER } from './imagekit.service.js';
import { MediaCleanupService } from './media-cleanup.service.js';
import { isDuplicateKey } from './spendwise-shared.js';

const LOCKED = 'This video was saved more than 24 hours ago, so it is locked and can no longer be replaced';

const isReplaceable = (clip) => Date.now() - clip.uploadedAt.getTime() < REPLACE_WINDOW_MS;

/** From the moment its film is being made, a year stays as it is. A failed film opens it again. */
export const isYearClosed = (record) => [FILM_STATUS.GENERATING, FILM_STATUS.READY].includes(record?.film?.status);

function assertYearOpen(record) {
  if (isYearClosed(record)) throw AppError.forbidden(`${record.year} is complete and read-only. Its film holds the videos as they are`);
}

/** What the browser gets: signed delivery URLs, never ImageKit file IDs or paths. */
function presentClip(clip, isClosed) {
  const canReplace = !isClosed && isReplaceable(clip);
  return {
    date: clip.date,
    duration: clip.duration,
    uploadedAt: clip.uploadedAt,
    canReplace,
    replaceableUntil: canReplace ? new Date(clip.uploadedAt.getTime() + REPLACE_WINDOW_MS) : null,
    urls: ImageKitService.clipUrls(clip)
  };
}

function presentFilm(film) {
  if (!film) return null;
  const { status, progress, error, size, duration, clipCount, generatedAt } = film;
  return { status, progress, error, size, duration, clipCount, generatedAt };
}

/** Runs a job with a folder of its own on the server's disk, which is gone afterwards. */
export async function withWorkFolder(job) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'three-second-video-'));
  try {
    return await job(folder);
  } finally {
    await fs.rm(folder, { recursive: true, force: true }).catch(() => {});
  }
}

export class ThreeSecondVideoService {
  static findYear(scope, year) {
    return ThreeSecondYear.findOne({ ...scope, year }).lean();
  }

  /** Dates of a year without a video, in order. */
  static async findMissingDates(scope, year) {
    const saved = new Set((await ThreeSecondClip.find({ ...scope, ...inYear(year) }, { date: 1 }).lean()).map((clip) => clip.date));
    return datesOfYear(year).filter((date) => !saved.has(date));
  }

  /** One calendar year. A new year needs no setup: it simply has no videos yet. */
  static async getYear(scope, requestedYear, today) {
    const currentYear = yearOf(today);
    const year = requestedYear ?? currentYear;
    if (year > currentYear) {
      throw AppError.badRequest('Validation failed', [{ field: 'year', message: `${year} has not started yet` }]);
    }
    const [record, first, clips] = await Promise.all([
      this.findYear(scope, year),
      ThreeSecondYear.findOne(scope, { year: 1 }).sort({ year: 1 }).lean(),
      ThreeSecondClip.find({ ...scope, ...inYear(year) }).sort({ date: 1 }).lean()
    ]);
    const hasEnded = year < currentYear;
    const isClosed = isYearClosed(record);
    const saved = new Set(clips.map((clip) => clip.date));
    return {
      year,
      currentYear,
      firstYear: Math.min(currentYear, first?.year ?? currentYear),
      hasEnded,
      // An earlier year can only be completed, not started
      canAdd: !isClosed && (!hasEnded || Boolean(record)),
      frame: record?.frame ?? null,
      isStorageReady: ImageKitService.isConfigured,
      maxUploadBytes: env.THREE_SECOND_VIDEO_MAX_UPLOAD_MB * 1024 * 1024,
      clips: clips.map((clip) => presentClip(clip, isClosed)),
      missingDates: hasEnded && record ? datesOfYear(year).filter((date) => !saved.has(date)) : [],
      film: presentFilm(record?.film)
    };
  }

  /**
   * Everything that can be refused before a video is received. Checked again when it is saved.
   * @returns {Promise<object | null>} the record of the year
   */
  static async assertCanSave(scope, date, today, { isReplacing }) {
    ImageKitService.assertConfigured();
    if (date > today) throw AppError.badRequest('Validation failed', [{ field: 'date', message: 'This day has not come yet' }]);
    const [record, clip] = await Promise.all([this.findYear(scope, yearOf(date)), ThreeSecondClip.findOne({ ...scope, date }).lean()]);
    assertYearOpen(record);
    if (!record && yearOf(date) < yearOf(today)) throw AppError.forbidden(`${yearOf(date)} has ended without any video, so it can no longer be started`);

    if (isReplacing) {
      if (!clip) throw AppError.notFound('This day has no video yet');
      if (!isReplaceable(clip)) throw AppError.forbidden(LOCKED);
    } else if (clip) {
      throw AppError.conflict('This day already has a video');
    }
    return { record, clip };
  }

  /**
   * Saves the video of a day, or replaces it. The database changes only once the new clip is safely
   * stored, and in one step, so a failure at any point leaves the day as it was.
   */
  static async saveClip({ scope, date, today, file, startTime, duration, frame: requestedFrame, isReplacing }) {
    const { record, clip: current } = await this.assertCanSave(scope, date, today, { isReplacing });
    const year = yearOf(date);
    const frame = record?.frame ?? requestedFrame;

    const values = await withWorkFolder(async (folder) => {
      const made = await ClipProcessingService.createClip({ filePath: file.path, startTime, duration, frame, folder });
      const uploaded = await ImageKitService.uploadFile({
        filePath: made.path,
        folder: THREE_SECOND_VIDEO_FOLDER,
        fileName: `${date}-${new mongoose.Types.ObjectId()}.mp4`,
        mimeType: 'video/mp4'
      });
      return {
        imageKitFileId: uploaded.fileId,
        imageKitFilePath: uploaded.filePath,
        imageKitUrl: uploaded.url.split('?')[0],
        originalFileName: path.basename(file.originalname || '').slice(0, 255),
        mimeType: 'video/mp4',
        fileSize: made.size,
        duration: made.duration,
        width: made.width,
        height: made.height
      };
    });

    try {
      const clip = await this.#store({ scope, date, year, frame, values, current });
      void MediaCleanupService.run();
      return { clip: presentClip(clip, false), frame };
    } catch (error) {
      await MediaCleanupService.enqueue([MediaCleanupService.file(scope.spaceId, values.imageKitFileId)]);
      void MediaCleanupService.run();
      throw isDuplicateKey(error) ? AppError.conflict('This day already has a video') : error;
    }
  }

  static async #store({ scope, date, year, frame, values, current }) {
    // Outside the transaction, because two first videos at the same moment would collide in it
    await ThreeSecondYear.updateOne({ ...scope, year }, { $setOnInsert: { frame } }, { upsert: true }).catch((error) => {
      if (!isDuplicateKey(error)) throw error;
    });
    return mongoose.connection.transaction(async (session) => {
      const record = await ThreeSecondYear.findOneAndUpdate({ ...scope, year }, { $inc: { revision: 1 } }, { session, returnDocument: 'after' }).lean();
      assertYearOpen(record);
      if (record.frame !== frame) {
        throw AppError.conflict(`${year} was just started in the other shape. Please save this video again`);
      }
      const uploadedAt = new Date();
      if (!current) {
        const [created] = await ThreeSecondClip.create([{ ...scope, year, date, ...values, uploadedAt }], { session });
        return created.toObject();
      }
      // Only the video this replacement was meant for, and only while it is still open
      const replaced = await ThreeSecondClip.findOneAndUpdate(
        {
          ...scope,
          date,
          imageKitFileId: current.imageKitFileId,
          uploadedAt: { $gt: new Date(uploadedAt.getTime() - REPLACE_WINDOW_MS) }
        },
        { $set: { ...values, uploadedAt } },
        { session, returnDocument: 'after', runValidators: true }
      ).lean();
      if (!replaced) {
        if (!isReplaceable(current)) throw AppError.forbidden(LOCKED);
        throw AppError.conflict('This video was just replaced from somewhere else');
      }
      await MediaCleanupService.enqueue([MediaCleanupService.file(scope.spaceId, current.imageKitFileId)], session);
      return replaced;
    });
  }
}

/** Dates are compared as text, which is their calendar order, and use the index of the clips. */
function inYear(year) {
  return { date: { $gte: `${year}-01-01`, $lte: `${year}-12-31` } };
}
