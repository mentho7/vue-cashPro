# 需求：统一空态组件

## 背景

v2.2.0 引入了区块级的统一空态（`EmptyState.vue`），但**卡片内部**的数据缺失占位仍是各写各的：

| 位置 | 原写法 | 问题 |
|---|---|---|
| `PredictionCard` 利好/利空方向为空 | `.dir-tag-empty` + 「暂无」 | 单独一套标签样式 |
| `PredictionCard` 摘要为空 | 直接渲染空 `<p>` | 整个区域空白，看不出是"没数据"还是"渲染失败" |
| `RankingCard` 档位为空 | `.rank-sector-empty` + 「—」 | 又一套样式 |
| `DailyReview` 命中结果为空 | `.review-card-triple-text` + 「盘后数据尚未更新」 | 纯文字，与其他占位风格不一致 |
| `DailyReview` 综合要点为空 | 同上 | 同上 |
| `HistoryTable` 命中结果/盘后总结为空 | 模板里 `|| '—'` | 行内硬编码 |
| `HistoryTable` 整体无历史 | 旧 `.review-body` 样式 | 与统一空态完全不同 |

七处占位、五套写法。视觉上不统一，维护上每加一个字段都要重新想一遍怎么写。

## 方案

把 `EmptyState.vue` 扩展成**三种形态**，覆盖全部使用场景：

| 形态 | 用途 | 外观 |
|---|---|---|
| `block` | 区块级、卡片内整块缺失 | 虚线卡片 + 虚线圆图标 + 标题 + 提示 + 可选按钮 |
| `inline` | 表格单元格、字段位 | 一行灰色文字（默认 `—`） |
| `tag` | 方向标签、评级档位等标签位 | 与 `.dir-tag` 同尺寸的胶囊 |

`tone` 控制配色：`muted`（数据缺失，中性灰）与 `warn`（加载失败，红色）。

卡片内部的 `block` 空态通过 CSS 去掉虚线外框、缩小图标与字号——避免"卡片套卡片"的视觉噪音。

## 改动清单

| 文件 | 改动 |
|---|---|
| `EmptyState.vue` | 扩展 `variant`（`block` / `inline` / `tag`），`title` 默认 `—` |
| `PredictionCard.vue` | 方向空态用 `tag`，摘要空态用 `block` |
| `RankingCard.vue` | 档位空态用 `inline` |
| `DailyReview.vue` | 三处空态统一为 `block`；命中结果为空时整块用空态替代徽章 |
| `HistoryTable.vue` | 行内命中结果/盘后总结用 `inline`；整体无历史改用 `block` |
| `style.css` | 新增 `.empty-tag` / `.empty-inline`；卡片内 `block` 空态的收敛样式 |

删除的旧类：`.dir-tag-empty`、`.rank-sector-empty`、`HistoryTable` 里的 `.review-body` 空态用法。

## 验收

`npm run build` 通过（Vite 8.2.0，CSS 31.00 kB / JS 107.19 kB）。

无头 Chrome + CDP 实测：

| 场景 | 结果 |
|---|---|
| 正常数据 | 复盘卡「暂无命中结果」「暂无综合要点」两个 block 空态；表格 5 个 inline 占位；旧类计数全为 0 |
| 全部数据缺失 | 四个区块级空态文案准确，无残留旧类 |
| 390px 视口 | 无横向溢出 |

「旧类计数」用 `document.querySelectorAll('.dir-tag-empty').length` 等断言，确保没有遗留的旧写法。

## 影响文件

- `src/components/EmptyState.vue`（扩展形态）
- `src/components/PredictionCard.vue`
- `src/components/RankingCard.vue`
- `src/components/DailyReview.vue`
- `src/components/HistoryTable.vue`
- `src/style.css`
