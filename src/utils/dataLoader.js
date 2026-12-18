// 对外保留原有导出。两条链各自缓存 Promise：今日链只等今日两份文件；
// 历史链先发出索引与日期请求，再与今日晚报合并事件来源。
import {buildLatest, buildHistory, buildEvents, buildEventsReport} from './reports.js'
import {fetchReport} from './request.js'
export {getRetryCount, resetRetryCount} from './request.js'
export * from './ranking.js'
export {normalizeForecast, resolveHit, sectorMatrix, sectorMatrixStats} from './sectors.js'
export {
  sentimentLabel, sentimentClass, sentimentIcon, sentimentTextClass,
  hitResultLabel, hitResultClass, hitResultColor, hitResultDescription, normalizeHitResult,
  REVIEW_CATEGORIES, REVIEW_WINDOW, recentReviewDays, sentimentTrend, scoreTrend,
  SCORE_LEVELS, scoreLevel, SCORE_PARTS, reviewScore, scoreSummary,
} from './review.js'

/* ─── 日期工具 ──────────────────────────── */

function pad(n) { return String(n).padStart(2, '0') }

const DISPLAY_TZ = 'Asia/Shanghai'

/** 毫秒时间戳 → 北京时间 'YYYY-MM-DD' */
function fmtServerDate(ms) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: DISPLAY_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(ms))
  const part = type => parts.find(p => p.type === type)?.value || ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

/** 今天 'YYYY-MM-DD'（北京时间：客户端时区或时钟偏差不应改变"今天"的判定） */
function todayStr() { return fmtServerDate(Date.now()) }

/** 纯日期加减（按 UTC 计算，不受本机时区与夏令时影响） */
function shiftDate(date, deltaDays) {
  const [y, m, d] = date.split('-').map(Number)
  const ms = Date.UTC(y, m - 1, d) + deltaDays * 86400000
  const dt = new Date(ms)
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`
}

/* ─── 服务器日期 ──────────────────────────── */
/*
 * 标题里的日期必须与数据文件对齐，而客户端时钟可能不准（时区错、手动改表）。
 * 纯静态站没有时间接口，改读任意同源响应的 Date 头——它由服务器在响应时写入。
 * 读不到时（跨域未暴露该头、离线、超时）回退北京时间日期，标题不会因此留空。
 *
 * 时钟与报表缓存分开失效：
 *   - loadServerDate()      同一轮只发一次 HEAD，结果复用于今日链与历史链；
 *   - revalidateServerDate() 页面恢复可见或从首页返回时重新校准；
 *     日期变化则换代（epoch+1）并清空两条报表链；日期不变则由调用方决定是否显式刷新。
 */

const SERVER_DATE_TIMEOUT_MS = 5000

/** 单次 HEAD 取服务器日期；任何失败都回退北京时间今天，且不会挂起 */
async function requestServerDate(timeoutMs = SERVER_DATE_TIMEOUT_MS) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller && timeoutMs
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null
  try {
    const resp = await fetch(manifestURL(), {
      method: 'HEAD',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    })
    const ms = Date.parse(resp.headers.get('date') || '')
    return Number.isFinite(ms) ? fmtServerDate(ms) : todayStr()
  } catch {
    return todayStr()
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** 时钟状态：date 已确认的服务器日期；epoch 每跨一次日（或时钟换代）递增 */
const clock = {date: '', promise: null, revalidating: null, epoch: 0}

export function getServerDate() { return clock.date }
export function getClockEpoch() { return clock.epoch }

/**
 * 服务器当前日期 'YYYY-MM-DD'（北京时间）。
 * 同一轮内只取一次 HEAD；结果缓存，失败回退北京时间今天。
 */
export function loadServerDate() {
  if (clock.date) return Promise.resolve(clock.date)
  if (!clock.promise) {
    clock.promise = requestServerDate()
      .then(date => {
        if (!clock.date) clock.date = date
        return clock.date
      })
      .finally(() => { clock.promise = null })
  }
  return clock.promise
}

/**
 * 重新校准服务器日期。日期变化时：epoch+1，清空今日/历史/索引缓存（掉旧响应）。
 * 返回 {date, previous, changed}。并发调用共用同一次 HEAD。
 */
export function revalidateServerDate() {
  if (clock.revalidating) return clock.revalidating
  clock.revalidating = requestServerDate()
    .then(date => {
      const previous = clock.date
      const changed = !!previous && previous !== date
      if (changed) {
        clock.epoch++
        clearReportCaches()
      }
      clock.date = date
      return {date, previous, changed}
    })
    .finally(() => { clock.revalidating = null })
  return clock.revalidating
}

/* ─── URL 构建 ──────────────────────────── */

const DATA_BASE = import.meta.env?.VITE_DATA_BASE || ''

function morningURL(date) { return `${DATA_BASE}/data/morning/${date}-morning.json` }
function eveningURL(date) { return `${DATA_BASE}/data/evening/${date}-evening.json` }
// 已冻结的旧版晨报可另发日历，避免改变原文散列。
export async function loadMorningCalendar() {
  const result = await fetchReport(`${DATA_BASE}/data/morning/calendar.json`, {retries: 0})
  return result.ok ? result.data : null
}

function manifestURL() { return `${DATA_BASE}/data/manifest.json` }

/* ─── manifest 索引（v2.3.0）────────────────── */
/*
 * 外部定时任务写完 JSON 后调用 scripts/gen-manifest.js 生成 manifest.json，
 * 列出「实际存在的日期 + 该日有哪些文件」。前端据此只请求索引中存在的文件：
 *   无索引 / 无效索引 → 回退到 30 天盲扫，行为与 v2.2.0 一致
 *   有效索引（含 dates 为空对象）→ 只请求索引内日期；有效空索引不再盲扫
 */

let manifestCache = null   // 有效索引对象；null 表示尚未读取
let manifestPromise = null
let manifestLoaded = false // 区分"没有有效索引"与"还没读过"

/** 校验并规整 manifest 结构；无效返回 null，有效空索引返回 {dates:{}, empty:true} */
export function parseManifest(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const dates = raw.dates
  if (!dates || typeof dates !== 'object' || Array.isArray(dates)) return null

  const entries = Object.entries(dates)
  const clean = {}
  let count = 0
  for (const [date, flags] of entries) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    const f = flags && typeof flags === 'object' && !Array.isArray(flags) ? flags : {}
    const morning = f.morning === true
    const evening = f.evening === true
    if (!morning && !evening) continue
    clean[date] = {morning, evening}
    count++
  }

  // 有条目但全部非法 → 索引本身坏了，交给盲扫；空对象是合法的"暂无任何报告"
  if (entries.length > 0 && count === 0) return null
  return {version: raw.version || 1, generatedAt: raw.generatedAt || '', dates: clean, empty: count === 0}
}

/** 读取索引：真实缺失 / HTML 回退 / 无效结构均返回 null；网络错误等也按无索引回退 */
export function loadManifest() {
  if (manifestLoaded) return Promise.resolve(manifestCache)
  if (!manifestPromise) {
    const pending = fetchReport(manifestURL())
      .then(result => {
        const parsed = result.ok ? parseManifest(result.data) : null
        if (!result.ok || parsed === null) {
          console.warn('[CashPro] 索引不可用，回退到 30 天盲扫:', result.ok ? '索引结构非法' : result.reason)
        }
        if (manifestPromise === pending) {
          manifestCache = parsed
          manifestLoaded = true
        }
        return parsed
      })
      .catch(err => {
        // manifest 是优化项，读取失败不应让整个页面失败——按"没有索引"处理
        console.warn('[CashPro] manifest 读取失败，回退到 30 天盲扫:', err.message)
        if (manifestPromise === pending) {
          manifestCache = null
          manifestLoaded = true
        }
        return null
      })
      .finally(() => {
        if (manifestPromise === pending) manifestPromise = null
      })
    manifestPromise = pending
  }
  return manifestPromise
}

/* ─── 缓存（两条链各自缓存 Promise，避免重复请求）───── */

let todayPromise = null
let historyPromise = null
/** 今日链最近一次落定（成功或失败）的状态；历史链据此决定事件来源与是否挂接后续刷新 */
const settledToday = {done: false, result: null, epoch: -1}

export function getCachedToday() {
  return settledToday.done && settledToday.epoch === clock.epoch ? settledToday.result : null
}

function resetSettledToday() {
  settledToday.done = false
  settledToday.result = null
  settledToday.epoch = -1
}

/* ─── 今日数据：2 个请求，首屏优先 ──────────── */

function sideAvailability(result) {
  if (result.ok) return {kind: 'ok', reason: ''}
  if (result.kind === 'notFound' || result.kind === 'htmlFallback') {
    return {kind: 'missing', reason: result.reason}
  }
  return {kind: 'error', reason: result.reason || result.message || '数据加载失败'}
}

async function fetchSide(url) {
  try {
    return await fetchReport(url)
  } catch (err) {
    return {ok: false, kind: 'error', reason: err.message || '数据加载失败', message: err.message}
  }
}

/** refresh: 'missing' 补取缺失的一侧，'all' 检查两侧。并发调用共享在途请求。 */
export function loadToday({refresh} = {}) {
  const previous = settledToday.result
  const shouldRefresh = settledToday.done && (
    refresh === 'all' || (refresh === 'missing' && (!previous?.morning || !previous?.evening))
  )
  if (!todayPromise || shouldRefresh) {
    const epoch = clock.epoch
    settledToday.done = false
    const p = fetchToday(refresh ? previous : null, refresh)
      .then(res => {
        if (todayPromise === p && epoch === clock.epoch) {
          settledToday.done = true
          settledToday.result = res
          settledToday.epoch = epoch
        }
        return res
      })
      .catch(err => {
        if (todayPromise === p && epoch === clock.epoch) {
          settledToday.done = true
          settledToday.result = null
          settledToday.epoch = epoch
          todayPromise = null
        }
        throw err
      })
    todayPromise = p
  }
  return todayPromise
}

async function fetchToday(previous, refresh) {
  const today = await loadServerDate()
  const retained = []
  const loadSide = async (side, url) => {
    const existing = previous?.date === today ? previous[side] : null
    if (existing && refresh === 'missing') return {ok: true, data: existing}
    const result = await fetchSide(url)
    if (existing && !result.ok) {
      retained.push(side)
      return {ok: true, data: existing}
    }
    return result
  }
  const [mRes, eRes] = await Promise.all([
    loadSide('morning', morningURL(today)), loadSide('evening', eveningURL(today)),
  ])

  const morning = mRes.ok ? mRes.data : null
  const evening = eRes.ok ? eRes.data : null
  const availability = {morning: sideAvailability(mRes), evening: sideAvailability(eRes)}

  // 两份文件都不存在：今日数据还没生成（区别于网络/服务端错误）
  if (!morning && !evening) {
    if (availability.morning.kind === 'missing' && availability.evening.kind === 'missing') {
      const err = new Error('今日数据尚未生成')
      err.code = 'EMPTY_TODAY'
      throw err
    }
    const badSides = ['morning', 'evening'].filter(side => availability[side].kind === 'error')
    const reason = availability[badSides[0]]?.reason || '今日数据加载失败'
    const err = new Error(reason)
    err.code = 'TODAY_FAILED'
    // 'morning' | 'evening' | 'both'：页面据此给出哪一侧失败的空态文案
    err.side = badSides.length > 1 ? 'both' : (badSides[0] || 'both')
    throw err
  }

  const latest = buildLatest(morning, evening, today)

  console.log('[CashPro] 今日数据加载完成:', {
    date: latest.date,
    morning: availability.morning.kind,
    evening: availability.evening.kind,
  })

  return {date: today, latest, morning, evening, availability, retained}
}

/* ─── 历史数据：30 天回溯，独立状态 ──────────── */

export function loadHistory() {
  if (!historyPromise) {
    const p = fetchHistory(() => historyPromise === p).catch(err => {
      if (historyPromise === p) historyPromise = null
      throw err
    })
    historyPromise = p
  }
  return historyPromise
}

async function fetchHistory(isCurrent) {
  const today = await loadServerDate()
  const epoch = clock.epoch
  if (!isCurrent()) throw staleHistoryError()

  // D07：先发索引与历史日期请求；今日链并行进行，但历史结果不被今日晚报阻塞。
  // 今日晚报的优先级不变：它完成后由 eventsRefresh 重算事件；历史行本身不依赖它。
  const manifest = await loadManifest()
  if (!isCurrent()) throw staleHistoryError()
  const days = manifest
    ? await fetchFromManifest(manifest, today)
    : await scanRecentDays(today)
  if (!isCurrent() || epoch !== clock.epoch) throw staleHistoryError()

  const history = buildHistory(days)
  const calendar = days
    .filter(day => day.morning?.keyEvents && day.morning.date === day.date)
    .sort((a, b) => b.date.localeCompare(a.date))[0]?.morning
  const failedDates = days.filter(d => d.failed).map(d => d.date).sort().reverse()
  const failures = days
    .filter(d => d.failed)
    .flatMap(d => d.failures.map(f => ({date: d.date, ...f})))
  // 仅单边（只有早报或只有晚报、且没有请求失败）的日期：不成历史行，但空态提示要说明它们不是"没有数据"
  const singleSidedDates = days
    .filter(d => (d.morning || d.evening) && !(d.morning && d.evening) && !d.failed)
    .map(d => d.date)

  // 事件转换与历史记录隔离：事件数据再异常也不影响已构建的历史行
  const eventResult = evening => {
    try {
      const report = buildEventsReport(evening, days)
      return {events: report.events, eventMeta: {dropped: report.dropped, sourceDate: report.sourceDate, fromToday: report.fromToday}}
    } catch (err) {
      console.warn('[CashPro] 事件解析失败，已忽略:', err.message)
      return {events: [], eventMeta: {dropped: 0, sourceDate: '', fromToday: false}}
    }
  }

  const todaySettledThisRound = settledToday.done && settledToday.epoch === epoch
  const first = eventResult(todaySettledThisRound ? settledToday.result?.evening : null)

  console.log('[CashPro] 历史数据加载完成:', {
    source: manifest ? (manifest.empty ? 'manifest-empty' : 'manifest') : 'scan',
    historyCount: history.length,
    eventsCount: first.events.length,
    droppedEvents: first.eventMeta.dropped,
    failedDates: failedDates.length,
  })

  // 今日晚报尚未落定时挂接后续重算；它已失败则按"没有今日 evening"处理，沿用历史回退来源，
  // 不为此重试今日链（今日链的重试只由用户触发）。
  let eventsRefresh = null
  if (!todaySettledThisRound) {
    const pending = todayPromise || loadToday().catch(() => null)
    eventsRefresh = Promise.resolve(pending)
      .then(r => (isCurrent() && epoch === clock.epoch ? {...eventResult(r?.evening), epoch} : null))
      .catch(() => (isCurrent() && epoch === clock.epoch ? {...first, epoch} : null))
  }

  return {
    history,
    calendar,
    events: first.events,
    eventMeta: first.eventMeta,
    eventsForEvening: eventResult,
    source: manifest ? 'manifest' : 'scan',
    failedDates,
    failures,
    incomplete: failedDates.length > 0,
    singleSidedDates,
    epoch,
    eventsRefresh,
  }
}

function staleHistoryError() {
  const err = new Error('服务器日期已切换，正在重新加载')
  err.code = 'STALE_CLOCK'
  return err
}

/** 只清报表缓存与索引缓存，不动时钟（显式同日刷新、失败重试共用） */
function clearReportCaches() {
  todayPromise = null
  historyPromise = null
  manifestCache = null
  manifestLoaded = false
  manifestPromise = null
  resetSettledToday()
}

/**
 * 显式清空报表缓存（同日刷新用）：时钟保留，下一轮请求沿用已确认的服务器日期。
 */
export function clearCache() {
  clearReportCaches()
}

/** 只重置今日链（今日加载失败后重试，或同日显式刷新今日，不影响历史） */
export function resetToday() {
  todayPromise = null
  resetSettledToday()
}

/** 只重置历史链（历史加载失败后重试，或同日显式刷新历史，不影响今日） */
export function resetHistory() {
  historyPromise = null
  // 索引可能因数据更新而失效，重试时一并重新读取
  manifestCache = null
  manifestLoaded = false
  manifestPromise = null
}

/* ─── 单日请求 ──────────────────────────── */

/**
 * 取一侧报告文件。返回 {ok, data?, kind?, reason?}，kind 为 missing（404/HTML 回退）或 error。
 */
async function fetchSideForDay(url) {
  try {
    const result = await fetchReport(url)
    if (result.ok) return {ok: true, data: result.data}
    return {ok: false, kind: 'missing', reason: result.reason}
  } catch (err) {
    return {ok: false, kind: 'error', reason: err.message || '请求失败'}
  }
}

/**
 * 两种索引策略共享单日失败语义：
 *   - 索引承诺存在的文件缺失（404 / HTML 回退）或请求失败，都记为失败并写明原因；
 *   - 盲扫时 404 / HTML 回退是休市日常态，不算失败；5xx、坏 JSON、超时才算失败。
 */
async function fetchDay(date, flags = null) {
  const expectMorning = flags ? flags.morning === true : true
  const expectEvening = flags ? flags.evening === true : true
  const manifestMode = flags !== null
  const [m, e] = await Promise.all([
    expectMorning || !manifestMode ? fetchSideForDay(morningURL(date)) : Promise.resolve(null),
    expectEvening || !manifestMode ? fetchSideForDay(eveningURL(date)) : Promise.resolve(null),
  ])

  const failures = []
  const judge = (kind, side, res) => {
    if (!res) return
    if (res.ok) return
    if (res.kind === 'missing') {
      if (manifestMode) {
        failures.push({file: side, kind: 'missing', reason: `索引标记存在但文件缺失：${res.reason}`})
      }
      return
    }
    failures.push({file: side, kind: 'error', reason: res.reason})
  }
  judge('morning', 'morning', m)
  judge('evening', 'evening', e)

  return {
    date,
    morning: m && m.ok ? m.data : null,
    evening: e && e.ok ? e.data : null,
    failed: failures.length > 0,
    failures,
  }
}

async function collectDays(tasks) {
  const results = await Promise.all(tasks)
  if (results.length && results.every(day => day.failed)) throw new Error('历史数据加载失败')
  return results
}

/** 盲扫同时在途的文件请求上限；每天 2 个文件（早报 + 晚报），故按天并发为其一半 */
export const SCAN_CONCURRENCY = 6

async function mapWithLimit(items, limit, worker) {
  const results = new Array(items.length)
  let next = 0
  const run = async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await worker(items[index], index)
    }
  }
  const workers = Array.from({length: Math.min(limit, items.length)}, run)
  await Promise.all(workers)
  return results
}

/* ─── 近 N 天扫描（新 → 旧，有限并发）────── */

async function scanRecentDays(todayDate, days = 30) {
  const dates = []
  for (let i = 1; i <= days; i++) dates.push(shiftDate(todayDate, -i))
  const dayLimit = Math.max(1, Math.floor(SCAN_CONCURRENCY / 2))
  return collectDays(await mapWithLimit(dates, dayLimit, date => fetchDay(date)))
}

async function fetchFromManifest(manifest, todayDate, maxDays = 30) {
  const oldestStr = shiftDate(todayDate, -maxDays)
  const dates = Object.keys(manifest.dates)
    .filter(date => date !== todayDate && date < todayDate && date >= oldestStr)
    .sort()
    .reverse()

  return collectDays(dates.map(date => fetchDay(date, manifest.dates[date])))
}
