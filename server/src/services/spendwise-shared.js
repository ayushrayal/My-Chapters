import mongoose from 'mongoose';
import { AppError } from '../utils/app-error.js';
import { roundMoney } from '../utils/spendwise-calculations.js';

/**
 * The filter every SpendWise query starts from. ObjectIds, because aggregation pipelines do not
 * cast strings.
 * @param {{ id: string, spaceId: any }} user - req.user
 */
export function ownerScope(user) {
  return {
    spaceId: new mongoose.Types.ObjectId(user.spaceId),
    userId: new mongoose.Types.ObjectId(user.id)
  };
}

export const isDuplicateKey = (error) => error?.code === 11000;

/** Good Bits rule: records can be dated today or earlier, on the user's own calendar. */
export function assertNotFuture(date, today, field = 'date') {
  if (date !== undefined && date > today) {
    throw AppError.badRequest('Validation failed', [{ field, message: 'Future dates are not allowed' }]);
  }
}

/** Creates a record once per form submit: a repeated requestId returns the saved record. */
export async function createOnce(Model, scope, values) {
  try {
    return await Model.create({ ...values, ...scope });
  } catch (error) {
    if (isDuplicateKey(error) && values.requestId) {
      const existing = await Model.findOne({ ...scope, requestId: values.requestId });
      if (existing) return existing;
    }
    throw error;
  }
}

/** Sum of `amount` over the matched records. */
export async function sumAmounts(Model, match) {
  const [row] = await Model.aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: '$amount' } } }]);
  return roundMoney(row?.total);
}
