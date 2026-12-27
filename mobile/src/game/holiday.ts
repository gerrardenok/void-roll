/** The New Year holidays: from December 24 to January 7, both days included, by the clock of the phone. */
const FIRST = { month: 11, day: 24 } as const;
const LAST = { month: 0, day: 7 } as const;

/** The game wears its New Year look on these days. */
export function isHoliday(date: Date): boolean {
  const month = date.getMonth();
  const day = date.getDate();
  return (month === FIRST.month && day >= FIRST.day) || (month === LAST.month && day <= LAST.day);
}
