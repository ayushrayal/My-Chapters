import mongoose from 'mongoose';
import { HABIT_TYPE_VALUES } from '../constants/habitflow.js';
import { dateField, ownerFields, requestIdField } from './spendwise-fields.js';

/** The weekdays a habit is tracked on, from a date until the next entry begins. */
const scheduleSchema = new mongoose.Schema(
  {
    from: dateField('Schedule date'),
    weekdays: {
      type: [{ type: Number, min: 1, max: 7 }],
      validate: { validator: (days) => days.length > 0 && new Set(days).size === days.length, message: 'Choose at least one day' }
    }
  },
  { _id: false }
);

/**
 * A habit lives across years, so a new year needs no copy of it: each calendar year is its own
 * tracking period, made of the check-ins of that year (see utils/habit-tracking.js).
 *
 * `schedules` keeps every frequency the habit has had, oldest first. Changing the days therefore
 * never rewrites the weeks and years that were tracked with the old ones.
 */
const habitSchema = new mongoose.Schema(
  {
    ...ownerFields,
    name: {
      type: String,
      required: [true, 'Habit name is required'],
      trim: true,
      maxlength: [80, 'Habit name cannot exceed 80 characters']
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
      default: ''
    },
    type: {
      type: String,
      required: [true, 'Habit type is required'],
      enum: { values: HABIT_TYPE_VALUES, message: 'Invalid habit type: {VALUE}' }
    },
    startDate: dateField('Start date'),
    schedules: {
      type: [scheduleSchema],
      validate: { validator: (entries) => entries.length > 0, message: 'Frequency is required' }
    },
    // Set when a habit is deleted but its closed years are kept. Null while it is active.
    lastYear: { type: Number, default: null },
    requestId: requestIdField
  },
  { timestamps: true }
);

habitSchema.index({ spaceId: 1, userId: 1, createdAt: 1 });
habitSchema.index({ spaceId: 1, userId: 1, requestId: 1 }, { unique: true });

export const Habit = mongoose.model('Habit', habitSchema);
