const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif'];
const VIDEO_EXTENSIONS = ['mp4', 'm4v', 'mov'];
const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'aac'];

const toAccept = (extensions) => extensions.map((extension) => `.${extension}`).join(',');
export const MEDIA_ACCEPT = `image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,${toAccept([...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS])}`;
export const AUDIO_ACCEPT = `audio/mpeg,audio/mp4,audio/aac,${toAccept(AUDIO_EXTENSIONS)}`;

const DEFAULT_LIMITS = { image: 25 * 1024 * 1024, video: 100 * 1024 * 1024, audio: 25 * 1024 * 1024 };
const LABELS = { image: 'Photos', video: 'Videos', audio: 'Audio files' };

/** 'image', 'video', 'audio' or null. The extension decides: some browsers send no MIME type for HEIC. */
export function getFileKind(file) {
  const extension = file.name.split('.').pop().toLowerCase();
  if (IMAGE_EXTENSIONS.includes(extension)) return 'image';
  if (VIDEO_EXTENSIONS.includes(extension)) return 'video';
  if (AUDIO_EXTENSIONS.includes(extension)) return 'audio';
  return null;
}

export function formatFileSize(bytes) {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function checkSize(file, kind, limits) {
  const limit = limits?.[kind] ?? DEFAULT_LIMITS[kind];
  if (file.size === 0) return 'This file is empty';
  return file.size > limit ? `${LABELS[kind]} can be up to ${formatFileSize(limit)}. This one is ${formatFileSize(file.size)}.` : null;
}

/** @returns {string|null} Why the photo or video cannot be uploaded */
export function getMediaFileError(file, limits) {
  const kind = getFileKind(file);
  if (kind !== 'image' && kind !== 'video') return 'Use JPG, PNG, WebP, GIF or HEIC photos, and MP4 or MOV videos';
  return checkSize(file, kind, limits);
}

export function getAudioFileError(file, limits) {
  return getFileKind(file) === 'audio' ? checkSize(file, 'audio', limits) : 'Use an MP3, M4A or AAC file';
}

const PREVIEW_WIDTH = 320;
let previewChain = Promise.resolve();

async function createPreview(file) {
  const bitmap = await createImageBitmap(file, { resizeWidth: PREVIEW_WIDTH, resizeQuality: 'medium' });
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
  return URL.createObjectURL(blob);
}

/**
 * A small preview of a chosen photo, or null if this browser cannot read it (HEIC in Chrome).
 * Photos are shrunk one at a time: showing twenty 12 MP originals would exhaust a phone's memory.
 */
export function getPhotoPreview(file) {
  const preview = previewChain.then(() => createPreview(file)).catch(() => null);
  previewChain = preview;
  return preview;
}

// About 3000 x 2300 for a usual photo: more than any screen here shows, and sharp when zoomed in
const MAX_UPLOAD_PIXELS = 7e6;
const UPLOAD_QUALITY = 0.85;
const MIN_SHRINK_SIZE = 1.5 * 1024 * 1024;
let shrinkChain = Promise.resolve();

async function createSmallerPhoto(file) {
  const bitmap = await createImageBitmap(file); // upright: applies the EXIF orientation
  const canvas = document.createElement('canvas');
  try {
    // By area, not by width, so that a panorama keeps its height
    const scale = Math.min(1, Math.sqrt(MAX_UPLOAD_PIXELS / (bitmap.width * bitmap.height)));
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  } finally {
    bitmap.close();
  }
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', UPLOAD_QUALITY));
  canvas.width = 0; // gives the memory back at once
  if (blob?.type !== 'image/jpeg' || blob.size > file.size * 0.8) return file;
  return new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg', lastModified: file.lastModified });
}

/**
 * A photo as it is sent in a fast upload: usually a fraction of the size, with no visible
 * difference in the gallery. Small photos, videos, and formats that may be animated or transparent
 * are returned as they are, and so is anything this browser cannot read. One at a time, because
 * a decoded photo takes a lot of memory.
 */
export function shrinkPhoto(file) {
  if (!/\.(jpe?g|heic|heif)$/i.test(file.name) || file.size < MIN_SHRINK_SIZE) return Promise.resolve(file);
  const smaller = shrinkChain.then(() => createSmallerPhoto(file)).catch(() => file);
  shrinkChain = smaller;
  return smaller;
}
