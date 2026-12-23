/** Whether the logo wears its Santa hat: 1 December to 6 January. */
export function isChristmas(date: Date): boolean {
  const month = date.getMonth();
  return month === 11 || (month === 0 && date.getDate() <= 6);
}
