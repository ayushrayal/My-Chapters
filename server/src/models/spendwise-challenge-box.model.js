import mongoose from 'mongoose';
import { CHALLENGE_BOXES } from '../constants/spendwise.js';
import { ownerFields } from './spendwise-fields.js';

/**
 * A completed box of the 365-Day Savings Challenge. Boxes that are still open are not stored, and
 * neither are totals. A completed box is permanent, so nothing in it can change.
 *
 * Separate from SpendwiseSaving on purpose: the challenge is no part of the balance.
 */
const spendwiseChallengeBoxSchema = new mongoose.Schema({
  ...ownerFields,
  year: { type: Number, required: [true, 'Year is required'], immutable: true },
  number: {
    type: Number,
    required: [true, 'Box number is required'],
    immutable: true,
    min: [1, 'Box number must be between 1 and 365'],
    max: [CHALLENGE_BOXES, 'Box number must be between 1 and 365'],
    validate: { validator: Number.isInteger, message: 'Box number must be a whole number' }
  },
  // In rupees. Always the number of the box.
  amount: {
    type: Number,
    required: [true, 'Amount is required'],
    immutable: true,
    validate: {
      validator(amount) {
        return amount === this.number;
      },
      message: 'The amount of a box is its number'
    }
  },
  completedAt: { type: Date, required: true, immutable: true, default: () => new Date() }
});

// Every box once per year, whatever happens at the same moment
spendwiseChallengeBoxSchema.index({ spaceId: 1, userId: 1, year: 1, number: 1 }, { unique: true });

export const SpendwiseChallengeBox = mongoose.model('SpendwiseChallengeBox', spendwiseChallengeBoxSchema);
