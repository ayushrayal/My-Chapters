import { env } from './env.js';

function toOrigin(value) {
  try {
    return new URL(value.trim()).origin;
  } catch {
    return null;
  }
}

const approvedOrigins = new Set(
  [env.CLIENT_URL, ...env.ALLOWED_ORIGINS.split(',')].map(toOrigin).filter(Boolean)
);

const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/**
 * Whether a browser origin may call the API with the user's cookies.
 * Localhost on any port is accepted outside production only.
 * @param {string} origin
 * @returns {boolean}
 */
export function isApprovedOrigin(origin) {
  if (approvedOrigins.has(origin)) return true;
  return env.NODE_ENV !== 'production' && LOCAL_ORIGIN.test(origin);
}
