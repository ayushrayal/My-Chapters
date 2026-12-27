import mongoose from 'mongoose';
import {
  addRecordIndexes,
  amountField,
  dateField,
  noteField,
  ownerFields,
  requestIdField
} from './spendwise-fields.js';

const spendwiseSavingSchema = new mongoose.Schema(
  {
    ...ownerFields,
    amount: amountField(),
    date: dateField(),
    note: noteField,
    requestId: requestIdField
  },
  { timestamps: true }
);

addRecordIndexes(spendwiseSavingSchema);

export const SpendwiseSaving = mongoose.model('SpendwiseSaving', spendwiseSavingSchema);
