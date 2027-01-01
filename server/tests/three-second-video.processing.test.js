import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { ClipProcessingService } from '../src/services/clip-processing.service.js';
import { findFfmpeg, inspectVideo } from '../src/utils/ffmpeg.js';
import { colorsAt, makeVideo } from './video-samples.js';

// Real videos and the real FFmpeg. No database.
const skip = (await findFfmpeg()) ? false : 'FFmpeg is not installed. Run npm install, or set FFMPEG_PATH.';

const isNear = (actual, expected, tolerance = 30) => actual.every((value, index) => Math.abs(value - expected[index]) <= tolerance);
const RED = [254, 0, 0];
const BLUE = [0, 0, 254];
const BLACK = [0, 0, 0];

describe('Three Second Video - Processing', { skip }, () => {
  let folder;
  let count = 0;

  before(async () => {
    folder = await fs.mkdtemp(path.join(os.tmpdir(), 'tsv-test-'));
  });
  after(() => fs.rm(folder, { recursive: true, force: true }));

  async function clip(filePath, options = {}) {
    const target = path.join(folder, `out-${(count += 1)}`);
    await fs.mkdir(target);
    return ClipProcessingService.createClip({ filePath, startTime: 0, duration: 3, frame: 'LANDSCAPE', folder: target, ...options });
  }

  test('a longer video becomes exactly the chosen 3 seconds', async () => {
    // Red for 4 seconds, then blue
    const source = await makeVideo(folder, 'long.mp4', { seconds: 9, color: 'red', codec: ['-vf', "drawbox=c=blue:t=fill:enable='gte(t,4)'"] });
    const made = await clip(source, { startTime: 3.5 });
    assert.equal(made.duration, 3);
    assert.equal((await inspectVideo(made.path, 'mov')).duration, 3);
    const [first, last] = await colorsAt(made.path, [0.1, 2.5]);
    assert.ok(isNear(first, RED) && isNear(last, BLUE), `${first} then ${last}`);
  });

  test('a longer video without a choice keeps its first 3 seconds, and a shorter part can be chosen', async () => {
    const source = await makeVideo(folder, 'plain-long.mp4', { seconds: 5 });
    assert.equal((await clip(source)).duration, 3);
    assert.equal((await clip(source, { startTime: 1, duration: 1.5 })).duration, 1.5);
  });

  test('a shorter video keeps its length, also when it does not say how long it is', async () => {
    const mp4 = await clip(await makeVideo(folder, 'short.mp4', { seconds: 1.5 }));
    assert.ok(Math.abs(mp4.duration - 1.5) < 0.04, `${mp4.duration}`);
    const webm = await clip(await makeVideo(folder, 'short.webm', { seconds: 2, codec: ['-live', '1', '-f', 'webm'] }));
    assert.ok(Math.abs(webm.duration - 2) < 0.07, `${webm.duration}`);
  });

  test('a phone video is turned upright and fitted into the frame without being cropped', async () => {
    const upright = await makeVideo(folder, 'phone.mov', { size: '640x360', color: 'red', rotation: 90 });
    const landscape = await clip(upright);
    assert.deepEqual([landscape.width, landscape.height], [1280, 720]);
    const [side] = await colorsAt(landscape.path, [1], '200:720:0:0');
    const [middle] = await colorsAt(landscape.path, [1], '300:720:490:0');
    assert.ok(isNear(side, BLACK) && isNear(middle, RED), `${side} and ${middle}`);

    const portrait = await clip(upright, { frame: 'PORTRAIT' });
    assert.deepEqual([portrait.width, portrait.height], [720, 1280]);
    const [whole] = await colorsAt(portrait.path, [1]);
    assert.ok(isNear(whole, RED), `${whole}`);
  });

  test('a large file gets much smaller, and details about place and device are removed', async () => {
    const source = await makeVideo(folder, 'large.mp4', { size: '1920x1080', fps: 60, seconds: 4, codec: ['-metadata', 'location=+19.07+072.87/', '-metadata', 'title=secret'] });
    const made = await clip(source);
    assert.ok(made.size < (await fs.stat(source)).size / 5);
    const content = await fs.readFile(made.path);
    assert.equal(content.includes('secret') || content.includes('+19.07'), false);
  });

  test('files that are not videos are refused', async () => {
    const write = async (name, content) => {
      const file = path.join(folder, name);
      await fs.writeFile(file, content);
      return file;
    };
    const refused = (status) => (error) => error.statusCode === status;
    await assert.rejects(clip(await write('page.mp4', '<script>alert(1)</script> and more text')), refused(415));
    // A playlist could make FFmpeg open other files or addresses
    await assert.rejects(clip(await write('list.mp4', '#EXTM3U\n#EXTINF:1,\nfile:///etc/passwd\n')), refused(415));
    await assert.rejects(clip(await write('broken.mp4', Buffer.concat([Buffer.from('\0\0\0\x18ftypisom'), Buffer.alloc(500)]))), refused(415));
    await assert.rejects(clip(await makeVideo(folder, 'end.mp4', { seconds: 1 }), { startTime: 5 }), refused(400));
  });

  test('clips from any source are joined in the given order, without a gap and without encoding them again', async () => {
    const target = path.join(folder, 'film');
    await fs.mkdir(target);
    const sources = [
      await makeVideo(folder, 'a.mp4', { color: 'red', size: '1920x1080', fps: 60 }),
      await makeVideo(folder, 'b.webm', { color: 'blue', size: '320x240', seconds: 1, sound: false }),
      await makeVideo(folder, 'c.mov', { color: 'lime', size: '640x360', rotation: 90, fps: 24 }),
      await makeVideo(folder, 'd.mp4', { color: 'white', size: '500x500', sound: false })
    ];
    const clipPaths = [];
    for (const [index, source] of sources.entries()) {
      const made = await clip(source);
      clipPaths.push(path.join(target, `${index}.mp4`));
      await fs.rename(made.path, clipPaths.at(-1));
    }
    const film = await ClipProcessingService.joinClips({ clipPaths, folder: target });
    assert.ok(Math.abs(film.duration - 10) < 0.1, `${film.duration}`);
    const colors = await colorsAt(film.path, [1.5, 3.5, 5.5, 8.5], '200:400:540:160');
    const expected = [RED, BLUE, [0, 254, 0], [254, 254, 254]];
    assert.ok(colors.every((color, index) => isNear(color, expected[index])), JSON.stringify(colors));
    const sizes = await Promise.all(clipPaths.map(async (clipPath) => (await fs.stat(clipPath)).size));
    assert.ok(film.size <= sizes.reduce((total, size) => total + size, 0), 'nothing was added');
  });
});
