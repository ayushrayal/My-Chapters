import mongoose from 'mongoose';
import { GALLERY_TEMPLATE_IDS, MAX_TEMPLATE_NAME_LENGTH } from '../constants/memospace.js';

/** A Space's own display name for a gallery template. The templates themselves are in code. */
const memoryTemplateSchema = new mongoose.Schema(
  {
    spaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Space', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    templateId: { type: String, enum: GALLERY_TEMPLATE_IDS, required: true },
    name: { type: String, trim: true, required: true, maxlength: MAX_TEMPLATE_NAME_LENGTH }
  },
  { timestamps: true }
);

memoryTemplateSchema.index({ spaceId: 1, userId: 1, templateId: 1 }, { unique: true });

export const MemoryTemplate = mongoose.model('MemoryTemplate', memoryTemplateSchema);
