import api from '../../../lib/axios.js';

const BASE = '/memospace';
const mediaUrl = (memoryId, mediaId) => `${BASE}/memories/${memoryId}/media/${mediaId}`;
const getData = (response) => response.data.data;

// Uploads take as long as the connection needs, so they have no time limit. The explicit content
// type stops axios from turning the form into JSON, which its default header would do.
const uploadConfig = ({ onProgress, signal } = {}) => ({
  timeout: 0,
  signal,
  headers: { 'Content-Type': 'multipart/form-data' },
  onUploadProgress: (event) => onProgress?.(event.total ? event.loaded / event.total : 0)
});

export const memospaceApi = {
  /** @returns {Promise<{ templates: Array, isStorageReady: boolean, maxFileSizes: { image: number, video: number, audio: number } }>} */
  async getTemplates() {
    const { data } = await api.get(`${BASE}/templates`);
    return { templates: data.data, ...data.meta };
  },
  renameTemplate: (id, name) => api.patch(`${BASE}/templates/${id}`, { name }).then(getData),

  getSongs: () => api.get(`${BASE}/songs`).then(getData),
  async uploadSong(file, { duration, waveform }, options) {
    const form = new FormData();
    form.append('duration', duration);
    form.append('waveform', waveform.join(','));
    form.append('audio', file);
    return getData(await api.post(`${BASE}/songs`, form, uploadConfig(options)));
  },

  /** One page: `{ items, page, totalItems, totalPages }`. */
  async getMemories(page) {
    const { data } = await api.get(`${BASE}/memories`, { params: { page } });
    return { items: data.data, ...data.meta };
  },
  getMemory: (id) => api.get(`${BASE}/memories/${id}`).then(getData),
  createMemory: (body) => api.post(`${BASE}/memories`, body).then(getData),
  updateMemory: (id, body) => api.patch(`${BASE}/memories/${id}`, body).then(getData),
  deleteMemory: (id) => api.delete(`${BASE}/memories/${id}`).then(getData),

  async getMedia(memoryId, page) {
    const { data } = await api.get(`${BASE}/memories/${memoryId}/media`, { params: { page } });
    return { items: data.data, ...data.meta };
  },
  /** Uploads one file. `requestId` makes a retry safe; `sortOrder` keeps the chosen order. */
  async uploadMedia(memoryId, { file, requestId, sortOrder }, options) {
    const form = new FormData();
    form.append('requestId', requestId);
    form.append('sortOrder', sortOrder);
    form.append('files', file);
    const response = await api.post(`${BASE}/memories/${memoryId}/media`, form, uploadConfig(options));
    return response.data.data[0].media;
  },
  reorderMedia: (memoryId, mediaIds) => api.put(`${BASE}/memories/${memoryId}/media/order`, { mediaIds }).then(getData),
  updateNote: (memoryId, mediaId, note) => api.patch(mediaUrl(memoryId, mediaId), { note }).then(getData),
  deleteMedia: (memoryId, mediaId) => api.delete(mediaUrl(memoryId, mediaId)).then(getData),
  async setAudio(memoryId, mediaId, file, options) {
    const form = new FormData();
    form.append('audio', file);
    return getData(await api.put(`${mediaUrl(memoryId, mediaId)}/audio`, form, uploadConfig(options)));
  },
  removeAudio: (memoryId, mediaId) => api.delete(`${mediaUrl(memoryId, mediaId)}/audio`).then(getData)
};
