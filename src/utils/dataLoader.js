/**
 * CashPro 数据加载器 v5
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
 * 分区块加载（v5）:
 *   loadToday()   → 今日 morning + evening，2 个请求，先让首屏各区块出内容
 *   loadHistory() → 回溯 30 天，最多 60 个请求，独立于首屏
 * 两条链各自缓存 Promise，互不阻塞；任一链失败只影响自己的区块。
 *
 * loadToday() 返回:
 *   { date, latest, evening }
 * loadHistory() 返回:
 * {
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

/* ─── 缓存（两条链各自缓存 Promise，避免重复请求）───── */

let todayPromise = null
let historyPromise = null

/* ─── fetch 封装 ────────────────────────────── */

async function fetchJSON(url) {
  let resp
  try {
    resp = await fetch(url, { cache: 'no-cache' })
  } catch {
    // 浏览器原生的 "Failed to fetch" 不适合直接展示给用户
    throw new Error('网络请求失败，请检查网络连接')
  }
  if (!resp.ok) {
    const err = new Error(resp.status >= 500 ? '服务端暂时不可用' : `请求失败（HTTP ${resp.status}）`)
    err.status = resp.status
    throw err
  }

  // 静态托管常见行为：文件不存在时回退到 index.html（200 + HTML）。
  // 因此不能只看状态码，必须先确认拿到的是 JSON。
  const text = await resp.text()
  try {
    return JSON.parse(text)
  } catch {
    const err = new Error('返回内容不是 JSON')
    err.status = 404          // 按"文件不存在"处理
    err.nonJSON = true
    throw err
  }
}

/** 缺失（404 / 非 JSON 回退）视为"文件还没生成"，返回 null；网络与服务端错误照常抛出 */
async function fetchOptional(url) {
  try {
    return await fetchJSON(url)
  } catch (err) {
    if (err.status === 404) return null
    throw err
  }
}

/* ─── 今日数据：2 个请求，首屏优先 ──────────── */

export function loadToday() {
  if (!todayPromise) {
    // 失败不缓存，下次调用可重试
    todayPromise = fetchToday().catch(err => {
      todayPromise = null
      throw err
    })
  }
  return todayPromise
}

async function fetchToday() {
  const today = todayStr()
  const [morning, evening] = await Promise.all([
    fetchOptional(morningURL(today)),
    fetchOptional(eveningURL(today)),
  ])

  // 两份文件都不存在：今日数据还没生成（区别于网络/服务端错误）
  if (!morning && !evening) {
    const err = new Error('今日数据尚未生成')
    err.code = 'EMPTY_TODAY'
    throw err
  }

  const latest = buildLatest(morning || {}, evening || {})

  console.log('[CashPro] 今日数据加载完成:', {
    date: latest.date,
    sentiment: latest.sentiment,
    hitResult: latest.hitResult || '—',
  })

  return { date: today, latest, evening }
}

/* ─── 历史数据：30 天回溯，独立状态 ──────────── */

export function loadHistory() {
  if (!historyPromise) {
    historyPromise = fetchHistory().catch(err => {
      historyPromise = null
      throw err
    })
  }
  return historyPromise
}

async function fetchHistory() {
  const today = todayStr()
  // 事件回退需要今日 evening；今日链失败时按"没有今日 evening"处理
  const evening = await loadToday().then(r => r.evening).catch(() => null)
  const days = await scanRecentDays(today)

  const history = buildHistory(days)
  const events = buildEvents(evening, days)

  console.log('[CashPro] 历史数据加载完成:', {
    historyCount: history.length,
    eventsCount: events.length,
  })

  return { history, events }
}

export function clearCache() {
  todayPromise = null
  historyPromise = null
}

/** 只重置今日链（今日加载失败后重试，不影响已成功的历史区块） */
export function resetToday() { todayPromise = null }

/** 只重置历史链（历史加载失败后重试，不影响已成功的今日区块） */
export function resetHistory() { historyPromise = null }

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
        fetchOptional(morningURL(date)),
        fetchOptional(eveningURL(date)),
      ])
        .then(([m, e]) => ({ date, morning: m, evening: e, failed: false }))
        // 单日请求失败不影响整体；404 已在 fetchOptional 内转成 null
        .catch(() => ({ date, morning: null, evening: null, failed: true }))
    )
  }

  const results = await Promise.all(tasks)

  // 30 天全部请求失败（断网 / 服务不可用）才算整体失败；
  // 全部 404 说明确实还没有历史数据，交给上层渲染空态。
  if (results.every(r => r.failed)) throw new Error('历史数据加载失败')

  return results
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
