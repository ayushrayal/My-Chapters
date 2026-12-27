import { SPENDWISE_CATEGORY_TYPE, SPENDWISE_SYSTEM_CATEGORY } from '../constants/spendwise.js';
import { SpendwiseCategory } from '../models/spendwise-category.model.js';
import { SpendwiseExpense } from '../models/spendwise-expense.model.js';
import { SpendwiseIncome } from '../models/spendwise-income.model.js';
import { AppError } from '../utils/app-error.js';
import { isDuplicateKey } from './spendwise-shared.js';

const recordModel = (type) => (type === SPENDWISE_CATEGORY_TYPE.INCOME ? SpendwiseIncome : SpendwiseExpense);
const DUPLICATE_MESSAGE = 'A category with this name already exists';

const format = (doc, itemCount = 0) => ({
  id: doc._id.toString(),
  type: doc.type,
  name: doc.name,
  isSystem: Boolean(doc.isSystem),
  itemCount
});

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

  static async create(scope, type, name) {
    if (name.toLowerCase() === SPENDWISE_SYSTEM_CATEGORY.NAME_NORMALIZED) throw AppError.conflict(DUPLICATE_MESSAGE);
    try {
      return format(await SpendwiseCategory.create({ ...scope, type, name, nameNormalized: name.toLowerCase() }));
    } catch (error) {
      throw isDuplicateKey(error) ? AppError.conflict(DUPLICATE_MESSAGE) : error;
    }
  }

  static async findEditable(scope, type, id) {
    const category = await SpendwiseCategory.findOne({ ...scope, type, _id: id });
    if (!category) throw AppError.notFound('Category not found');
    if (category.isSystem) throw AppError.badRequest('The Other category cannot be changed or deleted');
    return category;
  }

  static async rename(scope, type, id, name) {
    const category = await SpendwiseCategoryService.findEditable(scope, type, id);
    category.name = name;
    category.nameNormalized = name.toLowerCase();
    try {
      await category.save();
    } catch (error) {
      throw isDuplicateKey(error) ? AppError.conflict(DUPLICATE_MESSAGE) : error;
    }
    return format(category, await recordModel(type).countDocuments({ ...scope, categoryId: category._id }));
  }

  /** Records are moved to "Other" first, so deleting a category never loses a record. */
  static async remove(scope, type, id) {
    const category = await SpendwiseCategoryService.findEditable(scope, type, id);
    const other = await SpendwiseCategoryService.ensureOther(scope, type);
    const { modifiedCount } = await recordModel(type).updateMany(
      { ...scope, categoryId: category._id },
      { $set: { categoryId: other._id } }
    );
    await SpendwiseCategory.deleteOne({ ...scope, _id: category._id });
    return { movedItems: modifiedCount };
  }
}
