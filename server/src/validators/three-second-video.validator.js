import { z } from 'zod';
import { FRAME, FRAME_VALUES, MAX_VIDEO_YEAR, MIN_CLIP_SECONDS, MAX_CLIP_SECONDS, MIN_VIDEO_YEAR } from '../constants/three-second-video.js';

function isRealDate(value) {
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const year = z.coerce
  .number({ error: 'Year must be a number' })
  .int('Year must be a whole number')
  .min(MIN_VIDEO_YEAR, `Year must be ${MIN_VIDEO_YEAR} or later`)
  .max(MAX_VIDEO_YEAR, `Year must be ${MAX_VIDEO_YEAR} or earlier`);
const clientDate = z.string().optional(); // kept for resolveUserToday, which checks it

export const todayQuerySchema = z.object({ clientDate });
export const yearQuerySchema = z.object({ clientDate, year: year.optional() });
export const filmQuerySchema = z.object({ download: z.enum(['0', '1']).optional() });
export const yearParamSchema = z.object({ year });
export const dateParamSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be formatted as YYYY-MM-DD')
    .refine(isRealDate, { message: 'Date must be a valid calendar date' })
});

/** The chosen part of the video. Without one, its first three seconds are kept. */
export const clipFieldsSchema = z.object({
  startTime: z.coerce.number({ error: 'Start must be a number' }).min(0, 'Start cannot be negative').max(24 * 60 * 60).optional().default(0),
  duration: z.coerce
    .number({ error: 'Length must be a number' })
    .min(MIN_CLIP_SECONDS, `Choose at least ${MIN_CLIP_SECONDS} seconds`)
    .max(MAX_CLIP_SECONDS, `A clip can be up to ${MAX_CLIP_SECONDS} seconds`)
    .optional()
    .default(MAX_CLIP_SECONDS),
  frame: z.enum(FRAME_VALUES, { error: 'Choose landscape or portrait' }).optional().default(FRAME.LANDSCAPE)
});
