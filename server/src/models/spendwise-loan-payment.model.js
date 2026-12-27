import mongoose from 'mongoose';
import { addRecordIndexes, amountField, dateField, ownerFields, requestIdField } from './spendwise-fields.js';

const spendwiseLoanPaymentSchema = new mongoose.Schema(
  {
    ...ownerFields,
    loanId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SpendwiseLoan',
      required: [true, 'Loan is required']
    },
    amount: amountField('Payment amount'),
    date: dateField('Payment date'),
    time: {
      type: String,
      required: [true, 'Payment time is required'],
      match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be formatted as HH:mm']
    },
    requestId: requestIdField
  },
  { timestamps: true }
);

addRecordIndexes(spendwiseLoanPaymentSchema);
spendwiseLoanPaymentSchema.index({ spaceId: 1, userId: 1, loanId: 1, date: -1 });

export const SpendwiseLoanPayment = mongoose.model('SpendwiseLoanPayment', spendwiseLoanPaymentSchema);
