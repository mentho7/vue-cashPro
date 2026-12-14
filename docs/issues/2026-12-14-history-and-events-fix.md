# 历史表格与事件时间线失效修复

## 背景

`dataLoader.js` 的历史扫描与事件解析与线上实际数据文件对不上，导致历史表格行点击无反应、事件时间线恒为空。

## 问题

### 1. 历史行点击无反应

`buildHistory()` 组装的历史行没有带入 `fullReport`，而 `HistoryTable.vue` 的行点击逻辑第一句就是 `if (!row || !row.fullReport) return`，因此点击静默失效。

**修复**：历史行随行带入 `d.morning.fullReport`，点击行可打开当日完整盘前计划。

### 2. 事件时间线恒为空

原实现只读 `evening.marketEvents`，而线上 evening 文件用的是 `events`，且元素形状为 `{ date, title, tag }`（`date` 是事件自身日期，通常是未来日期）。字段名不匹配导致 `buildEvents()` 永远返回空数组。

**修复**：

- `eventsOf()` 兼容 `events` 与 `marketEvents` 两种字段名
- 元素兼容 v5 `{ date, title, tag }`、v4 `{ direction, sector, event }` 与更早的纯字符串
- 事件优先使用自身 `date`，不再被文件日期覆盖（否则 5 条事件会压成同一天）
- 当日 evening 还没生成（盘前时段）时，回退到最近一份带事件的 evening

### 3. 历史扫描基准

原实现用 `new Date()` 取当前时刻回溯，跨日或时区偏移时会算错日期窗口。

**修复**：以当日零点 `new Date(\`${todayDate}T00:00:00\`)` 为基准回溯 30 天，并抽出 `scanRecentDays()` 供历史与事件回退共用。

## 验收标准

- [x] 历史表格任一行点击可打开该行日期对应的盘前计划
- [x] 事件时间线在当日 evening 无事件时展示最近一份带事件的 evening 内容
- [x] 事件按自身日期分组，不全部堆在文件日期
- [x] 历史日期窗口与浏览器当天日期一致

## 涉及文件

- `src/utils/dataLoader.js`
- `src/components/HistoryTable.vue`（仅注释澄清）
