import mongoose from 'mongoose';
import { amountField, dateField, dayOfMonthField, ownerFields } from './spendwise-fields.js';

const spendwiseSalaryConfigSchema = new mongoose.Schema(
  {
    ...ownerFields,
    monthlyAmount: amountField('Monthly salary'),
    expectedDay: dayOfMonthField('Expected salary day'),
    // Every change of the monthly amount, oldest first. Received salaries keep their own amount.
    amountHistory: [{ _id: false, amount: amountField(), changedOn: dateField() }]
  },
  { timestamps: true }
);

spendwiseSalaryConfigSchema.index({ spaceId: 1, userId: 1 }, { unique: true });

export const SpendwiseSalaryConfig = mongoose.model('SpendwiseSalaryConfig', spendwiseSalaryConfigSchema);
