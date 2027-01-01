import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { findFfmpeg, runFfmpeg } from '../src/utils/ffmpeg.js';

const quiet = ['-v', 'error', '-y'];

/** Makes a real video file: a colour or a moving test picture, with or without sound. */
export async function makeVideo(folder, name, { size = '640x360', seconds = 3, fps = 30, color, sound = true, rotation, codec = [] } = {}) {
  const file = path.join(folder, name);
  const picture = color ? `color=c=${color}:s=${size}:r=${fps}:d=${seconds}` : `testsrc2=s=${size}:r=${fps}:d=${seconds}`;
  const isWebm = name.endsWith('.webm');
  const plain = rotation ? path.join(folder, `plain-${name}`) : file;
  await runFfmpeg([
    ...quiet, '-f', 'lavfi', '-i', picture,
    ...(sound ? ['-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`] : []),
    ...(isWebm ? ['-c:v', 'libvpx', '-c:a', 'libopus'] : ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac']),
    ...codec, plain
  ]);
  if (rotation) await rotate(plain, file, rotation);
  return file;
}

/** Marks a video as turned, the way a phone does, without touching its picture. */
async function rotate(from, to, degrees) {
  const copy = ['-c', 'copy', to];
  await runFfmpeg([...quiet, '-display_rotation', String(degrees), '-i', from, ...copy]).catch(() =>
    runFfmpeg([...quiet, '-i', from, '-metadata:s:v', `rotate=${degrees}`, ...copy]) // FFmpeg before version 6
  );
}

/** The average [red, green, blue] of a video at each of the given seconds, or of a part of its picture. */
export async function colorsAt(file, times, crop) {
  const colors = [];
  for (const time of times) {
    const { stdout } = await promisify(execFile)(
      await findFfmpeg(),
      ['-v', 'error', '-ss', String(time), '-i', file, '-frames:v', '1', '-vf', `${crop ? `crop=${crop},` : ''}scale=1:1:flags=area,format=rgb24`, '-f', 'rawvideo', 'pipe:1'],
      { encoding: 'buffer' }
    );
    colors.push([...stdout]);
  }
  return colors;
}
