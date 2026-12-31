import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import multer from 'multer';
import { env } from '../config/env.js';
import { MAX_FILES_PER_REQUEST } from '../constants/memospace.js';
import { AppError } from '../utils/app-error.js';
import { readFileType } from '../utils/file-type.js';

const MB = 1024 * 1024;

export const UPLOAD_LIMITS = Object.freeze({
  image: env.MEMOSPACE_MAX_IMAGE_MB * MB,
  video: env.MEMOSPACE_MAX_VIDEO_MB * MB,
  audio: env.MEMOSPACE_MAX_AUDIO_MB * MB
});

const LABELS = { image: 'Photos', video: 'Videos', audio: 'Audio files' };
const UNSUPPORTED = {
  media: 'This file type is not supported. Use JPG, PNG, WebP, GIF or HEIC photos, and MP4 or MOV videos.',
  audio: 'This audio type is not supported. Use MP3, M4A or AAC.'
};

const tooLarge = (kind) => `${LABELS[kind]} can be up to ${UPLOAD_LIMITS[kind] / MB} MB`;

function createUpload(maxFileSize, maxFiles, allowedTypes, fieldSize = 200) {
  return multer({
    // Files go to disk, never to memory
    storage: multer.diskStorage({
      destination: os.tmpdir(),
      filename: (_req, _file, callback) => callback(null, `memospace-${randomUUID()}`)
    }),
    limits: { fileSize: maxFileSize, files: maxFiles, fields: maxFiles * 2, fieldSize, fieldNameSize: 50 },
    defParamCharset: 'utf8',
    // Browsers send application/octet-stream for types they do not know (HEIC on Windows).
    // The content is checked after the upload in every case.
    fileFilter: (_req, file, callback) => {
      if (allowedTypes.test(file.mimetype) || file.mimetype === 'application/octet-stream') callback(null, true);
      else callback(new AppError(file.fieldname === 'audio' ? UNSUPPORTED.audio : UNSUPPORTED.media, 415));
    }
  });
}

const mediaUpload = createUpload(Math.max(UPLOAD_LIMITS.image, UPLOAD_LIMITS.video), MAX_FILES_PER_REQUEST, /^(image|video)\//);
const AUDIO_TYPES = /^audio\/|^video\/mp4$/;
const audioUpload = createUpload(UPLOAD_LIMITS.audio, 1, AUDIO_TYPES);
const songUpload = createUpload(UPLOAD_LIMITS.audio, 1, AUDIO_TYPES, 1000); // the waveform is a longer field

function toAppError(error, kind) {
  if (!(error instanceof multer.MulterError)) return error;
  if (error.code === 'LIMIT_FILE_SIZE') return new AppError(tooLarge(kind), 413);
  if (error.code === 'LIMIT_FILE_COUNT') return AppError.badRequest(`Send at most ${MAX_FILES_PER_REQUEST} files per request`);
  return AppError.badRequest('The upload could not be read. Please try again.');
}

function removeFiles(files) {
  return Promise.all(files.map((file) => fs.rm(file.path, { force: true }).catch(() => {})));
}

/** Runs multer. If the request ends before a handler takes over the files, they are removed. */
function receive(middleware, kind) {
  return (req, res, next) => {
    middleware(req, res, (error) => {
      req.receivedFiles = req.files || (req.file ? [req.file] : []);
      const files = req.receivedFiles;
      res.once('close', () => {
        if (!req.isStoringFiles) removeFiles(files);
      });
      next(error && toAppError(error, kind));
    });
  };
}

/** Removes the temporary files only when the handler is done, even if the browser left earlier. */
export function storeReceivedFiles(handler) {
  return async (req, res) => {
    req.isStoringFiles = true;
    try {
      return await handler(req, res);
    } finally {
      await removeFiles(req.receivedFiles);
    }
  };
}

export const receiveMedia = receive(mediaUpload.array('files', MAX_FILES_PER_REQUEST), 'video');
export const receiveAudio = receive(audioUpload.single('audio'), 'audio');
export const receiveSong = receive(songUpload.single('audio'), 'audio');

/**
 * Checks the real type and size of a received file.
 * @param {Express.Multer.File} file
 * @param {'media'|'audio'} expected
 */
export async function inspectFile(file, expected) {
  const declared = expected === 'audio' ? 'audio/unknown' : file.mimetype.startsWith('audio/') ? '' : file.mimetype;
  const type = await readFileType(file.path, declared);
  const isExpected = type && (expected === 'audio' ? type.kind === 'audio' : type.kind !== 'audio');
  if (!isExpected) throw new AppError(UNSUPPORTED[expected], 415);
  if (file.size > UPLOAD_LIMITS[type.kind]) throw new AppError(tooLarge(type.kind), 413);
  return {
    ...type,
    path: file.path,
    size: file.size,
    originalName: path.basename(file.originalname || '').slice(0, 255)
  };
}
