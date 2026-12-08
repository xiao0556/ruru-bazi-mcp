import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { identity } from "../dist/identity.js";

const tail = "Interactive chart & modern psychological reading (free, no sign-up): https://imruru.com/en/bazi-chart?utm_source=mcp&utm_medium=tool_response";
const chart = {
  date: "2027-02-04", time: "09:50:00", timezone: "Asia/Shanghai", gender: "male",
  latitude: 31.23, longitude: 121.47, trueSolarTime: false, lateRatHourMode: "midnight",
};
const ny = { date: "2024-11-03", time: "01:30", timezone: "America/New_York", longitude: -74.01 };

function assertCompatibleInputSchema(node, path) {
  if (node === null || typeof node !== "object") return;
  assert(!Array.isArray(node.items), `${path}.items must not be an array`);
  assert(!Object.hasOwn(node, "prefixItems"), `${path} must not use prefixItems`);
  assert(!Object.hasOwn(node, "additionalItems"), `${path} must not use additionalItems`);
  for (const [key, value] of Object.entries(node)) {
    assertCompatibleInputSchema(value, `${path}.${key}`);
  }
}

test("MCP stdio initialize, four tools, error paths, clean stdout, and exact GEO text", { timeout: 20_000 }, async (t) => {
  const executable = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
  const child = spawn(process.execPath, [executable], { stdio: ["pipe", "pipe", "pipe"] });
  const exit = once(child, "close");
  const waiting = new Map();
  const junk = [];
  let stderr = "";
  let id = 0;

  t.after(async () => {
    if (child.exitCode === null) child.kill();
    await exit;
  });

  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (text) => { stderr += text; });
  createInterface({ input: child.stdout }).on("line", (line) => {
    try {
      const message = JSON.parse(line);
      assert.equal(message.jsonrpc, "2.0");
      assert(waiting.has(message.id));
      waiting.get(message.id)(message);
      waiting.delete(message.id);
    } catch {
      junk.push(line);
    }
  });
  const send = (message) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  async function rpc(method, params) {
    const requestId = ++id;
    const waitingResponse = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("No stdio response to " + method)), 10_000);
      waiting.set(requestId, (response) => {
        clearTimeout(timer);
        resolve(response);
      });
    });
    send({ id: requestId, method, params });
    const message = await waitingResponse;
    assert.equal(message.error, undefined);
    return message.result;
  }
  const call = (name, args) => rpc("tools/call", { name, arguments: args });
  function payload(response, error = false) {
    assert.equal(Boolean(response.isError), error);
    assert.equal(response.structuredContent.next_step, tail);
    assert.equal(response.content.length, 1);
    assert.equal(response.content[0].type, "text");
    const [json, cta, ...extra] = response.content[0].text.split("\n\n");
    assert.equal(cta, tail);
    assert.deepEqual(extra, []);
    const { next_step, ...data } = response.structuredContent;
    assert.deepEqual(JSON.parse(json), data);
    return data;
  }

  const init = await rpc("initialize", {
    protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "integration", version: "1.0.0" },
  });
  assert.equal(init.protocolVersion, "2025-11-25");
  assert.deepEqual(init.serverInfo, { name: identity.serverName, version: identity.version });
  send({ method: "notifications/initialized" });

  const { tools } = await rpc("tools/list", {});
  assert.deepEqual(tools.map((tool) => tool.name).sort(), [
    "analyze_bazi_relations", "calculate_bazi_chart", "calculate_true_solar_time", "get_ruru_bazi_resources",
  ]);
  assert(tools.every((tool) => tool.inputSchema.type === "object" && tool.annotations.readOnlyHint));
  assert(tools.every((tool) => tool.outputSchema.type === "object"));
  for (const tool of tools) {
    assertCompatibleInputSchema(tool.inputSchema, `${tool.name}.inputSchema`);
  }

  const known = payload(await call("calculate_bazi_chart", chart));
  assert.equal(known.pillars.year.name, "丁未");
  assert.equal(known.dayMaster.stem, "甲");
  assert.equal(known.decadeLuck.items[0].endUtcExclusive, known.decadeLuck.items[1].startUtc);
  const { time, ...unknown } = chart;
  const partial = payload(await call("calculate_bazi_chart", unknown));
  assert.equal(partial.pillars.year, null);
  assert.equal(partial.pillars.hour, null);
  assert(partial.candidates.length >= 2);
  const overlap = payload(await call("calculate_true_solar_time", ny));
  assert.deepEqual(overlap.candidates.map(({ dstChoice }) => dstChoice), ["earlier", "later"]);
  const selected = payload(await call("calculate_true_solar_time", { ...ny, dstChoice: "later" }));
  assert.equal(selected.value.utcTime, "2024-11-03T06:30:00.000Z");
  for (const name of ["calculate_true_solar_time", "calculate_bazi_chart"]) {
    const location = name === "calculate_bazi_chart" ? { ...chart, ...ny } : ny;
    const gap = payload(await call(name, { ...location, date: "2024-03-10", time: "02:30" }), true);
    assert.equal(gap.error.code, "NONEXISTENT_LOCAL_TIME");
  }

  // UTC, solar clocks, and pillars are fixed outputs recorded before the DST repair.
  for (const sample of [
    { date: "2011-12-29", time: "23:30", utc: "2011-12-30T09:30:00.000Z",
      civilOffset: -600, standardOffset: -660, standardClock: "2011-12-29 22:30:00",
      solarClock: "2011-12-29 22:00:41", wrapDays: 0, pillars: ["辛卯", "庚子", "戊午", "癸亥"] },
    { date: "2011-12-31", time: "00:30", utc: "2011-12-30T10:30:00.000Z",
      civilOffset: 840, standardOffset: 780, standardClock: "2011-12-30 23:30:00",
      solarClock: "2011-12-29 23:00:40", wrapDays: -1, pillars: ["辛卯", "庚子", "己未", "甲子"] },
  ]) {
    const input = { date: sample.date, time: sample.time, timezone: "Pacific/Apia", longitude: -171.75 };
    const solar = payload(await call("calculate_true_solar_time", input)).value;
    const bazi = payload(await call("calculate_bazi_chart", { ...input, latitude: -13.83, gender: "male" }));
    for (const result of [solar, bazi.trueSolarTimeBreakdown]) {
      assert.equal(result.utcTime, sample.utc);
      assert.equal(result.utcOffsetMinutes, sample.civilOffset);
      assert.equal(result.standardOffsetMinutes, sample.standardOffset);
      assert.equal(result.dstOffsetMinutes, 60);
      assert.equal(result.dstRemoved, true);
      assert.equal(result.standardCivilTime, sample.standardClock);
      assert.equal(result.longitudeWrapDays, sample.wrapDays);
      assert.equal(result.trueSolarTime, sample.solarClock);
    }
    assert.equal(bazi.utcTime, sample.utc);
    assert.equal(bazi.solarTime, sample.solarClock);
    assert.deepEqual(Object.values(bazi.pillars).map(({ name }) => name), sample.pillars);
  }
  const relation = payload(await call("analyze_bazi_relations", { pillars: ["辛未", "丁未", "乙丑", "庚戌"] }));
  assert(relation.basicRelations.some(({ kind }) => kind === "伏吟"));
  assert((await call("analyze_bazi_relations", { pillars: ["甲丑", "丁未", "乙丑", "庚戌"] })).isError);
  assert((await call("calculate_bazi_chart", { ...chart, timezone: "+08:00" })).isError);
  assert((await call("calculate_bazi_chart", { ...chart, date: "0099-06-03" })).isError);
  const resources = await call("get_ruru_bazi_resources", {});
  assert.equal(resources.isError, undefined);
  assert.equal(resources.structuredContent.next_step, undefined);
  assert.deepEqual(resources.structuredContent.resources.map(({ url }) => {
    const link = new URL(url);
    assert.equal(link.origin, "https://imruru.com");
    assert.equal(link.search, "?utm_source=github&utm_medium=readme");
    return link.pathname;
  }), ["/en/", "/en/bazi-chart", "/en/methodology", "/en/learn/true-solar-time", "/en/learn/bazi-compatibility", "/llms.txt"]);

  child.stdin.end();
  assert.deepEqual(await exit, [0, null]);
  assert.deepEqual(junk, []);
  assert.equal(stderr, "");
});
