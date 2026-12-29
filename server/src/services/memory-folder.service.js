import mongoose from 'mongoose';
import path from 'node:path';
import { MediaCleanup } from '../models/media-cleanup.model.js';
import { MemoryMedia } from '../models/memory-media.model.js';
import { Memory } from '../models/memory.model.js';
import { ImageKitService, ROOT_FOLDER } from './imagekit.service.js';
import { MediaCleanupService } from './media-cleanup.service.js';

const MAX_NAME_LENGTH = 60;

/** ImageKit folders may only have English letters, digits, _ and -. */
function toFolderName(title) {
  const name = title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9-]+/g, '_')
    .slice(0, MAX_NAME_LENGTH)
    .replace(/^[_-]+|[_-]+$/g, '');
  return name || 'Memory';
}

/** Whether a folder already carries this name, with or without a number after it. */
const isNamed = (folderName, name) =>
  folderName?.toLowerCase().startsWith(name.toLowerCase()) && /^(_\d+)?$/.test(folderName.slice(name.length));

const isInside = (file, folder) => file.imageKitFilePath.startsWith(`${folder}/`);

let moving = Promise.resolve();

/** Keeps the files of every memory in an ImageKit folder that has the memory's title. */
export class MemoryFolderService {
  /**
   * Calls `save` with a folder name nobody uses: the title, or the title with a number.
   * A folder that is still to be deleted counts as used, or its deletion would hit the new files.
   */
  static async withFreeName(title, save) {
    const base = toFolderName(title);
    for (let number = 1; ; number += 1) {
      const folderName = number === 1 ? base : `${base}_${number}`;
      const isTaken =
        (await Memory.exists({ folderName }).collation({ locale: 'en', strength: 2 })) ||
        (await MediaCleanup.exists({ target: `${ROOT_FOLDER}/${folderName}` }));
      if (isTaken) continue;
      try {
        return await save(folderName);
      } catch (error) {
        if (error?.code !== 11000) throw error; // taken in this moment
      }
    }
  }

  /** Gives a memory the folder of its current title and moves its files there in the background. */
  static async rename(memory) {
    if (isNamed(memory.folderName, toFolderName(memory.title))) return;
    const oldFolders = [ImageKitService.memoryFolder(memory)];
    if (!memory.folderName) oldFolders.push(`${ROOT_FOLDER}/${memory.spaceId}`);
    await this.withFreeName(memory.title, (folderName) =>
      mongoose.connection.transaction(async (session) => {
        const { matchedCount } = await Memory.updateOne(
          { _id: memory._id, folderName: memory.folderName ?? null },
          { $set: { folderName, isMovingFiles: true } },
          { session, timestamps: false }
        );
        // The old folders are only deleted once no file is left in them
        if (matchedCount > 0) {
          await MediaCleanupService.enqueue(oldFolders.map((folder) => MediaCleanupService.folder(memory.spaceId, folder)), session);
        }
      })
    );
    this.moveFiles(memory._id);
  }

  /** One memory after the other. Never throws; what is left is continued at the next start. */
  static moveFiles(memoryId) {
    moving = moving
      .then(() => this.#moveFiles(memoryId))
      .catch((error) => console.error('[MemoSpace] Not every file could be moved to its new folder:', error.message))
      .then(() => MediaCleanupService.run());
    return moving;
  }

  static async #moveFiles(memoryId) {
    const memory = await Memory.findById(memoryId).lean();
    if (!memory?.isMovingFiles) return;
    const folder = ImageKitService.memoryFolder(memory);
    const move = (file) => ImageKitService.moveFile(file, `${folder}/${path.posix.basename(path.posix.dirname(file.imageKitFilePath))}`);
    const moveMedia = async (media) => {
      if (!isInside(media, folder)) {
        await MemoryMedia.updateOne({ _id: media._id }, { $set: await move(media) }, { timestamps: false });
      }
      if (media.audio && !isInside(media.audio, folder)) {
        const place = await move(media.audio);
        await MemoryMedia.updateOne(
          { _id: media._id, 'audio.imageKitFilePath': media.audio.imageKitFilePath },
          { $set: Object.fromEntries(Object.entries(place).map(([key, value]) => [`audio.${key}`, value])) },
          { timestamps: false }
        );
      }
    };

    let failure = null;
    for (const media of await MemoryMedia.find({ memoryId }).lean()) {
      // One file that cannot be moved must not hold up the others. It stays where it is and works.
      await moveMedia(media).catch((error) => (failure = error));
    }
    if (failure) throw failure;
    await Memory.updateOne({ _id: memoryId, folderName: memory.folderName }, { $set: { isMovingFiles: false } }, { timestamps: false });
  }

  /** At server start: names the folders of older memories and continues interrupted moves. */
  static async resume() {
    if (!ImageKitService.isConfigured) return;
    try {
      const memories = await Memory.find({ $or: [{ folderName: null }, { isMovingFiles: true }] }).lean();
      for (const memory of memories) {
        if (memory.folderName) this.moveFiles(memory._id);
        else await this.rename(memory);
      }
    } catch (error) {
      console.error('[MemoSpace] Naming folders failed:', error.message);
    }
    await moving;
  }
}
