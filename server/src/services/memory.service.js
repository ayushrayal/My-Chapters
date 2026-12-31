import mongoose from 'mongoose';
import { MEDIA_TYPE } from '../constants/memospace.js';
import { Memory } from '../models/memory.model.js';
import { MemoryMedia } from '../models/memory-media.model.js';
import { AppError } from '../utils/app-error.js';
import { ImageKitService } from './imagekit.service.js';
import { MediaCleanupService } from './media-cleanup.service.js';
import { MemoryFolderService } from './memory-folder.service.js';
import { MemorySongService } from './memory-song.service.js';
import { MemoryTemplateService } from './memory-template.service.js';
import { presentMedia } from './memory-media.service.js';

const UNFINISHED_AFTER_MS = 24 * 60 * 60 * 1000;

/**
 * The cover of each memory: the chosen photo, else its first photo. A memory with only videos
 * shows the poster of the first one.
 */
async function findCovers(memories) {
  const chosenIds = memories.map((memory) => memory.coverMediaId).filter(Boolean);
  const automatic = memories.filter((memory) => !memory.coverMediaId).map((memory) => memory._id);
  const [chosen, firsts] = await Promise.all([
    chosenIds.length > 0 ? MemoryMedia.find({ _id: { $in: chosenIds } }).lean() : [],
    automatic.length > 0
      ? MemoryMedia.aggregate([
          { $match: { memoryId: { $in: automatic } } },
          { $sort: { memoryId: 1, mediaType: 1, sortOrder: 1, _id: 1 } }, // 'image' sorts before 'video'
          { $group: { _id: '$memoryId', media: { $first: '$$ROOT' } } }
        ])
      : []
  ]);
  return new Map([...chosen, ...firsts.map((item) => item.media)].map((media) => [media.memoryId.toString(), media]));
}

function present(memory, templateNames, cover) {
  const media = cover && presentMedia(cover);
  return {
    id: memory._id.toString(),
    title: memory.title,
    travelDate: memory.travelDate,
    description: memory.description || '',
    templateId: memory.templateId,
    templateName: templateNames.get(memory.templateId) || memory.templateId,
    coverMediaId: memory.coverMediaId?.toString() || null,
    cover: media ? { mediaId: media.id, mediaType: media.mediaType, url: media.urls.wall } : null,
    mediaCount: memory.mediaCount,
    nextSortOrder: memory.nextSortOrder,
    createdAt: memory.createdAt,
    updatedAt: memory.updatedAt
  };
}

export class MemoryService {
  static async #presentOne(memory) {
    const [names, covers, music] = await Promise.all([
      MemoryTemplateService.names(memory),
      findCovers([memory]),
      MemorySongService.presentMusic(memory)
    ]);
    return { ...present(memory, names, covers.get(memory._id.toString())), music };
  }

  /** Loads a memory only if it belongs to this user and Space. */
  static async findOwned({ spaceId, userId, memoryId }) {
    const memory = await Memory.findOne({ _id: memoryId, spaceId, userId }).lean();
    if (!memory) throw AppError.notFound('Memory not found');
    return memory;
  }

  static async list({ spaceId, userId, page, limit }) {
    const filter = { spaceId, userId, mediaCount: { $gt: 0 } };
    const [memories, totalItems, names] = await Promise.all([
      Memory.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Memory.countDocuments(filter),
      MemoryTemplateService.names({ spaceId, userId })
    ]);
    const covers = await findCovers(memories);
    return {
      items: memories.map((memory) => present(memory, names, covers.get(memory._id.toString()))),
      meta: { page, limit, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / limit)) }
    };
  }

  static async get(where) {
    return this.#presentOne(await this.findOwned(where));
  }

  /** Creates the memory. It is listed once its first photo or video has been uploaded. */
  static async create({ spaceId, userId, title, travelDate, description, templateId, music }) {
    ImageKitService.assertConfigured();
    MemoryTemplateService.assertUsable(templateId);
    if (music) await MemorySongService.assertUsable({ spaceId, userId, music });
    await this.#removeUnfinished({ spaceId, userId });
    const memory = await MemoryFolderService.withFreeName(title, (folderName) =>
      Memory.create({ spaceId, userId, title, travelDate, description, templateId, music, folderName })
    );
    return this.#presentOne(memory.toObject());
  }

  /** Memories whose upload was abandoned before any file arrived. */
  static async #removeUnfinished(owner) {
    await Memory.deleteMany({ ...owner, mediaCount: 0, createdAt: { $lt: new Date(Date.now() - UNFINISHED_AFTER_MS) } });
  }

  static async update({ spaceId, userId, memoryId, changes }) {
    await this.findOwned({ spaceId, userId, memoryId });
    // Only another way to show the same records: no file is touched
    if (changes.templateId) MemoryTemplateService.assertUsable(changes.templateId);
    if (changes.music) await MemorySongService.assertUsable({ spaceId, userId, music: changes.music });
    if (changes.coverMediaId) {
      const cover = await MemoryMedia.findOne({ _id: changes.coverMediaId, memoryId, spaceId, userId }).lean();
      if (!cover) throw AppError.notFound('Cover photo not found in this memory');
      if (cover.mediaType !== MEDIA_TYPE.IMAGE) {
        throw AppError.badRequest('Validation failed', [{ field: 'coverMediaId', message: 'Only a photo can be the cover' }]);
      }
    }
    const memory = await Memory.findOneAndUpdate(
      { _id: memoryId, spaceId, userId },
      { $set: changes },
      { returnDocument: 'after', runValidators: true }
    ).lean();
    if (!memory) throw AppError.notFound('Memory not found');
    if (changes.title) await MemoryFolderService.rename(memory);
    return this.#presentOne(memory);
  }

  /**
   * Deletes the memory with all its records. In the same transaction every photo, video and audio
   * file is queued for deletion from ImageKit by its file ID, and then the empty folder. Its
   * background music stays in the user's songs.
   */
  static async remove({ spaceId, userId, memoryId }) {
    await mongoose.connection.transaction(async (session) => {
      const memory = await Memory.findOneAndDelete({ _id: memoryId, spaceId, userId }, { session }).lean();
      if (!memory) throw AppError.notFound('Memory not found');
      const media = await MemoryMedia.find({ memoryId, spaceId, userId }).session(session).lean();
      await MemoryMedia.deleteMany({ memoryId, spaceId, userId }, { session });
      await MediaCleanupService.enqueue(
        [
          ...media.flatMap((item) => MediaCleanupService.filesOf(item)),
          MediaCleanupService.folder(spaceId, ImageKitService.memoryFolder(memory))
        ],
        session
      );
    });
    void MediaCleanupService.run();
    return { id: memoryId, deleted: true };
  }
}
