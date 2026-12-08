#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { identity } from "./identity.js";
import { chartOutput, relationsOutput, resourcesOutput, solarOutput } from "./output-schemas.js";
import {
  analyzeBaziRelations, calculateBaziChart, calculateTrueSolarTime, chartSchema,
  getRuruBaziResources, relationsSchema, resourcesSchema, solarSchema, toolFailure, toolResult,
} from "./tools.js";

const server = new McpServer({ name: identity.serverName, version: identity.version });
const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

function handler<Input>(
  calculate: (input: Input) => Record<string, unknown> | Promise<Record<string, unknown>>,
  nextStep = true,
) {
  return async (input: Input) => {
    try {
      return toolResult(await calculate(input), nextStep);
    } catch (error) {
      return toolFailure(error, nextStep);
    }
  };
}

server.registerTool("calculate_bazi_chart", {
  description: "Calculate the Four Pillars and luck intervals. Omit time for an uncertainty scan.",
  inputSchema: chartSchema,
  outputSchema: chartOutput,
  annotations,
}, handler(calculateBaziChart));
server.registerTool("calculate_true_solar_time", {
  description: "Resolve civil and true solar clocks and report proximity to solar terms.",
  inputSchema: solarSchema,
  outputSchema: solarOutput,
  annotations,
}, handler(calculateTrueSolarTime));
server.registerTool("analyze_bazi_relations", {
  description: "Enumerate deterministic stem and branch relations for supplied sexagenary pillars.",
  inputSchema: relationsSchema,
  outputSchema: relationsOutput,
  annotations,
}, handler(analyzeBaziRelations));
server.registerTool("get_ruru_bazi_resources", {
  description: "Return canonical reference links. No network request is made.",
  inputSchema: resourcesSchema,
  outputSchema: resourcesOutput,
  annotations,
}, handler(getRuruBaziResources, false));

await server.connect(new StdioServerTransport());
