const HOUR_MS = 60 * 60 * 1000;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const toUtcDateString = (ms) => new Date(ms).toISOString().split('T')[0];

/**
 * Resolves "today" on the user's own calendar, whatever timezone the server runs in.
 * The browser sends its local date. It is trusted only if that date is current somewhere on
 * Earth right now (UTC-12 to UTC+14); otherwise the server's UTC date is used.
 * @param {string} [clientDate] - YYYY-MM-DD from the browser
 * @param {number} [nowMs]
 * @returns {string} YYYY-MM-DD
 */
export function resolveUserToday(clientDate, nowMs = Date.now()) {
  if (
    typeof clientDate === 'string' &&
    DATE_ONLY.test(clientDate) &&
    clientDate >= toUtcDateString(nowMs - 12 * HOUR_MS) &&
    clientDate <= toUtcDateString(nowMs + 14 * HOUR_MS)
  ) {
    return clientDate;
  }
  return toUtcDateString(nowMs);
}
