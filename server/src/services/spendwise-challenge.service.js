import { CHALLENGE_BOXES, CHALLENGE_TOTAL } from '../constants/spendwise.js';
import { SpendwiseChallengeBox } from '../models/spendwise-challenge-box.model.js';
import { AppError } from '../utils/app-error.js';
import { isDuplicateKey } from './spendwise-shared.js';

const yearOf = (date) => Number(date.slice(0, 4));

/** The figures of a year, always counted from its completed boxes. */
export function summarizeChallenge(boxes) {
  const totalSaved = boxes.reduce((sum, box) => sum + box.amount, 0);
  return {
    totalSaved,
    completedCount: boxes.length,
    remainingCount: CHALLENGE_BOXES - boxes.length,
    remainingAmount: CHALLENGE_TOTAL - totalSaved,
    percentage: (boxes.length / CHALLENGE_BOXES) * 100
  };
}

export class SpendwiseChallengeService {
  /** The challenge of one year. A new year needs no setup: it simply has no completed boxes yet. */
  static async getYear(scope, requestedYear, today) {
    const currentYear = yearOf(today);
    const year = requestedYear ?? currentYear;
    if (year > currentYear) throw AppError.badRequest('Validation failed', [{ field: 'year', message: `${year} has not started yet` }]);

    const [boxes, first] = await Promise.all([
      SpendwiseChallengeBox.find({ ...scope, year }, { _id: 0, number: 1, amount: 1, completedAt: 1 }).sort({ number: 1 }).lean(),
      SpendwiseChallengeBox.findOne(scope, { year: 1 }).sort({ year: 1 }).lean()
    ]);
    return {
      year,
      currentYear,
      firstYear: Math.min(currentYear, first?.year ?? currentYear),
      canComplete: year === currentYear,
      boxes,
      summary: summarizeChallenge(boxes)
    };
  }

  /** Completes a box, once. The unique index decides, so this also holds for two clicks at the same moment. */
  static async completeBox(scope, { year, number }, today) {
    if (year !== yearOf(today)) throw AppError.forbidden(`Only the challenge of ${yearOf(today)} is open`);
    try {
      await SpendwiseChallengeBox.create({ ...scope, year, number, amount: number });
    } catch (error) {
      if (isDuplicateKey(error)) throw AppError.conflict(`Box ${number} is already completed`);
      throw error;
    }
    return SpendwiseChallengeService.getYear(scope, year, today);
  }
}
