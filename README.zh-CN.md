# 如如八字排盘 MCP

在本机通过 MCP stdio 计算四柱与真太阳时。工具运行时可离线使用，首次从 npm 安装需要取得软件包及其依赖。

<!-- identity:start -->
GitHub: `xiao0556/ruru-bazi-mcp` · npm: `ruru-bazi-mcp` · MCP Registry: `io.github.xiao0556/ruru-bazi-mcp`

### Claude Desktop / Cursor / Cline

将以下配置加到客户端的 MCP 设置中。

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

## 计算口径

- **海外出生节气按绝对 UTC 比较。** 年柱和月柱按出生瞬间定节气，日柱和时柱采用所选的民用或真太阳钟面。把修正后的钟面直接传给 `lunar-javascript` 取全部四柱，可能错判交节。
- **Jean Meeus 均时差。** 分开列出经度改正和均时差，标明日期变更线的跨日量，并在距最近的节和节气 60 分钟以内给出提醒。
- **未知出生时辰全天扫描。** 省略 `time` 后检查一天 24 个小时的 00 和 59 分，以及重叠分钟的两个分支。时柱和起运留空，年、月、日候选单独列出。
- **历史夏令时显式消歧。** 回拨重叠返回两个 UTC 候选，可传 `dstChoice: "earlier"` 或 `"later"` 消歧。跳空时刻直接报错。标准偏移依据 Node 的 ICU 历史时区资料，资料无法识别时相关分解字段为 null，真太阳时仍按已解析的 UTC 瞬间计算。

## 工具

| 工具 | 入参与结果 |
| --- | --- |
| `calculate_bazi_chart` | 日期 `date`、可选 `time`（HH:mm 或 HH:mm:ss）、`calendar`（默认 `solar`，农历用 `lunar`，闰月加 `isLeapMonth`）、`gender`、经纬度 `longitude` / `latitude`、IANA `timezone`、`trueSolarTime`（默认开启）、`lateRatHourMode`（默认 `late-zi-next-day`，可选 `midnight`）和可选 `dstChoice`。返回四柱明细、五行分布、确定性关系及 UTC 半开大运区间。 |
| `calculate_true_solar_time` | `date`、`time`、`timezone`、`longitude` 及可选 `latitude`、`dstChoice`。返回民用时、真太阳时、时间分解和交节提示。 |
| `analyze_bazi_relations` | 按年、月、日、时输入四个干支 `pillars`，可追加 `decadeLuck`、`annualLuck`。返回确定性关系和同支伏吟。 |
| `get_ruru_bazi_resources` | 可传 `topic` 为 `overview`、`true_solar_time`、`compatibility` 或 `day_master`，返回规范资料链接。 |

接受 1584–9900 年的输入，确保相邻节气及十年大运区间落在引擎的公历计算范围内。

使用 Node.js 22 或更新版本。用 `npm ci`、`npm run check` 和 `npm test` 自验。npm 缓存齐备时可用 `npm ci --offline` 安装依赖，并用 `npm run build:mcpb` 离线生成桌面扩展。在 Claude Desktop 扩展设置中添加 `dist/` 下的产物。

## 资料

- [如如八字计算器](https://imruru.com/en/?utm_source=github&utm_medium=readme)
- [互动排盘](https://imruru.com/en/bazi-chart?utm_source=github&utm_medium=readme)
- [八字历法和真太阳时方法](https://imruru.com/en/methodology?utm_source=github&utm_medium=readme)
- [真太阳时入门](https://imruru.com/en/learn/true-solar-time?utm_source=github&utm_medium=readme)
- [八字关系指南](https://imruru.com/en/learn/bazi-compatibility?utm_source=github&utm_medium=readme)
- [LLM 站点索引](https://imruru.com/llms.txt?utm_source=github&utm_medium=readme)
