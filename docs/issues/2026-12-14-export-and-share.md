# 需求：导出与分享

## 背景

用户看到当天的交易观点后，往往想转发到微信 / 群聊 / 朋友圈，或者存档复盘。现在只能截图整页，信息杂乱且带滚动条。

## 方案

纯前端导出，**不引入任何第三方依赖**：

| 形式 | 实现 | 体积 |
|---|---|---|
| Markdown | 字符串拼接 + `Blob` 下载 | 0 |
| 分享图 | 原生 Canvas 2D 手绘 | 0 |

### 为什么不用 html2canvas

1. 体积约 200 kB，为一个导出按钮引入不划算——v2.6.0 刚把首屏压到 106 kB；
2. 本站布局是固定的深蓝卡片，手绘反而更可控，能精确控制导出尺寸（1080×1620，适配朋友圈竖图）。

## 实现

### Markdown 导出（`buildMarkdown`）

按当日数据拼接，缺失字段整段跳过（不输出空标题）：

```
# CashPro 2026-12-14 交易观点预测
> 导出于 2026年12月14日 · https://minthol.cn

## 观点摘要 / ## 散户情绪 / ## 方向判断
## 板块研究评级（表格） / ## 复盘
## 历史命中统计
---
*免责声明*
```

### 分享图导出（`renderPoster`）

1080×1620 Canvas 手绘：

- 深蓝渐变底 + 三层极光光斑（`createRadialGradient`）；
- 顶部品牌行 + 日期；
- 主标题两行大字；
- 情绪胶囊 + 摘要（`wrapText` 按像素宽度折行，最多 4 行）+ 方向标签（最多各 3 个，超出画布宽度自动跳过）；
- 五档评级逐行，板块名超宽时按像素截断加省略号；
- 命中统计四宫格；
- 页脚免责声明 + 域名。

**所有区块都是「画得下才画」**：`if (y > H - 340) return` 这类守卫保证内容再多也不会溢出画布。

### 交互

`ExportBar.vue` 挂在预测卡下方：

- 「下载 Markdown」/「导出分享图」两个按钮；
- 导出中禁用按钮，完成后给出 3.6 秒的绿色成功提示，失败给红色提示；
- 今日数据未加载时点击，提示「今日数据尚未加载，无法导出」而不是静默失败。

## 顺带修复：命中结果归一化

导出时发现真实数据里 `hitResult` 的值是 **「对」**，而不是契约里的「准确命中」。这导致：

- 环形图把「对」算进「明显偏差」，准确命中率显示 0%；
- 评分趋势把该日整条跳过；
- 导出的命中统计显示「准确命中 0 次」，而实际是 1 次。

新增 `normalizeHitResult()` 统一映射：

| 原始值 | 归一化 |
|---|---|
| 对 / 命中 / 正确 / 准确 | 准确命中 |
| 部分命中 / 部分 / 偏差 | 小幅偏差 |
| 错 / 错误 / 未命中 | 明显偏差 |
| 契约三值 | 原样返回 |

`hitResultLabel` / `hitResultClass` / `hitResultColor` / `hitResultDescription` / `scoreTrend` / `hitStats` / `HistoryTable.mapToCategory` 全部改为先归一化。

## 验收

`npm run build` 通过（Vite 8.2.0，CSS 33.38 kB / 首屏 JS 126.34 kB）。

无头 Chrome + CDP 实测（拦截 `URL.createObjectURL` 检查产物）：

| 操作 | 产物 |
|---|---|
| 点「下载 Markdown」 | `text/markdown;charset=utf-8`，1109 字节 |
| 点「导出分享图」 | `image/png`，1522905 字节，canvas 尺寸 **1080×1620** |

Markdown 实际内容已验证：摘要、情绪、利好/利空、五档评级表格、命中统计（修复后为「准确命中 1 次（100.0%）」）、免责声明齐全。

海报视觉已截图确认：极光底、品牌行、标题、情绪胶囊、摘要、方向标签、评级行、四宫格统计、页脚均正确渲染，无溢出。

1440px 视口无横向溢出；390px 下导出条纵向堆叠、按钮占满宽度。

## 影响文件

- `src/utils/exporter.js`（新增：`buildMarkdown` / `hitStats` / `renderPoster` / `downloadPoster` / `downloadText`）
- `src/components/ExportBar.vue`（新增）
- `src/components/PredictionCard.vue`（接入导出条，新增 `history` prop）
- `src/App.vue`（把 `history` 传给预测卡）
- `src/utils/dataLoader.js`（新增 `normalizeHitResult`，命中相关函数全部走归一化）
- `src/components/HistoryTable.vue`（`mapToCategory` 走归一化）
- `src/style.css`（`.export-bar` / `.export-btn` / `.export-message`）
