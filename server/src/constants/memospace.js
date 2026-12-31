/**
 * Gallery templates. Add an entry here (and a renderer in the client's template registry) to
 * offer a new one. `id` is stored on every memory, so it must never change; the name shown to
 * the user can be edited per Space.
 */
export const GALLERY_TEMPLATES = Object.freeze([
  Object.freeze({ id: 'curved-gallery', type: 'curved-gallery', defaultName: 'Curved Gallery', isActive: true }),
  Object.freeze({ id: 'orbit-gallery', type: 'orbit-gallery', defaultName: 'Orbit Gallery', isActive: true }),
  Object.freeze({ id: '3d-world-gallery', type: '3d-world-gallery', defaultName: '3D World Gallery', isActive: true }),
  Object.freeze({ id: 'memory-book', type: 'memory-book', defaultName: 'Memory Book', isActive: true })
]);

export const GALLERY_TEMPLATE_IDS = GALLERY_TEMPLATES.map((template) => template.id);

export const MEDIA_TYPE = Object.freeze({ IMAGE: 'image', VIDEO: 'video' });
export const MEDIA_TYPE_VALUES = Object.values(MEDIA_TYPE);

export const MAX_TITLE_LENGTH = 120;
export const MAX_NOTE_LENGTH = 2000;
export const MAX_DESCRIPTION_LENGTH = 500;
export const MAX_TEMPLATE_NAME_LENGTH = 40;

// Background music: the part of a song that repeats while a memory is open
export const MIN_MUSIC_SECONDS = 1;
export const MAX_MUSIC_SECONDS = 60;
export const DEFAULT_MUSIC_VOLUME = 0.6;
export const MAX_WAVEFORM_POINTS = 240;

// One request may carry several files, but the client sends one per request so that each has its
// own progress and retry. Larger collections are sent as more requests; there is no total limit.
export const MAX_FILES_PER_REQUEST = 10;

// Files sent to ImageKit at the same time, across all requests of this server process
export const IMAGEKIT_UPLOAD_CONCURRENCY = 5;

export const CLEANUP_KIND = Object.freeze({ FILE: 'file', FOLDER: 'folder' });
