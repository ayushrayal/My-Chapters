import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { BottomNavigation } from '../../../components/navigation/BottomNavigation.jsx';
import { DesktopNavigation } from '../../../components/navigation/DesktopNavigation.jsx';
import { ToastProvider } from '../../../context/ToastContext.jsx';
import { AppRoutes } from '../../../routes/AppRoutes.jsx';
import { addDaysToDateString, getLocalDateString } from '../../../utils/date-utils.js';
import * as authHook from '../../auth/hooks/useAuth.js';
import { spendwiseApi } from '../services/spendwise.api.js';
import {
  describeDue,
  fillMonths,
  formatMoney,
  formatMoneyShort,
  formatTime,
  monthRange,
  ordinal,
  parseAmount
} from '../utils/format.js';

const today = getLocalDateString();
const day = (offset) => addDaysToDateString(today, offset);
const currentCycle = {
  recordId: 's1',
  amount: 50000,
  startDate: day(-5),
  plannedEndDate: day(24),
  endDate: null,
  closedOn: null,
  isCurrent: true,
  isExtended: false,
  daysFromExpected: 0
};
const loan = {
  id: 'l1',
  name: 'Bike',
  totalAmount: 20000,
  totalPaid: 15000,
  remaining: 5000,
  paymentCount: 3,
  dueDay: 10,
  nextDueDate: day(2),
  nextDueOpensOn: day(-10),
  daysUntilDue: 2,
  pendingMonths: 0,
  status: 'DUE_SOON',
  hasReminder: true
};
const dashboard = {
  today,
  cycle: { salary: 50000, income: 5000, expenses: 12000, savings: 3000, loanPayments: 4000, balance: 36000 },
  allTime: { salary: 100000, income: 5000, expenses: 22000, savings: 3000, loanPayments: 4000, balance: 76000 },
  salary: { isConfigured: true, monthlyAmount: 50000, currentCycle, nextExpectedDate: day(25), daysUntilExpected: 25 },
  topCategories: [{ id: 'c1', name: 'Food', total: 12000 }],
  recentTransactions: [{ id: 't1', type: 'LOAN_PAYMENT', label: 'Bike', note: '', amount: 4000, date: today }],
  loans: { totalBorrowed: 20000, totalPaid: 15000, totalOutstanding: 5000, activeCount: 1, completedCount: 0 },
  reminders: [loan]
};
const emptyDashboard = {
  ...dashboard,
  cycle: null,
  allTime: { salary: 0, income: 0, expenses: 0, savings: 0, loanPayments: 0, balance: 0 },
  salary: { isConfigured: false, monthlyAmount: null, currentCycle: null, nextExpectedDate: null, daysUntilExpected: null },
  topCategories: [],
  recentTransactions: [],
  loans: { totalBorrowed: 0, totalPaid: 0, totalOutstanding: 0, activeCount: 0, completedCount: 0 },
  reminders: []
};
const salary = {
  config: { monthlyAmount: 50000, expectedDay: 10, amountHistory: [{ amount: 50000, changedOn: day(-60) }] },
  currentCycle,
  cycles: [
    currentCycle,
    { ...currentCycle, recordId: 's0', amount: 45000, startDate: day(-36), endDate: day(-6), closedOn: day(-5), isCurrent: false, daysFromExpected: -3 }
  ],
  nextExpectedDate: day(25),
  daysUntilExpected: 25
};
const expenses = {
  items: [{ id: 'e1', amount: 250.5, date: today, note: 'Lunch', category: { id: 'c1', name: 'Food' } }],
  total: 250.5,
  count: 1,
  byCategory: [{ id: 'c1', name: 'Food', total: 250.5 }],
  meta: { page: 1, limit: 20, total: 1, totalPages: 1 }
};
const categories = [
  { id: 'c1', name: 'Food', isSystem: false, itemCount: 1 },
  { id: 'c0', name: 'Other', isSystem: true, itemCount: 0 }
];
const apiError = (status, message, errors = []) => ({ response: { status, data: { success: false, message, errors } } });

function open(path = '') {
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[`/spendwise${path}`]}>
        <AppRoutes />
      </MemoryRouter>
    </ToastProvider>
  );
  return userEvent.setup();
}
const card = (label) => screen.getByText(label, { selector: '.neo-stat-card__label' }).closest('.neo-stat-card').textContent;

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(authHook, 'useAuth').mockReturnValue({
    user: { id: 'u1', username: 'ayush', role: 'ADMIN' },
    space: { id: 'space-1', name: 'My Space' },
    isAuthenticated: true,
    isLoading: false
  });
  vi.spyOn(spendwiseApi, 'getDashboard').mockResolvedValue(dashboard);
  vi.spyOn(spendwiseApi, 'getSalary').mockResolvedValue(salary);
  vi.spyOn(spendwiseApi, 'getCategories').mockResolvedValue(categories);
  vi.spyOn(spendwiseApi, 'getLoans').mockResolvedValue({ loans: [loan], summary: dashboard.loans });
  vi.spyOn(spendwiseApi, 'getMonthlySavings').mockResolvedValue([{ month: today.slice(0, 7), total: 3000 }]);
  vi.spyOn(spendwiseApi.expense, 'list').mockResolvedValue(expenses);
  vi.spyOn(spendwiseApi.saving, 'list').mockResolvedValue({ items: [], total: 0, count: 0, meta: { page: 1, totalPages: 1 } });
});

describe('SpendWise formatting', () => {
  it('formats rupees with Indian grouping and shows paise only when needed', () => {
    expect(formatMoney(1234567)).toBe('₹12,34,567');
    expect(formatMoney(1250.5)).toBe('₹1,250.50');
    expect(formatMoney(-500)).toBe('-₹500');
    expect([999, 2500, 120000, 30000000].map(formatMoneyShort)).toEqual(['₹999', '₹2.5K', '₹1.2L', '₹3Cr']);
  });

  it('reads typed amounts and explains what is wrong', () => {
    expect(parseAmount('1,50,000.50')).toEqual({ value: 150000.5 });
    expect(parseAmount('').error).toBe('Amount is required');
    expect(parseAmount('0').error).toMatch(/greater than 0/);
    expect(parseAmount('-5').error).toMatch(/must be a number/);
    expect(parseAmount('1e5').error).toMatch(/must be a number/);
    expect(parseAmount('1.234').error).toMatch(/2 decimal/);
    expect(parseAmount('99999999999').error).toMatch(/too large/);
  });

  it('formats days, times and months', () => {
    expect([1, 2, 3, 11, 22, 31].map(ordinal)).toEqual(['1st', '2nd', '3rd', '11th', '22nd', '31st']);
    expect([formatTime('00:05'), formatTime('12:30'), formatTime('18:40')]).toEqual(['12:05 AM', '12:30 PM', '6:40 PM']);
    expect(monthRange('2028-02')).toEqual({ startDate: '2028-02-01', endDate: '2028-02-29' });
  });

  it('fills the savings chart with empty months', () => {
    const filled = fillMonths([{ month: '2025-12', total: 2000 }], '2026-02-10');
    expect(filled.map((row) => row.month)).toEqual(['2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02']);
    expect(filled.map((row) => row.total)).toEqual([0, 0, 0, 2000, 0, 0]);
    expect(fillMonths([{ month: '2024-11', total: 1 }], '2026-02-10')).toHaveLength(16);
  });

  it('describes every loan status', () => {
    expect(describeDue({ status: 'OVERDUE', nextDueDate: '2026-01-10', daysUntilDue: -1 }).text).toBe('Was due Jan 10, 2026, 1 day ago');
    expect(describeDue({ status: 'COMPLETED' }).tag).toBe('Completed');
    expect(describeDue({ status: 'UP_TO_DATE', nextDueDate: '2026-02-10', daysUntilDue: 20 }).text).toBe('Next due Feb 10, 2026');
  });
});

describe('SpendWise navigation', () => {
  it('is in the desktop and mobile navigation', () => {
    render(
      <MemoryRouter initialEntries={['/spendwise/loans']}>
        <DesktopNavigation user={{ username: 'a' }} space={{ name: 's' }} />
        <BottomNavigation />
      </MemoryRouter>
    );
    const links = screen.getAllByRole('link', { name: 'SpendWise' });
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/spendwise', '/spendwise']);
    links.forEach((link) => expect(link.className).toContain('--active'));
  });

  it('needs a signed-in user', async () => {
    authHook.useAuth.mockReturnValue({ user: null, space: null, isAuthenticated: false, isLoading: false });
    open('/loans');
    expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeDefined();
    expect(spendwiseApi.getLoans).not.toHaveBeenCalled();
  });

  it('opens the dashboard for an unknown section', async () => {
    open('/nothing-here');
    expect(await screen.findByText('Remaining Balance')).toBeDefined();
  });
});

describe('SpendWise dashboard', () => {
  it('shows the four figures for the cycle, then for all time', async () => {
    const user = open();
    await screen.findByText('Remaining Balance');
    expect(card('Salary Received')).toContain('₹50,000');
    expect(card('Total Expenses')).toContain('₹12,000');
    expect(card('Total Savings')).toContain('₹3,000');
    expect(card('Remaining Balance')).toContain('₹36,000');
    await user.click(screen.getByRole('radio', { name: 'All time' }));
    expect(card('Remaining Balance')).toContain('₹76,000');
  });

  it('shows zeros and a salary prompt for a new account', async () => {
    spendwiseApi.getDashboard.mockResolvedValue(emptyDashboard);
    open();
    expect(await screen.findByRole('button', { name: 'Set Monthly Salary' })).toBeDefined();
    expect(card('Remaining Balance')).toContain('₹0');
    expect(screen.queryByText('Loan reminders')).toBeNull();
    expect(screen.queryByRole('radio', { name: 'This cycle' })).toBeNull();
  });

  it('asks to confirm a salary that is past its expected date', async () => {
    spendwiseApi.getDashboard.mockResolvedValue({
      ...dashboard,
      salary: { ...dashboard.salary, nextExpectedDate: day(-2), daysUntilExpected: -2 }
    });
    open();
    expect(await screen.findByText(/Your salary was expected on/)).toBeDefined();
  });

  it('pays a due loan from its reminder, then reloads the figures', async () => {
    vi.spyOn(spendwiseApi, 'addLoanPayment').mockResolvedValue({});
    const user = open();
    await user.click(await screen.findByRole('button', { name: 'Pay Bike now' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Amount paid/), '6000');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm Payment' }));
    expect(within(dialog).getByText('Cannot be more than the outstanding ₹5,000')).toBeDefined();
    expect(spendwiseApi.addLoanPayment).not.toHaveBeenCalled();

    spendwiseApi.getDashboard.mockResolvedValue({ ...dashboard, reminders: [] });
    await user.clear(within(dialog).getByLabelText(/Amount paid/));
    await user.type(within(dialog).getByLabelText(/Amount paid/), '2500');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm Payment' }));
    await waitFor(() => expect(screen.queryByText('Loan reminders')).toBeNull());
    const [id, payment] = spendwiseApi.addLoanPayment.mock.calls[0];
    expect(id).toBe('l1');
    expect(payment).toMatchObject({ amount: 2500, date: today });
    expect(payment.time).toMatch(/^\d{2}:\d{2}$/);
  });

  it('offers a retry when loading fails', async () => {
    spendwiseApi.getDashboard.mockRejectedValueOnce(apiError(400, 'Something went wrong'));
    const user = open();
    expect(await screen.findByText('Something went wrong')).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Remaining Balance')).toBeDefined();
  });
});

describe('SpendWise expenses', () => {
  it('starts with the current cycle and filters by category', async () => {
    const user = open('/expenses');
    expect(await screen.findByText(/Lunch/)).toBeDefined();
    expect(spendwiseApi.expense.list).toHaveBeenCalledTimes(1);
    expect(spendwiseApi.expense.list).toHaveBeenCalledWith({ startDate: day(-5), page: 1 });
    await user.click(screen.getByRole('button', { name: /^Food\s*₹250.50/ }));
    await waitFor(() =>
      expect(spendwiseApi.expense.list).toHaveBeenLastCalledWith({ startDate: day(-5), categoryId: 'c1', page: 1 })
    );
  });

  it('adds an expense with today and Other as defaults', async () => {
    vi.spyOn(spendwiseApi.expense, 'create').mockResolvedValue({});
    const user = open('/expenses');
    await user.click(await screen.findByRole('button', { name: '+ Add Expense' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText(/Date/).value).toBe(today);
    await waitFor(() => expect(within(dialog).getByLabelText(/Category/).value).toBe('c0'));

    await user.click(within(dialog).getByRole('button', { name: 'Add Expense' }));
    expect(within(dialog).getByText('Amount is required')).toBeDefined();
    await user.type(within(dialog).getByLabelText(/Amount/), '99.5');
    await user.click(within(dialog).getByRole('button', { name: 'Add Expense' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(spendwiseApi.expense.create).toHaveBeenCalledWith({ amount: 99.5, date: today, note: '', requestId: expect.any(String) });
  });

  it('creates a category from the form and selects it', async () => {
    vi.spyOn(spendwiseApi, 'createCategory').mockResolvedValue({ id: 'c2', name: 'Travel' });
    const user = open('/expenses');
    await user.click(await screen.findByRole('button', { name: '+ Add Expense' }));
    await user.click(screen.getByRole('button', { name: '+ New category' }));
    await user.type(screen.getByLabelText('New category name'), 'Travel{Enter}');
    await waitFor(() => expect(screen.getByRole('dialog').querySelector('select').value).toBe('c2'));
    expect(spendwiseApi.createCategory).toHaveBeenCalledWith('expense', 'Travel');
  });

  it('keeps the form open with the server message when saving fails, and reuses the same request id', async () => {
    const create = vi.spyOn(spendwiseApi.expense, 'create');
    create.mockRejectedValueOnce(apiError(400, 'Validation failed', [{ field: 'date', message: 'Future dates are not allowed' }]));
    create.mockResolvedValueOnce({});
    const user = open('/expenses');
    await user.click(await screen.findByRole('button', { name: '+ Add Expense' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Amount/), '10');
    await user.click(within(dialog).getByRole('button', { name: 'Add Expense' }));
    expect(await within(dialog).findByText('Future dates are not allowed')).toBeDefined();
    await user.click(within(dialog).getByRole('button', { name: 'Add Expense' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(create.mock.calls[0][0].requestId).toBe(create.mock.calls[1][0].requestId);
  });

  it('asks before deleting', async () => {
    vi.spyOn(spendwiseApi.expense, 'remove').mockResolvedValue({});
    const user = open('/expenses');
    await user.click(await screen.findByRole('button', { name: /^Delete Food/ }));
    expect(spendwiseApi.expense.remove).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(spendwiseApi.expense.remove).toHaveBeenCalledWith('e1'));
  });
});

describe('SpendWise salary, savings and loans', () => {
  it('lists cycles with their own amounts', async () => {
    open('/salary');
    expect(await screen.findByText('3 days early', { exact: false })).toBeDefined();
    expect(screen.getByText('₹45,000')).toBeDefined();
  });

  it('asks before recording a second salary close to the last one', async () => {
    const confirm = vi.spyOn(spendwiseApi, 'confirmSalary');
    confirm.mockRejectedValueOnce(
      apiError(409, 'You already confirmed a salary on 2026-01-05', [{ field: 'allowCloseDate', message: 'x' }])
    );
    confirm.mockResolvedValueOnce({});
    const user = open('/salary');
    await user.click(await screen.findByRole('button', { name: 'Confirm Salary Received' }));
    await user.click(screen.getByRole('button', { name: 'Confirm Salary' }));
    expect(await screen.findByText(/already confirmed a salary on Jan 5, 2026/)).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Confirm Salary' }));
    expect(confirm).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Confirm Salary' }));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
    expect(confirm.mock.calls[1][0]).toEqual({ receivedDate: today, amount: 50000, allowCloseDate: true });
  });

  it('shows total savings and filters entries by the clicked month', async () => {
    const user = open('/savings');
    await screen.findByText('Total Saved');
    expect(card('Total Saved')).toContain('₹3,000');
    await user.click(screen.getByRole('button', { name: /: ₹3,000$/ }));
    await waitFor(() =>
      expect(spendwiseApi.saving.list).toHaveBeenLastCalledWith({ ...monthRange(today.slice(0, 7)), page: 1 })
    );
  });

  it('shows loan balances and separate payment history', async () => {
    vi.spyOn(spendwiseApi, 'getLoanPayments').mockResolvedValue([{ id: 'p1', amount: 8000, date: '2026-01-10', time: '09:05' }]);
    const user = open('/loans');
    expect(await screen.findByText('₹15,000 (75%)')).toBeDefined();
    expect(card('Total Outstanding')).toContain('₹5,000');
    await user.click(screen.getByRole('button', { name: 'Bike payment history' }));
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByText('₹8,000')).toBeDefined();
    expect(within(dialog).getByText('9:05 AM')).toBeDefined();
  });

  it('has no Pay Now for a completed loan', async () => {
    spendwiseApi.getLoans.mockResolvedValue({
      loans: [{ ...loan, remaining: 0, totalPaid: 20000, status: 'COMPLETED', nextDueDate: null, hasReminder: false }],
      summary: { ...dashboard.loans, totalOutstanding: 0, activeCount: 0, completedCount: 1 }
    });
    open('/loans');
    expect(await screen.findByText('Completed')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Pay Bike now' })).toBeNull();
  });
});
