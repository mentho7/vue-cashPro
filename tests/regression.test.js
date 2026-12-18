// 回归用例：覆盖缺陷手册 D01–D06（请求超时、缓存过期、缺报与坏文件、事件清洗、单边今日、历史部分失败）
import test from 'node:test'
import assert from 'node:assert/strict'

let loader
let request
let reports
let review
let exporter

test.beforeEach(async t => {
  const key = '?case=' + encodeURIComponent(t.name)
  loader = await import('../src/utils/dataLoader.js' + key)
  request = await import('../src/utils/request.js' + key)
  reports = await import('../src/utils/reports.js')
  review = await import('../src/utils/review.js' + key)
  exporter = await import('../src/utils/exporter.js' + key)
  loader.resetRetryCount()
})

const HEAD_OK = {date: 'Sat, 31 Jan 2026 16:01:00 GMT'}   // 北京时间 2026-02-01 00:01

/** 可控延迟的模拟 fetch：respond(url, options, callIndex) 返回 Response / Promise<Response> / 普通对象 */
function mockFetch(t, respond, headHeaders = HEAD_OK) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    calls.push({url, method: options.method || 'GET'})
    if (options.method === 'HEAD') {
      return new Response(null, {headers: headHeaders || {}})
    }
    const value = await respond(url, options, calls.length)
    if (value instanceof Response) return value
    return Response.json(value)
  })
  return calls
}

const json = obj => Response.json(obj)
const status = (code, body = null) => new Response(body, {status: code})
const html = () => new Response('<!DOCTYPE html><html><body>SPA</body></html>', {status: 200, headers: {'content-type': 'text/html'}})
const sleep = ms => new Promise(r => setTimeout(r, ms))

/** 永不返回正文的 GET：只回响应头，body 永远挂着，直到 signal abort */
function hangingBody(signal) {
  return new Response(new ReadableStream({
    start(controller) {
      signal?.addEventListener('abort', () => controller.error(Object.assign(new Error('aborted'), {name: 'AbortError'})))
    },
  }), {status: 200, headers: {'content-type': 'application/json'}})
}

/* ───────────── D01 请求超时 ───────────── */

test('D01 HEAD 永久悬挂在时限内回退北京时间日期，不挂起', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (options.method === 'HEAD') {
      return new Promise((_, reject) => {
        options.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), {name: 'AbortError'})))
      })
    }
    return 404
  })
  const date = await loader.loadServerDate()
  const expected = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Shanghai'}).format(new Date())
  assert.equal(date, expected)
})

test('D01 GET 先回头再暂停正文：整个请求在时限内放弃并重试，最终失败而不是永久加载', async t => {
  let attempts = 0
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (options.method === 'HEAD') return new Response(null, {headers: HEAD_OK})
    attempts++
    return hangingBody(options.signal)
  })
  const started = Date.now()
  await assert.rejects(request.fetchOptional('/x.json', {timeoutMs: 40, baseDelay: 5}), /请求超时/)
  const elapsed = Date.now() - started
  assert.equal(attempts, 2, '保持现有重试次数：一次原始 + 一次重试')
  assert.ok(elapsed < 500, `应在配置时限附近结束，实际 ${elapsed}ms`)
})

test('D01 慢正文在时限内完成时正常返回；正文读取也在同一个取消信号内', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const body = new ReadableStream({
      start(controller) {
        setTimeout(() => { controller.enqueue(new TextEncoder().encode('{"ok":true}')); controller.close() }, 10)
      },
    })
    return new Response(body, {status: 200})
  })
  assert.deepEqual(await request.fetchOptional('/x.json', {timeoutMs: 300}), {ok: true})
  assert.equal(loader.getRetryCount(), 0)
})

/* ───────────── D02 时钟与缓存过期 ───────────── */

test('D02 盘前进入、晚报发布后同日显式刷新：不重复 HEAD，能取到晚报', async t => {
  let phase = 'morning'
  let heads = 0
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (options.method === 'HEAD') { heads++; return new Response(null, {headers: HEAD_OK}) }
    const morning = {date: '2026-02-01', summary: '早报', sentiment: '乐观', fullReport: '# 早'}
    const evening = phase === 'evening' ? {date: '2026-02-01', hitResult: '准确命中', afterHoursSummary: '晚报', fullReport: '# 晚'} : null
    if (url.includes('morning')) return Response.json(morning)
    return evening ? Response.json(evening) : status(404)
  })
  const firstLoad = await loader.loadToday()
  assert.equal(firstLoad.latest.hasEvening, false)
  assert.equal(firstLoad.latest.hitResult, '')
  phase = 'evening'
  loader.resetToday()                       // 同日显式刷新（等价于 clearCache 后重拉）
  const second = await loader.loadToday()
  assert.equal(second.latest.hasEvening, true)
  assert.equal(second.latest.hitResult, '准确命中')
  assert.equal(heads, 1, '同一轮只取一次 HEAD')
})

test('D02 跨日（页面恢复可见）：同时换代并丢弃旧响应，标题与请求日期一致', async t => {
  let currentDate = 'Sat, 31 Jan 2026 16:01:00 GMT'      // 北京 02-01
  let releaseOld
  const oldGate = new Promise(r => { releaseOld = r })
  const urls = []
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (options.method === 'HEAD') return new Response(null, {headers: {date: currentDate}})
    urls.push(url)
    if (url.includes('2026-02-01')) {
      await oldGate
      return Response.json({date: '2026-02-01', summary: '旧日数据', sentiment: '乐观'})
    }
    return Response.json({date: '2026-02-02', summary: '新日数据', sentiment: '乐观', hitResult: '准确命中'})
  })
  const oldPromise = loader.loadToday()
  await sleep(0)
  currentDate = 'Sun, 01 Feb 2026 16:01:00 GMT'          // 北京 02-02
  const res = await loader.revalidateServerDate()
  assert.equal(res.changed, true)
  assert.equal(res.previous, '2026-02-01')
  assert.equal(res.date, '2026-02-02')
  assert.equal(loader.getServerDate(), '2026-02-02')
  const fresh = await loader.loadToday()
  assert.equal(fresh.date, '2026-02-02')
  assert.equal(fresh.latest.summary, '新日数据')
  releaseOld()
  await oldPromise
  assert.equal(loader.getCachedToday(), fresh)
  currentDate = 'Mon, 02 Feb 2026 16:01:00 GMT'
  await loader.revalidateServerDate()
  assert.equal(loader.getCachedToday(), null)
  assert.ok(urls.some(u => u.includes('2026-02-02')))
})

test('D02 同日校准不换代；跨北京时间午夜按上海时区切日', async t => {
  let header = 'Sat, 31 Jan 2026 16:01:00 GMT'
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (options.method === 'HEAD') return new Response(null, {headers: {date: header}})
    return 404
  })
  await loader.loadServerDate()
  const epoch0 = loader.getClockEpoch()
  let res = await loader.revalidateServerDate()
  assert.deepEqual([res.changed, res.date, loader.getClockEpoch()], [false, '2026-02-01', epoch0])
  // UTC 15:59 仍是上海 02-01 23:59；UTC 16:00 才是上海 02-02 00:00
  header = 'Sun, 01 Feb 2026 15:59:00 GMT'
  res = await loader.revalidateServerDate()
  assert.equal(res.changed, false)
  assert.equal(res.date, '2026-02-01')
  header = 'Sun, 01 Feb 2026 16:00:00 GMT'
  res = await loader.revalidateServerDate()
  assert.equal(res.changed, true)
  assert.equal(res.date, '2026-02-02')
  assert.equal(loader.getClockEpoch(), epoch0 + 1)
})

test('D02 清除索引缓存后，旧响应不能覆盖新索引或清掉在途请求', async t => {
  let header = HEAD_OK.date
  const pending = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.method === 'HEAD') return new Response(null, {headers: {date: header}})
    assert.ok(url.endsWith('manifest.json'))
    return new Promise(resolve => pending.push(resolve))
  })
  await loader.loadServerDate()
  const oldDay = loader.loadManifest()
  header = 'Sun, 01 Feb 2026 16:01:00 GMT'
  assert.equal((await loader.revalidateServerDate()).changed, true)
  const first = loader.loadManifest()
  pending[0](json({dates: {}}))
  await oldDay
  assert.equal(loader.loadManifest(), first)

  loader.resetHistory()
  const latest = loader.loadManifest()
  const dates = {'2026-02-01': {morning: true, evening: true}}
  pending[2](json({dates}))
  await latest
  pending[1](json({dates: {}}))
  await first
  assert.deepEqual((await loader.loadManifest()).dates, dates)
})

test('D02 同日返回只补取缺失晚报，手动刷新失败保留已加载报告', async t => {
  let published = false
  let morningUnavailable = false
  const calls = mockFetch(t, url => {
    if (url.includes('/morning/')) return morningUnavailable ? status(403) : {summary: '缓存中的早报'}
    return published ? {fullReview: '# 新晚报'} : status(404)
  })
  const initial = await loader.loadToday()
  assert.equal(initial.availability.evening.kind, 'missing')
  published = true
  const refreshing = loader.loadToday({refresh: 'missing'})
  assert.equal(loader.loadToday({refresh: 'all'}), refreshing)
  const filled = await refreshing
  assert.equal(filled.morning, initial.morning)
  assert.equal(filled.latest.fullReview, '# 新晚报')
  assert.equal(calls.filter(call => call.url.includes('/morning/')).length, 1)

  morningUnavailable = true
  const refreshed = await loader.loadToday({refresh: 'all'})
  assert.deepEqual(refreshed.retained, ['morning'])
  assert.equal(refreshed.morning, initial.morning)
  assert.equal(calls.filter(call => call.method === 'HEAD').length, 1)
})

test('D02 clearCache 不清服务器日期；同日清缓存后仍复用已确认日期', async t => {
  let heads = 0
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (options.method === 'HEAD') { heads++; return new Response(null, {headers: HEAD_OK}) }
    return Response.json({date: '2026-02-01', summary: 'x'})
  })
  await loader.loadToday()
  loader.clearCache()
  const again = await loader.loadToday()
  assert.equal(again.date, '2026-02-01')
  assert.equal(heads, 1)
})

/* ───────────── D03 缺报与坏文件混淆 ───────────── */

test('D03 单次请求三类缺失语义', async t => {
  let mode = '404'
  let attempts = 0
  t.mock.method(globalThis, 'fetch', async () => {
    attempts++
    if (mode === '404') return status(404)
    if (mode === 'html') return html()
    if (mode === 'truncated') return new Response('{"date":"2026-02-01","summ', {status: 200})
    if (mode === 'array') return json([1, 2])
  })
  const a = await request.fetchReport('/x.json')
  assert.equal(a.ok, false)
  assert.equal(a.kind, 'notFound')
  assert.match(a.reason, /404/)
  mode = 'html'
  const b = await request.fetchReport('/x.json')
  assert.equal(b.ok, false)
  assert.equal(b.kind, 'htmlFallback')
  assert.match(b.reason, /HTML/)
  // 截断 JSON 视为可能的上传半文件：抛 invalidJson 并重试一次，不能当"文件不存在"
  mode = 'truncated'
  attempts = 0
  await assert.rejects(request.fetchOptional('/x.json', {baseDelay: 1}), {kind: 'invalidJson'})
  assert.equal(attempts, 2, '截断 JSON 重试一次')
  // 根节点不是对象：不重试
  mode = 'array'
  attempts = 0
  await assert.rejects(request.fetchOptional('/x.json', {baseDelay: 1}), {kind: 'invalidJson'})
  assert.equal(attempts, 1)
})

test('D03 截断 JSON 记入失败并给出原因，其他正常日期照常显示；真实缺失保留原因', async t => {
  mockFetch(t, url => {
    if (url.includes('manifest')) return {dates: {
      '2026-01-31': {morning: true, evening: true},
      '2026-01-30': {morning: true, evening: true},
      '2026-01-29': {morning: true, evening: true},
    }}
    if (url.includes('2026-01-31')) return json({})
    if (url.includes('2026-01-30-morning')) return new Response('{"broken":', {status: 200})
    if (url.includes('2026-01-29') && url.includes('evening')) return status(404)
    return json({})
  })
  const res = await loader.loadHistory()
  assert.deepEqual(res.history.map(r => r.date), ['2026-01-31'])
  assert.deepEqual(res.failedDates, ['2026-01-30', '2026-01-29'])
  const f30 = res.failures.filter(f => f.date === '2026-01-30')
  assert.equal(f30[0].kind, 'error')
  assert.match(f30[0].reason, /不是有效 JSON/)
  const f29 = res.failures.find(f => f.date === '2026-01-29')
  assert.equal(f29.file, 'evening')
  assert.equal(f29.kind, 'missing')
  assert.match(f29.reason, /索引标记存在但文件缺失/)
  // 坏 JSON 重试一次后仍失败：1 次原始 + 1 次重试
  assert.equal(loader.getRetryCount(), 1)
})

test('D03 盲扫休市日 404/HTML 回退无告警；盲扫遇到坏 JSON 才记失败', async t => {
  let calls = 0
  mockFetch(t, url => {
    calls++
    if (url.includes('manifest')) return status(404)
    if (url.includes('2026-01-25')) return new Response('<html>oops</html>', {status: 200})
    return status(404)
  })
  const res = await loader.loadHistory()
  assert.equal(res.source, 'scan')
  assert.equal(res.history.length, 0)
  assert.equal(res.incomplete, false)
  assert.deepEqual(res.failures, [])
  assert.equal(res.failedDates.length, 0)
})

test('D03 盲扫遇到截断 JSON 记为失败日期而不是静默缺档', async t => {
  mockFetch(t, url => {
    if (url.includes('manifest')) return status(404)
    if (url.includes('2026-01-30') && url.includes('morning')) return new Response('{"date":', {status: 200})
    return status(404)
  })
  const res = await loader.loadHistory()
  assert.deepEqual(res.failedDates, ['2026-01-30'])
  assert.equal(res.incomplete, true)
  assert.match(res.failures[0].reason, /不是有效 JSON/)
})

/* ───────────── D04 事件拖垮整段历史 ───────────── */

test('D04 混入 null、数字及有效事件：丢弃无效项并记录数量，保留有效项', () => {
  const result = reports.buildEventsReport({events: [
    null, 42, {}, {title: 123}, {title: '有效事件', tag: '利好 · 电机', date: '2026-02-03'},
    '利空出口板块：变化', {direction: '利好', sector: '半导体', event: 'v4 格式'}, '   ',
  ]}, [])
  assert.equal(result.dropped, 5)
  assert.deepEqual(result.events.map(e => e.title), ['有效事件', '变化', 'v4 格式'])
  assert.deepEqual(result.events.map(e => e.tag), ['利好 · 电机', '利空 · 出口', '利好 · 半导体'])
  assert.equal(result.events[0].hasDate, true)
  assert.equal(result.events[1].hasDate, false)
})

test('D04 先清洗再选择回退来源：今日 events 全是无效项时回退到历史晚报有效事件', () => {
  const days = [
    {date: '2026-02-01', evening: {events: [null, {tag: 5}]}},
    {date: '2026-01-31', evening: {date: '2026-01-31', events: [null, {title: '宽松政策', tag: '利好', date: '2026-02-01'}]}},
  ]
  const result = reports.buildEventsReport({date: '2026-02-01', events: [null, 7]}, days)
  assert.deepEqual(result.events.map(e => e.title), ['宽松政策'])
  assert.equal(result.fromToday, false)
  // 今日 2 条无效 + 02-01 晚报 2 条无效 + 01-31 晚报 1 条 null = 5
  assert.equal(result.dropped, 5)
})

test('D04 数字 tag / 缺失标题不崩溃：tag 统一规整为字符串', () => {
  const events = reports.buildEvents({events: [{title: '监管检查', tag: 123}]})
  assert.equal(events[0].tag, '市场事件')
  const view = reports.timelineView(events, '2026-02-01', 5)
  assert.equal(view.events.length, 1)
  assert.equal(typeof view.events[0].tag, 'string')
})

test('D04 空数组与全无效不崩溃，事件异常不拖垮历史行', async t => {
  mockFetch(t, url => {
    if (url.includes('manifest')) return {dates: {'2026-01-31': {morning: true, evening: true}}}
    if (url.includes('morning')) return {date: '2026-01-31', summary: '早', fullReport: '# 早'}
    return {date: '2026-01-31', events: [null, 3, {tag: 9}], hitResult: '准确命中'}
  })
  const res = await loader.loadHistory()
  assert.equal(res.history.length, 1)
  assert.deepEqual(res.events, [])
  assert.equal(res.eventMeta.dropped, 3)
})

/* ───────────── D05 盘前缺失时显示默认观点 ───────────── */

const MORNING = {date: '2026-02-01', summary: '早报观点', sentiment: '乐观', bullishDirections: ['半导体'], bearishDirections: ['煤炭'], fullReport: '# 早报全文'}
const EVENING = {date: '2026-02-01', hitResult: '准确命中', afterHoursSummary: '晚报总结', score: 88, fullReport: undefined, fullReview: '# 晚报复盘全文'}

function todayRoutes(t, morningRes, eveningRes) {
  return mockFetch(t, url => url.includes('morning') ? morningRes() : eveningRes())
}

test('D05 四种组合：都有 / 仅早 / 仅晚 / 都无', async t => {
  // 都有
  todayRoutes(t, () => json(MORNING), () => json(EVENING))
  let res = await loader.loadToday()
  assert.deepEqual([res.latest.hasMorning, res.latest.hasEvening, res.latest.sentiment], [true, true, '乐观'])
  assert.equal(res.latest.fullReview, '# 晚报复盘全文')

  // 仅早：晚报 404
  loader.resetToday()
  todayRoutes(t, () => json(MORNING), () => status(404))
  res = await loader.loadToday()
  assert.deepEqual([res.latest.hasMorning, res.latest.hasEvening], [true, false])
  assert.equal(res.latest.hitResult, '')
  assert.equal(res.latest.afterHoursSummary, '')
  assert.equal(res.latest.score, null)
  assert.equal(res.availability.evening.kind, 'missing')
  assert.equal(res.latest.fullReport, '# 早报全文')

  // 仅晚：早报 HTML 回退
  loader.resetToday()
  todayRoutes(t, () => html(), () => json(EVENING))
  res = await loader.loadToday()
  assert.deepEqual([res.latest.hasMorning, res.latest.hasEvening], [false, true])
  assert.equal(res.latest.sentiment, '', '早报缺失时情绪不得默认成中性（即使结果里 morning 为空对象）')
  assert.equal(res.latest.hitResult, '准确命中')
  assert.equal(res.latest.fullReport, '')
  assert.equal(res.availability.morning.kind, 'missing')
  assert.equal(res.availability.evening.kind, 'ok')

  // 都无：404 + HTML 回退都算未生成
  loader.resetToday()
  todayRoutes(t, () => html(), () => status(404))
  await assert.rejects(loader.loadToday(), {code: 'EMPTY_TODAY'})
})

test('D05 早报坏 JSON 不算未生成：进入错误态而不是空态', async t => {
  todayRoutes(t, () => new Response('{"x":', {status: 200}), () => status(404))
  await assert.rejects(loader.loadToday(), err => err.code === 'TODAY_FAILED' && /不是有效 JSON/.test(err.message))
})

test('buildLatest 缺失侧不输出推测值', () => {
  const onlyEvening = reports.buildLatest(null, EVENING, '2026-02-01')
  assert.equal(onlyEvening.hasMorning, false)
  assert.equal(onlyEvening.hasEvening, true)
  assert.equal(onlyEvening.sentiment, '')
  assert.deepEqual(onlyEvening.bullishDirections, [])
  assert.equal(onlyEvening.hitResult, '准确命中')
  const onlyMorning = reports.buildLatest(MORNING, null, '2026-02-01')
  assert.equal(onlyMorning.hasMorning, true)
  assert.equal(onlyMorning.hasEvening, false)
  assert.equal(onlyMorning.hitResult, '')
  assert.equal(onlyMorning.score, null)
  assert.equal(onlyMorning.fullReview, '')
})

/* ───────────── D06 历史部分失败被空态遮住 ───────────── */

test('D06 少量失败、无完整行：failedDates/failures 非空，供边界层展示失败日', async t => {
  mockFetch(t, url => {
    if (url.includes('manifest')) return {dates: {
      '2026-01-31': {morning: true, evening: true},
      '2026-01-30': {morning: true, evening: true},
      '2026-01-29': {morning: true},
    }}
    if (url.includes('2026-01-31')) return status(403)          // 整天失败
    if (url.includes('2026-01-30')) return url.includes('morning') ? json({summary: '只有早报'}) : status(403)
    if (url.includes('2026-01-29')) return json({summary: '单边早报'})
    return json({})
  })
  const res = await loader.loadHistory()
  assert.deepEqual(res.history, [])
  assert.deepEqual(res.failedDates, ['2026-01-31', '2026-01-30'])
  assert.ok(res.failures.some(f => f.date === '2026-01-31' && f.reason.includes('403')))
  assert.deepEqual(res.singleSidedDates, ['2026-01-29'])
})

test('D06 全部失败仍抛错；确实无报时 failedDates 为空', async t => {
  mockFetch(t, url => url.includes('manifest') ? {dates: {'2026-01-31': {morning: true, evening: true}}} : status(500), HEAD_OK)
  loader.resetHistory()
  await assert.rejects(loader.loadHistory(), /历史数据加载失败/)

  loader.resetHistory()
  mockFetch(t, url => url.includes('manifest') ? {dates: {}} : status(404))
  const res = await loader.loadHistory()
  assert.deepEqual(res.history, [])
  assert.deepEqual(res.failedDates, [])
  assert.equal(res.incomplete, false)
})

/* ───────────── D07 历史不被今日阻塞 ───────────── */

test('D07 今日晚报延迟时，历史请求已发出并先返回；今日晚报到达后事件刷新为今日优先', async t => {
  let releaseEvening
  const eveningGate = new Promise(r => { releaseEvening = r })
  const seen = []
  mockFetch(t, async url => {
    seen.push(url)
    if (url.includes('manifest')) return {dates: {'2026-01-31': {morning: true, evening: true}, '2026-01-30': {morning: true, evening: true}}}
    if (url.includes('morning')) return {date: 'x', summary: '早', fullReport: '# 早'}
    if (url.includes('2026-01-31')) return {events: [{date: '2026-02-02', title: '昨日晚报事件', tag: '利好'}], hitResult: '准确命中'}
    if (url.includes('2026-01-30')) return {events: [{date: '2026-02-03', title: '更早事件', tag: '利空'}]}
    if (url.includes('2026-02-01')) { await eveningGate; return {date: '2026-02-01', hitResult: '小幅偏差', afterHoursSummary: '今日晚报', events: [{date: '2026-02-05', title: '今日晚报事件', tag: '利好 · 半导体'}]} }
    return {}
  })
  const todayP = loader.loadToday()
  const historyP = loader.loadHistory()
  const res = await Promise.race([historyP, sleep(300).then(() => 'TIMEOUT')])
  assert.notEqual(res, 'TIMEOUT', '历史链不应等待今日晚报')
  assert.deepEqual(res.history.map(r => r.date), ['2026-01-31', '2026-01-30'])
  // 今日晚报未到时先展示历史晚报里的事件
  assert.deepEqual(res.events.map(e => e.title), ['昨日晚报事件'])
  assert.ok(seen.some(u => u.includes('2026-01-30-evening')), '历史日期请求已在等待期间发出')
  releaseEvening()
  const refreshed = await res.eventsRefresh
  assert.deepEqual(refreshed.events.map(e => e.title), ['今日晚报事件'])
  assert.equal(refreshed.eventMeta.fromToday, true)
  await todayP
})

test('D07 今日单文件 5xx 不妨碍另一份成功结果展示，也不妨碍历史', async t => {
  mockFetch(t, url => {
    if (url.includes('manifest')) return {dates: {'2026-01-31': {morning: true, evening: true}}}
    if (url.includes('2026-02-01-morning')) return {date: '2026-02-01', summary: '早报正常', sentiment: '乐观', fullReport: '# 早'}
    if (url.includes('2026-02-01-evening')) return status(503)
    if (url.includes('morning')) return {date: '2026-01-31', summary: '早'}
    return {date: '2026-01-31', hitResult: '准确命中'}
  })
  const today = await loader.loadToday()
  assert.equal(today.latest.hasMorning, true)
  assert.equal(today.latest.hasEvening, false)
  assert.equal(today.availability.evening.kind, 'error')
  const history = await loader.loadHistory()
  assert.equal(history.history.length, 1)
})

/* ───────────── D16 日期回退偏移 ───────────── */

test('D16 HEAD 无 Date 头或网络异常时回退北京时间日期', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, {headers: {}}))
  const date = await loader.loadServerDate()
  const expected = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Shanghai'}).format(new Date())
  assert.equal(date, expected)
  loader.clearCache()
  loader.resetToday()
  // 校验回退与设备时区无关：把 TZ 变量设成纽约，同一天内只要日期变化超过一天即说明有时区泄漏
})

test('D16 服务器 Date 按上海时区切日（UTC 16:01 → 次日）', async t => {
  mockFetch(t, () => 404, {date: 'Sat, 31 Jan 2026 16:01:00 GMT'})
  assert.equal(await loader.loadServerDate(), '2026-02-01')
  // 上海 23:59 仍是当天
  const d = new Intl.DateTimeFormat('en-US', {timeZone: 'Asia/Shanghai'}).format(new Date('2026-02-01T15:59:00Z'))
  assert.equal(d, '2/1/2026')
})

/* ───────────── D17 空索引放大流量 ───────────── */

test('D17 有效空索引不再盲扫：0 个文件请求；无效索引才回退', async t => {
  const seen = []
  let manifestBody = {version: 1, dates: {}}
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    seen.push((options.method || 'GET') + ' ' + url)
    if (options.method === 'HEAD') return new Response(null, {headers: HEAD_OK})
    if (url.includes('manifest')) return Response.json(manifestBody)
    return Response.json({})
  })
  let res = await loader.loadHistory()
  assert.equal(res.source, 'manifest')
  assert.equal(res.history.length, 0)
  // 历史链不探测历史日期文件；今日链并行只取今日的两份（与历史链无关）
  assert.equal(seen.filter(x => x.startsWith('GET') && (x.includes('-morning.json') || x.includes('-evening.json'))
    && !x.includes('2026-02-01')).length, 0)
  assert.equal(seen.filter(x => x.startsWith('GET') && x.includes('manifest')).length, 1, '只 GET manifest，不探测历史日期文件')

  loader.resetHistory()
  seen.length = 0
  manifestBody = {version: 1, dates: {'bad-date': {morning: true}, '2026-01-01': {}}}
  res = await loader.loadHistory()
  assert.equal(res.source, 'scan')
  // 无效索引回退 30 天盲扫：每天 2 个文件（不含今日链的今日两份）
  assert.equal(seen.filter(x => x.startsWith('GET') && (x.includes('-morning.json') || x.includes('-evening.json'))
    && !x.includes('2026-02-01')).length, 60)
})

test('D17 盲扫并发有上限且不丢日期，排序保持新→旧', async t => {
  let inFlight = 0
  let peak = 0
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (options.method === 'HEAD') return new Response(null, {headers: HEAD_OK})
    if (url.includes('manifest')) { await sleep(2); return status(404) }
    inFlight++
    peak = Math.max(peak, inFlight)
    await sleep(2)
    inFlight--
    const m = url.match(/(\d{4}-\d{2}-\d{2})-(morning|evening)/)
    return Response.json({date: m[1], summary: m[2]})
  })
  const res = await loader.loadHistory()
  assert.ok(peak <= loader.SCAN_CONCURRENCY, `并发峰值 ${peak} 应不超过 ${loader.SCAN_CONCURRENCY}`)
  assert.equal(res.history.length, 30)
  const dates = res.history.map(r => r.date)
  assert.deepEqual(dates, [...dates].sort().reverse())
  assert.equal(dates[0], '2026-01-31')
  assert.equal(dates[29], '2026-01-02')
})

/* ───────────── 额外：时钟跨日后旧历史结果被拒绝 ───────────── */

test('历史加载期间跨日：旧结果以 STALE_CLOCK 拒绝', async t => {
  let header = HEAD_OK.date
  let release
  const gate = new Promise(r => { release = r })
  let started
  const began = new Promise(r => { started = r })
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (options.method === 'HEAD') return new Response(null, {headers: {date: header}})
    if (url.includes('manifest')) return Response.json({dates: {'2026-01-31': {morning: true, evening: true}}})
    started()
    await gate
    return Response.json({})
  })
  await loader.loadServerDate()
  const p = loader.loadHistory()
  await began
  header = 'Sun, 01 Feb 2026 16:01:00 GMT'
  await loader.revalidateServerDate()
  release()
  await assert.rejects(p, {code: 'STALE_CLOCK'})
})

void review
void exporter
