import fs from 'node:fs/promises';
import path from 'node:path';
import { FRAME_SIZE, MAX_CLIP_SECONDS } from '../constants/three-second-video.js';
import { AppError } from '../utils/app-error.js';
import { inspectVideo, runFfmpeg } from '../utils/ffmpeg.js';
import { readFileType } from '../utils/file-type.js';

const FPS = 30;
const MAX_FRAMES = FPS * MAX_CLIP_SECONDS;
const SAMPLE_RATE = 48000;
const AAC_BLOCK = 1024; // samples; sound is stored in whole blocks
const WEBM_SIGNATURE = '1a45dfa3';
const QUIET = ['-v', 'error', '-y'];

const unsupported = () => new AppError('This file is not a supported video. Use MP4, MOV or WebM.', 415);
const unreadable = () => new AppError('This video could not be read. It may be damaged. Please try another one.', 422);

/** The FFmpeg reader for a file, decided by its content. Naming it keeps every other reader closed. */
async function findFormat(filePath) {
  if ((await readFileType(filePath, ''))?.kind === 'video') return 'mov';
  const handle = await fs.open(filePath, 'r');
  try {
    const { buffer } = await handle.read(Buffer.alloc(4), 0, 4, 0);
    if (buffer.toString('hex') === WEBM_SIGNATURE) return 'matroska';
  } finally {
    await handle.close();
  }
  throw unsupported();
}

export class ClipProcessingService {
  /**
   * Makes the clip of a day: the chosen part of a video, at most 3 seconds, in the one format all
   * clips of a year share. Nothing is cropped; what is left of the frame is black. A shorter video
   * keeps its length. Needs to happen once, and the yearly film then joins the clips as they are.
   * @returns {Promise<{ path: string, size: number, duration: number, width: number, height: number }>}
   */
  static async createClip({ filePath, startTime, duration, frame, folder }) {
    const format = await findFormat(filePath);
    const source = await inspectVideo(filePath, format);
    if (!source.hasVideo) throw unsupported();
    if (source.duration !== null && startTime >= source.duration) {
      throw AppError.badRequest('Validation failed', [{ field: 'startTime', message: 'The chosen part is after the end of the video' }]);
    }

    const { width, height } = FRAME_SIZE[frame];
    const input = ['-protocol_whitelist', 'file', '-f', format, ...(startTime > 0 ? ['-ss', String(startTime)] : []), '-i', filePath];
    const picturePath = path.join(folder, 'picture.mp4');
    const clipPath = path.join(folder, 'clip.mp4');

    let frames;
    try {
      const progress = await runFfmpeg([
        ...QUIET, '-progress', 'pipe:1', '-threads', '1', '-filter_threads', '1', ...input,
        '-map', '0:v:0', '-t', String(duration), '-an', '-sn', '-dn',
        // No place or device details, and no rotation mark: the picture itself is turned upright
        '-map_metadata', '-1',
        '-vf', `fps=${FPS},scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${width}:${height}:-1:-1:color=black,setsar=1,format=yuv420p`,
        '-frames:v', String(MAX_FRAMES),
        '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high', '-level', '3.1',
        '-crf', '23', '-maxrate', '2500k', '-bufsize', '5000k',
        '-g', String(FPS), '-keyint_min', String(FPS), '-sc_threshold', '0', '-rc-lookahead', '10', '-threads', '1',
        '-video_track_timescale', '15360', picturePath
      ]);
      frames = Number(progress.match(/^frame=\s*(\d+)/gm)?.at(-1).split('=')[1] ?? 0);
    } catch (error) {
      if (error.isOperational) throw error;
      console.error('[ThreeSecondVideo] Video could not be converted:', error.message);
      throw unreadable();
    }
    if (!(frames > 0)) throw unreadable();

    // Every clip gets sound of the same kind, silence if it has none. It never outlasts the picture.
    const samples = Math.floor((frames * SAMPLE_RATE) / FPS / AAC_BLOCK) * AAC_BLOCK;
    const addSound = (soundInput) =>
      runFfmpeg([
        ...QUIET, '-i', picturePath, ...soundInput,
        '-filter_complex', `[1:a:0]aresample=${SAMPLE_RATE}:async=1:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=end_sample=${Math.max(samples, AAC_BLOCK)}[sound]`,
        '-map', '0:v:0', '-map', '[sound]', '-map_metadata', '-1',
        '-c:v', 'copy', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', clipPath
      ]);
    const silence = ['-f', 'lavfi', '-i', `anullsrc=r=${SAMPLE_RATE}:cl=stereo`];
    await addSound(source.hasAudio ? input : silence).catch((error) => {
      if (!source.hasAudio) throw error;
      // A sound track that cannot be read must not cost the day its video
      console.error('[ThreeSecondVideo] Sound could not be converted:', error.message);
      return addSound(silence);
    });

    return { path: clipPath, size: (await fs.stat(clipPath)).size, duration: frames / FPS, width, height };
  }

  /** Joins clips of one year in the given order, without encoding them again. */
  static async joinClips({ clipPaths, folder }) {
    const filmPath = path.join(folder, 'film.mp4');
    const listPath = path.join(folder, 'clips.txt');
    // Names only, made by this server. FFmpeg looks for them beside the list.
    await fs.writeFile(listPath, clipPaths.map((clipPath) => `file '${path.basename(clipPath)}'`).join('\n'));
    await runFfmpeg([...QUIET, '-f', 'concat', '-safe', '1', '-i', listPath, '-map', '0', '-c', 'copy', '-movflags', '+faststart', filmPath], {
      timeoutMs: 20 * 60 * 1000
    });
    const { duration } = await inspectVideo(filmPath, 'mov');
    return { path: filmPath, size: (await fs.stat(filmPath)).size, duration };
  }
}
