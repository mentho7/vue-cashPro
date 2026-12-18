# 版本说明

本项目遵循语义化版本：`MAJOR.MINOR.PATCH`。

## v3.2.1 — 2026-12-18

- 移除板块预判矩阵中的晚报未生成或加载失败提示框。
- 移除页面顶部的「刷新今日」按钮。
- 保留板块搜索与筛选、全量统计，以及返回看板时自动补取缺失报告。

## v3.2.0 — 2026-12-18

- 89 个板块的预判矩阵支持名称搜索、方向与命中状态组合筛选，顶部统计仍按全量板块计算。
- 增加「刷新今日」。同日返回看板时自动补取缺失报告，并修复跨日旧响应覆盖新索引的问题。
- 历史事件可独立显示。暂无完整历史记录时，仍可查看有效事件和失败日期。
- 优化报告弹窗、键盘操作、评分与统计口径、数据校验及报告归档规则。
- 重写 README，介绍看板用途、区块构成与官方网站。
- 65 项自动化测试、数据校验和生产构建通过。用 Chrome 验证了缺报补取、手动刷新和历史事件展示。

## v3.1.0 — 2026-12-17

### 新增

- **全板块预判矩阵（`SectorForecastTable.vue`）**：在「板块研究评级」与「市场复盘与命中验证」之间新增独立区块，覆盖板块清单全部 89 个板块，列依次为板块名称、昨日涨跌幅、今日预判、预判依据、尾盘结果、命中判定。
- **板块名称列冻结**：名称列（含表头同名单元格）`position: sticky; left: 0` 并配不透明底色，横向滚动时始终贴边可见。
- **统计条**：覆盖板块 / 已出预判 / 已结算 / 命中数与命中率，命中率分母只算已结算板块。
- **数据层 `sectorMatrix()` / `sectorMatrixStats()`**：按板块名合并 `morning.sectorForecast` 与 `evening.sectorResults`，行顺序固定为清单顺序，缺字段留空由组件渲染 `—`。
- **命中判定可推算**：数据侧未给 `hit` 时按「看涨→涨、看跌→跌、震荡→|涨跌幅|≤1%」推出，并在该格标注「推算」，不把推算值伪装成数据侧结论。
- **板块清单数据源**：`src/data/sectors.json`，由 `板块清单.txt` 生成，含板块名与行业代码。
- **标题日期取服务器时间**：新增 `loadServerDate()`，用 `HEAD /data/manifest.json` 读响应头 `Date`，按 `Asia/Shanghai` 转成 `YYYY-MM-DD`；`latest.date` 与各区块标题都用它，不再依赖客户端时钟，也不再回退到文件内 `date` 字段。客户端时钟或时区不准时标题仍与当日数据文件对齐。

### 数据契约

`morning` 新增可选 `sectorForecast[]`，`evening` 新增可选 `sectorResults[]`，详见 `DATA_SPEC.md`。两者均缺省时矩阵照常渲染 89 行，各格显示 `—`，旧数据无需回填。

### 验证

- `npm run build` 通过（Vite 8.2.0，CSS 39.93 kB / 首屏 JS 135.48 kB）。
- 无头 Chrome + CDP 实测（1440px / 390px 两档）：区块在页面中位于 `ranking` 与 `review` 之间，渲染 89 行且首末行为「电机」「综合」；名称列 `position: sticky`，横向滚动 260px 后仍贴边（`pinned: true`）；移动端 `scrollWidth 798 > clientWidth 340`，横向滚动可用；无 console 报错。

## v3.0.0 — 2026-12-14

### 变更

- **导出只保留 Markdown 下载**：移除「导出分享图」按钮与 Canvas 海报渲染（`renderPoster` / `downloadPoster`），移除配套的 PDF 全文导出与相关工具模块。导出条现在只有一个主按钮，交互路径更短。
- **Markdown 下载补齐 fullReport 全文**：此前 `buildMarkdown()` 只输出结构化摘要（摘要 / 情绪 / 方向 / 评级表 / 复盘 / 命中统计），**完全没有带上 `fullReport`**，而 `fullReport` 才是数据里唯一完整的盘前计划（模块 1~9、全部表格都在其中）。新增 `buildFullMarkdown()`：先输出摘要，再原样附上 `fullReport` 原文，中间用注释标明边界。以 2026-12-14 数据实测，产物 45935 字，其中 `fullReport` 45332 字全量在内，307 行表格无缺失。
- **`ExportBar.vue`**：单一按钮，下载过程只用按钮内的转圈 loading 表达（`aria-busy` + 至少 320ms 的可见时长），**不展示任何成功 / 失败 / 进度文案**，导出完成后界面保持原样。

### 设计取舍

- 分享图与 PDF 都是「一次要装下整份报告」的形态，而 `fullReport` 体量已达 4.5 万字 / 13 张表 / 300 行数据，任何单图方案都会截断内容，与「必须给完整数据」的要求直接冲突。Markdown 无长度上限、可搜索、可二次编辑，是唯一能无损承载全文的导出形态。

### 验证

- `npm run build` 通过（Vite 8.2.0，CSS 35.71 kB / 首屏 JS 125.40 kB，较 v2.9.0 的 130.75 kB 下降 5.35 kB）。
- 无头 Chrome + CDP 实测：页面上仅剩 1 个导出按钮；下载产物 `text/markdown;charset=utf-8`，96121 字节 / 45935 字，`text.includes(fullReport)` 为 `true`，模块 1 与模块 9 均在文内。
- 无 console 报错、无未捕获异常。

## v2.9.0 — 2026-12-14

### 新增

- **复盘量化评分**：`evening` JSON 新增两个可选字段 `score`（0–100 总分）与 `scoreDetail`（`direction` / `timing` / `breadth` 三项分项）。缺失时前端按命中结果折算（准确命中 100 / 小幅偏差 60 / 明显偏差 20），并在 UI 上明确标注，避免把折算值误当成数据侧真实评分。
- **评分卡（`ScoreCard.vue`）**：SVG 环形进度（`stroke-dasharray` 按分数比例）+ 等级徽章 + 近期均值与走向箭头；数据侧提供 `scoreDetail` 时额外渲染三列分项条。
- **评分等级**：≥85 优秀（绿）/ ≥70 良好（蓝）/ ≥50 及格（金）/ <50 待改进（红）。
- **`scoreSummary()`**：均值、最高、最低、最近值与走向。走向判定用「最近 3 期均值 vs 之前 3 期均值，差值 ≥5 分才算走强/走弱」，避免小波动被当成趋势。
- **`scoreTrend()` 支持显式评分**：优先用 `evening.score`，缺失才按命中折算，每点带 `explicit` 标记。

### 数据契约

`evening` 新增两个**可选**字段：

```json
{
  "score": 88,
  "scoreDetail": { "direction": 92, "timing": 80, "breadth": 88 }
}
```

不提供时行为与 v2.8.0 一致，旧数据无需回填。`DATA_SPEC.md` 已同步。

### 验证

- `npm run build` 通过（Vite 8.2.0，CSS 35.71 kB / 首屏 JS 130.75 kB）。
- **纯函数单测**（dev 环境直接 import，未碰数据文件）：显式 `score:88` + 三项分项 → `explicit=true, level=优秀, parts=[92,80,88]`；无 score 的「小幅偏差」→ `60 分 / 及格`；简写「对」→ `100 分`（归一化生效）；无任何信息 → `null`（渲染空态）；等级边界 100/85/84/70/69/50/49/0 全部正确。
- **`scoreTrend` 混用**显式与折算值：`[100, 95, 20, 75, 100]`，滚动均值 `100 → 97.5 → 71.7 → 63.3 → 65`；`scoreSummary` 返回 `avg=78, max=100, min=20, latest=100, trend=down`。
- **视觉验证**用隔离数据目录（`VITE_DATA_BASE` 指向 `D:/tmp/cashpro-testdata` + 独立静态服务），验证完即删除，真实 `public/data` 全程未被触碰：评分卡显示 88 分、优秀徽章、近期均值 72.1 + 「↓ 走弱」、三项分项条 92%/80%/88%，1440px 无横向溢出。

> 注：v2.7.0 验证时曾把测试数据写进 `public/data` 并覆盖真实文件，本次改用独立目录，真实数据未受影响。

## v2.8.0 — 2026-12-14

### 新增

- **Markdown 导出**（`buildMarkdown`）：把当日观点、情绪、方向、五档评级（表格）、复盘与历史命中统计拼成 Markdown 并下载。缺失字段整段跳过，不输出空标题。
- **分享图导出**（`renderPoster`）：原生 Canvas 2D 手绘 1080×1620 竖图，含极光底、品牌行、标题、情绪胶囊、摘要折行、方向标签、五档评级、四宫格统计与页脚免责声明。所有区块「画得下才画」，内容再多也不溢出。
- **`ExportBar.vue`**：挂在预测卡下方，两个导出按钮 + 成功/失败提示（3.6 秒自动消失），导出中禁用按钮。

### 修复

- **命中结果「对」被当成未分类**：线上真实数据的 `hitResult` 值是「对」，而契约是「准确命中 / 小幅偏差 / 明显偏差」。导致环形图把该日算进「明显偏差」（准确命中率显示 0%）、评分趋势整条跳过、导出统计显示 0 次。新增 `normalizeHitResult()` 统一映射（对/命中/正确/准确 → 准确命中；部分命中/部分/偏差 → 小幅偏差；错/错误/未命中 → 明显偏差），`hitResultLabel` / `hitResultClass` / `hitResultColor` / `hitResultDescription` / `scoreTrend` / `hitStats` / `HistoryTable.mapToCategory` 全部改为先归一化。

### 设计取舍

- **不用 html2canvas**：约 200 kB，为一个导出按钮引入不划算（v2.6.0 刚把首屏压到 106 kB）；本站布局固定，手绘反而更可控，能精确控制导出尺寸。

### 验证

- `npm run build` 通过（Vite 8.2.0，CSS 33.38 kB / 首屏 JS 126.34 kB）。
- 无头 Chrome + CDP 拦截 `URL.createObjectURL`：Markdown 产物 1109 字节（`text/markdown`），分享图 1522905 字节（`image/png`，canvas 1080×1620）。
- Markdown 实际内容已核对：命中统计修复后为「准确命中 1 次（100.0%）」。
- 海报截图确认视觉正确、无溢出；1440px 无横向溢出，390px 导出条纵向堆叠。

### 数据契约

不变。本版**不修改** morning / evening 字段，只是让前端兼容 `hitResult` 的简写值。

## v2.7.0 — 2026-12-14

### 新增

- **ECharts 按需引入**：只注册 `LineChart` / `BarChart` / `HeatmapChart` 与必要的 Grid / Tooltip / Legend / VisualMap / MarkLine 组件，用 Canvas 渲染。
- **散户情绪趋势线**（`SentimentTrendChart.vue`）：`sentiment` 映射到 -1 … +1，纵轴直接用文字标签（狂热 / 乐观 / 中性 / 谨慎 / 悲观），带面积渐变与 0 值基准线。
- **板块评级变动热力图**（`RankingHeatmapChart.vue`）：把每天五档 `ranking` 展开成 `[日期, 板块, 档位]`，纵轴按最高档位排序，用 `piecewise` 离散分档而非连续色阶——档位是分类数据，连续渐变会暗示不存在的中间档。
- **预测评分趋势**（`ScoreTrendChart.vue`）：`hitResult` 折算成 0–100 分（准确命中 100 / 小幅偏差 60 / 明显偏差 20），柱状图 + 3 期滚动均值折线。
- **`ChartCard.vue`**：统一四态容器（loading / ready / empty / error），用 `ResizeObserver` 跟随容器重绘，卸载时 `dispose()`。

### 优化

- **ECharts 不进首屏包**：样式常量拆到 `chartTheme.js`（纯数据，可同步引入），`echartsSetup.js`（库本体）由 `ChartCard` 动态 import。首屏 JS **116.29 kB**，ECharts 独立 chunk 610.13 kB 按需加载。
- **`verticalGradient()`**：用纯 CSS 色标对象替代 `new echarts.graphic.LinearGradient()`，避免为一个渐变引入整个库。
- **数据不足时不下载图表库**：`hasData` 为 false 时根本不触发 `import()`。

### 修复

- **`buildHistory()` 遗漏 `ranking`**：历史行没有带上 `morning.ranking`，导致热力图永远为空。已补上，旧数据无该字段时为 `null`，热力图整列跳过。

### 新增聚合函数

`src/utils/dataLoader.js`：

- `sentimentTrend(history)` — 情绪趋势点（旧 → 新）
- `rankingHeatmap(history)` — `{ dates, sectors, cells }`
- `scoreTrend(history)` — 评分点 + 3 期滚动均值

### 验证

- `npm run build` 通过（Vite 8.2.0，CSS 32.09 kB）。
- 无头 Chrome + CDP：历史仅 1 天时三个图表显示空态且 `echartsSetup` chunk 请求数为 0（懒加载生效）；注入 8 天测试数据后三个图表全部渲染出 canvas（情绪 460×260、评分 460×260、热力图 998×216），副标题正确；1440px 无横向溢出。测试数据验证完已删除。

### 数据契约

不变（`ranking` 早在 v2.1.0 就是 morning 的可选字段，本版只是把它带进历史行）。

## v2.6.0 — 2026-12-14

### 优化

- **DocModal 按需加载**：弹窗内含手写 Markdown 渲染器，原先打进首屏包，但只有用户点开报告时才需要。改为首次打开时动态 `import()`，拆成独立 chunk（3.28 kB / gzip 1.61 kB）。并发点击只触发一次请求，加载失败不缓存可重试，失败时显示底部 toast 而非静默无响应。
- **首屏数据预加载**：`main.js` 在 `createApp().mount()` 之前就启动两条加载链，让网络请求与 Vue 初始化并行。`dataLoader` 内部的 Promise 缓存保证 `App.vue` 再次调用不会重复请求（实测仍是 6 个）。
- **极光背景性能**：整层 `filter: blur(34px)` 改为 `blur(24px)` + 独立合成层（`translateZ(0)` / `will-change`），滚动时不再每帧重算整屏模糊；星点层同样提升为合成层，静态内容不随滚动重绘。

### 数据

| 指标 | 优化前 | 优化后 |
|---|---|---|
| 首屏 JS | 107.19 kB | 106.42 kB |
| DocModal chunk | 含在首屏包 | 独立 3.28 kB |
| 数据请求数 | 6 | 6（无重复） |

### 尝试后放弃的方案

- **`defineAsyncComponent`**：自带的加载态/错误态包装让首屏包反而涨到 107.83 kB，改用裸 `import()` + `shallowRef`。
- **`<link rel="preload" as="fetch" crossorigin>`**：与 `fetch()` 的凭据模式容易不匹配，匹配不上会重复下载，收益不确定且可能反效果。

### 验证

- `npm run build` 通过（Vite 8.2.0）。
- 无头 Chrome + CDP：首屏 `DocModal` chunk 请求数 0，点击预测卡后为 1，弹窗正常渲染 59562 字符报告；慢速网络下骨架屏正常，数据落定无错误态；首屏视觉无退化。

### 数据契约

不变。

## v2.5.0 — 2026-12-14

### 新增

- **`EmptyState.vue` 扩展为三种形态**，覆盖全部数据缺失场景：
  - `block` — 区块级 / 卡片内整块缺失（虚线卡片 + 图标 + 标题 + 提示 + 可选按钮）
  - `inline` — 表格单元格、字段位（一行灰色文字，默认 `—`）
  - `tag` — 方向标签、评级档位等标签位（与 `.dir-tag` 同尺寸胶囊）
- **`tone` 配色**：`muted`（数据缺失，中性灰）/ `warn`（加载失败，红色）。

### 变更

卡片内部的数据缺失占位从**七处五套写法**统一到同一个组件：

| 位置 | 原写法 | 现形态 |
|---|---|---|
| `PredictionCard` 利好/利空方向为空 | `.dir-tag-empty` + 「暂无」 | `tag` |
| `PredictionCard` 摘要为空 | 渲染空 `<p>`（整块空白） | `block` |
| `RankingCard` 档位为空 | `.rank-sector-empty` + 「—」 | `inline` |
| `DailyReview` 命中结果为空 | 纯文字「盘后数据尚未更新」 | `block` |
| `DailyReview` 综合要点为空 | 同上 | `block` |
| `HistoryTable` 命中结果 / 盘后总结为空 | 模板里 `|| '—'` | `inline` |
| `HistoryTable` 整体无历史 | 旧 `.review-body` 样式 | `block` |

### 优化

- **卡片内 `block` 空态去掉虚线外框**、缩小图标与字号，避免「卡片套卡片」的视觉噪音。
- **删除旧类**：`.dir-tag-empty`、`.rank-sector-empty` 不再使用。

### 验证

- `npm run build` 通过（Vite 8.2.0，CSS 31.00 kB / JS 107.19 kB）。
- 无头 Chrome + CDP 实测：正常数据下出现 2 个 block + 5 个 inline 占位，旧类计数全为 0；全部数据缺失时四个区块级空态文案准确；390px 无横向溢出。

### 数据契约

不变。

## v2.4.0 — 2026-12-14

### 新增

- **请求自动重试**：网络层失败、超时、5xx 自动重试一次（400ms → 800ms 指数退避）。404 与「200 但非 JSON」（静态托管 HTML 回退）不重试——文件本来就不存在，重试没有意义。
- **请求超时**：新增 15 秒超时（`AbortController`），避免弱网下请求永久挂起。
- **历史数据不完整提示**：历史链部分日期拉取失败时，在图表与表格之间渲染金色提示条「历史数据不完整」，说明受影响日期数，可展开查看具体日期，并提供「重新加载历史」按钮（只重试历史链，不重拉今日数据）。
- **`getRetryCount()` / `resetRetryCount()`**：暴露累计自动重试次数，便于诊断。

### 变更

- **`fetchJSON()` 拆成 `fetchOnce()` + 重试循环**：错误对象上挂 `status` / `retryable` / `network` 标记，由 `isRetryable()` 统一判断是否值得重试。
- **`fetchHistory()` 返回值扩展**：新增 `failedDates`（失败日期数组，新 → 旧）与 `incomplete`（布尔），`source` 保持不变。

### 设计取舍

- 历史不完整用**金色**提示而非红色：数据只是少了几天，页面其余部分完全正常，不需要报警级别。
- 受影响日期**默认收起**：只在用户想核对时展开，避免长日期列表刷屏。

### 验证

- `npm run build` 通过（Vite 8.2.0，CSS 30.30 kB / JS 106.45 kB）。
- 无头 Chrome + CDP 故障注入：每个请求首次返回 500 时全部自动重试成功（12 个请求 = 6 文件 × 2 次），无错误态；`2026-12-11-morning.json` 永久 500 时出现不完整提示并正确列出该日期，其余历史行正常；390px 视口提示条纵向堆叠、无横向溢出。

### 数据契约

不变（morning / evening / manifest 均未改动）。

## v2.3.0 — 2026-12-14

### 新增

- **manifest 索引（`/data/manifest.json`）**：数据侧额外产出一个索引文件，列出实际存在的日期及该日有哪些文件（`morning` / `evening`）。前端据此只请求索引中存在的 JSON，历史链从 **62 个探测请求降为 1 + 2N**（N = 索引内日期数，实测 3 个日期时为 6 个请求），且不再产生任何 404。
- **`scripts/gen-manifest.js`**：扫描数据目录生成 manifest，先写 `.tmp` 再 `rename` 原子替换，避免前端读到半个文件。外部定时任务在写入/删除 JSON 后调用一次即可；`npm run gen-manifest` 为别名，可传数据根目录参数（如 `/var/www/cashpro/data`）。
- **`loadManifest()`**：读取并校验 manifest 结构，日期键格式非法或该日两种文件都不存在的条目会被忽略。
- **`fetchFromManifest()`**：只请求索引里标记存在的文件，返回结构与原 30 天盲扫一致，`buildHistory()` / `buildEvents()` 无需改动。

### 变更

- **`fetchHistory()` 改为索引优先**：有索引走索引，无索引回退 30 天盲扫；日志输出 `source: 'manifest' | 'scan'` 便于排障。
- **`resetHistory()` 一并清除 manifest 缓存**：数据更新后重试能重新读取索引。

### 回退保证

manifest 是纯优化，任何异常都不影响历史区块：

| 情况 | 行为 |
|---|---|
| manifest 不存在（404） | 回退 30 天盲扫，与 v2.2.0 一致 |
| manifest 非 JSON（静态托管 HTML 回退） | 同上 |
| manifest 结构非法（缺 `dates`） | 同上 |
| 索引内某文件实际 404 | 该日按无数据处理，不报错 |

### 验证

- `npm run build` 通过（Vite 8.2.0）。
- 无头 Chrome + CDP 统计资源请求：有 manifest 时 6 个数据请求（1 + 5），无 404；manifest 404 与结构非法两种场景均正确回退到 63 个请求，历史表渲染不受影响。

### 数据契约

新增可选文件 `/data/manifest.json`（不影响 morning / evening 结构）。不提供该文件时前端行为与 v2.2.0 完全一致。

## v2.2.0 — 2026-12-14

### 新增

- **分区块加载态**：`App.vue` 的整体三态（`loading → error → data`）细化为四个区块各自的状态机（`loading` / `ready` / `empty` / `error`）。今日数据 2 个请求先到先渲染，30 天历史回溯独立成链，历史加载失败不再拖垮今日区块。
- **骨架屏（`SectionSkeleton.vue`）**：四套形态与真实区块栅格一致——交易观点（三块胶囊 + 摘要）、板块评级（五档小卡）、市场复盘（三列卡片）、历史记录（环形图 + 时间线 + 7 列表格）。占位块用 `transform` 位移做流光，不触发重排。
- **统一空态（`EmptyState.vue`）**：标题 + 提示 + 可选重试按钮，`tone=warn` 用于失败态。
- **区块边界（`SectionBoundary.vue`）**：按状态在骨架屏、空态与真实内容间切换，四个区块统一接入。
- **`loadToday()` / `loadHistory()`**：替代原 `loadData()`，两条链各自缓存 Promise、各自提供重置入口（`resetToday()` / `resetHistory()`），重试今日数据不会重拉 30 天历史。

### 修复

- **静态托管的 200 HTML 回退被当成 JSON 解析**：Vite preview 与 nginx `try_files` 在 JSON 不存在时返回 `index.html`（状态码 200），原代码直接 `resp.json()` 抛出 `Unexpected token '<', "<!DOCTYPE "...` 并把原始报错显示给用户。现改为先读文本再 `JSON.parse`，解析失败按「文件不存在」处理，缺失文件恢复为正常空态。
- **用户可见的英文报错**：`Failed to fetch`、`HTTP 500` 统一转为「网络请求失败，请检查网络连接」「服务端暂时不可用」「请求失败（HTTP 404）」。
- **历史加载被单日失败拖垮**：30 天扫描里单日请求失败只记为该日无数据，只有全部失败才判定历史加载失败。
- **`HistoryTable` prop 校验警告**：`data` 由 `required: true` 改为允许 `null`，适配历史链先于今日链到达。
- **首屏副标题与状态不符**：空态下不再显示「正在加载」，改为「今日盘前数据尚未就绪，可先查看下方历史记录」。

### 优化

- **动画降级**：新增 `prefers-reduced-motion: reduce` 分支，关闭骨架屏流光、卡片悬停位移与弹窗过渡。
- **骨架屏响应式**：860px 以下骨架屏同步改单列，历史表骨架与真实表格共用固定列宽 + 横向滚动策略。

### 验证

- `npm run build` 通过（Vite 8.2.0）。
- 无头 Chrome + CDP 故障注入：慢速网络下今日三区块先渲染、历史仍为骨架屏；404 空态四区块文案准确；500 错误态显示「服务端暂时不可用」；重试从 4 空态恢复为 5 区块就绪；390px 视口无横向溢出。

### 数据契约

不变（morning 7 字段 / evening 结构均未改动），无需重新下发数据。

## v2.1.1 — 2026-12-14

### 修复

- **移动端历史表格行高畸形**：窄屏下 7 列被压到 80–110px，长板块名逐字换行把行撑到数百像素，同一行内日期、情绪等短字段被垂直拉伸。改为固定列宽 + 固定行高（`--table-row-h: 96px`），横向滚动交给 `.table-shell`，行内元素垂直居中，不再随内容高度抖动。

### 优化

- **历史表格窄屏可读性**：观点摘要、盘后摘要限制 3 行（`-webkit-line-clamp`），板块标签改为单行省略并通过 `title` 提供完整名称——保留信息的同时不撑高行。
- **断点职责收敛**：删除 640px 断点里重复定义的 `--table-cols`，列宽只在 860px 断点声明一处，避免窄屏列宽被后者覆盖回退。

### 验证

- `npm run build` 通过。
- 390px 视口实测：行高恒定 96px，`rowScrollHeight === rowClientHeight`（无裁切），左/中/右三处滚动位置标签均完整显示。

## v2.1.0 — 2026-12-14

### 新增

- **板块研究评级表（`RankingCard.vue`）**：新增独立 section（锚点 `#ranking`），按 夯（S）> 顶级（A）> 人上人（B）> npc（C）> 拉完了（D）五档展示板块。每档一张独立小卡，左侧色条 + 纯文字档位，右侧板块胶囊标签，无表头。档位只显示中文名，不显示 S/A 字母徽章。
- **`ranking` 数据字段**：morning JSON 新增可选字段 `ranking: { s, a, b, c, d }`，每档为板块名称数组。旧数据无此字段时评级表照常展示，各档显示占位符 `—`，不会隐藏整个表格。
- **导航入口**：`NavBar` 增加「板块评级」锚点。
- **`dataLoader.rankingRows()`**：把 `ranking` 展开为固定五档的渲染数据，剔除空串与非字符串项。

### 变更

- **「次日交易观点预测」改为「当日交易观点预测」**：预测卡片标签文案随数据口径调整。
- **评级表档位配色**：夯 红 `#F2545B`、顶级 金 `#C7A86A`、人上人 紫 `#A78BFA`、npc 灰蓝 `#8A9BB8`、拉完了 深灰 `#707C90`，与深蓝金融主题统一。
- **评级表版式**：采用「独立小卡」方案，档与档之间留空形成层次，替代原先五档共用网格行。

### 修复

- **历史表格行点击无反应**：历史行现在随行带入 `fullReport`，点击行可打开当日完整盘前计划。
- **事件时间线恒为空**：兼容 evening 的 `events` 字段（v5 结构 `{ date, title, tag }`），事件沿用自身日期而非文件日期；当日无事件时回退到最近一份带事件的 evening。
- **历史日期扫描基准**：以当日零点为基准回溯 30 天，避免跨日时区偏差。

### 优化

- **移动端自适应**：评级表在窄屏下档位列收窄、板块列 `minmax(0, 1fr)`，板块标签与表格文字自动换行；历史表格列宽抽成 `.table-shell` 的 `--table-cols` 变量，表头与数据行共用一份，消除两处漂移。
- **表格标签换行**：`.table-tag-inline`、`.timeline-tag` 由 `nowrap` 改为可换行，避免长文本溢出到相邻列。

### 文档

- `README.md` 重写：补充功能模块表、`ranking` 子结构、响应式说明与版本记录入口。
- `DATA_SPEC.md`：新增 `ranking` 字段定义与子结构表格。
- `DEPLOY.md`：按 2026-12-11 重装后的服务器实况重建（Ubuntu 26.04 / nginx 1.28.3 / 证书续约通道）。
- 新增 `docs/issues/`：需求与缺陷说明存档。

### 数据契约

morning JSON 由 6 字段扩展为 7 字段（`ranking` 可选）：

```json
{
  "date": "YYYY-MM-DD",
  "summary": "80-200字总结",
  "sentiment": "恐慌|悲观|中性|乐观|狂热",
  "bullishDirections": ["板块A", "板块B"],
  "bearishDirections": ["板块X"],
  "ranking": { "s": ["板块A"], "a": [], "b": [], "c": [], "d": ["板块X"] },
  "fullReport": "完整研报 Markdown 原文"
}
```

## v2.0.0

初版重构：Vue 3 + Vite 静态看板，含首屏、交易观点、复盘、历史表格、Markdown 文档弹窗；数据契约 v3/v4；`DATA_SPEC.md`、`DEPLOY.md`、`deploy/` 脚本入库。
