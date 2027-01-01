import api from '../../../lib/axios.js';
import { getLocalDateString } from '../../../utils/date-utils.js';

// The server uses the browser's date as "today" for cycles, reminders and future-date checks
const today = () => ({ params: { clientDate: getLocalDateString() } });
const data = (response) => response.data?.data;

const entryApi = (path) => ({
  /** @returns {Promise<{ items: Array, total: number, count: number, byCategory?: Array, meta: object }>} */
  async list(filters) {
    const response = await api.get(path, { params: filters });
    return { ...response.data.data, meta: response.data.meta };
  },
  create: async (payload) => data(await api.post(path, payload, today())),
  update: async (id, payload) => data(await api.patch(`${path}/${id}`, payload, today())),
  remove: async (id) => data(await api.delete(`${path}/${id}`))
});

export const spendwiseApi = {
  getDashboard: async () => data(await api.get('/spendwise/dashboard', today())),

  getSalary: async () => data(await api.get('/spendwise/salary', today())),
  saveSalaryConfig: async (payload) => data(await api.put('/spendwise/salary/config', payload, today())),
  confirmSalary: async (payload) => data(await api.post('/spendwise/salary/records', payload, today())),
  updateSalaryRecord: async (id, payload) => data(await api.patch(`/spendwise/salary/records/${id}`, payload, today())),
  deleteSalaryRecord: async (id) => data(await api.delete(`/spendwise/salary/records/${id}`, today())),
  getCycleBudgets: async (id) => data(await api.get(`/spendwise/salary/records/${id}/budgets`, today())),

  expense: entryApi('/spendwise/expenses'),
  income: entryApi('/spendwise/income'),
  saving: entryApi('/spendwise/savings'),
  getMonthlySavings: async () => data(await api.get('/spendwise/savings/monthly')),

  getCategories: async (type) => data(await api.get(`/spendwise/categories/${type}`)),
  // payload: { name, budget }. Expense categories need a budget; income categories have none.
  createCategory: async (type, payload) => data(await api.post(`/spendwise/categories/${type}`, payload, today())),
  updateCategory: async (type, id, payload) => data(await api.patch(`/spendwise/categories/${type}/${id}`, payload, today())),
  deleteCategory: async (type, id) => data(await api.delete(`/spendwise/categories/${type}/${id}`)),

  getChallenge: async (year) => data(await api.get('/spendwise/challenge', { params: { ...today().params, year } })),
  /** Final: a box that is already completed is refused with 409. Returns the recalculated challenge. */
  completeChallengeBox: async (year, number) => data(await api.post('/spendwise/challenge/boxes', { year, number }, today())),

  getLoans: async () => data(await api.get('/spendwise/loans', today())),
  createLoan: async (payload) => data(await api.post('/spendwise/loans', payload, today())),
  updateLoan: async (id, payload) => data(await api.patch(`/spendwise/loans/${id}`, payload, today())),
  deleteLoan: async (id) => data(await api.delete(`/spendwise/loans/${id}`)),
  getLoanPayments: async (id) => data(await api.get(`/spendwise/loans/${id}/payments`)),
  addLoanPayment: async (id, payload) => data(await api.post(`/spendwise/loans/${id}/payments`, payload, today())),
  deleteLoanPayment: async (id, paymentId) => data(await api.delete(`/spendwise/loans/${id}/payments/${paymentId}`, today()))
};
