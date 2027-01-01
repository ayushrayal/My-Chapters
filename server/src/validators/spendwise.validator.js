import { z } from 'zod';
import { CHALLENGE_BOXES, MAX_AMOUNT, SPENDWISE_CATEGORY_TYPE_VALUES } from '../constants/spendwise.js';

const objectId = (label) => z.string({ error: `${label} is required` }).regex(/^[0-9a-fA-F]{24}$/, `Invalid ${label.toLowerCase()} format`);

const amount = (label = 'Amount') =>
  z
    .number({ error: (issue) => (issue.input === undefined ? `${label} is required` : `${label} must be a number`) })
    .positive(`${label} must be greater than 0`)
    .max(MAX_AMOUNT, `${label} is too large`)
    .refine((value) => Number(value.toFixed(2)) === value, { message: `${label} can have at most 2 decimal places` });

function isRealDate(value) {
  const parsed = new Date(`${value}T00:00:00Z`);
  return value >= '2000-01-01' && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const date = (label = 'Date') =>
  z
    .string({ error: `${label} is required` })
    .regex(/^\d{4}-\d{2}-\d{2}$/, `${label} must be formatted as YYYY-MM-DD`)
    .refine(isRealDate, { message: `${label} must be a valid calendar date` });

const dayOfMonth = (label) =>
  z
    .number({ error: `${label} is required` })
    .int(`${label} must be a whole number`)
    .min(1, `${label} must be between 1 and 31`)
    .max(31, `${label} must be between 1 and 31`);

const note = z.string().trim().max(500, 'Note cannot exceed 500 characters');
const requestId = z.string().trim().min(8).max(64).optional();
const categoryName = z
  .string({ error: 'Category name is required' })
  .trim()
  .min(1, 'Category name cannot be empty')
  .max(60, 'Category name cannot exceed 60 characters');
const loanName = z
  .string({ error: 'Loan name is required' })
  .trim()
  .min(1, 'Loan name is required')
  .max(80, 'Loan name cannot exceed 80 characters');

// Records. Categories default to "Other" when none is sent.
export const createSavingSchema = z.object({ amount: amount(), date: date(), note: note.optional().default(''), requestId });
export const updateSavingSchema = z.object({ amount: amount().optional(), date: date().optional(), note: note.optional() });
export const createEntrySchema = createSavingSchema.extend({ categoryId: objectId('Category').optional() });
export const updateEntrySchema = updateSavingSchema.extend({ categoryId: objectId('Category').optional() });

export const listQuerySchema = z
  .object({
    startDate: date('Start date').optional(),
    endDate: date('End date').optional(),
    categoryId: objectId('Category').optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20)
  })
  .refine((query) => !query.startDate || !query.endDate || query.startDate <= query.endDate, {
    path: ['endDate'],
    message: 'End date must be on or after the start date'
  });

export const categoryTypeParamSchema = z.object({
  type: z
    .string()
    .toUpperCase()
    .pipe(z.enum(SPENDWISE_CATEGORY_TYPE_VALUES, { error: 'Category type must be expense or income' }))
});
export const categoryParamsSchema = categoryTypeParamSchema.extend({ id: objectId('Category') });
// The category service requires a budget for expense categories; income categories have none
export const createCategorySchema = z.object({ name: categoryName, budget: amount('Budget amount').optional() });
export const updateCategorySchema = z
  .object({ name: categoryName.optional(), budget: amount('Budget amount').optional() })
  .refine((body) => body.name !== undefined || body.budget !== undefined, { message: 'Enter a category name or a budget amount' });

// Salary
export const salaryConfigSchema = z
  .object({ monthlyAmount: amount('Monthly salary').optional(), expectedDay: dayOfMonth('Expected salary day').optional() })
  .refine((body) => body.monthlyAmount !== undefined || body.expectedDay !== undefined, {
    message: 'Enter a monthly salary or an expected date'
  });
export const confirmSalarySchema = z.object({
  receivedDate: date('Received date'),
  amount: amount('Salary amount').optional(),
  allowCloseDate: z.boolean().optional().default(false)
});
export const updateSalaryRecordSchema = z.object({
  receivedDate: date('Received date').optional(),
  amount: amount('Salary amount').optional()
});

// Loans
export const createLoanSchema = z.object({
  name: loanName,
  totalAmount: amount('Total loan amount'),
  dueDay: dayOfMonth('Monthly due date'),
  requestId
});
export const updateLoanSchema = z.object({
  name: loanName.optional(),
  totalAmount: amount('Total loan amount').optional(),
  dueDay: dayOfMonth('Monthly due date').optional()
});
export const loanPaymentSchema = z.object({
  amount: amount('Payment amount'),
  date: date('Payment date'),
  time: z.string({ error: 'Payment time is required' }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Payment time must be formatted as HH:mm'),
  requestId
});

// 365-Day Savings Challenge
const challengeYear = z.coerce.number({ error: 'Year must be a number' }).int('Year must be a whole number').min(2000, 'Invalid year').max(2100, 'Invalid year');
export const challengeQuerySchema = z.object({ clientDate: z.string().optional(), year: challengeYear.optional() });
export const completeBoxSchema = z.object({
  year: challengeYear,
  number: z
    .number({ error: 'Box number is required' })
    .int('Box number must be a whole number')
    .min(1, `Box number must be between 1 and ${CHALLENGE_BOXES}`)
    .max(CHALLENGE_BOXES, `Box number must be between 1 and ${CHALLENGE_BOXES}`)
});

export const idParamSchema = z.object({ id: objectId('ID') });
export const loanPaymentParamsSchema = z.object({ id: objectId('Loan ID'), paymentId: objectId('Payment ID') });
