# CashPro 前端 JSON 接口文档

> 本文档**只按前端代码的实际读取行为**编写，不是设计提案。
> 依据：`src/utils/dataLoader.js`、`src/App.vue`、`src/components/*.vue`、`src/utils/exporter.js`、`scripts/gen-manifest.js`、`public/data/` 下的真实样例。
> 前端会忽略当前加载器未接入的字段，解析端可以自由增加分析字段，不影响渲染。

---

## v5.4 晨报日历

历史页优先读取当日晨报 keyEvents，缺失时取最近一份带日历的历史晨报（含单边晨报）。已冻结的旧报可通过 /data/morning/calendar.json 补充相同的 date 和 keyEvents。晚报 events 独立展示。日期按北京时间，天数按晨报日期与事件日期之差填写，跨日展示扣除已经过去的自然日。日期非法、天数不符、过期或整项未核实显示待更新。

```json
{
  "date": "2026-12-18",
  "keyEvents": {
    "delivery": {
      "date": "2027-01-15",
      "daysLeft": 28,
      "source": "https://www.yyqyx.com/futures-delivery"
    },
    "nonfarm": {
      "date": "2027-01-08",
      "daysLeft": 21,
      "source": "https://www.bls.gov/schedule/news_release/empsit.htm"
    },
    "fomc": {
      "date": "2027-01-28",
      "daysLeft": 41,
      "source": "https://www.federalreserve.gov/newsevents/pressreleases/monetary20261112a.htm"
    }
  }
}
```

完整规则见 [晨报提示词](docs/prompts/CashPro-morning-v5.4.md) 和 [晚报提示词](docs/prompts/CashPro-evening-v5.4.md)。仓库版本通过环境变量 CASHPRO_SSH 指定发布目标。

## v5.3 当日主线与评级

晨报 meta.version 为 cashpro-morning-v5.3。bullishDirections 和 bearishDirections 分别给出 0–5 个互斥的大方向，按影响降序。交易观点和导出最多显示每侧 5 项，历史表摘要取每侧前 3 项。板块级预测由 sectorForecast 提供，晚盘按逐板块方向结算。ranking 按当日证据排序，允许重大新增消息直接支持 S/A。

旧版行业列表按同一主题内看涨数减看跌数、再除以主题成员数归纳强弱，净值相同的方向按净数量排序。平衡主题和综合行业略去。历史统计保留原始行业名单作为旧数据回退依据。

## v5.2 新增字段

旧 JSON 继续使用原路径和原有字段。新增字段缺失时隐藏相应卡片或详情，历史趋势沿用旧值。早晚报齐备的日期才进入历史。新增字段的完整生成与校验规则见 v5.2 早盘及晚盘提示词。

| 文件 | 字段 | 内容与页面 |
| --- | --- | --- |
| 晨报 | meta | 协议、生成时间、数据截止、上一交易日、板块数、覆盖率、来源与快照 |
| 晨报 | sentimentDetail | 原始情绪、有效性、数值证据与覆盖；available 为 false 时跳过趋势样本 |
| 晨报 | rankingDetails | 逐板块名次、四维证据、连续性、风险与验证条件 |
| 晚报 | meta / morningReference | 晚报元数据与基于原始字节 SHA-256 的晨报引用 |
| 晚报 | marketOverview / marketReview | 指数与市场广度、实际走势文字 |
| 晚报 | predictionReview / hitStatistics | 方向对照及多空组命中统计 |
| 晚报 | sectorResults[].review / reasonType | 有证据的逐板块复盘与原因分类 |
| 晚报 | fullReview | Markdown 全文，可在当日复盘或历史列表打开 |

所有百分比字段都使用数值，1.23 表示 1.23%。volumeRatio 是倍数。方向统计仅纳入看涨和看跌，矩阵另可结算震荡。历史板块命中率由已加载且可结算的逐板块记录计算。

---

## 1. 文件清单与请求规则

前端一共只读 3 类文件，全部是静态文件，无接口、无鉴权。

| 文件 | 路径 | 作用 | 缺失时 |
|---|---|---|---|
| 索引 | `/data/manifest.json` | 声明哪些日期有 morning / evening | 回退「30 天盲扫」，逐个探测，行为不变，只是请求数变多 |
| 早盘 | `/data/morning/YYYY-MM-DD-morning.json` | 盘前预测 + 板块预判 + 评级 + 全文报告 | 该日 morning 区块空态 |
| 晚盘 | `/data/evening/YYYY-MM-DD-evening.json` | 复盘 + 命中 + 评分 + 板块尾盘结果 + 事件 | 该日 evening 区块空态 |

- 路径前缀可被 `VITE_DATA_BASE` 覆盖（`DATA_BASE = import.meta.env.VITE_DATA_BASE || ''`）。
- **日期来源**：前端对 `manifest.json` 发 `HEAD` 请求，取响应头 `Date`，按 `Asia/Shanghai` 转成 `YYYY-MM-DD` 作为「今天」，再用它拼今日文件名与页面标题。客户端时钟不参与。
- **真实 404 与站点 HTML 回退 = 文件不存在**：静态托管常把 404 回退成 `index.html`（200 + HTML），前端识别为 `htmlFallback`，与 HTTP 404 一样按「文件不存在」处理。**截断/损坏的 JSON 不再当 404**：它被记为 `invalidJson`，重试一次后仍失败则作为该文件的错误上报（带日期与原因），其他日期照常显示。
- **请求时限**：HEAD 取日期与 GET 读文件（含读取响应正文）都受超时约束，默认 15s（HEAD 为 5s），超时与其他可重试错误（网络、5xx、截断 JSON）共重试一次；真实 404 / HTML 回退不重试。所有数据请求使用 `cache: 'no-store'`，重试或手动重试都会向服务器确认最新内容。
- 今日两侧分别判定：404/HTML 回退为「尚未生成」，5xx/网络/坏 JSON 为「加载失败」。只有**一侧**可用时，仅对应区块就绪：早报决定交易观点、评级、矩阵的盘前部分；晚报决定复盘与矩阵的尾盘结果。缺失的一侧不显示默认情绪、推测方向或 0 分，其正文入口禁用。两份都不可用且都是缺失 → 今日区进入「尚未生成」空态；任一侧是加载失败 → 错误态。
- **历史失败明细**：`loadHistory` 返回 `failedDates` 与 `failures[{date, file, kind, reason}]`。索引标记存在但文件 404/HTML 回退记为 `missing`（原因：索引标记存在但文件缺失）；坏 JSON/5xx/超时记为 `error`。盲扫时 404/HTML 回退是休市日常态，不算失败；盲扫遇到坏 JSON/5xx 才记为失败。`singleSidedDates` 列出仅有单边且无失败的历史日期。失败日期列表在历史区块内展开可见；全部失败抛「历史数据加载失败」；确实无报则空态无告警。
- **索引**：`dates` 为空对象是合法索引（表示暂无任何报告），此时不发任何日期文件请求；只有索引缺失/HTML 回退/结构非法（如所有条目都不合法）才回退 30 天盲扫。盲扫同时在途的文件请求不超过 6 个（每天 2 个文件，按天并发 3），结果仍按新→旧排序。
- **今日链与历史链互不阻塞**：历史链先发索引与日期请求，不被今日晚报阻塞；今日晚报到达后事件按「今日优先、否则回退历史上最新一份有有效事件的晚报」重算。
- **时间线事件**：先逐项校验再选来源。非对象/空对象/无有效标题或正文、字段类型不对的项被丢弃并在 `eventMeta.dropped` 记录数量；今日 `events` 清洗后为空再看旧键 `marketEvents`，仍为空才回退历史晚报。对象 `tag` 非字符串按缺省 `市场事件`。前端只展示按事件日期升序的前 5 条；事件未自带 `date` 时沿用来源晚报日期并标注「日期未注明」；仅当 5 条都带日期且不早于今天时才命名为「未来市场事件」，否则为「近期市场事件」。

### 今日链与历史链

- **今日链**：`HEAD manifest` 取日期 → 并行拉今日 morning + evening（2 个请求）→ 合并成 `latest`（含 `hasMorning` / `hasEvening` 标志）。同一轮只发一次 HEAD；页面恢复可见或从首页返回时重新校准，跨日则换代清空并丢弃旧响应，同日只校准不重拉；手动清缓存不丢已确认的服务器日期。
- **历史链**：独立加载，不阻塞首屏。有 manifest 时只请求索引里标记存在的文件（1 + 2N 个请求）；无 manifest 时盲扫过去 30 天。
- **历史行只在 morning 与 evening 同时存在时才出现**（`buildHistory` 里 `filter(d => d.morning && d.evening)`）。只上传 morning 的日期不会进历史表，也不会进图表。

---

## 2. `manifest.json`

```json
{
  "version": 1,
  "generatedAt": "2026-12-14T15:14:23+08:00",
  "dates": {
    "2026-12-14": { "morning": true, "evening": false },
    "2026-12-10": { "morning": true, "evening": true }
  }
}
```

| 字段 | 类型 | 必填 | 约束 |
|---|---|---|---|
| `version` | number | ⬜ | 缺省按 1 |
| `generatedAt` | string | ⬜ | 仅展示用，前端不做解析 |
| `dates` | object | ✅ | 键必须是 `YYYY-MM-DD`；值必须是 `{ morning, evening }` |
| `dates[*].morning` | boolean | ✅ | 必须严格是 `true` 才请求；缺失或 `"true"` 视为 `false` |
| `dates[*].evening` | boolean | ✅ | 同上 |

- 键不是 `YYYY-MM-DD` 的条目被丢弃；`morning` 与 `evening` 都为假的条目也被丢弃。
- `dates` 是空对象 → **有效空索引**，不请求任何日期文件；`dates` 不是对象，或原本有条目但全部被丢弃 → 视为「无效索引」，回退盲扫。
- 仓库自带生成器：`node scripts/gen-manifest.js [数据根目录]`，扫目录写 `manifest.json`（临时文件 + 原子替换）。**每次增删数据文件后都要重跑**，否则历史链会按旧索引请求。

---

## 3. 早盘 `YYYY-MM-DD-morning.json`

### 3.1 顶层字段

| 字段 | 类型 | 必填 | 约束与前端行为 |
|---|---|---|---|
| `date` | string | ⬜ | `YYYY-MM-DD`。**前端不用它做标题**（标题用服务器日期），仅在服务器日期取不到时兜底 |
| `summary` | string | ✅ | 观点摘要。出现在「交易观点」卡与「市场走势回顾」卡；历史表里截前 40 字 + `...` |
| `sentiment` | string | ✅ | 枚举，见 §6.1。缺失按 `"中性"` |
| `bullishDirections` | string[] | ✅ | 利好方向标签；缺失或非数组按 `[]`。历史表只取前 3 个 |
| `bearishDirections` | string[] | ✅ | 利空方向标签，同上 |
| `ranking` | object | ⬜ | 五档评级，见 §3.2。缺失/非对象 → 五档全空，评级卡照常渲染 |
| `sectorForecast` | array | ⬜ | 全板块预判，见 §3.3。非数组按 `[]` → 矩阵 89 行全为 `—` |
| `fullReport` | string | ✅ | 完整盘前计划 Markdown。点击卡片/历史行打开弹窗、下载 Markdown 都只认这一份 |

### 3.2 `ranking`（五档评级）

```json
"ranking": { "s": ["旅游及酒店"], "a": [], "b": ["半导体"], "c": [], "d": [] }
```

| 键 | 展示档位 | 类型 | 说明 |
|---|---|---|---|
| `s` | 夯（S） | string[] | 板块名数组 |
| `a` | 顶级（A） | string[] | 同上 |
| `b` | 人上人（B） | string[] | 同上 |
| `c` | npc（C） | string[] | 同上 |
| `d` | 拉完了（D） | string[] | 同上 |

- 五个键**固定小写**，前端按 `s > a > b > c > d` 顺序渲染。
- 空档填 `[]`，不要填 `["无"]`、`null` 或省略键（省略等价于空，但填 `["无"]` 会渲染出「无」这个板块）。
- 数组元素会做 `trim()`，空串与非字符串被丢弃。
- 同一板块可出现在多档，前端不去重也不校验，热力图按「出现过的最高档位」排纵轴。
- 每日 `ranking` 还决定历史「板块评级变动」热力图：没有 `ranking` 的日期整列跳过。

### 3.3 `sectorForecast[]`（全板块预判，逐板块一条）

矩阵固定展示 `src/data/sectors.json` 里的 **89 个板块**，顺序即清单顺序。数据侧按**板块名精确匹配**。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `sector` | string | ✅ | 板块名，必须与 `src/data/sectors.json` 的 `name` 完全一致（也接受 `name` 作为别名键） |
| `prevChange` | number \| string | ⬜ | 昨日涨跌幅，单位 %（`1.23` = +1.23%）。也接受 `"1.23%"`、`"-0.5"`；别名键 `change` |
| `forecast` | string | ⬜ | 今日预判，见 §6.2。别名键 `direction` |
| `reason` | string | ⬜ | 预判依据一句话，前端原样展示，超长由 CSS 截断 |
| `hit` | boolean \| string | ⬜ | 盘前一般不给；若给了会作为命中结论优先使用 |

```json
"sectorForecast": [
  { "sector": "半导体", "prevChange": -3.35, "forecast": "看跌", "reason": "连续两日缩量跌破关键均线" },
  { "sector": "旅游及酒店", "prevChange": 1.44, "forecast": "看涨", "reason": "资金自成长切向消费，五日涨幅领先" }
]
```

- 只写有观点的板块即可，未出现的板块整行渲染 `—`（预判、依据、昨日涨跌、尾盘、命中全部占位）。
- 板块名写错（多空格、简称）不会报错，只会静默变成 `—`。这是最容易出的问题，建议解析端直接以 `sectors.json` 的 `name` 取值。

### 3.4 前端对 morning 的派生量（无需数据侧提供）

- `sectorMatrixStats`：覆盖板块数 = 89；已出预判 = `forecast` 非空且不为「弃权」的条数；已结算 = 有命中结论的条数；命中率 = 命中/已结算，保留 1 位小数。
- 摘要、方向、评级的排版与截断全部前端完成。

---

## 4. 晚盘 `YYYY-MM-DD-evening.json`

### 4.1 顶层字段

| 字段 | 类型 | 必填 | 约束与前端行为 |
|---|---|---|---|
| `date` | string | ⬜ | `YYYY-MM-DD`。前端用它作为事件的兜底日期 |
| `hitResult` | string | ✅ | 命中结论，见 §6.3。**会先归一化**，`"对"`/`"命中"` 等简写也认 |
| `score` | number | ⬜ | 0–100。**必须是 JSON 数字且落在 0–100 内**；`"88"`、负数、`105` 等越界值按缺值处理（回退到按命中折算，若也无命中则无评分） |
| `scoreDetail` | object | ⬜ | 见 §4.3。必须是非数组对象；各分项为 0–100 的有限数，越界或非数字的单项按缺值显示 `—` |
| `afterHoursSummary` | string | ✅ | 盘后总结。出现在「综合要点提炼」与历史表（截 40 字） |
| `sectorResults` | array | ⬜ | 全板块尾盘结果，见 §4.2 |
| `events` | array | ⬜ | 市场事件，见 §4.4。**优先读这个键** |
| `marketEvents` | array | ⬜ | 旧键名。`events` 清洗后仍有有效项时被忽略；`events` 缺失、为空或全部无效时回退读它 |

> `score` / `scoreDetail` 缺失、越界或非数字时，前端按 `hitResult` 折算（准确命中 100 / 小幅偏差 60 / 明显偏差 20），并在 UI 上标注「按命中结果折算的参考评分」。

### 4.2 `sectorResults[]`（全板块尾盘结果）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `sector` | string | ✅ | 板块名，与 `sectorForecast` 同名匹配（也接受 `name`） |
| `closeChange` | number \| string | ⬜ | 尾盘涨跌幅，单位 %，规则同 `prevChange`；别名键 `change` |
| `hit` | boolean \| string | ⬜ | 命中结论。**缺失时前端按「预判方向 vs 尾盘涨跌」推算**，并在该格标注「推算」 |

```json
"sectorResults": [
  { "sector": "半导体", "closeChange": -2.51, "hit": true },
  { "sector": "旅游及酒店", "closeChange": 3.01 }
]
```

推算规则（`resolveHit`）：看涨 → `closeChange > 0`；看跌 → `< 0`；震荡 → `|closeChange| ≤ 1`；弃权、未知方向或 `closeChange` 缺失 → 不判定（显示 `—`）。弃权带显式 `hit` 时尊重数据侧结论（记为已结算）。
显式 `hit` 优先级最高，接受 `true/false` 与 `"命中"/"未命中"/"是"/"否"/"对"/"错"/"true"/"false"/"yes"/"no"`（大小写不敏感）。

### 4.3 `scoreDetail`

| 键 | 含义 | 类型 |
|---|---|---|
| `direction` | 方向是否正确 | number（0–100） |
| `timing` | 节奏是否吻合 | number（0–100） |
| `breadth` | 命中板块占比 | number（0–100） |

- 三个键名固定，展示顺序固定为 方向 → 节奏 → 广度。
- 每个值都必须是数字；某项非法时该项显示 `—`。三项全非法时不渲染分项条。
- 只给部分分项也可以。

### 4.4 `events[]`（市场事件时间线）

前端支持三种元素形态，按顺序判断，命中即返回：

**① v5 结构（推荐，现网样例即此形态）**

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `date` | string | ⬜ | 事件自身日期 `YYYY-MM-DD`（通常是未来日期）。**必须给**；缺失时沿用来源晚报文件日期，前端标注「日期未注明（来源 日期）」而不冒充未来事件 |
| `title` | string | ✅ | 事件一句话描述（非字符串或空串的项视为无效并被丢弃） |
| `tag` | string | ⬜ | 影响标签，缺省或非字符串时用 `"市场事件"`。**含「利好」显示绿、含「利空」显示红**，其余为蓝色 |

**② v4 结构**

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `direction` | string | ✅ | `"利好"` / `"利空"` |
| `sector` | string | ✅ | 受影响板块 |
| `event` | string | ✅ | 事件描述 |

前端拼成 `tag = "利好 · 半导体"`、`title = event`。

**③ 纯字符串**：用正则从文本里抠 `利好/利空`、板块名、冒号后正文。

- 时间线只展示前 5 条，**按事件日期升序排序**（同一日期保持原顺序）；无效项先被丢弃并计入 `eventMeta.dropped`，不参与展示。
- 取数来源：先清洗今日 evening 的 `events`（为空/全无效再看 `marketEvents`），有有效事件就用今日；没有则回退到近 30 天里**最新一份有有效事件的 evening**。所以盘前时段（今日 evening 还没生成）时间线显示的是上一个交易日的事件。
- 标题：5 条都带日期且不早于今天时显示「未来市场事件」；否则显示「近期市场事件」，不把昨日或已过期事件称作未来。

---

## 5. 前端合并后的 `latest` 对象（组件真正绑定的是它）

`buildLatest(morning, evening, serverDate)` 的产物，各区块都从这里取字段：

| `latest` 字段 | 来源 | 消费组件 |
|---|---|---|
| `date` | **服务器日期**（不是文件里的 `date`） | 所有区块标题 |
| `summary` | morning.summary | PredictionCard、DailyReview、导出 |
| `sentiment` | morning.sentiment（早报已到达但没给情绪时沿用旧缺省 `"中性"`；早报整体缺失时为空串，不显示推测值） | PredictionCard、历史表、情绪趋势图 |
| `bullishDirections` | morning.bullishDirections | PredictionCard、历史表、导出 |
| `bearishDirections` | morning.bearishDirections | PredictionCard、历史表、导出 |
| `ranking` | morning.ranking | RankingCard、评级热力图、导出 |
| `sectorForecast` | morning.sectorForecast | SectorForecastTable |
| `sectorResults` | evening.sectorResults | SectorForecastTable |
| `hasMorning` / `hasEvening` | 该侧报告是否实际到达且含内容（不靠推断） | App 的区块空态、正文入口可用性 |
| `hitResult` | evening.hitResult | DailyReview（图标与文案先归一化）、历史表、评分折算、导出 |
| `score` | evening.score（必须是 0–100 的有限数字，否则 `null`；卡片与趋势都再经 `validScore` 校验） | ScoreCard、评分趋势图 |
| `scoreDetail` | evening.scoreDetail（必须是对象，否则 `null`；分项越界按缺值 `—`） | ScoreCard 分项 |
| `afterHoursSummary` | evening.afterHoursSummary | DailyReview、历史表、导出 |
| `fullReport` | morning.fullReport | DocModal 弹窗、Markdown 下载 |

历史行 `history[]` 每项字段与上表同名，但**不含 `sectorForecast` / `sectorResults`**（矩阵只渲染当日，不做历史回溯），且 `date` 用文件名日期。

---

## 6. 枚举与归一化（写数据前务必对照）

### 6.1 `sentiment`

| 值 | 文案 | 样式类 | 图标 |
|---|---|---|---|
| `乐观` | 乐观 | 绿 | 📈 |
| `悲观` | 悲观 | 红 | 📉 |
| `中性` | 中性 | 灰 | 📊 |
| `谨慎` | 谨慎 | 灰 | 📊 |
| `狂热` | 狂热 | 灰（兜底） | 📊 |

- 其他值原样显示文字，样式走中性兜底。
- 情绪趋势图另有一张分值表：`狂热 1 / 乐观 0.5 / 中性 0 / 谨慎 -0.5 / 悲观 -1`。不在这张表里的值不进趋势图。
- 注意：`乐观` 与 `狂热` 是两个不同取值，前端都认，但只有 `乐观` 有绿色样式。

### 6.2 `forecast`（板块预判方向）

归一化后只会是 4 个值之一：`看涨` / `看跌` / `震荡` / `弃权`。

| 归一化结果 | 接受的写法 |
|---|---|
| 看涨 | `看涨` `涨` `看多` `多` `up` `bull` |
| 看跌 | `看跌` `跌` `看空` `空` `down` `bear` |
| 震荡 | `震荡` `平` `中性` `flat` `neutral` |
| 弃权 | `弃权` `不评级` `abstain` |

无法识别的值（如「待定」）归一化为空串：不渲染方向胶囊、不计入「已出预判」，也不结算（即使有尾盘结果或显式 hit）。**预判数**只数归一化为 看涨/看跌/震荡 的板块；**已结算数**数有命中结论的板块（含弃权带显式 `hit` 的）与可推算的板块；**命中率 = 命中 ÷ 已结算**，矩阵口径含震荡；只计看涨、看跌的小计另由 `sectorMatrixStats().directions` 给出，与晚报 `hitStatistics` 的 `hitCount/predictedCount` 逐日对齐。

### 6.3 `hitResult`

| 归一化结果 | 接受的写法 | 折算分 | 颜色 |
|---|---|---|---|
| `准确命中` | `准确命中` `对` `命中` `正确` `准确` | 100 | 蓝 `#3A7BD5` |
| `小幅偏差` | `小幅偏差` `部分命中` `部分` `偏差` | 60 | 金 `#D9B44A` |
| `明显偏差` | `明显偏差` `错` `错误` `未命中` | 20 | 灰 `#5A6C8A` |

- 空值或无法归类的值 → 表格显示 `—`，**不计入环形图任何一档**。环形图样本 = 最近 5 个可归类复盘日（`recentReviewDays/hitStats`），分母是有效样本数而不是 `history.length`。
- 窗口内没有可归类样本时，环形图位置显示空态「暂无有效复盘日」，不显示 0.0%；有样本且全部归为明显偏差时才显示 0.0%。

### 6.4 评分等级

| 分数 | 等级 | 颜色 |
|---|---|---|
| ≥85 | 优秀 | `#16B981` |
| ≥70 | 良好 | `#3A7BD5` |
| ≥50 | 及格 | `#D9B44A` |
| <50 | 待改进 | `#F2545B` |

---

## 7. 区块 → 字段对照表（缺什么会空在哪）

| 页面区块 | 组件 | 必需字段 | 缺省表现 |
|---|---|---|---|
| 首屏 | HeroSection | 服务器日期 | 只显示「交易日观点」不带日期 |
| 交易观点 | PredictionCard | `sentiment` `bullishDirections` `bearishDirections` `summary` `fullReport` | 各块显示「暂无」，点击无弹窗内容 |
| 板块研究评级 | RankingCard | `ranking.s~d` | 五档全 `—` |
| 板块预判矩阵 | SectorForecastTable | `sectorForecast[]`（morning）+ `sectorResults[]`（evening）+ 板块名匹配 | 89 行全 `—`，统计条为 0 |
| 复盘报告 | DailyReview | `hitResult` `afterHoursSummary` `summary` | 三卡各显示空态 |
| 复盘评分 | ScoreCard | `score` 或 `hitResult`；`scoreDetail` 可选 | 无 `score` 且无 `hitResult` → 整卡空态 |
| 历史表 | HistoryTable | 每日 morning+evening 齐全；`date` `sentiment` `summary` `bullishDirections` `bearishDirections` `hitResult` `afterHoursSummary` `fullReport` | 无完整日期 → 整块空态 |
| 周度成功率环形图 | HistoryTable 内联 | 上述 + `hitResult` | 无历史 → 不渲染 |
| 事件时间线 | HistoryTable 内联 | `events[]`（今日或近 30 天最近一份） | 无事件 → 时间线为空 |
| 情绪趋势图 | SentimentTrendChart | ≥2 个历史日的 `sentiment` | 不足 2 天 → 空态 |
| 评分趋势图 | ScoreTrendChart | ≥2 个历史日的 `hitResult` 或 `score` | 不足 2 天 → 空态 |
| 板块评级变动热力图 | RankingHeatmapChart | ≥1 个历史日有非空 `ranking` | 无 → 空态 |
| 报告弹窗 / Markdown 下载 | DocModal、ExportBar | `fullReport`；导出另用 `summary` `sentiment` 方向 `ranking` `hitResult` `afterHoursSummary` | `fullReport` 缺失时下载会写「未提供 fullReport 全文」 |

---

## 8. 最小完整样例

`2026-12-15-morning.json`

```json
{
  "date": "2026-12-15",
  "summary": "……",
  "sentiment": "中性",
  "bullishDirections": ["文旅服务", "家居家电"],
  "bearishDirections": ["新能源"],
  "ranking": { "s": [], "a": [], "b": ["旅游及酒店"], "c": [], "d": [] },
  "sectorForecast": [
    { "sector": "旅游及酒店", "prevChange": 1.44, "forecast": "看涨", "reason": "五日涨幅 9.5%，资金持续流入" },
    { "sector": "光伏设备", "prevChange": -1.23, "forecast": "看跌", "reason": "反弹无量，板块扩散转弱" }
  ],
  "fullReport": "# ……（完整 Markdown）"
}
```

`2026-12-15-evening.json`

```json
{
  "date": "2026-12-15",
  "hitResult": "小幅偏差",
  "score": 72,
  "scoreDetail": { "direction": 80, "timing": 65, "breadth": 70 },
  "afterHoursSummary": "……",
  "sectorResults": [
    { "sector": "旅游及酒店", "closeChange": 0.86, "hit": true },
    { "sector": "光伏设备", "closeChange": -0.42 }
  ],
  "events": [
    { "date": "2026-12-16", "title": "国家统计局公布 11 月社零数据", "tag": "可能利好消费与零售" }
  ]
}
```

> 第二个 `sectorResults` 元素故意不给 `hit`：前端会按「看跌 vs -0.42%」推出命中，并在格子旁标注「推算」。

---

## 9. 落地自检清单

1. 文件名与日期：`YYYY-MM-DD-morning.json` / `YYYY-MM-DD-evening.json`，放在 `data/morning/` 与 `data/evening/`。
2. 每天两份都要有，否则该日不进历史表、不进图表。
3. 写完文件后重跑 `node scripts/gen-manifest.js`，否则前端按旧索引请求。
4. `sentiment` 只用 `乐观/谨慎/中性/悲观`；`forecast` 只用 `看涨/看跌/震荡/弃权`；`hitResult` 只用三档。
5. `sectorForecast` / `sectorResults` 的 `sector` 必须与 `src/data/sectors.json` 的 `name` 逐字一致。
6. 涨跌幅给数字（`1.23`）而不是带符号的展示串；`score` / `scoreDetail` 各项必须是数字。
7. `events[]` 每条都要有 `date`，否则全部挤成同一天。
8. `fullReport` 不要省略——弹窗、下载、历史行点击都依赖它。
