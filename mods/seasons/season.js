// Which season to show. Pure: no herdr import, so tests run it under plain Node.

export const SEASONS = ["spring", "summer", "autumn", "winter"];

// Korean seasons by month: March-May spring, June-August summer,
// September-November autumn, December-February winter.
const BY_MONTH = [
  "winter", "winter",
  "spring", "spring", "spring",
  "summer", "summer", "summer",
  "autumn", "autumn", "autumn",
  "winter",
];

// `choice` is the layout's `season` option: "auto" or one of SEASONS.
// Anything else (missing, misspelled) is treated as "auto".
// The month is read in local time, the same clock the user sees.
export function seasonFor(choice, date = new Date()) {
  if (SEASONS.includes(choice)) return choice;
  return BY_MONTH[date.getMonth()];
}
