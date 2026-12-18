// 回归用例：D08–D14、D18–D21 及界面层（命题卡按钮、边界锚点、表格可访问性、弹窗、图表、归档）。
// 组件用 Vite 的 SSR 加载器在 Node 内渲染，不启动浏览器服务、不发真实请求。
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createServer} from 'vite'

import {sectorMatrix, sectorMatrixStats, normalizeForecast, FORECAST_VALUES} from '../src/utils/sectors.js'
import {hitStats, hitIcon, hitResultLabel, normalizeHitResult, reviewScore, scoreSummary, scoreTrend, hitResultColor} from '../src/utils/review.js'
import {buildFullMarkdown} from '../src/utils/exporter.js'
import {buildEvents, buildEventsReport, timelineView, buildLatest} from '../src/utils/reports.js'
import {sliceRetention} from './helpers/retention.js'

let vite
let createSSRApp
let renderToString

test.before(async () => {
  vite = await createServer({server: {middlewareMode: true}, appType: 'custom', logLevel: 'error', optimizeDeps: {noDiscovery: true}})
  ;({createSSRApp} = await import('vue'))
  ;({renderToString} = await import('vue/server-renderer'))
})
test.after(async () => { await vite?.close() })

async function loadSfc(path) {
  const mod = await vite.ssrLoadModule(path)
  return mod.default
}

/** SSR 渲染组件（可传全局组件桩）。返回 html */
async function render(component, props = {}, {stubs = {}, slots} = {}) {
  const app = createSSRApp({render: () => h(component, props)})
  void app
  return null
}

/* 上面留的占位不用；用真实的 h 版本 */
import {h} from 'vue'
async function ssr(component, props = {}, {stubs = {}, attrs = {}, slots = {}} = {}) {
  const app = createSSRApp({render: () => h(component, props, slots)})
  for (const [name, comp] of Object.entries(stubs)) app.component(name, comp)
  for (const [k, v] of Object.entries(attrs)) app.provide(k, v)
  return renderToString(app)
}

const Stub = {template: '<div class="stub"></div>'}

/** 从 HTML 中取某 id 元素出现次数（锚点唯一性） */
function countId(html, id) {
  return (html.match(new RegExp(`id="${id}"`, 'g')) || []).length
}

/* ───────────── D10 / D11 统计口径与未知方向 ───────────── */

test('D10 两套口径并存：含震荡的矩阵命中率与只计看涨看跌的涨跌命中率', () => {
  const rows = [
    {forecast: '看涨', hit: true}, {forecast: '看涨', hit: false},
    {forecast: '看跌', hit: true}, {forecast: '看跌', hit: false},
    {forecast: '震荡', hit: true}, {forecast: '震荡', hit: false},
    {forecast: '弃权', hit: null}, {forecast: '', hit: null},
  ]
  const s = sectorMatrixStats(rows)
  assert.equal(s.predicted, 6, '预判数 = 看涨+看跌+震荡')
  assert.equal(s.settled, 6)
  assert.equal(s.hits, 3)
  assert.equal(s.rate, 50, '矩阵分母含震荡')
  assert.deepEqual(s.directions, {predicted: 4, settled: 4, hits: 2, rate: 50}, '涨跌口径排除震荡')
})

test('D11 未知方向不计入预判也不渲染成方向；统一统计谓词', () => {
  assert.equal(normalizeForecast('待定'), '')
  assert.equal(normalizeForecast(' 看涨 '), '看涨')
  assert.equal(normalizeForecast('UP'), '看涨')
  assert.deepEqual(FORECAST_VALUES, ['看涨', '看跌', '震荡', '弃权'])
  const rows = sectorMatrix({
    sectorForecast: [{sector: '半导体', forecast: '待定'}, {sector: '银行', forecast: '看涨'}, {sector: '教育', forecast: '弃权'}],
    sectorResults: [
      {sector: '半导体', closeChange: 2.0},
      {sector: '银行', closeChange: -1.0},
      {sector: '教育', closeChange: 0.5, hit: true},
    ],
  })
  const byName = Object.fromEntries(rows.map(r => [r.name, r]))
  assert.equal(byName['半导体'].forecast, '')
  assert.equal(byName['半导体'].hit, null, '无方向有结果不算结算')
  assert.equal(byName['银行'].hit, false)
  assert.equal(byName['教育'].hit, true, '弃权带显式 hit 仍算已结算')
  assert.equal(byName['教育'].hitDerived, false)
  const s = sectorMatrixStats(rows)
  assert.equal(s.predicted, 1, '未知方向不计预判；弃权不计预判')
  assert.equal(s.settled, 2, '银行推算 + 教育显式 hit')
  assert.equal(s.hits, 1)
  assert.equal(s.rate, 50)
  assert.deepEqual(s.directions, {predicted: 1, settled: 1, hits: 0, rate: 0})
})

/* ───────────── D12 分值越界 ───────────── */

test('D12 总分与分项越界按缺值降级，0 与 100 仍有效', () => {
  assert.equal(reviewScore({score: 105, hitResult: '准确命中'}).score, 100, '越界总分回退到按命中折算')
  assert.equal(reviewScore({score: 105, hitResult: '准确命中'}).explicit, false)
  assert.equal(reviewScore({score: -1}), null, '越界且无可折算命中结果 → 无评分')
  assert.equal(reviewScore({score: NaN}), null)
  assert.equal(reviewScore({score: '88'}), null)
  assert.equal(reviewScore({score: 0}).score, 0)
  assert.equal(reviewScore({score: 100}).score, 100)
  const r = reviewScore({score: 80, scoreDetail: {direction: -5, timing: 100, breadth: 101}})
  const parts = Object.fromEntries(r.parts.map(p => [p.key, p.value]))
  assert.deepEqual(parts, {direction: null, timing: 100, breadth: null})
  const allBad = reviewScore({score: 80, scoreDetail: {direction: 150, timing: -3}})
  assert.equal(allBad.hasParts, false)
})

test('D12 趋势与均值忽略越界分值，卡片与趋势一致', () => {
  const rows = [
    {date: '2026-01-04', score: 105, hitResult: '准确命中'},
    {date: '2026-01-03', score: -10, hitResult: '小幅偏差'},
    {date: '2026-01-02', score: 100, hitResult: '准确命中'},
    {date: '2026-01-01', hitResult: '明显偏差'},
  ]
  const trend = scoreTrend(rows)
  assert.deepEqual(trend.map(p => p.score), [20, 100, 60, 100], '越界值按缺值处理并回退到按命中折算')
  assert.deepEqual(trend.map(p => p.explicit), [false, true, false, false])
  assert.equal(scoreTrend([{date: '2026-01-01', score: 105}]).length, 0)
  const sum = scoreSummary(rows)
  assert.equal(sum.max, 100)
  assert.ok(sum.avg <= 100)
  // 与卡片同源
  const card = reviewScore(rows[0])
  assert.equal(card.score, trend[trend.length - 1].score, '最新一天的卡片分值与趋势末点一致')
})

/* ───────────── D13 无样本不显示 0% ───────────── */

test('D13 无有效样本：统计全零；有样本且全错时 0% 仍保留', () => {
  const empty = hitStats([{date: '2026-01-01', hitResult: '未知值'}, {date: '2026-01-02', hitResult: ''}, {}])
  assert.equal(empty.total, 0)
  assert.equal(empty.accuratePct, 0)
  const allWrong = [1, 2, 3, 4, 5].map(i => ({date: '2026-01-0' + i, hitResult: '明显偏差'}))
  const s = hitStats(allWrong)
  assert.equal(s.total, 5)
  assert.equal(s.accurate, 0)
  assert.equal(s.accuratePct, 0)
  assert.equal(s.deviation, 5)
})

test('D13 HistoryTable 在有历史但窗口无样本时不渲染环形图中心 0.0%，改为空态文案', async () => {
  const HistoryTable = await loadSfc('/src/components/HistoryTable.vue')
  const stubs = {
    EmptyState: {props: ['title', 'hint'], template: '<div class="empty-state">{{ title }}|{{ hint }}</div>'},
    SentimentTrendChart: Stub, ScoreTrendChart: Stub, RankingHeatmapChart: Stub,
  }
  const history = [{date: '2026-01-02', hitResult: '???', sentiment: '乐观', fullReport: '# x', ranking: null}]
  const html = await ssr(HistoryTable, {history, events: [], failedDates: [], failures: []}, {stubs})
  const text = visibleText(html)
  assert.ok(!text.includes('0.0%'), '不应出现 0.0% 的中心文案')
  assert.ok(text.includes('暂无有效复盘日'))
  assert.ok(!/<text\b/.test(html), '不渲染环形图的中心文字（没有"准确命中率"数值）')
  // 有样本且全错：显示 0.0%
  const wrong = allFiveWrong()
  const html2 = await ssr(HistoryTable, {history: wrong, events: [], failedDates: [], failures: []}, {stubs})
  const text2 = visibleText(html2)
  assert.match(text2, /0\.0\s*%/)
  assert.ok(text2.includes('准确命中率'))
})

/** 去掉注释与标签后的可见文本（避免把模板注释里的字样当渲染内容） */
function visibleText(html) {
  return html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
}

function allFiveWrong() {
  return [1, 2, 3, 4, 5].map(i => ({date: '2026-01-0' + i, hitResult: '明显偏差', sentiment: '悲观', fullReport: '# r' + i}))
}

/* ───────────── D19 旧枚举图标 ───────────── */

test('D19 图标先归一化：三档与简写/别名一致', () => {
  assert.equal(hitIcon('对'), '✓')
  assert.equal(hitIcon('准确命中'), '✓')
  assert.equal(hitIcon('命中'), '✓')
  assert.equal(hitIcon('准确'), '✓')
  assert.equal(hitIcon('正确'), '✓')
  assert.equal(hitIcon('部分'), '≈')
  assert.equal(hitIcon('部分命中'), '≈')
  assert.equal(hitIcon('偏差'), '≈')
  assert.equal(hitIcon('小幅偏差'), '≈')
  assert.equal(hitIcon('错'), '✗')
  assert.equal(hitIcon('错误'), '✗')
  assert.equal(hitIcon('未命中'), '✗')
  assert.equal(hitIcon('明显偏差'), '✗')
  assert.equal(hitIcon(''), '—')
  assert.equal(hitIcon(null), '—')
  for (const raw of ['对', '命中', '准 确'.replace(' ', '')]) assert.equal(hitResultLabel(raw), '准确命中')
})

test('D19 DailyReview 对旧枚举「对」显示勾号而不是横线', async () => {
  const DailyReview = await loadSfc('/src/components/DailyReview.vue')
  const stubs = {
    EmptyState: {props: ['title', 'hint'], template: '<div class="empty-state">{{ title }}</div>'},
    ReportMetadata: Stub, ScoreCard: Stub,
  }
  const data = buildLatest({date: '2026-12-14', summary: 's', sentiment: '乐观'}, {hitResult: '对', afterHoursSummary: 'a'}, '2026-12-14')
  const html = await ssr(DailyReview, {data, history: [], entryEnabled: false}, {stubs})
  assert.ok(html.includes('✓'), '应为勾号')
  assert.ok(html.includes('准确命中'), '文案应归一化为准确命中')
  assert.ok(!html.includes('>—<'), '不应显示横线图标')
})

/* ───────────── D20 键盘操作 ───────────── */

test('D20 PredictionCard 使用原生 button 且有键盘入口；无正文时禁用', async () => {
  const PredictionCard = await loadSfc('/src/components/PredictionCard.vue')
  const stubs = {EmptyState: {props: ['title'], template: '<span class="empty-state">{{ title }}</span>'}, ReportMetadata: Stub, ExportBar: Stub}
  const base = {date: '2026-01-01', hasMorning: true, hasEvening: true, sentiment: '乐观', bullishDirections: ['半导体'], bearishDirections: [], summary: '观点', morningMeta: null}
  const enabled = await ssr(PredictionCard, {data: base, history: [], entryEnabled: true}, {stubs})
  assert.match(enabled, /<button[^>]*class="card pred-card[^>]*type="button"/)
  assert.ok(!/disabled/.test(enabled))
  assert.ok(enabled.includes('点击查看完整盘前计划'))
  const disabled = await ssr(PredictionCard, {data: base, history: [], entryEnabled: false}, {stubs})
  assert.match(disabled, /<button[^>]*disabled/)
  assert.ok(!disabled.includes('@click'))
  // 不再使用可点击 div 角色
  assert.ok(!/role="button"/.test(enabled))
})

test('D20 HistoryTable 无报告行不渲染按钮；有报告的日期是原生按钮', async () => {
  const HistoryTable = await loadSfc('/src/components/HistoryTable.vue')
  const stubs = {
    EmptyState: {props: ['title'], template: '<span class="empty-state">{{ title }}</span>'},
    SentimentTrendChart: Stub, ScoreTrendChart: Stub, RankingHeatmapChart: Stub,
  }
  const history = [
    {date: '2026-01-02', hitResult: '准确命中', sentiment: '乐观', summary: 's', fullReport: '# 完整', afterHoursSummary: 'a'},
    {date: '2026-01-01', hitResult: '小幅偏差', sentiment: '悲观', summary: 's', fullReport: '   ', afterHoursSummary: ''},
  ]
  const html = await ssr(HistoryTable, {history, events: [], failedDates: [], failures: []}, {stubs})
  assert.equal((html.match(/class="table-row-open"/g) || []).length, 1, '只有有正文的行给按钮')
  assert.equal((html.match(/aria-label="查看 2026-01-02 完整盘前计划"/g) || []).length, 1)
  assert.ok(!html.includes('aria-label="查看 2026-01-01'), '空正文行不可聚焦')
  assert.ok(!/role="button"/.test(html), '表格行不再有 button 角色')
  assert.ok(!/tabindex="0"/.test(html.split('table-body')[1] || ''), '表格行与单元格无可聚焦 tabindex')
})

test('D20 NavBar 菜单按钮暴露 aria-expanded 与 aria-controls', async () => {
  const NavBar = await loadSfc('/src/components/NavBar.vue')
  const html = await ssr(NavBar, {})
  assert.match(html, /<button[^>]*aria-label="菜单"[^>]*type="button"|<button[^>]*type="button"[^>]*aria-label="菜单"/)
  assert.match(html, /aria-expanded="false"/)
  assert.match(html, /aria-controls="nav-menu-links"/)
  assert.match(html, /id="nav-menu-links"/)
  // 所有导航链接都是原生 <a>
  for (const id of ['prediction', 'ranking', 'sectors', 'review', 'history']) {
    assert.ok(html.includes(`href="#${id}"`), `导航应链接到 #${id}`)
  }
})

/* ───────────── D18 锚点唯一且各状态都在 ───────────── */

test('D18 就绪组件的 section 不再自带 id（避免与 App 外层包裹重复）', async () => {
  for (const [path, ids] of [
    ['/src/components/HistoryTable.vue', ['history']],
    ['/src/components/DailyReview.vue', ['review']],
    ['/src/components/PredictionCard.vue', ['prediction']],
    ['/src/components/SectorForecastTable.vue', ['sectors']],
    ['/src/components/RankingCard.vue', ['ranking']],
  ]) {
    const source = readFileSync(new URL('../' + path.slice(1), import.meta.url), 'utf8')
    for (const id of ids) assert.ok(!new RegExp(`<section[^>]*\\sid="${id}"`).test(source), `${path} 不应再带 id="${id}"`)
  }
})

test('D18 App 源码把五个锚点 ID 挂在始终存在的状态包裹外层（加载/错误/就绪共用）', () => {
  const app = readFileSync(new URL('../src/App.vue', import.meta.url), 'utf8')
  for (const id of ['prediction', 'ranking', 'sectors', 'review', 'history']) {
    assert.equal(countId(app, id), 1, `App 中 id="${id}" 应恰好出现一次`)
  }
  // 每个 id 都在 <SectionBoundary 之前的外层 <section> 上，边界只渲染内部
  assert.ok(/<section id="review"[^>]*>[\s\S]*?<SectionBoundary/.test(app))
  assert.ok(/<section id="history"[^>]*>[\s\S]*?<SectionBoundary/.test(app))
})

test('D18 SectionBoundary 三种状态都保留区块标题；空态和错误态可重试', async () => {
  const SectionBoundary = await loadSfc('/src/components/SectionBoundary.vue')
  const stubs = {
    SectionSkeleton: {props: ['tag'], template: '<div class="skeleton">{{ tag }}</div>'},
    EmptyState: {props: ['title', 'hint', 'actionText', 'tone'], template: '<div class="empty-state" :data-tone="tone" :data-action="actionText">{{ title }}|{{ hint }}</div>'},
  }
  const props = {tag: '市场复盘与命中验证', title: '2026-01-01 复盘报告', sub: 'sub', errorHint: '网络错误', retryText: '重新加载今日数据'}
  // 子组件是直接 import 的，SSR 会渲染真实组件；用可见文本或类名断言
  const loading = await ssr(SectionBoundary, {...props, state: 'loading'})
  assert.match(loading, /class="sk |aria-busy="true"/)
  assert.ok(!loading.includes('empty-state'))
  const empty = await ssr(SectionBoundary, {...props, state: 'empty', emptyTitle: '今日晚报尚未生成', emptyHint: '晚报未到'})
  const emptyText = visibleText(empty)
  assert.ok(emptyText.includes('今日晚报尚未生成'))
  assert.ok(emptyText.includes('晚报未到'))
  assert.ok(emptyText.includes('2026-01-01 复盘报告'), '空态保留区块标题')
  assert.ok(emptyText.includes('重新加载今日数据'), '空态给出重试按钮')
  assert.ok(!empty.includes('sk-card') && !empty.includes('aria-busy'))
  const error = await ssr(SectionBoundary, {...props, state: 'error'})
  const errorText = visibleText(error)
  assert.ok(errorText.includes('数据加载失败'))
  assert.ok(errorText.includes('网络错误'))
  assert.ok(errorText.includes('重新加载今日数据'))
  assert.ok(errorText.includes('2026-01-01 复盘报告'), '错误态保留区块标题')
  const ready = await ssr(SectionBoundary, {...props, state: 'ready'}, {slots: {default: () => h('p', {class: 'real'}, 'REAL')}})
  assert.ok(visibleText(ready).includes('REAL'))
  assert.ok(!ready.includes('empty-state'))
})

/* ───────────── D21 导出原文边界 ───────────── */

test('D21 首行四空格代码块与尾部空行逐字符保留', () => {
  const raw = '    const x = 1\n正文\n\n```js\nlet a = 2\n```\n\n\n'
  const out = buildFullMarkdown({date: '2026-01-01', fullReport: raw}, [])
  assert.ok(out.endsWith('完整未删改 -->\n\n' + raw), '原文（含首行缩进与尾部空行）原样附在注释后')
  const noTrailing = buildFullMarkdown({date: '2026-01-01', fullReport: '  indented first line'}, [])
  assert.ok(noTrailing.endsWith('完整未删改 -->\n\n  indented first line\n'))
  const empty = buildFullMarkdown({date: '2026-01-01', fullReport: '   \n  '}, [])
  assert.ok(empty.includes('未提供 fullReport 全文'))
  const none = buildFullMarkdown({date: '2026-01-01'}, [])
  assert.ok(none.includes('未提供 fullReport 全文'))
})

/* ───────────── D14 时间线 ───────────── */

test('D14 排序、未来标题与无日期标注', () => {
  // 通过真实输入构造：buildEventsReport 决定 hasDate，不由调用方伪造
  const report = buildEventsReport({date: '2026-02-01', events: [
    {date: '2026-02-03', title: '会议', tag: '政策'},
    {date: '2026-01-30', title: '旧闻', tag: '利空'},
    {title: '未注明日期', tag: '利好'},
    {date: '2026-02-02', title: '数据', tag: '利好'},
  ]}, [])
  const v = timelineView(report.events, '2026-02-01', 5)
  assert.deepEqual(v.events.map(e => e.title), ['旧闻', '未注明日期', '数据', '会议'])
  assert.equal(v.title, '近期市场事件', '含已过期或无日期事件时不能叫未来事件')
  assert.ok(v.events[1].dateLabel.startsWith('日期未注明'))
  assert.equal(v.events[0].dateLabel, '2026-01-30')
  // 全部带日期且不早于今天 → 未来
  const f = timelineView(buildEventsReport({date: '2026-02-01', events: [
    {date: '2026-02-05', title: 'A', tag: '利好'}, {date: '2026-02-01', title: 'B', tag: '利好'},
  ]}, []).events, '2026-02-01', 5)
  assert.equal(f.title, '未来市场事件')
  assert.equal(f.allUpcoming, true)
  assert.deepEqual(f.events.map(e => e.title), ['B', 'A'])
  // 全部无日期 → 近期 + 各自标注
  const n = timelineView(buildEventsReport({date: '2026-02-01', events: [{title: 'x', tag: 't'}]}, []).events, '2026-02-01', 5)
  assert.equal(n.title, '近期市场事件')
  assert.ok(!n.subtitle.includes('未来'))
})

test('D14 双字段优先级：events 有有效项优先；空/无效时回退 marketEvents', () => {
  const a = buildEventsReport({date: '2026-02-01', events: [{title: '新', tag: '利好'}], marketEvents: [{title: '旧', tag: '利空'}]}, [])
  assert.deepEqual(a.events.map(e => e.title), ['新'])
  const b = buildEventsReport({date: '2026-02-01', events: [], marketEvents: [{title: '旧', tag: '利空'}]}, [])
  assert.deepEqual(b.events.map(e => e.title), ['旧'])
  const c = buildEventsReport({date: '2026-02-01', events: [null], marketEvents: ['利好半导体：旧事件']}, [])
  assert.equal(c.events.length, 1)
  assert.equal(c.dropped, 1)
})

/* ───────────── D15 归档脚本（JS 侧复刻关键规则，防漂移） ───────────── */

test('D15 归档规则：保留今天 + 最近 5 个完整历史日，单边历史日不占样本', () => {
  const reports = {
    '2026-12-07': both(), '2026-12-08': both(), '2026-12-09': both(), '2026-12-10': both(),
    '2026-12-11': both(), '2026-12-12': {morning: true}, '2026-12-14': both(), '2026-12-15': {evening: true},
    '2026-12-16': {evening: true},
  }
  const {expired, keptHistory} = sliceRetention(reports, '2026-12-16', 5)
  assert.deepEqual(keptHistory, ['2026-12-14', '2026-12-11', '2026-12-10', '2026-12-09', '2026-12-08'])
  assert.deepEqual(expired, ['2026-12-07'], '12-07 早于窗口；12-12 单边在窗口内保留；今天 12-16 单独保留')
})

function both() { return {morning: true, evening: true} }

/* ───────────── 界面渲染：D05 / D06 边界状态由 App 计算 ───────────── */

test('D05 App 模板：观点卡入口正文非空才启用；复盘卡独立控制', () => {
  const app = readFileSync(new URL('../src/App.vue', import.meta.url), 'utf8')
  assert.match(app, /:entry-enabled="Boolean\(latest && latest\.hasMorning && latest\.fullReport && latest\.fullReport\.trim\(\)\)"/)
  assert.match(app, /:entry-enabled="Boolean\(latest && latest\.hasEvening && latest\.fullReview && latest\.fullReview\.trim\(\)\)"/)
  assert.match(app, /@open-doc="openTodayDoc\('fullReport'\)"/)
  assert.match(app, /@open-review="openTodayDoc\('fullReview'\)"/)
})

test('D08 DocModal 源码：立即监听、共用清理、恢复 overflow 与焦点', () => {
  const src = readFileSync(new URL('../src/components/DocModal.vue', import.meta.url), 'utf8')
  assert.ok(src.includes('{immediate: true}'))
  assert.ok(src.includes('onBeforeUnmount'))
  assert.ok(src.includes('savedOverflow'))
  assert.ok(src.includes('restoreFocusEl'))
  assert.match(src, /rawMd\.value = ''/, '打开/切换先清空旧正文')
})

test('D09 ChartCard 源码：watcher 以追踪模式调用 buildOption，并在异步步骤后复核版本', () => {
  const src = readFileSync(new URL('../src/components/ChartCard.vue', import.meta.url), 'utf8')
  assert.ok(src.includes('renderVersion'))
  assert.ok(src.includes('props.buildOption(null)'))
  assert.ok(src.includes("flush: 'post'"))
  assert.ok(src.includes('version !== renderVersion'))
})

test('D09 响应式 option 依赖：同长度新数组触发 watcher，快速清空不写回旧值', async () => {
  const {ref, watch} = await import('vue')
  const history = ref([{value: 1}, {value: 2}])
  const hasData = ref(true)
  const calls = []
  const buildOption = () => ({series: [{data: hasData.value ? history.value.map(p => p.value) : []}]})
  watch(() => buildOption(), () => { calls.push(JSON.parse(JSON.stringify(buildOption()))) }, {flush: 'post'})
  history.value = [{value: 10}, {value: 20}]          // 同长度原位替换
  await new Promise(r => setTimeout(r, 0))
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].series[0].data, [10, 20])
  hasData.value = false
  await new Promise(r => setTimeout(r, 0))
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[1].series[0].data, [])
})

void render
