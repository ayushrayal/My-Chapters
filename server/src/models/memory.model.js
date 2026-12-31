import mongoose from 'mongoose';
import { DEFAULT_MUSIC_VOLUME, GALLERY_TEMPLATE_IDS, MAX_DESCRIPTION_LENGTH, MAX_TITLE_LENGTH } from '../constants/memospace.js';

// Background music: a song and the part of it that repeats, in seconds
const musicSchema = new mongoose.Schema(
  {
    songId: { type: mongoose.Schema.Types.ObjectId, ref: 'MemorySong', required: true },
    startTime: { type: Number, required: true, min: 0 },
    endTime: { type: Number, required: true, min: 0 },
    volume: { type: Number, min: 0, max: 1, default: DEFAULT_MUSIC_VOLUME }
  },
  { _id: false }
);

const memorySchema = new mongoose.Schema(
  {
    spaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Space', required: [true, 'Space ID is required'] },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: [true, 'User ID is required'] },
    title: {
      type: String,
      required: [true, 'Memory title is required'],
      trim: true,
      minlength: [1, 'Memory title is required'],
      maxlength: [MAX_TITLE_LENGTH, `Memory title cannot exceed ${MAX_TITLE_LENGTH} characters`]
    },
    // Calendar date (YYYY-MM-DD), so it never shifts with the time zone
    travelDate: { type: String, match: [/^\d{4}-\d{2}-\d{2}$/, 'Travel date must be YYYY-MM-DD'], default: null },
    // A note about the whole trip. Photos and videos have their own notes.
    description: {
      type: String,
      trim: true,
      maxlength: [MAX_DESCRIPTION_LENGTH, `Memory note cannot exceed ${MAX_DESCRIPTION_LENGTH} characters`],
      default: ''
    },
    // The template's display name is not copied here: it can be renamed
    templateId: {
      type: String,
      required: [true, 'Gallery template is required'],
      enum: { values: GALLERY_TEMPLATE_IDS, message: 'Unknown gallery template' }
    },
    music: { type: musicSchema, default: null },
    // The folder of this memory in ImageKit, named after its title. Unique in the whole account.
    folderName: { type: String, match: /^[A-Za-z0-9_-]+$/, default: undefined },
    // Files are still being moved to `folderName` after a new title
    isMovingFiles: { type: Boolean, default: false },
    // null means "use the first photo"
    coverMediaId: { type: mongoose.Schema.Types.ObjectId, ref: 'MemoryMedia', default: null },
    // A memory without media is an unfinished upload and is not listed
    mediaCount: { type: Number, default: 0, min: 0 },
    // sortOrder for the next media item added at the end
    nextSortOrder: { type: Number, default: 0, min: 0 }
  },
  { timestamps: true }
);

memorySchema.index({ spaceId: 1, userId: 1, createdAt: -1 });

memorySchema.index(
  { folderName: 1 },
  { unique: true, partialFilterExpression: { folderName: { $type: 'string' } }, collation: { locale: 'en', strength: 2 } }
);

export const Memory = mongoose.model('Memory', memorySchema);
