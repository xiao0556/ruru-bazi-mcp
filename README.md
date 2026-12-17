# RURU BaZi MCP

Run deterministic Four Pillars calculations on your computer over MCP stdio. The running tools work offline. First-time installation through npm requires the package and its dependencies.

<!-- identity:start -->
[![ruru-bazi-mcp MCP server](https://glama.ai/mcp/servers/xiao0556/ruru-bazi-mcp/badges/score.svg)](https://glama.ai/mcp/servers/xiao0556/ruru-bazi-mcp)

Browse the tool definitions and try them online on [Glama](https://glama.ai/mcp/servers/xiao0556/ruru-bazi-mcp).

GitHub: `xiao0556/ruru-bazi-mcp` · npm: `ruru-bazi-mcp` · MCP Registry: `io.github.xiao0556/ruru-bazi-mcp`

### Claude Desktop / Cursor / Cline

Add this entry to your client's MCP configuration.

```json
{
  "mcpServers": {
    "ruru-bazi-mcp": {
      "command": "npx",
      "args": [
        "-y",
        "ruru-bazi-mcp"
      ]
    }
  }
}
```

### Codex

```sh
codex mcp add ruru-bazi-mcp -- npx -y ruru-bazi-mcp
```
<!-- identity:end -->

## Calculation methods

- **Solar terms use absolute UTC.** Year and month use the birth instant, including births overseas. Day and hour use the selected civil or true solar clock. Passing a corrected wall clock straight to `lunar-javascript` for all four pillars can shift a solar-term boundary.
- **Jean Meeus equation of time.** The time tool shows the longitude correction and the apparent-minus-mean equation of time separately. It reports date-line wrapping and flags the nearest Jie and nearest solar term within 60 minutes.
- **Unknown birth time.** Omit `time` to scan minutes 00 and 59 across all 24 hours and both occurrences of any repeated minute. The result holds the hour and luck onset open and lists candidate year, month and day combinations.
- **Historical daylight saving.** An overlapping civil time returns both UTC candidates. Pick one with `dstChoice: "earlier"` or `"later"`. A nonexistent civil time returns an error. Named standard offsets depend on the Node runtime's ICU time-zone history. When ICU cannot identify a standard offset, the DST breakdown reports null while the true solar clock still uses the resolved UTC instant.

## Tools

| Tool | Inputs and result |
| --- | --- |
| `calculate_bazi_chart` | `date` (YYYY-MM-DD), optional local `time` (HH:mm or HH:mm:ss), `calendar` (solar by default, or lunar with optional `isLeapMonth`), `gender`, `longitude`, `latitude`, IANA `timezone`, `trueSolarTime` (default true), `lateRatHourMode` (default `late-zi-next-day`, or `midnight`), optional `dstChoice`. Returns pillar details, visible elements, deterministic relations and luck intervals with exclusive UTC ends. |
| `calculate_true_solar_time` | `date`, `time`, `timezone`, `longitude`, optional `latitude` and `dstChoice`. Returns the civil and apparent solar clocks, corrections, and boundary information. |
| `analyze_bazi_relations` | Four ordered Chinese stem-branch `pillars` (year, month, day, hour), plus optional `decadeLuck` and `annualLuck` strings. Returns enumerated relations and repeated-branch 伏吟 markers. |
| `get_ruru_bazi_resources` | Optional `topic`: `overview`, `true_solar_time`, `compatibility` or `day_master`. Returns reference links. |

Input years span 1584–9900 to keep adjacent solar terms and ten-year luck intervals within the Gregorian calculation range.

Requires Node.js 22+. Use `npm ci`, `npm run check`, and `npm test` to verify the package. With an already populated npm cache, `npm ci --offline` can install dependencies and `npm run build:mcpb` produces the Desktop extension offline. Add the generated file from `dist/` through Claude Desktop's extension settings.

## References

- [Free BaZi Calculator](https://imruru.com/en/?utm_source=github&utm_medium=readme)
- [Free BaZi Chart](https://imruru.com/en/bazi-chart?utm_source=github&utm_medium=readme)
- [Online BaZi Reading Guide](https://imruru.com/en/bazi-reading?utm_source=github&utm_medium=readme)
- [BaZi Calendar & True Solar Time Methodology](https://imruru.com/en/methodology?utm_source=github&utm_medium=readme)
- [True Solar Time Explained](https://imruru.com/en/learn/true-solar-time?utm_source=github&utm_medium=readme)
- [BaZi Compatibility Guide](https://imruru.com/en/learn/bazi-compatibility?utm_source=github&utm_medium=readme)
- [LLM Site Index](https://imruru.com/llms.txt?utm_source=github&utm_medium=readme)
