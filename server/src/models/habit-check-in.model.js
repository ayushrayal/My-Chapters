import mongoose from 'mongoose';
import { CHECK_IN_RESULT_VALUES, MAX_HABIT_YEAR, MIN_HABIT_YEAR } from '../constants/habitflow.js';
import { dateField, ownerFields } from './spendwise-fields.js';

/**
 * The result of one habit on one day of the user's own calendar. `year` is the tracking period it
 * belongs to. Days without a check-in are not stored, and streaks and totals never are.
 * A saved check-in is permanent, so its result and reason are immutable.
 */
const habitCheckInSchema = new mongoose.Schema(
  {
    ...ownerFields,
    habitId: { type: mongoose.Schema.Types.ObjectId, ref: 'Habit', required: [true, 'Habit is required'] },
    year: { type: Number, required: [true, 'Year is required'], min: MIN_HABIT_YEAR, max: MAX_HABIT_YEAR },
    date: dateField('Date'),
    result: {
      type: String,
      required: [true, 'Result is required'],
      immutable: true,
      enum: { values: CHECK_IN_RESULT_VALUES, message: 'Invalid result: {VALUE}' }
    },
    reason: {
      type: String,
      immutable: true,
      trim: true,
      maxlength: [500, 'Reason cannot exceed 500 characters'],
      default: ''
    }
  },
  { timestamps: true }
);

// One check-in per habit per date, whatever happens at the same moment
habitCheckInSchema.index({ habitId: 1, date: 1 }, { unique: true });
habitCheckInSchema.index({ spaceId: 1, userId: 1, year: 1 });

export const HabitCheckIn = mongoose.model('HabitCheckIn', habitCheckInSchema);
