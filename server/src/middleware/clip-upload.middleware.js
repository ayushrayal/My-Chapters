import fs from 'node:fs/promises';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import multer from 'multer';
import { env } from '../config/env.js';
import { AppError } from '../utils/app-error.js';

const upload = multer({
  // The full video only waits on disk for its three seconds to be cut out. It is never stored.
  storage: multer.diskStorage({
    destination: os.tmpdir(),
    filename: (_req, _file, callback) => callback(null, `three-second-video-${randomUUID()}`)
  }),
  limits: { fileSize: env.THREE_SECOND_VIDEO_MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 3, fieldSize: 50, fieldNameSize: 50 },
  defParamCharset: 'utf8',
  // The content is checked after the upload in every case
  fileFilter: (_req, file, callback) => {
    if (/^video\//.test(file.mimetype) || file.mimetype === 'application/octet-stream') callback(null, true);
    else callback(new AppError('This file is not a supported video. Use MP4, MOV or WebM.', 415));
  }
}).single('video');

function toAppError(error) {
  if (!(error instanceof multer.MulterError)) return error;
  if (error.code === 'LIMIT_FILE_SIZE') {
    return new AppError(`Videos can be up to ${env.THREE_SECOND_VIDEO_MAX_UPLOAD_MB} MB. Shorten this one on your device first.`, 413);
  }
  return AppError.badRequest('The upload could not be read. Please try again.');
}

/** Receives one video. If the request ends before `storeReceivedFiles` takes it over, it is removed. */
export function receiveClip(req, res, next) {
  upload(req, res, (error) => {
    req.receivedFiles = req.file ? [req.file] : [];
    const files = req.receivedFiles;
    res.once('close', () => {
      if (!req.isStoringFiles) files.forEach((file) => fs.rm(file.path, { force: true }).catch(() => {}));
    });
    next(error && toAppError(error));
  });
}
