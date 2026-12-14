# 需求：manifest 索引优化

## 背景

`loadHistory()` 为了凑出历史表格，从昨天起盲扫 30 天，每天请求 morning + evening 两个文件，共 **62 个请求**（含今日链 2 个）。而线上实际只有个位数的日期有数据，其余全是 404。

代价有三：

1. 移动端弱网下，62 个 404 请求照样占满连接池，历史区块的骨架屏要等很久；
2. 每次刷新都是一次全量探测，服务器 access log 被无意义的 404 刷屏；
3. 前端无法区分「这一天没有数据」与「这一天数据拉取失败」。

## 方案

由数据侧额外产出一个索引文件 `manifest.json`，列出**实际存在的日期**及该日有哪些文件。前端只请求索引中存在的 JSON。

这仍属纯前端改动，只是依赖数据侧多产一个文件。

### 契约

`/data/manifest.json`：

```json
{
  "version": 1,
  "generatedAt": "2026-12-14T14:42:13+08:00",
  "dates": {
    "2026-12-14": { "morning": true, "evening": false },
    "2026-12-13": { "morning": true, "evening": true }
  }
}
```

| 字段 | 说明 |
|---|---|
| `version` | 契约版本，当前为 `1` |
| `generatedAt` | 生成时间（带时区偏移），仅供人读与排障 |
| `dates` | 键为 `YYYY-MM-DD`；值标记该日 `morning` / `evening` 是否存在 |

规则：

- `dates` 只包含**至少有一种文件存在**的日期，两种都没有的日期不出现；
- 日期键必须匹配 `YYYY-MM-DD`，不匹配的条目会被前端忽略；
- 某日 `morning` 与 `evening` 都为 `false` 的条目同样被忽略；
- 文件可整体缺失（旧数据目录），此时前端自动回退。

### 生成脚本

提供两份等价实现，输出格式完全一致：

- **`scripts/gen-manifest.js`** — Node 版，本地构建时用；
- **`scripts/gen-manifest.sh`** — POSIX shell 版，供**服务器上没有 Node** 时由定时任务直接调用。

两者都先写 `.tmp` 再 `mv` / `rename` 原子替换，避免前端读到半个文件。

```bash
# 本地：默认扫描 public/data
node scripts/gen-manifest.js
npm run gen-manifest

# 服务器：默认扫描 /var/www/cashpro/data
sh scripts/gen-manifest.sh
sh scripts/gen-manifest.sh /var/www/cashpro/data
```

服务器实际数据目录的文件命名不完全规整（存在 `2026-12-14-morning-v2.json`、`2026-12-14-morning.md`、`2026-12-14-morning-events.json` 等旁支文件），shell 版通过严格校验 `YYYY-MM-DD` 前缀把它们排除在索引之外，只收录 `YYYY-MM-DD-morning.json` / `YYYY-MM-DD-evening.json`。

外部定时任务在**写入或删除** morning / evening JSON 之后调用一次即可。

## 前端改动

`src/utils/dataLoader.js`：

- 新增 `loadManifest()`：读 `/data/manifest.json` 并校验结构；读取失败或结构非法返回 `null`（**不抛错**，manifest 是优化项，不应让页面失败）。
- 新增 `fetchFromManifest()`：只请求索引里标记存在的文件，返回结构与 `scanRecentDays()` 一致，`buildHistory()` / `buildEvents()` 无需改动。
- `fetchHistory()`：有索引走索引，无索引回退盲扫；日志里输出 `source: 'manifest' | 'scan'` 便于排障。
- `resetHistory()` 会一并清掉 manifest 缓存，重试时重新读取索引（数据可能已更新）。

### 回退保证

manifest 是**纯优化**，任何异常都不能让历史区块挂掉：

| 情况 | 行为 |
|---|---|
| manifest 不存在（404） | 回退 30 天盲扫，与 v2.2.0 完全一致 |
| manifest 非 JSON（静态托管 HTML 回退） | 同上 |
| manifest 结构非法（缺 `dates`） | 同上 |
| manifest 里日期格式错误 | 跳过该条，其余照常使用 |
| 索引内某文件实际 404 | 该日按无数据处理，不报错 |

## 验收

`npm run build` 通过（Vite 8.2.0）。

用无头 Chrome + CDP 统计 `performance.getEntriesByType('resource')`：

| 场景 | 数据请求数 | 结果 |
|---|---|---|
| 有 manifest（3 个日期） | **6**（1 manifest + 5 真实文件） | 历史表 1 行，无 404 |
| manifest 404 | 63（1 + 62 探测） | 回退成功，历史表 1 行 |
| manifest 结构非法 | 63（1 + 62 探测） | 回退成功，历史表 1 行 |

索引命中时，62 个探测请求降为 5 个真实请求，且不再产生任何 404。

线上 `https://minthol.cn` 实测（v2.3.0 部署后）：数据请求 6 个（1 manifest + 3 morning + 2 evening），历史表 1 行、评级 5 档、无空态。仅剩 1 个 404 来自今日链对「今日 evening」的请求——该文件确实尚未生成，属预期。
