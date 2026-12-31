import mongoose from 'mongoose';
import { storedFile } from './memory-media.model.js';

/** An uploaded song. It belongs to the user, not to a memory, so several memories can use it. */
const memorySongSchema = new mongoose.Schema(
  {
    spaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Space', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    ...storedFile,
    // In seconds, as measured by the browser that uploaded it
    duration: { type: Number, required: true, min: 0 },
    // How loud the song is along its length, 0 to 100. Only drawn. Empty if it could not be read.
    waveform: { type: [Number], default: [] }
  },
  { timestamps: true }
);

memorySongSchema.index({ spaceId: 1, userId: 1, createdAt: -1 });
// Checked before a file is deleted from ImageKit
memorySongSchema.index({ imageKitFileId: 1 });

export const MemorySong = mongoose.model('MemorySong', memorySongSchema);
