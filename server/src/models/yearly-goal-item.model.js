import mongoose from 'mongoose';
import { GOAL_ITEM_LEVEL, GOAL_ITEM_LEVEL_VALUES } from '../constants/yearly-goals.js';
import { planFields } from './yearly-goal.model.js';

/**
 * A Task, Subtask or Mini-task. `parentId` is the item it sits in, and is null for a Task, which
 * sits directly in the goal.
 *
 * Only an item without children can hold a completion. The completion of a parent is derived.
 * It is kept as the user's own calendar date and clock time, like SpendWise payments, so it never
 * moves to another day or year in a different timezone.
 */
const yearlyGoalItemSchema = new mongoose.Schema(
  {
    ...planFields,
    goalId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'YearlyGoal',
      required: [true, 'Goal is required'],
      immutable: true
    },
    level: {
      type: String,
      required: [true, 'Level is required'],
      enum: { values: GOAL_ITEM_LEVEL_VALUES, message: 'Invalid level: {VALUE}' },
      immutable: true
    },
    parentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'YearlyGoalItem',
      default: null,
      immutable: true,
      validate: {
        validator(value) {
          return (this.level === GOAL_ITEM_LEVEL.TASK) === (value === null);
        },
        message: 'A Task sits directly in a goal; a Subtask or Mini-task needs a parent'
      }
    },
    completedDate: {
      type: String,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Completion date must be formatted as YYYY-MM-DD'],
      default: null
    },
    completedTime: {
      type: String,
      match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'Completion time must be formatted as HH:mm'],
      default: null
    }
  },
  { timestamps: true }
);

yearlyGoalItemSchema.index({ spaceId: 1, userId: 1, year: 1, createdAt: 1 });
yearlyGoalItemSchema.index({ spaceId: 1, userId: 1, goalId: 1 });
yearlyGoalItemSchema.index({ spaceId: 1, userId: 1, parentId: 1 });
yearlyGoalItemSchema.index({ spaceId: 1, userId: 1, requestId: 1 }, { unique: true });

export const YearlyGoalItem = mongoose.model('YearlyGoalItem', yearlyGoalItemSchema);
