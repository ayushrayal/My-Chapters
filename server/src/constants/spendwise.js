export const SPENDWISE_CATEGORY_TYPE = {
  EXPENSE: 'EXPENSE',
  INCOME: 'INCOME'
};

export const SPENDWISE_CATEGORY_TYPE_VALUES = Object.values(SPENDWISE_CATEGORY_TYPE);

// Default category. Created once per type for each Space and cannot be renamed or deleted.
export const SPENDWISE_SYSTEM_CATEGORY = {
  NAME: 'Other',
  NAME_NORMALIZED: 'other'
};

export const LOAN_STATUS = {
  UP_TO_DATE: 'UP_TO_DATE',
  DUE_SOON: 'DUE_SOON',
  DUE_TODAY: 'DUE_TODAY',
  OVERDUE: 'OVERDUE',
  COMPLETED: 'COMPLETED'
};

// Days before the due date on which a loan reminder first appears
export const LOAN_REMINDER_DAYS = 3;

// A payment counts for a month's due if it is made in that month, or up to this many days before
// the due date (so paying on Jan 29 covers a Feb 1 due). Anything earlier is an extra payment.
export const LOAN_EARLY_PAYMENT_DAYS = 7;

// Two salary receipts closer than this need an explicit confirmation, to avoid double entries
export const SALARY_CLOSE_DAYS = 15;

// Limit for loan payments in one salary cycle. It only tracks spending: loan payments are already
// subtracted once in the balance, and this number is never part of that formula.
export const EMI_BUDGET = 5000;

export const BUDGET_STATUS = {
  NOT_SET: 'NOT_SET',
  NORMAL: 'NORMAL',
  WARNING: 'WARNING',
  FULL: 'FULL',
  OVER: 'OVER'
};

// Usage from which a budget is shown as close to its limit
export const BUDGET_WARNING_PERCENT = 80;

// 365-Day Savings Challenge: boxes 1 to 365 in every year, also in a leap year. Box n is worth ₹n.
export const CHALLENGE_BOXES = 365;
export const CHALLENGE_TOTAL = (CHALLENGE_BOXES * (CHALLENGE_BOXES + 1)) / 2; // ₹66,795

export const MAX_AMOUNT = 1_000_000_000;
