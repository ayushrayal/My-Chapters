import { SPENDWISE_CATEGORY_TYPE, SPENDWISE_SYSTEM_CATEGORY } from '../constants/spendwise.js';
import { SpendwiseCategory } from '../models/spendwise-category.model.js';
import { SpendwiseExpense } from '../models/spendwise-expense.model.js';
import { SpendwiseIncome } from '../models/spendwise-income.model.js';
import { AppError } from '../utils/app-error.js';
import { isDuplicateKey } from './spendwise-shared.js';

const recordModel = (type) => (type === SPENDWISE_CATEGORY_TYPE.INCOME ? SpendwiseIncome : SpendwiseExpense);
const DUPLICATE_MESSAGE = 'A category with this name already exists';

const fieldError = (field, message) => AppError.badRequest('Validation failed', [{ field, message }]);
const BUDGET_REQUIRED = 'Budget amount is required';

const format = (doc, itemCount = 0) => ({
  id: doc._id.toString(),
  type: doc.type,
  name: doc.name,
  isSystem: Boolean(doc.isSystem),
  itemCount,
  ...(doc.type === SPENDWISE_CATEGORY_TYPE.EXPENSE && { budget: doc.budget ?? null })
});

/** Sets the budget and remembers the change. Only the last change of a day is kept. */
function setBudget(category, amount, today) {
  if (amount === category.budget) return;
  category.budget = amount;
  const last = category.budgetHistory.at(-1);
  if (last?.changedOn === today) last.amount = amount;
  else category.budgetHistory.push({ amount, changedOn: today });
}

export class SpendwiseCategoryService {
  /** The default "Other" category, created the first time it is needed. */
  static async ensureOther(scope, type) {
    const key = { ...scope, type, nameNormalized: SPENDWISE_SYSTEM_CATEGORY.NAME_NORMALIZED };
    const existing = await SpendwiseCategory.findOne(key).lean();
    if (existing) return existing;
    try {
      const created = await SpendwiseCategory.create({ ...key, name: SPENDWISE_SYSTEM_CATEGORY.NAME, isSystem: true });
      return created.toObject();
    } catch (error) {
      if (isDuplicateKey(error)) return SpendwiseCategory.findOne(key).lean(); // created by a parallel request
      throw error;
    }
  }

  static async list(scope, type) {
    await SpendwiseCategoryService.ensureOther(scope, type);
    const [categories, counts] = await Promise.all([
      SpendwiseCategory.find({ ...scope, type }).lean(),
      recordModel(type).aggregate([{ $match: scope }, { $group: { _id: '$categoryId', count: { $sum: 1 } } }])
    ]);
    const countById = new Map(counts.map((row) => [String(row._id), row.count]));
    return categories
      .map((category) => format(category, countById.get(category._id.toString())))
      .sort((a, b) => Number(a.isSystem) - Number(b.isSystem) || a.name.localeCompare(b.name));
  }

  /** Checks that a category belongs to this user and type; falls back to "Other" when none is given. */
  static async resolve(scope, type, categoryId) {
    if (!categoryId) return SpendwiseCategoryService.ensureOther(scope, type);
    const category = await SpendwiseCategory.findOne({ ...scope, type, _id: categoryId }).lean();
    if (!category) {
      throw AppError.badRequest('Validation failed', [{ field: 'categoryId', message: 'Category not found' }]);
    }
    return category;
  }

  /** Every new expense category needs a budget. Income categories have none. */
  static async create(scope, type, { name, budget }, today) {
    const isExpense = type === SPENDWISE_CATEGORY_TYPE.EXPENSE;
    if (isExpense && budget === undefined) throw fieldError('budget', BUDGET_REQUIRED);
    if (name.toLowerCase() === SPENDWISE_SYSTEM_CATEGORY.NAME_NORMALIZED) throw AppError.conflict(DUPLICATE_MESSAGE);
    const category = new SpendwiseCategory({ ...scope, type, name, nameNormalized: name.toLowerCase() });
    if (isExpense) setBudget(category, budget, today);
    try {
      return format(await category.save());
    } catch (error) {
      throw isDuplicateKey(error) ? AppError.conflict(DUPLICATE_MESSAGE) : error;
    }
  }

  static async find(scope, type, id) {
    const category = await SpendwiseCategory.findOne({ ...scope, type, _id: id });
    if (!category) throw AppError.notFound('Category not found');
    return category;
  }

  /** Changes the name, the budget or both. "Other" keeps its name, but its budget can be set. */
  static async update(scope, type, id, { name, budget }, today) {
    const category = await SpendwiseCategoryService.find(scope, type, id);
    if (name !== undefined && name !== category.name) {
      if (category.isSystem) throw AppError.badRequest('The Other category cannot be renamed');
      category.name = name;
      category.nameNormalized = name.toLowerCase();
    }
    if (type === SPENDWISE_CATEGORY_TYPE.EXPENSE) {
      if (budget !== undefined) setBudget(category, budget, today);
      // A category from before budgets existed must get one with its first change
      if (!category.budget) throw fieldError('budget', BUDGET_REQUIRED);
    }
    try {
      await category.save();
    } catch (error) {
      throw isDuplicateKey(error) ? AppError.conflict(DUPLICATE_MESSAGE) : error;
    }
    return format(category, await recordModel(type).countDocuments({ ...scope, categoryId: category._id }));
  }

  /** Records are moved to "Other" first, so deleting a category never loses a record. */
  static async remove(scope, type, id) {
    const category = await SpendwiseCategoryService.find(scope, type, id);
    if (category.isSystem) throw AppError.badRequest('The Other category cannot be deleted');
    const other = await SpendwiseCategoryService.ensureOther(scope, type);
    const { modifiedCount } = await recordModel(type).updateMany(
      { ...scope, categoryId: category._id },
      { $set: { categoryId: other._id } }
    );
    await SpendwiseCategory.deleteOne({ ...scope, _id: category._id });
    return { movedItems: modifiedCount };
  }
}
