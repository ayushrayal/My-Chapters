import mongoose from 'mongoose';
import { amountField, dayOfMonthField, ownerFields, requestIdField } from './spendwise-fields.js';

const spendwiseLoanSchema = new mongoose.Schema(
  {
    ...ownerFields,
    name: {
      type: String,
      required: [true, 'Loan name is required'],
      trim: true,
      maxlength: [80, 'Loan name cannot exceed 80 characters']
    },
    totalAmount: amountField('Total loan amount'),
    dueDay: dayOfMonthField('Monthly due date'),
    // Fixed when the loan is added (YYYY-MM). Paid and remaining amounts are derived from payments.
    firstDueMonth: { type: String, required: true, match: [/^\d{4}-\d{2}$/, 'Month must be formatted as YYYY-MM'] },
    requestId: requestIdField
  },
  { timestamps: true }
);

spendwiseLoanSchema.index({ spaceId: 1, userId: 1, createdAt: 1 });
spendwiseLoanSchema.index({ spaceId: 1, userId: 1, requestId: 1 }, { unique: true });

export const SpendwiseLoan = mongoose.model('SpendwiseLoan', spendwiseLoanSchema);
