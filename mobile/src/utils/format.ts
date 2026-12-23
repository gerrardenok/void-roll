const pad = (value: number): string => String(value).padStart(2, '0');

/** Local day like 2026-01-31. */
export const isoDay = (date = new Date()): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export function parseIsoDay(day: string): Date {
  const [year = 1970, month = 1, date = 1] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
}

/** Seconds as 1:05.32. */
export function formatTime(seconds: number): string {
  // Rounded first, otherwise 59.999 becomes 0:60.00.
  const hundredths = Math.round(seconds * 100);
  const rest = ((hundredths % 6000) / 100).toFixed(2).padStart(5, '0');
  return `${Math.floor(hundredths / 6000)}:${rest}`;
}
