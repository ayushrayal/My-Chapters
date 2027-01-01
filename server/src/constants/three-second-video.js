/** The longest a saved clip can be, and the shortest part that can be chosen. In seconds. */
export const MAX_CLIP_SECONDS = 3;
export const MIN_CLIP_SECONDS = 0.5;

/** How long a clip can be replaced after its own upload. Afterwards it is locked for good. */
export const REPLACE_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * The shape of a year. Every clip of a year is stored in it, which is what lets the yearly film be
 * joined without encoding anything again. It is chosen with the first clip and then stays.
 */
export const FRAME = Object.freeze({ LANDSCAPE: 'LANDSCAPE', PORTRAIT: 'PORTRAIT' });
export const FRAME_VALUES = Object.freeze(Object.values(FRAME));
export const FRAME_SIZE = Object.freeze({
  [FRAME.LANDSCAPE]: Object.freeze({ width: 1280, height: 720 }),
  [FRAME.PORTRAIT]: Object.freeze({ width: 720, height: 1280 })
});

export const FILM_STATUS = Object.freeze({ GENERATING: 'GENERATING', READY: 'READY', FAILED: 'FAILED' });
export const FILM_STATUS_VALUES = Object.freeze(Object.values(FILM_STATUS));

/** A server that makes a film renews its claim. Without that, another start may take over. */
export const FILM_LEASE_MS = 2 * 60 * 1000;
/** Attempts that end without an error, because the server was stopped, before the film counts as failed. */
export const MAX_FILM_ATTEMPTS = 5;
export const FILM_DOWNLOAD_CONCURRENCY = 4;

export const MIN_VIDEO_YEAR = 2000;
export const MAX_VIDEO_YEAR = 2100;
