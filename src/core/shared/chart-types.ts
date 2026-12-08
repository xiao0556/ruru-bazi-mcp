export type Sex = "female" | "male";
export type TimeKnowledge = "known" | "unknown";
export type DayBoundaryRule = "late-zi-next-day" | "midnight";
export type CalendarInput = "solar" | "lunar" | "pillars";
export type Status = "supported" | "partial" | "ambiguous" | "unsupported";
export interface BirthInput {
  calendar: CalendarInput;
  date: string | null;
  time: string | null;
  timeKnowledge: TimeKnowledge;
  sex: Sex | null;
  country: string;
  city: string;
  countryCode?: string;
  cityCode?: string | null;
  locationSource?: "catalog" | "manual";
  manualLocationConfirmed?: boolean;
  timezone: string;
  latitude: number;
  longitude: number;
  dstChoice: "earlier" | "later" | null;
  useTrueSolar: boolean;
  dayBoundaryRule: DayBoundaryRule;
  lunarLeap?: boolean;
  pillars?: [string, string, string, string];
}

export interface PillarDetail {
  name: string;
  stem: string;
  branch: string;
  stemTenGod: string | null;
  hiddenStems: { stem: string; tenGod: string }[];
  element: string;
  sound: string;
  terrain: string | null;
}
export interface ChartResult {
  status: Status;
  pillars: {
    year: PillarDetail | null;
    month: PillarDetail | null;
    day: PillarDetail | null;
    hour: PillarDetail | null;
  };
  candidates?: { year: string; month: string; day: string }[];
  civilTime: string | null;
  utcTime: string | null;
  utcOffsetMinutes: number | null;
  solarTime: string | null;
  trueSolar: {
    method: string;
    equationOfTimeMinutes: number | null;
    limitation: string;
  };
  lunarDate: string | null;
  fetalOrigin: string | null;
  fetalBreath: string | null;
  ownSign: string | null;
  bodySign: string | null;
  voidBranches: string | null;
  elements: Record<string, number> | null;
  /** 已确认明见的天干、地支各计一项，藏干不计。旧快照可缺省。 */
  visibleElements?: Record<string, number> | null;
  decadeLuck: {
    status: Status;
    ageBasis?: "nominal" | "legacy-approximate-years";
    items: LuckDecade[];
    method: string;
  };
  relations: { kind: string; between: string }[] | null;
  startLuck: {
    status: Status;
    forward: boolean | null;
    nearestJie: string | null;
    offsetMinutes: number | null;
    startAgeYears: number | null;
    rule: string;
    age?: {
      years: number;
      months: number;
      days: number;
      hours: number;
      minutes: number;
    } | null;
    startUtc?: string | null;
    startLocal?: string | null;
    timezone?: string;
    provider?: "tyme-default-child-limit-v1";
  };
  features: Record<string, Status>;
  warnings: string[];
  calculationVersion: string;
}

export interface LuckDecade {
  pillar: string;
  startAge: number;
  endAge: number;
  startYear?: number;
  endYear?: number;
  startUtc?: string;
  endUtcExclusive?: string;
  startLocal?: string;
  endLocalExclusive?: string;
}
