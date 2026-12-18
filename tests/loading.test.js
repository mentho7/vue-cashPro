import test from 'node:test'
import assert from 'node:assert/strict'
let loader
// 每个案例独立初始化模块级时钟和请求缓存。
test.beforeEach(async t => {
  loader = await import('../src/utils/dataLoader.js?case=' + encodeURIComponent(t.name))
})

// 固定北京时间 2026-02-01，所有请求留在进程内。
function simulate(t, respond) {
  loader.resetRetryCount()
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.method === 'HEAD') return new Response(null, {headers: {date: '2026-01-31T16:01:00Z'}})
    const path = url.replace('/data/', '')
    calls.push(path)
    const value = respond(path)
    return value instanceof Response ? value : Response.json(value)
  })
  return calls
}

const status = code => new Response(null, {status: code})
const both = {morning: true, evening: true}

test('并发请求复用，索引排除今日、未来及窗口外，只请求已标记文件', async t => {
  const calls = simulate(t, path => path === 'manifest.json' ? {dates: {
    '2026-02-02': both, '2026-02-01': both, '2026-01-31': {morning: true},
    '2026-01-02': both, '2026-01-01': both,
  }} : {})
  const today = loader.loadToday()
  assert.equal(today, loader.loadToday())
  const history = loader.loadHistory()
  assert.equal(history, loader.loadHistory())
  assert.equal((await today).date, '2026-02-01')
  assert.deepEqual((await history).history.map(r => r.date), ['2026-01-02'])
  assert.equal(calls.length, 6)
  assert.ok(calls.includes('morning/2026-01-31-morning.json'))
  loader.resetHistory()
  await loader.loadHistory()
  assert.equal(calls.length, 10)
})

test('404 和 HTML 回退均为空态，今日失败后可重新加载', async t => {
  let ready = false
  simulate(t, path => ready ? {} : path.startsWith('morning') ? status(404) : new Response('<html>'))
  await assert.rejects(loader.loadToday(), {code: 'EMPTY_TODAY'})
  assert.equal(loader.getRetryCount(), 0)
  ready = true
  assert.ok((await loader.loadToday()).latest)
})

test('索引不存在时回扫三十天，全部缺报返回空历史', async t => {
  const calls = simulate(t, () => status(404))
  const result = await loader.loadHistory()
  assert.equal(result.source, 'scan')
  assert.deepEqual(result.history, [])
  assert.equal(result.incomplete, false)
  assert.equal(calls.length, 63)
})

test('局部失败记录日期，整批失败抛错，4xx 不重试', async t => {
  let all = false
  simulate(t, path => {
    if (path === 'manifest.json') return {dates: {'2026-01-31': both, '2026-01-30': both}}
    return path.includes('01-30') || all ? status(403) : {}
  })
  const result = await loader.loadHistory()
  assert.deepEqual(result.failedDates, ['2026-01-30'])
  assert.equal(result.history.length, 1)
  all = true
  loader.resetHistory()
  await assert.rejects(loader.loadHistory(), /历史数据加载失败/)
  assert.equal(loader.getRetryCount(), 0)
})

test('503 后只重试失败的文件一次', async t => {
  let first = true
  const calls = simulate(t, () => {
    if (!first) return {}
    first = false
    return status(503)
  })
  await loader.loadToday()
  assert.equal(calls.length, 3)
  assert.equal(loader.getRetryCount(), 1)
})
