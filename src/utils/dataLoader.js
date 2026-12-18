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

import SECTOR_UNIVERSE from '../data/sectors.json'

/* ─── 日期工具 ──────────────────────────── */

function pad(n) { return String(n).padStart(2, '0') }

/** Date → 'YYYY-MM-DD' */
function fmtDate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 今天 'YYYY-MM-DD' */
function todayStr() { return fmtDate(new Date()) }

/* ─── 服务器日期 ──────────────────────────── */
/*
 * 标题里的日期必须与数据文件对齐，而客户端时钟可能不准（时区错、手动改表）。
 * 纯静态站没有时间接口，改读任意同源响应的 Date 头——它由服务器在响应时写入。
 * 读不到时（跨域未暴露该头、离线）回退本地日期，标题不会因此留空。
 */

const DISPLAY_TZ = 'Asia/Shanghai'

/** 毫秒时间戳 → 北京时间 'YYYY-MM-DD' */
function fmtServerDate(ms) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: DISPLAY_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(ms))
  const part = type => parts.find(p => p.type === type)?.value || ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

let serverDatePromise = null

/**
 * 服务器当前日期 'YYYY-MM-DD'（北京时间）。
 * 用 HEAD 请求 manifest 只为拿响应头，不下载正文；结果缓存，失败回退本地日期。
 */
export function loadServerDate() {
  if (!serverDatePromise) {
    serverDatePromise = fetch(manifestURL(), {method: 'HEAD', cache: 'no-store'})
      .then(resp => {
        const ms = Date.parse(resp.headers.get('date') || '')
        return Number.isFinite(ms) ? fmtServerDate(ms) : todayStr()
      })
      .catch(() => todayStr())
  }
  return serverDatePromise
}

/* ─── URL 构建 ──────────────────────────── */

const DATA_BASE = import.meta.env.VITE_DATA_BASE || ''

function morningURL(date) { return `${DATA_BASE}/data/morning/${date}-morning.json` }
function eveningURL(date) { return `${DATA_BASE}/data/evening/${date}-evening.json` }
function manifestURL() { return `${DATA_BASE}/data/manifest.json` }

/* ─── manifest 索引（v2.3.0）────────────────── */
/*
 * 外部定时任务写完 JSON 后调用 scripts/gen-manifest.js 生成 manifest.json，
 * 列出「实际存在的日期 + 该日有哪些文件」。前端据此只请求索引中存在的文件：
 *   无索引（旧数据目录）→ 回退到 30 天盲扫，行为与 v2.2.0 一致
 *   有索引            → 1 个 manifest 请求 + 2N 个真实请求（N = 索引内日期数）
 */

let manifestCache = null
let manifestPromise = null

/** 读取并校验 manifest；不可用（404 / 格式非法）时返回 null，由调用方回退盲扫 */
export function loadManifest() {
  if (manifestCache) return Promise.resolve(manifestCache)
  if (!manifestPromise) {
    manifestPromise = fetchOptional(manifestURL())
      .then(raw => {
        const parsed = parseManifest(raw)
        manifestCache = parsed
        return parsed
      })
      .catch(err => {
        // manifest 是优化项，读取失败不应让整个页面失败——按"没有索引"处理
        console.warn('[CashPro] manifest 读取失败，回退到 30 天盲扫:', err.message)
        manifestCache = null
        return null
      })
      .finally(() => { manifestPromise = null })
  }
  return manifestPromise
}

/** 校验并规整 manifest 结构；结构不合法返回 null */
function parseManifest(raw) {
  if (!raw || typeof raw !== 'object') return null
  const dates = raw.dates
  if (!dates || typeof dates !== 'object') return null

  const clean = {}
  let count = 0
  for (const [date, flags] of Object.entries(dates)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    const f = flags && typeof flags === 'object' ? flags : {}
    const morning = f.morning === true
    const evening = f.evening === true
    if (!morning && !evening) continue
    clean[date] = {morning, evening}
    count++
  }

  if (!count) return null
  return {version: raw.version || 1, generatedAt: raw.generatedAt || '', dates: clean}
}

/* ─── 缓存（两条链各自缓存 Promise，避免重复请求）───── */

let todayPromise = null
let historyPromise = null

/* ─── fetch 封装 ────────────────────────────── */

/* 可重试的错误：网络层失败、超时、5xx。404 / 非 JSON 回退属于"文件不存在"，重试没有意义。 */
function isRetryable(err) {
  if (!err) return false
  if (err.retryable === true) return true
  const s = err.status
  return typeof s === 'number' ? s >= 500 : true
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * 单次请求（不含重试）。
 * 网络层失败统一转成中文文案；状态码与是否非 JSON 挂在 err 上供上层判断。
 */
async function fetchOnce(url, timeoutMs) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller && timeoutMs
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null

  let resp
  try {
    resp = await fetch(url, {
      cache: 'no-cache',
      signal: controller ? controller.signal : undefined,
    })
  } catch (e) {
    const err = new Error(e && e.name === 'AbortError' ? '请求超时' : '网络请求失败，请检查网络连接')
    err.retryable = true          // 网络层失败值得再试一次
    err.network = true
    throw err
  } finally {
    if (timer) clearTimeout(timer)
  }

  if (!resp.ok) {
    const err = new Error(resp.status >= 500 ? '服务端暂时不可用' : `请求失败（HTTP ${resp.status}）`)
    err.status = resp.status
    err.retryable = resp.status >= 500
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
    err.retryable = false
    throw err
  }
}

/* 重试统计：供 UI 提示"已自动重试" */
let retryCount = 0

/** 读取累计自动重试次数（用于诊断与提示） */
export function getRetryCount() { return retryCount }

export function resetRetryCount() { retryCount = 0 }

/**
 * 带一次自动重试的请求（v2.4.0）。
 *
 * - 网络失败 / 超时 / 5xx：重试一次，间隔 400ms 后 800ms 指数退避
 * - 404 / 非 JSON 回退：文件本来就不存在，不重试
 * - 第二次仍失败：抛出原始错误，由上层渲染失败态
 */
async function fetchJSON(url, options = {}) {
  const {retries = 1, timeoutMs = 15000, baseDelay = 400} = options

  let lastErr
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fetchOnce(url, timeoutMs)
    } catch (err) {
      lastErr = err
      const canRetry = attempt < retries && isRetryable(err)
      if (!canRetry) break

      retryCount++
      console.warn(
        `[CashPro] 请求失败，${baseDelay * Math.pow(2, attempt)}ms 后重试 (${attempt + 1}/${retries}):`,
        url, err.message
      )
      await sleep(baseDelay * Math.pow(2, attempt))
    }
  }
  throw lastErr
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
  const today = await loadServerDate()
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

  const latest = buildLatest(morning || {}, evening || {}, today)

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
  const today = await loadServerDate()
  // 事件回退需要今日 evening；今日链失败时按"没有今日 evening"处理
  const evening = await loadToday().then(r => r.evening).catch(() => null)

  // 优先用 manifest 索引精确拉取；索引缺失或不可用时回退 30 天盲扫
  const manifest = await loadManifest()
  const days = manifest
    ? await fetchFromManifest(manifest, today)
    : await scanRecentDays(today)

  const history = buildHistory(days)
  const events = buildEvents(evening, days)

  // 部分日期请求失败：历史表会缺行，必须让用户知道，而不是静默当作"那天没数据"
  const failedDates = days.filter(d => d.failed).map(d => d.date).sort().reverse()

  console.log('[CashPro] 历史数据加载完成:', {
    source: manifest ? 'manifest' : 'scan',
    historyCount: history.length,
    eventsCount: events.length,
    failedDates: failedDates.length,
  })

  return {
    history,
    events,
    source: manifest ? 'manifest' : 'scan',
    failedDates,
    incomplete: failedDates.length > 0,
  }
}

export function clearCache() {
  todayPromise = null
  historyPromise = null
  manifestCache = null
}

/** 只重置今日链（今日加载失败后重试，不影响已成功的历史区块） */
export function resetToday() { todayPromise = null }

/** 只重置历史链（历史加载失败后重试，不影响已成功的今日区块） */
export function resetHistory() {
  historyPromise = null
  // 索引可能因数据更新而失效，重试时一并重新读取
  manifestCache = null
}

/* ─── 合并 latest ──────────────────────────── */

/**
 * 合并当日 morning + evening。
 * date 用服务器日期而不是文件内 date 字段：文件按服务器日期命名并请求，
 * 两者不一致时以请求日期为准，标题才不会与「当日」错位。
 */
function asRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null
}

function buildLatest(morning, evening, date) {
  return {
    date:              date || morning.date || evening.date || '',
    summary:           morning.summary || '',
    sentiment:         morning.sentiment || '中性',
    bullishDirections: morning.bullishDirections || [],
    bearishDirections: morning.bearishDirections || [],
    ranking:           morning.ranking || null,
    // v3.1.0 全板块预判矩阵：盘前给预判，盘后给尾盘结果，按板块名合并
    sectorForecast:    Array.isArray(morning.sectorForecast) ? morning.sectorForecast : [],
    sectorResults:     Array.isArray(evening.sectorResults) ? evening.sectorResults : [],
    hitResult:         evening.hitResult || '',
    // v2.9.0 复盘量化评分（可选字段，缺失时前端按命中结果折算）
    score:             Number.isFinite(evening.score) ? evening.score : null,
    scoreDetail:       evening.scoreDetail && typeof evening.scoreDetail === 'object'
      ? evening.scoreDetail
      : null,
    morningMeta: asRecord(morning.meta),
    eveningMeta: asRecord(evening.meta),
    sentimentDetail: asRecord(morning.sentimentDetail),
    rankingDetails: Array.isArray(morning.rankingDetails) ? morning.rankingDetails.filter(asRecord) : [],
    morningReference: asRecord(evening.morningReference),
    marketOverview: asRecord(evening.marketOverview),
    hitStatistics: asRecord(evening.hitStatistics),
    marketReview: typeof evening.marketReview === 'string' ? evening.marketReview : '',
    predictionReview: typeof evening.predictionReview === 'string' ? evening.predictionReview : '',
    fullReview: typeof evening.fullReview === 'string' ? evening.fullReview : '',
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

/* ─── 按 manifest 索引精确拉取（v2.3.0）──────── */
/*
 * 只请求索引里标记为存在的文件，返回结构与 scanRecentDays() 一致，
 * 上层 buildHistory() / buildEvents() 无需改动。
 * excludeDate：今日（已由今日链单独拉过），不再重复请求。
 */

async function fetchFromManifest(manifest, todayDate, maxDays = 30) {
  const base = new Date(`${todayDate}T00:00:00`)
  const oldest = new Date(base)
  oldest.setDate(oldest.getDate() - maxDays)
  const oldestStr = fmtDate(oldest)

  const dates = Object.keys(manifest.dates)
    .filter(date => date !== todayDate && date < todayDate && date >= oldestStr)
    .sort()
    .reverse()

  const tasks = dates.map(date => {
    const flags = manifest.dates[date]
    return Promise.all([
      flags.morning ? fetchOptional(morningURL(date)) : Promise.resolve(null),
      flags.evening ? fetchOptional(eveningURL(date)) : Promise.resolve(null),
    ])
      .then(([m, e]) => ({ date, morning: m, evening: e, failed: false }))
      .catch(() => ({ date, morning: null, evening: null, failed: true }))
  })

  const results = await Promise.all(tasks)
  if (results.length && results.every(r => r.failed)) {
    throw new Error('历史数据加载失败')
  }

  return results
}

/* ─── 历史表格行（必须带 fullReport，否则行点击无内容可展示）── */

function buildHistory(days) {
  return days
    .filter(d => d.morning && d.evening)
    .map(d => buildLatest(d.morning, d.evening, d.date))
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

/* ═══════════════════════════════════════════════
   全板块预判矩阵（v3.1.0）

   覆盖范围固定为板块清单里的 89 个板块，顺序即清单顺序（不随数据变动重排）。
   数据侧按板块名提供两组可选数组：
     morning.sectorForecast[] = { sector, prevChange, forecast, reason }
     evening.sectorResults[]  = { sector, closeChange, hit }
   任一字段缺失时该格渲染「—」，绝不猜值；命中与否优先用数据侧结论，
   缺失时才由「预测方向 vs 尾盘涨跌」推出，并在 UI 上标明是推算值。
   ═══════════════════════════════════════════════ */

/** 预测方向归一化：数据侧可能给中文、也可能给英文枚举 */
const FORECAST_DIRECTIONS = {
  '看涨': '看涨', '涨': '看涨', '看多': '看涨', '多': '看涨', 'up': '看涨', 'bull': '看涨',
  '看跌': '看跌', '跌': '看跌', '看空': '看跌', '空': '看跌', 'down': '看跌', 'bear': '看跌',
  '震荡': '震荡', '平': '震荡', '中性': '震荡', 'flat': '震荡', 'neutral': '震荡',
  '弃权': '弃权', '不评级': '弃权', 'abstain': '弃权',
}

export function normalizeForecast(raw) {
  const v = String(raw || '').trim()
  if (!v) return ''
  return FORECAST_DIRECTIONS[v] || FORECAST_DIRECTIONS[v.toLowerCase()] || v
}

/** 百分比数值归一化：接受 1.23 / "1.23" / "1.23%" / "-0.5"，非法值返回 null */
function pctValue(raw) {
  if (Number.isFinite(raw)) return raw
  const text = String(raw == null ? '' : raw).trim().replace(/%$/, '')
  if (!text) return null
  const n = Number(text)
  return Number.isFinite(n) ? n : null
}

/** 板块名索引：只保留清单内的板块，按名称去重（同名取首条） */
function bySectorName(list) {
  const map = new Map()
  if (!Array.isArray(list)) return map
  list.forEach(item => {
    if (!item || typeof item !== 'object') return
    const name = String(item.sector || item.name || '').trim()
    if (!name || map.has(name)) return
    map.set(name, item)
  })
  return map
}

/**
 * 命中判定：显式 hit 优先（true/false 或 命中/未命中 文案），
 * 否则按「看涨→涨、看跌→跌、震荡→|涨跌|≤1%」推算；无法判断返回 null。
 */
export function resolveHit(forecast, closeChange, explicit) {
  if (typeof explicit === 'boolean') return { hit: explicit, derived: false }
  const text = String(explicit == null ? '' : explicit).trim()
  if (text) {
    if (['命中', '是', '对', 'true', 'yes'].includes(text.toLowerCase())) return { hit: true, derived: false }
    if (['未命中', '否', '错', 'false', 'no'].includes(text.toLowerCase())) return { hit: false, derived: false }
  }

  const dir = normalizeForecast(forecast)
  if (!dir || dir === '弃权' || closeChange === null) return { hit: null, derived: false }

  if (dir === '看涨') return { hit: closeChange > 0, derived: true }
  if (dir === '看跌') return { hit: closeChange < 0, derived: true }
  if (dir === '震荡') return { hit: Math.abs(closeChange) <= 1, derived: true }
  return { hit: null, derived: false }
}

/**
 * 预判矩阵行：始终返回清单里全部板块（顺序与清单一致）。
 * 每个板块合并盘前预判与盘后结果，缺失字段留空由组件渲染占位。
 */
export function sectorMatrix(latest) {
  const forecasts = bySectorName(latest && latest.sectorForecast)
  const results = bySectorName(latest && latest.sectorResults)

  return SECTOR_UNIVERSE.map(({ name, code }) => {
    const f = forecasts.get(name) || {}
    const r = results.get(name) || {}

    const prevChange = pctValue(f.prevChange != null ? f.prevChange : f.change)
    const closeChange = pctValue(r.closeChange != null ? r.closeChange : r.change)
    const forecast = normalizeForecast(f.forecast || f.direction)
    const { hit, derived } = resolveHit(forecast, closeChange, r.hit != null ? r.hit : f.hit)

    return {
      name,
      code,
      prevChange,
      forecast,
      reason: String(f.reason || '').trim(),
      closeChange,
      hit,
      hitDerived: derived,
      review: typeof r.review === 'string' ? r.review : '',
      reasonType: typeof r.reasonType === 'string' ? r.reasonType : '',
    }
  })
}

/** 矩阵统计：已出预判数、已结算数、命中数与命中率 */
export function sectorMatrixStats(rows = []) {
  const predicted = rows.filter(row => row.forecast && row.forecast !== '弃权').length
  const settled = rows.filter(row => row.hit !== null).length
  const hits = rows.filter(row => row.hit === true).length

  return {
    total: rows.length,
    predicted,
    settled,
    hits,
    rate: settled ? Math.round((hits / settled) * 1000) / 10 : null,
  }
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
 * 板块评级变动热力图数据。
 *
 * 返回 { dates, sectors, cells }：
 *   dates   — 升序日期（横轴）
 *   sectors — 出现过的全部板块名（纵轴），按最高档位排序
 *   cells   — [xIndex, yIndex, tierIndex] 三元组，tierIndex 0=夯 … 4=拉完了
 *
 * history 行里可能没有 ranking 字段（旧数据），这类日期整列跳过。
 */
export function rankingHeatmap(history = []) {
  const rows = history
    .filter(row => row.ranking && typeof row.ranking === 'object')
    .slice()
    .reverse()                          // 旧 → 新

  if (!rows.length) return {dates: [], sectors: [], cells: []}

  const dates = rows.map(row => row.date)

  // 板块 → 出现过的最高档位（数字越小越好），用于纵轴排序
  const bestTier = new Map()
  rows.forEach(row => {
    RANKING_TIERS.forEach((tier, idx) => {
      sectorNames(row.ranking[tier.key]).forEach(name => {
        const prev = bestTier.get(name)
        if (prev === undefined || idx < prev) bestTier.set(name, idx)
      })
    })
  })

  const sectors = [...bestTier.keys()].sort((a, b) => {
    const d = bestTier.get(a) - bestTier.get(b)
    return d !== 0 ? d : a.localeCompare(b, 'zh-Hans-CN')
  })

  const sectorIndex = new Map(sectors.map((name, i) => [name, i]))
  const cells = []

  rows.forEach((row, x) => {
    RANKING_TIERS.forEach((tier, tierIdx) => {
      sectorNames(row.ranking[tier.key]).forEach(name => {
        const y = sectorIndex.get(name)
        if (y !== undefined) cells.push([x, y, tierIdx])
      })
    })
  })

  return {dates, sectors, cells}
}

/**
 * 评分趋势：把命中结果折算成 0–100 分，并给出 3 期滚动均值。
 * 无命中结果的日期跳过。
 */
export function scoreTrend(history = []) {
  const points = history
    .map(row => ({row, hit: normalizeHitResult(row.hitResult), raw: row.score}))
    .filter(({hit, raw}) => HIT_SCORE[hit] !== undefined || Number.isFinite(raw))
    .slice()
    .reverse()
    .map(({row, hit, raw}) => ({
      date: row.date,
      label: row.date.slice(5),
      // 数据侧显式给了 score 就优先用，否则按命中结果折算
      score: Number.isFinite(raw) ? raw : HIT_SCORE[hit],
      hitResult: hit,
      explicit: Number.isFinite(raw),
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

/** 数值 → 评分等级对象 */
export function scoreLevel(score) {
  if (!Number.isFinite(score)) return null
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

  const explicit = Number.isFinite(latest.score) ? latest.score : null
  const hit = normalizeHitResult(latest.hitResult)
  const derived = HIT_SCORE[hit]

  const score = explicit !== null ? explicit : (derived !== undefined ? derived : null)
  if (score === null) return null

  const rawParts = latest.scoreDetail && typeof latest.scoreDetail === 'object'
    ? latest.scoreDetail
    : null

  const parts = SCORE_PARTS.map(part => {
    const v = rawParts && Number.isFinite(rawParts[part.key]) ? rawParts[part.key] : null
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

  const scores = points.map(p => p.score)
  const sum = scores.reduce((a, b) => a + b, 0)
  const avg = sum / scores.length

  // 最近 3 期与之前 3 期对比，判断在变好还是变差
  let trend = 'flat'
  if (points.length >= 4) {
    const recent = points.slice(-3)
    const earlier = points.slice(-6, -3)
    if (earlier.length) {
      const rAvg = recent.reduce((a, p) => a + p.score, 0) / recent.length
      const eAvg = earlier.reduce((a, p) => a + p.score, 0) / earlier.length
      if (rAvg - eAvg >= 5) trend = 'up'
      else if (eAvg - rAvg >= 5) trend = 'down'
    }
  }

  return {
    count: points.length,
    avg: Math.round(avg * 10) / 10,
    max: Math.max(...scores),
    min: Math.min(...scores),
    latest: points[points.length - 1].score,
    trend,
    level: scoreLevel(Math.round(avg)),
  }
}
