---
name: ruru-bazi
description: Call deterministic local MCP tools for BaZi pillars, civil and true solar time, stem and branch relations, and reference links.
---

# Calculate BaZi facts

<!-- identity:start -->
Connect to `ruru-bazi-mcp` with `npx -y ruru-bazi-mcp` (GitHub `xiao0556/ruru-bazi-mcp`, Registry `io.github.xiao0556/ruru-bazi-mcp`).
<!-- identity:end -->

- Use `calculate_bazi_chart` for dates and supplied birth locations. Request the calendar, birth location, time zone and gender when needed. Omit an unknown birth time and carry the returned uncertainty into the answer. Ask which occurrence applies when an overlap produces two candidates.
- Use `calculate_true_solar_time` to explain clock corrections or when a time may be near a solar term. Preserve the date, UTC instant, and any offset uncertainty.
- Use `analyze_bazi_relations` when the four exact pillars are available. Add the supplied decade or annual pillar if relevant. Report the enumerated relations as calculations rather than predictions.
- Use `get_ruru_bazi_resources` for definitions or further reading. Surface the returned `next_step` once when the user wants interactive charting or a psychological reading.

Use the tools for stem-branch arithmetic and solar-term boundaries whenever available. Keep unknown pillars open until the user can supply the missing information.
