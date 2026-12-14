# 需求：分区块加载态与骨架屏

## 背景

当前 `App.vue` 只有一个整体三态：`loading → error → data`。`loadData()` 把「今日 2 个请求」和「30 天回溯 60 个请求」串成一条链，任何一步都要等全部完成才渲染。结果是首屏白屏时间取决于最慢的 62 个请求，且 30 天里只要有一处网络抖动，整页进入 error 态——用户既看不到已经拿到的今日数据，也看不到其余区块。

## 目标

把整体三态细化为**各区块独立 loading**，避免整页白屏。

1. 今日数据（morning + evening，2 个请求）先到先渲染，不再等历史扫描。
2. 历史数据（30 天回溯）独立加载，失败只影响历史区块。
3. 每个区块在加载中显示骨架屏，形状与该区块最终内容一致，避免布局跳动。
4. 数据缺失与加载失败区分开：缺失是「还没生成」，失败是「请求出错」，各自给出对应文案与重试入口。

## 实现

### 数据层（`src/utils/dataLoader.js`）

原来单一 `loadData()` 拆成两条独立链：

| 函数 | 请求数 | 返回 |
|---|---|---|
| `loadToday()` | 2 | `{ date, latest, evening }` |
| `loadHistory()` | 最多 60 | `{ history, events }` |

- 两条链各自缓存 Promise（`todayPromise` / `historyPromise`），互不阻塞、互不清除；
- `resetToday()` / `resetHistory()` 只重置对应链，重试今日数据不会重拉 30 天历史；
- 失败不缓存，下次调用自动重试；
- `fetchOptional()` 把 404 视为「文件尚未生成」返回 `null`；
- 30 天扫描里单日请求失败不再拖垮整体，只有**全部**请求都失败才判定历史加载失败；
- 今日两份文件都不存在时抛 `code: 'EMPTY_TODAY'`，与网络错误区分。

### 组件

- `SectionSkeleton.vue`：四套骨架形态（`prediction` / `ranking` / `review` / `history`），复用真实区块的栅格尺寸。
- `EmptyState.vue`：统一空态（标题 + 提示 + 可选重试按钮），`tone=warn` 用于失败态。
- `SectionBoundary.vue`：按 `state`（`loading` / `ready` / `empty` / `error`）在骨架屏、空态与真实区块间切换，默认插槽渲染真实内容。

`App.vue` 用四个 `SectionBoundary` 包裹四个区块，今日链的三个区块共用 `todayState`（同一次请求），历史区块独立 `historyState`。

### 样式

`.sk` 统一占位块 + `transform` 位移的流光动画（不触发布局重排）；`.empty-state` 虚线边框卡片；`prefers-reduced-motion: reduce` 下关闭流光、悬停位移与弹窗过渡。

## 顺带修掉的缺陷

1. **静态托管的 200 HTML 回退**：Vite preview / nginx `try_files` 在文件不存在时返回 `index.html`（状态码 200），原 `fetchJSON` 直接 `resp.json()`，抛 `Unexpected token '<', "<!DOCTYPE "... is not valid JSON` 并把这个原始报错显示给用户。现改为先读 `text()` 再 `JSON.parse`，解析失败按「文件不存在」处理。
2. **用户可见的英文报错**：浏览器原生 `Failed to fetch`、`HTTP 500` 直接进空态文案。现统一转成「网络请求失败，请检查网络连接」「服务端暂时不可用」。
3. **HistoryTable prop 校验警告**：历史链独立加载后 `data` 可能先到为 `null`，而该 prop 是 `required: true`。改为允许 `null`。

## 验收

- [x] `npm run build` 通过
- [x] 慢速网络下今日三区块先渲染内容，历史区块仍是骨架屏
- [x] 404 空态：四个区块分别给出准确提示，无英文报错
- [x] 500 错误态：显示「服务端暂时不可用」
- [x] 重试：从 4 个空态恢复为 5 个区块就绪（1 行历史、5 档评级）
- [x] 390px 视口无横向溢出
