# 需求：复盘评分

## 背景

复盘区块只有定性的「准确命中 / 小幅偏差 / 明显偏差」徽章，看不出**程度**：同样叫「准确命中」，方向全对和方向对但节奏错，价值完全不同。也无法回答「最近预测在变好还是变差」。

## 方案

1. **数据侧可选给出量化评分**：`evening` 新增 `score`（0–100）与 `scoreDetail`（分项）；
2. **前端缺失时按命中结果折算**，并在 UI 上明确标注，避免把折算值误当成真实评分；
3. 复盘区块新增评分卡 + 近期走向。

## 数据契约（evening 新增两个可选字段）

```json
{
  "date": "2026-12-14",
  "hitResult": "准确命中",
  "score": 88,
  "scoreDetail": {
    "direction": 92,
    "timing": 80,
    "breadth": 88
  },
  "afterHoursSummary": "...",
  "events": []
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `score` | number，可选 | 当日预测总评分，0–100。缺失时前端按 `hitResult` 折算 |
| `scoreDetail` | object，可选 | 分项评分，各值 0–100：`direction`（方向）/ `timing`（节奏）/ `breadth`（广度）。缺失或某项非法时该分项显示 `—` |

两个字段都是**可选的**——不提供时行为与 v2.8.0 一致（按命中结果折算），旧数据无需回填。

## 评分等级

| 分数区间 | 等级 | 配色 |
|---|---|---|
| ≥ 85 | 优秀 | `#16B981` |
| ≥ 70 | 良好 | `#3A7BD5` |
| ≥ 50 | 及格 | `#D9B44A` |
| < 50 | 待改进 | `#F2545B` |

## 前端实现

### 纯函数（`dataLoader.js`）

| 函数 | 作用 |
|---|---|
| `reviewScore(latest)` | 当日评分：显式 `score` 优先，缺失按命中折算；返回 `{score, explicit, level, parts, hasParts}`，完全无信息时返回 `null` |
| `scoreLevel(score)` | 数值 → 等级对象（含配色） |
| `scoreSummary(history)` | 均值、最高、最低、最近值与走向 |
| `scoreTrend(history)` | 逐日评分 + 3 期滚动均值；**显式 score 优先**，否则按命中折算，并带 `explicit` 标记 |

### 走向判定

最近 3 期均值与之前 3 期对比，差值 ≥ 5 分才判定为走强/走弱，否则视为持平——避免小波动被当成趋势。

### 组件（`ScoreCard.vue`）

- 左侧 SVG 环形进度（周长 `2π×52`，`stroke-dasharray` 按分数比例），中心显示分数与「分」；
- 右侧等级徽章 + 说明（「数据侧给出的当日预测评分」/「按命中结果折算的参考评分」）+ 近期均值与走向箭头；
- 下方三列分项条（仅数据侧提供 `scoreDetail` 时渲染），每项带说明文字。

## 验收

`npm run build` 通过（Vite 8.2.0，CSS 35.71 kB / 首屏 JS 130.75 kB）。

### 纯函数单测（dev 环境直接 import 验证，未碰任何数据文件）

| 用例 | 结果 |
|---|---|
| 显式 `score: 88` + 三项分项 | `score=88, explicit=true, level=优秀, hasParts=true, parts=[92,80,88]` |
| 无 score，`hitResult: 小幅偏差` | `score=60, explicit=false, level=及格` |
| 简写 `hitResult: 对` | `score=100, explicit=false`（归一化生效） |
| 无任何信息 | `null`（渲染空态） |
| 等级边界 100/85/84/70/69/50/49/0 | 优秀/优秀/良好/良好/及格/及格/待改进/待改进 |

`scoreTrend` 混用显式与折算值：`[100(折算), 95(显式), 20(折算), 75(显式), 100(折算)]`，滚动均值 `100 → 97.5 → 71.7 → 63.3 → 65`；`scoreSummary` 返回 `avg=78, max=100, min=20, latest=100, trend=down`。

### 视觉验证（隔离数据目录，不触碰 public/data）

用 `VITE_DATA_BASE` 指向独立的 `D:/tmp/cashpro-testdata`（独立静态服务），验证完即删除：

- 评分卡渲染 `88` 分、「优秀」绿色徽章、说明「数据侧给出的当日预测评分」；
- 近期 8 个交易日均值 72.1 分 + 「↓ 走弱」红色箭头；
- 三项分项条宽度分别为 92% / 80% / 88%，配色随等级变化；
- 1440px 无横向溢出。

> 注：v2.7.0 验证时曾把测试数据写进 `public/data` 并覆盖了真实文件，本次改为独立目录 + `VITE_DATA_BASE`，真实数据全程未被触碰。

## 影响文件

- `src/utils/dataLoader.js`（`reviewScore` / `scoreLevel` / `scoreSummary` / `scoreTrend` 扩展；`buildLatest` 与 `buildHistory` 带入 `score` / `scoreDetail`）
- `src/components/ScoreCard.vue`（新增）
- `src/components/DailyReview.vue`（接入评分卡，新增 `history` prop）
- `src/App.vue`（把 `history` 传给复盘卡）
- `src/style.css`（`.score-*` 系列样式与移动端适配）
- `DATA_SPEC.md`（新增字段定义）
