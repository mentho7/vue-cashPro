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
