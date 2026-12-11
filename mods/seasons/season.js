// No herdr import: tests run this file under plain Node.

export const SEASONS = ["spring", "summer", "autumn", "winter"];

const BY_MONTH = [
  "winter", "winter",
  "spring", "spring", "spring",
  "summer", "summer", "summer",
  "autumn", "autumn", "autumn",
  "winter",
];

export function seasonFor(choice, date = new Date()) {
  if (SEASONS.includes(choice)) return choice;
  return BY_MONTH[date.getMonth()];
}
