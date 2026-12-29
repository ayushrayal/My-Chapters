import fs from 'node:fs/promises';

const HEIF_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1']);
const AUDIO_BRANDS = new Set(['M4A ', 'M4B ']);

const image = (mimeType, extension) => ({ kind: 'image', mimeType, extension });
const video = (mimeType, extension) => ({ kind: 'video', mimeType, extension });
const audio = (mimeType, extension) => ({ kind: 'audio', mimeType, extension });

function detectIsoMedia(head, declaredMimeType) {
  const brand = head.toString('latin1', 8, 12);
  const boxEnd = Math.min(head.readUInt32BE(0), head.length);
  const compatible = head.toString('latin1', 16, Math.max(16, boxEnd));

  if (HEIF_BRANDS.has(brand)) return compatible.includes('avif') ? null : image('image/heic', 'heic');
  if (brand === 'avif' || brand === 'avis') return null;
  // Phones also record audio into plain MP4 containers, so the declared type decides there
  if (AUDIO_BRANDS.has(brand) || declaredMimeType.startsWith('audio/')) return audio('audio/mp4', 'm4a');
  if (brand === 'qt  ') return video('video/quicktime', 'mov');
  return video('video/mp4', 'mp4');
}

/**
 * Identifies a file from its first bytes, so a renamed file or a false MIME type is not trusted.
 * @param {Buffer} head - The first bytes of the file
 * @param {string} [declaredMimeType] - Only tells audio and video apart in an MP4 container
 * @returns {{ kind: 'image'|'video'|'audio', mimeType: string, extension: string } | null}
 */
export function detectFileType(head, declaredMimeType = '') {
  if (head.length < 12) return null;
  const ascii = (start, end) => head.toString('latin1', start, end);

  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return image('image/jpeg', 'jpg');
  if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') return image('image/png', 'png');
  if (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a') return image('image/gif', 'gif');
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return image('image/webp', 'webp');
  if (ascii(4, 8) === 'ftyp') return detectIsoMedia(head, declaredMimeType);
  if (ascii(0, 3) === 'ID3') return audio('audio/mpeg', 'mp3');
  if (head[0] === 0xff) {
    // ADTS AAC has layer bits 00; MP3 is layer III (01)
    if ((head[1] & 0xf6) === 0xf0) return audio('audio/aac', 'aac');
    if ((head[1] & 0xe6) === 0xe2) return audio('audio/mpeg', 'mp3');
  }
  return null;
}

/** Reads only the start of a file on disk. */
export async function readFileType(filePath, declaredMimeType) {
  const handle = await fs.open(filePath, 'r');
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(64), 0, 64, 0);
    return detectFileType(buffer.subarray(0, bytesRead), declaredMimeType);
  } finally {
    await handle.close();
  }
}
