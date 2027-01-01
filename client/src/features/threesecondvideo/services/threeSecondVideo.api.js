import api from '../../../lib/axios.js';
import { getLocalDateString } from '../../../utils/date-utils.js';

const BASE = '/three-second-video';
// The server uses the browser's date as "today": it decides which days and years are open
const withToday = (params) => ({ params: { ...params, clientDate: getLocalDateString() } });
const data = (response) => response.data?.data;

export const threeSecondVideoApi = {
  getYear: async (year) => data(await api.get(BASE, withToday({ year }))),

  /**
   * Adds or replaces the video of a day. Only the chosen part of it is kept.
   * @param {{ file: File, start: number, duration: number, frame?: string, isReplacing: boolean }} clip
   * @returns {Promise<{ clip: object, frame: string }>}
   */
  saveClip: async (date, { file, start, duration, frame, isReplacing }, { onProgress, signal } = {}) => {
    const form = new FormData();
    form.append('startTime', start);
    form.append('duration', duration);
    if (frame) form.append('frame', frame);
    form.append('video', file);
    return data(
      await api[isReplacing ? 'put' : 'post'](`${BASE}/clips/${date}`, form, {
        ...withToday(),
        // As long as the connection needs. The content type stops axios from turning the form into JSON.
        timeout: 0,
        signal,
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (event) => onProgress?.(event.total ? event.loaded / event.total : 0)
      })
    );
  },

  requestFilm: async (year) => data(await api.post(`${BASE}/years/${year}/film`, {}, withToday())),

  /** Where the browser plays or downloads the film itself. */
  filmUrl: (year, { isDownload = false } = {}) => `${api.defaults.baseURL}${BASE}/years/${year}/film${isDownload ? '?download=1' : ''}`
};
