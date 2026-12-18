// 只读检查。允许单边报告和旧版枚举，历史统计按前端实际规则计算。
import {readFileSync, readdirSync} from 'node:fs'
import {join} from 'node:path'
import {buildLatest} from '../src/utils/reports.js'
import {normalizeHitResult, REVIEW_CATEGORIES, SCORE_PARTS, validScore} from '../src/utils/review.js'
import {FORECAST_VALUES, normalizeForecast, sectorMatrix, sectorMatrixStats} from '../src/utils/sectors.js'

const root = process.argv[2] || 'public/data'
const names = new Set(sectorMatrix().map(row => row.name))
const record = value => !!value && typeof value === 'object' && !Array.isArray(value)
const error = message => {
  console.error(message)
  process.exitCode = 1
}

function read(file) {
  try {
    const value = JSON.parse(readFileSync(join(root, file), 'utf8'))
    if (record(value)) return value
    error(file + ' 根节点必须为对象')
  } catch (e) {
    error(file + ' 读取失败 ' + e.message)
  }
  return {}
}

function validDay(day) {
  const ms = Date.parse(day + 'T00:00:00Z')
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(ms)
    && new Date(ms).toISOString().slice(0, 10) === day
}

function checkReport(file, day, report) {
  const fail = msg => error(file + ' ' + msg)
  if (report.date !== day) fail('date 与文件名不一致')
  if (report.hitResult && !REVIEW_CATEGORIES.includes(normalizeHitResult(report.hitResult))) fail('未知 hitResult')
  if (report.score != null) {
    if (!validScore(report.score)) fail('score 超出 0–100 范围或不是数字')
    else if (!Number.isInteger(report.score)) fail('score 应为 0–100 的整数')
  }
  if (report.scoreDetail != null) {
    if (!record(report.scoreDetail)) fail('scoreDetail 应为对象')
    else for (const {key} of SCORE_PARTS) {
      const v = report.scoreDetail[key]
      if (v != null && !validScore(v)) fail(`scoreDetail.${key} 超出 0–100 范围或不是数字`)
    }
  }
  for (const key of ['marketEvents', 'events', 'sectorForecast', 'sectorResults']) {
    const list = report[key]
    if (list == null) continue
    if (!Array.isArray(list)) {
      fail(key + ' 应为数组')
      continue
    }
    const seen = new Set()
    list.forEach((item, i) => {
      const label = key + '[' + i + ']'
      if (!key.startsWith('sector')) {
        if (!record(item) && typeof item !== 'string') {
          fail(label + ' 非法事件（应为对象或字符串）')
          return
        }
        if (record(item) && item.date != null && !validDay(String(item.date))) fail(label + ' 事件日期非法 ' + item.date)
        if (record(item) && item.title != null && typeof item.title !== 'string') fail(label + ' 事件 title 应为字符串')
        if (record(item) && item.tag != null && typeof item.tag !== 'string') fail(label + ' 事件 tag 应为字符串')
        return
      }
      const name = String(item?.sector || item?.name || '').trim()
      if (!names.has(name) || seen.has(name)) fail(label + ' 未知或重复板块 ' + name)
      seen.add(name)
      const rawDirection = item?.forecast ?? item?.direction
      if (rawDirection != null && rawDirection !== '' && !FORECAST_VALUES.includes(normalizeForecast(rawDirection))) {
        fail(label + ' 未知预判 ' + rawDirection)
      }
      if (key === 'sectorResults' && item?.hit != null && typeof item.hit !== 'boolean' && typeof item.hit !== 'string') {
        fail(label + ' hit 应为布尔或文案')
      }
    })
  }
}

const {dates} = read('manifest.json')
if (!record(dates)) throw new Error('manifest.dates 必须为对象')
const files = new Map()
for (const kind of ['morning', 'evening']) {
  const suffix = '-' + kind + '.json'
  let entries = []
  try {
    entries = readdirSync(join(root, kind))
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  for (const name of entries.filter(name => name.endsWith(suffix))) {
    const day = name.slice(0, -suffix.length)
    const file = join(kind, name)
    if (dates[day]?.[kind] !== true) error(file + ' 未被索引')
    const report = read(file)
    checkReport(file, day, report)
    if (!files.has(day)) files.set(day, {})
    files.get(day)[kind] = report
  }
}

const summary = []
for (const [day, flags] of Object.entries(dates)) {
  if (!validDay(day) || !record(flags) || (flags.morning !== true && flags.evening !== true)) {
    error(day + ' 无效索引')
    continue
  }
  const pair = files.get(day) || {}
  for (const kind of ['morning', 'evening']) {
    if (flags[kind] === true && !pair[kind]) error(day + ' 缺少 ' + kind)
  }
  if (!pair.morning || !pair.evening) continue
  const rows = sectorMatrix(buildLatest(pair.morning, pair.evening, day))
  const matrix = sectorMatrixStats(rows)
  const directions = matrix.directions
  const stats = pair.evening.hitStatistics
  summary.push({日期: day, 矩阵预判: matrix.predicted, 矩阵结算: matrix.settled, '矩阵命中率(含震荡)': matrix.rate,
    涨跌预判: directions.predicted, 涨跌结算: directions.settled, 涨跌命中率: directions.rate,
    晚报预判: stats?.predictedCount, 晚报命中率: stats?.hitRate})
}
console.table(summary)
console.log('索引日期', Object.keys(dates).length, '完整早晚报', summary.length)
