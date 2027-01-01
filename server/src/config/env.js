import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// Load environment variables from .env file (supports root or server directory invocation)
dotenv.config();
try {
  dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });
} catch {
  // Ignore fallback failure
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long for cryptographic security'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  ACCESS_CODE: z.string().min(1, 'ACCESS_CODE is required'),
  CLIENT_URL: z.string().url('CLIENT_URL must be a valid URL (e.g. http://localhost:5173)'),
  // Extra browser origins (comma separated) allowed to call the API with credentials
  ALLOWED_ORIGINS: z.string().optional().default(''),
  COOKIE_DOMAIN: z.string().optional().default(''),
  // 'none' is only for a frontend hosted on a different site than the API
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  AUTH_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(45),
  AUTH_CACHE_MAX_ENTRIES: z.coerce.number().int().positive().default(1000),
  SLOW_QUERY_THRESHOLD_MS: z.coerce.number().int().positive().default(100),
  ENABLE_QUERY_PROFILING: z.enum(['true', 'false']).default('true'),
  // MemoSpace storage. Optional, so the rest of the app runs without it.
  IMAGEKIT_PRIVATE_KEY: z.string().trim().optional().default(''),
  IMAGEKIT_URL_ENDPOINT: z
    .string()
    .trim()
    .optional()
    .default('')
    .refine((value) => value === '' || URL.canParse(value), 'IMAGEKIT_URL_ENDPOINT must be a valid URL'),
  // Upload limits. The defaults match ImageKit's free plan; raise them only on a larger plan.
  MEMOSPACE_MAX_IMAGE_MB: z.coerce.number().positive().default(25),
  MEMOSPACE_MAX_VIDEO_MB: z.coerce.number().positive().default(100),
  MEMOSPACE_MAX_AUDIO_MB: z.coerce.number().positive().default(25),
  // Three Second Video. The full video is only kept until its three seconds are cut out.
  THREE_SECOND_VIDEO_MAX_UPLOAD_MB: z.coerce.number().positive().default(200),
  // Pieces of the yearly film. ImageKit's free plan takes files of other types up to 25 MB.
  THREE_SECOND_VIDEO_FILM_PART_MB: z.coerce.number().positive().default(20),
  // Only if FFmpeg is not found by itself
  FFMPEG_PATH: z.string().trim().optional().default('')
});

let parsedEnv;

try {
  parsedEnv = envSchema.parse({
    NODE_ENV: process.env.NODE_ENV,
    PORT: process.env.PORT,
    MONGODB_URI: process.env.MONGODB_URI,
    JWT_SECRET: process.env.JWT_SECRET,
    JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN,
    ACCESS_CODE: process.env.ACCESS_CODE,
    CLIENT_URL: process.env.CLIENT_URL,
    ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS,
    COOKIE_DOMAIN: process.env.COOKIE_DOMAIN,
    COOKIE_SAMESITE: process.env.COOKIE_SAMESITE || undefined,
    AUTH_CACHE_TTL_SECONDS: process.env.AUTH_CACHE_TTL_SECONDS,
    AUTH_CACHE_MAX_ENTRIES: process.env.AUTH_CACHE_MAX_ENTRIES,
    SLOW_QUERY_THRESHOLD_MS: process.env.SLOW_QUERY_THRESHOLD_MS,
    ENABLE_QUERY_PROFILING: process.env.ENABLE_QUERY_PROFILING,
    IMAGEKIT_PRIVATE_KEY: process.env.IMAGEKIT_PRIVATE_KEY,
    IMAGEKIT_URL_ENDPOINT: process.env.IMAGEKIT_URL_ENDPOINT,
    MEMOSPACE_MAX_IMAGE_MB: process.env.MEMOSPACE_MAX_IMAGE_MB || undefined,
    MEMOSPACE_MAX_VIDEO_MB: process.env.MEMOSPACE_MAX_VIDEO_MB || undefined,
    MEMOSPACE_MAX_AUDIO_MB: process.env.MEMOSPACE_MAX_AUDIO_MB || undefined,
    THREE_SECOND_VIDEO_MAX_UPLOAD_MB: process.env.THREE_SECOND_VIDEO_MAX_UPLOAD_MB || undefined,
    THREE_SECOND_VIDEO_FILM_PART_MB: process.env.THREE_SECOND_VIDEO_FILM_PART_MB || undefined,
    FFMPEG_PATH: process.env.FFMPEG_PATH
  });
} catch (error) {
  if (error instanceof z.ZodError) {
    const issues = error.issues
      .map((issue) => ` - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    console.error(`\x1b[31m[Environment Validation Error] Application startup aborted:\n${issues}\x1b[0m`);
  } else {
    console.error('\x1b[31m[Environment Validation Error] Failed to load configuration.\x1b[0m');
  }
  process.exit(1);
}

export const env = Object.freeze(parsedEnv);

