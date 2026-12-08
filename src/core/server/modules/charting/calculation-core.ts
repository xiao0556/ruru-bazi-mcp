import { addLuckCalendarYears } from "../../../shared/luck-calendar-years.js";
import { Temporal } from "@js-temporal/polyfill";
import {
  ChildLimit,
  DefaultChildLimitProvider,
  Gender,
  EightChar,
  LunarDay,
  LunarHour,
  LunarSect2EightCharProvider,
  SixtyCycle,
  SolarTerm,
  SolarTime,
  YinYang,
} from "tyme4ts";
import type {
  BirthInput,
  ChartResult,
  PillarDetail,
  Status,
} from "../../../shared/chart-types.js";
import { AppError } from "../../core/errors.js";
import { CALCULATION_VERSION } from "../../../shared/calculation.js";
import { eotMinutes } from "./equation-of-time.js";
import { basicRelations } from "./relations.js";
export { eotMinutes } from "./equation-of-time.js";
export { basicRelations } from "./relations.js";
export { CALCULATION_VERSION } from "../../../shared/calculation.js";

const pad = (n: number) => String(n).padStart(2, "0");
const parts = (ms: number) => {
  const d = new Date(ms);
  return [
    d.getUTCFullYear(),
    d.getUTCMonth() + 1,
    d.getUTCDate(),
    d.getUTCHours(),
    d.getUTCMinutes(),
    d.getUTCSeconds(),
  ] as const;
};
const formatParts = (p: readonly number[]) =>
  `${p[0]}-${pad(p[1] ?? 0)}-${pad(p[2] ?? 0)} ${pad(p[3] ?? 0)}:${pad(p[4] ?? 0)}:${pad(p[5] ?? 0)}`;
const solarTime = (ms: number) => {
  const p = parts(ms);
  return SolarTime.fromYmdHms(...p);
};
const toEpoch = (s: SolarTime) =>
  Date.UTC(
    s.getYear(),
    s.getMonth() - 1,
    s.getDay(),
    s.getHour(),
    s.getMinute(),
    s.getSecond(),
  );
const localParts = (ms: number, tz: string) => {
  const z = Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(tz);
  return [z.year, z.month, z.day, z.hour, z.minute, z.second] as const;
};

export function resolveLocal(
  date: string,
  time: string,
  tz: string,
  choice: "earlier" | "later" | null,
  { allowSeconds = false }: { allowSeconds?: boolean } = {},
): { ms: number; offsetMinutes: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date),
    t = (allowSeconds ? /^(\d{2}):(\d{2})(?::(\d{2}))?$/ : /^(\d{2}):(\d{2})$/).exec(time);
  if (!m || !t)
    throw new AppError(
      "INVALID_DATETIME",
      422,
      allowSeconds ? "日期或时间格式应为 YYYY-MM-DD 与 HH:mm[:ss]" : "日期或时间格式应为 YYYY-MM-DD 与 HH:mm",
    );
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const hour = Number(t[1]),
    minute = Number(t[2]), second = Number(t[3] ?? 0);
  try {
    const plain = Temporal.PlainDateTime.from(
      {
        year,
        month,
        day,
        hour,
        minute,
        second,
      },
      { overflow: "reject" },
    );
    const fields = { timeZone: tz, year, month, day, hour, minute, second };
    const e = Temporal.ZonedDateTime.from(fields, {
      disambiguation: "earlier",
      overflow: "reject",
    });
    const l = Temporal.ZonedDateTime.from(fields, {
      disambiguation: "later",
      overflow: "reject",
    });
    const match = (z: Temporal.ZonedDateTime) =>
      z.toPlainDateTime().equals(plain);
    if (!match(e) && !match(l))
      throw new AppError(
        "NONEXISTENT_LOCAL_TIME",
        422,
        "这个当地时间因夏令时调整而不存在，请改选时间",
      );
    if (e.epochMilliseconds !== l.epochMilliseconds && !choice)
      throw new AppError(
        "AMBIGUOUS_LOCAL_TIME",
        409,
        "这个当地时间出现两次，请选择较早或较晚的一次",
        undefined,
        { utcCandidates: [e.toInstant().toString(), l.toInstant().toString()] },
      );
    const selected = choice === "later" ? l : e;
    return {
      ms: selected.epochMilliseconds,
      offsetMinutes: selected.offsetNanoseconds / 60_000_000_000,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("INVALID_DATETIME", 422, "日期、时间或 IANA 时区无效");
  }
}
export function convertLunar(date: string, leap: boolean): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m)
    throw new AppError(
      "INVALID_LUNAR_DATE",
      422,
      "农历日期格式应为 YYYY-MM-DD",
    );
  try {
    const d = LunarDay.fromYmd(
      Number(m[1]),
      (leap ? -1 : 1) * Number(m[2]),
      Number(m[3]),
    );
    const s = d.getSolarDay();
    return `${s.getYear()}-${pad(s.getMonth())}-${pad(s.getDay())}`;
  } catch {
    throw new AppError("INVALID_LUNAR_DATE", 422, "中国农历日期或闰月无效");
  }
}
function fourPillarsAt(
  ms: number,
  input: BirthInput,
): {
  year: SixtyCycle;
  month: SixtyCycle;
  day: SixtyCycle;
  hour: SixtyCycle;
  clockMs: number;
  eot: number;
} {
  const absoluteEight = solarTime(ms + 8 * 3_600_000)
    .getLunarHour()
    .getEightChar();
  const eot = eotMinutes(ms);
  const [localYear, localMonth, localDay, localHour, localMinute, localSecond] =
    localParts(ms, input.timezone);
  const clockMs = input.useTrueSolar
    ? ms + input.longitude * 240_000 + eot * 60_000
    : Date.UTC(
        localYear,
        localMonth - 1,
        localDay,
        localHour,
        localMinute,
        localSecond,
      );
  const clock = solarTime(clockMs);
  const original = LunarHour.provider;
  let dateClock: EightChar;
  try {
    LunarHour.provider =
      input.dayBoundaryRule === "midnight"
        ? new LunarSect2EightCharProvider()
        : original;
    dateClock = clock.getLunarHour().getEightChar();
  } finally {
    LunarHour.provider = original;
  }
  return {
    year: absoluteEight.getYear(),
    month: absoluteEight.getMonth(),
    day: dateClock.getDay(),
    hour: dateClock.getHour(),
    clockMs,
    eot,
  };
}
export function detail(
  c: SixtyCycle | null,
  dayStem: ReturnType<SixtyCycle["getHeavenStem"]> | null,
): PillarDetail | null {
  if (!c) return null;
  const stem = c.getHeavenStem(),
    branch = c.getEarthBranch();
  return {
    name: c.getName(),
    stem: stem.getName(),
    branch: branch.getName(),
    stemTenGod: dayStem ? dayStem.getTenStar(stem).getName() : null,
    hiddenStems: branch.getHideHeavenStems().map((h) => ({
      stem: h.getHeavenStem().getName(),
      tenGod: dayStem ? dayStem.getTenStar(h.getHeavenStem()).getName() : "—",
    })),
    element: stem.getElement().getName(),
    sound: c.getSound().getName(),
    terrain: dayStem ? dayStem.getTerrain(branch).getName() : null,
  };
}
export function nearbySolarTerms(ms: number, jieOnly = false) {
  const year = new Date(ms).getUTCFullYear();
  const terms: { ms: number; name: string; isJie: boolean }[] = [];
  for (let y = year - 1; y <= year + 1; y++)
    for (let i = 0; i < 24; i++) {
      const term = SolarTerm.fromIndex(y, i);
      if (jieOnly && !term.isJie()) continue;
      const s = term.getJulianDay().getSolarTime();
      terms.push({ ms: toEpoch(s) - 8 * 3_600_000, name: term.getName(), isJie: term.isJie() });
    }
  return terms.sort((a, b) => a.ms - b.ms);
}

function nearestJie(ms: number, forward: boolean) {
  const terms = nearbySolarTerms(ms, true);
  return (
    (forward
      ? terms.find((t) => t.ms > ms)
      : terms.filter((t) => t.ms < ms).at(-1)) ?? null
  );
}
function startLuck(
  ms: number,
  year: SixtyCycle | null,
  sex: BirthInput["sex"],
  timezone: string,
) {
  const rule =
    "年干阴阳×性别定顺逆；出生 UTC 至前/后节的分钟差，三天折一岁（近似）；不代替流派细盘";
  if (!year || !sex)
    return {
      status: "unsupported" as Status,
      forward: null,
      nearestJie: null,
      offsetMinutes: null,
      startAgeYears: null,
      rule,
    };
  const yang = year.getHeavenStem().getYinYang() === YinYang.YANG;
  const forward = sex === "male" ? yang : !yang;
  const jie = nearestJie(ms, forward);
  if (!jie)
    return {
      status: "unsupported" as Status,
      forward,
      nearestJie: null,
      offsetMinutes: null,
      startAgeYears: null,
      rule,
    };
  const original = ChildLimit.provider;
  let child: ChildLimit;
  try {
    ChildLimit.provider = new DefaultChildLimitProvider();
    child = ChildLimit.fromSolarTime(
      solarTime(ms + 8 * 3_600_000),
      sex === "male" ? Gender.MAN : Gender.WOMAN,
    );
  } finally {
    ChildLimit.provider = original;
  }
  const endMs = toEpoch(child.getEndTime()) - 8 * 3_600_000;
  const age = {
    years: child.getYearCount(),
    months: child.getMonthCount(),
    days: child.getDayCount(),
    hours: child.getHourCount(),
    minutes: child.getMinuteCount(),
  };
  return {
    status: "partial" as Status,
    forward: child.isForward(),
    nearestJie: `${jie.name} ${new Date(jie.ms).toISOString()}`,
    offsetMinutes: Math.abs(jie.ms - ms) / 60_000,
    startAgeYears: age.years + age.months / 12 + age.days / 360,
    age,
    startUtc: Temporal.Instant.fromEpochMilliseconds(endMs).toString(),
    startLocal: Temporal.Instant.fromEpochMilliseconds(endMs)
      .toZonedDateTimeISO(timezone)
      .toString({ timeZoneName: "never" }),
    timezone,
    provider: "tyme-default-child-limit-v1" as const,
    rule: "Tyme DefaultChildLimitProvider：节气秒差折成年月日时分，+08日历交运；虚岁标签，不承诺秒级天文精度",
  };
}
function voidBranches(day: SixtyCycle): string {
  const groups = ["戌亥", "申酉", "午未", "辰巳", "寅卯", "子丑"];
  return groups[Math.floor(day.getIndex() / 10)] ?? "—";
}
function decadeLuck(
  ms: number,
  input: BirthInput,
  start: ReturnType<typeof startLuck>,
) {
  if (!input.sex || !("startUtc" in start) || !start.startUtc)
    return {
      status: "unsupported" as Status,
      items: [],
      method: "出生瞬间或顺逆信息不足",
    };
  const original = ChildLimit.provider;
  let child: ChildLimit;
  try {
    ChildLimit.provider = new DefaultChildLimitProvider();
    child = ChildLimit.fromSolarTime(
      solarTime(ms + 8 * 3_600_000),
      input.sex === "male" ? Gender.MAN : Gender.WOMAN,
    );
  } finally {
    ChildLimit.provider = original;
  }
  const first = child.getStartDecadeFortune();
  const boundary = (years: number) =>
    Temporal.Instant.from(addLuckCalendarYears(start.startUtc, years));
  const local = (i: Temporal.Instant) =>
    i.toZonedDateTimeISO(input.timezone).toString({ timeZoneName: "never" });
  const items = Array.from({ length: 8 }, (_, i) => {
    const fortune = first.next(i),
      from = boundary(i * 10),
      to = boundary((i + 1) * 10);
    return {
      pillar: fortune.getSixtyCycle().getName(),
      startAge: fortune.getStartAge(),
      endAge: fortune.getEndAge(),
      startYear: fortune.getStartSixtyCycleYear().getYear(),
      endYear: fortune.getEndSixtyCycleYear().getYear(),
      startUtc: from.toString(),
      endUtcExclusive: to.toString(),
      startLocal: local(from),
      endLocalExclusive: local(to),
    };
  });
  return {
    status: "partial" as Status,
    ageBasis: "nominal" as const,
    items,
    method:
      "默认ChildLimit；+08交运时刻每运加10日历年，闰日约束到月底；年龄为整数虚岁",
  };
}
export function countVisibleElements(pillars: ChartResult["pillars"]) {
  const confirmed = Object.values(pillars).filter((pillar) => pillar !== null);
  if (!confirmed.length) return null;
  const counts: Record<string, number> = { 木: 0, 火: 0, 土: 0, 金: 0, 水: 0 };
  for (const pillar of confirmed) {
    const cycle = SixtyCycle.fromName(pillar.name);
    for (const member of [cycle.getHeavenStem(), cycle.getEarthBranch()]) {
      const element = member.getElement().getName();
      counts[element] = (counts[element] ?? 0) + 1;
    }
  }
  return counts;
}

export function* calculateChartSteps(
  input: BirthInput,
  options?: { allowSeconds?: boolean },
): Generator<void, ChartResult, void> {
  const warnings: string[] = [];
  const unsupported = {
    luckDecades: "unsupported",
    annualLuck: "unsupported",
    monthlyLuck: "unsupported",
    dailyLuck: "unsupported",
    hourlyLuck: "unsupported",
    pattern: "unsupported",
    favorableElements: "unsupported",
    specialStars: "unsupported",
    relations: "unsupported",
  } as Record<string, Status>;
  const base = {
    trueSolar: {
      method: "Jean Meeus 天文均时差 + 经度换算",
      equationOfTimeMinutes: null as number | null,
      limitation: "临近日界、时柱或节气时须复核；不承诺秒级天文精度",
    },
    calculationVersion: CALCULATION_VERSION,
  };
  if (input.calendar === "pillars") {
    if (!input.pillars || input.pillars.length !== 4)
      throw new AppError("INVALID_PILLARS", 422, "请提供已确认的四柱");
    let cycles: SixtyCycle[];
    try {
      cycles = input.pillars.map(SixtyCycle.fromName);
    } catch {
      throw new AppError("INVALID_PILLARS", 422, "四柱干支无效");
    }
    const [year, month, day, hour] = cycles;
    const stem = day?.getHeavenStem() ?? null;
    const pillars = {
      year: detail(year ?? null, stem),
      month: detail(month ?? null, stem),
      day: detail(day ?? null, stem),
      hour: detail(hour ?? null, stem),
    };
    return {
      status: "partial",
      pillars,
      visibleElements: countVisibleElements(pillars),
      civilTime: null,
      utcTime: null,
      utcOffsetMinutes: null,
      solarTime: null,
      trueSolar: base.trueSolar,
      lunarDate: null,
      fetalOrigin: null,
      fetalBreath: null,
      ownSign: null,
      bodySign: null,
      voidBranches: day ? voidBranches(day) : null,
      elements: null,
      decadeLuck: {
        status: "unsupported",
        items: [],
        method: "四柱不能反推出起运年龄",
      },
      relations: basicRelations(cycles),
      startLuck: {
        status: "unsupported",
        forward: null,
        nearestJie: null,
        offsetMinutes: null,
        startAgeYears: null,
        rule: "四柱不能反推出唯一出生瞬间",
      },
      features: {
        ...unsupported,
        tenGod: "supported",
        hiddenStems: "supported",
        nayin: "supported",
        terrain: "supported",
        voidBranches: "supported",
        relations: "supported",
        startLuck: "unsupported",
      },
      warnings: ["四柱输入不能推定唯一生日、时区和起运"],
      calculationVersion: CALCULATION_VERSION,
    };
  }
  if (!input.date) throw new AppError("DATE_REQUIRED", 422, "请填写出生日期");
  const date =
    input.calendar === "lunar"
      ? convertLunar(input.date, input.lunarLeap ?? false)
      : input.date;
  if (input.timeKnowledge === "unknown") {
    let civilDate: Temporal.PlainDate;
    try {
      civilDate = Temporal.PlainDate.from(date, { overflow: "reject" });
    } catch {
      throw new AppError("INVALID_DATETIME", 422, "出生日期无效");
    }
    const start = civilDate.toZonedDateTime({ timeZone: input.timezone }).epochMilliseconds;
    const end = civilDate.add({ days: 1 }).toZonedDateTime({ timeZone: input.timezone }).epochMilliseconds;
    if (start >= end)
      throw new AppError("INVALID_DATETIME", 422, "该日不存在有效的当地时间");
    const absoluteEightAt = (ms: number) => solarTime(ms + 8 * 3_600_000).getLunarHour().getEightChar();
    const first = absoluteEightAt(start), last = absoluteEightAt(end - 1);
    const year = first.getYear(), month = first.getMonth();
    // 12:00 民用钟面无真太阳时修正且远离日界，等同同日已知时辰路径的日柱。
    const day = solarTime(Date.UTC(civilDate.year, civilDate.month - 1, civilDate.day, 12))
      .getLunarHour().getEightChar().getDay();
    const dayStem = day.getHeavenStem();
    const pillars = {
      year: detail(year.getName() === last.getYear().getName() ? year : null, dayStem),
      month: detail(month.getName() === last.getMonth().getName() ? month : null, dayStem),
      day: detail(day, dayStem),
      hour: null,
    };
    const confirmed = [
      ...(pillars.year ? [year] : []),
      ...(pillars.month ? [month] : []),
      day,
    ];
    const samples = new Map<
      string,
      { year: string; month: string; day: string }
    >();
    for (let h = 0; h < 24; h++) {
      if (h % 4 === 0) yield;
      for (const minute of [0, 59])
        for (const choice of ["earlier", "later"] as const) {
          let v: { ms: number; offsetMinutes: number };
          try {
            v = resolveLocal(
              date,
              `${pad(h)}:${pad(minute)}`,
              input.timezone,
              choice,
            );
          } catch (error) {
            if (
              error instanceof AppError &&
              error.code === "NONEXISTENT_LOCAL_TIME"
            )
              continue;
            throw error;
          }
          const p = fourPillarsAt(v.ms, input),
            item = {
              year: p.year.getName(),
              month: p.month.getName(),
              day: p.day.getName(),
            };
          samples.set(Object.values(item).join("|"), item);
        }
    }
    if (samples.size === 0)
      throw new AppError("INVALID_DATETIME", 422, "该日不存在有效的当地时间");
    const candidates = [...samples.values()];
    warnings.push("出生时辰未知；时柱和起运不可计算");
    warnings.push("时辰未知：日柱按出生当天公历日期取，生于子夜前后可能相差一日");
    if (!pillars.year || !pillars.month)
      warnings.push("出生当天交节，年柱或月柱取决于出生时刻，暂不确定");
    return {
      status: "ambiguous",
      pillars,
      candidates,
      visibleElements: countVisibleElements(pillars),
      civilTime: `${date} 时辰未知`,
      utcTime: null,
      utcOffsetMinutes: null,
      solarTime: null,
      trueSolar: base.trueSolar,
      lunarDate: input.calendar === "lunar" ? input.date : null,
      fetalOrigin: null,
      fetalBreath: null,
      ownSign: null,
      bodySign: null,
      voidBranches: voidBranches(day),
      elements: null,
      decadeLuck: { status: "unsupported", items: [], method: "出生时辰未知" },
      relations: confirmed.length >= 2 ? basicRelations(confirmed) : null,
      startLuck: {
        status: "unsupported",
        forward: null,
        nearestJie: null,
        offsetMinutes: null,
        startAgeYears: null,
        rule: "出生时辰未知",
      },
      features: {
        ...unsupported,
        tenGod: "partial",
        hiddenStems: "partial",
        nayin: "partial",
        terrain: "partial",
        voidBranches: "partial",
        relations: confirmed.length >= 2 ? "partial" : "unsupported",
        startLuck: "unsupported",
      },
      warnings,
      calculationVersion: CALCULATION_VERSION,
    };
  }
  if (!input.time) throw new AppError("TIME_REQUIRED", 422, "请填写出生时间");
  const { ms, offsetMinutes } = resolveLocal(
    date,
    input.time,
    input.timezone,
    input.dstChoice,
    options,
  );
  const p = fourPillarsAt(ms, input),
    stem = p.day.getHeavenStem();
  const ec = new EightChar(p.year, p.month, p.day, p.hour);
  const cps = [p.year, p.month, p.day, p.hour];
  const elements: Record<string, number> = {};
  for (const c of cps) {
    const e = c.getHeavenStem().getElement().getName();
    elements[e] = (elements[e] ?? 0) + 1;
  }
  // 子、丑等时柱从当地钟面的奇数整点交替，不能按偶数整点提示。
  const minuteOfCycle = (((p.clockMs / 60_000 - 60) % 120) + 120) % 120;
  if (Math.min(minuteOfCycle, 120 - minuteOfCycle) < 8)
    warnings.push("接近时柱交界；请复核出生时刻及所用时间规则");
  const solarParts = parts(p.clockMs);
  const onset = startLuck(ms, p.year, input.sex, input.timezone);
  const pillars = {
    year: detail(p.year, stem),
    month: detail(p.month, stem),
    day: detail(p.day, stem),
    hour: detail(p.hour, stem),
  };
  return {
    status: "partial",
    pillars,
    visibleElements: countVisibleElements(pillars),
    civilTime: `${date} ${input.time}`,
    utcTime: new Date(ms).toISOString(),
    utcOffsetMinutes: offsetMinutes,
    solarTime: input.useTrueSolar ? formatParts(solarParts) : null,
    trueSolar: {
      ...base.trueSolar,
      equationOfTimeMinutes: Number(p.eot.toFixed(3)),
    },
    lunarDate: solarTime(ms + 8 * 3_600_000)
      .getSolarDay()
      .getLunarDay()
      .toString(),
    fetalOrigin: ec.getFetalOrigin().getName(),
    fetalBreath: ec.getFetalBreath().getName(),
    ownSign: ec.getOwnSign().getName(),
    bodySign: ec.getBodySign().getName(),
    voidBranches: voidBranches(p.day),
    elements,
    decadeLuck: decadeLuck(ms, input, onset),
    relations: basicRelations(cps),
    startLuck: onset,
    features: {
      ...unsupported,
      tenGod: "supported",
      hiddenStems: "supported",
      nayin: "supported",
      terrain: "supported",
      fetal: "supported",
      fiveElements: "partial",
      startLuck: input.sex ? "partial" : "unsupported",
      voidBranches: "supported",
      luckDecades: onset.status === "partial" ? "partial" : "unsupported",
      relations: "supported",
    },
    warnings,
    calculationVersion: CALCULATION_VERSION,
  };
}
