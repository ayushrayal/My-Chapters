import mongoose from 'mongoose';
import { FILM_STATUS_VALUES, FRAME_VALUES, MAX_VIDEO_YEAR, MIN_VIDEO_YEAR } from '../constants/three-second-video.js';
import { ownerFields } from './spendwise-fields.js';

// The film is stored in pieces, because a whole year is larger than one ImageKit file may be
const filmPartSchema = new mongoose.Schema(
  {
    imageKitFileId: { type: String, required: true },
    imageKitFilePath: { type: String, required: true },
    imageKitUrl: { type: String, required: true },
    size: { type: Number, required: true, min: 1 }
  },
  { _id: false }
);

const filmSchema = new mongoose.Schema(
  {
    status: { type: String, enum: FILM_STATUS_VALUES, required: true },
    progress: { type: Number, default: 0, min: 0, max: 100 },
    requestedAt: { type: Date, required: true },
    generatedAt: { type: Date, default: null },
    error: { type: String, default: '' },
    // Saved one by one while the film is stored, so an interrupted attempt leaves nothing behind
    parts: { type: [filmPartSchema], default: [] },
    size: { type: Number, default: 0 },
    duration: { type: Number, default: 0 },
    clipCount: { type: Number, default: 0 },
    attempts: { type: Number, default: 0 },
    // The server process that works on it, and until when its claim holds
    workerId: { type: String, default: null },
    leaseUntil: { type: Date, default: null }
  },
  { _id: false }
);

/** One calendar year of clips: its shape, and its film once the year is over. */
const threeSecondYearSchema = new mongoose.Schema(
  {
    ...ownerFields,
    year: { type: Number, required: [true, 'Year is required'], min: MIN_VIDEO_YEAR, max: MAX_VIDEO_YEAR },
    frame: { type: String, enum: FRAME_VALUES, required: true },
    film: { type: filmSchema, default: null },
    // Changed together with every clip and film start, so the two can never overlap unnoticed
    revision: { type: Number, default: 0 }
  },
  { timestamps: true }
);

threeSecondYearSchema.index({ spaceId: 1, userId: 1, year: 1 }, { unique: true });
threeSecondYearSchema.index({ 'film.status': 1, 'film.leaseUntil': 1 });

export const ThreeSecondYear = mongoose.model('ThreeSecondYear', threeSecondYearSchema);
