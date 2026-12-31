import mongoose from 'mongoose';
import { MAX_GOAL_YEAR, MIN_GOAL_YEAR } from '../constants/yearly-goals.js';
import { ownerFields, requestIdField } from './spendwise-fields.js';

/** Fields shared by goals and the items inside them. `year` is the workspace they belong to. */
export const planFields = {
  ...ownerFields,
  year: {
    type: Number,
    required: [true, 'Year is required'],
    min: MIN_GOAL_YEAR,
    max: MAX_GOAL_YEAR,
    immutable: true
  },
  title: {
    type: String,
    required: [true, 'Title is required'],
    trim: true,
    maxlength: [200, 'Title cannot exceed 200 characters']
  },
  description: {
    type: String,
    trim: true,
    maxlength: [2000, 'Note cannot exceed 2000 characters'],
    default: ''
  },
  targetDate: {
    type: String,
    match: [/^\d{4}-\d{2}-\d{2}$/, 'Target date must be formatted as YYYY-MM-DD'],
    default: null
  },
  requestId: requestIdField
};

/**
 * A Main Goal. Its progress, status and completion date are never stored: they are derived from
 * its items on every read (see utils/goal-progress.js), so they cannot get out of step.
 */
const yearlyGoalSchema = new mongoose.Schema(
  {
    ...planFields,
    reflection: {
      type: String,
      trim: true,
      maxlength: [5000, 'Reflection cannot exceed 5000 characters'],
      default: ''
    }
  },
  { timestamps: true }
);

yearlyGoalSchema.index({ spaceId: 1, userId: 1, year: 1, createdAt: 1 });
yearlyGoalSchema.index({ spaceId: 1, userId: 1, requestId: 1 }, { unique: true });

export const YearlyGoal = mongoose.model('YearlyGoal', yearlyGoalSchema);
