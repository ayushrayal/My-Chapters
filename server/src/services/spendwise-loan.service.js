import { LOAN_STATUS } from '../constants/spendwise.js';
import { SpendwiseLoan } from '../models/spendwise-loan.model.js';
import { SpendwiseLoanPayment } from '../models/spendwise-loan-payment.model.js';
import { AppError } from '../utils/app-error.js';
import { firstDueMonth, roundMoney, summarizeLoan } from '../utils/spendwise-calculations.js';
import { assertNotFuture, createOnce, sumAmounts } from './spendwise-shared.js';

const formatLoan = (loan, payments, today) => ({
  id: loan._id.toString(),
  name: loan.name,
  totalAmount: loan.totalAmount,
  dueDay: loan.dueDay,
  createdAt: loan.createdAt,
  ...summarizeLoan(loan, payments, today)
});

const formatPayment = (payment) => ({
  id: payment._id.toString(),
  loanId: payment.loanId.toString(),
  amount: payment.amount,
  date: payment.date,
  time: payment.time
});

const tooMuch = (field, message) => AppError.badRequest('Validation failed', [{ field, message }]);

export class SpendwiseLoanService {
  /** Every loan with its derived balance, active loans first by next due date. */
  static async list(scope, today) {
    const [loans, payments] = await Promise.all([
      SpendwiseLoan.find(scope).sort({ createdAt: 1 }).lean(),
      SpendwiseLoanPayment.find(scope).select('loanId amount date time').lean()
    ]);
    const paymentsByLoan = new Map(loans.map((loan) => [loan._id.toString(), []]));
    for (const payment of payments) paymentsByLoan.get(payment.loanId.toString())?.push(payment);

    const items = loans
      .map((loan) => formatLoan(loan, paymentsByLoan.get(loan._id.toString()), today))
      .sort((a, b) => (a.nextDueDate || '9999').localeCompare(b.nextDueDate || '9999'));
    const add = (field) => roundMoney(items.reduce((sum, loan) => sum + loan[field], 0));
    const completedCount = items.filter((loan) => loan.status === LOAN_STATUS.COMPLETED).length;

    return {
      loans: items,
      summary: {
        totalBorrowed: add('totalAmount'),
        totalPaid: add('totalPaid'),
        totalOutstanding: add('remaining'),
        activeCount: items.length - completedCount,
        completedCount
      }
    };
  }

  static async findLoan(scope, id) {
    const loan = await SpendwiseLoan.findOne({ ...scope, _id: id });
    if (!loan) throw AppError.notFound('Loan not found');
    return loan;
  }

  static async getOne(scope, loan, today) {
    const payments = await SpendwiseLoanPayment.find({ ...scope, loanId: loan._id }).lean();
    return formatLoan(loan, payments, today);
  }

  static async create(scope, values, today) {
    const loan = await createOnce(SpendwiseLoan, scope, { ...values, firstDueMonth: firstDueMonth(today, values.dueDay) });
    return SpendwiseLoanService.getOne(scope, loan, today);
  }

  static async update(scope, id, values, today) {
    const loan = await SpendwiseLoanService.findLoan(scope, id);
    if (values.totalAmount !== undefined) {
      const paid = await sumAmounts(SpendwiseLoanPayment, { ...scope, loanId: loan._id });
      if (values.totalAmount < paid) {
        throw tooMuch('totalAmount', `Total cannot be less than the ${paid} already paid`);
      }
    }
    loan.set(values);
    await loan.save();
    return SpendwiseLoanService.getOne(scope, loan, today);
  }

  /** Deletes a loan together with its payments. */
  static async remove(scope, id) {
    const loan = await SpendwiseLoanService.findLoan(scope, id);
    // Payments first: if the second step fails the loan is still there and can be deleted again
    const { deletedCount } = await SpendwiseLoanPayment.deleteMany({ ...scope, loanId: loan._id });
    await SpendwiseLoan.deleteOne({ ...scope, _id: loan._id });
    return { id, deletedPayments: deletedCount };
  }

  static async listPayments(scope, id) {
    const loan = await SpendwiseLoanService.findLoan(scope, id);
    const payments = await SpendwiseLoanPayment.find({ ...scope, loanId: loan._id })
      .sort({ date: -1, time: -1, createdAt: -1 })
      .lean();
    return payments.map(formatPayment);
  }

  /** Records what was actually paid. It can be any amount up to the outstanding balance. */
  static async addPayment(scope, id, values, today) {
    assertNotFuture(values.date, today);
    const loan = await SpendwiseLoanService.findLoan(scope, id);
    const loanMatch = { ...scope, loanId: loan._id };

    const alreadySaved = values.requestId
      ? await SpendwiseLoanPayment.findOne({ ...loanMatch, requestId: values.requestId })
      : null;
    let payment = alreadySaved;
    if (!payment) {
      const paid = await sumAmounts(SpendwiseLoanPayment, loanMatch);
      const remaining = roundMoney(loan.totalAmount - paid);
      if (remaining <= 0) throw AppError.badRequest('This loan is already fully paid');
      if (values.amount > remaining) {
        throw tooMuch('amount', `Payment cannot be more than the outstanding balance of ${remaining}`);
      }
      payment = await createOnce(SpendwiseLoanPayment, scope, { ...values, loanId: loan._id });

      // Two payments saved at the same moment could together exceed the balance: undo this one
      const paidNow = await sumAmounts(SpendwiseLoanPayment, loanMatch);
      if (paidNow > loan.totalAmount) {
        await SpendwiseLoanPayment.deleteOne({ ...scope, _id: payment._id });
        throw AppError.conflict('Another payment was just recorded for this loan. Check the balance and try again.');
      }
    }
    return { payment: formatPayment(payment), loan: await SpendwiseLoanService.getOne(scope, loan, today) };
  }

  static async removePayment(scope, id, paymentId, today) {
    const loan = await SpendwiseLoanService.findLoan(scope, id);
    const deleted = await SpendwiseLoanPayment.findOneAndDelete({ ...scope, loanId: loan._id, _id: paymentId });
    if (!deleted) throw AppError.notFound('Payment not found');
    return SpendwiseLoanService.getOne(scope, loan, today);
  }
}
