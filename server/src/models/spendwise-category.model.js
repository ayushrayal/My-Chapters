import mongoose from 'mongoose';
import { SPENDWISE_CATEGORY_TYPE_VALUES } from '../constants/spendwise.js';
import { ownerFields } from './spendwise-fields.js';

const spendwiseCategorySchema = new mongoose.Schema(
  {
    ...ownerFields,
    type: {
      type: String,
      enum: { values: SPENDWISE_CATEGORY_TYPE_VALUES, message: 'Category type must be EXPENSE or INCOME' },
      required: [true, 'Category type is required']
    },
    name: {
      type: String,
      required: [true, 'Category name is required'],
      trim: true,
      maxlength: [60, 'Category name cannot exceed 60 characters']
    },
    nameNormalized: { type: String, required: true, trim: true, lowercase: true },
    isSystem: { type: Boolean, default: false }
  },
  { timestamps: true }
);

// Category names are unique per type within a Space
spendwiseCategorySchema.index({ spaceId: 1, userId: 1, type: 1, nameNormalized: 1 }, { unique: true });

export const SpendwiseCategory = mongoose.model('SpendwiseCategory', spendwiseCategorySchema);
