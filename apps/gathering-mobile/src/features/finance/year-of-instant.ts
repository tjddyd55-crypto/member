/** Fiscal year (server ranges, inclusive ends) that contains the instant, if the group has it. */
export function financeYearOfInstant(
  instant: string | undefined,
  years: ReadonlyArray<{ year: number; startsAt: string; endsAt: string }>,
): number | undefined {
  if (!instant) return undefined;
  const time = Date.parse(instant);
  if (!Number.isFinite(time)) return undefined;
  return years.find((year) => time >= Date.parse(year.startsAt) && time <= Date.parse(year.endsAt))?.year;
}
