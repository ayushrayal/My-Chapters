import api from '../../../lib/axios.js';
import { getLocalDateString } from '../../../utils/date-utils.js';

// The server uses the browser's date as "today": it decides the current year and what is overdue
const withToday = (params) => ({ params: { ...params, clientDate: getLocalDateString() } });
const data = (response) => response.data?.data;

/** Every change to a goal or to anything inside it returns the whole updated goal. */
export const yearlyGoalsApi = {
  getYears: async () => data(await api.get('/yearly-goals/years', withToday())),
  getWorkspace: async (year) => data(await api.get('/yearly-goals', withToday({ year }))),

  createGoal: async (payload) => data(await api.post('/yearly-goals/goals', payload, withToday())),
  updateGoal: async (id, payload) => data(await api.patch(`/yearly-goals/goals/${id}`, payload, withToday())),
  deleteGoal: async (id) => data(await api.delete(`/yearly-goals/goals/${id}`, withToday())),
  saveReflection: async (id, reflection) => data(await api.put(`/yearly-goals/goals/${id}/reflection`, { reflection }, withToday())),

  addTask: async (goalId, payload) => data(await api.post(`/yearly-goals/goals/${goalId}/tasks`, payload, withToday())),
  addChild: async (itemId, payload) => data(await api.post(`/yearly-goals/items/${itemId}/children`, payload, withToday())),
  updateItem: async (id, payload) => data(await api.patch(`/yearly-goals/items/${id}`, payload, withToday())),
  deleteItem: async (id) => data(await api.delete(`/yearly-goals/items/${id}`, withToday())),
  /** @param {{ date: string, time: string }} payload */
  completeItem: async (id, payload) => data(await api.post(`/yearly-goals/items/${id}/completion`, payload, withToday())),
  reopenItem: async (id) => data(await api.delete(`/yearly-goals/items/${id}/completion`, withToday()))
};
