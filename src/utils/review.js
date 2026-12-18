/* ─── 散户情绪 ──────────────────────────────── */

export function sentimentLabel(s) {
  const m = { '乐观': '乐观', '悲观': '悲观', '中性': '中性', '谨慎': '谨慎' }
  return m[s] || s || '未知'
}

export function sentimentClass(s) {
  const m = { '乐观': 'sentiment-bullish', '悲观': 'sentiment-bearish', '中性': 'sentiment-neutral', '谨慎': 'sentiment-neutral' }
  return m[s] || 'sentiment-neutral'
}

export function sentimentIcon(s) {
  const m = { '乐观': '📈', '悲观': '📉', '中性': '📊', '谨慎': '📊' }
  return m[s] || '📊'
}

export function sentimentTextClass(s) {
  const m = { '乐观': 'bullish-text', '悲观': 'bearish-text', '中性': 'neutral-text', '谨慎': 'neutral-text' }
  return m[s] || ''
}

/* ─── 命中结果 ──────────────────────────────── */

export function hitResultLabel(r) {
  const hit = normalizeHitResult(r)
  const m = { '准确命中': '准确命中', '小幅偏差': '小幅偏差', '明显偏差': '明显偏差' }
  return m[hit] || hit || '—'
}

export function hitResultClass(r) {
  const hit = normalizeHitResult(r)
  const m = { '准确命中': 'hit-yes', '小幅偏差': 'hit-partial', '明显偏差': 'hit-deviation' }
  return m[hit] || ''
}

export function hitResultColor(r) {
  const hit = normalizeHitResult(r)
  const m = { '准确命中': '#3A7BD5', '小幅偏差': '#D9B44A', '明显偏差': '#5A6C8A' }
  return m[hit] || '#5A6C8A'
}

export function hitResultDescription(r) {
  const hit = normalizeHitResult(r)
  const m = {
    '准确命中': '当日方向命中率达到准确命中档。',
    '小幅偏差': '大方向正确，但部分板块涨跌幅度或节奏存在偏差。',
    '明显偏差': '方向判断错误，板块涨跌与预期明显不符。',
  }
  return m[hit] || ''
}

/** 命中结果图标：先归一化再取图标，旧枚举「对」「部分」「错」与三档契约一致 */
export function hitIcon(r) {
  const hit = normalizeHitResult(r)
  const m = { '准确命中': '✓', '小幅偏差': '≈', '明显偏差': '✗' }
  return m[hit] || '—'
}

/* ═══════════════════════════════════════════════
   图表聚合（v2.7.0）
   全部基于前端已拉取的历史 JSON 计算，不需要后端。
   ═══════════════════════════════════════════════ */

/** 情绪 → 数值（-1 悲观 … +1 乐观），用于趋势线纵轴 */
const SENTIMENT_SCORE = {
  '悲观': -1,
  '谨慎': -0.5,
  '中性': 0,
  '乐观': 0.5,
  '狂热': 1,
}

/**
 * 命中结果归一化（v2.8.0）
 *
 * 线上真实数据里出现过「对」这种简写，而文档契约是
 * 准确命中 / 小幅偏差 / 明显偏差。所有按命中结果分类的逻辑
 * 都必须先走这里，否则真实数据会被当成"未分类"。
 */
export function normalizeHitResult(raw) {
  const v = String(raw || '').trim()
  if (!v) return ''

  // 旧值 / 简写
  if (v === '对' || v === '命中' || v === '正确' || v === '准确') return '准确命中'
  if (v === '部分命中' || v === '部分' || v === '偏差') return '小幅偏差'
  if (v === '错' || v === '错误' || v === '未命中') return '明显偏差'

  // 契约内的值原样返回
  if (v === '准确命中' || v === '小幅偏差' || v === '明显偏差') return v

  return v
}

/** 复盘评级三分类（环形图图例与命中统计共用） */
export const REVIEW_CATEGORIES = ['准确命中', '小幅偏差', '明显偏差']

/** 命中统计窗口：最近 N 个有效复盘日 */
export const REVIEW_WINDOW = 5

/**
 * 最近 N 个有效复盘日。
 * history 为新 → 旧；只保留 hitResult 归一化后可归类的行，再取最新的 limit 条。
 * 页面环形图、副标题与导出 Markdown 的历史命中统计共用此函数，保证口径一致。
 */
export function recentReviewDays(history = [], limit = REVIEW_WINDOW) {
  return (Array.isArray(history) ? history : [])
    .filter(row => row && REVIEW_CATEGORIES.includes(normalizeHitResult(row.hitResult)))
    .slice(0, limit)
}

/** 命中结果 → 得分，用于评分趋势 */
const HIT_SCORE = {
  '准确命中': 100,
  '小幅偏差': 60,
  '明显偏差': 20,
}

/**
 * 情绪趋势线数据。
 * history 是「新 → 旧」，图表需要「旧 → 新」，这里翻转。
 * 无有效情绪的日期不出现在结果里（避免纵轴出现空洞）。
 */
export function sentimentTrend(history = []) {
  return history
    .filter(row => row.sentimentDetail?.available !== false && SENTIMENT_SCORE[row.sentiment] !== undefined)
    .slice()
    .reverse()
    .map(row => ({
      date: row.date,
      label: row.date.slice(5),          // MM-DD，横轴更紧凑
      score: SENTIMENT_SCORE[row.sentiment],
      sentiment: row.sentiment,
    }))
}

/**
 * 评分趋势：把命中结果折算成 0–100 分，并给出 3 期滚动均值。
 * 无命中结果的日期跳过。
 */
export function scoreTrend(history = []) {
  const points = (Array.isArray(history) ? history : [])
    .filter(row => row && typeof row === 'object')
    .map(row => ({row, hit: normalizeHitResult(row.hitResult), raw: row.score}))
    .filter(({hit, raw}) => HIT_SCORE[hit] !== undefined || validScore(raw))
    .slice()
    .reverse()
    .map(({row, hit, raw}) => ({
      date: row.date,
      label: String(row.date || '').slice(5),
      // 数据侧显式给了合法 score 就优先用，否则按命中结果折算；越界值不进入趋势
      score: validScore(raw) ? raw : HIT_SCORE[hit],
      hitResult: hit,
      explicit: validScore(raw),
    }))

  return points.map((p, i) => {
    const window = points.slice(Math.max(0, i - 2), i + 1)
    const avg = window.reduce((sum, w) => sum + w.score, 0) / window.length
    return {...p, movingAvg: Math.round(avg * 10) / 10}
  })
}

/* ═══════════════════════════════════════════════
   复盘量化评分（v2.9.0）

   数据侧可在 evening JSON 里给出显式评分：
     score:       0–100 的整数，当日预测的总评分
     scoreDetail: { direction, timing, breadth } 各分项（可选，0–100）

   缺失时由前端按命中结果折算（准确命中 100 / 小幅偏差 60 / 明显偏差 20），
   并在 UI 上标注"按命中结果折算"，避免把折算值误当成数据侧真实评分。
   ═══════════════════════════════════════════════ */

/** 评分等级：把 0–100 映射成文字与配色 */
export const SCORE_LEVELS = [
  {min: 85, label: '优秀', color: '#16B981'},
  {min: 70, label: '良好', color: '#3A7BD5'},
  {min: 50, label: '及格', color: '#D9B44A'},
  {min: 0,  label: '待改进', color: '#F2545B'},
]

/** 分值与分项的合法范围（DATA_SPEC / DATA_INTERFACE：0–100 的有限数） */
export const SCORE_MIN = 0
export const SCORE_MAX = 100

/** 仅接受落在 [0, 100] 内的有限数字；越界、字符串、NaN、Infinity、null 一律视为无效 */
export function validScore(value) {
  return typeof value === 'number' && Number.isFinite(value)
    && value >= SCORE_MIN && value <= SCORE_MAX
}

/** 数值 → 评分等级对象 */
export function scoreLevel(score) {
  if (!validScore(score)) return null
  return SCORE_LEVELS.find(l => score >= l.min) || SCORE_LEVELS[SCORE_LEVELS.length - 1]
}

/** 分项定义：展示顺序固定 */
export const SCORE_PARTS = [
  {key: 'direction', label: '方向', desc: '利好/利空板块的涨跌方向是否与预期一致'},
  {key: 'timing',    label: '节奏', desc: '板块启动的时间点与持续性与预期是否吻合'},
  {key: 'breadth',   label: '广度', desc: '命中的板块数量占预测板块总数的比例'},
]

/**
 * 当日评分：显式 score 优先，缺失时按命中结果折算。
 * 返回 { score, explicit, level, parts, hasParts } 或 null（无任何可用信息）。
 */
export function reviewScore(latest) {
  if (!latest) return null

  // 显式分值越界或非数字：按缺值处理，回退到按命中结果折算，不让非法值进入卡片
  const explicit = validScore(latest.score) ? latest.score : null
  const hit = normalizeHitResult(latest.hitResult)
  const derived = HIT_SCORE[hit]

  const score = explicit !== null ? explicit : (derived !== undefined ? derived : null)
  if (score === null) return null

  const rawParts = latest.scoreDetail && typeof latest.scoreDetail === 'object'
    ? latest.scoreDetail
    : null

  const parts = SCORE_PARTS.map(part => {
    const raw = rawParts ? rawParts[part.key] : undefined
    const v = validScore(raw) ? raw : null
    return {...part, value: v}
  })

  return {
    score,
    explicit: explicit !== null,
    level: scoreLevel(score),
    parts,
    hasParts: parts.some(p => p.value !== null),
  }
}

/**
 * 评分趋势统计：均值、最高、最低、近期走向。
 */
export function scoreSummary(history = []) {
  const points = scoreTrend(history)
  if (!points.length) return null
  return summarizeScores(points.map(p => p.score))
}

function summarizeScores(scores) {
  if (!scores.length) return null
  const sum = scores.reduce((a, b) => a + b, 0)
  const avg = sum / scores.length

  // 最近 3 期与之前 3 期对比，判断在变好还是变差
  let trend = 'flat'
  if (scores.length >= 4) {
    const recent = scores.slice(-3)
    const earlier = scores.slice(-6, -3)
    if (earlier.length) {
      const rAvg = recent.reduce((a, p) => a + p, 0) / recent.length
      const eAvg = earlier.reduce((a, p) => a + p, 0) / earlier.length
      if (rAvg - eAvg >= 5) trend = 'up'
      else if (eAvg - rAvg >= 5) trend = 'down'
    }
  }

  return {
    count: scores.length,
    avg: Math.round(avg * 10) / 10,
    max: Math.max(...scores),
    min: Math.min(...scores),
    latest: scores[scores.length - 1],
    trend,
    level: scoreLevel(Math.round(avg)),
  }
}

/** 命中结果统计 */
export function hitStats(history = []) {
  // 与页面环形图同一窗口：最近 N 个有效复盘日（hitResult 可归类的行）
  const window = recentReviewDays(history)
  const total = window.length
  let accurate = 0
  let partial = 0
  let deviation = 0

  window.forEach(row => {
    // 线上存在「对」等简写，必须走统一归一化，否则真实数据会统计成 0
    const hit = normalizeHitResult(row.hitResult)
    if (hit === REVIEW_CATEGORIES[0]) accurate++
    else if (hit === REVIEW_CATEGORIES[1]) partial++
    else if (hit === REVIEW_CATEGORIES[2]) deviation++
  })

  return {
    total,
    window,
    accurate,
    partial,
    deviation,
    accuratePct: total ? (accurate / total) * 100 : 0,
  }
}
