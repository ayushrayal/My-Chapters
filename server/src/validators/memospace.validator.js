import { z } from 'zod';
import {
  DEFAULT_MUSIC_VOLUME,
  MAX_DESCRIPTION_LENGTH,
  MAX_FILES_PER_REQUEST,
  MAX_MUSIC_SECONDS,
  MAX_NOTE_LENGTH,
  MAX_TEMPLATE_NAME_LENGTH,
  MAX_TITLE_LENGTH,
  MAX_WAVEFORM_POINTS,
  MIN_MUSIC_SECONDS
} from '../constants/memospace.js';

const objectId = (label) => z.string({ error: `${label} is required` }).regex(/^[0-9a-fA-F]{24}$/, `Invalid ${label.toLowerCase()} format`);

const title = z
  .string({ error: 'Memory title is required' })
  .trim()
  .min(1, 'Memory title is required')
  .max(MAX_TITLE_LENGTH, `Memory title cannot exceed ${MAX_TITLE_LENGTH} characters`);

const travelDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Travel date must be formatted as YYYY-MM-DD')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    return value >= '1900-01-01' && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, 'Travel date must be a valid calendar date')
  .nullable();

const description = z.string().trim().max(MAX_DESCRIPTION_LENGTH, `Memory note cannot exceed ${MAX_DESCRIPTION_LENGTH} characters`);

const templateId = z.string({ error: 'Choose a gallery template' }).trim().min(1, 'Choose a gallery template').max(60);

const MAX_SONG_SECONDS = 24 * 60 * 60;
const ROUNDING = 0.001; // 70.1 - 10.1 is not exactly 60
const songTime = z.number({ error: 'Choose a part of the song' }).min(0, 'Choose a part of the song').max(MAX_SONG_SECONDS);
const music = z
  .object({
    songId: objectId('Song'),
    startTime: songTime,
    endTime: songTime,
    volume: z.number().min(0).max(1).optional().default(DEFAULT_MUSIC_VOLUME)
  })
  .refine(({ startTime, endTime }) => endTime - startTime >= MIN_MUSIC_SECONDS - ROUNDING, {
    path: ['endTime'],
    message: `Choose at least ${MIN_MUSIC_SECONDS} second of the song`
  })
  .refine(({ startTime, endTime }) => endTime - startTime <= MAX_MUSIC_SECONDS + ROUNDING, {
    path: ['endTime'],
    message: `The chosen part can be up to ${MAX_MUSIC_SECONDS} seconds long`
  })
  .nullable();

export const createMemorySchema = z.object({
  title,
  travelDate: travelDate.optional().default(null),
  description: description.optional().default(''),
  templateId,
  music: music.optional().default(null)
});

export const updateMemorySchema = z
  .object({
    title: title.optional(),
    travelDate: travelDate.optional(),
    description: description.optional(),
    templateId: templateId.optional(),
    music: music.optional(),
    coverMediaId: objectId('Cover photo').nullable().optional()
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), { message: 'Nothing to update' });

export const renameTemplateSchema = z.object({
  name: z
    .string({ error: 'Template name is required' })
    .trim()
    .min(1, 'Template name is required')
    .max(MAX_TEMPLATE_NAME_LENGTH, `Template name cannot exceed ${MAX_TEMPLATE_NAME_LENGTH} characters`)
});

export const updateMediaSchema = z.object({
  note: z.string({ error: 'Note is required' }).trim().max(MAX_NOTE_LENGTH, `Note cannot exceed ${MAX_NOTE_LENGTH} characters`)
});

export const reorderMediaSchema = z.object({
  mediaIds: z.array(objectId('Media ID'), { error: 'The new order is required' }).min(1, 'The new order is required')
});

// Multipart text fields, one per file and in the same order as the files
const perFile = (item) => z.preprocess((value) => (value === undefined ? [] : [value].flat()), z.array(item).max(MAX_FILES_PER_REQUEST));
export const uploadFieldsSchema = z.object({
  requestId: perFile(z.string().trim().min(8, 'Invalid request ID').max(64, 'Invalid request ID')),
  sortOrder: perFile(z.coerce.number().int().min(0).max(1_000_000))
});

// Multipart text fields that come with a song. The waveform is sent as "12,80,45".
export const uploadSongSchema = z.object({
  duration: z.coerce
    .number({ error: 'The length of the song is missing' })
    .min(MIN_MUSIC_SECONDS, 'This song is too short')
    .max(MAX_SONG_SECONDS, 'This song is too long'),
  waveform: z.preprocess(
    (value) => (value ? String(value).split(',') : []),
    z.array(z.coerce.number().int().min(0).max(100)).max(MAX_WAVEFORM_POINTS)
  )
});

const page = z.coerce.number().int().min(1).optional().default(1);
export const listMemoriesQuerySchema = z.object({ page, limit: z.coerce.number().int().min(1).max(60).optional().default(24) });
export const listMediaQuerySchema = z.object({ page, limit: z.coerce.number().int().min(1).max(200).optional().default(60) });

export const templateParamsSchema = z.object({ templateId });
export const memoryParamsSchema = z.object({ memoryId: objectId('Memory ID') });
export const mediaParamsSchema = memoryParamsSchema.extend({ mediaId: objectId('Media ID') });
