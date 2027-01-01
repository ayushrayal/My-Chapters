/**
 * Checks that your ImageKit account stores and returns what Three Second Video needs: a piece of a
 * film, as a private file, read back whole and in part. Uses the key in server/.env, uploads one
 * file of 1 MB and deletes it again.
 *
 * Run: npm --prefix server run check:three-second-video
 */
import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ImageKitService, THREE_SECOND_VIDEO_FOLDER } from '../src/services/imagekit.service.js';
import { findFfmpeg } from '../src/utils/ffmpeg.js';

const read = async ({ body }) => Buffer.from(await new Response(body).arrayBuffer());
const report = (isFine, text) => {
  console.log(`${isFine ? 'OK  ' : 'FAIL'} ${text}`);
  if (!isFine) process.exitCode = 1;
};

const content = randomBytes(1024 * 1024);
const filePath = path.join(os.tmpdir(), `film-check-${randomUUID()}`);
let fileId;

try {
  const program = await findFfmpeg();
  report(Boolean(program), `FFmpeg: ${program || 'not found'}`);

  await fs.writeFile(filePath, content);
  const uploaded = await ImageKitService.uploadFile({
    filePath,
    folder: THREE_SECOND_VIDEO_FOLDER,
    fileName: `check-${randomUUID()}.bin`,
    mimeType: 'application/octet-stream',
    range: { start: 0, end: content.length - 1 }
  });
  fileId = uploaded.fileId;
  report(true, `Stored a piece in ${uploaded.filePath}`);

  const file = { imageKitFilePath: uploaded.filePath, imageKitUrl: uploaded.url.split('?')[0] };
  report((await read(await ImageKitService.openFile(file))).equals(content), 'Read it back unchanged');
  const part = await ImageKitService.openFile(file, { start: 1000, end: 1999 });
  const bytes = await read(part);
  const expected = part.isPartial ? content.subarray(1000, 2000) : content;
  report(bytes.equals(expected), part.isPartial ? 'Read a part of it, so seeking is fast' : 'Parts are sent as whole files: seeking works, but slower');
  const open = await fetch(file.imageKitUrl);
  report(!open.ok, 'It cannot be opened without a signature');
} catch (error) {
  report(false, error.message);
} finally {
  await fs.rm(filePath, { force: true });
  if (fileId) {
    await ImageKitService.deleteFile(fileId)
      .then(() => report(true, 'Deleted it again'))
      .catch(() => report(false, `Please delete the check file in ${THREE_SECOND_VIDEO_FOLDER} yourself`));
  }
}
