import { z } from 'zod';
import { CHECK_IN_RESULT_VALUES, EVERY_DAY, HABIT_TYPE_VALUES, MAX_HABIT_YEAR, MIN_HABIT_YEAR } from '../constants/habitflow.js';

const objectId = (label) => z.string({ error: `${label} is required` }).regex(/^[0-9a-fA-F]{24}$/, `Invalid ${label.toLowerCase()} format`);

function isRealDate(value) {
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const date = (label) =>
  z
    .string({ error: `${label} is required` })
    .regex(/^\d{4}-\d{2}-\d{2}$/, `${label} must be formatted as YYYY-MM-DD`)
    .refine(isRealDate, { message: `${label} must be a valid calendar date` });

const name = z
  .string({ error: 'Habit name is required' })
  .trim()
  .min(1, 'Habit name is required')
  .max(80, 'Habit name cannot exceed 80 characters');
const description = z.string().trim().max(500, 'Description cannot exceed 500 characters');
const type = z.enum(HABIT_TYPE_VALUES, { error: 'Choose Build or Quit' });
const startDate = date('Start date');
const weekdays = z
  .array(z.number().int().min(1, 'Invalid weekday').max(7, 'Invalid weekday'))
  .min(1, 'Choose at least one day')
  .refine((days) => new Set(days).size === days.length, { message: 'Each weekday can be chosen once' });

export const createHabitSchema = z.object({
  name,
  description: description.optional().default(''),
  type,
  startDate,
  weekdays: weekdays.optional().default([...EVERY_DAY]),
  requestId: z.string().trim().min(8).max(64).optional()
});
export const updateHabitSchema = z
  .object({
    name: name.optional(),
    description: description.optional(),
    type: type.optional(),
    startDate: startDate.optional(),
    weekdays: weekdays.optional()
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), { message: 'Nothing to update' });

export const checkInSchema = z.object({
  result: z.enum(CHECK_IN_RESULT_VALUES, { error: 'Choose a result' }),
  reason: z.string().trim().max(500, 'Reason cannot exceed 500 characters').optional().default('')
});

export const habitParamSchema = z.object({ id: objectId('ID') });
export const checkInParamSchema = habitParamSchema.extend({ date: date('Date') });

const clientDate = z.string().optional(); // kept for resolveUserToday, which checks it
export const yearQuerySchema = z.object({
  clientDate,
  year: z.coerce
    .number({ error: 'Year must be a number' })
    .int('Year must be a whole number')
    .min(MIN_HABIT_YEAR, `Year must be ${MIN_HABIT_YEAR} or later`)
    .max(MAX_HABIT_YEAR, `Year must be ${MAX_HABIT_YEAR} or earlier`)
    .optional()
});
export const deleteQuerySchema = z.object({ clientDate, history: z.enum(['keep', 'delete']).optional().default('keep') });
