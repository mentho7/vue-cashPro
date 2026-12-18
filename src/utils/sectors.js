import SECTOR_UNIVERSE from '../data/sectors.json' with { type: 'json' }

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
  // 契约只有四种方向：无法识别的值按"未出预判"处理，不再原样透传
  return FORECAST_DIRECTIONS[v] || FORECAST_DIRECTIONS[v.toLowerCase()] || ''
}

/** 契约内的四种预判方向 */
export const FORECAST_VALUES = ['看涨', '看跌', '震荡', '弃权']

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

  if (typeof closeChange !== 'number' || !Number.isFinite(closeChange)) return { hit: null, derived: false }
  const dir = normalizeForecast(forecast)
  if (!dir || dir === '弃权') return { hit: null, derived: false }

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

/** 对已有顺序的矩阵行组合筛选。空字符串方向表示无预判，null 命中表示未结算。 */
export function filterSectorRows(rows, query = '', direction = null, hit = undefined) {
  const keyword = query.trim().toLowerCase()
  return rows.filter(row =>
    row.name.toLowerCase().includes(keyword)
    && (direction === null || row.forecast === direction)
    && (hit === undefined || row.hit === hit)
  )
}

/**
 * 矩阵统计：
 *   已出预判（predicted）= 预判为契约内方向（看涨/看跌/震荡）的条数；弃权或未知方向不计入；
 *   已结算（settled）= 有命中结论（显式 hit 或可推算）的条数，弃权带显式 hit 也算已结算；
 *   命中率 = 命中 / 已结算。震荡是否计入分母由 page 文案说明。
 * directions = 仅看涨/看跌的"涨跌方向"小计，用于与晚报方向命中率逐日核对（矩阵口径另可结算震荡）。
 */
export function sectorMatrixStats(rows = []) {
  const list = Array.isArray(rows) ? rows : []
  const predicted = list.filter(row => ['看涨', '看跌', '震荡'].includes(normalizeForecast(row.forecast))).length
  const settled = list.filter(row => row.hit !== null && row.hit !== undefined).length
  const hits = list.filter(row => row.hit === true).length
  const directions = list.filter(row => ['看涨', '看跌'].includes(normalizeForecast(row.forecast)))
  const settledDirections = directions.filter(row => row.hit !== null && row.hit !== undefined)
  const hitDirections = settledDirections.filter(row => row.hit === true).length

  return {
    total: list.length,
    predicted,
    settled,
    hits,
    rate: settled ? Math.round((hits / settled) * 1000) / 10 : null,
    directions: {
      predicted: directions.length,
      settled: settledDirections.length,
      hits: hitDirections,
      rate: settledDirections.length ? Math.round((hitDirections / settledDirections.length) * 1000) / 10 : null,
    },
  }
}

export function sectorPerformance(history) {
  const byName = new Map()
  for (const day of history) {
    if (!day.sectorResults?.length) continue
    const bullish = new Set(day.legacyBullishSectors)
    const bearish = new Set(day.legacyBearishSectors)
    for (const row of sectorMatrix(day)) {
      const direction = row.forecast || (bullish.has(row.name) ? '看涨' : bearish.has(row.name) ? '看跌' : '')
      if ((direction !== '看涨' && direction !== '看跌') || row.hit === null) continue
      const item = byName.get(row.name) || { name: row.name, settled: 0, hits: 0 }
      item.settled += 1
      if (row.hit) item.hits += 1
      byName.set(row.name, item)
    }
  }
  return [...byName.values()]
    .map(item => ({ ...item, rate: Math.round(1000 * item.hits / item.settled) / 10 }))
    .sort((a, b) => b.settled - a.settled || a.name.localeCompare(b.name, 'zh-CN'))
}
