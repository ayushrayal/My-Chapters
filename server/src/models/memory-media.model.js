import mongoose from 'mongoose';
import { MAX_NOTE_LENGTH, MEDIA_TYPE_VALUES } from '../constants/memospace.js';

// A file stored in ImageKit. The path is what signed delivery URLs are built from.
export const storedFile = {
  imageKitFileId: { type: String, required: true },
  imageKitFilePath: { type: String, required: true },
  imageKitUrl: { type: String, required: true },
  originalFileName: { type: String, trim: true, maxlength: 255, default: '' },
  mimeType: { type: String, required: true },
  fileSize: { type: Number, required: true, min: 0 }
};

const audioSchema = new mongoose.Schema(storedFile, { _id: false });

const memoryMediaSchema = new mongoose.Schema(
  {
    spaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Space', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    memoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Memory', required: true },
    mediaType: { type: String, enum: MEDIA_TYPE_VALUES, required: true },
    ...storedFile,
    width: { type: Number, default: null },
    height: { type: Number, default: null },
    duration: { type: Number, default: null },
    sortOrder: { type: Number, required: true, min: 0 },
    note: {
      type: String,
      trim: true,
      maxlength: [MAX_NOTE_LENGTH, `Note cannot exceed ${MAX_NOTE_LENGTH} characters`],
      default: ''
    },
    audio: { type: audioSchema, default: null },
    // Sent by the client for each file, so a retry after a lost response is not saved twice
    requestId: { type: String, default: undefined }
  },
  { timestamps: true }
);

memoryMediaSchema.index({ memoryId: 1, sortOrder: 1, _id: 1 });
// Checked before a file is deleted from ImageKit
memoryMediaSchema.index({ imageKitFileId: 1 });
memoryMediaSchema.index({ 'audio.imageKitFileId': 1 }, { sparse: true });
memoryMediaSchema.index({ memoryId: 1, mediaType: 1, sortOrder: 1 });
memoryMediaSchema.index(
  { memoryId: 1, requestId: 1 },
  { unique: true, partialFilterExpression: { requestId: { $type: 'string' } } }
);

export const MemoryMedia = mongoose.model('MemoryMedia', memoryMediaSchema);
