const RECORDING_TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'];

export const canRecord = () => Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined';

/** Opens the camera, with the microphone if there is one. Throws an Error that can be shown. */
export async function openCamera({ facingMode, isPortrait }) {
  const video = {
    facingMode,
    width: { ideal: isPortrait ? 720 : 1280 },
    height: { ideal: isPortrait ? 1280 : 720 },
    frameRate: { ideal: 30 }
  };
  try {
    return await navigator.mediaDevices.getUserMedia({ video, audio: true });
  } catch (error) {
    if (error.name === 'NotFoundError') {
      const silent = await navigator.mediaDevices.getUserMedia({ video }).catch(() => null);
      if (silent) return silent;
      throw new Error('No camera was found on this device. You can choose a video instead.');
    }
    if (error.name === 'NotAllowedError') {
      throw new Error('The camera or microphone is blocked. Allow both for this site in your browser, then try again.');
    }
    if (error.name === 'NotReadableError') throw new Error('The camera is used by another app. Close it there and try again.');
    throw new Error('The camera could not be opened. You can choose a video instead.');
  }
}

/** Records a stream for at most `seconds`. `stop()` ends it earlier; `done` gives the file. */
export function recordStream(stream, seconds) {
  const mimeType = RECORDING_TYPES.find((type) => MediaRecorder.isTypeSupported?.(type));
  const recorder = new MediaRecorder(stream, { ...(mimeType && { mimeType }), videoBitsPerSecond: 5_000_000 });
  const chunks = [];
  const stop = () => recorder.state !== 'inactive' && recorder.stop();
  let timer;
  const done = new Promise((resolve, reject) => {
    recorder.ondataavailable = (event) => event.data.size > 0 && chunks.push(event.data);
    // The three seconds count from the first recorded picture, not from the click
    recorder.onstart = () => (timer = setTimeout(stop, seconds * 1000));
    recorder.onerror = () => reject(new Error('The recording stopped unexpectedly. Please try again.'));
    recorder.onstop = () => {
      clearTimeout(timer);
      const type = (recorder.mimeType || mimeType || 'video/webm').split(';')[0];
      if (chunks.length === 0) reject(new Error('Nothing was recorded. Please try again.'));
      else resolve(new File(chunks, `recording.${type === 'video/mp4' ? 'mp4' : 'webm'}`, { type }));
    };
  });
  recorder.start();
  return { stop, done };
}

/** The length of a video in seconds, or null when this browser cannot show it. */
export function readDuration(url) {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const finish = (value) => {
      clearTimeout(timer);
      video.onloadedmetadata = video.ondurationchange = video.onerror = null;
      video.removeAttribute('src');
      video.load();
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), 15000);
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.onerror = () => finish(null);
    video.onloadedmetadata = () => {
      if (video.videoWidth === 0) return finish(null); // only its sound can be played
      if (Number.isFinite(video.duration)) return finish(video.duration);
      // Recordings of some browsers only know their length after a jump to the end
      video.ondurationchange = () => Number.isFinite(video.duration) && finish(video.duration);
      video.currentTime = Number.MAX_SAFE_INTEGER;
      return undefined;
    };
    video.src = url;
  });
}

/**
 * Draws pictures of a video into canvases, one after the other.
 * @returns {() => void} stops it
 */
export function drawFrames(url, canvases, times) {
  const video = document.createElement('video');
  let index = 0;
  const next = () => {
    if (index < canvases.length) video.currentTime = Math.min(times[index], Math.max(0, video.duration - 0.05));
  };
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.onloadeddata = next;
  video.onseeked = () => {
    const canvas = canvases[index];
    const scale = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
    const [width, height] = [video.videoWidth * scale, video.videoHeight * scale];
    canvas.getContext('2d')?.drawImage(video, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    index += 1;
    next();
  };
  video.src = url;
  return () => {
    video.onloadeddata = video.onseeked = null;
    video.removeAttribute('src');
    video.load();
  };
}
