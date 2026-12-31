import { CLEANUP_KIND } from '../constants/memospace.js';
import { MediaCleanup } from '../models/media-cleanup.model.js';
import { MemoryMedia } from '../models/memory-media.model.js';
import { MemorySong } from '../models/memory-song.model.js';
import { ImageKitService } from './imagekit.service.js';

const MAX_PER_RUN = 1000;
const LOCK_MS = 5 * 60 * 1000;

/** Whether any saved photo, video or audio is still in a folder. */
async function isFolderInUse(folderPath) {
  const inside = { $regex: `^${folderPath}/` }; // paths only hold letters, digits, / _ and -
  return Boolean(await MemoryMedia.exists({ $or: [{ imageKitFilePath: inside }, { 'audio.imageKitFilePath': inside }] }));
}

/** Whether a saved record still points to a file. */
async function isFileInUse(fileId) {
  return Boolean(
    (await MemoryMedia.exists({ $or: [{ imageKitFileId: fileId }, { 'audio.imageKitFileId': fileId }] })) ||
      (await MemorySong.exists({ imageKitFileId: fileId }))
  );
}

async function attempt(task) {
  try {
    if (task.kind === CLEANUP_KIND.FOLDER) {
      if (await isFolderInUse(task.target)) throw new Error('Folder is still in use');
      await ImageKitService.deleteFolder(task.target);
    } else if (!(await isFileInUse(task.target))) {
      await ImageKitService.deleteFile(task.target);
    }
    await MediaCleanup.deleteOne({ _id: task._id });
  } catch (error) {
    await MediaCleanup.updateOne(
      { _id: task._id },
      { $inc: { attempts: 1 }, $set: { lockedUntil: null, lastError: String(error.message).slice(0, 300) } }
    );
  }
}

export class MediaCleanupService {
  static file(spaceId, fileId) {
    return { spaceId, kind: CLEANUP_KIND.FILE, target: fileId };
  }

  /** The photo or video of a media record, and its audio if it has one. */
  static filesOf({ spaceId, imageKitFileId, audio }) {
    return [imageKitFileId, audio?.imageKitFileId].filter(Boolean).map((fileId) => this.file(spaceId, fileId));
  }

  static folder(spaceId, folderPath) {
    return { spaceId, kind: CLEANUP_KIND.FOLDER, target: folderPath };
  }

  /** Records what must be deleted from ImageKit. Pass the session of the matching database change. */
  static async enqueue(tasks, session) {
    if (tasks.length > 0) await MediaCleanup.insertMany(tasks, { session });
  }

  /** Tries every waiting deletion once, those that failed least first. Never throws. */
  static async run() {
    if (!ImageKitService.isConfigured) return;
    const startedAt = new Date();
    try {
      for (let count = 0; count < MAX_PER_RUN; count += 1) {
        const task = await MediaCleanup.findOneAndUpdate(
          {
            updatedAt: { $lte: startedAt }, // not again in this run
            $or: [{ lockedUntil: null }, { lockedUntil: { $lt: new Date() } }]
          },
          { $set: { lockedUntil: new Date(Date.now() + LOCK_MS) } },
          { sort: { attempts: 1, createdAt: 1, _id: 1 }, returnDocument: 'after' }
        ).lean();
        if (!task) return;
        await attempt(task);
      }
    } catch (error) {
      console.error('[MemoSpace] Media cleanup failed:', error.message);
    }
  }
}
