import mongoose from 'mongoose';
import { MAX_AMOUNT } from '../constants/spendwise.js';

const DATE_MATCH = [/^\d{4}-\d{2}-\d{2}$/, 'Date must be formatted as YYYY-MM-DD'];

/** Every SpendWise document belongs to one user in one Space. */
export const ownerFields = {
  spaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Space', required: [true, 'Space ID is required'] },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: [true, 'User ID is required'] }
};

export const amountField = (label = 'Amount') => ({
  type: Number,
  required: [true, `${label} is required`],
  min: [0.01, `${label} must be greater than 0`],
  max: [MAX_AMOUNT, `${label} is too large`]
});

export const dateField = (label = 'Date') => ({
  type: String,
  required: [true, `${label} is required`],
  match: DATE_MATCH
});

export const dayOfMonthField = (label) => ({
  type: Number,
  required: [true, `${label} is required`],
  min: [1, `${label} must be between 1 and 31`],
  max: [31, `${label} must be between 1 and 31`],
  validate: { validator: Number.isInteger, message: `${label} must be a whole number` }
});

export const noteField = {
  type: String,
  trim: true,
  maxlength: [500, 'Note cannot exceed 500 characters'],
  default: ''
};

/**
 * Identifies one submit of a form. The unique index below makes a retried or double-clicked
 * save return the first record instead of creating a second one.
 */
export const requestIdField = {
  type: String,
  required: true,
  default: () => new mongoose.Types.ObjectId().toString()
};

export function addRecordIndexes(schema) {
  schema.index({ spaceId: 1, userId: 1, date: -1, createdAt: -1 });
  schema.index({ spaceId: 1, userId: 1, requestId: 1 }, { unique: true });
}
