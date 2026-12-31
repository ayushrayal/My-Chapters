import { z } from 'zod';
import { MAX_GOAL_YEAR, MIN_GOAL_YEAR } from '../constants/yearly-goals.js';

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

const title = z
  .string({ error: 'Title is required' })
  .trim()
  .min(1, 'Title cannot be empty')
  .max(200, 'Title cannot exceed 200 characters');
const description = z.string().trim().max(2000, 'Note cannot exceed 2000 characters');
const targetDate = date('Target date').nullable();

// Goals, Tasks, Subtasks and Mini-tasks have the same editable fields. The year and the level are
// decided by the server, so they are not accepted here.
export const createPlanSchema = z.object({
  title,
  description: description.optional().default(''),
  targetDate: targetDate.optional().default(null),
  requestId: z.string().trim().min(8).max(64).optional()
});
export const updatePlanSchema = z
  .object({ title: title.optional(), description: description.optional(), targetDate: targetDate.optional() })
  .refine((body) => Object.values(body).some((value) => value !== undefined), { message: 'Nothing to update' });

export const completionSchema = z.object({
  date: date('Completion date'),
  time: z
    .string({ error: 'Completion time is required' })
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Completion time must be formatted as HH:mm')
});

export const reflectionSchema = z.object({
  reflection: z.string({ error: 'Reflection is required' }).trim().max(5000, 'Reflection cannot exceed 5000 characters')
});

export const idParamSchema = z.object({ id: objectId('ID') });
export const yearQuerySchema = z.object({
  clientDate: z.string().optional(), // kept for resolveUserToday, which checks it
  year: z.coerce
    .number({ error: 'Year must be a number' })
    .int('Year must be a whole number')
    .min(MIN_GOAL_YEAR, `Year must be ${MIN_GOAL_YEAR} or later`)
    .max(MAX_GOAL_YEAR, `Year must be ${MAX_GOAL_YEAR} or earlier`)
    .optional()
});
