import { execFile, spawn } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';
import { env } from '../config/env.js';
import { AppError } from './app-error.js';
import { createLimiter } from './concurrency.js';

const MAX_LOG_LENGTH = 20000; // phones write a lot about a video before its length

// One at a time: a small server has the memory for one video, not for two
const limitRuns = createLimiter(1);
let programPromise = null;

/** FFMPEG_PATH, then the installed program (Render has one), then the package for local development. */
async function findProgram() {
  const candidates = [env.FFMPEG_PATH, 'ffmpeg', await import('ffmpeg-static').then((module) => module.default).catch(() => null)];
  for (const program of candidates.filter(Boolean)) {
    try {
      await promisify(execFile)(program, ['-version'], { windowsHide: true });
      return program;
    } catch {
      // try the next one
    }
  }
  return null;
}

/** The FFmpeg that is used, or null. */
export async function findFfmpeg() {
  programPromise ??= findProgram();
  const program = await programPromise;
  if (!program) programPromise = null; // it may be installed later
  return program;
}

async function execute(args, { timeoutMs, cwd }) {
  const program = await findFfmpeg();
  if (!program) throw new AppError('Video processing is not set up on the server. FFmpeg is missing.', 503);
  return new Promise((resolve, reject) => {
    const child = spawn(program, ['-hide_banner', '-nostdin', ...args], { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    // The API stays responsive while a video is processed
    try {
      os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
    } catch {
      // not allowed everywhere, and not needed
    }
    let output = '';
    let log = '';
    child.stdout.on('data', (chunk) => (output = (output + chunk).slice(-MAX_LOG_LENGTH)));
    child.stderr.on('data', (chunk) => (log = log.length < MAX_LOG_LENGTH ? log + chunk : log));
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, output, log });
    });
  });
}

/** Runs FFmpeg without blocking the server. Rejects when it fails or takes longer than `timeoutMs`. */
export function runFfmpeg(args, { timeoutMs = 5 * 60 * 1000, cwd } = {}) {
  return limitRuns(async () => {
    const result = await execute(args, { timeoutMs, cwd });
    if (result.code !== 0) throw new Error(`FFmpeg ended with ${result.signal || result.code}: ${result.log.trim().slice(0, 1000)}`);
    return result.output;
  });
}

/**
 * What a video file really contains, read by FFmpeg and not from its name.
 * @returns {Promise<{ duration: number | null, hasVideo: boolean, hasAudio: boolean }>} duration is
 *   null for recordings that do not say how long they are
 */
export async function inspectVideo(filePath, format) {
  // Without an output FFmpeg prints what it found and ends with an error, which is expected here
  const { log } = await limitRuns(() =>
    execute(['-protocol_whitelist', 'file', ...(format ? ['-f', format] : []), '-i', filePath], { timeoutMs: 60 * 1000 })
  );
  const [, hours, minutes, seconds] = log.match(/Duration: (\d+):(\d+):([\d.]+)/) || [];
  return {
    duration: hours === undefined ? null : Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds),
    hasVideo: /Stream #0:\d+.*: Video: (?!.*\(attached pic\))/.test(log),
    hasAudio: /Stream #0:\d+.*: Audio: (?!none)/.test(log)
  };
}
