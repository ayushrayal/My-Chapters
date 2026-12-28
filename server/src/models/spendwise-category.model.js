import mongoose from 'mongoose';
import { SPENDWISE_CATEGORY_TYPE, SPENDWISE_CATEGORY_TYPE_VALUES } from '../constants/spendwise.js';
import { amountField, dateField, ownerFields } from './spendwise-fields.js';

const spendwiseCategorySchema = new mongoose.Schema(
  {
    ...ownerFields,
    type: {
      type: String,
      enum: { values: SPENDWISE_CATEGORY_TYPE_VALUES, message: 'Category type must be EXPENSE or INCOME' },
      required: [true, 'Category type is required']
    },
    name: {
      type: String,
      required: [true, 'Category name is required'],
      trim: true,
      maxlength: [60, 'Category name cannot exceed 60 characters']
    },
    nameNormalized: { type: String, required: true, trim: true, lowercase: true },
    isSystem: { type: Boolean, default: false },
    // Expense categories only: the limit for one salary cycle, carried forward until it is changed.
    // "Other" is created automatically, so it is the only one that can start without a budget.
    budget: {
      ...amountField('Budget amount'),
      required: [
        function needsBudget() {
          return this.type === SPENDWISE_CATEGORY_TYPE.EXPENSE && !this.isSystem;
        },
        'Budget amount is required'
      ]
    },
    // Every change of the budget, oldest first, so closed cycles keep the budget they ended with
    budgetHistory: [{ _id: false, amount: amountField('Budget amount'), changedOn: dateField() }]
  },
  { timestamps: true }
);

// Category names are unique per type within a Space
spendwiseCategorySchema.index({ spaceId: 1, userId: 1, type: 1, nameNormalized: 1 }, { unique: true });

export const SpendwiseCategory = mongoose.model('SpendwiseCategory', spendwiseCategorySchema);
