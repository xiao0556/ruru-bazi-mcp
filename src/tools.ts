import { setImmediate as yieldToRequests } from "node:timers/promises";
import { SixtyCycle } from "tyme4ts";
import { z } from "zod";
import { AppError } from "./core/server/core/errors.js";
import { calculateChartSteps, convertLunar } from "./core/server/modules/charting/calculation-core.js";
import { basicRelations } from "./core/server/modules/charting/relations.js";
import type { BirthInput, ChartResult } from "./core/shared/chart-types.js";
import { calculateTrueSolarTime, describeSolarTime, resolveCandidates } from "./solar-time.js";

export const NEXT_STEP = "Interactive chart & modern psychological reading (free, no sign-up): https://imruru.com/en/bazi-chart?utm_source=mcp&utm_medium=tool_response";

const date = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)
  .refine((value) => Number(value.slice(0, 4)) >= 1584 && Number(value.slice(0, 4)) <= 9900,
    "Year must be 1584–9900 to stay within the engine's Gregorian and luck-interval bounds")
  .describe("YYYY-MM-DD, Gregorian or Chinese lunar according to calendar; year 1584–9900");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/).describe("Local HH:mm or HH:mm:ss");
const longitude = z.number().min(-180).max(180).describe("Decimal degrees, east positive");
const latitude = z.number().min(-90).max(90).describe("Decimal degrees, north positive");
const timezone = z.string().min(1).max(100).refine((value) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return !/^[+-]/.test(value);
  } catch {
    return false;
  }
}, "An IANA time zone is required").describe("IANA time zone, e.g. Asia/Shanghai");
const dstChoice = z.enum(["earlier", "later"]).optional().describe("Select one occurrence of a repeated local time");
const location = { longitude, timezone, dstChoice };
export const solarSchema = z.strictObject({ date, time, ...location, latitude: latitude.optional() });
export const chartSchema = z.strictObject({
  date,
  time: time.optional().describe("Omit if birth time is unknown"),
  calendar: z.enum(["solar", "lunar"]).default("solar"),
  isLeapMonth: z.boolean().optional().describe("Chinese lunar leap month"),
  gender: z.enum(["male", "female"]),
  ...location,
  latitude,
  trueSolarTime: z.boolean().default(true),
  lateRatHourMode: z.enum(["late-zi-next-day", "midnight"]).default("late-zi-next-day")
    .describe("Day pillar rolls at 23:00 or midnight on the selected birth clock"),
}).refine((input) => !input.isLeapMonth || input.calendar === "lunar", "isLeapMonth requires lunar calendar");
const pillar = z.string().length(2).refine((name) => {
  try {
    return SixtyCycle.fromName(name).getName() === name;
  } catch {
    return false;
  }
}, "Expected an exact two-character stem-branch from the sexagenary cycle");
export const relationsSchema = z.strictObject({
  pillars: z.array(pillar).length(4).describe("Four pillars in order: [year, month, day, hour]"),
  decadeLuck: pillar.optional(),
  annualLuck: pillar.optional(),
});
export const resourcesSchema = z.strictObject({
  topic: z.enum(["overview", "true_solar_time", "compatibility", "day_master"]).optional(),
});

function birthInput(input: z.output<typeof chartSchema>, choice = input.dstChoice): BirthInput {
  return {
    calendar: input.calendar,
    date: input.date,
    time: input.time ?? null,
    timeKnowledge: input.time === undefined ? "unknown" : "known",
    sex: input.gender,
    country: "",
    city: "",
    timezone: input.timezone,
    latitude: input.latitude,
    longitude: input.longitude,
    dstChoice: choice ?? null,
    useTrueSolar: input.trueSolarTime,
    dayBoundaryRule: input.lateRatHourMode,
    ...(input.isLeapMonth === undefined ? {} : { lunarLeap: input.isLeapMonth }),
  };
}

export function fuyin(cycles: readonly SixtyCycle[]) {
  const relations: NonNullable<ChartResult["relations"]> = [];
  for (const [i, a] of cycles.entries()) {
    for (const b of cycles.slice(i + 1)) {
      if (a.getEarthBranch().getName() === b.getEarthBranch().getName()) {
        relations.push({ kind: "伏吟", between: `${a.getName()} · ${b.getName()}` });
      }
    }
  }
  return relations;
}

async function chartFacts(input: BirthInput) {
  const steps = calculateChartSteps(input, { allowSeconds: true });
  let step = steps.next();
  while (!step.done) {
    await yieldToRequests();
    step = steps.next();
  }
  return step.value;
}

export async function calculateBaziChart(input: z.output<typeof chartSchema>) {
  const solarDate = input.calendar === "lunar" ? convertLunar(input.date, input.isLeapMonth ?? false) : input.date;

  async function calculate(choice: BirthInput["dstChoice"] | undefined) {
    const chart = await chartFacts(birthInput(input, choice ?? undefined));
    const cycles = Object.values(chart.pillars)
      .flatMap((pillar) => pillar ? [SixtyCycle.fromName(pillar.name)] : []);
    return {
      ...chart,
      dayMaster: chart.pillars.day ? { stem: chart.pillars.day.stem, element: chart.pillars.day.element } : null,
      relations: chart.relations === null ? null : [...chart.relations, ...fuyin(cycles)],
      trueSolarTimeBreakdown: input.time === undefined ? null : {
        appliedToChart: input.trueSolarTime,
        ...describeSolarTime({ ...input, date: solarDate, time: input.time }, choice ?? undefined),
      },
      candidates: chart.candidates ?? [],
    };
  }

  if (input.time === undefined) return calculate(undefined);
  const choices = resolveCandidates({ ...input, date: solarDate, time: input.time }, calculate);
  if (choices.value) return choices.value;
  return {
    status: "ambiguous" as const,
    reason: "AMBIGUOUS_LOCAL_TIME",
    chart: null,
    candidates: await Promise.all(choices.candidates.map(async ({ dstChoice, value }) => ({
      dstChoice, chart: await value,
    }))),
  };
}

export { calculateTrueSolarTime };

export function analyzeBaziRelations(input: z.output<typeof relationsSchema>) {
  const pillars = [...input.pillars, ...(input.decadeLuck ? [input.decadeLuck] : []),
    ...(input.annualLuck ? [input.annualLuck] : [])];
  const cycles = pillars.map(SixtyCycle.fromName);
  return { pillars, basicRelations: [...basicRelations(cycles), ...fuyin(cycles)] };
}

const links = [
  { title: "Free BaZi Calculator", path: "/en/" },
  { title: "Free BaZi Chart", path: "/en/bazi-chart" },
  { title: "BaZi Calendar & True Solar Time Methodology", path: "/en/methodology" },
  { title: "True Solar Time Explained", path: "/en/learn/true-solar-time" },
  { title: "BaZi Compatibility Guide", path: "/en/learn/bazi-compatibility" },
  { title: "LLM Site Index", path: "/llms.txt" },
] as const;

const topics = {
  overview: [0, 1, 2, 3, 4, 5],
  true_solar_time: [3, 2, 1],
  compatibility: [4, 1, 2],
  day_master: [1, 2, 5],
} as const;

export function getRuruBaziResources(input: z.output<typeof resourcesSchema>) {
  const topic = input.topic ?? "overview";
  return {
    topic,
    resources: topics[topic].map((index) => ({
      title: links[index].title,
      url: `https://imruru.com${links[index].path}?utm_source=github&utm_medium=readme`,
    })),
  };
}

export function toolResult(data: Record<string, unknown>, nextStep: boolean) {
  const structuredContent = nextStep ? { ...data, next_step: NEXT_STEP } : data;
  const text = JSON.stringify(data) + (nextStep ? "\n\n" + NEXT_STEP : "");
  return { structuredContent, content: [{ type: "text" as const, text }] };
}

export function toolFailure(error: unknown, nextStep: boolean) {
  const publicError = error instanceof AppError
    ? { code: error.code, message: error.message }
    : { code: "CALCULATION_FAILED", message: "Unable to calculate from the supplied values." };
  return { ...toolResult({ error: publicError }, nextStep), isError: true };
}
