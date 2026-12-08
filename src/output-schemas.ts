import { z } from "zod";
import { NEXT_STEP } from "./tools.js";

const timestamp = z.string();
const occurrence = z.enum(["earlier", "later"]);
const relation = z.object({ kind: z.string(), between: z.string() });
const next_step = z.literal(NEXT_STEP);
const term = z.object({
  name: z.string(), utc: timestamp, minutesFromBirth: z.number(), near: z.boolean(),
}).nullable();
const solarClock = z.object({
  civilTime: timestamp, timezone: z.string(), utcTime: timestamp, utcOffsetMinutes: z.number(),
  standardOffsetMinutes: z.number().nullable(), dstOffsetMinutes: z.number().nullable(),
  dstRemoved: z.boolean().nullable(), standardCivilTime: timestamp.nullable(),
  longitudeDifferenceDegrees: z.number().min(-180).max(180).nullable(),
  longitudeOffsetMinutes: z.number().nullable(), longitudeWrapDays: z.number().int().nullable(),
  equationOfTimeMinutes: z.number(), trueSolarTime: timestamp,
  termProximity: z.object({ thresholdMinutes: z.number(), nearestJie: term, nearestSolarTerm: term }),
});
const pillar = z.object({
  name: z.string(), stem: z.string(), branch: z.string(), stemTenGod: z.string().nullable(),
  hiddenStems: z.array(z.object({ stem: z.string(), tenGod: z.string() })),
  element: z.string(), sound: z.string(), terrain: z.string().nullable(),
}).nullable();
const status = z.enum(["supported", "partial", "ambiguous", "unsupported"]);
const candidate = z.object({ year: z.string(), month: z.string(), day: z.string() });
const decade = z.looseObject({
  pillar: z.string(), startAge: z.number(), endAge: z.number(),
  startUtc: timestamp.optional(), endUtcExclusive: timestamp.optional(),
});
const chart = z.looseObject({
  status,
  pillars: z.object({ year: pillar, month: pillar, day: pillar, hour: pillar }),
  dayMaster: z.object({ stem: z.string(), element: z.string() }).nullable(),
  utcTime: timestamp.nullable(),
  visibleElements: z.record(z.string(), z.number()).nullable().optional(),
  relations: z.array(relation).nullable(),
  startLuck: z.looseObject({ status, startUtc: timestamp.nullable().optional() }),
  decadeLuck: z.looseObject({ status, items: z.array(decade) }),
  warnings: z.array(z.string()),
  calculationVersion: z.string(),
  trueSolarTimeBreakdown: solarClock.extend({ appliedToChart: z.boolean() }).nullable(),
  candidates: z.array(candidate),
});
const overlap = z.object({
  status: z.literal("ambiguous"),
  reason: z.literal("AMBIGUOUS_LOCAL_TIME"),
  chart: z.null(),
  candidates: z.array(z.object({ dstChoice: occurrence, chart })).length(2),
});
const chartWithFooter = chart.extend({ next_step });
const overlapWithFooter = overlap.extend({ next_step });

// MCP output schemas have an object root. The nested alternatives document and
// validate both mutually exclusive forms while keeping that root shape.
export const chartOutput = z.looseObject({
  status,
  next_step,
  candidates: z.union([chart.shape.candidates, overlap.shape.candidates]),
  pillars: chart.shape.pillars.optional(),
  dayMaster: chart.shape.dayMaster.optional(),
  startLuck: chart.shape.startLuck.optional(),
  decadeLuck: chart.shape.decadeLuck.optional(),
  relations: chart.shape.relations.optional(),
  trueSolarTimeBreakdown: chart.shape.trueSolarTimeBreakdown.optional(),
  reason: overlap.shape.reason.optional(),
  chart: z.null().optional(),
}).superRefine((value, ctx) => {
  const schema = value.reason ? overlapWithFooter : chartWithFooter;
  const result = schema.safeParse(value);
  if (!result.success) ctx.addIssue({ code: "custom", message: result.error.message });
});

export const solarOutput = z.object({
  value: solarClock.nullable(),
  candidates: z.array(z.object({ dstChoice: occurrence, value: solarClock })),
  next_step,
});
export const relationsOutput = z.object({
  pillars: z.array(z.string()), basicRelations: z.array(relation), next_step,
});
export const resourcesOutput = z.object({
  topic: z.enum(["overview", "true_solar_time", "compatibility", "day_master"]),
  resources: z.array(z.object({ title: z.string(), url: z.url() })),
});
