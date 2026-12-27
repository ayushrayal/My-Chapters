import mongoose from 'mongoose';
import {
  addRecordIndexes,
  amountField,
  dateField,
  noteField,
  ownerFields,
  requestIdField
} from './spendwise-fields.js';

const spendwiseExpenseSchema = new mongoose.Schema(
  {
    ...ownerFields,
    amount: amountField(),
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SpendwiseCategory',
      required: [true, 'Category is required']
    },
    date: dateField(),
    note: noteField,
    requestId: requestIdField
  },
  { timestamps: true }
);

addRecordIndexes(spendwiseExpenseSchema);
spendwiseExpenseSchema.index({ spaceId: 1, userId: 1, categoryId: 1 });

export const SpendwiseExpense = mongoose.model('SpendwiseExpense', spendwiseExpenseSchema);
