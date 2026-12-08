import { Temporal } from "@js-temporal/polyfill";

/** Preserve the +08 calendar month/day/clock; constrain leap day at target month end. */
export function addLuckCalendarYears(startUtc: string, years: number): string {
  return Temporal.Instant.from(startUtc)
    .toZonedDateTimeISO("+08:00")
    .add({ years }, { overflow: "constrain" })
    .toInstant()
    .toString();
}
