import mongoose from 'mongoose';
import { MEDIA_TYPE } from '../constants/memospace.js';
import { Memory } from '../models/memory.model.js';
import { MemoryMedia } from '../models/memory-media.model.js';
import { AppError } from '../utils/app-error.js';
import { ImageKitService } from './imagekit.service.js';
import { MediaCleanupService } from './media-cleanup.service.js';

const isDuplicateKey = (error) => error?.code === 11000;

/** What the browser gets: signed delivery URLs, never ImageKit file IDs or paths. */
export function presentMedia(media) {
  const isVideo = media.mediaType === MEDIA_TYPE.VIDEO;
  return {
    id: media._id.toString(),
    memoryId: media.memoryId.toString(),
    mediaType: media.mediaType,
    urls: isVideo ? ImageKitService.videoUrls(media) : ImageKitService.imageUrls(media),
    originalFileName: media.originalFileName,
    mimeType: media.mimeType,
    fileSize: media.fileSize,
    width: media.width,
    height: media.height,
    duration: media.duration,
    sortOrder: media.sortOrder,
    note: media.note || '',
    audio: media.audio
      ? {
          url: ImageKitService.audioUrl(media.audio),
          originalFileName: media.audio.originalFileName,
          mimeType: media.audio.mimeType,
          fileSize: media.audio.fileSize
        }
      : null,
    createdAt: media.createdAt
  };
}

function storedFile(uploaded, file) {
  return {
    imageKitFileId: uploaded.fileId,
    imageKitFilePath: uploaded.filePath,
    imageKitUrl: uploaded.url.split('?')[0],
    originalFileName: file.originalName,
    mimeType: file.mimeType,
    fileSize: file.size
  };
}

export class MemoryMediaService {
  static async #findMedia({ spaceId, userId, memoryId, mediaId }) {
    const media = await MemoryMedia.findOne({ _id: mediaId, memoryId, spaceId, userId }).lean();
    if (!media) throw AppError.notFound('Photo or video not found');
    return media;
  }

  /** Read right before each upload, because a new title changes the folder. */
  static async #findFolder({ spaceId, userId, memoryId }) {
    const memory = await Memory.findOne({ _id: memoryId, spaceId, userId }).select('spaceId folderName').lean();
    if (!memory) throw AppError.notFound('Memory not found');
    return ImageKitService.memoryFolder(memory);
  }

  static async list({ spaceId, userId, memoryId, page, limit }) {
    const filter = { memoryId, spaceId, userId };
    const [items, totalItems] = await Promise.all([
      MemoryMedia.find(filter)
        .sort({ sortOrder: 1, _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      MemoryMedia.countDocuments(filter)
    ]);
    return {
      items: items.map(presentMedia),
      meta: { page, limit, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / limit)) }
    };
  }

  /**
   * Stores one validated file. Safe to repeat with the same requestId.
   * @param {{ path: string, originalName: string, size: number, kind: string, mimeType: string, extension: string }} file
   */
  static async addFile({ spaceId, userId, memoryId, file, requestId, sortOrder }) {
    if (requestId) {
      const saved = await MemoryMedia.findOne({ memoryId, spaceId, userId, requestId }).lean();
      if (saved) return presentMedia(saved);
    }

    const folder = await this.#findFolder({ spaceId, userId, memoryId });
    const mediaId = new mongoose.Types.ObjectId();
    const uploaded = await ImageKitService.uploadFile({
      filePath: file.path,
      folder: `${folder}/${file.kind}s`,
      fileName: `${mediaId}.${file.extension}`,
      mimeType: file.mimeType
    });
    const discardUpload = async () => {
      await MediaCleanupService.enqueue([MediaCleanupService.file(spaceId, uploaded.fileId)]);
      void MediaCleanupService.run();
    };

    let media;
    try {
      media = await MemoryMedia.create({
        _id: mediaId,
        spaceId,
        userId,
        memoryId,
        mediaType: file.kind,
        ...storedFile(uploaded, file),
        width: uploaded.width ?? null,
        height: uploaded.height ?? null,
        duration: uploaded.duration ?? null,
        sortOrder,
        requestId
      });
    } catch (error) {
      await discardUpload();
      if (requestId && isDuplicateKey(error)) {
        return presentMedia(await MemoryMedia.findOne({ memoryId, spaceId, userId, requestId }).lean());
      }
      throw error;
    }

    // The memory may have been deleted while the file was uploading
    const { matchedCount } = await Memory.updateOne(
      { _id: memoryId, spaceId, userId },
      { $inc: { mediaCount: 1 }, $max: { nextSortOrder: media.sortOrder + 1 } }
    );
    if (matchedCount === 0) {
      await MemoryMedia.deleteOne({ _id: media._id });
      await discardUpload();
      throw AppError.notFound('This memory was deleted');
    }
    return presentMedia(media);
  }

  /** Reserves places at the end of the memory, before the uploads start and finish in any order. */
  static async reserveSortOrders({ spaceId, userId, memoryId, count }) {
    const before = await Memory.findOneAndUpdate({ _id: memoryId, spaceId, userId }, { $inc: { nextSortOrder: count } }).lean();
    if (!before) throw AppError.notFound('Memory not found');
    return Array.from({ length: count }, (_, index) => before.nextSortOrder + index);
  }

  static async reorder({ spaceId, userId, memoryId, mediaIds }) {
    const existing = await MemoryMedia.find({ memoryId, spaceId, userId }).select('_id').lean();
    const known = new Set(existing.map((item) => item._id.toString()));
    if (new Set(mediaIds).size !== mediaIds.length || mediaIds.some((id) => !known.has(id))) {
      throw AppError.badRequest('The new order contains items that are not in this memory');
    }
    if (mediaIds.length !== known.size) {
      throw AppError.conflict('This memory changed in the meantime. Reload it and try again.');
    }
    await MemoryMedia.bulkWrite(
      mediaIds.map((id, index) => ({
        updateOne: { filter: { _id: id, memoryId, spaceId, userId }, update: { $set: { sortOrder: index } } }
      }))
    );
    return { mediaIds };
  }

  static async updateNote({ note, ...where }) {
    const media = await this.#findMedia(where);
    const updated = await MemoryMedia.findOneAndUpdate(
      { _id: media._id, spaceId: where.spaceId, userId: where.userId },
      { $set: { note } },
      { returnDocument: 'after', runValidators: true }
    ).lean();
    if (!updated) throw AppError.notFound('Photo or video not found');
    return presentMedia(updated);
  }

  /** Adds or replaces the audio of one item. The old file is only removed once the new one is saved. */
  static async setAudio({ file, ...where }) {
    const { spaceId, userId, memoryId } = where;
    const media = await this.#findMedia(where);
    const folder = await this.#findFolder({ spaceId, userId, memoryId });
    const uploaded = await ImageKitService.uploadFile({
      filePath: file.path,
      folder: `${folder}/audio`,
      fileName: `${media._id}-${new mongoose.Types.ObjectId()}.${file.extension}`,
      mimeType: file.mimeType
    });

    const before = await MemoryMedia.findOneAndUpdate(
      { _id: media._id, spaceId, userId },
      { $set: { audio: storedFile(uploaded, file) } },
      { returnDocument: 'before', runValidators: true }
    ).lean();
    const unusedFileId = before ? before.audio?.imageKitFileId : uploaded.fileId;
    if (unusedFileId) {
      await MediaCleanupService.enqueue([MediaCleanupService.file(spaceId, unusedFileId)]);
      void MediaCleanupService.run();
    }
    if (!before) throw AppError.notFound('Photo or video not found');
    return presentMedia(await this.#findMedia(where));
  }

  static async removeAudio(where) {
    const { spaceId, userId } = where;
    const media = await this.#findMedia(where);
    if (media.audio) {
      await mongoose.connection.transaction(async (session) => {
        const before = await MemoryMedia.findOneAndUpdate(
          { _id: media._id, spaceId, userId },
          { $set: { audio: null } },
          { returnDocument: 'before', session }
        ).lean();
        if (before?.audio) {
          await MediaCleanupService.enqueue([MediaCleanupService.file(spaceId, before.audio.imageKitFileId)], session);
        }
      });
      void MediaCleanupService.run();
    }
    return presentMedia(await this.#findMedia(where));
  }

  static async remove(where) {
    const { spaceId, userId, memoryId, mediaId } = where;
    await mongoose.connection.transaction(async (session) => {
      const media = await MemoryMedia.findOneAndDelete({ _id: mediaId, memoryId, spaceId, userId }, { session }).lean();
      if (!media) throw AppError.notFound('Photo or video not found');

      const memory = await Memory.findOneAndUpdate(
        { _id: memoryId, spaceId, userId, mediaCount: { $gt: 1 } },
        { $inc: { mediaCount: -1 } },
        { session }
      ).lean();
      if (!memory) {
        throw AppError.conflict('A memory needs at least one photo or video. Add another one first, or delete the memory.');
      }
      if (memory.coverMediaId?.equals(media._id)) {
        await Memory.updateOne({ _id: memoryId }, { $set: { coverMediaId: null } }, { session });
      }
      await MediaCleanupService.enqueue(
        [media.imageKitFileId, media.audio?.imageKitFileId].filter(Boolean).map((id) => MediaCleanupService.file(spaceId, id)),
        session
      );
    });
    void MediaCleanupService.run();
    return { id: mediaId, deleted: true };
  }
}
