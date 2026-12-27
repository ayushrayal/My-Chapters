import mongoose from 'mongoose';
import { amountField, dateField, ownerFields } from './spendwise-fields.js';

const spendwiseSalaryRecordSchema = new mongoose.Schema(
  {
    ...ownerFields,
    // Copied when salary is confirmed, so a later upgrade never changes past cycles
    amount: amountField('Salary amount'),
    receivedDate: dateField('Received date'),
    expectedDate: dateField('Expected date')
  },
  { timestamps: true }
);

// Salary can be confirmed only once per day; also serves newest-first reads
spendwiseSalaryRecordSchema.index({ spaceId: 1, userId: 1, receivedDate: -1 }, { unique: true });

export const SpendwiseSalaryRecord = mongoose.model('SpendwiseSalaryRecord', spendwiseSalaryRecordSchema);
