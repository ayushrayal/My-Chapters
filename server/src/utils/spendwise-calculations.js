/**
 * Pure SpendWise rules: salary cycles, expected salary dates and monthly loan dues.
 * Dates are YYYY-MM-DD strings on the user's own calendar (same convention as Good Bits), so
 * string comparison is date comparison and the server's timezone never matters.
 */
import {
  LOAN_EARLY_PAYMENT_DAYS,
  LOAN_REMINDER_DAYS,
  LOAN_STATUS,
  SALARY_CLOSE_DAYS
} from '../constants/spendwise.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const pad = (n) => String(n).padStart(2, '0');
const toMs = (date) => Date.parse(`${date}T00:00:00Z`);

/** Rounds to 2 decimals so repeated additions never show floating point noise. */
export const roundMoney = (value) => Math.round((Number(value) || 0) * 100) / 100;

export const addDays = (date, days) => new Date(toMs(date) + days * DAY_MS).toISOString().slice(0, 10);

/** Whole days from one date to another (negative when `to` is earlier). */
export const daysBetween = (from, to) => Math.round((toMs(to) - toMs(from)) / DAY_MS);

export const monthOf = (date) => date.slice(0, 7);

export function addMonths(month, count) {
  const [year, monthNumber] = month.split('-').map(Number);
  const index = year * 12 + (monthNumber - 1) + count;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

/** The given day in a month, or the month's last day when it is shorter (31 -> Feb 28). */
export function dayInMonth(month, day) {
  const [year, monthNumber] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return `${month}-${pad(Math.min(day, lastDay))}`;
}

const oneMonthAfter = (date) => dayInMonth(addMonths(monthOf(date), 1), Number(date.slice(8)));

// ---------------------------------------------------------------------------------------------
// Salary
// ---------------------------------------------------------------------------------------------

/** First expected date on a given day of the month that comes after `date`. */
function firstOccurrenceAfter(date, day) {
  const thisMonth = dayInMonth(monthOf(date), day);
  return thisMonth > date ? thisMonth : dayInMonth(addMonths(monthOf(date), 1), day);
}

/**
 * The next date salary is expected, given the last receipt.
 * Uses the expected date that receipt was for, so an early salary (Feb 5 for Feb 10) moves on to
 * Mar 10 and not back to Feb 10.
 */
export function nextSalaryDate(lastRecord, expectedDay) {
  return firstOccurrenceAfter(addDays(lastRecord.expectedDate, SALARY_CLOSE_DAYS - 1), expectedDay);
}

/** Which expected date a receipt belongs to. */
export function resolveExpectedDate(receivedDate, expectedDay, previousRecord = null) {
  if (previousRecord) {
    const next = nextSalaryDate(previousRecord, expectedDay);
    const daysLate = daysBetween(next, receivedDate);
    // Far too early to be next month's salary: a second payout for the same month
    if (daysLate < -20) return previousRecord.expectedDate;
    if (daysLate <= 31) return next;
  }
  // First receipt, or months were skipped: take the nearest expected date
  const month = monthOf(receivedDate);
  return [-1, 0, 1]
    .map((offset) => dayInMonth(addMonths(month, offset), expectedDay))
    .reduce((best, date) =>
      Math.abs(daysBetween(date, receivedDate)) < Math.abs(daysBetween(best, receivedDate)) ? date : best
    );
}

/**
 * Builds salary cycles from actual receipt dates, newest first.
 * A cycle starts on the day salary arrived and is planned to last one month (Jan 10 to Feb 9).
 * The next receipt always closes it, early or late: salary on Feb 5 makes the previous cycle's
 * last day Feb 4, and Feb 5 belongs to the new cycle only.
 */
export function buildSalaryCycles(records, today) {
  const ordered = [...records].sort((a, b) => a.receivedDate.localeCompare(b.receivedDate));
  return ordered
    .map((record, index) => {
      const next = ordered[index + 1];
      const plannedEndDate = addDays(oneMonthAfter(record.receivedDate), -1);
      const isCurrent = !next;
      return {
        recordId: record._id.toString(),
        amount: record.amount,
        startDate: record.receivedDate,
        plannedEndDate,
        endDate: isCurrent ? null : addDays(next.receivedDate, -1),
        closedOn: isCurrent ? null : next.receivedDate,
        isCurrent,
        // The planned month is over but the next salary has not been confirmed yet
        isExtended: isCurrent && today > plannedEndDate,
        expectedDate: record.expectedDate,
        daysFromExpected: daysBetween(record.expectedDate, record.receivedDate)
      };
    })
    .reverse();
}

// ---------------------------------------------------------------------------------------------
// Loans
// ---------------------------------------------------------------------------------------------

/** Month of a new loan's first due date: this month if its due day is still ahead. */
export function firstDueMonth(startDate, dueDay) {
  const month = monthOf(startDate);
  return dayInMonth(month, dueDay) >= startDate ? month : addMonths(month, 1);
}

/** First day on which a payment can count for the due of the given month. */
function dueOpensOn(month, dueDay) {
  const monthStart = `${month}-01`;
  const earlyStart = addDays(dayInMonth(month, dueDay), -LOAN_EARLY_PAYMENT_DAYS);
  return earlyStart < monthStart ? earlyStart : monthStart;
}

/**
 * Derives a loan's balance, next due date and status from its payments.
 * Every payment lowers the balance by the amount actually paid. For reminders, each payment
 * covers at most one monthly due, oldest first; a second payment in the same month is extra and
 * never skips or duplicates a later due.
 */
export function summarizeLoan(loan, payments, today) {
  const ordered = [...payments].sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));

  let month = loan.firstDueMonth;
  for (const payment of ordered) {
    if (payment.date >= dueOpensOn(month, loan.dueDay)) {
      month = addMonths(month, 1);
    }
  }

  const totalPaid = roundMoney(ordered.reduce((sum, payment) => sum + payment.amount, 0));
  const remaining = roundMoney(loan.totalAmount - totalPaid);
  const isCompleted = remaining <= 0;
  const nextDueDate = isCompleted ? null : dayInMonth(month, loan.dueDay);

  let status = LOAN_STATUS.COMPLETED;
  let daysUntilDue = null;
  let pendingMonths = 0;
  if (!isCompleted) {
    daysUntilDue = daysBetween(today, nextDueDate);
    if (daysUntilDue < 0) status = LOAN_STATUS.OVERDUE;
    else if (daysUntilDue === 0) status = LOAN_STATUS.DUE_TODAY;
    else if (daysUntilDue <= LOAN_REMINDER_DAYS) status = LOAN_STATUS.DUE_SOON;
    else status = LOAN_STATUS.UP_TO_DATE;

    for (let m = month; dayInMonth(m, loan.dueDay) <= today; m = addMonths(m, 1)) pendingMonths += 1;
  }

  return {
    totalPaid,
    remaining: Math.max(remaining, 0),
    paymentCount: ordered.length,
    lastPaymentDate: ordered.length ? ordered[ordered.length - 1].date : null,
    nextDueDate,
    // Payments from this date count for the next due; earlier ones are extra
    nextDueOpensOn: isCompleted ? null : dueOpensOn(month, loan.dueDay),
    daysUntilDue,
    pendingMonths,
    status,
    hasReminder: !isCompleted && status !== LOAN_STATUS.UP_TO_DATE
  };
}

// ---------------------------------------------------------------------------------------------
// Balance
// ---------------------------------------------------------------------------------------------

/** Loan payments are their own line and are never part of `expenses`, so they count only once. */
export function calculateBalance({ salary = 0, income = 0, expenses = 0, savings = 0, loanPayments = 0 }) {
  return roundMoney(salary + income - expenses - savings - loanPayments);
}
