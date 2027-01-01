import mongoose from 'mongoose';
import { MAX_CLIP_SECONDS, MAX_VIDEO_YEAR, MIN_VIDEO_YEAR } from '../constants/three-second-video.js';
import { storedFile } from './memory-media.model.js';
import { dateField, ownerFields } from './spendwise-fields.js';

/**
 * The video of one day on the user's own calendar. Days without one are not stored. Replacing a
 * clip changes this record, so a day never has two.
 */
const threeSecondClipSchema = new mongoose.Schema(
  {
    ...ownerFields,
    year: { type: Number, required: [true, 'Year is required'], min: MIN_VIDEO_YEAR, max: MAX_VIDEO_YEAR },
    date: dateField('Date'),
    ...storedFile,
    duration: { type: Number, required: true, min: 0, max: MAX_CLIP_SECONDS },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
    // When the current video was saved. The 24 hours for a replacement count from here.
    uploadedAt: { type: Date, required: true }
  },
  { timestamps: true }
);

// One clip per date, whatever happens at the same moment. Also serves the year in calendar order.
threeSecondClipSchema.index({ spaceId: 1, userId: 1, date: 1 }, { unique: true });

export const ThreeSecondClip = mongoose.model('ThreeSecondClip', threeSecondClipSchema);
