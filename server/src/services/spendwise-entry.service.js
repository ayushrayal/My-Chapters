import { SPENDWISE_CATEGORY_TYPE, SPENDWISE_SYSTEM_CATEGORY } from '../constants/spendwise.js';
import { SpendwiseCategory } from '../models/spendwise-category.model.js';
import { SpendwiseExpense } from '../models/spendwise-expense.model.js';
import { SpendwiseIncome } from '../models/spendwise-income.model.js';
import { SpendwiseSaving } from '../models/spendwise-saving.model.js';
import { AppError } from '../utils/app-error.js';
import { monthOf, roundMoney } from '../utils/spendwise-calculations.js';
import { SpendwiseCategoryService } from './spendwise-category.service.js';
import { assertNotFuture, createOnce, sumAmounts } from './spendwise-shared.js';

/**
 * Add, list, edit and delete for one kind of dated record. Expenses, savings and additional
 * income follow the same rules; only expenses and income have categories.
 */
class SpendwiseEntryService {
  constructor(Model, label, categoryType = null) {
    this.Model = Model;
    this.label = label;
    this.categoryType = categoryType;
  }

  async format(scope, docs) {
    const base = (doc) => ({
      id: doc._id.toString(),
      amount: doc.amount,
      date: doc.date,
      note: doc.note || '',
      createdAt: doc.createdAt
    });
    if (!this.categoryType || docs.length === 0) return docs.map(base);
    const names = await this.categoryNames(scope);
    return docs.map((doc) => ({
      ...base(doc),
      category: {
        id: doc.categoryId.toString(),
        name: names.get(doc.categoryId.toString()) || SPENDWISE_SYSTEM_CATEGORY.NAME
      }
    }));
  }

  async categoryNames(scope) {
    const categories = await SpendwiseCategory.find({ ...scope, type: this.categoryType }).select('name').lean();
    return new Map(categories.map((category) => [category._id.toString(), category.name]));
  }

  async create(scope, { categoryId, ...values }, today) {
    assertNotFuture(values.date, today);
    if (this.categoryType) {
      values.categoryId = (await SpendwiseCategoryService.resolve(scope, this.categoryType, categoryId))._id;
    }
    const [entry] = await this.format(scope, [await createOnce(this.Model, scope, values)]);
    return entry;
  }

  /** One page of records, newest first, plus the total of everything that matches the filters. */
  async list(scope, { startDate, endDate, categoryId, page, limit }) {
    const period = { ...scope };
    if (startDate || endDate) {
      period.date = { ...(startDate && { $gte: startDate }), ...(endDate && { $lte: endDate }) };
    }
    const match = { ...period };
    if (this.categoryType && categoryId) {
      match.categoryId = (await SpendwiseCategoryService.resolve(scope, this.categoryType, categoryId))._id;
    }

    const [docs, count, total, byCategory] = await Promise.all([
      this.Model.find(match).sort({ date: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      this.Model.countDocuments(match),
      sumAmounts(this.Model, match),
      this.categoryType ? this.totalsByCategory(scope, period) : null
    ]);

    return {
      data: { items: await this.format(scope, docs), total, count, ...(byCategory && { byCategory }) },
      meta: { page, limit, total: count, totalPages: Math.max(1, Math.ceil(count / limit)) }
    };
  }

  /** Category totals, largest first. */
  async totalsByCategory(scope, match) {
    const [rows, names] = await Promise.all([
      this.Model.aggregate([
        { $match: match },
        { $group: { _id: '$categoryId', total: { $sum: '$amount' } } }
      ]),
      this.categoryNames(scope)
    ]);
    return rows
      .map((row) => ({
        id: row._id.toString(),
        name: names.get(row._id.toString()) || SPENDWISE_SYSTEM_CATEGORY.NAME,
        total: roundMoney(row.total)
      }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  }

  async totalsByMonth(scope) {
    const rows = await this.Model.aggregate([
      { $match: scope },
      { $group: { _id: '$date', total: { $sum: '$amount' } } }
    ]);
    const months = new Map();
    for (const row of rows) {
      const month = monthOf(row._id);
      months.set(month, roundMoney((months.get(month) || 0) + row.total));
    }
    return [...months].map(([month, total]) => ({ month, total })).sort((a, b) => a.month.localeCompare(b.month));
  }

  async update(scope, id, { categoryId, ...values }, today) {
    assertNotFuture(values.date, today);
    const entry = await this.Model.findOne({ ...scope, _id: id });
    if (!entry) throw AppError.notFound(`${this.label} not found`);
    if (this.categoryType && categoryId) {
      values.categoryId = (await SpendwiseCategoryService.resolve(scope, this.categoryType, categoryId))._id;
    }
    entry.set(values);
    await entry.save();
    const [formatted] = await this.format(scope, [entry]);
    return formatted;
  }

  async remove(scope, id) {
    const deleted = await this.Model.findOneAndDelete({ ...scope, _id: id });
    if (!deleted) throw AppError.notFound(`${this.label} not found`);
    return { id };
  }
}

export const expenseService = new SpendwiseEntryService(SpendwiseExpense, 'Expense', SPENDWISE_CATEGORY_TYPE.EXPENSE);
export const incomeService = new SpendwiseEntryService(SpendwiseIncome, 'Income', SPENDWISE_CATEGORY_TYPE.INCOME);
export const savingService = new SpendwiseEntryService(SpendwiseSaving, 'Saving');
