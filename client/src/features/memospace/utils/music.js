/** The part of a song that plays in a memory, and how loud it is along the way. Times are in seconds. */
export const MIN_MUSIC_SECONDS = 1;
export const MAX_MUSIC_SECONDS = 60;
export const FADE_SECONDS = 3;
export const DEFAULT_MUSIC_VOLUME = 0.6;

const WAVEFORM_POINTS = 160;
// Reading the waveform decodes the whole song, which would take too much memory for a longer one
const MAX_WAVEFORM_SECONDS = 15 * 60;
const WAVEFORM_SAMPLE_RATE = 8000; // the lowest every browser has to support, and plenty for a drawing

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = (seconds) => Math.round(seconds * 10) / 10;
/** The last tenth of a second that is still in the song. */
const lastTime = (duration) => Math.floor(duration * 10) / 10;

/**
 * The volume at a position of the chosen part, from 0 to 1: fades in at its start and out at its
 * end. A part that is too short for both fades shares its time between them.
 */
export function fadeLevel(position, { startTime, endTime }) {
  const fade = Math.min(FADE_SECONDS, (endTime - startTime) / 2);
  return clamp(Math.min(position - startTime, endTime - position) / fade, 0, 1);
}

export const firstPart = (duration) => ({ startTime: 0, endTime: Math.min(MAX_MUSIC_SECONDS, lastTime(duration)) });

/** Moves the start. The end comes along where the part would get too long or too short. */
export function moveStart({ endTime }, time, duration) {
  const last = lastTime(duration);
  const startTime = round(clamp(time, 0, last - MIN_MUSIC_SECONDS));
  return { startTime, endTime: round(clamp(endTime, startTime + MIN_MUSIC_SECONDS, Math.min(last, startTime + MAX_MUSIC_SECONDS))) };
}

/** Moves the end. The start comes along where the part would get too long or too short. */
export function moveEnd({ startTime }, time, duration) {
  const endTime = round(clamp(time, MIN_MUSIC_SECONDS, lastTime(duration)));
  return { startTime: round(clamp(startTime, Math.max(0, endTime - MAX_MUSIC_SECONDS), endTime - MIN_MUSIC_SECONDS)), endTime };
}

/** Moves the whole part and keeps its length. */
export function movePart({ startTime, endTime }, time, duration) {
  const length = endTime - startTime;
  const start = round(clamp(time, 0, lastTime(duration) - length));
  return { startTime: start, endTime: round(start + length) };
}

/** What the server stores of a memory's music. */
export const toMusicBody = (music) =>
  music && { songId: music.song.id, startTime: music.startTime, endTime: music.endTime, volume: music.volume };

export const isSameMusic = (one, other) => JSON.stringify(toMusicBody(one)) === JSON.stringify(toMusicBody(other));

function readDuration(url) {
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => resolve(audio.duration);
    audio.onerror = () => reject(new Error('This song could not be read. The file may be damaged.'));
    audio.src = url;
  });
}

function toWaveform(samples) {
  const size = samples.length / WAVEFORM_POINTS;
  const peaks = Array.from({ length: WAVEFORM_POINTS }, (_, point) => {
    let peak = 0;
    for (let i = Math.floor(point * size); i < Math.floor((point + 1) * size); i += 1) peak = Math.max(peak, Math.abs(samples[i]));
    return peak;
  });
  const loudest = Math.max(...peaks) || 1;
  return peaks.map((peak) => Math.round((peak / loudest) * 100));
}

/**
 * Reads the length and the waveform of a chosen file in the browser, before it is uploaded. A song
 * without a waveform can be used just as well.
 * @returns {Promise<{ duration: number, waveform: number[] }>}
 */
export async function readSong(file) {
  const url = URL.createObjectURL(file);
  let duration;
  try {
    duration = await readDuration(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  let waveform = [];
  if (!(duration > MAX_WAVEFORM_SECONDS) || !Number.isFinite(duration)) {
    try {
      const decoded = await new OfflineAudioContext(1, 1, WAVEFORM_SAMPLE_RATE).decodeAudioData(await file.arrayBuffer());
      duration = decoded.duration; // exact, where the header of an AAC file only allows a guess
      waveform = toWaveform(decoded.getChannelData(0));
    } catch {
      // Only the drawing is missing
    }
  }
  if (!Number.isFinite(duration)) throw new Error('The length of this song could not be read. Try it as an MP3 or M4A file.');
  if (duration < MIN_MUSIC_SECONDS) throw new Error('This song is too short.');
  return { duration, waveform };
}
