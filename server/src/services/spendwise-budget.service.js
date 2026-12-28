import { SPENDWISE_CATEGORY_TYPE } from '../constants/spendwise.js';
import { SpendwiseCategory } from '../models/spendwise-category.model.js';
import { SpendwiseLoanPayment } from '../models/spendwise-loan-payment.model.js';
import { AppError } from '../utils/app-error.js';
import { summarizeBudgets } from '../utils/spendwise-calculations.js';
import { SpendwiseCategoryService } from './spendwise-category.service.js';
import { expenseService } from './spendwise-entry.service.js';
import { SpendwiseSalaryService } from './spendwise-salary.service.js';
import { sumAmounts } from './spendwise-shared.js';

export class SpendwiseBudgetService {
  /** Expense categories with their budgets, always including "Other". */
  static async categories(scope) {
    await SpendwiseCategoryService.ensureOther(scope, SPENDWISE_CATEGORY_TYPE.EXPENSE);
    return SpendwiseCategory.find({ ...scope, type: SPENDWISE_CATEGORY_TYPE.EXPENSE }).lean();
  }

  /** Budgets of one salary cycle, current or closed, worked out from that cycle's own records. */
  static async getForCycle(scope, recordId, today) {
    const { cycles } = await SpendwiseSalaryService.getOverview(scope, today);
    const cycle = cycles.find((item) => item.recordId === recordId);
    if (!cycle) throw AppError.notFound('Salary record not found');

    const match = { ...scope, date: { $gte: cycle.startDate, ...(cycle.endDate && { $lte: cycle.endDate }) } };
    const [categories, totals, loanPayments] = await Promise.all([
      SpendwiseBudgetService.categories(scope),
      expenseService.totalsByCategory(scope, match),
      sumAmounts(SpendwiseLoanPayment, match)
    ]);
    return {
      startDate: cycle.startDate,
      endDate: cycle.endDate,
      ...summarizeBudgets({ categories, totals, loanPayments, endDate: cycle.endDate })
    };
  }
}
