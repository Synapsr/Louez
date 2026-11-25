/** A `yyyy-MM-dd` calendar day as a local midnight, the shape the day picker works in. */
export const promotionDayToDate = (day: string) => {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
};
