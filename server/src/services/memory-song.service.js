import mongoose from 'mongoose';
import { MemorySong } from '../models/memory-song.model.js';
import { AppError } from '../utils/app-error.js';
import { ImageKitService } from './imagekit.service.js';
import { MediaCleanupService } from './media-cleanup.service.js';
import { storedFile } from './memory-media.service.js';

// Browsers do not agree on the length of a song to the last tenth of a second
const DURATION_TOLERANCE_SECONDS = 0.5;

/** What the browser gets: a signed delivery URL, never ImageKit file IDs or paths. */
function presentSong(song) {
  return {
    id: song._id.toString(),
    name: song.originalFileName,
    url: ImageKitService.audioUrl(song),
    duration: song.duration,
    waveform: song.waveform || [],
    createdAt: song.createdAt
  };
}

/** The songs a user has uploaded, and the part of one that plays in a memory. */
export class MemorySongService {
  static async list({ spaceId, userId }) {
    const songs = await MemorySong.find({ spaceId, userId }).sort({ createdAt: -1, _id: -1 }).lean();
    return songs.map(presentSong);
  }

  /** Stores one validated audio file in the user's songs. */
  static async add({ spaceId, userId, file, duration, waveform }) {
    const songId = new mongoose.Types.ObjectId();
    const uploaded = await ImageKitService.uploadFile({
      filePath: file.path,
      folder: ImageKitService.songsFolder(spaceId),
      fileName: `${songId}.${file.extension}`,
      mimeType: file.mimeType
    });
    try {
      return presentSong(await MemorySong.create({ _id: songId, spaceId, userId, ...storedFile(uploaded, file), duration, waveform }));
    } catch (error) {
      await MediaCleanupService.enqueue([MediaCleanupService.file(spaceId, uploaded.fileId)]);
      void MediaCleanupService.run();
      throw error;
    }
  }

  /** Refuses a song of somebody else, and a part that is not in the song. */
  static async assertUsable({ spaceId, userId, music }) {
    const song = await MemorySong.findOne({ _id: music.songId, spaceId, userId }).select('duration').lean();
    if (!song) throw AppError.notFound('Song not found');
    if (music.endTime > song.duration + DURATION_TOLERANCE_SECONDS) {
      throw AppError.badRequest('Validation failed', [{ field: 'music.endTime', message: 'The chosen part is longer than the song' }]);
    }
  }

  /** The music of a memory with its song, or null. */
  static async presentMusic({ spaceId, userId, music }) {
    if (!music) return null;
    const song = await MemorySong.findOne({ _id: music.songId, spaceId, userId }).lean();
    return song && { song: presentSong(song), startTime: music.startTime, endTime: music.endTime, volume: music.volume };
  }
}
