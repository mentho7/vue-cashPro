# CashPro — AI 大盘预测数据看板

> 洞察市场先机，让决策更清晰

## 项目简介

CashPro 是一个基于 Vue 3 + Vite 的纯前端静态渲染项目，用于展示 AI 驱动的 A 股大盘交易观点预测与复盘数据看板。前端自身不产生行情数据：数据由外部定时任务在盘前/盘后各生成一份 JSON，落到服务器 `/data/` 目录，页面按浏览器当天日期拼接 URL 拉取并渲染。

## 技术栈

- **Vue 3** — 组合式 API（`<script setup>`）
- **Vite 8** — 构建工具与开发服务器（开发端口 3002）
- **纯 CSS** — 自定义深蓝金融主题 + 极光/星空背景，无 UI 框架依赖

## 功能模块

| 区块 | 锚点 | 组件 | 说明 |
|---|---|---|---|
| 首屏 | `#hero` | `HeroSection.vue` | 品牌文案 + 当日摘要 |
| 当日交易观点预测 | `#prediction` | `PredictionCard.vue` | 散户情绪、利好/利空方向、观点摘要，整卡可点开完整盘前计划 |
| 板块研究评级 | `#ranking` | `RankingCard.vue` | 按 夯 > 顶级 > 人上人 > npc > 拉完了 五档展示板块，独立 section，数据为空时表格照常展示 |
| 全板块预判与命中验证 | `#sectors` | `SectorForecastTable.vue` | 板块清单 89 个板块的昨日涨跌幅、今日预判、预判依据、尾盘结果与命中判定，板块名称列冻结，横向滚动 |
| 市场复盘 | `#review` | `DailyReview.vue` | 走势回顾 / 方向验证（命中结果）/ 综合要点 |
| 历史记录 | `#history` | `HistoryTable.vue` | 命中率环形图、事件时间线、7 列历史表格（行可点开当日报告） |
| 报告导出 | 位于 `#prediction` 内 | `ExportBar.vue` | 「下载 Markdown」按钮，产物含摘要 + `fullReport` 全文 |
| 文档弹窗 | — | `DocModal.vue` | 手写 Markdown 渲染器，展示 `fullReport` 原文 |
| 加载态 | — | `SectionBoundary.vue` / `SectionSkeleton.vue` / `EmptyState.vue` | 分区块骨架屏、空态与失败重试 |

## 目录结构

```
vue-cashPro/
├── index.html
├── package.json
├── vite.config.js
├── .gitignore
├── README.md                 # 本文件
├── CHANGELOG.md              # 版本说明
├── DATA_SPEC.md              # 数据结构契约（morning / evening 字段）
├── DEPLOY.md                 # 线上部署手册（服务器实况校准）
├── docs/
│   └── issues/               # 需求/缺陷说明存档（可直接作为 GitHub Issue 正文）
├── src/
│   ├── main.js               # 应用入口
│   ├── App.vue               # 根组件（loading → error → data 三态）
│   ├── style.css             # 全局样式与响应式断点
│   ├── components/
│   │   ├── NavBar.vue        # 顶部导航（≤860px 折叠为汉堡菜单）
│   │   ├── HeroSection.vue   # 首屏
│   │   ├── PredictionCard.vue    # 当日交易观点预测
│   │   ├── RankingCard.vue       # 板块研究评级（五档独立小卡）
│   │   ├── SectorForecastTable.vue  # 全板块预判矩阵（89 行，首列冻结）
│   │   ├── DailyReview.vue       # 市场复盘三列卡片
│   │   ├── HistoryTable.vue      # 环形图 + 时间线 + 历史表格
│   │   ├── Footer.vue
│   │   ├── DocModal.vue
│   │   └── ExportBar.vue         # Markdown 全文下载条
│   ├── data/
│   │   └── sectors.json      # 板块清单（89 项：板块名 + 行业代码）
│   └── utils/
│       ├── dataLoader.js     # 数据层：拉取、合并、格式化、评级展开、预判矩阵、图表聚合
│       └── exporter.js       # 导出层：Markdown 摘要 + fullReport 全文
├── scripts/
│   └── build-data.js         # 数据构建脚本（产出 public/data/data.json）
├── public/
│   ├── data/                 # 运行时数据目录（morning/ evening/ 不入库，随部署下发）
│   └── docs/                 # 盘前计划 Markdown 文档
└── deploy/
    ├── nginx-data.conf       # 数据目录 nginx 片段
    ├── server-setup.sh       # 服务器初始化脚本
    └── out/                  # 示例输出数据（含 ranking 字段样例）
```

## 快速开始

```bash
# 安装依赖（部署构建请用 npm ci，避免污染 package-lock.json）
npm install

# 启动开发服务器 http://localhost:3002
npm run dev

# 构建生产版本 → dist/
npm run build

# 预览构建结果
npm run preview

# 由 scripts/ 下的 Markdown 生成 public/data/data.json
npm run build-data
```

## 数据流

`src/utils/dataLoader.js` 从 `/data/morning/` 与 `/data/evening/` 拉取按日期命名的 JSON：

- **早盘数据** `YYYY-MM-DD-morning.json` — `date`、`summary`、`sentiment`、`bullishDirections`、`bearishDirections`、`ranking`、`fullReport`
- **晚盘数据** `YYYY-MM-DD-evening.json` — `date`、`hitResult`、`afterHoursSummary`、`events[]`

加载流程：

分两条互不阻塞的链（v2.2.0 起）：

1. **今日链** `loadToday()` — 并发拉取当日 morning + evening，共 2 个请求，先到先渲染交易观点、板块评级、市场复盘三个区块
2. **历史链** `loadHistory()` — 扫描过去 30 天（最多 60 个请求），只保留 morning 与 evening 同时存在的日期作为历史行；与今日链并行，失败只影响历史区块
3. 事件时间线取 evening 的 `events`（兼容旧的 `marketEvents` 与纯字符串格式）；当日 evening 尚无事件时，回退到最近一份带事件的 evening

两条链各自缓存 Promise，并各自提供重置入口（`resetToday()` / `resetHistory()`）。404 视为「文件尚未生成」返回空态；静态托管对缺失文件返回 `index.html`（状态码 200）的情况也会被识别为缺失，不会当成解析错误。

`DATA_BASE` 取自构建期环境变量 `VITE_DATA_BASE`，为空则使用同源相对路径。

### manifest 索引

数据目录可额外提供一个 `/data/manifest.json`，列出实际存在的日期：

```json
{
  "version": 1,
  "generatedAt": "2026-12-14T14:42:13+08:00",
  "dates": {
    "2026-12-14": { "morning": true, "evening": false },
    "2026-12-10": { "morning": true, "evening": true }
  }
}
```

前端据此只请求索引中存在的文件，历史链从 62 个探测请求降为 `1 + 2N`（N 为索引内日期数），且不再产生 404。生成方式：

```bash
# 本地（Node）：扫描 public/data（默认）
npm run gen-manifest

# 本地：指定数据根目录
node scripts/gen-manifest.js /var/www/cashpro/data

# 服务器（无 Node 时）：POSIX shell 版，默认扫描 /var/www/cashpro/data
sh scripts/gen-manifest.sh
sh scripts/gen-manifest.sh /var/www/cashpro/data
```

两份脚本输出格式完全一致，都采用「先写 `.tmp` 再原子替换」。外部定时任务在写入或删除 morning / evening JSON 后调用一次即可。**不提供该文件时前端自动回退到 30 天盲扫**，行为与 v2.2.0 一致；manifest 结构非法、非 JSON 或索引内文件实际缺失也都不会让页面失败。

### 加载状态

每个区块有四个状态，由 `SectionBoundary.vue` 统一切换：

| 状态 | 渲染 |
|---|---|
| `loading` | 骨架屏（`SectionSkeleton.vue`），形态与真实区块栅格一致 |
| `ready` | 真实区块 |
| `empty` | 统一空态：数据尚未生成 |
| `error` | 统一空态：加载失败 + 重试按钮 |

### 错误降级与重试

- **自动重试一次**：网络层失败、请求超时（15 秒）、5xx 会自动重试一次（400ms → 800ms 退避）。404 与「200 但非 JSON」（静态托管 HTML 回退）不重试——文件本来就不存在。
- **历史不完整提示**：历史链部分日期拉取失败时，历史区块内会显示金色提示条，说明受影响日期数，可展开查看具体日期，并提供「重新加载历史」按钮（只重试历史链）。

### 统一空态

`EmptyState.vue` 提供三种形态，覆盖全部数据缺失场景：

| 形态 | 用途 |
|---|---|
| `block` | 区块级 / 卡片内整块缺失（虚线卡片 + 图标 + 标题 + 提示 + 可选按钮） |
| `inline` | 表格单元格、字段位（一行灰色文字，默认 `—`） |
| `tag` | 方向标签、评级档位等标签位 |

`tone` 区分 `muted`（数据缺失）与 `warn`（加载失败）。区块级空态由 `SectionBoundary.vue` 统一渲染，卡片内部由各组件直接使用该组件。

### 首屏优化

- **DocModal 按需加载**：报告弹窗（含手写 Markdown 渲染器）拆成独立 chunk，首次点击时才 `import()`，不进首屏包。
- **数据预加载**：`main.js` 在挂载前启动两条加载链，与 Vue 初始化并行；Promise 缓存保证不产生重复请求。
- **极光背景**：`blur(24px)` + 独立合成层，滚动时不再每帧重算整屏模糊。
- **ECharts 按需加载**：图表库（610 kB）由 `ChartCard.vue` 动态 import，只在历史区块真的要画图时才下载；样式常量在 `chartTheme.js`，可安全同步引入。

### 图表可视化

历史区块新增三个图表，数据全部由已拉取的历史 JSON 在前端聚合，无需后端：

| 图表 | 组件 | 数据来源 |
|---|---|---|
| 散户情绪趋势线 | `SentimentTrendChart.vue` | `sentiment` → -1 … +1 |
| 预测评分趋势 | `ScoreTrendChart.vue` | `hitResult` → 0–100 分 + 3 日均值 |
| 板块评级变动热力图 | `RankingHeatmapChart.vue` | 每日 `ranking` 五档展开 |

聚合函数在 `dataLoader.js`：`sentimentTrend()` / `scoreTrend()` / `rankingHeatmap()`。

`ChartCard.vue` 统一处理四种状态：加载中、就绪、数据不足（统一空态）、图表库加载失败（警示空态，数据本身不受影响）。

### 导出

预测卡下方只有一个「下载 Markdown」按钮，纯前端实现、零依赖，产物是**完整报告**而非摘要：

1. 先输出结构化摘要——观点摘要、散户情绪、方向判断、五档评级表格、复盘、历史命中统计；
2. 再原样附上 `fullReport` 原文（`<!-- 以下为 fullReport 原文，完整未删改 -->` 之后），模块 1~9 与全部表格一字不改。

`fullReport` 才是数据里唯一完整的盘前计划，摘要只负责让人快速扫一眼。以 2026-12-14 数据实测：产物 45935 字 / 96121 字节，其中 `fullReport` 45332 字全量在内，307 行表格无缺失。当日数据没有 `fullReport` 时，文末会明确写出「未提供全文，以上摘要即全部可用内容」，不静默降级。

交互约定：下载过程**只用按钮内的转圈 loading 表达**（`aria-busy` + 至少 320ms 可见时长），不弹「下载成功 / 失败 / 进度」等任何文案，完成后界面保持原样。

**为什么不做分享图和 PDF**：分享图与 PDF 都是「一次要装下整份报告」的形态，而 `fullReport` 已达 4.5 万字 / 13 张表 / 300 行数据，任何单图方案都会截断内容，与「必须给完整数据」的要求直接冲突。Markdown 无长度上限、可搜索、可二次编辑，是唯一能无损承载全文的导出形态。v3.0.0 已移除 Canvas 海报与 PDF 导出。

不使用 html2canvas：约 200 kB 体积，为一个导出按钮引入不划算。

### 命中结果归一化

线上真实数据的 `hitResult` 出现过「对」这种简写，而契约是「准确命中 / 小幅偏差 / 明显偏差」。`normalizeHitResult()` 统一映射（对/命中/正确/准确 → 准确命中，部分命中/部分/偏差 → 小幅偏差，错/错误/未命中 → 明显偏差），所有按命中结果分类的逻辑（环形图、评分趋势、导出统计、颜色与文案）都先走归一化。

### 复盘评分

`evening` 可选提供量化评分：

```json
{
  "score": 88,
  "scoreDetail": { "direction": 92, "timing": 80, "breadth": 88 }
}
```

- 缺失时前端按命中结果折算（准确命中 100 / 小幅偏差 60 / 明显偏差 20），UI 上标注「按命中结果折算的参考评分」；
- 等级：≥85 优秀 / ≥70 良好 / ≥50 及格 / <50 待改进；
- `scoreSummary()` 给出均值、最高最低与走向（最近 3 期 vs 之前 3 期，差值 ≥5 分才判定走强/走弱）。

### ranking 子结构

`ranking` 为可选的五档对象，每档是板块名称数组，前端按固定顺序渲染成两列表格（左列档位、右列板块，无表头）：

```json
"ranking": {
  "s": ["板块A"],
  "a": ["板块B"],
  "b": ["板块C"],
  "c": ["板块D"],
  "d": ["板块X"]
}
```

键名固定小写 `s`/`a`/`b`/`c`/`d`，对应 夯 / 顶级 / 人上人 / npc / 拉完了。缺字段、格式非法或某档为空时，评级表照常展示，该档显示占位符 `—`。

字段完整定义见 [DATA_SPEC.md](./DATA_SPEC.md)。

## 响应式

断点 1100 / 960 / 860 / 640px。

- **评级表**：列宽通过 `.table-shell` 的 `--table-cols` 统一声明，窄屏下板块标签自动换行，不产生横向滚动。
- **历史表格**：860px 以下改为「固定列宽 + 固定行高 + 容器横向滚动」。行高由 `--table-row-h`（96px）统一约束，长板块名改为单行省略（完整名称见 `title`），观点摘要与盘后摘要限制 3 行——避免窄屏下 7 列被压缩后逐字换行、把行撑成畸形。横向滚动由 `.table-shell` 承担，表头与数据行同步滚动。
- **骨架屏与空态**：860px 以下骨架屏同步改单列，历史表骨架与真实表格共用固定列宽 + 横向滚动策略。
- **动画降级**：系统开启「减少动态效果」时，关闭骨架屏流光、卡片悬停位移与弹窗过渡。

## 部署

线上站点 `https://minthol.cn`（阿里云 ECS + nginx，站点根 `/var/www/cashpro/dist`，数据目录 `/var/www/cashpro/data`）。发布步骤、证书续约与排障见 [DEPLOY.md](./DEPLOY.md)。

## 版本记录

见 [CHANGELOG.md](./CHANGELOG.md)。
