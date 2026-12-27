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

export const MAX_AMOUNT = 1_000_000_000;
