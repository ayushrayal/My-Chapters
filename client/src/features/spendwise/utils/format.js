import { addDaysToDateString, formatDisplayDate, padZero } from '../../../utils/date-utils.js';

export const MAX_AMOUNT = 1_000_000_000;

/** Rupees with Indian grouping. Paise are shown only when there are any. */
export function formatMoney(value) {
  const amount = Number(value) || 0;
  const digits = Number.isInteger(amount) ? 0 : 2;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(amount);
}

/** One decimal. 0% and 100% are shown only when they are exact. */
export function formatPercent(value) {
  return value === 0 || value === 100 ? `${value}%` : `${Math.min(99.9, Math.max(0.1, value)).toFixed(1)}%`;
}

/** Short form for chart labels: ₹2.5K, ₹1.2L, ₹3Cr. */
export function formatMoneyShort(value) {
  const amount = Number(value) || 0;
  const [divisor, suffix] = amount >= 1e7 ? [1e7, 'Cr'] : amount >= 1e5 ? [1e5, 'L'] : amount >= 1e3 ? [1e3, 'K'] : [1, ''];
  return `₹${Number((amount / divisor).toFixed(1))}${suffix}`;
}

/** Reads a typed amount such as "1,50,000.50". Returns { value } or { error }. */
export function parseAmount(text, label = 'Amount') {
  const clean = String(text ?? '').replace(/[,\s₹]/g, '');
  if (!clean) return { error: `${label} is required` };
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(clean)) return { error: `${label} must be a number` };
  if (/\.\d{3,}$/.test(clean)) return { error: `${label} can have at most 2 decimal places` };
  const value = Number(clean);
  if (value <= 0) return { error: `${label} must be greater than 0` };
  if (value > MAX_AMOUNT) return { error: `${label} is too large` };
  return { value };
}

/** Checks a date field: filled in, real, and not in the future. */
export function dateError(value, today, label = 'Date') {
  if (!value) return `${label} is required`;
  if (value < '2000-01-01') return `${label} is not valid`;
  if (value > today) return 'Future dates are not allowed';
  return undefined;
}

export const formatDate = (date) => formatDisplayDate(date, { month: 'short', day: 'numeric', year: 'numeric' });
export const formatShortDate = (date) => formatDisplayDate(date, { month: 'short', day: 'numeric' });
export const formatMonth = (month, options = { month: 'long', year: 'numeric' }) => formatDisplayDate(`${month}-01`, options);

/** "14:05" -> "2:05 PM" */
export function formatTime(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return `${hours % 12 || 12}:${padZero(minutes)} ${hours < 12 ? 'AM' : 'PM'}`;
}

export function currentTime(now = new Date()) {
  return `${padZero(now.getHours())}:${padZero(now.getMinutes())}`;
}

export function ordinal(day) {
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[day % 10] || 'th';
  return `${day}${suffix}`;
}

export const dayOptions = Array.from({ length: 31 }, (_, i) => ({ value: i + 1, label: `${ordinal(i + 1)} of every month` }));

export const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

export function nextMonth(month, count = 1) {
  const [year, monthNumber] = month.split('-').map(Number);
  const index = year * 12 + monthNumber - 1 + count;
  return `${Math.floor(index / 12)}-${padZero((index % 12) + 1)}`;
}

export const monthRange = (month) => ({
  startDate: `${month}-01`,
  endDate: addDaysToDateString(`${nextMonth(month)}-01`, -1)
});

/** Every month from the first saving to now with 0 for empty ones; at least six months. */
export function fillMonths(months, today) {
  const current = today.slice(0, 7);
  const totals = new Map(months.map((row) => [row.month, row.total]));
  let month = nextMonth(current, -5);
  if (months.length && months[0].month < month) month = months[0].month;
  const filled = [];
  for (; month <= current; month = nextMonth(month)) filled.push({ month, total: totals.get(month) || 0 });
  return filled;
}

/** One id per opened form, so a retried save is stored once. */
export const newRequestId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;

/** What a loan's status means, in words. */
export function describeDue(loan) {
  const days = loan.daysUntilDue;
  switch (loan.status) {
    case 'COMPLETED':
      return { tag: 'Completed', tone: 'success', text: 'Fully paid' };
    case 'OVERDUE':
      return { tag: 'Overdue', tone: 'danger', text: `Was due ${formatDate(loan.nextDueDate)}, ${plural(-days, 'day')} ago` };
    case 'DUE_TODAY':
      return { tag: 'Due today', tone: 'lime', text: `Due today, ${formatDate(loan.nextDueDate)}` };
    case 'DUE_SOON':
      return { tag: 'Due soon', tone: 'lime', text: `Due ${formatDate(loan.nextDueDate)}, in ${plural(days, 'day')}` };
    default:
      return { tag: 'On track', tone: 'plain', text: `Next due ${formatDate(loan.nextDueDate)}` };
  }
}
