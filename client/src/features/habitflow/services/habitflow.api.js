import api from '../../../lib/axios.js';
import { getLocalDateString } from '../../../utils/date-utils.js';

// The server uses the browser's date as "today": it decides the current year and what can be recorded
const withToday = (params) => ({ params: { ...params, clientDate: getLocalDateString() } });
const data = (response) => response.data?.data;

/** Every change to a habit or its check-ins returns that habit with its current year recalculated. */
export const habitflowApi = {
  getYear: async (year) => data(await api.get('/habitflow', withToday({ year }))),

  createHabit: async (payload) => data(await api.post('/habitflow/habits', payload, withToday())),
  updateHabit: async (id, payload) => data(await api.patch(`/habitflow/habits/${id}`, payload, withToday())),
  /** @param {'keep' | 'delete'} history - what happens to the years that are already closed */
  deleteHabit: async (id, history) => data(await api.delete(`/habitflow/habits/${id}`, withToday({ history }))),

  /** @param {{ result: 'SUCCESSFUL' | 'UNSUCCESSFUL', reason?: string }} payload */
  saveCheckIn: async (id, date, payload) => data(await api.put(`/habitflow/habits/${id}/check-ins/${date}`, payload, withToday())),
  clearCheckIn: async (id, date) => data(await api.delete(`/habitflow/habits/${id}/check-ins/${date}`, withToday()))
};
