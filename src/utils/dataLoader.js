/**
 * CashPro 数据加载器 v4
 *
 * 从服务器 /data/morning/ 和 /data/evening/ 子目录动态拉取按日期命名的 JSON 文件。
 *
 * 文件命名:
 *   /data/morning/YYYY-MM-DD-morning.json  — 早盘预测 (date, summary, sentiment, bullishDirections, bearishDirections, ranking, fullReport)
 *   /data/evening/YYYY-MM-DD-evening.json  — 晚盘复盘 (date, hitResult, afterHoursSummary, marketEvents[])
 *
 * marketEvents 结构 (v4 结构化):
 *   { direction: "利好"|"利空", sector: "板块名", event: "事件描述" }
 *
 * 返回结构:
 * {
 *   latest: { date, summary, sentiment, bullishDirections, bearishDirections, ranking, hitResult, afterHoursSummary, fullReport },
 *   history: [ 同上, ... ],
 *   events: [ { date, title, tag }, ... ]
 * }
 */

/* ─── 日期工具 ──────────────────────────── */

function pad(n) { return String(n).padStart(2, '0') }

/** Date → 'YYYY-MM-DD' */
function fmtDate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 今天 'YYYY-MM-DD' */
function todayStr() { return fmtDate(new Date()) }

/* ─── URL 构建 ──────────────────────────── */

const DATA_BASE = import.meta.env.VITE_DATA_BASE || ''

function morningURL(date) { return `${DATA_BASE}/data/morning/${date}-morning.json` }
function eveningURL(date) { return `${DATA_BASE}/data/evening/${date}-evening.json` }

/* ─── 缓存 ────────────────────────────────── */

let cachedData = null

/* ─── fetch 封装 ────────────────────────────── */

async function fetchJSON(url) {
  const resp = await fetch(url, { cache: 'no-cache' })
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
  return resp.json()
}

/* ─── 主入口 ──────────────────────────────── */

export async function loadData() {
  if (cachedData) return cachedData

  try {
    const today = todayStr()

    // 1. 拉取今日 morning + evening
    const [morning, evening] = await Promise.all([
      fetchJSON(morningURL(today)).catch(() => null),
      fetchJSON(eveningURL(today)).catch(() => null),
    ])

    const latest = buildLatest(morning || {}, evening || {})

    // 2. 并行扫描过去 30 天
    const days = await scanRecentDays(today)

    // 3. 历史表格 + 事件时间线（事件回退到最近一份带事件的 evening）
    const history = buildHistory(days)
    const events = buildEvents(evening, days)

    cachedData = { latest, history, events }

    console.log('[CashPro] 数据加载完成:', {
      date: latest.date,
      sentiment: latest.sentiment,
      hitResult: latest.hitResult || '—',
      historyCount: history.length,
      eventsCount: events.length,
    })

    return cachedData
  } catch (err) {
    console.error('[CashPro] 数据加载失败:', err)
    throw err
  }
}

export function clearCache() { cachedData = null }

/* ─── 合并 latest ──────────────────────────── */

function buildLatest(morning, evening) {
  return {
    date:              morning.date || evening.date || '',
    summary:           morning.summary || '',
    sentiment:         morning.sentiment || '中性',
    bullishDirections: morning.bullishDirections || [],
    bearishDirections: morning.bearishDirections || [],
    ranking:           morning.ranking || null,
    hitResult:         evening.hitResult || '',
    afterHoursSummary: evening.afterHoursSummary || '',
    fullReport:        morning.fullReport || '',
  }
}

/* ─── 近 N 天扫描（新 → 旧，并行 fetch）────── */

async function scanRecentDays(todayDate, days = 30) {
  const base = new Date(`${todayDate}T00:00:00`)
  const tasks = []

  for (let i = 1; i <= days; i++) {
    const d = new Date(base)
    d.setDate(d.getDate() - i)
    const date = fmtDate(d)

    tasks.push(
      Promise.all([
        fetchJSON(morningURL(date)).catch(() => null),
        fetchJSON(eveningURL(date)).catch(() => null),
      ]).then(([m, e]) => ({ date, morning: m, evening: e }))
    )
  }

  return Promise.all(tasks)
}

/* ─── 历史表格行（必须带 fullReport，否则行点击无内容可展示）── */

function buildHistory(days) {
  return days
    .filter(d => d.morning && d.evening)
    .map(d => ({
      date:              d.date,
      summary:           d.morning.summary || '',
      sentiment:         d.morning.sentiment || '中性',
      bullishDirections: d.morning.bullishDirections || [],
      bearishDirections: d.morning.bearishDirections || [],
      hitResult:         d.evening.hitResult || '',
      afterHoursSummary: d.evening.afterHoursSummary || '',
      fullReport:        d.morning.fullReport || '',
    }))
}

/* ─── 事件 → 时间线格式 ─────────────── */
/*  v5: 事件为 { date, title, tag }，date 是事件自身日期（通常是未来日期），
    必须优先使用，不能用文件日期覆盖，否则 5 条事件会压成同一天。
    兼容 v4 结构化 { direction, sector, event } 与更早的纯字符串。
    今日 evening 还没生成（盘前时段）时，回退到最近一份带事件的 evening。  */

/** 事件数组：兼容 events / marketEvents 两种字段名 */
function eventsOf(evening) {
  if (!evening) return []
  const raw = evening.events || evening.marketEvents
  return Array.isArray(raw) ? raw : []
}

/** 今日 evening 无事件时，取近 N 天里最新一份有事件的 evening */
function latestEveningWithEvents(days) {
  const hit = days.find(d => eventsOf(d.evening).length)
  return hit ? hit.evening : null
}

function buildEvents(evening, days = []) {
  const source = eventsOf(evening).length ? evening : latestEveningWithEvents(days)
  if (!source) return []

  const fallbackDate = source.date || ''

  return eventsOf(source).map(item => {
    // 旧格式: 字符串，用关键词解析
    if (typeof item === 'string') {
      return parseLegacyEvent(item, fallbackDate)
    }

    // v5 格式: { date, title, tag } 原样沿用
    if (item.title || item.tag) {
      return {
        date:  item.date || fallbackDate,
        title: item.title || '',
        tag:   item.tag || '市场事件',
      }
    }

    // v4 格式: { direction, sector, event }
    const direction = item.direction || ''
    const sector    = item.sector    || ''
    const event     = item.event     || ''

    // 组装 tag: "利好 · 半导体" / "利空 · 新能源"
    const tag = [direction, sector].filter(Boolean).join(' · ') || '市场事件'

    return {
      date:  item.date || fallbackDate,
      title: event,
      tag,
    }
  })
}

/** 兼容旧版字符串格式: "可能利空出口板块：美国对华新能源车加征关税..." */
function parseLegacyEvent(text, date) {
  let direction = ''
  if (text.includes('利好')) direction = '利好'
  else if (text.includes('利空')) direction = '利空'

  // 提取板块: "可能利空出口板块" → "出口"
  const sectorMatch = text.match(/(?:利好|利空)\s*([^板块：:]*)/)
  const sector = sectorMatch ? sectorMatch[1].trim() : ''

  // 提取事件正文: 冒号后面的部分
  const eventMatch = text.match(/[：:]\s*(.+)/)
  const event = eventMatch ? eventMatch[1].trim() : text

  const tag = [direction, sector].filter(Boolean).join(' · ') || '市场事件'

  return { date, title: event, tag }
}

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

/* ─── 板块研究评级（ranking）────────────────── */
/*  v6: morning 新增 ranking 对象 { s, a, b, c, d }，每档为板块名称数组。
    评级表始终展示五档：旧文件没有该字段、或该字段格式非法时，
    各档板块为空数组，由调用方渲染成空档位。 */

/** 五档定义：展示顺序固定 夯 > 顶级 > 人上人 > npc > 拉完了 */
export const RANKING_TIERS = [
  { key: 's', label: '夯' },
  { key: 'a', label: '顶级' },
  { key: 'b', label: '人上人' },
  { key: 'c', label: 'npc' },
  { key: 'd', label: '拉完了' },
]

/** 板块名称数组：剔除空串与非字符串，保留原有顺序 */
function sectorNames(val) {
  if (!Array.isArray(val)) return []
  return val
    .filter(name => typeof name === 'string' && name.trim())
    .map(name => name.trim())
}

/** ranking → 按档位展开的渲染数据；缺字段或格式非法时五档均为空 */
export function rankingRows(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  return RANKING_TIERS.map(tier => ({ ...tier, sectors: sectorNames(src[tier.key]) }))
}

/* ─── 命中结果 ──────────────────────────────── */

export function hitResultLabel(r) {
  const m = { '准确命中': '准确命中', '小幅偏差': '小幅偏差', '明显偏差': '明显偏差' }
  return m[r] || r || '—'
}

export function hitResultClass(r) {
  const m = { '准确命中': 'hit-yes', '小幅偏差': 'hit-partial', '明显偏差': 'hit-deviation' }
  return m[r] || ''
}

export function hitResultColor(r) {
  const m = { '准确命中': '#3A7BD5', '小幅偏差': '#D9B44A', '明显偏差': '#5A6C8A' }
  return m[r] || '#5A6C8A'
}

export function hitResultDescription(r) {
  const m = {
    '准确命中': '方向完全正确，利好/利空板块走势与预期一致。',
    '小幅偏差': '大方向正确，但部分板块涨跌幅度或节奏存在偏差。',
    '明显偏差': '方向判断错误，板块涨跌与预期明显不符。',
  }
  return m[r] || ''
}
