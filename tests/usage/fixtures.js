export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const WEEK = 7 * DAY;
// A Friday, 11:19 on the clock of whoever runs the tests.
export const NOW = new Date(2027, 0, 1, 11, 19).getTime();

// left: ms until the reset, or null when the limit has no reset time.
export const five = (used, left = 2 * HOUR + 41 * MINUTE, now = NOW) =>
  ({ label: "5h", model: null, used, resetAt: left === null ? null : now + left, period: 5 * HOUR });
export const week = (used, left = 3 * DAY + 6 * HOUR, now = NOW) =>
  ({ label: "Week", model: null, used, resetAt: left === null ? null : now + left, period: WEEK });
export const fable = (used, left = 3 * DAY + 6 * HOUR, now = NOW) =>
  ({ label: "Fable", model: "Fable", used, resetAt: left === null ? null : now + left, period: WEEK });
