import { SpendwiseCategory } from '../models/spendwise-category.model.js';
import { SpendwiseExpense } from '../models/spendwise-expense.model.js';
import { SpendwiseIncome } from '../models/spendwise-income.model.js';
import { SpendwiseLoan } from '../models/spendwise-loan.model.js';
import { SpendwiseLoanPayment } from '../models/spendwise-loan-payment.model.js';
import { SpendwiseSalaryRecord } from '../models/spendwise-salary-record.model.js';
import { SpendwiseSaving } from '../models/spendwise-saving.model.js';
import { calculateBalance, summarizeBudgets } from '../utils/spendwise-calculations.js';
import { SpendwiseBudgetService } from './spendwise-budget.service.js';
import { expenseService } from './spendwise-entry.service.js';
import { SpendwiseLoanService } from './spendwise-loan.service.js';
import { SpendwiseSalaryService } from './spendwise-salary.service.js';
import { sumAmounts } from './spendwise-shared.js';

const RECENT_LIMIT = 8;

export class SpendwiseDashboardService {
  /** Everything is derived from the records on each request; no total is stored. */
  static async getDashboard(scope, today) {
    const [salary, loans] = await Promise.all([
      SpendwiseSalaryService.getOverview(scope, today),
      SpendwiseLoanService.list(scope, today)
    ]);
    const cycleStart = salary.currentCycle?.startDate || null;

    const [income, expenses, savings, loanPayments, topCategories, recentTransactions, categories] = await Promise.all([
      SpendwiseDashboardService.totals(SpendwiseIncome, scope, cycleStart),
      SpendwiseDashboardService.totals(SpendwiseExpense, scope, cycleStart),
      SpendwiseDashboardService.totals(SpendwiseSaving, scope, cycleStart),
      SpendwiseDashboardService.totals(SpendwiseLoanPayment, scope, cycleStart),
      expenseService.totalsByCategory(scope, cycleStart ? { ...scope, date: { $gte: cycleStart } } : scope),
      SpendwiseDashboardService.recentTransactions(scope),
      SpendwiseBudgetService.categories(scope)
    ]);

    const summary = (period, salaryAmount) => {
      const parts = {
        salary: salaryAmount,
        income: income[period],
        expenses: expenses[period],
        savings: savings[period],
        loanPayments: loanPayments[period]
      };
      return { ...parts, balance: calculateBalance(parts) };
    };

    return {
      today,
      // null until the first salary is confirmed, because a cycle starts on a receipt date
      cycle: salary.currentCycle && summary('cycle', salary.currentCycle.amount),
      allTime: summary('allTime', salary.totalReceived),
      salary: {
        isConfigured: Boolean(salary.config),
        monthlyAmount: salary.config?.monthlyAmount ?? null,
        currentCycle: salary.currentCycle,
        nextExpectedDate: salary.nextExpectedDate,
        daysUntilExpected: salary.daysUntilExpected
      },
      // Budgets follow the salary cycle, so there is no usage before the first one
      budgets: cycleStart && summarizeBudgets({ categories, totals: topCategories, loanPayments: loanPayments.cycle }),
      topCategories: topCategories.slice(0, 5),
      recentTransactions,
      loans: loans.summary,
      reminders: loans.loans.filter((loan) => loan.hasReminder)
    };
  }

  /** Totals for all time and for the current cycle. */
  static async totals(Model, scope, cycleStart) {
    const [allTime, cycle] = await Promise.all([
      sumAmounts(Model, scope),
      cycleStart ? sumAmounts(Model, { ...scope, date: { $gte: cycleStart } }) : 0
    ]);
    return { allTime, cycle };
  }

  /** Newest records of every kind, merged. */
  static async recentTransactions(scope) {
    const newest = (Model) => Model.find(scope).sort({ date: -1, createdAt: -1 }).limit(RECENT_LIMIT).lean();
    const [salaries, income, expenses, savings, payments, categories, loans] = await Promise.all([
      SpendwiseSalaryRecord.find(scope).sort({ receivedDate: -1 }).limit(RECENT_LIMIT).lean(),
      newest(SpendwiseIncome),
      newest(SpendwiseExpense),
      newest(SpendwiseSaving),
      newest(SpendwiseLoanPayment),
      SpendwiseCategory.find(scope).select('name').lean(),
      SpendwiseLoan.find(scope).select('name').lean()
    ]);
    const nameById = new Map([...categories, ...loans].map((doc) => [doc._id.toString(), doc.name]));
    const nameOf = (id) => nameById.get(id?.toString()) || 'Other';
    const row = (type, label, date) => (doc) => ({
      id: `${type}-${doc._id}`,
      type,
      label: label(doc),
      note: doc.note || '',
      amount: doc.amount,
      date: date ? date(doc) : doc.date,
      createdAt: doc.createdAt
    });

    return [
      ...salaries.map(row('SALARY', () => 'Salary', (doc) => doc.receivedDate)),
      ...income.map(row('INCOME', (doc) => nameOf(doc.categoryId))),
      ...expenses.map(row('EXPENSE', (doc) => nameOf(doc.categoryId))),
      ...savings.map(row('SAVING', () => 'Savings')),
      ...payments.map(row('LOAN_PAYMENT', (doc) => nameOf(doc.loanId)))
    ]
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
      .slice(0, RECENT_LIMIT);
  }
}
