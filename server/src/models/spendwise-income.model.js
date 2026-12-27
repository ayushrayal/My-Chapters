import mongoose from 'mongoose';
import {
  addRecordIndexes,
  amountField,
  dateField,
  noteField,
  ownerFields,
  requestIdField
} from './spendwise-fields.js';

const spendwiseIncomeSchema = new mongoose.Schema(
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

addRecordIndexes(spendwiseIncomeSchema);
spendwiseIncomeSchema.index({ spaceId: 1, userId: 1, categoryId: 1 });

export const SpendwiseIncome = mongoose.model('SpendwiseIncome', spendwiseIncomeSchema);
