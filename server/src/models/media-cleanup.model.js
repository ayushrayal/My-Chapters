import mongoose from 'mongoose';
import { CLEANUP_KIND } from '../constants/memospace.js';

/**
 * ImageKit files waiting to be deleted. Written together with the database delete and removed
 * once ImageKit confirms, so a failed external delete is retried instead of forgotten.
 */
const mediaCleanupSchema = new mongoose.Schema(
  {
    spaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Space', required: true },
    kind: { type: String, enum: Object.values(CLEANUP_KIND), required: true },
    // ImageKit file ID or folder path
    target: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    // Set while a server works on it, so that two servers never do the same deletion
    lockedUntil: { type: Date, default: null },
    lastError: { type: String, default: '' }
  },
  { timestamps: true }
);

mediaCleanupSchema.index({ attempts: 1, createdAt: 1 });
mediaCleanupSchema.index({ target: 1 });

export const MediaCleanup = mongoose.model('MediaCleanup', mediaCleanupSchema);
