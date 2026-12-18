import test from 'node:test'
import assert from 'node:assert/strict'
import {buildEvents, buildHistory, buildLatest, countdownView} from '../src/utils/reports.js'
import {filterSectorRows, sectorMatrix, sectorMatrixStats, sectorPerformance, resolveHit} from '../src/utils/sectors.js'
import {rankingRows, rankingHeatmap} from '../src/utils/ranking.js'
import {hitStats, reviewScore, scoreTrend, sentimentTrend} from '../src/utils/review.js'
import {buildFullMarkdown, hitStats as exportStats} from '../src/utils/exporter.js'

test('请求日期优先，历史仅收录成对早晚报', () => {
  const morning = {date: '2026-01-01', fullReport: '# 全文'}
  const rows = buildHistory([{morning}, {evening: {}}, {date: '2026-01-02', morning, evening: {}}])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].date, '2026-01-02')
  assert.ok(buildFullMarkdown(rows[0]).endsWith('# 全文\n'))
})

test('新版主题去重、去冲突、限五项，旧版保留行业明细', () => {
  const input = {meta: {version: 'cashpro-morning-v5.3'},
    bullishDirections: [' 电机', '电机', '无', 'A', 'B', 'C', 'D', 'E', 'F'], bearishDirections: ['A']}
  const latest = buildLatest(input, {})
  assert.deepEqual(latest.bullishDirections, ['电机', 'B', 'C', 'D', 'E'])
  assert.deepEqual(latest.bearishDirections, [])
  const legacy = buildLatest({bullishDirections: ['电机']}, {})
  assert.deepEqual(legacy.legacyBullishSectors, ['电机'])
  assert.deepEqual(legacy.bullishDirections, ['高端制造'])
})

test('事件优先今日，缺失时回退最近晚报并保留事件日期', () => {
  const days = [{evening: {}}, {evening: {date: '01', marketEvents: [
    {date: '03', direction: '利好', sector: '电机', event: '发布'},
    '利空出口板块：变化',
  ]}}]
  assert.deepEqual(buildEvents(null, days), [
    {date: '03', title: '发布', tag: '利好 · 电机'},
    {date: '01', title: '变化', tag: '利空 · 出口'},
  ])
  const event = {date: '04', title: '会议', tag: '政策'}
  assert.deepEqual(buildEvents({events: [event]}, days), [event])
})

test('显式结果优先，震荡包含正负 1%，弃权和缺值不推算', () => {
  assert.deepEqual(resolveHit('up', 2, false), {hit: false, derived: false})
  for (const n of [-1, 1]) assert.equal(resolveHit('flat', n).hit, true)
  assert.equal(resolveHit('flat', 1.01).hit, false)
  assert.equal(resolveHit('弃权', 1).hit, null)
  assert.equal(resolveHit('看跌', null).hit, null)
})

test('板块固定顺序、重复取首条，历史方向统计排除震荡', () => {
  const day = {
    sectorForecast: [{sector: '电机', forecast: 'up'}, {sector: '电机', forecast: 'down'}, {sector: '银行', forecast: 'flat'}],
    sectorResults: [{sector: '电机', closeChange: '2%'}, {sector: '银行', closeChange: -2}],
  }
  const rows = sectorMatrix(day)
  assert.equal(rows[0].name, '电机')
  assert.deepEqual(sectorMatrixStats(rows), {
    total: 89, predicted: 2, settled: 2, hits: 1, rate: 50,
    directions: {predicted: 1, settled: 1, hits: 1, rate: 100},
  })
  assert.deepEqual(sectorPerformance([day]), [{name: '电机', hits: 1, settled: 1, rate: 100}])
})

test('板块筛选同时匹配名称、预判方向和命中状态，保留排序与全量数据', () => {
  const rows = [
    {name: 'IT服务', forecast: '看涨', hit: true},
    {name: '通信服务', forecast: '看涨', hit: false},
    {name: '医疗服务', forecast: '看跌', hit: false},
    {name: '教育', forecast: '', hit: null},
    {name: '其他社会服务', forecast: '看涨', hit: false},
  ]
  const stats = sectorMatrixStats(rows)
  assert.deepEqual(filterSectorRows(rows, ' it '), [rows[0]])
  assert.deepEqual(filterSectorRows(rows, '服务', '看涨', false), [rows[1], rows[4]])
  assert.deepEqual(filterSectorRows(rows, '', '', null), [rows[3]])
  assert.deepEqual(filterSectorRows(rows, '教育', '看涨', true), [])
  assert.deepEqual(filterSectorRows(rows), rows)
  assert.deepEqual(sectorMatrixStats(rows), stats)
})

test('历史与导出共享最近五个有效复盘日，兼容简写', () => {
  const history = ['未知', '对', '部分', '错', '准确', '命中', '错误'].map(hitResult => ({hitResult}))
  assert.equal(exportStats, hitStats)
  assert.deepEqual(hitStats(history), {
    window: history.slice(1, 6), total: 5, accurate: 3, partial: 1, deviation: 1, accuratePct: 60,
  })
  assert.equal(hitStats([]).total, 0)
})

test('显式零分优先，趋势按时间升序，均线只取最近三期', () => {
  const rows = ['对', '错', '部分', '对'].map((hitResult, i) => ({date: '2026-01-0' + (4-i), hitResult}))
  rows[0].score = 0
  assert.equal(reviewScore(rows[0]).score, 0)
  assert.deepEqual(scoreTrend(rows).map(p => p.movingAvg), [100, 80, 60, 26.7])
  assert.deepEqual(sentimentTrend([{sentiment: '中性', sentimentDetail: {available: false}}]), [])
})

test('旧评级留空五档，热力图跳过缺失日期', () => {
  assert.equal(rankingRows(null).length, 5)
  assert.deepEqual(rankingHeatmap([{date: '03', ranking: {s: [' 电机 ']}}, {}, {date: '01', ranking: {b: ['电机']}}]),
    {dates: ['01', '03'], sectors: ['电机'], cells: [[0, 0, 2], [1, 0, 0]]})
})

test('晨报独立提供倒计时，跨年按自然日递减，当日显示零，过期不显示负数', () => {
  const date = '2026-12-31'
  const keyEvents = {
    delivery: {date: '2027-01-15', daysLeft: 15},
    nonfarm: {date: '2027-01-08', daysLeft: 8},
    fomc: {date: '2027-01-28', daysLeft: 28},
  }
  const report = buildLatest({date, keyEvents}, null, date)
  assert.deepEqual(countdownView(report, '2027-01-08').map(event => event.daysLeft), [0, 7, 20])
  assert.deepEqual(countdownView(report, '2027-01-09').map(event => event.daysLeft), [6, 19, null])
  assert.deepEqual(countdownView(buildLatest({date}, {keyEvents}, date), date), [])
})

test('晨报日历忽略非法日期、错误天数和缺失项', () => {
  const date = '2027-02-28'
  const keyEvents = {
    delivery: {date: '2027-02-29', daysLeft: 1},
    nonfarm: {date: '2027-03-01', daysLeft: 2},
  }
  assert.deepEqual(countdownView({date, keyEvents}, date).map(event => event.daysLeft), [null, null, null])
})
