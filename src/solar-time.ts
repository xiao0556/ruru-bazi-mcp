import { Temporal } from "@js-temporal/polyfill";
import { AppError } from "./core/server/core/errors.js";
import { nearbySolarTerms, resolveLocal } from "./core/server/modules/charting/calculation-core.js";
import { eotMinutes } from "./core/server/modules/charting/equation-of-time.js";

type DstChoice = "earlier" | "later";
export type SolarInput = {
  date: string;
  time: string;
  timezone: string;
  longitude: number;
  dstChoice?: DstChoice | undefined;
};

const minuteMs = 60_000;
const dayMs = 1_440 * minuteMs;
const standardLabel = /standard time|greenwich mean time/i;
const formatClock = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");
const normalizeLongitude = (degrees: number) =>
  degrees >= -180 && degrees <= 180 ? degrees : ((degrees + 180) % 360 + 360) % 360 - 180;

function timeZoneLabel(format: Intl.DateTimeFormat, ms: number) {
  return format.formatToParts(ms).find((part) => part.type === "timeZoneName")?.value ?? "";
}

// ICU supplies specific clock labels when historical distinctions are available.
// An unclassified historical label leaves the decomposition null without changing the UTC calculation.
function standardOffsetAt(ms: number, timezone: string, offset: number): number | null {
  const format = new Intl.DateTimeFormat("en-US", { timeZone: timezone, timeZoneName: "long" });
  const label = timeZoneLabel(format, ms);
  if (/^(?:UTC|Etc\/|GMT$)/i.test(timezone) || standardLabel.test(label)) return offset;
  const seasonal = /daylight|summer/i.test(label);
  const offsetAt = (sample: number) => Temporal.Instant.fromEpochMilliseconds(sample).toZonedDateTimeISO(timezone)
    .offsetNanoseconds / 60_000_000_000;
  if (!seasonal) {
    const stable = [-180, -90, 90, 180].every((days) => offsetAt(ms + days * dayMs) === offset);
    return stable ? offset : null;
  }
  function nearestStandardOffset(direction: -1 | 1): number | null {
    for (let weeks = 1; weeks <= 53; weeks++) {
      const sample = ms + direction * weeks * 7 * dayMs;
      if (standardLabel.test(timeZoneLabel(format, sample))) {
        const standard = offsetAt(sample);
        const daylight = offset - standard;
        // A standard offset across a civil time-zone change can be unrelated.
        return daylight > 0 && daylight <= 120 ? standard : null;
      }
    }
    return null;
  }
  const before = nearestStandardOffset(-1);
  const after = nearestStandardOffset(1);
  return before !== null && after !== null && before !== after ? null : before ?? after;
}

export function resolveCandidates<T>(
  input: SolarInput,
  compute: (choice: DstChoice | undefined) => T,
) {
  try {
    resolveLocal(input.date, input.time, input.timezone, input.dstChoice ?? null, { allowSeconds: true });
    return { value: compute(input.dstChoice), candidates: [] };
  } catch (error) {
    if (!(error instanceof AppError) || error.code !== "AMBIGUOUS_LOCAL_TIME") throw error;
    return {
      value: null,
      candidates: (["earlier", "later"] as const).map((dstChoice) => ({
        dstChoice,
        value: compute(dstChoice),
      })),
    };
  }
}

function termProximity(ms: number) {
  const terms = nearbySolarTerms(ms);
  function nearest(jieOnly: boolean) {
    const term = terms.reduce<(typeof terms)[number] | null>((best, candidate) => {
      if (jieOnly && !candidate.isJie) return best;
      return !best || Math.abs(candidate.ms - ms) < Math.abs(best.ms - ms) ? candidate : best;
    }, null);
    if (!term) return null;
    const minutesFromBirth = (term.ms - ms) / minuteMs;
    return { name: term.name, utc: new Date(term.ms).toISOString(), minutesFromBirth, near: Math.abs(minutesFromBirth) <= 60 };
  }
  return { thresholdMinutes: 60, nearestJie: nearest(true), nearestSolarTerm: nearest(false) };
}

export function describeSolarTime(input: SolarInput, dstChoice: DstChoice | undefined) {
  const { ms, offsetMinutes } = resolveLocal(input.date, input.time, input.timezone, dstChoice ?? null, { allowSeconds: true });
  const standardOffsetMinutes = standardOffsetAt(ms, input.timezone, offsetMinutes);
  const dstOffsetMinutes = standardOffsetMinutes === null ? null : offsetMinutes - standardOffsetMinutes;
  const rawLongitudeDifference = standardOffsetMinutes === null
    ? null : input.longitude - standardOffsetMinutes / 4;
  const longitudeDifferenceDegrees = rawLongitudeDifference === null
    ? null : normalizeLongitude(rawLongitudeDifference);
  const longitudeOffsetMinutes = longitudeDifferenceDegrees === null ? null : 4 * longitudeDifferenceDegrees;
  const longitudeWrapDays = rawLongitudeDifference === null || longitudeDifferenceDegrees === null
    ? null : Math.round((rawLongitudeDifference - longitudeDifferenceDegrees) / 360);
  const equationOfTimeMinutes = eotMinutes(ms);
  return {
    civilTime: formatClock(ms + offsetMinutes * minuteMs),
    timezone: input.timezone,
    utcTime: new Date(ms).toISOString(),
    utcOffsetMinutes: offsetMinutes,
    standardOffsetMinutes,
    dstOffsetMinutes,
    dstRemoved: dstOffsetMinutes === null ? null : dstOffsetMinutes !== 0,
    standardCivilTime: standardOffsetMinutes === null ? null : formatClock(ms + standardOffsetMinutes * minuteMs),
    longitudeDifferenceDegrees,
    longitudeOffsetMinutes,
    longitudeWrapDays,
    equationOfTimeMinutes,
    trueSolarTime: formatClock(ms + input.longitude * 240_000 + equationOfTimeMinutes * minuteMs),
    termProximity: termProximity(ms),
  };
}

export function calculateTrueSolarTime(input: SolarInput) {
  return resolveCandidates(input, (choice) => describeSolarTime(input, choice));
}
