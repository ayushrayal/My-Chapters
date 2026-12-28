import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import {
  addDays,
  addMonths,
  budgetOn,
  buildSalaryCycles,
  calculateBalance,
  dayInMonth,
  firstDueMonth,
  nextSalaryDate,
  resolveExpectedDate,
  summarizeBudget,
  summarizeBudgets,
  summarizeLoan
} from '../src/utils/spendwise-calculations.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

// ---------------------------------------------------------------------------------------------
// Date rules, with fixed dates
// ---------------------------------------------------------------------------------------------

describe('SpendWise - Salary cycle rules', () => {
  const receipts = (...dates) =>
    dates.map(([receivedDate, amount = 50000, expectedDate = receivedDate], i) => ({ _id: `r${i}`, receivedDate, amount, expectedDate }));

  test('salary received on Jan 10 gives a cycle of Jan 10 to Feb 9', () => {
    const [cycle] = buildSalaryCycles(receipts(['2026-01-10']), '2026-01-20');
    assert.equal(cycle.startDate, '2026-01-10');
    assert.equal(cycle.plannedEndDate, '2026-02-09');
    assert.equal(cycle.isCurrent, true);
    assert.equal(cycle.isExtended, false);
  });

  test('an early salary on Feb 5 closes the previous cycle and starts the new one the same day', () => {
    const [current, previous] = buildSalaryCycles(receipts(['2026-01-10'], ['2026-02-05', 50000, '2026-02-10']), '2026-02-06');
    assert.equal(previous.closedOn, '2026-02-05');
    assert.equal(previous.endDate, '2026-02-04', 'Feb 5 belongs to the new cycle only');
    assert.equal(current.startDate, '2026-02-05');
    assert.equal(current.daysFromExpected, -5);
  });

  test('a late salary keeps the old cycle open until it is received', () => {
    const [open] = buildSalaryCycles(receipts(['2026-01-10']), '2026-02-13');
    assert.equal(open.isCurrent, true);
    assert.equal(open.isExtended, true);

    const [current, previous] = buildSalaryCycles(receipts(['2026-01-10'], ['2026-02-15', 50000, '2026-02-10']), '2026-02-15');
    assert.equal(previous.endDate, '2026-02-14');
    assert.equal(current.daysFromExpected, 5);
  });

  test('month ends are handled: Jan 31 runs to Feb 27, and day 31 falls on the last day', () => {
    assert.equal(buildSalaryCycles(receipts(['2026-01-31']), '2026-02-01')[0].plannedEndDate, '2026-02-27');
    assert.equal(dayInMonth('2026-02', 31), '2026-02-28');
    assert.equal(dayInMonth('2028-02', 31), '2028-02-29');
    assert.equal(addMonths('2026-12', 1), '2027-01');
    assert.equal(addMonths('2026-01', -1), '2025-12');
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  });

  test('the next expected date moves on after early, late and changed pay days', () => {
    assert.equal(nextSalaryDate({ expectedDate: '2026-02-10' }, 10), '2026-03-10');
    assert.equal(nextSalaryDate({ expectedDate: '2026-02-10' }, 25), '2026-02-25');
    assert.equal(nextSalaryDate({ expectedDate: '2026-01-31' }, 31), '2026-02-28');

    const previous = { expectedDate: '2026-01-10' };
    assert.equal(resolveExpectedDate('2026-02-05', 10, previous), '2026-02-10');
    assert.equal(resolveExpectedDate('2026-02-15', 10, previous), '2026-02-10');
    assert.equal(resolveExpectedDate('2026-01-14', 10, previous), '2026-01-10', 'second payout for the same month');
    assert.equal(resolveExpectedDate('2026-06-11', 10, previous), '2026-06-10', 'months that were not tracked are skipped');
    assert.equal(resolveExpectedDate('2026-01-30', 1), '2026-02-01', 'first receipt uses the nearest expected date');
  });
});

describe('SpendWise - Loan due and reminder rules', () => {
  const loan = { totalAmount: 20000, dueDay: 10, firstDueMonth: '2026-01' };
  const pay = (date, amount = 1000, time = '10:00') => ({ date, time, amount });
  const at = (today, ...payments) => summarizeLoan(loan, payments, today);

  test('the first due is this month only when its due day is still ahead', () => {
    assert.equal(firstDueMonth('2026-01-05', 10), '2026-01');
    assert.equal(firstDueMonth('2026-01-10', 10), '2026-01');
    assert.equal(firstDueMonth('2026-01-11', 10), '2026-02');
    assert.equal(firstDueMonth('2026-12-15', 10), '2027-01');
    assert.equal(firstDueMonth('2026-02-28', 31), '2026-02');
  });

  test('the reminder starts exactly 3 days before, and stays after the due date until payment', () => {
    assert.equal(at('2026-01-06').hasReminder, false);
    assert.equal(at('2026-01-07').status, 'DUE_SOON');
    assert.equal(at('2026-01-07').hasReminder, true);
    assert.equal(at('2026-01-10').status, 'DUE_TODAY');
    assert.equal(at('2026-01-11').status, 'OVERDUE');
    assert.equal(at('2026-01-29').hasReminder, true);
    assert.equal(at('2026-02-12').pendingMonths, 2);
    assert.equal(at('2026-02-12').nextDueDate, '2026-01-10', 'the oldest unpaid month is shown');
  });

  test('a payment removes that month and the next month gets its own reminder', () => {
    const paid = at('2026-01-08', pay('2026-01-08'));
    assert.equal(paid.hasReminder, false);
    assert.equal(paid.nextDueDate, '2026-02-10');
    assert.equal(at('2026-02-06', pay('2026-01-08')).hasReminder, false);
    assert.equal(at('2026-02-07', pay('2026-01-08')).hasReminder, true);
  });

  test('a late payment settles the missed month only', () => {
    const result = at('2026-02-08', pay('2026-02-08'));
    assert.equal(result.nextDueDate, '2026-02-10');
    assert.equal(result.hasReminder, true);
    assert.equal(at('2026-02-08', pay('2026-02-08'), pay('2026-02-08', 1000, '11:00')).nextDueDate, '2026-03-10');
  });

  test('a large or second payment in a month never skips or duplicates a later due', () => {
    assert.equal(at('2026-01-20', pay('2026-01-09', 15000)).nextDueDate, '2026-02-10');
    const extra = at('2026-01-20', pay('2026-01-09'), pay('2026-01-20'));
    assert.equal(extra.nextDueDate, '2026-02-10');
    assert.equal(extra.remaining, 18000);
  });

  test('a payment a few days before a due on the 1st counts for that due', () => {
    const early = { ...loan, dueDay: 1 };
    assert.equal(summarizeLoan(early, [pay('2026-01-01'), pay('2026-01-29')], '2026-01-30').nextDueDate, '2026-03-01');
    assert.equal(summarizeLoan(early, [pay('2026-01-01'), pay('2026-01-15')], '2026-01-30').nextDueDate, '2026-02-01');
  });

  test('a due day of 31 falls on the last day of shorter months', () => {
    assert.equal(summarizeLoan({ ...loan, dueDay: 31 }, [pay('2026-01-31')], '2026-02-26').nextDueDate, '2026-02-28');
  });

  test('a fully paid loan is completed and has no due date or reminder', () => {
    const done = at('2026-06-10', pay('2026-01-10', 19999.7), pay('2026-02-10', 0.3));
    assert.equal(done.status, 'COMPLETED');
    assert.equal(done.remaining, 0);
    assert.equal(done.nextDueDate, null);
    assert.equal(done.hasReminder, false);
  });
});

test('SpendWise - balance formula subtracts loan payments once', () => {
  assert.equal(calculateBalance({ salary: 50000, income: 5000, expenses: 12000.1, savings: 3000.2, loanPayments: 4000 }), 35999.7);
});

describe('SpendWise - Budget rules', () => {
  const usage = (budget, spent) => {
    const row = summarizeBudget(budget, spent);
    return [row.usage, row.remaining, row.status];
  };

  test('usage, remaining amount and status follow the spending and are never capped', () => {
    assert.deepEqual(usage(7000, 3500), [50, 3500, 'NORMAL']);
    assert.deepEqual(usage(1000, 799.9), [79.99, 200.1, 'NORMAL']);
    assert.deepEqual(usage(1000, 800), [80, 200, 'WARNING']);
    assert.deepEqual(usage(2000, 2000), [100, 0, 'FULL']);
    assert.deepEqual(usage(3000, 3300), [110, -300, 'OVER']);
    assert.deepEqual(usage(7000, 8000), [114.29, -1000, 'OVER']);
    assert.deepEqual(usage(100, 1000), [1000, -900, 'OVER']);
    assert.deepEqual(usage(undefined, 50), [null, null, 'NOT_SET']);
  });

  test('rounding never makes a budget look full before it is, or hides that it is exceeded', () => {
    assert.deepEqual(usage(1000000, 999999.99), [99.99, 0.01, 'WARNING']);
    assert.deepEqual(usage(1000000, 1000000.01), [100.01, -0.01, 'OVER']);
  });

  test('EMI usage is measured against a fixed 5,000 for each cycle', () => {
    const emi = (loanPayments) => {
      const row = summarizeBudgets({ categories: [], totals: [], loanPayments }).emi;
      return [row.budget, row.usage, row.remaining, row.status];
    };
    assert.deepEqual(emi(0), [5000, 0, 5000, 'NORMAL']);
    assert.deepEqual(emi(2500), [5000, 50, 2500, 'NORMAL']);
    assert.deepEqual(emi(5000), [5000, 100, 0, 'FULL']);
    assert.deepEqual(emi(5500), [5000, 110, -500, 'OVER']);
    assert.deepEqual(emi(6000), [5000, 120, -1000, 'OVER']);
  });

  test('a closed cycle keeps the budget it ended with', () => {
    const category = { budgetHistory: [{ amount: 7000, changedOn: '2026-12-10' }, { amount: 9000, changedOn: '2027-01-10' }] };
    assert.equal(budgetOn(category, '2026-12-09'), null);
    assert.equal(budgetOn(category, '2027-01-09'), 7000);
    assert.equal(budgetOn(category, '2027-01-10'), 9000);
    assert.equal(budgetOn({}, '2027-01-10'), null, 'categories from before budgets existed');
  });
});

// ---------------------------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------------------------

async function signUp(username) {
  const bypass = (req) => req.set('x-bypass-test-ratelimit', 'true');
  await bypass(request(app).post('/api/auth/signup')).send({
    username,
    email: `${username}@example.com`,
    password: 'SecurePass123',
    spaceName: `${username} space`,
    accessCode: env.ACCESS_CODE
  });
  const signin = await bypass(request(app).post('/api/auth/signin')).send({ identifier: username, password: 'SecurePass123' });
  return signin.headers['set-cookie'][0].split(';')[0];
}

describe('SpendWise - API', () => {
  const today = new Date().toISOString().slice(0, 10);
  const day = (offset) => addDays(today, offset);
  let cookie;

  const call = async (method, path, body, { as = cookie, status } = {}) => {
    const req = request(app)[method](`/api/spendwise${path}`).query({ clientDate: today }).set('Cookie', as);
    const res = await (body === undefined ? req : req.send(body));
    if (status) assert.equal(res.status, status, JSON.stringify(res.body));
    return res.body;
  };
  const ok = async (method, path, body, options) => {
    const res = await call(method, path, body, options);
    assert.equal(res.success, true, JSON.stringify(res));
    return res.data;
  };
  const dashboard = (options) => ok('get', '/dashboard', undefined, options);
  const setSalary = (monthlyAmount = 50000, expectedDay = Number(today.slice(8))) =>
    ok('put', '/salary/config', { monthlyAmount, expectedDay });

  before(async () => {
    await setupTestDatabase();
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  });
  after(teardownTestDatabase);
  beforeEach(async () => {
    await clearTestDatabase();
    cookie = await signUp('spender');
  });

  test('a new account has no figures, and every route needs a session', async () => {
    const data = await dashboard();
    assert.equal(data.cycle, null);
    assert.deepEqual(data.allTime, { salary: 0, income: 0, expenses: 0, savings: 0, loanPayments: 0, balance: 0 });
    assert.deepEqual(data.recentTransactions, []);
    assert.deepEqual(data.reminders, []);
    for (const path of ['/dashboard', '/salary', '/expenses', '/savings', '/income', '/loans', '/categories/expense']) {
      assert.equal((await request(app).get(`/api/spendwise${path}`)).status, 401);
    }
  });

  test('salary is counted only after it is confirmed, on the date it arrived', async () => {
    await call('post', '/salary/records', { receivedDate: today }, { status: 400 });
    await setSalary();
    assert.equal((await dashboard()).allTime.salary, 0);

    await call('post', '/salary/records', { receivedDate: day(1) }, { status: 400 });
    const data = await ok('post', '/salary/records', { receivedDate: day(-2) });
    assert.equal(data.currentCycle.startDate, day(-2));
    assert.equal(data.currentCycle.amount, 50000);
    assert.equal((await dashboard()).cycle.salary, 50000);
  });

  test('the same salary cannot be confirmed twice by accident', async () => {
    await setSalary();
    await ok('post', '/salary/records', { receivedDate: day(-3) });
    await call('post', '/salary/records', { receivedDate: day(-3) }, { status: 409 });
    const close = await call('post', '/salary/records', { receivedDate: day(-1) }, { status: 409 });
    assert.equal(close.errors[0].field, 'allowCloseDate');
    const data = await ok('post', '/salary/records', { receivedDate: day(-1), allowCloseDate: true });
    assert.equal(data.cycles.length, 2);
  });

  test('upgrading salary keeps the amounts of earlier cycles', async () => {
    await setSalary(50000);
    await ok('post', '/salary/records', { receivedDate: day(-31) });
    await ok('put', '/salary/config', { monthlyAmount: 60000 });
    const data = await ok('post', '/salary/records', { receivedDate: today });
    assert.deepEqual(data.cycles.map((cycle) => cycle.amount), [60000, 50000]);
    assert.deepEqual(data.config.amountHistory.map((change) => change.amount), [60000, 50000]);
    assert.equal(data.totalReceived, 110000);
    assert.equal(data.cycles[1].endDate, day(-1));
  });

  test('a salary record can be corrected and deleted', async () => {
    await setSalary();
    const { currentCycle } = await ok('post', '/salary/records', { receivedDate: day(-5) });
    const path = `/salary/records/${currentCycle.recordId}`;
    const fixed = await ok('patch', path, { receivedDate: day(-4), amount: 48000.5 });
    assert.equal(fixed.currentCycle.startDate, day(-4));
    assert.equal(fixed.currentCycle.amount, 48000.5);
    assert.equal((await ok('delete', path)).currentCycle, null);
  });

  test('expenses: add, edit, delete, categories, filters and totals', async () => {
    const food = await ok('post', '/categories/expense', { name: 'Food', budget: 2000 });
    await call('post', '/categories/expense', { name: ' food ', budget: 100 }, { status: 409 });
    await call('post', '/categories/expense', { name: 'Other', budget: 100 }, { status: 409 });

    const other = await ok('post', '/expenses', { amount: 100.1, date: today });
    assert.equal(other.category.name, 'Other', 'the default category');
    const lunch = await ok('post', '/expenses', { amount: 250.2, date: day(-1), categoryId: food.id, note: 'Lunch' });
    await ok('post', '/expenses', { amount: 49.7, date: day(-40), categoryId: food.id });

    const all = await call('get', '/expenses');
    assert.equal(all.data.total, 400);
    assert.deepEqual(all.meta, { page: 1, limit: 20, total: 3, totalPages: 1 });
    assert.deepEqual(all.data.items.map((item) => item.date), [today, day(-1), day(-40)]);
    assert.deepEqual(all.data.byCategory.map((row) => [row.name, row.total]), [['Food', 299.9], ['Other', 100.1]]);

    const filter = async (query) => (await request(app).get('/api/spendwise/expenses').query(query).set('Cookie', cookie)).body;
    assert.equal((await filter({ startDate: day(-7), endDate: today })).data.total, 350.3);
    assert.equal((await filter({ startDate: day(-7), categoryId: food.id })).data.total, 250.2);
    const page2 = await filter({ limit: 2, page: 2 });
    assert.equal(page2.data.items.length, 1);
    assert.equal(page2.data.total, 400, 'the total covers every page');
    assert.equal((await filter({ startDate: today, endDate: day(-1) })).success, false);

    assert.equal((await ok('patch', `/expenses/${lunch.id}`, { amount: 300 })).amount, 300);
    assert.equal((await dashboard()).allTime.expenses, 449.8);
    await ok('delete', `/expenses/${other.id}`);
    assert.equal((await dashboard()).allTime.balance, -349.7);
    await call('delete', `/expenses/${other.id}`, undefined, { status: 404 });
  });

  test('deleting a category moves its records to Other', async () => {
    const travel = await ok('post', '/categories/expense', { name: 'Travel', budget: 500 });
    await ok('post', '/expenses', { amount: 70, date: today, categoryId: travel.id });
    assert.equal((await ok('patch', `/categories/expense/${travel.id}`, { name: 'Trips' })).name, 'Trips');
    assert.deepEqual(await ok('delete', `/categories/expense/${travel.id}`), { movedItems: 1 });
    const { items } = await ok('get', '/expenses');
    assert.equal(items[0].category.name, 'Other');
    const [other] = await ok('get', '/categories/expense');
    assert.equal(other.itemCount, 1);
    await call('delete', `/categories/expense/${other.id}`, undefined, { status: 400 });
  });

  test('invalid values are rejected with the field that is wrong', async () => {
    const cases = [
      [{ date: today }, 'amount'],
      [{ amount: 0, date: today }, 'amount'],
      [{ amount: -5, date: today }, 'amount'],
      [{ amount: 1.234, date: today }, 'amount'],
      [{ amount: '50', date: today }, 'amount'],
      [{ amount: 5e12, date: today }, 'amount'],
      [{ amount: 5, date: '2026-02-30' }, 'date'],
      [{ amount: 5, date: day(1) }, 'date'],
      [{ amount: 5, date: today, note: 'x'.repeat(501) }, 'note'],
      [{ amount: 5, date: today, categoryId: 'nope' }, 'categoryId']
    ];
    for (const [body, field] of cases) {
      const res = await call('post', '/expenses', body, { status: 400 });
      assert.equal(res.errors[0].field, field, JSON.stringify(body));
    }
    assert.equal((await ok('get', '/expenses')).count, 0);
  });

  test('a repeated submit is saved once', async () => {
    const body = { amount: 500, date: today, requestId: 'same-submit-1' };
    const saved = await Promise.all([1, 2, 3].map(() => ok('post', '/savings', body)));
    assert.equal(new Set(saved.map((entry) => entry.id)).size, 1);
    assert.equal((await ok('get', '/savings')).total, 500);
  });

  test('savings accumulate and are grouped by month', async () => {
    await ok('post', '/savings', { amount: 2000, date: '2026-01-05' });
    await ok('post', '/savings', { amount: 1000, date: '2026-01-20', note: 'Bonus' });
    await ok('post', '/savings', { amount: 500, date: '2026-03-01' });
    assert.equal((await ok('get', '/savings')).total, 3500);
    assert.deepEqual(await ok('get', '/savings/monthly'), [
      { month: '2026-01', total: 3000 },
      { month: '2026-03', total: 500 }
    ]);
    assert.equal((await dashboard()).allTime.balance, -3500, 'savings reduce the available balance');
  });

  test('additional income is separate from salary and has its own categories', async () => {
    const freelance = await ok('post', '/categories/income', { name: 'Freelance' });
    await call('post', '/expenses', { amount: 1, date: today, categoryId: freelance.id }, { status: 400 });
    const income = await ok('post', '/income', { amount: 8000, date: today, categoryId: freelance.id });
    let { allTime } = await dashboard();
    assert.equal(allTime.salary, 0);
    assert.equal(allTime.income, 8000);
    assert.equal(allTime.balance, 8000);
    await ok('patch', `/income/${income.id}`, { amount: 9000, note: 'Final invoice' });
    ({ allTime } = await dashboard());
    assert.equal(allTime.balance, 9000);
    await ok('delete', `/income/${income.id}`);
    assert.equal((await dashboard()).allTime.balance, 0);
  });

  test('loans: different payment amounts, balances, completion and combined outstanding', async () => {
    const bike = await ok('post', '/loans', { name: 'Bike', totalAmount: 20000, dueDay: 10 });
    await ok('post', '/loans', { name: 'Phone', totalAmount: 6000, dueDay: 5 });
    const pay = (amount, extra) => call('post', `/loans/${bike.id}/payments`, { amount, date: today, time: '09:30', ...extra });

    for (const amount of [4000, 3000, 8000]) await pay(amount);
    let list = await ok('get', '/loans');
    let loan = list.loans.find((item) => item.id === bike.id);
    assert.equal(loan.totalPaid, 15000);
    assert.equal(loan.remaining, 5000);
    assert.equal(list.summary.totalOutstanding, 11000);

    const over = await pay(5000.01);
    assert.equal(over.success, false);
    assert.equal(over.errors[0].field, 'amount');
    assert.equal((await pay(5000, { time: '25:00' })).success, false);
    assert.equal((await pay(5000, { date: day(1) })).success, false);

    const final = await pay(5000);
    assert.equal(final.data.loan.status, 'COMPLETED');
    assert.equal((await pay(1)).success, false);
    list = await ok('get', '/loans');
    assert.equal(list.summary.totalOutstanding, 6000);
    assert.equal(list.summary.completedCount, 1);

    const history = await ok('get', `/loans/${bike.id}/payments`);
    assert.equal(history.length, 4);
    assert.deepEqual([history[0].date, history[0].time], [today, '09:30']);
    const reopened = await ok('delete', `/loans/${bike.id}/payments/${history[0].id}`);
    assert.equal(reopened.totalPaid, 20000 - history[0].amount);
    assert.notEqual(reopened.status, 'COMPLETED');

    await call('patch', `/loans/${bike.id}`, { totalAmount: 100 }, { status: 400 });
    loan = await ok('patch', `/loans/${bike.id}`, { name: 'Scooter', dueDay: 12 });
    assert.equal(loan.name, 'Scooter');
    assert.equal((await ok('delete', `/loans/${bike.id}`)).deletedPayments, 3);
    assert.equal((await dashboard()).allTime.loanPayments, 0);
  });

  test('simultaneous payments can never exceed the outstanding balance', async () => {
    const loan = await ok('post', '/loans', { name: 'Card', totalAmount: 1000, dueDay: 10 });
    await Promise.all([1, 2, 3].map(() => call('post', `/loans/${loan.id}/payments`, { amount: 600, date: today, time: '10:00' })));
    const { loans } = await ok('get', '/loans');
    assert.ok(loans[0].totalPaid <= 1000, `paid ${loans[0].totalPaid}`);
  });

  test('a due loan is on the dashboard until its payment is recorded', async () => {
    const dueSoon = await ok('post', '/loans', { name: 'Due today', totalAmount: 9000, dueDay: Number(today.slice(8)) });
    const [reminder] = (await dashboard()).reminders;
    assert.equal(reminder.id, dueSoon.id);
    assert.equal(reminder.status, 'DUE_TODAY');
    const { loan } = await ok('post', `/loans/${dueSoon.id}/payments`, { amount: 1234, date: today, time: '08:00' });
    assert.equal(loan.remaining, 7766);
    assert.ok(loan.nextDueDate > today);
    assert.deepEqual((await dashboard()).reminders, []);
  });

  test('the dashboard balance counts every part once, for the cycle and for all time', async () => {
    await setSalary(50000);
    await ok('post', '/salary/records', { receivedDate: day(-40) });
    await ok('post', '/expenses', { amount: 10000, date: day(-20) });
    await ok('post', '/salary/records', { receivedDate: day(-5) });
    await ok('post', '/income', { amount: 5000, date: day(-5) });
    await ok('post', '/expenses', { amount: 12000, date: day(-1) });
    await ok('post', '/savings', { amount: 3000, date: today });
    const loan = await ok('post', '/loans', { name: 'Bike', totalAmount: 20000, dueDay: 10 });
    await ok('post', `/loans/${loan.id}/payments`, { amount: 4000, date: today, time: '10:00' });

    const data = await dashboard();
    assert.deepEqual(data.cycle, { salary: 50000, income: 5000, expenses: 12000, savings: 3000, loanPayments: 4000, balance: 36000 });
    assert.deepEqual(data.allTime, { salary: 100000, income: 5000, expenses: 22000, savings: 3000, loanPayments: 4000, balance: 76000 });
    assert.equal(data.recentTransactions.length, 7);
    assert.equal(data.recentTransactions[0].type, 'LOAN_PAYMENT');
    assert.equal(data.recentTransactions[0].label, 'Bike');
    assert.equal(data.loans.totalOutstanding, 16000);
  });

  const addCategory = (name, budget) => ok('post', '/categories/expense', { name, budget });
  const spend = (amount, date, category) => ok('post', '/expenses', { amount, date, categoryId: category?.id });
  const budgetOf = (budgets, name) => {
    const { budget, spent, remaining, usage, status } = budgets.categories.find((row) => row.name === name);
    return { budget, spent, remaining, usage, status };
  };

  test('an expense category cannot be saved without a valid budget', async () => {
    for (const budget of [undefined, null, 0, -100, '500', 10.123, 5e12]) {
      const res = await call('post', '/categories/expense', { name: 'Family', budget }, { status: 400 });
      assert.equal(res.errors[0].field, 'budget', String(budget));
    }
    await call('post', '/categories/expense', { budget: 7000 }, { status: 400 });
    assert.deepEqual((await ok('get', '/categories/expense')).map((c) => c.name), ['Other']);

    const family = await addCategory('Family', 7000);
    assert.equal(family.budget, 7000);
    assert.equal('budget' in (await ok('post', '/categories/income', { name: 'Freelance' })), false, 'income has no budgets');
  });

  test('budgets can be edited, also for Other, and are validated', async () => {
    const family = await addCategory('Family', 7000);
    const path = `/categories/expense/${family.id}`;
    assert.equal((await ok('patch', path, { budget: 7500.5 })).budget, 7500.5);
    const renamed = await ok('patch', path, { name: 'Home' });
    assert.deepEqual([renamed.name, renamed.budget], ['Home', 7500.5]);
    for (const budget of [null, 0, -1, 'abc']) await call('patch', path, { budget }, { status: 400 });
    await call('patch', path, {}, { status: 400 });

    const other = (await ok('get', '/categories/expense')).find((c) => c.isSystem);
    assert.equal(other.budget, null, 'no amount is made up for the automatic category');
    assert.equal((await ok('patch', `/categories/expense/${other.id}`, { budget: 3000 })).budget, 3000);
    await call('patch', `/categories/expense/${other.id}`, { name: 'Misc' }, { status: 400 });
  });

  test('a category from before budgets existed must get one with its first change', async () => {
    const family = await addCategory('Family', 7000);
    await mongoose.models.SpendwiseCategory.collection.updateOne({ name: 'Family' }, { $unset: { budget: '', budgetHistory: '' } });
    await setSalary();
    await ok('post', '/salary/records', { receivedDate: day(-1) });
    await spend(100, today, family);
    assert.deepEqual(budgetOf((await dashboard()).budgets, 'Family'), { budget: null, spent: 100, remaining: null, usage: null, status: 'NOT_SET' });
    const res = await call('patch', `/categories/expense/${family.id}`, { name: 'Home' }, { status: 400 });
    assert.equal(res.errors[0].field, 'budget');
    assert.equal((await ok('patch', `/categories/expense/${family.id}`, { name: 'Home', budget: 400 })).budget, 400);
    assert.equal(budgetOf((await dashboard()).budgets, 'Home').usage, 25);
  });

  test('category usage counts only the expenses of the current cycle', async () => {
    const family = await addCategory('Family', 7000);
    const food = await addCategory('Food', 2000);
    assert.equal((await dashboard()).budgets, null, 'no cycle before the first salary');

    await setSalary();
    await ok('post', '/salary/records', { receivedDate: day(-10) });
    await spend(900, day(-11), family);
    await spend(3500, day(-10), family);
    await spend(2000, today, food);
    await spend(50, today);

    let { budgets } = await dashboard();
    assert.deepEqual(budgetOf(budgets, 'Family'), { budget: 7000, spent: 3500, remaining: 3500, usage: 50, status: 'NORMAL' });
    assert.deepEqual(budgetOf(budgets, 'Food'), { budget: 2000, spent: 2000, remaining: 0, usage: 100, status: 'FULL' });
    assert.equal(budgets.totalBudget, 9000);
    assert.equal(budgets.totalSpent, 5550);

    const extra = await spend(4500, today, family);
    ({ budgets } = await dashboard());
    assert.deepEqual(budgetOf(budgets, 'Family'), { budget: 7000, spent: 8000, remaining: -1000, usage: 114.29, status: 'OVER' });
    assert.equal(budgets.categories[0].name, 'Family', 'the highest usage comes first');
    await ok('delete', `/expenses/${extra.id}`);
    assert.equal(budgetOf((await dashboard()).budgets, 'Family').usage, 50);
  });

  test('confirming salary restarts usage, carries budgets forward and keeps all history', async () => {
    const family = await addCategory('Family', 7000);
    // The budget was already in place during the earlier cycle
    await mongoose.models.SpendwiseCategory.updateOne({ name: 'Family' }, { $set: { 'budgetHistory.0.changedOn': day(-60) } });
    await setSalary();
    const { currentCycle: first } = await ok('post', '/salary/records', { receivedDate: day(-45) });
    await spend(6500, day(-3), family);
    const loan = await ok('post', '/loans', { name: 'Bike', totalAmount: 50000, dueDay: 10 });
    await ok('post', `/loans/${loan.id}/payments`, { amount: 5500, date: day(-2), time: '10:00' });

    // The next salary is late: the same cycle and its budgets go on, whatever the calendar month
    let data = await dashboard();
    assert.equal(data.salary.currentCycle.isExtended, true);
    assert.equal(budgetOf(data.budgets, 'Family').spent, 6500);
    assert.deepEqual([data.budgets.emi.usage, data.budgets.emi.status], [110, 'OVER']);
    const expensesBefore = await ok('get', '/expenses');
    const paymentsBefore = await ok('get', `/loans/${loan.id}/payments`);

    await ok('post', '/salary/records', { receivedDate: today });
    await call('post', '/salary/records', { receivedDate: today }, { status: 409 });
    data = await dashboard();
    assert.equal(data.salary.currentCycle.startDate, today);
    assert.deepEqual(budgetOf(data.budgets, 'Family'), { budget: 7000, spent: 0, remaining: 7000, usage: 0, status: 'NORMAL' });
    assert.deepEqual(data.budgets.emi, { budget: 5000, spent: 0, remaining: 5000, usage: 0, status: 'NORMAL' });
    assert.deepEqual(await ok('get', '/expenses'), expensesBefore);
    assert.deepEqual(await ok('get', `/loans/${loan.id}/payments`), paymentsBefore);

    // A later change of the budget does not rewrite the closed cycle
    await ok('patch', `/categories/expense/${family.id}`, { budget: 9000 });
    const past = await ok('get', `/salary/records/${first.recordId}/budgets`);
    assert.equal(past.endDate, day(-1));
    assert.deepEqual(budgetOf(past, 'Family'), { budget: 7000, spent: 6500, remaining: 500, usage: 92.86, status: 'WARNING' });
    assert.equal(past.emi.spent, 5500);
    assert.equal(budgetOf((await dashboard()).budgets, 'Family').budget, 9000);
  });

  test('two simultaneous confirmations start one new cycle', async () => {
    await setSalary();
    const results = await Promise.all([1, 2, 3].map(() => call('post', '/salary/records', { receivedDate: today })));
    assert.equal(results.filter((res) => res.success).length, 1);
    assert.equal((await ok('get', '/salary')).cycles.length, 1);
  });

  test('the EMI budget follows recorded payments and never changes the balance', async () => {
    await setSalary(50000);
    await ok('post', '/salary/records', { receivedDate: day(-5) });
    const bike = await ok('post', '/loans', { name: 'Bike', totalAmount: 20000, dueDay: 10 });
    const phone = await ok('post', '/loans', { name: 'Phone', totalAmount: 20000, dueDay: 10 });
    const pay = (loan, amount) => ok('post', `/loans/${loan.id}/payments`, { amount, date: today, time: '10:00' });

    await pay(bike, 2500);
    assert.equal((await dashboard()).budgets.emi.usage, 50);
    await pay(phone, 3500);
    const data = await dashboard();
    assert.deepEqual(data.budgets.emi, { budget: 5000, spent: 6000, remaining: -1000, usage: 120, status: 'OVER' });
    assert.equal(data.cycle.balance, 44000, 'payments are subtracted once');
    assert.equal(data.budgets.totalSpent, 0, 'payments are not category spending');
  });

  test('another account can never see or change these records', async () => {
    await setSalary();
    const salary = await ok('post', '/salary/records', { receivedDate: today });
    const category = await ok('post', '/categories/expense', { name: 'Private', budget: 500 });
    const expense = await ok('post', '/expenses', { amount: 100, date: today, categoryId: category.id });
    const saving = await ok('post', '/savings', { amount: 100, date: today });
    const income = await ok('post', '/income', { amount: 100, date: today });
    const loan = await ok('post', '/loans', { name: 'Private loan', totalAmount: 1000, dueDay: 10 });
    const { payment } = await ok('post', `/loans/${loan.id}/payments`, { amount: 100, date: today, time: '10:00' });

    const as = await signUp('stranger');
    const before = await dashboard();
    const attempts = [
      ['patch', `/expenses/${expense.id}`, { amount: 1 }],
      ['delete', `/expenses/${expense.id}`],
      ['delete', `/savings/${saving.id}`],
      ['delete', `/income/${income.id}`],
      ['patch', `/salary/records/${salary.currentCycle.recordId}`, { amount: 1 }],
      ['delete', `/salary/records/${salary.currentCycle.recordId}`],
      ['patch', `/categories/expense/${category.id}`, { name: 'Mine' }],
      ['patch', `/categories/expense/${category.id}`, { budget: 1 }],
      ['get', `/salary/records/${salary.currentCycle.recordId}/budgets`],
      ['delete', `/categories/expense/${category.id}`],
      ['patch', `/loans/${loan.id}`, { name: 'Mine' }],
      ['delete', `/loans/${loan.id}`],
      ['get', `/loans/${loan.id}/payments`],
      ['post', `/loans/${loan.id}/payments`, { amount: 1, date: today, time: '10:00' }],
      ['delete', `/loans/${loan.id}/payments/${payment.id}`]
    ];
    for (const [method, path, body] of attempts) await call(method, path, body, { as, status: 404 });
    await call('post', '/expenses', { amount: 1, date: today, categoryId: category.id }, { as, status: 400 });

    const theirs = await dashboard({ as });
    assert.equal(theirs.allTime.balance, 0);
    assert.deepEqual(theirs.recentTransactions, []);
    assert.equal(theirs.loans.totalOutstanding, 0);
    assert.deepEqual((await ok('get', '/categories/expense', undefined, { as })).map((c) => c.name), ['Other']);
    assert.deepEqual(await dashboard(), before, 'nothing changed for the owner');
  });
});
