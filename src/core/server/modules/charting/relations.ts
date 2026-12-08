import type { SixtyCycle } from "tyme4ts";
import type { ChartResult } from "../../../shared/chart-types.js";

type Relations = NonNullable<ChartResult["relations"]>;

const combinationKey = (branches: string) => [...branches].sort().join("");
const tripleRules = [
  ["地支三合", ["申子辰", "亥卯未", "寅午戌", "巳酉丑"]],
  ["地支三会", ["寅卯辰", "巳午未", "申酉戌", "亥子丑"]],
  ["地支三刑", ["寅巳申", "丑戌未"]],
] as const;
const pairRules = [
  ["地支半合", ["申子", "亥卯", "寅午", "巳酉", "子辰", "卯未", "午戌", "酉丑"]],
  ["地支二刑", ["子卯"]],
  ["地支自刑", ["辰辰", "午午", "酉酉", "亥亥"]],
  ["地支六破", ["子酉", "丑辰", "寅亥", "卯午", "巳申", "未戌"]],
] as const;

function indexedRules(rules: readonly (readonly [string, readonly string[]])[]) {
  return rules.map(([kind, groups]) => ({
    kind,
    keys: new Set(groups.map(combinationKey)),
  }));
}
const triples = indexedRules(tripleRules);
const pairs = indexedRules(pairRules);

export function legacyPairRelations(a: SixtyCycle, b: SixtyCycle): Relations {
  const result: Relations = [];
  const between = `${a.getName()} · ${b.getName()}`;
  const ab = a.getEarthBranch(), bb = b.getEarthBranch();
  if (ab.getOpposite().getName() === bb.getName())
    result.push({ kind: "地支冲", between });
  if (ab.getCombine().getName() === bb.getName())
    result.push({ kind: "地支六合", between });
  if (ab.getHarm().getName() === bb.getName())
    result.push({ kind: "地支害", between });
  if (a.getHeavenStem().getCombine().getName() === b.getHeavenStem().getName())
    result.push({ kind: "天干合", between });
  return result;
}

export function basicRelations(cycles: readonly SixtyCycle[]): Relations {
  const tripleRelations: Relations = [];
  const coveredHalfCombinations = new Set<string>();
  const branchNames = cycles.map((cycle) => cycle.getEarthBranch().getName());
  for (const [i, a] of cycles.entries()) {
    for (let j = i + 1; j < cycles.length; j++) {
      for (let k = j + 1; k < cycles.length; k++) {
        const key = combinationKey(branchNames[i]! + branchNames[j]! + branchNames[k]!);
        for (const { kind, keys } of triples) {
          if (!keys.has(key)) continue;
          tripleRelations.push({ kind, between: [a, cycles[j]!, cycles[k]!].map((c) => c.getName()).join(" · ") });
          // 抑制已被同一组三合覆盖的柱位半合，保留独立关系和其它实际柱位组合。
          if (kind === "地支三合") {
            coveredHalfCombinations.add(`${i}:${j}`);
            coveredHalfCombinations.add(`${i}:${k}`);
            coveredHalfCombinations.add(`${j}:${k}`);
          }
        }
      }
    }
  }
  const result: Relations = [];
  for (const [i, a] of cycles.entries()) {
    for (let j = i + 1; j < cycles.length; j++) {
      const b = cycles[j]!;
      result.push(...legacyPairRelations(a, b));
      const key = combinationKey(branchNames[i]! + branchNames[j]!);
      for (const { kind, keys } of pairs) {
        if (!keys.has(key) || (kind === "地支半合" && coveredHalfCombinations.has(`${i}:${j}`))) continue;
        result.push({ kind, between: `${a.getName()} · ${b.getName()}` });
      }
    }
  }
  return [...result, ...tripleRelations];
}
