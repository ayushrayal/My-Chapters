import { SALARY_CLOSE_DAYS } from '../constants/spendwise.js';
import { SpendwiseSalaryConfig } from '../models/spendwise-salary-config.model.js';
import { SpendwiseSalaryRecord } from '../models/spendwise-salary-record.model.js';
import { AppError } from '../utils/app-error.js';
import {
  buildSalaryCycles,
  daysBetween,
  nextSalaryDate,
  resolveExpectedDate,
  roundMoney
} from '../utils/spendwise-calculations.js';
import { assertNotFuture, isDuplicateKey } from './spendwise-shared.js';

const fieldError = (field, message) => AppError.badRequest('Validation failed', [{ field, message }]);
const ALREADY_CONFIRMED = 'Salary is already confirmed for this date';

export class SpendwiseSalaryService {
  /** Salary settings, every cycle (newest first) and when the next salary is expected. */
  static async getOverview(scope, today) {
    const [config, records] = await Promise.all([
      SpendwiseSalaryConfig.findOne(scope).lean(),
      SpendwiseSalaryRecord.find(scope).sort({ receivedDate: -1 }).lean()
    ]);
    const cycles = buildSalaryCycles(records, today);

    let nextExpectedDate = null;
    if (config) {
      nextExpectedDate = records.length
        ? nextSalaryDate(records[0], config.expectedDay)
        : resolveExpectedDate(today, config.expectedDay);
    }

    return {
      config: config && {
        monthlyAmount: config.monthlyAmount,
        expectedDay: config.expectedDay,
        amountHistory: [...(config.amountHistory || [])].reverse()
      },
      currentCycle: cycles[0] || null,
      cycles,
      totalReceived: roundMoney(records.reduce((sum, record) => sum + record.amount, 0)),
      nextExpectedDate,
      daysUntilExpected: nextExpectedDate ? daysBetween(today, nextExpectedDate) : null
    };
  }

  /** Sets up salary, changes the expected day, or upgrades the monthly amount. */
  static async saveConfig(scope, { monthlyAmount, expectedDay }, today) {
    const config = (await SpendwiseSalaryConfig.findOne(scope)) || new SpendwiseSalaryConfig(scope);
    if (config.isNew && (monthlyAmount === undefined || expectedDay === undefined)) {
      throw AppError.badRequest('Set both your monthly salary and its expected date first');
    }
    if (monthlyAmount !== undefined && monthlyAmount !== config.monthlyAmount) {
      config.monthlyAmount = monthlyAmount;
      config.amountHistory.push({ amount: monthlyAmount, changedOn: today });
    }
    if (expectedDay !== undefined) config.expectedDay = expectedDay;
    await config.save();
    return SpendwiseSalaryService.getOverview(scope, today);
  }

  /** Rejects a second receipt on the same day, and asks before accepting one only days apart. */
  static async assertNotDuplicate(scope, receivedDate, { allowCloseDate, excludeId } = {}) {
    const others = await SpendwiseSalaryRecord.find({ ...scope, ...(excludeId && { _id: { $ne: excludeId } }) }).lean();
    if (others.some((record) => record.receivedDate === receivedDate)) throw AppError.conflict(ALREADY_CONFIRMED);
    const close = others.find((record) => Math.abs(daysBetween(record.receivedDate, receivedDate)) < SALARY_CLOSE_DAYS);
    if (close && !allowCloseDate) {
      const error = AppError.conflict(`You already confirmed a salary on ${close.receivedDate}`);
      error.errors = [{ field: 'allowCloseDate', message: `Salary was already confirmed on ${close.receivedDate}` }];
      throw error;
    }
  }

  static previousRecord(scope, receivedDate, excludeId) {
    return SpendwiseSalaryRecord.findOne({
      ...scope,
      receivedDate: { $lt: receivedDate },
      ...(excludeId && { _id: { $ne: excludeId } })
    })
      .sort({ receivedDate: -1 })
      .lean();
  }

  /** Records a received salary, which closes the current cycle and starts a new one. */
  static async confirm(scope, { receivedDate, amount, allowCloseDate }, today) {
    if (receivedDate > today) throw fieldError('receivedDate', 'Future dates are not allowed');
    const config = await SpendwiseSalaryConfig.findOne(scope).lean();
    if (!config) throw AppError.badRequest('Set your monthly salary first');
    await SpendwiseSalaryService.assertNotDuplicate(scope, receivedDate, { allowCloseDate });

    const previous = await SpendwiseSalaryService.previousRecord(scope, receivedDate);
    try {
      await SpendwiseSalaryRecord.create({
        ...scope,
        receivedDate,
        amount: amount ?? config.monthlyAmount,
        expectedDate: resolveExpectedDate(receivedDate, config.expectedDay, previous)
      });
    } catch (error) {
      throw isDuplicateKey(error) ? AppError.conflict(ALREADY_CONFIRMED) : error;
    }
    return SpendwiseSalaryService.getOverview(scope, today);
  }

  /** Corrects a receipt that was entered with the wrong date or amount. */
  static async updateRecord(scope, id, { receivedDate, amount }, today) {
    assertNotFuture(receivedDate, today, 'receivedDate');
    const record = await SpendwiseSalaryRecord.findOne({ ...scope, _id: id });
    if (!record) throw AppError.notFound('Salary record not found');

    if (amount !== undefined) record.amount = amount;
    if (receivedDate !== undefined && receivedDate !== record.receivedDate) {
      await SpendwiseSalaryService.assertNotDuplicate(scope, receivedDate, { allowCloseDate: true, excludeId: record._id });
      const config = await SpendwiseSalaryConfig.findOne(scope).lean();
      const previous = await SpendwiseSalaryService.previousRecord(scope, receivedDate, record._id);
      record.receivedDate = receivedDate;
      if (config) record.expectedDate = resolveExpectedDate(receivedDate, config.expectedDay, previous);
    }
    try {
      await record.save();
    } catch (error) {
      throw isDuplicateKey(error) ? AppError.conflict(ALREADY_CONFIRMED) : error;
    }
    return SpendwiseSalaryService.getOverview(scope, today);
  }

  static async deleteRecord(scope, id, today) {
    const deleted = await SpendwiseSalaryRecord.findOneAndDelete({ ...scope, _id: id });
    if (!deleted) throw AppError.notFound('Salary record not found');
    return SpendwiseSalaryService.getOverview(scope, today);
  }
}
