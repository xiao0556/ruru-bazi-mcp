import assert from "node:assert/strict";
import { test } from "node:test";
import { Temporal } from "@js-temporal/polyfill";
import { SixtyCycle } from "tyme4ts";
import {
  analyzeBaziRelations, calculateBaziChart, calculateTrueSolarTime,
  chartSchema, relationsSchema, solarSchema,
} from "../dist/tools.js";

export const shanghai = {
  date: "2027-02-04", time: "09:40", calendar: "solar", gender: "male", latitude: 31.23,
  longitude: 121.47, timezone: "Asia/Shanghai", trueSolarTime: false, lateRatHourMode: "midnight",
};
export const newYork = { ...shanghai, date: "2024-11-03", time: "01:30", timezone: "America/New_York",
  longitude: -74.01, latitude: 40.71, trueSolarTime: true };
export const cases = {
  beforeLichun: shanghai,
  afterLichun: { ...shanghai, time: "09:50" },
  overseasLichun: { ...newYork, date: "2027-02-03", time: "20:50", trueSolarTime: false },
  shanghaiDst: { ...shanghai, date: "1990-07-01", time: "07:30", trueSolarTime: true },
  urumqi: { ...shanghai, date: "2024-06-12", time: "10:30", longitude: 87.62, latitude: 43.82, trueSolarTime: true },
  dateLine: { ...shanghai, date: "2024-06-12", time: "12:00", longitude: -170, latitude: 1.87,
    timezone: "Pacific/Kiritimati", trueSolarTime: true },
  dstEarlier: { ...newYork, dstChoice: "earlier" },
  dstLater: { ...newYork, dstChoice: "later" },
  unknownLichun: { ...shanghai, time: undefined },
  unknownDstOverlap: { ...newYork, time: undefined },
  dstGap: { ...newYork, date: "2024-03-10", time: "02:30" },
  lateRatMidnight: { ...shanghai, date: "2024-06-12", time: "23:15" },
  lateRatNextDay: { ...shanghai, date: "2024-06-12", time: "23:15", lateRatHourMode: "late-zi-next-day" },
  leapMonth: { ...shanghai, date: "2023-02-29", time: "15:00", calendar: "lunar", isLeapMonth: true },
};
const seconds = { ...shanghai, time: "09:50:17" };
export const chart = (input) => calculateBaziChart(chartSchema.parse(input));
const solar = (input) => calculateTrueSolarTime(solarSchema.parse(input));
const pillars = (value) => Object.values(value.pillars).map((pillar) => pillar?.name ?? null);

export const relationCases = [
  { pillars: ["辛未", "丁未", "乙丑", "庚戌"] },
  { pillars: ["辛未", "丁未", "乙丑", "庚寅"] },
  { pillars: ["甲申", "戊辰", "庚寅", "辛未"] },
  { pillars: ["甲申", "丙子", "庚寅", "辛未"] },
  { pillars: ["甲子", "己丑", "丁卯", "戊辰"], decadeLuck: "壬午", annualLuck: "壬辰" },
  { pillars: ["甲辰", "丙午", "辛酉", "乙亥"], decadeLuck: "戊辰", annualLuck: "庚午" },
  { pillars: ["辛酉", "乙酉", "乙亥", "丁亥"] },
];

export function checkAppParity({ calculateChart, calculateChartAsync, basicRelations, makeInput }) {
  for (const [name, input] of Object.entries(cases)) {
    test("main chart parity: " + name, async () => {
      const parsed = chartSchema.parse(input);
      const upstreamInput = makeInput(parsed);
      if (name === "dstGap") {
        assert.throws(() => calculateChart(upstreamInput), { code: "NONEXISTENT_LOCAL_TIME" });
        await assert.rejects(chart(input), { code: "NONEXISTENT_LOCAL_TIME" });
        return;
      }
      const expected = calculateChart(upstreamInput);
      const { dayMaster, trueSolarTimeBreakdown, candidates, ...actual } = await chart(input);
      assert(actual.pillars);
      assert.deepEqual(dayMaster?.stem ?? null, expected.pillars.day?.stem ?? null);
      assert.deepEqual(candidates, expected.candidates ?? []);
      if (expected.candidates) actual.candidates = candidates;
      if (actual.relations) actual.relations = actual.relations.filter(({ kind }) => kind !== "伏吟");
      if (expected.solarTime) assert.equal(trueSolarTimeBreakdown.trueSolarTime, expected.solarTime);
      assert.deepEqual(actual, expected);
    });
  }

  test("main chart entry points reject MCP-only seconds with the baseline error", async () => {
    const input = makeInput(chartSchema.parse(seconds));
    const error = { code: "INVALID_DATETIME", status: 422, message: "日期或时间格式应为 YYYY-MM-DD 与 HH:mm" };
    assert.throws(() => calculateChart(input), error);
    await assert.rejects(calculateChartAsync(input), error);
  });

  test("main relation parity and intentional 伏吟 annotation", () => {
    for (const input of relationCases) {
      const value = analyzeBaziRelations(relationsSchema.parse(input));
      assert.deepEqual(value.basicRelations.filter((row) => row.kind !== "伏吟"),
        basicRelations(value.pillars.map(SixtyCycle.fromName)));
    }
  });

  test("main DST ambiguity exposes the same UTC occurrences", async () => {
    const input = makeInput(chartSchema.parse(newYork));
    let utcCandidates;
    assert.throws(() => calculateChart(input), (error) => {
      utcCandidates = error.details.utcCandidates;
      return error.code === "AMBIGUOUS_LOCAL_TIME";
    });
    const result = await chart(newYork);
    assert.deepEqual(result.candidates.map((row) => row.chart.utcTime),
      utcCandidates.map((instant) => new Date(instant).toISOString()));
  });
}

test("Lichun boundaries use absolute UTC across locations and retain seconds", async () => {
  assert.deepEqual(pillars(await chart(cases.beforeLichun)), ["丙午", "辛丑", "甲寅", "己巳"]);
  assert.deepEqual(pillars(await chart(cases.afterLichun)), ["丁未", "壬寅", "甲寅", "己巳"]);
  const overseas = await chart(cases.overseasLichun);
  assert.deepEqual(pillars(overseas).slice(0, 2), ["丁未", "壬寅"]);
  assert.equal(overseas.utcTime, "2027-02-04T01:50:00.000Z");
  const { value } = solar({ date: shanghai.date, time: "09:46", longitude: shanghai.longitude, timezone: shanghai.timezone });
  const term = value.termProximity.nearestJie;
  assert.equal(term.name, "立春");
  assert(term.near);
  assert.equal(value.termProximity.nearestSolarTerm.name, "立春");
  // Independent minute brackets also constrain the reported second to this interval.
  assert(term.utc > "2027-02-04T01:40:00.000Z" && term.utc < "2027-02-04T01:50:00.000Z");
  const termMs = Date.parse(term.utc);
  const localTime = (ms) => new Date(ms + 8 * 3_600_000).toISOString().slice(11, 19);
  assert.deepEqual(pillars(await chart({ ...shanghai, time: localTime(termMs - 1000) })).slice(0, 2), ["丙午", "辛丑"]);
  assert.deepEqual(pillars(await chart({ ...shanghai, time: localTime(termMs + 1000) })).slice(0, 2), ["丁未", "壬寅"]);
  assert.equal((await chart(seconds)).utcTime, "2027-02-04T01:50:17.000Z");
  assert.equal(solar({ date: seconds.date, time: seconds.time, longitude: seconds.longitude,
    timezone: seconds.timezone }).value.utcTime, "2027-02-04T01:50:17.000Z");
  const equinox = solar({
    date: "2027-03-21", time: "04:24", longitude: shanghai.longitude, timezone: shanghai.timezone,
  }).value;
  assert.equal(equinox.termProximity.nearestSolarTerm.name, "春分");
  assert.equal(equinox.termProximity.nearestJie.name, "惊蛰");
  assert(equinox.termProximity.nearestSolarTerm.near);
  assert(!equinox.termProximity.nearestJie.near);
});

test("Meeus EoT, historical Shanghai DST, Urumqi and date-line decomposition", async () => {
  const dst = await chart(cases.shanghaiDst);
  assert.equal(dst.solarTime, "1990-07-01 06:32:13");
  assert.equal(dst.trueSolarTimeBreakdown.dstOffsetMinutes, 60);
  assert.equal(dst.trueSolarTimeBreakdown.dstRemoved, true);
  assert.equal(dst.trueSolarTimeBreakdown.standardCivilTime, "1990-07-01 06:30:00");
  assert(Math.abs(dst.trueSolarTimeBreakdown.longitudeOffsetMinutes - 5.88) < 1e-9);
  assert.equal((await chart(cases.urumqi)).solarTime, "2024-06-12 08:20:34");
  const dateline = await chart(cases.dateLine);
  assert.equal(dateline.trueSolarTimeBreakdown.longitudeDifferenceDegrees, -20);
  assert.equal(dateline.trueSolarTimeBreakdown.longitudeOffsetMinutes, -80);
  assert.equal(dateline.trueSolarTimeBreakdown.longitudeWrapDays, -1);
  assert.match(dateline.solarTime, /^2024-06-11 10:/);
  const opposite = (await chart({ ...cases.dateLine, timezone: "Pacific/Pago_Pago", longitude: 170 }))
    .trueSolarTimeBreakdown;
  assert.equal(opposite.longitudeDifferenceDegrees, -25);
  assert.equal(opposite.longitudeWrapDays, 1);
});

test("DST overlap, a half-hour overlap, and a spring-forward gap", async () => {
  const ambiguity = await chart(newYork);
  assert.equal(ambiguity.status, "ambiguous");
  assert.equal(ambiguity.chart, null);
  assert.deepEqual(ambiguity.candidates.map((c) => [c.dstChoice, c.chart.utcTime, c.chart.trueSolarTimeBreakdown.dstOffsetMinutes]), [
    ["earlier", "2024-11-03T05:30:00.000Z", 60], ["later", "2024-11-03T06:30:00.000Z", 0],
  ]);
  assert.deepEqual(await chart(cases.dstEarlier), ambiguity.candidates[0].chart);
  assert.deepEqual(await chart(cases.dstLater), ambiguity.candidates[1].chart);
  await assert.rejects(chart(cases.dstGap), { code: "NONEXISTENT_LOCAL_TIME" });
  const halfHour = solar({ date: "2024-04-07", time: "01:45:23", timezone: "Australia/Lord_Howe", longitude: 159.08 });
  assert.deepEqual(halfHour.candidates.map(({ value }) => value.utcTime), [
    "2024-04-06T14:45:23.000Z", "2024-04-06T15:15:23.000Z",
  ]);
  assert.deepEqual(halfHour.candidates.map(({ value }) => value.dstOffsetMinutes), [30, 0]);
  const london = solar({ date: "2024-10-27", time: "01:30", timezone: "Europe/London", longitude: 0 });
  assert.deepEqual(london.candidates.map(({ value }) => value.dstOffsetMinutes), [60, 0]);
});

test("unknown hour returns candidate triples and leaves term, hour, and onset uncertainty visible", async () => {
  const result = await chart(cases.unknownLichun);
  assert.deepEqual(pillars(result), [null, null, "甲寅", null]);
  assert.equal(result.startLuck.status, "unsupported");
  assert.equal(result.utcTime, null);
  assert.equal(result.trueSolarTimeBreakdown, null);
  assert.deepEqual(new Set(result.candidates.map(({ year, month }) => year + month)), new Set(["丙午辛丑", "丁未壬寅"]));
  const dst = await chart(cases.unknownDstOverlap);
  assert.equal(dst.pillars.hour, null);
  assert(dst.candidates.length >= 2);
  const gap = await chart({ ...cases.dstGap, time: undefined });
  assert.equal(gap.pillars.hour, null);
  await assert.rejects(chart({ ...cases.dateLine, date: "2011-12-30", time: undefined, timezone: "Pacific/Apia" }),
    { code: "INVALID_DATETIME" });
});

test("late Rat day rule and contiguous ten-year UTC half-open bounds", async () => {
  assert.deepEqual(pillars(await chart(cases.lateRatMidnight)), ["甲辰", "庚午", "丁未", "壬子"]);
  assert.deepEqual(pillars(await chart(cases.lateRatNextDay)), ["甲辰", "庚午", "戊申", "壬子"]);
  const result = await chart(cases.afterLichun);
  assert.equal(result.startLuck.startUtc, "2027-02-04T09:14:00Z");
  const luck = result.decadeLuck.items;
  assert.equal(luck.length, 8);
  assert.equal(luck[0].startUtc, result.startLuck.startUtc);
  for (const [index, decade] of luck.entries()) {
    assert.equal(Temporal.Instant.from(decade.startUtc).toZonedDateTimeISO("+08:00").add({ years: 10 })
      .toInstant().toString(), decade.endUtcExclusive);
    if (luck[index + 1]) assert.equal(decade.endUtcExclusive, luck[index + 1].startUtc);
  }
  assert.equal((await chart(cases.leapMonth)).civilTime, "2023-04-19 15:00");
});

test("relation hard rules, pair and triple positions, and optional luck pillars", () => {
  const run = (index) => analyzeBaziRelations(relationsSchema.parse(relationCases[index])).basicRelations;
  assert(run(0).some((r) => r.kind === "伏吟" && r.between === "辛未 · 丁未"));
  assert(!run(0).some((r) => r.kind === "地支自刑" && r.between.includes("未")));
  assert(run(0).some((r) => r.kind === "地支三刑" && r.between === "辛未 · 乙丑 · 庚戌"));
  assert(!run(1).some((r) => r.kind === "地支三刑"));
  assert(!run(2).some((r) => r.kind === "地支半合" && r.between === "甲申 · 戊辰"));
  assert(run(3).some((r) => r.kind === "地支半合" && r.between === "甲申 · 丙子"));
  assert(run(4).some((r) => r.kind === "天干合" && r.between === "甲子 · 己丑"));
  assert(run(4).some((r) => r.kind === "地支二刑"));
  assert(run(4).some((r) => r.kind === "地支冲" && r.between === "甲子 · 壬午"));
  for (const index of [5, 6]) assert.equal(run(index).filter((r) => r.kind === "地支自刑").length, 2);
});
