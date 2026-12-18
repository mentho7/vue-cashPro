import SECTOR_UNIVERSE from '../data/sectors.json' with { type: 'json' }
import {validScore} from './review.js'

function asRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null
}

// v5.3 主题由晨报按证据强度排序。旧版行业列表按同向覆盖率归纳，仅供展示。
const directionGroups = {
  '科技': ['半导体', '元件', '光学光电子', '通信设备', '计算机设备', 'IT服务', '软件开发', '通信服务', '消费电子', '其他电子', '电子化学品'],
  '高端制造': ['电机', '自动化设备', '工程机械', '专用设备', '通用设备', '轨交设备'],
  '汽车产业': ['汽车零部件', '汽车整车'],
  '新能源': ['电池', '其他电源设备', '风电设备', '光伏设备'],
  '电力公用': ['电力', '电网设备', '燃气'],
  '传统能源': ['煤炭开采加工', '石油加工贸易', '油气开采及服务'],
  '国防军工': ['军工电子', '军工装备'],
  '金属资源': ['贵金属', '金属新材料', '小金属', '工业金属', '能源金属', '钢铁'],
  '基础化工': ['化学原料', '化学制品', '化学纤维', '农化制品', '橡胶制品', '塑料制品', '非金属材料'],
  '地产基建': ['房地产', '建筑材料', '建筑装饰'],
  '绿色环保': ['环保设备', '环境治理'],
  '家居家电': ['家居用品', '厨卫电器', '小家电', '白色家电', '黑色家电'],
  '大众消费': ['造纸', '包装印刷', '食品加工制造', '饮料制造', '白酒', '美容护理', '服装家纺', '纺织制造', '贸易', '零售', '互联网电商'],
  '农业': ['农产品加工', '种植业与林业', '养殖业'],
  '交通运输': ['公路铁路运输', '机场航运', '物流', '港口航运'],
  '大金融': ['多元金融', '证券', '保险', '银行'],
  '文旅服务': ['教育', '其他社会服务', '旅游及酒店'],
  '传媒娱乐': ['文化传媒', '影视院线', '游戏'],
  '医药健康': ['中药', '医疗服务', '医疗器械', '医药商业', '化学制药', '生物制品'],
}

function directionList(input) {
  if (!Array.isArray(input)) return []
  return [...new Set(input.filter(item => typeof item === 'string')
    .map(item => item.trim()).filter(item => item && item !== '无'))]
}

function directionSummary(morning) {
  const up = directionList(morning.bullishDirections)
  const down = directionList(morning.bearishDirections)
  const upSet = new Set(up)
  const downSet = new Set(down)
  const legacy = !['cashpro-morning-v5.3', 'cashpro-morning-v5.4'].includes(morning.meta?.version)
    && SECTOR_UNIVERSE.some(({ name }) => upSet.has(name) || downSet.has(name))
  if (!legacy) {
    return {
      bullishDirections: up.filter(name => !downSet.has(name)).slice(0, 5),
      bearishDirections: down.filter(name => !upSet.has(name)).slice(0, 5),
    }
  }

  const groups = Object.entries(directionGroups).map(([name, members]) => {
    const positive = members.filter(member => upSet.has(member)).length
    const negative = members.filter(member => downSet.has(member)).length
    return { name, balance: positive - negative, size: members.length }
  })

  function strongest(sign) {
    return groups.filter(group => sign * group.balance > 0)
      .sort((a, b) => sign * (b.balance / b.size - a.balance / a.size)
        || sign * (b.balance - a.balance))
      .slice(0, 5).map(group => group.name)
  }

  return {
    bullishDirections: strongest(1),
    bearishDirections: strongest(-1),
    legacyBullishSectors: up,
    legacyBearishSectors: down,
  }
}

function hasContent(value) {
  const record = asRecord(value)
  return !!record && Object.keys(record).length > 0
}

/**
 * 合并当日 morning + evening。
 * date 用服务器日期而不是文件内 date 字段：文件按服务器日期命名并请求，
 * 两者不一致时以请求日期为准，标题才不会与「当日」错位。
 * 缺失的一侧传 null 或不传：对应字段为空，hasMorning / hasEvening 为 false，
 * 由页面按侧显示空态，而不是拿默认值冒充真实报告。
 */
export function buildLatest(morningInput, eveningInput, date) {
  const morning = asRecord(morningInput) || {}
  const evening = asRecord(eveningInput) || {}
  const hasMorning = hasContent(morningInput)
  const hasEvening = hasContent(eveningInput)
  return {
    date:              date || morning.date || evening.date || '',
    hasMorning,
    hasEvening,
    summary:           typeof morning.summary === 'string' ? morning.summary : '',
    // 早报在外但没给情绪时沿用旧默认「中性」；早报整体缺失时不留推测值
    sentiment:         typeof morning.sentiment === 'string' && morning.sentiment
      ? morning.sentiment : (hasMorning ? '中性' : ''),
    ...directionSummary(morning),
    ranking:           asRecord(morning.ranking),
    // v3.1.0 全板块预判矩阵：盘前给预判，盘后给尾盘结果，按板块名合并
    sectorForecast:    Array.isArray(morning.sectorForecast) ? morning.sectorForecast : [],
    sectorResults:     Array.isArray(evening.sectorResults) ? evening.sectorResults : [],
    hitResult:         evening.hitResult || '',
    // v2.9.0 复盘量化评分（可选字段，缺失或越界时前端按命中结果折算）
    score:             validScore(evening.score) ? evening.score : null,
    scoreDetail:       evening.scoreDetail && typeof evening.scoreDetail === 'object'
      ? evening.scoreDetail
      : null,
    keyEvents: morning.date === date ? asRecord(morning.keyEvents) : null,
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

// 仅合并早晚报齐全的日期。
export function buildHistory(days) {
  return days
    .filter(d => d.morning && d.evening)
    .map(d => buildLatest(d.morning, d.evening, d.date))
}

/* ─── 事件 → 时间线格式 ─────────────── */
/*  v5: 事件为 { date, title, tag }，date 是事件自身日期（通常是未来日期），
    必须优先使用，不能用文件日期覆盖，否则 5 条事件会压成同一天。
    兼容 v4 结构化 { direction, sector, event } 与更早的纯字符串。
    今日 evening 还没生成（盘前时段）时，回退到最近一份有有效事件的 evening。
    先逐项清洗（丢弃 null / 非对象 / 字段类型不对的项并记录数量），再决定回退来源；
    单个坏事件只被丢弃，不会拖垮整段历史或时间线。 */

function textOf(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/** 校验并规整单条事件；无效返回 null。hasDate 标明日期是事件自带还是沿用晚报文件日期 */
function normalizeEvent(item, fallbackDate) {
  if (typeof item === 'string') {
    const text = item.trim()
    if (!text) return null
    return parseLegacyEvent(text, fallbackDate)
  }
  const record = asRecord(item)
  if (!record) return null

  const ownDate = textOf(record.date)
  const hasDate = ownDate !== ''
  const date = hasDate ? ownDate : fallbackDate

  // v5 格式: { date, title, tag }
  const title = textOf(record.title)
  if (title) {
    return {
      date,
      hasDate,
      title,
      tag: textOf(record.tag) || '市场事件',
    }
  }

  // v4 格式: { direction, sector, event }
  const event = textOf(record.event)
  if (!event) return null
  const direction = textOf(record.direction)
  const sector = textOf(record.sector)
  const tag = [direction, sector].filter(Boolean).join(' · ') || textOf(record.tag) || '市场事件'
  return { date, hasDate, title: event, tag }
}

/** 清洗一个事件数组，返回 { events, dropped } */
function cleanEventList(raw, fallbackDate) {
  if (!Array.isArray(raw)) return {events: [], dropped: 0, isList: false}
  const events = []
  let dropped = 0
  for (const item of raw) {
    const normalized = normalizeEvent(item, fallbackDate)
    if (normalized) events.push(normalized)
    else dropped++
  }
  return {events, dropped, isList: true}
}

/** 单个 evening 的有效事件：events 优先，空数组或无有效项时看旧键 marketEvents；先清洗再取舍 */
function eventsOf(evening) {
  return inspectEvening(evening).events
}

function inspectEvening(evening) {
  const record = asRecord(evening)
  if (!record) return {events: [], dropped: 0, sawList: false}
  const fallbackDate = textOf(record.date)
  const primary = cleanEventList(record.events, fallbackDate)
  let dropped = primary.dropped
  let sawList = primary.isList
  let events = primary.events
  if (!events.length && Array.isArray(record.marketEvents)) {
    const legacy = cleanEventList(record.marketEvents, fallbackDate)
    dropped += legacy.dropped
    sawList = true
    events = legacy.events
  }
  return {events, dropped, sawList}
}

/**
 * 事件来源与清洗报告。
 * 返回 { events, dropped, sourceDate, fromToday }；events 保留来源数组顺序。
 */
export function buildEventsReport(evening, days = []) {
  let dropped = 0
  const today = inspectEvening(evening)
  dropped += today.dropped
  if (today.events.length) {
    return {events: today.events, dropped, sourceDate: textOf(asRecord(evening)?.date), fromToday: true}
  }
  for (const day of Array.isArray(days) ? days : []) {
    const inspected = inspectEvening(day && day.evening)
    dropped += inspected.dropped
    if (inspected.events.length) {
      return {events: inspected.events, dropped, sourceDate: textOf(day.evening.date), fromToday: false}
    }
  }
  return {events: [], dropped, sourceDate: '', fromToday: false}
}

export function buildEvents(evening, days = []) {
  return buildEventsReport(evening, days).events.map(({date, title, tag}) => ({date, title, tag}))
}

/**
 * 时间线视图：按日期升序排列（有日期用事件自带日期，无日期沿用来源晚报日期并在 dateLabel 标明）。
 * 只有全部条目都带日期且不早于今天时才叫「未来市场事件」；否则标题改为「近期市场事件」，
 * 避免把昨日或已过期的事件当作未来事件展示。
 */
export function timelineView(events = [], today = '', limit = 5) {
  const valid = (Array.isArray(events) ? events : [])
    .map(item => {
      const event = normalizeEvent(item, '')
      if (!event) return null
      // 已由 buildEventsReport 清洗过的条目带 hasDate：无日期事件沿用来源晚报日期但保留"未注明"标记
      const hasDate = item && typeof item === 'object' && typeof item.hasDate === 'boolean' ? item.hasDate : event.hasDate
      return {...event, hasDate}
    })
    .filter(Boolean)
    .slice()
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .slice(0, limit)
  const shown = valid.map(event => ({
    ...event,
    dateLabel: event.hasDate ? event.date : (event.date ? `日期未注明（来源 ${event.date}）` : '日期未注明'),
  }))
  const allUpcoming = shown.length > 0 && shown.every(event => event.hasDate && event.date >= today)
  return {
    events: shown,
    allUpcoming,
    title: allUpcoming ? '未来市场事件' : '近期市场事件',
    subtitle: allUpcoming ? '未来 5 条重大市场事件' : (shown.length ? `最近 ${shown.length} 条市场事件` : '暂无市场事件'),
  }
}

/** 兼容旧版字符串格式: "可能利空出口板块：美国对华新能源车加征关税..." */
function parseLegacyEvent(text, fallbackDate) {
  let direction = ''
  if (text.includes('利好')) direction = '利好'
  else if (text.includes('利空')) direction = '利空'

  // 提取板块: "可能利空出口板块" → "出口"
  const sectorMatch = text.match(/(?:利好|利空)\s*([^板块：:]*)/)
  const sector = sectorMatch ? sectorMatch[1].trim() : ''

  // 提取事件正文: 冒号后面的部分
  const eventMatch = text.match(/[：:]\s*(.+)/)
  const event = (eventMatch ? eventMatch[1] : text).trim()
  if (!event) return null

  const tag = [direction, sector].filter(Boolean).join(' · ') || '市场事件'
  return { date: fallbackDate, hasDate: false, title: event, tag }
}

const eventNames = {
  delivery: '股指期货交割日',
  nonfarm: '美国非农数据',
  fomc: '美联储议息决议',
}

function calendarDay(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN
  const ms = Date.parse(date)
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(date) ? ms / 86400000 : NaN
}

// 天数以晨报日期为基准，周末和节假日按服务器的北京时间重新扣减。
export function countdownView(report, today) {
  const elapsed = calendarDay(today) - calendarDay(report?.date)
  if (!report?.keyEvents || !Number.isFinite(elapsed) || elapsed < 0) return []
  return Object.entries(eventNames).map(([key, title]) => {
    const item = report.keyEvents[key]
    const days = calendarDay(item?.date) - calendarDay(report.date)
    if (!Number.isInteger(days) || days !== item.daysLeft || days < elapsed) {
      return {key, title, date: null, daysLeft: null}
    }
    return {key, title, date: item.date, daysLeft: item.daysLeft - elapsed}
  }).sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity))
}
